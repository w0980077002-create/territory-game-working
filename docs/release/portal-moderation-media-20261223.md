# VIKING VS ROME — moderation media pack (DRAFT / NOT SUBMITTED)

Studio: S$s Interactive. Build baseline: PR #235, commit a68005915e9b649f5536a72db656717852e865ab. Media is separate from the application. Keep the production and deployed game unchanged.

## Artwork
Prepared from existing repository artwork `public/art/ice-world.webp` and `assets/characters/v2-source/TERRITORY_ART_PACK_2026-11-11_v2/01_png_masters/bosses/fire_abyss_lord.png` (high-resolution dragon master); the cover composition is not a gameplay screenshot. No external logos or marketing claims. Asset rights/provenance for the **entire** game, including playable heroes, other art, sound and fonts, must be confirmed before external submission. Selecting a boss for the cover is not a substitute for that review.

| File | Pixels | Intended use |
| --- | --- | --- |
| VVR-cover-landscape-1920x1080.jpg | 1920×1080 | CrazyGames landscape |
| VVR-cover-portrait-800x1200.jpg | 800×1200 | CrazyGames portrait |
| VVR-cover-square-800x800.jpg | 800×800 | CrazyGames square |
| VVR-icon-master-512x512.jpg | 512×512 | Reusable icon master, verify actual cabinet dimensions |

Official sources: https://docs.crazygames.com/requirements/game-covers/ ; https://partners.gamepix.com/guidelines/submission ; https://wiki.playgama.com/playgama/submitting-a-game

## Draft common catalog metadata (English)
**Title**: VIKING VS ROME

**Developer**: S$s Interactive

**Short description**: Battle enemies and powerful bosses in a fantasy action RPG. Collect loot, equip your hero and strengthen your abilities as you advance through the campaign.

**Description**: Explore a fantasy world of frozen strongholds and fierce monsters in VIKING VS ROME. Fight waves of enemies, challenge powerful bosses, collect equipment and improve your hero through upgrades. Prepare for the next encounter and advance through the campaign at your own pace.

**How to play**: Click or tap the large battle button to start or pause combat. Use the on-screen abilities and inventory controls to equip rewards, upgrade your hero and prepare for boss encounters.

**Suggested category**: RPG / Action (choose an actual cabinet category).

**Devices**: HTML5 browser, portrait-first, centered game in desktop iframe; desktop and mobile layout verified in local Chromium test. Actual mobile OS/portal testing remains required. Do not claim every browser/device works. Languages: English and Russian, subject to final in-cabinet translation QA.

**Russian working copy**: Сражайтесь с волнами врагов, побеждайте могущественных боссов, собирайте добычу и улучшайте героя. Нажмите большую кнопку боя, используйте способности на экране, экипируйте награды и готовьтесь к следующему испытанию.

## Per-portal submission notes
- CrazyGames: three cover sizes above are the published requirements. Preview first; no Basic Launch advertising/IAP. Do not submit until terms and actual vendor iframe verified. Genuine short gameplay preview/video still to prepare; do not represent a promotional cinematic as gameplay.
- GamePix: cover and icon should match the game title and content; use these as masters and confirm the exact upload dimensions in the cabinet. No third-party ads, external links or unapproved SDKs. Confirm whether the QA guest-only scope aligns with the requirement for a complete game and current version. No distribution to partners without explicit owner-approved scope.
- Playgama: media can accompany a draft; verify actual cabinet requested sizes. Check content policies and the scope of sublicensing/retention before any upload. Do not enable other partner platforms without separate owner approval.

## Hard gates — not complete
- Written confirmation compatible with no expenditure, no contract acceptance, no ownership transfer or exclusivity; no acceptance/cabinet registration that commits to terms while unresolved.
- Asset provenance and usage rights across the whole build. Review concerns privately with the owner; no assertion of clearance.
- Real vendor cabinet authentication and preview, actual host/SDK context, first battle, viewport, pause/audio, save/reload, English localization, network and performance.
- Current QA builds are guest-only isolated candidates, not feature-equivalent cross-platform releases. Shared account/progress linking, online features and compliant monetization remain separate work; no production account migrations.
- Formal submission only after above checks. No release or publication, no change to production.

## Reproduce locally
With Node, ImageMagick and DejaVu Serif installed:
```sh
node scripts/qa/render-portal-covers.cjs
```
Outputs in `.tmp/portal-media` only. No network calls, no production changes. Actual JPEGs were inspected and exact dimensions measured. The script does not generate new character art.
