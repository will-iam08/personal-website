# Original lab exterior asset

`public/models/lab_exterior.glb` is independently loadable and additive; it does not
replace labpad.glb, lab.glb, elevator.glb or their nodes/clips.
1,075,920 bytes; **8 visible material primitives/draws, 16,748 visible triangles**.
16 stored/instanced primitives including 8 hidden box colliders (96 additional triangles).
SHA-256: `cab554c70a4a14b29a8b9c3f1e524da73f8755249b41e0f357d07fcea1df9112`.
No Draco, KTX2, meshopt, or geometry decoder requirement. Original ceramic trim is
1024px JPEG, embedded; cladding, flashed window bands, load-bearing corner spines,
service hatches, drain leaders, roof air handlers, cable trunks and antenna are original.
The palette uses rough mineral surfaces, satin titanium and subdued solar-control glazing.

## Mount and integration

All coordinates are **glTF** metres, +Y up, +X right, -Z north/inward from the pad.
Root `LabExterior` is identity. Mount at **world `(0,48.5,0)`, scale 1, no rotation**.
If mounting inside the existing `OPEN_OFFSET=(-62,-11.5,300.8)` group instead, use
**opening-space `(62,60,-300.8)`, no rotation**. Do not parent under the lab pad's PI yaw.

| Exact node | Root-local position / semantics |
|---|---|
| Threshold_LabExterior | `(0,0,2.8)`, floor point, existing airlock trigger plane |
| Spawn_LabExterior | `(0,0,10.2)`, floor point, add 1.65m eye, face -Z |
| PadBridge_LabExterior | `(0,0,11.8)`, pad walkway / forecourt seam |
| Light_ExteriorEntry | `(0,3.5,4.1)`, optional point anchor, extras color `#ffd3a3`, intensity 24, distance 11 |
| COL_Exterior* | Hidden AABB obstacles for portal shoulders, pavilion sides and rails |

Forecourt and pad walkway both have top y=0 at the seam (world y=48.5). The 5.2m-wide
railing gate remains open at x +/-2.6; the pavilion entrance is aligned at z=2.8. Existing
invisible `rooftopDoor` interaction proxy at world `(0,50.58,3.02)` can be retained.
The visible entry leaf is static, matching the existing teleport/entry flow.
Sampled 101 route points at player radius .55m from local `(0,11.8)` to `(0,4)`:
zero intersections with the actual exported COL_Exterior* AABBs.

**Source integration by Opus:** replace the legacy exterior portions only. In
LabTowerAndStations.tsx, tbGeo is the tower body and tdGeo is exterior trim; remove/hide
their old exterior geometry, rooftop pavilion visor/header, visible hexagonal door,
old rooftop rails/forecourt, old radar/beacon/hologram rings/searchlights and floating
exterior display planes. Preserve the invisible rooftopDoor action proxy and interior,
stations and basement. Keep station/labpad/shuttle and their original transforms.
Hide new COL_* after optional extraction and add the authored entry light if wanted;
calibrate its intensity with the integrated bloom/exposure. The original runtime light
and loader materials were not changed by this asset commit.

## Evidence and reproduction

`build_lab_exterior.py` runs in Blender 4.2 LTS, writes `lab_exterior.blend`, GLB and
review stills. Shared helpers/trim are from landing delivery 07aa54d. Runtime GLB usage
is independent of the landing and terrace deliveries. Before export, the generator
asserts the actual accepted labpad SHA-256
`2679de2b8fc532bb7200e3734dd16f4b6382d542db30032328f80389394ccfd1`
(matches 3aacccb) and normalized-LF flight_in.json SHA-256
`e7ce9d9b7d1cf8669f336216ce08cea7b999e31f5b379dec97e45908b4b38610`.

**Correction to the previous review window:** the integrated default flight is 52s.
Its meaningful arrival/exit reviews are **36/42/46s**, not 15.5/16/18.5/20/22s.
The previous claim that 20/22s clearly framed the entry did not establish actual runtime
arrival readability. The updated Blender generator samples 36/42/46s; its review pad
remains the unchanged labpad.glb at world `(0,48.5,29.5)`, yaw PI. Review lights/pad
are excluded from export. Cycles images omit the shuttle and city and cannot prove
visibility through their geometry. Prefer the actual renderer evidence below.

`exterior-browser-entry.png` is an actual Orca browser model inspection in the integrated
f78f558 app via an owned local proxy: candidate mounted at the proposed transform,
legacy tower group hidden for review, candidate colliders hidden and entry light instantiated.
This temporary QA injection did not edit source or wire final loading/interactions.
This older injected inspection is historical only. Final loading is now integrated by
42a71f4, with 4e53076 providing actual approach, collision and entry QA.

