# Playgama: публичный гостевой пакет

Сборка: `VVR_PORTAL_PREVIEW=playgama VVR_PORTAL_MODE=release npx vite build --config vite.portal-real.config.ts`, затем `python3 scripts/qa/portal-cabinet-package.py`. Результат: `.tmp/cabinet-packages/VVR-playgama-PUBLIC.zip`. Проверка: `node scripts/qa/portal-release.cjs`.

Отличия от кабинетного QA-пакета, который у живых игроков не запускается:

- принимает любой `platform_id` Bridge, включая `playgama`; проверки адреса страницы нет;
- в `index.html` обычный тег `playgama-bridge.js`;
- нет CSP: Playgama сама подгружает свой SDK и рекламу. Внешние адреса в коде игры по-прежнему проверяет упаковщик;
- нет служебных надписей; при сбое есть кнопка «Обновить»;
- отдельные ключи сохранения `vvr_progress_v1` и `lootborn-portal-release-v1:playgama`;
- реклама Playgama через Bridge после нового пройденного этапа, без награды. Первую задержку и интервал задаёт Bridge, своего таймера нет; отказ или сбой рекламы бой не останавливает.

Шрифт: оба WOFF2 побайтно равны файлам npm-пакета `@fontsource-variable/roboto-condensed` 5.2.8, приложены тексты Apache-2.0 и OFL-1.1.

Не входит: общий аккаунт с Telegram, покупки, сервер (арена онлайн, мировой босс, гильдии). Telegram-сборка не меняется. Происхождение семи WebP героев этим пакетом не подтверждается.
