begin;

-- The pairing credential is a scoped opaque token. Only its SHA-256 digest is stored.
create table public.offer_clipper_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text unique not null check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  window_start timestamptz not null default now(),
  request_count integer not null default 0 check (request_count between 0 and 60),
  created_at timestamptz not null default now()
);
alter table public.offer_clipper_connections enable row level security;
revoke all on public.offer_clipper_connections from public, anon, authenticated;
grant select, insert, update, delete on public.offer_clipper_connections to service_role;

create table public.offer_clipper_offers (
  user_id uuid not null references auth.users(id) on delete cascade,
  offer_key text not null check (offer_key ~ '^[a-f0-9]{64}$'),
  entry jsonb not null check (jsonb_typeof(entry) = 'object' and octet_length(entry::text) <= 8192),
  saved_at timestamptz not null default now(),
  primary key (user_id, offer_key)
);
create index offer_clipper_offers_recent_idx on public.offer_clipper_offers (user_id, saved_at desc);
alter table public.offer_clipper_offers enable row level security;
revoke all on public.offer_clipper_offers from public, anon, authenticated;
grant select, delete on public.offer_clipper_offers to authenticated;
grant select, insert, update, delete on public.offer_clipper_offers to service_role;
create policy "Owners read clipped offers" on public.offer_clipper_offers for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners remove clipped offers" on public.offer_clipper_offers for delete to authenticated using ((select auth.uid()) = user_id);

-- Service-only atomic token lookup and bounded per-connection rate limit.
create function public.authenticate_offer_clipper(p_token_hash text)
returns table (user_id uuid, allowed boolean, expires_at timestamptz)
language plpgsql security invoker set search_path = '' as $$
declare
  v_row public.offer_clipper_connections%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  select c.* into v_row from public.offer_clipper_connections c
  where c.token_hash = p_token_hash and c.expires_at > v_now for update;
  if not found then return; end if;
  if v_row.window_start + interval '1 minute' <= v_now then
    update public.offer_clipper_connections c set window_start = v_now, request_count = 1
    where c.user_id = v_row.user_id;
  elsif v_row.request_count >= 60 then
    return query select v_row.user_id, false, v_row.expires_at;
    return;
  else
    update public.offer_clipper_connections c set request_count = c.request_count + 1
    where c.user_id = v_row.user_id;
  end if;
  return query select v_row.user_id, true, v_row.expires_at;
end;
$$;
revoke all on function public.authenticate_offer_clipper(text) from public, anon, authenticated;
grant execute on function public.authenticate_offer_clipper(text) to service_role;

-- Bound account storage even with concurrent uploads. Re-clipping an existing offer updates it.
create function public.guard_offer_clipper_capacity()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 628947));
  if not exists (select 1 from public.offer_clipper_offers o where o.user_id = new.user_id and o.offer_key = new.offer_key)
    and (select count(*) from public.offer_clipper_offers o where o.user_id = new.user_id) >= 100 then
    raise exception 'Offer Clipper account storage is full' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger offer_clipper_capacity before insert on public.offer_clipper_offers
for each row execute function public.guard_offer_clipper_capacity();
revoke all on function public.guard_offer_clipper_capacity() from public, anon, authenticated;

commit;
