# Снежный Тролль

Оригинальный арт студии: основа — собственный босс `public/art/bosses/moss_eater.webp`, остальное нарисовано в этой папке.

1. `python3 recolor.py` — перекрашивает основу и пишет `body.png` (в репозиторий не кладётся).
2. `node render.cjs troll.png` — надевает шапку, мешок, шары и гирлянду (`troll.html`), снимок с прозрачным фоном.
3. Обрезка по прозрачности, высота 768 → `public/art/bosses/snow_troll.webp`; уменьшение до 420 → `public/art/snow_troll.webp`.
