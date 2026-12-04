begin;
alter table public.offer_clipper_connections
 add column garage_access boolean not null default false,
 add column ai_access boolean not null default false,
 add column ai_day date,
 add column ai_count integer not null default 0 check(ai_count between 0 and 10),
 add column last_ai_at timestamptz;
alter table public.offer_clipper_offers
 add column watch_enabled boolean not null default false,
 add column next_check_at timestamptz,
 add column watch_status text check(watch_status in ('pending','available','missing','unavailable')),
 add column last_watch_at timestamptz,
 add column alert_at timestamptz,
 add column alert_kind text check(alert_kind in ('drop','target')),
 add column extra_costs numeric check(extra_costs between 0 and 1000000),
 add column build_target jsonb check(build_target is null or (jsonb_typeof(build_target)='object' and octet_length(build_target::text)<=1024));
create index offer_clipper_watch_due on public.offer_clipper_offers(next_check_at) where watch_enabled;

-- Serialize recaptures and price-watch changes for this owner's exact saved item.
create function public.save_clipper_observation(p_user uuid,p_key text,p_entry jsonb,p_at timestamptz,p_extra numeric)
returns void language plpgsql security invoker set search_path='' as $$
declare old_row public.offer_clipper_offers%rowtype; merged jsonb; hist jsonb; old_price numeric; new_price numeric; target_price numeric;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,628947));
 select * into old_row from public.offer_clipper_offers where user_id=p_user and offer_key=p_key for update;
 if not found then
   insert into public.offer_clipper_offers(user_id,offer_key,entry,saved_at,extra_costs) values(p_user,p_key,p_entry,p_at,p_extra);
   return;
 end if;
 if (old_row.entry->>'checkedAt')::timestamptz >= p_at then return; end if;
 old_price := (old_row.entry->>'price')::numeric; new_price := (p_entry->>'price')::numeric;
 target_price := (old_row.entry->>'target')::numeric;
 hist := coalesce(old_row.entry->'history','[]'::jsonb);
 if old_price <> new_price then hist := hist || jsonb_build_array(jsonb_build_object('price',new_price,'at',p_entry->>'checkedAt')); end if;
 select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into hist from
 (select value,ord from jsonb_array_elements(hist) with ordinality as h(value,ord) order by ord desc limit 30) h;
 merged := p_entry || jsonb_build_object('history',hist,'target',coalesce(old_row.entry->'target','null'::jsonb));
 update public.offer_clipper_offers set entry=merged,saved_at=p_at,extra_costs=p_extra,
 alert_at=case when (target_price is not null and old_price>target_price and new_price<=target_price) or new_price<old_price then p_at else alert_at end,
 alert_kind=case when target_price is not null and old_price>target_price and new_price<=target_price then 'target' when new_price<old_price then 'drop' else alert_kind end
 where user_id=p_user and offer_key=p_key;
end $$;
revoke all on function public.save_clipper_observation(uuid,text,jsonb,timestamptz,numeric) from public,anon,authenticated;
grant execute on function public.save_clipper_observation(uuid,text,jsonb,timestamptz,numeric) to service_role;

create function public.configure_clipper_watch(p_user uuid,p_key text,p_target numeric,p_enabled boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,628947));
 if p_target is not null and (p_target <= 0 or p_target > 1000000) then raise exception 'Invalid watch target' using errcode='23514'; end if;
 if p_enabled and (select count(*) from public.offer_clipper_offers where user_id=p_user and watch_enabled and offer_key<>p_key)>=10 then
   raise exception 'Watch limit reached' using errcode='23514';
 end if;
 update public.offer_clipper_offers set entry=jsonb_set(entry,'{target}',coalesce(to_jsonb(p_target),'null'::jsonb)),watch_enabled=p_enabled,
 next_check_at=case when p_enabled then now() else null end,watch_status=case when p_enabled then 'pending' else null end,
 alert_at=null,alert_kind=null
 where user_id=p_user and offer_key=p_key;
 return found;
end $$;
revoke all on function public.configure_clipper_watch(uuid,text,numeric,boolean) from public,anon,authenticated;
grant execute on function public.configure_clipper_watch(uuid,text,numeric,boolean) to service_role;

create function public.consume_clipper_ai(p_user uuid,p_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.offer_clipper_connections set ai_day=(now() at time zone 'UTC')::date,
 ai_count=case when ai_day=(now() at time zone 'UTC')::date then ai_count+1 else 1 end,last_ai_at=now()
 where user_id=p_user and token_hash=p_hash and expires_at>now() and ai_access
 and (last_ai_at is null or last_ai_at<now()-interval '1 minute')
 and (ai_day is distinct from (now() at time zone 'UTC')::date or ai_count<10);
 return found;
end $$;
revoke all on function public.consume_clipper_ai(uuid,text) from public,anon,authenticated;
grant execute on function public.consume_clipper_ai(uuid,text) to service_role;
commit;
