# Browser asset follow-ups — 2026-12-02

Base: v5-integration after observatory revert `ac7acf4`. Local asset/cinematic delivery only; Opus owns integrated browser retest and preview deployment.

## Runtime assets

| Asset | Exact bytes | GLB primitives |
| --- | ---: | ---: |
| shuttle.glb | 500524 | 105 |
| pilot.glb | 95748 | 23 |
| **Shuttle + pilot** | **596272** | 128 |
| elevator.glb | **599708** | 79 |
| observatory.glb | **671964** | 79 |

Observatory was 1109564 bytes / 106 primitives after the revert. Static batching is restored, except `Ceiling raft` and `PressureShell light_inset_sand` keep independent geometry and names. Both are documented in CONTRACT section 8 and excluded from simplification. The verifier compares the complete unique position sets with the original roof meshes; they match. Runtime Three.js sanitizes their names to `Ceiling_raft` (138 vertices) and `PressureShell_light_inset_sand` (288 vertices). Both were present with `visible=false` in ObservatoryL2, exposing the Milky Way in desktop and mobile frames.

In-game desktop renderer samples including post-processing: **49 draw calls/frame** at the L2 landing view over 20 animation frames, and **38 calls/frame** looking upward over 10 frames. These are scene/frame measurements, not the GLB primitive count.

Elevator font curve resolution rises from 1 to 3; simplification error falls from 0.06% to 0.01% to preserve outlines. Near elevation lettering increases from .078 to .115 m; far shaft/sector stencils increase from .088 to .220 m and project in front of cables, wholly inside one window pane. The reference's small elevation stencil is `-30M` / `L1 00M`, not literal `ROOM`; original wording is retained. Keycaps grow from .204 × .054 m to .232 × .070 m, with .055 m legends instead of .042 m. Doors, light/screen nodes and clips remain intact.

The remaining shuttle reduction uses 0.1% static batch simplification error and shorter disposable batch labels. Pilot reduction is batch-label metadata only. Contract node names and animation transforms remain unchanged; no decoder is required beyond existing standard KHR_mesh_quantization support.

## Actual cinematic change

Only flight_out is regenerated. Passenger approach, seat/stand heights and the ramp walk-off through 20.18 s remain intact. After stepping onto the pad, the camera moves around the ship's side to a front three-quarter view at world/opening `(-14,45,-39)`, aimed near the nose/canopy. The final deploy cue moves from 21.92 to **21.0 s**; the exterior lasts to **24 s**, showing the complete 2.79167 s WingsDeploy clip and a fully deployed end pose. This uses the task's exterior-shot alternative instead of deploying during the passenger's exit at 18–19 s. The existing departure path through 22 s is retained and then held for the final two seconds.

The editable flight_out Blender scene and generator match this timing. Flight_in JSON and Blender source are untouched. Added verifier checks require the complete deployment to fit in the timeline and the final camera to be in the front quarter. Windows path matching and interleaved UV accessor reading are repaired in verify_flights so the existing checks execute correctly on this machine.

## Validation

- `npm run typecheck`: pass.
- `npm run build`: pass.
- `node --no-warnings design/cinematics/verify_flights.mjs`: **exit 0**, both routes tested against 4779 tower/antenna/trim boxes at 120 Hz. See `flights.log`.
- Flight_in minimum city/traffic-axis/pad-structure clearance: 4.37 / 21.96 / .52 m; flight_out: 5.38 / 21.96 / .81 m. Deck tolerance remains -0.001 m. Existing late inbound interior sightline diagnostics remain informational.
- `verify_acceptance.cjs` against unoptimized authored assets: **zero glTF errors and zero warnings**, all clips/durations and contract transforms preserved. 99 shuttle, 36 pilot, 18 elevator and 27 observatory animation pose samples; 59 observatory contract nodes including both roof meshes. Full machine-readable results in `validation.json`.
- In-game Orca browser inspection: desktop 1440×900 and mobile landscape 844×390 with touch UI. Shaft/sector/elevation lettering reviewed at moving-ride instants 1.9 and 2.13 s. Keycaps inspected with a temporary development camera aimed at the actual loaded elevator model; no application camera/UI code changed. Existing mobile movement hint can overlap passing signs at some other moments in the ride.
- Live outbound playback screenshots show folded wings before deployment and moving wings during deployment; the 23.9 s development freeze confirms the fully deployed pose and nose framing. Unlike the live capture, the existing cine freeze hook applies wing events at their end pose, so it was used only for the after frame.

## Screenshot evidence

All files are local to this worktree under `.qa-shots/followups/` (not committed). Absolute directory:

`C:/Users/willi/orca/workspaces/personal-website/v5-browser-followups/.qa-shots/followups/`

- `flight-before.png`, `flight-during.png`, `flight-after-nose.png`
- `elevator-desktop-1_9.png`, `elevator-desktop-2_13.png`
- `elevator-mobile-1_9.png`, `elevator-mobile-2_13.png`
- `elevator-desktop-keycaps-inspection.png`, `elevator-mobile-keycaps-inspection.png`
- `elevator-mobile-panel.png`
- `l2-desktop-sky.png`, `l2-mobile-sky.png`

## Regeneration

Used the existing working Blender 4.2.0 copy in `%TEMP%/model-acceptance-tools/blender-4.2.0-windows-x64/`. Build elevator with `design/blender/build_elevator.py`, then run `optimize_acceptance.cjs <raw-models-dir> <output-dir> shuttle pilot elevator observatory` with the glTF-transform tools in NODE_PATH. The generator accepts an optional list of models so unrelated assets need not be rewritten. Cinematics use `build_flights.author('flight_out')`, `export()`, then `preview_environment()` with the verifier's `--layout` output to retain the editable city reference set.
