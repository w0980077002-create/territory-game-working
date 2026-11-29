-- Telegram reminders, opt-in: the bot writes when ships return, the Horn of Trophies is full or a world boss appears.
-- The player switches them on in the game (Telegram asks to allow messages from the bot). At most 2 a day, none while
-- the player is in the game. Every 10 minutes pg_cron also starts the daily world boss, so it appears without visitors.
create table vvr.reminder_settings (
 player_id uuid primary key references vvr.players(id),
 enabled boolean not null,
 updated_at timestamptz not null default clock_timestamp()
);
create table vvr.reminders (
 player_id uuid not null references vvr.players(id),
 kind text not null check(kind in ('ships','horn','boss')),
 due_at timestamptz not null,
 sent_at timestamptz,
 primary key(player_id,kind)
);
create index reminders_due on vvr.reminders(due_at) where sent_at is null;
alter table vvr.reminder_settings enable row level security;
alter table vvr.reminders enable row level security;
revoke all on vvr.reminder_settings,vvr.reminders from public,anon,authenticated,service_role;

/** Player: switch reminders on or off. */
create function public.vvr_reminder_opt(p_player uuid,p_enabled boolean)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 insert into vvr.reminder_settings(player_id,enabled) values(p_player,coalesce(p_enabled,false))
  on conflict(player_id) do update set enabled=excluded.enabled,updated_at=clock_timestamp()
 returning jsonb_build_object('status','ok','enabled',enabled)
$$;

/** Player: the game reports when its ships return or the Horn fills (5 minutes to 48 hours ahead). */
create function public.vvr_reminder_schedule(p_player uuid,p_kind text,p_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if p_kind not in ('ships','horn') or p_at is null or p_at<clock_timestamp()+interval '5 minutes'
  or p_at>clock_timestamp()+interval '48 hours' then return '{"status":"ignored"}'; end if;
 if not exists(select from vvr.reminder_settings where player_id=p_player and enabled) then return '{"status":"off"}'; end if;
 insert into vvr.reminders(player_id,kind,due_at) values(p_player,p_kind,p_at)
  on conflict(player_id,kind) do update set due_at=excluded.due_at,sent_at=null;
 return '{"status":"ok"}';
end;
$$;

/** Picks the reminders to send now and marks them sent. Separate from sending so it can be tested without pg_net. */
create function vvr.reminder_collect(p_now timestamptz default clock_timestamp())
returns table(telegram_id text,message text) language plpgsql security definer set search_path=pg_catalog as $$
declare boss vvr.world_boss_events;
begin
 -- A boss that opened in the last 3 hours: invite opted-in players who have not hit it yet.
 select * into boss from vvr.world_boss_events where status='open' and starts_at>p_now-interval '3 hours' order by starts_at desc limit 1;
 if found then
  insert into vvr.reminders(player_id,kind,due_at)
   select s.player_id,'boss',boss.starts_at from vvr.reminder_settings s
   where s.enabled and not exists(select from vvr.world_boss_hits h where h.event_id=boss.id and h.player_id=s.player_id)
  on conflict(player_id,kind) do update set due_at=excluded.due_at,sent_at=null
   where vvr.reminders.due_at<excluded.due_at;
 end if;
 return query
 with due as (
  select r.player_id,r.kind from vvr.reminders r join vvr.reminder_settings s on s.player_id=r.player_id and s.enabled
  where r.sent_at is null and r.due_at<=p_now and r.due_at>p_now-interval '12 hours'
   -- not while playing, and at most 2 messages a day
   and not exists(select from vvr.analytics_events e where e.player_id=r.player_id and e.at>p_now-interval '30 minutes')
   and (select count(*) from vvr.reminders x where x.player_id=r.player_id and x.sent_at>p_now-interval '24 hours')<2
  for update of r skip locked
 ), sent as (
  update vvr.reminders r set sent_at=p_now from due where r.player_id=due.player_id and r.kind=due.kind
  returning r.player_id,r.kind
 )
 select p.telegram_id,case sent.kind
   when 'ships' then '⛵ Корабли вернулись из рейса — добыча ждёт в гавани.'
   when 'horn' then '📯 Рог Трофеев полон — заберите добычу, чтобы заряды не пропадали.'
   else '⚔️ Появился мировой босс '||coalesce(boss.title,'')||'! Ударьте вместе со всеми — награду получают все участники.' end
 from sent join vvr.players p on p.id=sent.player_id;
end;
$$;

/** pg_cron, every 10 minutes: start today's world boss if due, then send due reminders through the Bot API. */
create function vvr.reminder_tick()
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare token text:=vvr.auth_secrets()->>'botToken'; r record; n integer:=0;
begin
 perform public.vvr_world_boss_ensure();
 if token is null or token='' then return 0; end if;
 for r in select * from vvr.reminder_collect() loop
  perform net.http_post(url:='https://api.telegram.org/bot'||token||'/sendMessage',
   body:=jsonb_build_object('chat_id',r.telegram_id,'text',r.message,'reply_markup',jsonb_build_object('inline_keyboard',
    jsonb_build_array(jsonb_build_array(jsonb_build_object('text','Играть','url','https://t.me/VikingRomeGame?startapp=src_reminder'))))),
   headers:='{"Content-Type":"application/json"}'::jsonb);
  n:=n+1;
 end loop;
 return n;
end;
$$;

revoke all on function vvr.reminder_collect(timestamptz),vvr.reminder_tick() from public,anon,authenticated,service_role;
revoke all on function public.vvr_reminder_opt(uuid,boolean),public.vvr_reminder_schedule(uuid,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.vvr_reminder_opt(uuid,boolean),public.vvr_reminder_schedule(uuid,text,timestamptz) to service_role;

-- Scheduler where the platform provides it (W066); the isolated test database has neither extension.
do $$
begin
 if exists(select from pg_available_extensions where name='pg_cron') and exists(select from pg_available_extensions where name='pg_net') then
  execute 'create extension if not exists pg_net';
  execute 'create extension if not exists pg_cron';
  execute $q$select cron.schedule('vvr-reminders','*/10 * * * *','select vvr.reminder_tick()')$q$;
 end if;
end $$;
notify pgrst,'reload schema';
