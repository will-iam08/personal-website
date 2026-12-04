# Landing v5 takeover review — 2026-12-03

## Refs and recovery

- Fetched `origin/main`: `7186f5239d2de3476e09a11e44b65091374720a9` (landing v4).
- Isolated checkout started at `637373fe9a68d7c97c3ea9615f5de054e6fdc322`, one commit ahead, zero behind origin/main.
- Local `main` was stale at `ddc95e2616be733b4ff5f59c1b4548ec34fabfc8`; it is not the integration baseline.
- Original sibling `landing` is on `landing-v5` at `637373f`. Copied only its five reviewed uncommitted files: Board, Cartridges, board.css, layout, and mobile-about test. SHA-256 comparison confirms those original files were unchanged by this review.
- Before this work, Pages preview was deployment `8404ac72-ceb9-47fa-85cd-a465512c0c52`, source `7186f52`. V5 had not been deployed.
- Production was deployment `7258e708-11b5-4dd8-b80f-5191e3e4b367`, source `08306f2`. Production deployment and main pushes are excluded from this task.

Read HANDOFF, task `task_ccdeb1287137`, the owner messages for Opus item 32, and the v4 review. The later request to finish the usable preview takes priority over new concepts. No models, Blender sources, characters, project data, or world code were changed.

## Result and fixes

The board is a reasonable interactive presentation of William's hardware interests. The recruiting summary remains visible immediately; ordinary navigation and the explicit desktop lab button remain available alongside the playful controls. Phones get About content and component navigation without loading the lab. V4 remains accessible with `?v=4`.

Recovered fixes stabilize the cartridge bench during flashing, make tall reveal blocks reachable, and select the vertical board in short landscape windows. Additional fixes route hardware skill links to the Electrium Experience section, keep software links valid while inactive modules are unmounted, and move keyboard focus to the destination. Reduced-motion hover now settles to a still instead of sustaining a WebGL loop. The synthetic scope is labeled as an illustrative signal, and the J3 boot log counts the three actual cartridges.

Lighthouse also found that the console's log role invalidated its list items. Restoring native ordered-list semantics fixes that accessibility defect. Moving the power lever with a transform instead of animating its top position removes the measured layout shift.

Live Chinese phone captures exposed the longer computer-only instruction running behind the port illustration. V5 now uses the concise first sentence and caps its width to its allocated board area; board-content checks that the instruction clears the port and fits inside the hero.

The visual tradeoff remains that decorative component labels are small and muted, especially on phones; they supplement larger accessible link targets. Phone users must scroll through the tall board to reach the detailed sections. This is usable, but the v4 fallback is calmer and quicker to scan.

## Verification and evidence

Run a build, then `npx vite preview --host 127.0.0.1 --port 4185 --strictPort`. Test scripts use `PW_CORE=C:/Users/willi/AppData/Local/Temp/pw/node_modules/playwright-core` and installed Chrome. Built 3D tests require `/?qa` to expose their test hooks; omitting it produces a test-harness error, not an application regression.

- `npm run typecheck`, `npm run build`, `git diff --check`.
- `landing-v5`: power-on and skip, probe, navigation, tab order, Enter focus, hidden signature, cartridge drag, skill trace, idle chase, cable insertion, reduced motion, iPhone/Pixel EN/ZH, v4/v5 comparison.
- `board-scene`: worker, inline rendering, actual WebGL-unavailable fallback, offscreen pause/resume, reduced-motion hover settles, hardware link focus, no lab asset downloads.
- `board-content`: all cartridge titles/metrics/repository URLs compared with src/content, EN/ZH on desktop/phone, Home/End, actual CDP touch swipe, modal focus/escape/return, valid resume and hardware-plan PDFs.
- `landing-skills`: every chip/demo and data-derived used-in links, interactive React/PWA demos, reduced motion, phone EN/ZH.
- `landing-projects` with `?v=4`: retained showcase and shared wireframes/hotspots/details on desktop and phones.
- `landing-scene`: explicitly targets the retained v4 scene; `ONLY=desktop,reduced,fallback,phones` can select groups. V5 renderer coverage is in board-scene.
- `landing`: both 1440×900 and 1920×1080, lazy lab entry, monotonic loader, title/About handoff and browser Back, EN/ZH, no overflow.
- `v5-flow`: title, station boarding, actual outbound flight/walk-off, L1, elevator L2/telescope targets/B1/L1, return flight and station title. No console errors; existing THREE.Clock deprecation warning only. The fixed-time caption sample was null, so that sample does not prove pilot-caption timing.
- `keys-esc` and `look-and-board`: hold-to-skip, B confirmation, elevator Q vs Esc, drag/locked mouse look, locked and unlocked click to board return shuttle. Headless Chrome cannot itself release pointer lock through simulated Esc; the existing tests explicitly fall back to exitPointerLock, so OS/browser Esc behavior is not fully proved by those tests.

