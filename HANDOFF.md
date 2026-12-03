# HANDOFF — continue on the MSI (2026-12-02)

William (the owner) is moving this project from the Mac (Orca bots Opus, Astra, Terra, Neon, Orchestrator Neon, Hydrogen) to his MSI laptop with **Claude Code, Codex and Antigravity**. This file is the single source of truth. Read it fully before touching anything. Where it disagrees with AGENTS.md, PLAN.md or DESIGN.md, this file wins (those describe older versions: Minecraft v1–v3, neon-noir v4).

## 1. What the site is now (v5)
A recruiter portfolio for **William Li — University of Waterloo Computer Engineering, seeking a Winter 2027 co-op**, built as a first-person 3D experience, bilingual EN / 中文:
1. **Title screen** → neon-rain sky **station** platform. A researcher (1.78 m) asks if you want to go to the lab (YES / NO).
2. **Shuttle** (original folding-wing design, Star Wars-*mood* only) lands, ramp opens, you board and sit. **In-cabin first-person flight** (~22 s) through the city to the lab pad; the pilot says "Hold tight, we'll be there soon." / "坐稳了，我们马上就到。" (caption). Wings deploy after liftoff and fold before touchdown.
3. **Exit walk-off**: stand up, walk down the aisle, ramp lowers, walk onto the pad. Same on the return trip to the station.
4. **Lab (L1)**: big atrium, hologram, mezzanine, project screens, Sign Wall guestbook, resume locker, comms terminal, awards, hobby corners (film/Project Hail Mary, gym, hiking, tennis). Stations focus the camera when you stop near them.
5. **Elevator**: walk in, pick a floor on the panel (L1 / L2 / B1 or Step out), ~4 s ride with shaft parallax, doors open on the chosen floor. Elevators exist on every floor.
6. **L2 observatory**: open-sky deck with a galaxy sky and a large telescope; press E to look through it (galaxy / nebula / ringed planet, E next, Q leave).
7. **B1 server room** with the project bays.
8. **Book mode (目录)** gives recruiters everything in two clicks without walking. Third person was removed (first person only).

## 2. Hard rules from the owner (never break)
- **Winter 2027** co-op (never "summer").
- Raider Nationals 2023: 3rd of 300+ teams; he was a **key team member who motivated teammates, NOT the team lead**.
- Tennis: school varsity since Grade 9.
- **Electrium Mobility content comes only from GitHub** (`Electrium-Mobility/Stealth-Bike-F26`). His own work there is `examples/OLEDHello` (OLEDHello.ino + Nov 11 notes). The wiring plan is the team's. Never use his "Stealth Bike Report".
- Star Wars / Interstellar / Blade Runner are **mood only**. All ships, characters, logos and names must be original (public site).
- Chinese name 李南东 appears only as the `lnd` easter egg.
- Guestbook is called **Sign Wall / 访客留言墙**.
- **Do not redesign the city yet.** The owner will redesign the whole city with models later; wait until he asks.
- Never deploy to production or push big changes to `main` without the owner's OK. Previews are fine.

## 3. Machine setup (Windows)
1. Install Git, **Node 24** (LTS ok ≥ 22), and **Blender 4.2 LTS**.
2. `git clone https://github.com/will-iam08/personal-website.git` and `cd personal-website`.
3. `npm ci` then `npm run dev` (Vite). `npm run typecheck` and `npm run build` must pass before any commit.
4. Cloudflare: `npx wrangler login` (account will1personal31). Pages project `personal-website`; D1 binding `DB`, id `23f2cad7-a188-445e-9534-7a77a804310b` (already in `wrangler.jsonc`). `npm run db:migrate:local` for a local D1.
5. Blender scripts run headless: `blender -b --factory-startup -P design/blender/<script>.py -- <args>`. Some docs mention Mac paths like `/Users/will/...` or a Mac Blender path; replace them with your local paths. Nothing outside the repo is needed: project media is already copied into `public/projects/`.

## 4. Who does what on the MSI
| Agent | Role | Main paths |
| :-- | :-- | :-- |
| **Claude Code** | Lead integrator and web code: world (three.js / R3F), UI, state, content edits, commits, preview deploys, QA runs | `src/**`, root configs, `functions/**`, `tests/**`, `scripts/**` |
| **Codex** | 3D: Blender models, baked lighting, animation clips, cinematic flight paths, renders | `design/blender/**`, `design/cinematics/**`, `public/models/**`, `design/renders/**` |
| **Antigravity** | Art director and browser QA: review renders and the preview, write numbered actionable notes for Codex/Claude, run the full click-through on desktop and phone | `design/art-direction/**` (notes, style frames); no code edits unless asked |

Rules between agents: the 3D asset ↔ code contract is `design/cinematics/CONTRACT.md` (node names, empties, colliders, clips, L2 and elevator sections). Change it only together with both sides. One agent edits a file at a time; commit small and often.

