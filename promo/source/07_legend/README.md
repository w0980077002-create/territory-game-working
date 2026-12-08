# PROMO 07 «Legend»: source

16 s, 1080×1920, 30 fps. Two versions: `promo/VIKING_VS_ROME_promo_07_legend_EN.mp4` and `promo/VIKING_VS_ROME_promo_07_legend_RU.mp4`.

- `render.js` draws every frame on a canvas (`renderFrame(t)`); `index.html?lang=ru` switches the texts.
- `render.cjs <en|ru> <out.mp4>` renders 480 frames in Playwright, then encodes them with ffmpeg together with `music.wav`.
- `music.py` synthesises the original score (120 BPM, D minor) and mixes in game SFX.

The page loads its files from `a/` next to `index.html`:
- art from `assets/characters/v2-source/.../01_png_masters` (cropped to the alpha bounds) and `public/art`;
- fonts: Luckiest Guy (Apache-2.0), Rubik 900 (OFL-1.1), Cinzel Decorative (OFL-1.1) from npm `@fontsource/*`, and Roboto Condensed from `public/fonts` (OFL).

Licences: the music is original and synthesised in code. The SFX are Kenney CC0 (`public/audio/LICENSE.txt`). The characters are the game's own originals; heroes that look like third-party comic characters are deliberately not used.
