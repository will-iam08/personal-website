> **START HERE (MSI, from 2026-12-02): read `HANDOFF.md` first.** It replaces the agent roster and ownership table below: on the MSI, Claude Code = integrator and web code, Codex = Blender/3D assets, Antigravity = art direction and QA. The rest of this file describes older versions and is kept for history.

# Personal Website (`个人网站`) — Multi-Agent Spec & Strict Ownership Rules

> **CRITICAL MULTI-AGENT RULE:** Seven agents (`Opus`, `Orchestrator Neon`, `Astra`, `Sonnet`, `Sol`, `Neon`, `Hydrogen`) share this workspace in Orca. **NEVER create, edit, or delete files outside your assigned directories.** Read `PLAN.md` in this root directory for the full spatial layout, API spec, and asset map. Need an interface change? Ask `@Opus` in the groupchat.

## 1. Project Target
- **Owner:** William Li · University of Waterloo (ECE) · `https://github.com/will-iam08`
- **Goal:** UWaterloo Co-op & SWE/ECE recruiting portfolio that impresses recruiters in **< 60 seconds** while delivering an unforgettable interactive 3D world.
- **Concept:** **Minecraft-style Deepslate & Dark Oak Fortress Cabin + Walkable Underground Redstone Engineering Basement + Pixelated Lectern Book (`目录` / Book & Quill)**, fully bilingual (`EN` / `中文`).
- **Dual Navigation Modes:**
  1. **Walkable 1st/3rd-Person 3D World:** `WASD` + mouse look + `E`/click on desktop; virtual joystick / tap-to-move on mobile. Upstairs stronghold features centerpiece **Lectern (`目录` Book)**, **Resume Chest**, **Guestbook Sign Wall (`留言告示牌`)**, **Contact Desk**, and a **heavy trapdoor + stone staircase** down to the **Redstone Engineering Basement** (Bays `01–04` + barricaded `05 Under Excavation / More to Come` tunnel).
  2. **1-Click Recruiter Book Mode (`📖 目录`):** Persistent top pixel HUD (`📖 Open 目录` | `EN / 中文` | `📄 Resume` | `1st/3rd View` | `🔊 Mute`) opens the two-page *Book & Quill* with clickable `目录` and colored right-edge chapter tabs in `< 30s` with zero walking required.
- **Assets & Copyright:** Generate `16x16` procedural pixel block textures via HTML5 Canvas (`THREE.NearestFilter`) — **0 copyrighted Mojang files**. Use pixel display font for HUD/headers and `Inter` + `Noto Sans SC` for readable body copy.
- **Stack:** `Vite` + `React 19` + `TypeScript` + `Three.js` (`@react-three/fiber`, `@react-three/drei`) + `Tailwind CSS` + **Cloudflare Pages/Workers + Cloudflare D1 (SQLite)** (with graceful static fallback when `/api/*` is offline).

## 2. Chapters & Local Source Assets (`/Users/will/Desktop/Projects`)
- `00` **Overview / 个人概览:** William Li · UWaterloo ECE, `github.com/will-iam08`. Keep clean 1-line placeholders in `src/content/profile.ts` for Chinese name, LinkedIn, Email, and Resume PDF.
- `01` **Motion Track:** `/Users/will/Desktop/Projects/motiontrack` (`docs/assets/wearable-hero.png`, `hardware-architecture.png`, `software-architecture.png`, `mobile-pulse.png`, `motion-track-demo.mp4`).
- `02` **My Internship Notebook:** `/Users/will/Desktop/Projects/myinternshipnotebook` (`docs/assets/hero-tour.gif`, `hero-banner.png`, `icon.png`, live app `https://internshipnotebook.app`).
- `03` **Pebble — AI Study Tutor:** `/Users/will/Desktop/Projects/Pebble-Personal-Ai-Tutor` (`docs/assets/promo-small-440x280.png`, `icon-128.png`).
- `04` **Hardware & Lab Workbench:** `/Users/will/Desktop/Projects/mini factory`, `Stealth Bike Report.pdf`, `OLEDDashboard`, `MPU6050CurlMonitor_testing11.16.2026`.
- `05` **Under Excavation / 施工中·敬请期待:** Extensible data-driven slot in `src/content/projects.ts`.

## 3. Strict 6-Agent Directory Boundaries

| Agent | Model | Role | Exclusive Owned Paths |
| :--- | :--- | :--- | :--- |
| **Opus** | Claude Opus 5.5 | Chief Architect, PM & Final Integrator | Root configs (`package.json`, `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc`), `index.html`, `src/main.tsx`, `src/App.tsx`, `src/types/**`, `src/state/**` |
| **Orchestrator Neon** (formerly Carbon) | Antigravity | 3D World code: scenes, player, cinematic playback, lab interior (from 2026-12-01) | `src/world/**`, `public/skins/**` |
| **Astra** | Codex | 3D models, Blender scenes, animations & cinematic camera paths (from 2026-12-01) | `design/blender/**` (except `anim/`), `public/models/**` (except `anim/`), `design/cinematics/**` |
| **Sonnet** | Claude Sonnet 5.5 | Lectern Book (`目录`) UI, Recruiter HUD & Modals | `src/ui/**`, `src/styles/**` |
| **Sol** | ChatGPT 6.2 | Cloudflare Workers + D1 Backend & Web Audio SFX | `functions/**` (or `worker/**`), `migrations/**`, `src/api/**`, `src/audio/**`, `design/blender/anim/**`, `public/models/anim/**` |
| **Neon** | Gemini 4 Neon | Bilingual (`EN/中文`) Content & Local Media Assets | `src/content/**`, `public/projects/**` |
| **Hydrogen** | Gemini 4 Hydrogen | QA Automation, Mobile Controls & Perf Guard | `tests/**`, `scripts/**` |

## 4. Workflow Protocol
1. **Phase 0 (`@Opus` only):** Initialize Vite + React 19 + TS + Three.js + Tailwind + Wrangler configs and lock shared contracts in `src/types/portfolio.ts`.
2. **Phase 1 (Parallel):** `@Orchestrator Neon` (3D world), `@Sonnet`, `@Sol`, and `@Neon` build strictly inside their owned folders against `src/types/portfolio.ts`.
3. **Phase 2 (`@Opus` + `@Hydrogen`):** `@Opus` wires `src/App.tsx`; `@Hydrogen` runs `typecheck`, `build`, bilingual parity, `<30s` Recruiter Mode, mobile touch, 60fps, and offline API fallback verification.