## 5. Key files
- `src/world/` — `World.tsx` (scene root), `PlayerController.tsx` (first-person, 1.65 m eye), `labModel.ts` (loads `lab.glb`, procedural fallback), `ElevatorRide.tsx` + `ElevatorPanel.tsx`, `ObservatoryL2.tsx` + `l2.ts`, `opening/StationOpening.tsx` + `opening/cinematics.ts` (plays `design/cinematics/flight_in.json` / `flight_out.json`), `layout.ts` (anchors).
- `src/App.tsx`, `src/state/store.ts`, `src/types/portfolio.ts` — screen flow (`title | entering | boarding | play | leaving`), captions, SFX events (`window` event `pw:sfx`).
- `src/content/*.ts` — all text, EN + ZH. `src/ui/*` — HUD, book, modals.
- `public/models/*.glb` — shuttle, pilot, researcher, station, labpad, lab, elevator, observatory, NPCs (ARIA, COURIER-7, PONG-BOT, BYTE); `sky_galaxy.jpg`, `telescope_view_*.jpg`.
- `public/models/district03-building.glb` — the first authored city tower (District 03), replacing one procedural block in `opening/SkylineCity.tsx`. **On by default since 2026-12-03** (approved by the owner); `?d03=0` shows the old procedural block for comparison. It downloads with the other lab models (counted in the Visit-my-lab progress, warmed by the shader prewarm); phones never load it. Code: `opening/district03.ts`, `opening/District03Building.tsx`; measurements: `tests/d03-trial.mjs`.
- `design/blender/*.py` + `*.blend` — editable sources (real-world metres, named collections). `design/cinematics/build_flights.py` regenerates the flight JSONs (it already keeps the seated→standing exit camera). `design/renders/` — Cycles stills. `design/art-direction/ART_DIRECTION.md` — art notes.


## 5b. Key map (2026-12-03, owner's request: "Esc's logic is broken")
**Esc does exactly one thing: the browser releases the mouse (pointer lock).** Nothing in the world, the flights or the HUD binds Esc. The book and the modal windows still close on Esc (they never open while the mouse is locked), and they ignore the Esc that just ended a lock (`src/state/pointerLock.ts`).

| Where | Key | Action |
| :-- | :-- | :-- |
| Lab (desktop) | click the scene | take the mouse: mouse look (first card "Click to look around", after Esc "Click to resume") |
| | Esc | release the mouse (browser) — nothing else |
| | mouse | look (locked); drag-look still works without the lock |
| | W A S D (arrows mirror them) | walk; arrows never turn the camera; Q/R no longer turn |
| | Shift | sprint |
| | Space | jump |
| | E / Enter | interact with what you are near (or the hotbar slot when nothing is near) |
| | click / locked click on the reticle | station screens, Sign Wall, telescope, board the parked shuttle |
| | 1–8, mouse wheel | select a hotbar slot (E or a click uses it; the EXIT slot by E asks first, like B) |
| | **B** | back to the station: B once shows "Fly back to the station? Press B again", B again within 3 s flies; the HUD chip "BACK TO STATION B" and a click on the EXIT slot go straight away |
| Flights / boarding | **hold Space 0.6 s** | skip (ring fills on the SKIP button); a tap does nothing; the SKIP button still works |
| Elevator panel | W/S or ↑/↓, E/Enter/Space, 1/2/3 | aim, press, jump to L1/L2/B1 |
| | Q | step out |
| Telescope | E / → / D, ← / A | next / previous target |
| | Q | leave |
| Book | ← → / PageUp PageDown, Esc | turn pages, close |
| Anywhere | type `lnd` | easter egg |

Why hold-Space for skip: Space is the key people reach for, but a tap can be an accident (or a jump pressed a moment early); a 0.6 s hold with a visible ring is deliberate and still fast. Test: `tests/keys-esc.mjs` (Esc during a locked cinematic releases only; tap vs hold; B confirm; arrows walk but never look; elevator Esc vs Q). Test helpers: `tests/lib/keys.mjs` (`holdSkip`, `backToStation`).

## 6. Where it stands
- Preview (latest): https://preview.personal-website-dul.pages.dev — all v5 features above.
- Production: https://personal-website-dul.pages.dev — **v5 is live** (deployed 2026-12-02 from commit 08306f2, the browser-tested preview build). Commits after it (newer lab.glb / observatory.glb and these docs) are not live yet; test them before the next production deploy.
- Last checked on the Mac: typecheck and build pass; a headless browser run (title → boarding → flight → lab → elevator L1/L2/B1 → telescope → exit → station) had zero console errors.

## 7. Open work (in rough priority)
1. **Sky over L2**: looking straight up shows only sparse stars. Make `public/models/sky_galaxy.jpg` show a clear Milky Way band, soft nebula glows and denser stars near the band (Codex).
2. **Shuttle front silhouette** (Antigravity notes): lower, harder-faceted smoked canopy; sharper nose; slimmer cabin windows; deeper engine intakes; wings a bit longer so they read from the front; engines dark when landed; heavier landing gear. Keep the folding wings and all node names / clips (Codex).
3. **Art sign-off** on the new station and lab pad, and on the elevator cab revisions (Antigravity → Codex).
4. `public/models/elevator.glb` ~1 MB because of high-poly 3D text; reduce curve resolution or bake text to textures (Codex).
5. Cleanup: remove leftover third-person code (`ViewMode 'third'`, `viewMode/setViewMode/toggleViewMode` in `src/state/store.ts`, `WorldProps.viewMode`, `hud.view.*` strings) (Claude).
6. Full QA on desktop and a phone (touch joystick, tap the elevator panel, book mode under 30 s, EN/中文 parity, 60 fps target), then ask the owner before the next production deploy (Antigravity + Claude).
7. Later, only when the owner asks: redesign the whole city with real models.

## 8. How to verify and ship
1. `npm run typecheck && npm run build`.
2. Run the app (`npm run dev`) and click through: title → YES → flight (caption, wings) → walk-off → lab stations → elevator to L2 (telescope) and B1 → exit door → flight back → station. Check the browser console has no errors. Take screenshots.
3. Commit with a clear message (no secrets; `.dev.vars` stays local).
4. Preview deploy: `npm run build && npx wrangler pages deploy dist --project-name personal-website --branch preview`.
5. Show the owner the preview and screenshots. Production deploy (`npx wrangler pages deploy dist --project-name personal-website`) and `git push origin main` of big changes only after he says yes.
