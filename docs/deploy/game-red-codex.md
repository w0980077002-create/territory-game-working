# Развёртывание серверной Верфи (игровые красные алмазы) · инструкция для Codex

_06.12.2026 · PR #190 · проект Supabase W066 `cemifozgxyhnbknsexzt`._

Каждый шаг выполняется только после того, как владелец разрешил именно его. Финансовые функции не включаются ни на одном шаге: обеспеченные красные, конвертация в USDT/TON, выводы и выплаты остаются выключенными. Сброс тестовых алмазов и драккаров утверждён владельцем при отсутствии оплаченных активов (раздел 7).

## Решения владельца (06.12.2026)

Эти решения обязательны для всех следующих шагов:

1. **1 обеспеченный красный алмаз = 1 USDT.**
2. **Минимальная единица учёта — 0,0001 алмаза.** `vvr.red_wallets` и связанные таблицы хранят целые единицы по 0,0001, то есть `10000` единиц = 1 алмаз = 1 USDT. Дробные значения мельче 0,0001 не начисляются.
3. **Скорость добычи согласовывается отдельно**, на основании экономики проекта. Нынешние правила (1 красный в час за уровень драккара, запас 12 часов) относятся только к тестовым игровым алмазам. Для обеспеченных алмазов скорость не утверждена. До отдельного решения владельца не включать их добычу и не менять ставки.
4. **Тестовые алмазы и драккары полностью сбрасываются при отсутствии оплаченных активов** (раздел 7). Тестовые алмазы в USDT не конвертируются никогда.
5. **Выпуск обеспеченных алмазов не превышает доступное обеспечение казны.** Сумма всех обеспеченных остатков и удержаний не может быть больше подтверждённого фонда `vvr.red_controls.fund`. Проверка перед любым начислением и после него:

   ```sql
   select c.fund,
          coalesce(sum(w.available+w.held),0) as issued,
          c.fund >= coalesce(sum(w.available+w.held),0) as covered
   from vvr.red_controls c left join vvr.red_wallets w on true group by c.fund;
   -- covered обязан быть true; иначе начисления остановить и сообщить владельцу
   ```

   Фонд пополняется только по подтверждённым поступлениям казны. Без решения владельца его не увеличивать.

## 0. Что меняется

| Часть | Файл |
| --- | --- |
| Миграция | `supabase/migrations/20261206000000_vvr_game_red.sql` |
| Edge Function | `supabase/functions/vvr-community/index.ts`, действие `game_red` |
| Клиент | `src/ui/ShipyardRed.tsx`, `src/core/gameRed.ts`, блокировка в `src/core/store.ts`, переводы `src/i18n/en.json` |
| Скрипт обнуления | `scripts/ops/red-reset.sql` |

Поведение после выпуска:

- Сборка Pages содержит `VITE_VVR_COMMUNITY_URL`, поэтому красные алмазы драккаров существуют только на сервере.
- Локальный баланс устройства нельзя ни собрать, ни потратить. Отредактированное сохранение, старая копия и второе устройство ничего не дают.
- Каждый серверный счёт открывается со стартовым драккаром уровня 1. Уровни и баланс, которые сообщает устройство, только записываются в журнал как свидетельство.

## 1. Слияние

**Слияние PR #190 = production-деплой.** `codex-pages.yml` запускается на push в `codex-build` при изменениях в `src/**` и публикует Pages. Поэтому сливать PR можно только после шагов 3 и 4 (миграция и функция уже в production) и с разрешения владельца на выпуск. Ветка `codex-build` на 06.12 ушла вперёд (PR #191), но конфликтов с PR #190 нет: `mergeable_state=clean`.

1. Дождаться зелёных проверок на последнем коммите PR #190: `validate`, `sql`, `windows`, `arena`.
2. Слить PR #190 в `codex-build` **только через squash**. В истории ветки PR есть коммит с роликами (около 43 МБ). Squash оставляет его вне `codex-build`.
3. Ролики закреплены в отдельной ветке `promo-videos-2026-12`. Эту ветку не удалять и не сливать.

