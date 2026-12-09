# Gameplay ads 01 and 02 — source

Real VIKING VS ROME gameplay recorded by the owner on an Android phone (Telegram WebApp, XRecorder).
No artificial battle scenes. Cuts, speed ramps on the in-game comic words, a cropped frame (phone status bar, Telegram header and Android nav removed), overlays and music.

| File | Source recording | Length |
|---|---|---|
| `promo/gameplay/VIKING_VS_ROME_gameplay_01_RU.mp4` / `_EN.mp4` | `raw/XRecorder_20261209_02.mp4` (Ice Crypt, floor 22) | 15.5 s |
| `promo/gameplay/VIKING_VS_ROME_gameplay_02_RU.mp4` / `_EN.mp4` | `raw/XRecorder_20261209_01.mp4` (Ice Peaks 25-1, boss) | 16.2 s |

Masters: 1080×1920, 30 fps, H.264 CRF 14, AAC 256k, loudnorm −14 LUFS. EN and RU differ only in the overlay text; the in-game UI is Russian because the recordings are.

## Files
- `build_01.py`, `build_02.py`: ffmpeg cut lists and filter graphs. Run `CRF=14 ABR=256k python3 build_0N.py <out.mp4> <overlay dir>`. Paths in them are relative to the working folder used for the edit (`src/raw02.mp4`, `src1/raw01.mp4`, `music3.wav`, `v2/music4.wav`).
- `music_01.py`, `music_02.py` → `music_01.wav`, `music_02.wav`: the score.
- `overlays.html` + `overlays.cjs`: overlay PNGs (`node overlays.cjs <dir> header,hook,end,bug <ru|en>`). They need `render.js`/`v2.js` and the fonts from `../07_legend*`, served over http.
- `overlays/ru`, `overlays/en`: the rendered overlay PNGs used in the masters.

## Licences
- Gameplay footage: the game's own, recorded by the owner.
- Music: original, synthesised in code here (`music_0N.py`). No third-party music.
- SFX: Kenney, CC0 (`public/audio/LICENSE.txt` in the game repo).
- Fonts: Luckiest Guy (Apache-2.0), Rubik (SIL OFL 1.1), Roboto Condensed (from `public/fonts`, see its licence there), via `@fontsource`.
- S$s Interactive logo and @VikingRomeGame: the owner's brand.
- Note: the main hero in the game resembles a third-party comic character; review before paid promotion.
