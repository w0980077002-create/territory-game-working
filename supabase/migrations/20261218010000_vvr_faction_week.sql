-- #81: optional weekly real-player faction contest; no rewards, wallet or save changes.
insert into vvr.network_features(name,enabled) values('faction_week',false) on conflict do nothing;

create table vvr.faction_week_choices(
 week_start date not null check(extract(isodow from week_start)=1),
 player_id uuid not null references vvr.players(id),
 faction text not null check(faction in ('viking','rome')),
 chosen_at timestamptz not null default statement_timestamp(),
 primary key(week_start,player_id)
);
alter table vvr.faction_week_choices enable row level security;
alter table vvr.faction_week_choices force row level security;
revoke all on vvr.faction_week_choices from public,anon,authenticated,service_role;

-- One verified participant per week. Existing trusted records only; selection is immutable for that week.
-- A fight already completed during this week counts when its player chooses a side.
create function vvr.faction_week_qualified(p_week date)
returns table(player_id uuid,faction text) language sql stable security definer set search_path=pg_catalog as $$
 select c.player_id,c.faction from vvr.faction_week_choices c
 where c.week_start=p_week and not vvr.is_test_player(c.player_id)
 and (
  exists(select 1 from vvr.campaign_boss_attempts a where a.player_id=c.player_id
   and a.verified_at>=(p_week::timestamp at time zone 'UTC')
   and a.verified_at<((p_week+7)::timestamp at time zone 'UTC'))
  or exists(select 1 from vvr.world_boss_participants p
   join vvr.world_boss_events e on e.id=p.event_id
   where p.player_id=c.player_id and e.finished_at>=(p_week::timestamp at time zone 'UTC')
    and e.finished_at<((p_week+7)::timestamp at time zone 'UTC')
    and exists(select 1 from vvr.world_boss_hits h where h.event_id=e.id and h.player_id=c.player_id and h.damage>0))
 )
$$;
revoke all on function vvr.faction_week_qualified(date) from public,anon,authenticated,service_role;

-- Only the existing signed Telegram Edge handler may supply the authenticated player UUID.
-- No client-provided time, score, player id or battle proof is accepted.
create function public.vvr_faction_week(p_player uuid,p_choice text default null,p_week text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 w date:=date_trunc('week',statement_timestamp() at time zone 'UTC')::date;
 own text;
 selection text:='ok';
 excluded boolean;
 result jsonb;
 past jsonb;
begin
 if not exists(select 1 from vvr.players where id=p_player) then
  raise exception 'session_required' using errcode='42501';
 end if;
 if not coalesce((select enabled from vvr.network_features where name='faction_week'),false) then
  return '{"enabled":false}'::jsonb;
 end if;
 if exists(select 1 from vvr.network_sanctions s where s.player_id=p_player and s.kind='network_ban'
  and (s.expires_at is null or s.expires_at>statement_timestamp())) then
  return '{"enabled":false}'::jsonb;
 end if;
 if (p_choice is null)<>(p_week is null) or (p_choice is not null and p_choice not in ('viking','rome')) then
  raise exception 'invalid_faction_choice' using errcode='22023';
 end if;
 excluded:=vvr.is_test_player(p_player);
 if p_choice is not null then
  if excluded then selection:='excluded';
  elsif p_week<>to_char(w,'YYYY-MM-DD') then selection:='week_changed';
  else
   insert into vvr.faction_week_choices(week_start,player_id,faction)
    values(w,p_player,p_choice) on conflict (week_start,player_id) do nothing;
   select c.faction into own from vvr.faction_week_choices c where c.week_start=w and c.player_id=p_player;
   if own<>p_choice then selection:='locked'; end if;
  end if;
 end if;
 select c.faction into own from vvr.faction_week_choices c where c.week_start=w and c.player_id=p_player;
 select jsonb_build_object('enabled',true,'weekStart',to_char(w,'YYYY-MM-DD'),
  'weekEnd',to_char(w+7,'YYYY-MM-DD'),'faction',own,'eligible',not excluded,
  'qualified',coalesce(bool_or(q.player_id=p_player),false),
  'viking',count(*) filter(where q.faction='viking'),'rome',count(*) filter(where q.faction='rome'),
  'selection',selection) into result from vvr.faction_week_qualified(w) q;
 -- The final score of the previous week, only when somebody scored in it.
 select jsonb_build_object('viking',count(*) filter(where q.faction='viking'),'rome',count(*) filter(where q.faction='rome'))
  into past from vvr.faction_week_qualified(w-7) q having count(*)>0;
 return result||jsonb_build_object('last',past);
end;
$$;
revoke all on function public.vvr_faction_week(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.vvr_faction_week(uuid,text,text) to service_role;
notify pgrst,'reload schema';
