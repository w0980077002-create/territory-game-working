-- Seasons rolled only by hand: after the last one ended, Arena wins and world boss damage were silently dropped
-- from rankings. A new 28-day season now starts by itself when the first result arrives after the previous one,
-- and every rating season gets a matching game season for the season pass and badge.
create function vvr.ensure_season(p_at timestamptz)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare last_end timestamptz; n integer; names constant text[]:=array['Сезон Севера','Сезон Рима','Сезон Драккаров','Сезон Валгаллы','Сезон Легионов','Сезон Штормов'];
begin
 if p_at is null or exists(select from vvr.seasons where p_at>=starts_at and p_at<ends_at) then return; end if;
 perform pg_advisory_xact_lock(hashtextextended('vvr.ensure_season',0));
 select max(ends_at),count(*) into last_end,n from vvr.seasons;
 -- Only roll forward from the last season; an old event before it stays unranked as before.
 if last_end is null or p_at<last_end then return; end if;
 for k in 1..24 loop
  exit when p_at<last_end;
  insert into vvr.seasons(name,starts_at,ends_at) values(names[1+(n%array_length(names,1))],last_end,last_end+interval '28 days');
  last_end:=last_end+interval '28 days';n:=n+1;
 end loop;
end;
$$;
revoke all on function vvr.ensure_season(timestamptz) from public,anon,authenticated,service_role;

create function vvr.mirror_assortment_season()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into vvr.assortment_seasons(title,starts_at,ends_at) values(new.name,new.starts_at,new.ends_at);
 return new;
end;
$$;
revoke all on function vvr.mirror_assortment_season() from public,anon,authenticated,service_role;
create trigger mirror_assortment_season after insert on vvr.seasons for each row execute function vvr.mirror_assortment_season();
-- The running rating season gets its game season now.
insert into vvr.assortment_seasons(title,starts_at,ends_at)
 select s.name,s.starts_at,s.ends_at from vvr.seasons s where s.ends_at>clock_timestamp()
  and not exists(select from vvr.assortment_seasons a where a.starts_at<s.ends_at and a.ends_at>s.starts_at);

create or replace function vvr.record_score(p_player uuid,p_metric text,p_event uuid,p_points bigint,p_occurred_at timestamptz)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare active uuid;
begin
  if p_player is null or p_event is null or p_metric is null or p_metric not in ('world_boss_damage','arena_wins') or
    p_points is null or p_points not between 1 and 1000000000 or (p_metric='arena_wins' and p_points<>1) or
    p_occurred_at is null or p_occurred_at>clock_timestamp() then
    raise exception 'invalid_score' using errcode='22023';
  end if;
  perform vvr.ensure_season(p_occurred_at);
  select id into active from vvr.seasons where p_occurred_at>=starts_at and p_occurred_at<ends_at;
  if not found then return false; end if;
  insert into vvr.score_events values (p_player,p_metric,p_event,active,p_points,p_occurred_at) on conflict do nothing;
  if not found then
    if not exists(select 1 from vvr.score_events where player_id=p_player and metric=p_metric and source_id=p_event
      and points=p_points and occurred_at=p_occurred_at and season_id=active) then
      raise exception 'score_conflict' using errcode='23505';
    end if;
    return false;
  end if;
  insert into vvr.season_totals values(active,p_metric,p_player,p_points)
    on conflict(season_id,metric,player_id) do update set points=vvr.season_totals.points+excluded.points;
  return true;
end;
$$;
