-- Read-only psql report. Run only against an approved Telegram W066 snapshot.
-- Attribution comes from the first accepted enter, never page views.
-- Authentication is checked at ingress by Edge/direct, not re-proven by this SELECT.
with eligible as (
\if :{?fixture_only}
 select * from fixture_events where scope='verified' and at < :'as_of'::timestamptz
\else
 select e.player_id,e.session_id,p.created_at,e.at,e.kind,e.data
 from vvr.analytics_events e join vvr.players p on p.id=e.player_id
 where not vvr.is_test_player(p.id)
   and not exists(select from vvr.world_boss_admins a where a.telegram_id=p.telegram_id)
   and e.at < :'as_of'::timestamptz and e.session_id is not null
\endif
), firsts as (
 select distinct on (player_id) player_id,session_id,created_at,at as opened,coalesce(nullif(data->>'source',''),'unknown') as tag
 from eligible where kind='enter' and data->>'first'='true'
 order by player_id,at,session_id
), cohort as (
 select *,date_trunc('day',created_at at time zone 'UTC') at time zone 'UTC' as day0
 from firsts where opened >= :'since'::timestamptz and (cardinality(:'tags'::text[])=0 or tag=any(:'tags'::text[]))
), timeline as (
 -- Activity is not restricted to the funnel kinds or its two-hour window.
 -- Include simultaneous events, but never let future activity erase a prior return.
 select c.player_id,c.tag,c.day0,c.created_at,c.opened,c.session_id as first_session,
  e.session_id,e.at,e.kind,e.data,
  max(e.at) filter(where e.session_id=c.session_id) over
   (partition by c.player_id order by e.at range between unbounded preceding and current row) as last_active
 from cohort c join eligible e on e.player_id=c.player_id and e.at>=c.opened
), facts as (
 select player_id,tag,day0,created_at,opened,
  bool_or(initial and ((e.kind='battle' and jsonb_typeof(e.data->'win')='boolean') or (e.kind='battles' and (e.data->>'count')::int>0)) and e.data->>'mode'='campaign') fought,
  bool_or(initial and e.data->>'mode'='campaign' and
    ((e.kind='battle' and e.data->>'win'='true') or
     (e.kind='battles' and (e.data->>'wins')::int>0))) won,
  bool_or(initial and e.kind='stage' and (e.data->>'stage')::int>=2) stage2,
  max((e.data->>'seconds')::int) filter(where initial and e.kind='session') visible,
  bool_or(returning_session
    and e.at<created_at+interval '24 hours') r24,
  bool_or(returning_session
    and e.at>=day0+interval '24 hours' and e.at<day0+interval '48 hours') d1,
  bool_or(returning_session
    and e.at>=day0+interval '168 hours' and e.at<day0+interval '192 hours') d7
 from timeline e
 cross join lateral (select e.session_id=first_session and e.at<opened+interval '2 hours' as initial,
  e.kind='enter' and e.session_id<>first_session and e.at>=last_active+interval '30 minutes' as returning_session) s
 group by player_id,tag,day0,created_at,opened
), mature as (
 select *, opened+interval '2 hours'<=:'as_of'::timestamptz as m,
 created_at+interval '24 hours'<=:'as_of'::timestamptz as m24,
 day0+interval '48 hours'<=:'as_of'::timestamptz as md,
 day0+interval '192 hours'<=:'as_of'::timestamptz as md7 from facts
)
select tag,count(*) as first_entries,count(*) filter(where m) as mature_session,
 count(*) filter(where m and fought) as completed_fight,
 count(*) filter(where m and won) as any_win,
 count(*) filter(where m and stage2) as reached_stage2,
 count(*) filter(where m and visible>=300) as visible_5m_proxy,
 count(*) filter(where m and visible is null) as visibility_unknown,
 count(*) filter(where m24 and r24) as within24_gap30m,count(*) filter(where m24) as eligible24,
 count(*) filter(where md and d1) as calendar_d1_gap30m,count(*) filter(where md) as eligible_d1,
 count(*) filter(where md7 and d7) as calendar_d7_gap30m,count(*) filter(where md7) as eligible_d7
from mature group by tag order by tag;
