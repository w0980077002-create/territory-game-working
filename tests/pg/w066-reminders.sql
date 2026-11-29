begin;
do $$
declare a uuid:=vvr.resolve_player('57001','Reminder A'); b uuid:=vvr.resolve_player('57002','Reminder B'); n int;
begin
 delete from vvr.world_boss_rewards; delete from vvr.world_boss_hits; delete from vvr.world_boss_participants; delete from vvr.world_boss_events;
 assert not has_function_privilege('anon','public.vvr_reminder_schedule(uuid,text,timestamptz)','execute');
 assert not has_function_privilege('service_role','vvr.reminder_tick()','execute');
 set local role service_role;
 -- Off by default: nothing is stored.
 assert public.vvr_reminder_schedule(a,'ships',clock_timestamp()+interval '1 hour')->>'status'='off';
 assert public.vvr_reminder_opt(a,true)->>'enabled'='true';
 assert public.vvr_reminder_schedule(a,'ships',clock_timestamp()+interval '1 minute')->>'status'='ignored','too soon';
 assert public.vvr_reminder_schedule(a,'ships',clock_timestamp()+interval '3 days')->>'status'='ignored','too far';
 assert public.vvr_reminder_schedule(a,'ships',clock_timestamp()+interval '1 hour')->>'status'='ok';
 assert public.vvr_reminder_schedule(a,'horn',clock_timestamp()+interval '2 hours')->>'status'='ok';
 assert public.vvr_reminder_opt(b,true)->>'enabled'='true';
 reset role;
 -- Not due yet.
 assert (select count(*) from vvr.reminder_collect())=0;
 -- Ships due: sent once.
 assert (select count(*) from vvr.reminder_collect(clock_timestamp()+interval '61 minutes'))=1;
 assert (select count(*) from vvr.reminder_collect(clock_timestamp()+interval '62 minutes'))=0,'sent once';
 -- A new world boss invites both opted-in players, but A already had 2 today? No: A had 1, so A gets the boss too.
 perform public.vvr_world_boss_ensure();
 select count(*) into n from vvr.reminder_collect(clock_timestamp()+interval '63 minutes');
 assert n=2,n::text;
 -- A has now 2 messages in 24 hours: the Horn waits.
 assert (select count(*) from vvr.reminder_collect(clock_timestamp()+interval '3 hours'))=0,'daily cap';
 -- Playing right now: nothing is sent.
 update vvr.reminders set sent_at=null,due_at=clock_timestamp()-interval '1 minute' where player_id=b;
 insert into vvr.analytics_events(player_id,session_id,kind,at,data) values(b,gen_random_uuid(),'session',clock_timestamp(),'{"seconds":5}');
 assert (select count(*) from vvr.reminder_collect())=0,'not while playing';
 -- Switched off: nothing.
 delete from vvr.analytics_events where player_id=b;
 update vvr.reminder_settings set enabled=false where player_id=b;
 assert (select count(*) from vvr.reminder_collect())=0;
end $$;
rollback;
