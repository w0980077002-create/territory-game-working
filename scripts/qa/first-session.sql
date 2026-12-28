-- SELECT only. Input must already be limited to signed, persistent, non-QA
-- Telegram sessions with validated provenance. Keep unknown sources separate.
-- fixture_events mirrors analytics_events plus account creation and scope.
with eligible as (
 select * from fixture_events
 where scope='verified' and at < :'as_of'::timestamptz
), firsts as (
 select distinct on (player_id) player_id,session_id,created_at,at as opened,data->>'source' as tag
 from eligible where kind='enter' and data->>'first'='true'
 order by player_id,at,session_id
), cohort as (
 select *,date_trunc('day',created_at at time zone 'UTC') at time zone 'UTC' as day0
 from firsts where opened >= :'since'::timestamptz and tag=any(:'tags'::text[])
), facts as (
 select c.player_id,c.tag,c.day0,c.created_at,c.opened,
  bool_or(initial and e.kind in ('battle','battles') and e.data->>'mode'='campaign') fought,
  bool_or(initial and e.data->>'mode'='campaign' and
    ((e.kind='battle' and e.data->>'win'='true') or
     (e.kind='battles' and (e.data->>'wins')::int>0))) won,
  bool_or(initial and e.kind='stage' and (e.data->>'stage')::int>=2) stage2,
  max((e.data->>'seconds')::int) filter(where initial and e.kind='session') visible,
  bool_or(e.kind='enter' and e.session_id<>c.session_id and e.at>c.opened
    and e.at<c.created_at+interval '24 hours') r24,
  bool_or(e.kind='enter' and e.session_id<>c.session_id and e.at>c.opened
    and e.at>=c.day0+interval '24 hours' and e.at<c.day0+interval '48 hours') d1
 from cohort c join eligible e on e.player_id=c.player_id and e.at>=c.opened
 cross join lateral (select e.session_id=c.session_id and e.at<c.opened+interval '2 hours' as initial) s
 group by c.player_id,c.tag,c.day0,c.created_at,c.opened
), mature as (
 select *, opened+interval '2 hours'<=:'as_of'::timestamptz as m,
 created_at+interval '24 hours'<=:'as_of'::timestamptz as m24,
 day0+interval '48 hours'<=:'as_of'::timestamptz as md from facts
)
select tag,count(*) as first_entries,count(*) filter(where m) as mature_session,
 count(*) filter(where m and fought) as completed_fight,
 count(*) filter(where m and won) as any_win,
 count(*) filter(where m and stage2) as reached_stage2,
 count(*) filter(where m and visible>=300) as visible_5m_proxy,
 count(*) filter(where m and visible is null) as visibility_unknown,
 count(*) filter(where m24 and r24) as within24,count(*) filter(where m24) as eligible24,
 count(*) filter(where md and d1) as calendar_d1,count(*) filter(where md) as eligible_d1
from mature group by tag order by tag;
