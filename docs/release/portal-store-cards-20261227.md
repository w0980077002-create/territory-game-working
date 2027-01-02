# Карточки CrazyGames и GamePix: готовый комплект (27.12.2026)

Ничего не загружено. Условия площадок и права подтверждает только владелец.

## Изображения

| Площадка | Файл | Размер |
|---|---|---|
| CrazyGames, горизонтальная | `assets/portal-covers/cover-landscape.jpg` | 1920×1080 |
| CrazyGames, вертикальная | `assets/portal-covers/crazygames/cover-portrait-800x1200.jpg` | 800×1200 |
| CrazyGames, квадратная | `assets/portal-covers/cover-square.jpg` | 800×800 |
| itch.io | `assets/portal-covers/itchio/cover-1260x1000.jpg` | 1260×1000 |
| GamePix, обложка и иконка | те же горизонтальная и квадратная | точные размеры смотреть в кабинете |

Ролики CrazyGames без звука: `docs/release/media/vvr-crazygames-1920x1080.mp4` (17,5 с) и `vvr-crazygames-1080x1620.mp4` (18,7 с). Первый кадр — обложка из таблицы. Прежние ролики из #237 не использовать, в них виден гость дороги. Картинки из #236 с драконом не использовать.

## Текст

Основа — карточка, которая уже стоит на Playgama.

**Title:** VIKING VS ROME

**Description:** VIKING VS ROME is a portrait auto-battle RPG. Your Viking marches across a snowy frontier and fights Roman legions and bosses wave by wave. He attacks on his own, while you time skills, drink potions, choose upgrades and decide which gear to wear. Collect equipment for 12 slots plus a pair of wings, improve it in the forge and push further through the campaign.

**How to play, CrazyGames:** Goal: clear all five waves of each stage, beat the bosses and make your hero stronger. Tap or click the crossed axes to start or pause the journey. The hero walks and attacks automatically. Use the blue orb for a crushing blow, the hammer button for Thor's Hammer and the red orb for a healing potion. Tap an equipment slot to compare and change gear. Skills, speed and stop conditions are set with the auto-battle button. If the hero falls, equip better items and tap the axes to try again.

**How to play, GamePix:** тот же текст. Решение владельца от 27.12: имена остаются.

**Languages:** English, Russian. **Orientation:** portrait, на компьютере игра по центру. **Multiplayer, purchases:** no.

## Объём первой загрузки

Playgama сама измерила у R11 6 264 923 байта. Набор ресурсов тот же, поэтому порог CrazyGames в 20 МБ для главной на телефонах должен соблюдаться. Отдельно в их кабинете не измерено.

## Пакеты

| Площадка | Для чего | Команда сборки | Файл |
|---|---|---|---|
| GamePix | их Preview | `VVR_PORTAL_PREVIEW=gamepix VVR_PORTAL_MODE=host-preview` | `HOST-PREVIEW` |
| GamePix | модерация и игроки | `VVR_PORTAL_PREVIEW=gamepix VVR_PORTAL_MODE=player` | `VVR-gamepix-UPLOAD.zip` |
| CrazyGames | загрузка | `VVR_PORTAL_PREVIEW=crazygames VVR_PORTAL_MODE=player` | `VVR-crazygames-UPLOAD.zip` |
| itch.io | загрузка | `VVR_PORTAL_PREVIEW=itchio VVR_PORTAL_MODE=player` | `VVR-itchio-UPLOAD.zip` |

Режим `player` чистый: нет пометок QA, привязки к адресу, строгого CSP и проверочного доступа. Проверки: `crazygames-cabinet-preview.cjs` и `itch-player-preview.cjs`. Они подменяют площадку, настоящий Preview не заменяют.

На CrazyGames SDK для Basic Launch не обязателен. Если он заблокирован, молчит, отключён или отказывает, игра открывается без него (`sdk:absent` в журнале загрузки). CI дополнительно проходит бой с настоящим файлом SDK.

## Страница itch.io

Сайт отсюда недоступен, названия полей сверить на самой странице.

- **Kind of project:** HTML. Загрузить ZIP и отметить «This file will be played in the browser».
- **Embed:** 480×854, включить «Mobile friendly» (Portrait) и «Fullscreen button».
- **Pricing:** No payments. **Genre:** Role Playing. **Tags:** vikings, idle, auto-battler, rpg, singleplayer, mobile, fantasy.
- **Short description:** Lead a Viking through snowy lands, beat Roman legions and grow your gear.
- Описание и управление те же, что для CrazyGames. Обложка — в таблице выше.
- Раскрытие использования ИИ и права на материалы подтверждает владелец.

## Что остаётся

1. GamePix: первый вход, свой пароль и условия — владелец. Затем `HOST-PREVIEW` только в Preview.
2. CrazyGames: регистрация и условия — владелец. Затем пакет `UPLOAD` в Preview.
3. itch.io: аккаунт и страница — владелец.
4. Перед отправкой пересобрать пакеты с текущей `codex-build`: GamePix просит, чтобы содержание совпадало с последней выпущенной версией.
