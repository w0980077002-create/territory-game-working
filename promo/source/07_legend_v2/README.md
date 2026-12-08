# PROMO 07 «Legend» v2: source

v2 improves v1 and does not replace it. The v1 MP4s and `promo/source/07_legend/` are unchanged.

14.8 s, 1080×1920, 30 fps, EN and RU (`index2.html?lang=ru`).

## Build
1. `prep_layers.py` cuts animation layers from the original art: the viking's shield and plume, the legionary's sword, and the goose's wings. The art itself is not modified.
2. `index2.html` loads the v1 helpers (`../07_legend/render.js`) plus `v2.js`, which contains the new scenes.
3. `render2.cjs <en|ru> <out.mp4>` renders 444 frames.
4. `music2.py` writes the new score, `music2.wav`.

## What changed from v1
- **Hook:** shield bash at 0.18 s, hitstop, chromatic aberration and slow motion. The legionary flies past the camera.
- **Rig:** strip-warp animation for lean, squash and bend. The shield, sword, plume and wings move separately. Characters get white hit flashes and a blade glint.
- **Depth:** parallax camera, rim light, contact shadows, foreground and background particles, and blurred foreground props.
- **Boss:** silhouette drop with glowing eyes, ground cracks, debris, roar shockwaves and a name plate («Minotaur of Echoes» / «Минотавр Эха», as in the game). The boss rush shows each boss as a silhouette, then lightning reveals it.
- **Goose gag:** «BONK!» against the shield, «HONK!» on the boss's head, and a landing on the end card.
- **End card:** 2.8 s, with an S$s Interactive plaque. A small badge stays in the corner during gameplay.

## Licences
The same as v1. The music is original and synthesised in code. The SFX are Kenney CC0. Fonts: Luckiest Guy (Apache-2.0), Rubik (OFL), Roboto Condensed (OFL).
