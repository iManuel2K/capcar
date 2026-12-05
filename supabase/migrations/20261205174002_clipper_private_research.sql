-- Existing offer-only connections remain offer-only until the owner opts in.
alter table public.offer_clipper_connections add column research_access boolean not null default false;
-- Separate research data from existing garage snapshots so extension writes
-- cannot overwrite a user's most recent garage/build edits.
create table public.offer_clipper_research (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('wishlist','history','inspiration')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 12000),
  created_at timestamptz not null default now(),
  primary key (user_id,id)
);
create index offer_clipper_research_owner_kind on public.offer_clipper_research(user_id,kind,created_at desc);
alter table public.offer_clipper_research enable row level security;
revoke all on public.offer_clipper_research from public, anon, authenticated;
grant select,insert,delete on public.offer_clipper_research to service_role;
-- API-only writes and reads: never provide direct browser access to raw rows.
create function public.capcar_research_capacity() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,628948));
  if exists(select 1 from public.offer_clipper_research where user_id=new.user_id and id=new.id) then return new; end if;
  if new.kind='history' then
    delete from public.offer_clipper_research where user_id=new.user_id and id in (
      select id from public.offer_clipper_research where user_id=new.user_id and kind='history'
      order by created_at desc,id offset 49
    );
  elsif (select count(*) from public.offer_clipper_research where user_id=new.user_id and kind=new.kind) >=
      (case when new.kind='wishlist' then 100 else 20 end) then
    raise exception 'Research collection is full' using errcode='23514';
  end if;
  return new;
end; $$;
revoke all on function public.capcar_research_capacity() from public,anon,authenticated;
grant execute on function public.capcar_research_capacity() to service_role;
create trigger capcar_research_capacity before insert on public.offer_clipper_research
for each row execute function public.capcar_research_capacity();