Итоговый порядок: **3 → 4 → проверка → 1 (squash) → 8 → 7**.

## 2. Порядок относительно Pages

Миграция и функция публикуются **до** выпуска клиента. Причина: новый клиент в production сразу работает с сервером, и без функции `game_red` игроки увидят закрытую карточку «Нет связи с сервером».

Миграцию и функцию можно опубликовать раньше слияния. Старый клиент не вызывает `game_red`, а остальные действия функции не меняются.

## 3. Миграция

Применить файл `supabase/migrations/20261206000000_vvr_game_red.sql` целиком, одной транзакцией, под именем `20261206000000_vvr_game_red`. Подойдёт `supabase db push` из `codex-build` либо `apply_migration` с этим именем.

Миграция только добавляет объекты, существующие данные она не меняет:

- флаг `shipyard_red` со значением `false`;
- таблицы `vvr.game_red_accounts`, `vvr.game_red_journal`, `vvr.red_reset_runs`, `vvr.red_reset_backup`;
- функции.

Проверка после применения (только чтение):

```sql
select name, enabled from vvr.network_features where name in ('shipyard_red','red_rewards','shipyard_stars');
-- ожидается: shipyard_red=false, red_rewards=false, shipyard_stars без изменений
select count(*) from vvr.game_red_accounts;   -- 0
select count(*) from vvr.game_red_journal;    -- 0
select has_function_privilege('service_role','public.vvr_game_red(uuid,text,uuid,jsonb)','execute');  -- true
select has_function_privilege('service_role','vvr.red_reset_apply(uuid,text)','execute');             -- false
select enabled, withdrawals_enabled from vvr.red_controls;  -- false, false
```

## 4. Edge Function `vvr-community`

