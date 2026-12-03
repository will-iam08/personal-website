# Original lab exterior asset

`public/models/lab_exterior.glb` is independently loadable and additive; it does not
replace labpad.glb, lab.glb, elevator.glb or their nodes/clips.
867,488 bytes; **7 visible material primitives/draws, 11,537 visible triangles**.
15 stored/instanced primitives including 8 hidden box colliders (96 additional triangles).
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
`62ea42c2155f46b20132f06a78ab6349a1942da9a7f9133b0a415e11b727e8bb`.

The flight reviews use **actual inbound keyframe positions, quaternions, camera offsets,
look targets and vertical FOVs**, converted from opening space to this asset's frame:
15.5s, 16s, 18.5s, 20s and 22s. The pad is the actual unchanged labpad.glb, mounted at
world `(0,48.5,29.5)` with yaw PI. Review-only pad and lights are excluded from export.
The late turn at 15.5/16s looks away from the tower; these reviews are intentionally
empty sky, exposing the real camera constraint. At 20/22s and the pad eye, the approach
clearly frames the entry. No cinematic camera was changed. These Cycles images do not
include the shuttle hull or city, so they prove exterior framing rather than canopy occlusion.

`exterior-browser-entry.png` is an actual Orca browser model inspection in the integrated
f78f558 app via an owned local proxy: candidate mounted at the proposed transform,
legacy tower group hidden for review, candidate colliders hidden and entry light instantiated.
This temporary QA injection did not edit source or wire final loading/interactions.
Final source integration and an end-to-end flight/entry retest remain with Opus.

glTF validator: zero errors / zero warnings. Typecheck and Vite build pass. Review PNGs:
`design/renders/connected/exterior_architecture.png`, `exterior_pad_eye.png`,
`exterior_flight_*.png`, `exterior-browser-entry.png`.
Rebuild: `blender -b --factory-startup --python-exit-code 1 -P design/blender/build_lab_exterior.py`.
