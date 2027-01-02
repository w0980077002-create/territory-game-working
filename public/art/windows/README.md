# Original window artwork · PR #30

These assets are original generated illustrations for VIKING VS ROME: LOOTBORN SAGA, created 17 November 2026. No competitor image is included in game assets. Existing approved character, equipment, environment and animation files were not edited.

- `environments.webp`: four-quadrant environment atlas, 1774×887. Upper left: raven stone gate and vortex. Upper right: equipment altar and empty pedestal. Lower right: companion hall with two empty stage spaces. Lower left is an unused harbor concept; the implemented harbor uses its separate portrait painting. Runtime uses CSS atlas coordinates; no UI text, counters or characters are baked into it.
- `harbor.webp`: original 1086×1448 portrait Nordic town with separate buildings, piers and water. Buttons remain live HTML controls. The fleet is rendered from saved owned ships with the existing Drakkar artwork and animation.
- `relic-objects.webp`: three-panel atlas, 2172×724: a hammer shard, world-tree leaf, paired raven statuettes. These replace generic vector symbols only in relic presentation. Other relics retain the existing approved item illustrations.
- `separator.svg`: original lightweight carved braid separator, authored for the altar/store boundary.

Generated PNG source paintings remain unchanged in the session Library/workspace (`generated_images/exec-6a1597b7-0438-423f-8557-777e38ff7842.png`, `exec-4d449261-e056-4afd-9a85-e387767fde2d.png`, `exec-24088b2d-4d71-492a-b2b1-97e8a70f8f73.png`). WebP delivery copies were transcoded with FFmpeg, quality 88/90. Scenery contains no characters; the approved game cast is overlaid from its original assets. Subtle light/smoke/reflection effects respect reduced motion. Nothing in this directory affects gameplay state, prices or formulas.

`harbor-mine.webp` (#81, L01): the Northern Mine for the harbor painting. Built by `scripts/art/build-harbor-mine.py` only from this project's own pictures: rock, timber, lantern and planks of `harbor.webp`, the villager, chest and barrel of `living/props.webp`, the Senior Driller of `animation-bosses.webp`, the smith, the dog and the currency icons. Atlas places: `src/data/harbor-mine.json`. Loaded with the harbor window, not at launch.

`regions/*.webp` (#81, L02): landmarks of the five later march regions, cut by `scripts/art/build-region-landmarks.py` only from this project's own pictures. One file per region, loaded when that region is walked; places in `src/data/region-landmarks.json`.
