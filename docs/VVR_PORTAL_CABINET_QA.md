# VVR vendor cabinet QA — NOT a release

Issue #81. This stacked draft derives from #233, never from the deployed branch directly.
Build with `VVR_PORTAL_PREVIEW=crazygames|gamepix|playgama VVR_PORTAL_MODE=cabinet npx vite build --config vite.portal-real.config.ts`.
CI first runs the actual SDK loopback suite, then builds separate cabinet-only ZIPs after static package audit and guard unit tests. ZIP root is index.html; SHA256 accompanies each archive. Artifacts expire after three days. No deployment action.

- CrazyGames: HTTPS vendor iframe, SDK environment crazygames (not local); Basic Launch scope, no ads/IAP.
- GamePix: HTTPS GamePix-hosted iframe, manual v3 lifecycle; vendor Toolkit must confirm actual assigned preview host and guest persistence. Complex RPG progress is not proven cross-device.
- Playgama: HTTPS Playgama-hosted iframe; qa_tool or playgama_sandbox platform only; separate checkpoint key with readback and fail-closed conflict handling. Readback is not remote acknowledgement or CAS.
- All three: separate cabinet namespaces, no Telegram login, no production save migration, no payment activation, no credentials, no public publishing. Guard tests use fakes only to check denial paths; real SDK local smoke is separate. If the assigned preview host differs, obtain vendor confirmation and explicitly review that exact origin before changing any allowlist.

Before upload: authenticate in the developer cabinet, confirm current applicable terms do not require payment, exclusivity, rights transfer or contract acceptance; verify actual preview host and platform ID. Do not accept unresolved terms. Run real cabinet first battle, resize, audio/pause, save/reload, browser/device matrix, and inspect console/network/CSP. Do not call these packages approved or live. No production merges.
