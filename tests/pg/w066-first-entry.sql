-- #81 C2: the first entry is the server's (not the client's flag), a resent event is stored once, and new accounts
-- are counted from vvr.players with calendar D1 (UTC) and a return within 24 hours as separate measures.
begin;
do $$
declare
  owner_id uuid := vvr.resolve_player('34001','Cohort owner');
  a uuid := vvr.resolve_player('34002','Lost first send');
  b uuid := vvr.resolve_player('34003','Same day return');
  c uuid := vvr.resolve_player('34004','No events');
  d uuid := vvr.resolve_player('34005','Late analytics');
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid();
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); e3 uuid := gen_random_uuid();
  r jsonb; batch jsonb; n int;
begin
  insert into vvr.admin_access(player_id,role) values(owner_id,'owner');
  insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
   values(owner_id,'cohortowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour');
  -- Analytics were already running two days ago (coverage starts at the earliest entry anywhere).
  insert into vvr.analytics_events(player_id,session_id,kind,at,data)
   values(owner_id,gen_random_uuid(),'enter',clock_timestamp()-interval '3 days','{"first":true}');

  -- Lost first send: the first launch's batch never arrived; on the next launch the client (which used to mark the first
  -- entry as used locally) sends first=false and a battle. The server still records this as the account's first entry.
  batch:=jsonb_build_array(
   jsonb_build_object('kind','enter','id',e1,'session',s1,'ago',30,'first',false,'version','1.0','stage',1,'source','direct'),
   jsonb_build_object('kind','battle','id',e2,'session',s1,'ago',20,'mode','campaign','win',true,'seconds',14,'stage',1));
  r:=public.vvr_track(a,batch);
  assert (r->>'stored')::int=2, r::text;
  assert (select (data->>'first')::boolean from vvr.analytics_events where player_id=a and kind='enter');
  -- Network failure after the server stored it: the same batch again (and again after an app restart) adds nothing.
  assert (public.vvr_track(a,batch)->>'stored')::int=0;
  assert (public.vvr_track(a,batch)->>'stored')::int=0;
  assert (select count(*) from vvr.analytics_events where player_id=a)=2;
  assert (select count(distinct player_id) from vvr.analytics_events where kind='battle' and event_id=e2)=1;
  -- The id is per player: another player's event with the same id is its own.
  assert (public.vvr_track(b,jsonb_build_array(jsonb_build_object('kind','enter','id',e1,'session',s2,'ago',0,'first',true)))->>'stored')::int=1;
  -- A second entry (new app session) is never first, whatever the client says.
  assert (public.vvr_track(a,jsonb_build_array(jsonb_build_object('kind','enter','id',e3,'session',s3,'ago',0,'first',true)))->>'stored')::int=1;
  assert (select count(*) from vvr.analytics_events where player_id=a and kind='enter' and (data->>'first')::boolean)=1;
  -- Events from older clients without an id are still accepted.
  assert (public.vvr_track(b,jsonb_build_array(jsonb_build_object('kind','stage','session',s2,'ago',0,'stage',2,'level',2)))->>'stored')::int=1;
  -- An account whose first recorded entry comes more than 24 hours after its creation is not a new-player first entry.
  update vvr.players set created_at=clock_timestamp()-interval '30 hours' where id=d;
  perform public.vvr_track(d,jsonb_build_array(jsonb_build_object('kind','enter','session',gen_random_uuid(),'ago',0)));
  assert not (select (data->>'first')::boolean from vvr.analytics_events where player_id=d and kind='enter');

  -- Cohort: a, b, c created at 01:00 UTC the day before yesterday; d an hour ago (its next day has not come).
  update vvr.players set created_at=clock_timestamp()-interval '1 hour' where id=d;
  update vvr.players set created_at=date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC'-interval '2 days'+interval '1 hour'
   where id in (a,b,c);
  update vvr.analytics_events set at=(select created_at from vvr.players where id=a)+interval '1 minute' where player_id=a and session_id=s1;
  -- a: a second session 20 hours after creation (on the creation day), nothing on the next UTC day.
  update vvr.analytics_events set at=(select created_at from vvr.players where id=a)+interval '20 hours' where player_id=a and session_id=s3;
  -- b: first entry 2 s before its account row (queued before login finished), back the next UTC day in a new session.
  update vvr.analytics_events set at=(select created_at from vvr.players where id=b)-interval '2 seconds' where player_id=b;
  insert into vvr.analytics_events(player_id,session_id,kind,at,data)
   values(b,gen_random_uuid(),'enter',(select created_at from vvr.players where id=b)+interval '1 day','{"first":false}');
  -- Isolate the cohort from players other test files left behind: theirs predate the window, their entries start now.
  update vvr.players set created_at=clock_timestamp()-interval '400 days' where id not in (owner_id,a,b,c,d);
  update vvr.analytics_events set at=clock_timestamp() where kind='enter' and player_id not in (owner_id,a,b,c,d);
  r:=public.vvr_analytics_report_scoped(owner_id,14,'real');
  -- c had no events at all: counted as an account, not given any entry.
  assert r->'accounts'->>'created'='4' and r->'accounts'->>'entered'='3', r::text;
  assert r->'accounts'->>'firstEntry'='2', r::text;
  -- Calendar D1 (UTC): a, b, c have a finished next day; only b came back on it. d's next day has not come.
  assert r->'d1Calendar'->>'eligible'='3' and r->'d1Calendar'->>'returned'='1', r::text;
  -- Within 24 hours: a returned in a new session after 20 h; b's return is 24 h after creation, not within.
  assert r->'return24h'->>'eligible'='3' and r->'return24h'->>'returned'='1', r::text;
  -- Earlier keys are still there.
  assert r ? 'd1' and r ? 'newPlayers' and r ? 'funnel';
  -- An account created before analytics were collected is outside the cohort.
  update vvr.players set created_at=clock_timestamp()-interval '10 days' where id=c;
  assert public.vvr_analytics_report_scoped(owner_id,14,'real')->'accounts'->>'created'='3';
end $$;
rollback;
