# Worldwide — offline integration candidate (not for submission)
The dedicated branch combines previously reviewed isolated SDK modules (#218/#219/#221/#224) with a local three-target preview. No live SDK, production URL, real auth, ads, purchases, publication or deploy. Default game config and Telegram save namespace stay unchanged. The preview is never a moderation submission.
## Run
`npm ci`; set `VVR_PORTAL_PREVIEW=crazygames|gamepix|playgama`; `npx vite build --config vite.portal-preview.config.ts`; `npx vite preview --config vite.portal-preview.config.ts --port 18795`; `node scripts/qa/portal-preview.cjs`. Dedicated output .tmp/portal-preview/<target>. Every target uses the actual game UI/first fight and its own local test namespace. CI checks iframe at 390×844 and 1024×768, SDK events, denied network, and reload. Normal PR CI still checks Telegram regression.
## Submission gates — still OPEN (no mock substitutes)
| Gate | CrazyGames | GamePix | Playgama |
| --- | --- | --- | --- |
| Real SDK | v3 init and gameplay events | v3 manual lifecycle and Toolkit | Bridge v2 config, init, measured loading, language, game_ready, host audio/pause |
| Identity | verify getUserToken server-side | verify Game Token via actual JOSE and trusted keys | supported provider plus verified server identity; await partner response |
| Progress | approved W066 test identity and transfer | same, known storage keys only | Bridge Storage required; load before play and save meaningful changes; no direct localStorage for shipped player progress |
| Ads/IAP | none in Basic Launch | only permitted SDK; no live spend | only approved Bridge; no live spend |
| Runtime/legal | remove external login/invites, incompatible SDK and finance UI, privacy notice, desktop/mobile; initial download and 20 s hosted start | static audit, Toolkit and network, root ZIP, privacy, SDK policy; agreement HOLD | standalone UI/portrait, guest-first, external analytics removed, consent/terms HOLD |
All portals: common UUID/W066 test-only identity binding (proof of ownership, conflict/rollback, replay protection); no production schema migration without authorization. Guest local checkpoint here is NOT a shared account system. Source bundle may still contain incompatible Telegram/TON/Monetag code; remove through build isolation and audit before portal QA. Do not treat the offline CSP or mock events as provider certification.
References: https://docs.crazygames.com/sdk/intro/ ; https://partners.gamepix.com/sdk/doc/javascript ; https://wiki.playgama.com/playgama/bridge-sdk/api/platform ; https://wiki.playgama.com/playgama/bridge-sdk/api/storage .
