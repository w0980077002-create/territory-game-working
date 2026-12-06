-- Full reset of red diamonds · run ONLY after the owner's separate confirmation, from the Supabase SQL editor.
-- Touches: vvr.game_red_accounts (balance, stock on ships) and vvr.red_wallets.available.
-- Never touches: gold, gems, paid gems, Stars, purchases, items, levels, device saves on the server.
-- Device saves mirror the run on the next visit to the Shipyard (balance moved to a per-run backup in the save).

-- 1. Read-only audit (safe to run at any time).
select count(*) accounts, coalesce(sum(balance),0) balance, coalesce(round(sum(stored),6),0) on_ships,
       count(*) filter (where balance>0 or stored>0) with_red
  from vvr.game_red_accounts;
select count(*) wallets, coalesce(sum(available),0) available, coalesce(sum(held),0) held from vvr.red_wallets;
select kind, count(*), sum(delta) from vvr.game_red_journal group by kind order by kind;

-- 2. Preview: records a run with the full per-player list and the split by origin (test / admin / player).
--    Changes no balance. Copy the returned run id and confirmation text.
-- select vvr.red_reset_preview('Full red reset before launch');

-- 3. Apply (only with the owner's confirmation). Backs up every non-zero balance, zeroes it,
--    writes a 'reset' line per player in the journal. Refused while any backed red is held for a withdrawal.
-- select vvr.red_reset_apply('<run id>','RESET <run id>');

-- 3b. Abandon a preview instead of applying it.
-- select vvr.red_reset_cancel('<run id>');

-- 4. Check the result.
-- select * from vvr.red_reset_runs order by created_at desc limit 3;
-- select count(*), sum(game_balance), sum(backed_available) from vvr.red_reset_backup where run_id='<run id>';

-- 5. Restore (if needed): adds the backed-up amounts back on top of what players earned since the reset,
--    writes a 'restore' line per player; devices give back their local backup on the next Shipyard visit.
-- select vvr.red_reset_restore('<run id>','RESTORE <run id>');
