# Model acceptance — 2026-12-02

Local asset changes based on `v5-integration` commit `7505535`. Before editing,
the integration working copy had only an uncommitted web change in
`src/world/LabTowerAndStations.tsx`; no newer model sources or exports existed.
No web files, shared contracts, flight paths, or integration changes were edited.

## Measured exported assets

Sizes are actual GLB bytes, without HTTP compression. Counts are glTF mesh
primitives/materials, before runtime collider hiding or live material replacement.

| Asset | Before bytes | After bytes | Primitives before → after | Materials before → after | Triangles before → after |
|---|---:|---:|---:|---:|---:|
| shuttle | 1,516,452 | 510,896 | 132 → 105 | 38 → 36 | 26,576 → 14,565 |
| pilot | 133,652 | 96,580 | 32 → 23 | 13 → 13 | 4,824 → 4,704 |
| elevator | 922,944 | 559,248 | 84 → 79 | 17 → 17 | 16,270 → 14,590 |
| observatory | 1,109,564 | 674,296 | 106 → 79 | 20 → 20 | 25,757 → 20,691 |
| lab | 1,498,232 | 1,041,364 | 49 → 49 | 23 → 23 | 25,718 → 20,669 |

Shuttle + pilot: **607,476 bytes / 593.24 KiB**, down from 1,650,104 bytes
(63.2% smaller). This is 7,476 bytes (1.25%) above a strict decimal 600,000-byte
limit; it fits 600 KiB. Elevator meets the strict 600,000-byte target.

The 4096 × 2048 sky JPEG grows from 599,524 to 766,074 bytes. Its galactic plane
now crosses the upper hemisphere instead of hugging the horizon; brighter cloud
structure, dark dust lanes and concentrated stars read clearly looking upward.
The procedural illustration is original. The existing telescope stills are unchanged.

## Changes

- Shuttle: extend the nose to Blender +Y 7.60 m; lower the visor crown; darken the
  alpha-blended canopy; reduce cabin-window height; deepen intake throats and recess
  baffles. Dim nozzle idle emission from 2.4 to 0.18 while retaining animated thrust.
  Preserve the existing long folding wings, hydraulic rigs and articulated landing gear.
- Keep robust, dense Boolean canopy cutters; dissolve only coplanar hull subdivisions
  in the export. Remove small export bevels and hidden seat-detail bevels while keeping
  the editable source and visible padded-seat contours.
- Batch rigid meshes by material within their closest animated transform owner.
  Preserve group empties, animation pivots, every screen, collider, button, mutable
  light and glass node; remove only disposable static mesh leaves.
- Consolidate static console paint into hull dark and seat trim into hull accent.
  Screen materials stay separate. Normals use signed normalized bytes; shuttle/pilot
  static batch positions use normalized 16-bit values with compensation only on new
  batch nodes. All exports declare standard `KHR_mesh_quantization`, which Three.js
  GLTFLoader loads directly. No Draco or meshopt compression/decoder is used.
- Elevator: lower text outline resolution from 3 to 1, keeping physical lettering.
  Observatory: 25.5% fewer primitives, preserving telescope and landing-door rigs.
  Lab: 30.5% fewer bytes before adding anything, preserving its 49 primitive batches,
  separate Basement owner, AO maps and interaction metadata.

## Verification

`verification.json` records the baseline and final file metrics and every clip.
Khronos glTF Validator: **zero errors and zero warnings** on all five final GLBs.
Three.js GLTFLoader loaded the final geometry and clips, including quantization.
The Node check substitutes blank textures only because Node has no browser image
decoder; the Blender renders below load the actual embedded images.

Compared 327 contract nodes against the integration exports: exact names, parents
and authored local transforms remain. Screen meshes retain their position-to-UV
mapping and full-face UVs. Compared animated world transforms across **all 22 clips
at nine time samples each (198 poses)** with 0.0001 matrix tolerance. This includes
wing hinges and hydraulic barrels/rods, ramp, gear, seated pilot, telescope and doors.
Every clip name and duration is retained.

`npm run typecheck`, `npm run build` and `git diff --check` pass.

## Render evidence

All renders use the actual final exported GLBs/JPEG, not the higher-detail source.

- `acceptance_wings_deployed.jpg` — WingsDeploy end, frame 68.
- `acceptance_wings_midfold.jpg` — WingsFold midpoint, frame 33.
  Both use camera `(11, 23, 9.78)`, look `(0, -0.35, 6.10)`, 34 mm, shuttle altitude
  3.1 m. This fixes the older comparison's different camera and ship altitude.
- `elevator_export_cabin.jpg` — cabin-wide view at authored eye height.
- `elevator_export_panel.jpg` — legible LIFT 01, L2, L1 and B1 physical labels.
- `sky_up_60.jpg`, `sky_up_85.jpg` — perspective upward sky checks. Compare the latter
  with integration `.qa-shots/13-l2-sky-up.png`, where only sparse stars were visible.

## Reproduction

Use Blender 4.2.0 or 4.2 LTS. Run the existing shuttle/elevator builders with their
documented source-output arguments, directing raw GLBs to a separate staging folder.
Put freshly exported or unchanged baseline pilot/observatory/lab GLBs in that folder.
Do not run optimization repeatedly over already optimized files.

Install standalone tools outside the repository (no package/lockfile changes):

```powershell
npm install --prefix <tools> @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 meshoptimizer gl-matrix gltf-validator three
$env:NODE_PATH='<tools>/node_modules'
node design/blender/optimize_acceptance.cjs <raw-models> <optimized-models>
node design/blender/verify_acceptance.cjs <baseline-models> <optimized-models> <report.json>
blender -b --factory-startup -P design/blender/build_acceptance_sky.py
blender -b --factory-startup -P design/blender/render_shuttle.py -- <optimized-models> <renders> acceptance_wings_deployed acceptance_wings_midfold
blender -b --factory-startup -P design/blender/render_acceptance.py -- <models-with-sky> <renders>
```

## Remaining acceptance

Opus owns the browser retest and preview deploy. In particular, confirm the upward
sky with the site's tone mapping, live screen replacements, flight/wing transitions,
and elevator touch interactions. The Blender sky views establish image content and
orientation, not browser performance or final art sign-off. The shuttle's combined
size has the small decimal-budget overrun quantified above; no broader character,
city, wing-span or landing-gear redesign was undertaken in this acceptance pass.