glTF validator: zero errors / zero warnings. Typecheck and Vite build pass. Review PNGs:
`design/renders/connected/exterior_architecture.png`, `exterior_pad_eye.png`,
`exterior_flight_*.png`, `exterior-browser-entry.png`.
Rebuild: `blender -b --factory-startup --python-exit-code 1 -P design/blender/build_lab_exterior.py`.
Add `-- --asset-only` to skip offline Cycles reviews.

## Integrated lettering and portal repair (2026-12-03)

Based on 4e53076, including original asset 457d4c2 and loader 42a71f4. No `src`
changes. All contract node transforms/extras and collider bounds match the old asset;
pad seam, walk surface and public asset path are unchanged. No actual light is added.

Two independent causes were found: curve resolution 1 reduced curved glyph strokes
to angular chords; the projecting visor also occluded the header baseline from the
1.65m pad eye, hiding the period and L feet. Solid closed lettering now uses resolution
8, 1mm extrusion, 2.5mm stroke expansion, wider character spacing and restrained ivory
emission. Header baseline moves from 4.78m to 5.18m within its lintel to clear the visor.
Service lettering increases from .17m to .22m and both secondary signs sit clearly
in front of the facade. Frame/ceiling strips share the existing amber material;
selected portal returns/ceiling/door inset share one gently emissive liner material.

Authoritative actual-renderer before/after evidence and native-resolution sign crops:
`design/renders/entry-lettering/qa/`. Before means original 457d4c2 GLB under the
same integrated loader, **not** the `?ext=0` legacy exterior. `before/after-flight_in-`
`36/42/46-1440x900@1/@2.png` and `before/after-pad-entry-1440x900@1/@2.png`
use default poses, unchanged ultra quality, exposure **0.7**, CSS 1440x900, and
1440x900 / 2880x1800 render buffers. Camera positions/quaternions are identical;
the pad FOV easing differs by less than .005 degrees (under .1 pixel). Rain/animated
world details vary. Full signs and header/service/visitor/portal crops were inspected
at DPR1 and Retina DPR2: complete curves, punctuation and baselines, no sign z-fighting.

At 36s the shuttle doorway still physically occludes part of the distant header and
secondary signs; this is an unchanged cinematic limitation. At 42s the header reads,
secondary signs are small; at 46s and pad distance all three read. The portal has visible
returns, ceiling and upper leaf depth; it remains a closed static leaf, not an open lobby.
No camera, exposure, bloom, light, proxy or interaction behavior was changed.

Validation: `design/renders/entry-lettering/validation.json` (zero errors/warnings),
`asset-inspection.json`; build and typecheck pass. Reproduction helpers:
`design/blender/capture_entry.mjs` (project Playwright QA hooks; PW_CORE required,
BEFORE_GLB optionally selects a copy of original 457d4c2), `crop_entry.cjs`, and
`validate_entry.cjs` (NODE_PATH to gltf-validator/sharp tools). Regression run:
`tests/lab-exterior.mjs`, LABEL=repaired, DSF=1; see `qa/integrated-qa.log` and costs.
The original run and the first repaired run passed rails, gate, shoulders, hidden
colliders, legacy hiding, and walking into main-floor lab, with no console errors.
The final isolated repaired run recorded **one failure**: east shoulder "not stopped"
at `(6.50,3.51)`, still safely outside the shoulder. All other pushes and entry passed,
with a clean console. This is an intermittent movement-sampling assertion, not proven
penetration: the current resolver rejects an intersecting step rather than clamping
to the contact plane, so smaller subsequent frame steps can approach contact after
an earlier blocked step. The test flags >.02m movement between its 2s and 3s samples.
Its exact mechanism was not instrumented; coordinator should review that assertion
if it recurs. This asset leaves the resolver and tests untouched, and validation
proves all eight collider transforms and accessor bounds are identical. Keep the
failure visible in `qa/integrated-qa.log`; do not describe the final suite as all green.
Performance results are local
Chrome/D3D11 desktop samples, not phone or cross-GPU guarantees.

Final isolated DPR1 regression samples (whole composed frame including postprocessing):

| View | Original GLB draws / frame p50 / GPU p50 | Repaired draws / frame p50 / GPU p50 |
|---|---|---|
| 22s | 71 / 7.6ms / 3.31ms | 71 / 7.8ms / 3.07ms |
| 42s | 58 / 7.6ms / 3.63ms | 59 / 7.8ms / 3.42ms |
| Pad | 50 / 7.6ms / 3.58ms | 51 / 7.6ms / 3.47ms |

The repair adds one material draw when visible; frame p95 remains 8.3–8.4ms.
These short samples support no substantial regression; small timing differences are
noise, not evidence of a speedup. Asset cost grows by 208,432 bytes and 5,211 triangles
to retain solid glyph detail without adding a text texture request or decoder.
