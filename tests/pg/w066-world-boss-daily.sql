begin;
do $$
declare r jsonb; e vvr.world_boss_events;
begin
 delete from vvr.world_boss_rewards; delete from vvr.world_boss_hits; delete from vvr.world_boss_participants; delete from vvr.world_boss_events;
 assert not has_function_privilege('anon','public.vvr_world_boss_ensure()','execute');
 r:=public.vvr_world_boss_ensure();
 assert r->>'status'='started' and (r->>'crowd')::int=5,r::text;
 select * into e from vvr.world_boss_events;
 -- 5 expected fighters × 40 hits × 1150 average × 0.6: more than one player can deal in a day.
 assert e.max_hp=138000 and e.hp=e.max_hp and e.ends_at=e.starts_at+interval '24 hours' and e.status='open',to_jsonb(e)::text;
 assert e.max_hp>40*1400*2,'one player cannot kill it alone';
 assert public.vvr_world_boss_ensure()->>'status'='open','one at a time';
 -- Finished early: the next one waits for the next day.
 update vvr.world_boss_events set status='expired',finished_at=clock_timestamp();
 assert public.vvr_world_boss_ensure()->>'status'='wait';
 update vvr.world_boss_events set starts_at=starts_at-interval '25 hours',ends_at=ends_at-interval '25 hours';
 r:=public.vvr_world_boss_ensure();
 assert r->>'status'='started',r::text;
 assert (select count(*) from vvr.world_boss_events)=2 and (select boss from vvr.world_boss_events where status='open')='fire_abyss_lord';
 -- An open boss whose day is over is closed first, then the next one starts.
 update vvr.world_boss_events set starts_at=starts_at-interval '25 hours',ends_at=ends_at-interval '25 hours' where status='open';
 assert public.vvr_world_boss_ensure()->>'status'='started';
 assert (select count(*) from vvr.world_boss_events where status='open')=1;
end $$;
rollback;
