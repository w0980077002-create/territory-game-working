# Сборки Edge-функции vvr-campaign

Служебная ветка: файлы нужны только на время выкладки в Supabase, в игру и `codex-build` не входят.

- `vvr-campaign.js` — результат `npm run campaign:edge:build` из PR #207, sha256 `a5bb8c91fe321db35dd553ec469fad9058ba40b1ac5309b8e8459f9ecf69675c`.
- `vvr-campaign-v3.js` — работавшая до этого версия 3, для отката.

Секретов в файлах нет: функция читает их из окружения Supabase.
