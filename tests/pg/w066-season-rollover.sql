begin;
do $$
declare p uuid:=vvr.resolve_player('56001','Season roller'); last_end timestamptz; n int;
begin
 delete from vvr.season_totals; delete from vvr.score_events;
 delete from vvr.assortment_orders; delete from vvr.assortment_seasons; delete from vvr.seasons;
 insert into vvr.seasons(name,starts_at,ends_at) values('Сезон Севера',clock_timestamp()-interval '60 days',clock_timestamp()-interval '32 days');
 assert (select count(*) from vvr.assortment_seasons)=1,'every rating season gets a game season';
 -- A result after the last season starts the next ones up to now and is ranked.
 assert vvr.record_score(p,'arena_wins',gen_random_uuid(),1,clock_timestamp()-interval '1 minute');
 select count(*),max(ends_at) into n,last_end from vvr.seasons;
 assert n=3 and last_end>clock_timestamp(),n::text;
 assert (select name from vvr.seasons order by starts_at desc limit 1)='Сезон Драккаров';
 assert (select count(*) from vvr.assortment_seasons)=3;
 assert (select count(*) from vvr.score_events where player_id=p)=1;
 -- Events before the first season stay unranked as before.
 assert not vvr.record_score(p,'arena_wins',gen_random_uuid(),1,clock_timestamp()-interval '90 days');
 assert (select count(*) from vvr.seasons)=3;
 assert public.vvr_assortment_state(p)->'season'->>'participation'='1';
end $$;
rollback;
