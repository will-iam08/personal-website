# Personal Website (`个人网站`) — Architecture & Feature Specification

## 1. Product Vision & Core Target

- **Owner:** William Li · University of Waterloo (ECE) · [`github.com/will-iam08`](https://github.com/will-iam08)
- **Primary Goal:** Co-op & SWE/ECE recruiting portfolio that impresses recruiters in **< 60 seconds** while standing out with a memorable, playable 3D engineering world.
- **Signature Concept:** A **Minecraft-inspired Deepslate & Dark Oak Tough House** with a walkable **Underground Redstone Engineering Basement** and an interactive pixelated **Lectern Book & Quill (`目录` / Contents)**, fully switchable between **English (`EN`)** and **Chinese (`中文`)**.
- **Deployment Target:** **Cloudflare Workers / Pages + Cloudflare D1 (SQLite)** (single-repo deploy, global CDN, zero cold-start spin-down, offline-safe static fallback).

> **Dual-Speed UX Rule (30-Second Recruiter Safety Net):** While visitors can walk through the house and basement in 1st/3rd person (`WASD` + mouse look / mobile touch), a persistent pixel HUD bar at the top (`📖 目录 / Book Mode` · `EN / 中文` · `📄 Resume` · `1st/3rd View` · `🔊 Mute`) lets busy recruiters open the full two-page **Lectern Book (`目录`)** from anywhere in one click—zero walking required.

---

## 2. Spatial Layout & Book Structure

```mermaid
flowchart TD
    Landing["Landing View: Deepslate & Dark Oak Fortress Cabin"] --> TopHUD["Persistent Pixel HUD (📖 Open 目录 | EN/中文 | 📄 Resume | 1st/3rd Person | 🔊 Mute)"]
    Landing --> WalkMode["Walkable 3D Mode (WASD + Crosshair / Mobile Tap-to-Move)"]

    TopHUD --> BookUI["Minecraft Lectern Book & Quill Overlay (Two-Page Spread + Colored Tabs)"]

    WalkMode --> MainFloor["Main Floor: Stronghold Hall"]
    MainFloor --> Lectern["Centerpiece Lectern (Opens 目录 Book)"]
    MainFloor --> ResumeChest["Ender/Oak Chest (Resume PDF + GitHub + LinkedIn)"]
    MainFloor --> SignWall["Guestbook Sign Wall (留言告示牌 — Powered by Sol's D1 API)"]
    MainFloor --> ContactBoard["Raven Mail Desk (Contact Form — Powered by Sol's API)"]
    MainFloor --> Staircase["Heavy Trapdoor & Stone Staircase Down"]

    Staircase --> Basement["Underground Redstone Engineering Basement"]
    Basement --> Bay1["Bay 01: Motion Track (ESP32 Wearable + iOS + Clinical Portal)"]
    Basement --> Bay2["Bay 02: My Internship Notebook (Live PWA + MV3 Extension)"]
    Basement --> Bay3["Bay 03: Pebble (Chrome Side-Panel AI Tutor + Pet)"]
    Basement --> Bay4["Workbench 04: Hardware & Lab Builds (Mini Smart Factory, Stealth Bike, OLED)"]
    Basement --> Tunnel["Vault 05: Barricaded Redstone Tunnel (施工中 / More to Come...)"]

    Bay1 --> BookUI
    Bay2 --> BookUI
    Bay3 --> BookUI
    Bay4 --> BookUI
```

### Lectern Book (`目录` / Contents) Chapters
| Tab | EN Title | 中文标题 | Source Assets in `/Users/will/Desktop/Projects` |
| :--- | :--- | :--- | :--- |
| **`00`** | **Overview & Character Stats** | **个人概览与技能栈** | `src/content/profile.ts` (William Li · UWaterloo ECE, `will-iam08`, 1-line placeholders for CN name, LinkedIn, Email, Resume PDF) |
| **`01`** | **Motion Track** | **Motion Track 康复穿戴系统** | `/Users/will/Desktop/Projects/motiontrack/docs/assets/` (`wearable-hero.png`, `hardware-architecture.png`, `software-architecture.png`, `mobile-pulse.png`, `motion-track-demo.mp4`) |
| **`02`** | **My Internship Notebook** | **实习手账 (零依赖离线 PWA)** | `/Users/will/Desktop/Projects/myinternshipnotebook/docs/assets/` (`hero-tour.gif`, `hero-banner.png`, `icon.png`) + live link `https://internshipnotebook.app` |
| **`03`** | **Pebble — AI Study Tutor** | **Pebble 浏览器侧边栏 AI 助教** | `/Users/will/Desktop/Projects/Pebble-Personal-Ai-Tutor/docs/assets/` (`promo-small-440x280.png`, `icon-128.png`) |
| **`04`** | **Hardware & Lab Workbench** | **硬件与工程实验室** | `/Users/will/Desktop/Projects/mini factory/`, `Stealth Bike Report.pdf`, `OLEDDashboard/`, `MPU6050CurlMonitor_testing11.16.2026/` |
| **`05`** | **Under Excavation...** | **地下扩建中 · 敬请期待** | Data-driven slot in `src/content/projects.ts` so adding future projects automatically adds a new book tab + basement bay |

---

## 3. Technical Architecture & Guardrails

- **Frontend Stack:** `Vite` + `React 19` + `TypeScript` + `Three.js` (`@react-three/fiber`, `@react-three/drei`) + `Tailwind CSS`.
- **Original Procedural Pixel Textures:** Generate crisp `16x16` pixel textures via HTML5 Canvas (`THREE.NearestFilter`, zero mipmap blur) for Deepslate Bricks, Dark Oak Planks, Spruce Beams, Redstone Lamps, Stone Stairs, Bookshelves, and Oak Signs—**0 external Mojang copyrighted files** and **< 50 KB** asset footprint.
- **Typography Pairing:** Pixel display font (`Press Start 2P` / `Silkscreen` + crisp CJK pixel/bold header fallback) strictly for **HUD, signs, and chapter titles**; clean sans-serif (`Inter` + `Noto Sans SC`) for **case-study body text** so recruiters read effortlessly.
- **Backend & Audio Systems (`Sol`):** Cloudflare Workers / Pages Functions + Cloudflare D1 (`migrations/0001_init.sql`) + zero-asset Web Audio synthesizer (`src/audio/`):
  1. `GET /api/signs` & `POST /api/signs` — Moderated/sanitized **Guestbook Sign Wall (`留言告示牌`)** (author, short message `<= 80` chars, timestamp, rate-limit).
  2. `POST /api/visit` & `GET /api/stats` — **Adventurer Visitor Counter** + cached GitHub stars/release metadata for `will-iam08` repos.
  3. `POST /api/contact` — **Contact / Raven Mail** message endpoint stored in D1.
  4. **Resilient Fallback Rule:** `src/api/client.ts` must catch offline/dev errors and return seeded starter signs + static repo stats so the 3D world never blocks or crashes without a backend connection.

---

## 4. Orca 6-Agent Job Assignments & Exclusive Folders

| Orca Bot | Model | Assigned Job | Exclusive Folders |
| :--- | :--- | :--- | :--- |
| **Opus** | **Claude Opus 5.5** | **Chief Architect, PM & Final Integrator** | Root configs, `index.html`, `src/main.tsx`, `src/types/**`, `src/state/**`, `src/App.tsx` |
| **Carbon** | **Gemini 4 Carbon** | **3D Voxel Engine, Physics & World Builder** | `src/world/**` |
| **Sonnet** | **Claude Sonnet 5.5** | **Lead UI/UX Craft — Lectern Book (`目录`) & HUD** | `src/ui/**`, `src/styles/**` |
| **Sol** | **ChatGPT 6.2** | **Backend, Edge Systems & Audio Logic Engineer** | `functions/**` (or `worker/**`), `migrations/**`, `src/api/**`, `src/audio/**` |
| **Neon** | **Gemini 4 Neon** | **Multimodal Content & Bilingual (`EN/中文`) Producer** | `src/content/**`, `public/projects/**` |
| **Hydrogen** | **Gemini 4 Hydrogen** | **QA Automation, Build/Perf & Mobile Tester** | `tests/**`, `scripts/**` |

---

## 5. Multi-Agent Execution Phases

1. **Phase 0 (`@Opus`):** Initialize Vite + React 19 + TS + Three.js + Tailwind + Cloudflare Wrangler scaffold and lock `src/types/` interfaces.
2. **Phase 1 (Parallel — `@Carbon`, `@Sonnet`, `@Sol`, `@Neon`):** Implement isolated directories against `src/types/` with zero cross-folder edits.
3. **Phase 2 (`@Opus` + `@Hydrogen`):** `@Opus` wires `src/App.tsx`; `@Hydrogen` verifies `typecheck`, `build`, `<30s` Recruiter Mode, `EN/中文` completeness, mobile touch controls, 60fps draw-call budget, and offline API fallback.