Опубликовать из слитого `codex-build` (или из головы PR #190 до слияния):

```
supabase functions deploy vvr-community --project-ref cemifozgxyhnbknsexzt --no-verify-jwt
```

- `verify_jwt=false` указан в `supabase/config.toml`: функция сама проверяет сессию W066.
- Секреты не меняются, новых секретов нет.

Перед публикацией сверить, что production-версия функции не новее кода в ветке. Сравнить её с `get_edge_function`: если в production есть правки, которых нет в `codex-build`, остановиться и сообщить владельцу.

Проверка: войти в игру тестовым или администраторским аккаунтом в Telegram и открыть Верфь. Должны появиться серверный баланс 0, драккар «ур. 1» и запись `open` в журнале:

```sql
select player_id, kind, delta, balance_after, detail, at from vvr.game_red_journal order by id desc limit 5;
```

## 5. Флаг `shipyard_red`

Пока флаг выключен, серверный счёт открыт только администраторам и строкам `vvr.test_players`. Остальные игроки видят закрытую карточку «Добыча красных алмазов переходит на сервер игры и откроется после запуска». Их локальные красные сохранены, но не тратятся.

Флаг включается **только по отдельному разрешению владельца**, после приёмки тестовым аккаунтом:

```sql
update vvr.network_features set enabled=true where name='shipyard_red';
```

Флаги `red_rewards`, `red_controls.enabled`, `red_controls.withdrawals_enabled` и `shipyard_stars` не трогать.

## 6. Уровни драккаров (по решению владельца)

Сервер не верит уровням с устройства: все счета начинаются с `{1}`.

Если владелец решит вернуть честным игрокам прежний флот, сначала нужно посмотреть свидетельства:

```sql
select player_id, detail->'legacyLevelsReported' as levels, detail->>'legacyBalanceReported' as balance, at
from vvr.game_red_journal where kind='open' order by at;
```

Затем уровни выставляются вручную для каждого одобренного игрока. Допускается не больше 3 кораблей, каждый уровня 1–5:

```sql
update vvr.game_red_accounts set levels='{3,2}', updated_at=now() where player_id='<uuid>';
```

Без решения владельца ничего не менять.

## 7. Обнуление

**Решение владельца от 06.12.2026:** полный сброс тестовых красных алмазов и драккаров перед коммерческим запуском утверждён, **если нет оплаченных активов**. Выполняет Codex после выпуска и до коммерческого запуска. Claude обнуление не выполняет.

Финансовая модель — в разделе «Решения владельца» в начале документа. Тестовые красные в USDT не конвертируются.

Условие «нет оплаченных активов» проверяется до preview. Все запросы должны вернуть 0, иначе остановиться и сообщить владельцу:

```sql
select (select count(*) from vvr.red_deposits)
     + (select count(*) from vvr.red_withdrawals)
     + (select count(*) from vvr.red_awards)
     + (select count(*) from vvr.red_spends)
     + (select count(*) from vvr.red_wallets where available>0 or held>0) as paid_red_assets;
select count(*) from vvr.finance_ledger where kind in ('crypto_income','player_payout','prize_fund','referral_reward') or unit in ('TON','USDT');  -- 0: нет криптодоходов и выплат
```

Сброс драккаров. Функции обнуления сбрасывают баланс и запас на кораблях, но не уровни. Уровни возвращаются к стартовому `{1}` отдельным шагом, с копией:

```sql
create table if not exists vvr.red_reset_levels_backup as
 select '<run>'::uuid as run_id, player_id, levels, statement_timestamp() as at from vvr.game_red_accounts where levels<>'{1}';
update vvr.game_red_accounts set levels='{1}', revision=revision+1, updated_at=now() where levels<>'{1}';
-- откат: update vvr.game_red_accounts a set levels=b.levels from vvr.red_reset_levels_backup b where b.player_id=a.player_id and b.run_id='<run>';
```

Локальные драккары и красные на устройствах в сборке с сервером ничего не добывают и не тратятся. При открытии Верфи устройство переносит локальные красные в резервную копию сохранения. Отдельный сброс сохранений не нужен и запрещён.

Сценарий и проверочные запросы: `scripts/ops/red-reset.sql`.

1. `select vvr.red_reset_preview('<заметка>');` создаёт запуск и показывает итог. Балансы не меняются.
2. Записать итог preview и номер запуска в Issue #81. Если `backedAvailable>0` или есть удержания, остановиться: это оплаченные активы.
3. Применить: `select vvr.red_reset_apply('<run>','RESET <run>');`, затем сбросить уровни (см. выше).
4. Если владелец передумал до применения: `select vvr.red_reset_cancel('<run>');`.
5. Откат после применения: `select vvr.red_reset_restore('<run>','RESTORE <run>');`.

Обнуление касается только игровых красных (баланс и запас на кораблях) и `red_wallets.available`. Золото, самоцветы, Stars, покупки, экипировка, уровни и прочие сохранения не меняются. Устройства получают сведения о запуске при открытии Верфи и переносят локальные красные в резервную копию внутри сохранения.

## 8. Выпуск клиента

Обычный деплой Pages из `codex-build` (`codex-pages.yml`). Переменная `VVR_COMMUNITY_URL` должна указывать на `https://cemifozgxyhnbknsexzt.supabase.co/functions/v1/vvr-community`. После выпуска проверить в Telegram на телефоне:

- RU и EN: на Верфи нет русского текста в английской версии;
- администратор: сбор и обмен 20 красных на печать проходят один раз;
- обычный игрок при выключенном флаге: закрытая карточка, кнопок сбора и обмена нет.

## 9. Запрещено

- Включать `red_rewards`, обеспеченные красные, конвертацию, выводы и выплаты.
- Выполнять `red_reset_apply` при наличии оплаченных активов или до выпуска клиента.
- Включать `shipyard_red` без отдельного разрешения владельца.
- Начислять обеспеченные алмазы сверх фонда `red_controls.fund` и менять скорость добычи без решения владельца.
- Удалять или менять сохранения, платежи и запись `vvr_admin_mail`.
- Изменять TERRITORY.
- Сливать PR не через squash. Удалять ветку `promo-videos-2026-12`.
