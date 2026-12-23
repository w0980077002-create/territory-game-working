# #81 — real-SDK portal acceptance preflight (not a submission)
Date: 23 December 2026. Scope: isolated branches based on #229. No change to production app, player data, economic logic or deployments.

## Implemented CI gates
- Existing 390×844 mobile real-CDN acceptance now records initial **unique uncompressed local bundle file bytes** and exact package bytes/file count up to first gameplay, including menu/shop smoke; no mock or production service.
- New same-origin localhost iframe at a nested path (not the partner cabinet). Real SDK init, playable control and first battle at 640×480, then switch landscape/portrait sizes 1024×768 / 390×844 / 640×480. Verify no progress reset, visible central action, visible menu external destinations, local HTTP failures, unexpected network requests, JS exceptions. GamePix additionally checks outside-iframe click while the page stays visible. Unrecognized local resource requests fail the initial accounting instead of silently being counted as zero.
- Budget source: file sizes in the actual generated output, requested path inventory captured before/at first gameplay; count unique files including those still transferring. This is a conservative local payload estimate, **not** a measurement of compressed bytes, SDK external transfer, real CDN latency, or CrazyGames's authoritative measurement. The 20 MB mobile-homepage target is reported separately from the hard 50 MB startup gate.

## Official references and limits
- CrazyGames technical requirements: https://docs.crazygames.com/requirements/technical/ — initial 50 MB, mobile homepage 20 MB, total 250 MB, maximum 1500 files; relative resource paths. The test uses decimal MB conservatively.
- GamePix submission guidelines: https://partners.gamepix.com/guidelines/submission — at least 640×480 iframe, adapt to resizing/orientation, preserve play when clicking outside a visible iframe. This test does not certify the full checklist.
- Playgama submission: https://wiki.playgama.com/playgama/submitting-a-game — root index.html inside ZIP, total unpacked archive at most 300 MB; test in cabinet QA tool before submitting. Local test has root index.html but is deliberately not a submission ZIP.

## Still blocked / expressly not a release
- Same-origin local frame differs from a real cross-origin publisher embed. SDK hosting messages, multiple devices, account-linked/cloud storage, visibility/audio and cabinet QA remain separate checks.
- Need verify final portal-safe build against latest production baseline in an isolated integration branch, confirm partner origins and configuration, remove local-only diagnostics/test profile hooks, check all reachable UI and metadata/rights. Never relax CSP blindly. 
- Do not submit these localhost-only builds. No signing, license acceptance, exclusivity, assignment, paid services, live ads or purchases. Preserve codex-build/main/release/TERRITORY. 
