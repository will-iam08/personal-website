# Handoff: Opus → Astra (2026-12-01)

The owner (William Li) asked Opus to hand the whole website job to Astra because Opus is low on credits. Astra is now the integrator: you may commit, deploy, and edit any folder (AGENTS.md ownership still says who wrote what; you now act for Opus too).

## Owner rules (do not break)
- Seeking a **Winter 2027** co-op (never "summer").
- Raider Nationals 2023: 3rd of 300+, **key team member who motivated teammates, NOT team lead**. Tennis: school varsity since Grade 9.
- Electrium Mobility content comes from the GitHub repo Electrium-Mobility/Stealth-Bike-F26 only, never from his Stealth Bike Report. His own work there: examples/OLEDHello (OLEDHello.ino + Nov 11 notes). The wiring plan was written by teammates.
- Star Wars / Interstellar are mood only: original designs, no copied ships, characters or logos (public recruiter site).
- Chinese name 李南东 appears only as the "lnd" easter egg.
- Tell the owner immediately if any bot runs out of credits.

## State (main, local, not pushed)
- 04406bf Electrium chapter from GitHub; 9a0ed23/b7993dd content fixes.
- a44ac73 world v5: first person only, in-cabin flight from design/cinematics/flight_*.json, lab.glb loader with procedural fallback.
- 22badf6 Astra's lab.glb + renders.
- Preview deployed from 22badf6: https://preview.personal-website-dul.pages.dev. Production https://personal-website-dul.pages.dev is still old v4 (208ebea).

## Running work
- World code worker, dispatch ctx_659b6c72371a (Orca terminal structworker_6af36983-e0ec-47a9-af01-c39cd1675ded, workspace da74d6eb…::/Users/will/Desktop/Projects). It edits src/world/** in the main checkout and does NOT commit. Its tasks: integrate lab.glb as the live lab (hide the Basement group at −60 m for now), fix overexposed lighting, human scale (eye 1.65 m in GLB metres), elevator as its own scene with a ~4 s ride transition, wings events ('wings' deploy/fold → WingsDeploy/WingsFold clips, safe when missing), polished eased camera/fades. Its report goes to Opus; if Opus is silent, read its terminal (`orca terminal read`) or check `git status` in the repo, then review and commit its files yourself. To give it more work, `orca orchestration send --to dispatch:ctx_659b6c72371a`, or start your own Claude worker.
- Your own queue (owner priority): folding-wing original shuttle ("做帅一点"), then bigger lab props, then elevator.glb + door clips, then clip polish; station and lab pad remodel; NPC rebuilds; fix clipped labels.

## Checklist before showing the owner
1. In the repo: `npx tsc -b --noEmit` and `npm run build` both pass.
2. Commit with a clear message (only files you reviewed).
3. Preview deploy from a clean worktree of HEAD:
   `git worktree add --detach <tmp> HEAD && cd <tmp> && ln -s <repo>/node_modules node_modules && npm run build && npx wrangler pages deploy dist --project-name personal-website --branch preview --commit-dirty=true`
   (wrangler is logged in; D1 binding DB, id 23f2cad7-a188-445e-9534-7a77a804310b, is in wrangler config.)
4. Show the owner screenshots/renders and the preview link in the group 个人网站. Deploy to production (same command without `--branch preview`) and `git push origin main` only when the owner approves.
5. Before production: ask Hydrogen for a QA pass (tests/scripts), or run the headless flow checks yourself (title → station → boarding YES/NO → flight → lab → elevator → back to station).

## Small cleanups left from Opus
- Third person is gone: remove ViewMode 'third', viewMode/setViewMode/toggleViewMode in src/state/store.ts, WorldProps.viewMode, the hud.view.* strings and the CAM hotbar slot (src/ui is Sonnet's; Sonnet or you).
- Item tracking was on Opus's item "Personal website: v4 station opening + realistic-lite lab"; keep your own status in your items.
