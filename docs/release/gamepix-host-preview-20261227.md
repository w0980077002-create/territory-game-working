# GamePix HOST-PREVIEW (27.12.2026)

Отдельный пакет для Preview в кабинете GamePix. Не заявка и не релиз. Не путать с `LOCAL-CANDIDATE-DO-NOT-UPLOAD` (только localhost) и с ZIP Playgama.

- Сборка: `VVR_PORTAL_PREVIEW=gamepix VVR_PORTAL_MODE=host-preview npx vite build --config vite.portal-real.config.ts`, затем `python3 scripts/qa/gamepix-host-preview.py`. Результат: `.tmp/gamepix-host-preview/VVR-gamepix-HOST-PREVIEW.zip` и `.manifest.json` с commit, SHA-256 архива и каждого файла. Архив одинаковый при повторной сборке.
- Проверка: `npx tsx scripts/qa/gamepix-progress-fixture.ts`, затем `node scripts/qa/gamepix-host-preview.cjs`.
- Открывается только по HTTPS внутри страницы `gamepix.com` или её поддомена; файлы при этом могут лежать на другом CDN. Иначе игра не загружается.
- Порядок из руководства SDK v3: `GamePixConfig` manual, официальный SDK, затем игра.
- Прогресс: `localStorage`, ключ `lootborn-gamepix-host-preview-v1:gamepix`; SDK сам передаёт его площадке.
- Реклама: один запрос после нового пройденного этапа, без награды. Не просится при старте и восстановлении. После рекламы следующие 60 секунд пропускаются, чтобы сильный герой не вызывал её подряд; сам показ всегда привязан к концу этапа.
- Герои и звук те же, что в пакете Playgama R9.

## Чего эта проверка не доказывает

Официальный SDK работает без изменений, но сам GamePix Player локально не воспроизвести. Ответы на рекламу и возврат сохранения заменены двойником по открытому руководству. Поэтому обязателен настоящий Preview: новый гость, бой, закрыть и открыть снова, реклама, звук.

## До отправки на модерацию

Права на все изображения и имена и правило GamePix «No Religious Content» (в игре есть северная мифология) подтверждаются отдельно. Условия площадки принимает только владелец.