Raw logs, screenshots, contact sheets and JSON measurements are local ignored artifacts under `.qa-shots/takeover/`. Key captures: `board/desktop-hero.png`, `board/phone-iphone14-en-hero.png`, `board/phone-pixel7-zh-full.png`, `board/v4-vs-v5.png`, `board/plug-in-sheet.png`, `board/cartridge-flash-sheet.png`, and `flow/01-title.png` through `flow/23-back-at-station.png`. New captures must be reviewed with their run's source; older sibling captures are not fresh evidence.

## Performance and accuracy limits

- Final local Lighthouse mobile: Performance 95, Accessibility 100, Best Practices 100, SEO 91; CLS exactly 0, LCP 0.9 seconds. These are one laboratory run, not field Core Web Vitals. The inherited robots.txt fallback is HTML and accounts for the SEO failure; no production SEO changes were made.
- Isolated phone run (both phone profiles, portrait/landscape, EN/ZH): 124.1 KiB initial transferred bytes after waiting for the deferred board worker, below the 140 KiB budget; no lab code/models/decoders. Scroll rAF p95 8.1–8.2 ms, at most three frames over 50 ms per pass. Earlier concurrent-browser runs exceeded that long-frame limit; the isolated repeat passed without relaxing it.
- Desktop landing first load: 149.9 KiB transferred. Lab loads only after explicit entry; local transitions took 7.9–14.3 seconds, with 3.8–5.1 MiB additional traffic. These are run observations, not universal loading-time promises.
- Full 3D rAF samples: 126.7–130.8 frames/s at 1440×900 on this Windows machine (RTX 5070 Laptop GPU and Intel UHD installed). rAF is not a GPU execution-time measurement or physical M3 result.
- Board worker and inline paths pause offscreen. Reduced motion settles after interaction. DPR is capped at 1.5 (1 on detected weak renderers); dynamic GPU adaptation across all devices was not established by this review.
- Browser phone profiles are Chromium emulation, not physical iPhones, Pixels or WebKit. No physical MacBook Air M3 8 GB, Safari, low-memory device, or assistive-technology user test was available. Previous iGPU/proxy/synthetic measurements must not be described as physical M3 acceptance.
- The board, scope signals, project wireframes and skill demos are illustrative. They are not circuit measurements, photographs, or evidence that a project was physically built in the depicted form.
- MotionTrack README corroborates the 68 backend / 84 frontend tests and reports physical prototype trials; those are source-reported results, not trials rerun here. Its mobile synthetic camera tests are distinct from physical rep-count trials.
- Electrium's public `examples/OLEDHello/OLEDHello.ino` and README confirm SSD1309 128×64 software I²C, GPIO21/22, 0x3C, and HELLO output. They also describe unresolved legacy dashboard/startup issues. Broader VESC integration wording must not be read as proof of a completed bike integration. The owner-confirmed firmware leadership title is preserved; wiring remains attributed to the team.
- MotionTrack, Internship Notebook, Pebble repositories, Electrium/OLEDHello links, and Internship Notebook's live site responded successfully during review. Current Internship Notebook README names test suites rather than proving the portfolio's historical 320+/120+ totals; those totals remain source data, not independently rerun counts. Personal awards/tennis/leadership claims were preserved from owner-approved content, not independently certified.

Deployment receipt, final source commit, content hashes, Lighthouse output, and final isolated phone metrics are recorded in `.qa-shots/takeover/` and the completion report. Do not infer approval to publish production from a successful preview.
