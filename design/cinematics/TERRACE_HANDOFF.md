# Observatory outdoor terrace

Runtime replacement: `public/models/observatory.glb`, **1,013,100 bytes**, 53 visible
primitives and 23,854 visible triangles after hiding collision meshes (95 instanced
primitives, 99 stored primitives including four unused collider meshes, 24,358 instanced
triangles). This corrected export supersedes a4119fe's older-source export.
It composes the terrace delta onto accepted **3aacccb** (671,964 bytes, 49 visible draws,
20,331 visible triangles): +4 visible draws, +3,523 visible triangles. The original
authored baseline was 1,109,564 bytes / 76 draws / 25,397 visible triangles; the superseded
terrace was 1,366,924 bytes / 80 draws / 27,817 visible triangles.

All **104 original nodes and their world transforms** are preserved, including
`Ceiling raft` and `PressureShell light_inset_sand` as separately hideable meshes.
Both roof meshes have byte-equivalent position/normal/index arrays to 3aacccb.
All animation channel targets, interpolation, times and output samples match 3aacccb
exactly: DoorsClose/DoorsOpen 1.2000000477 seconds, TelescopeSlew 12 seconds.
KHR_mesh_quantization and KHR_materials_emissive_strength are inherited from the
accepted baseline; there is no Draco, KTX2, meshopt or new decoder requirement.
glTF validator: **zero errors and zero warnings**.

Mount unchanged at world `(600,-30,0)`, scale 1, no root rotation.
All following coordinates are observatory-local **glTF** metres, +Y up.

| Node / feature | Transform / semantics |
|---|---|
| ObservatoryTerrace | Identity, new static geometry parent |
| LandingThreshold_Terrace | `(-4.2575,0,5.520481)`, floor point |
| Spawn_ObservatoryTerrace | `(-7.6,0,9.4)`, floor point, add 1.65m eye |
| CamTerraceCity | `(-7.6,1.65,9.4)`, already an eye, add nothing |
| Spawn/eye orientation | Quaternion `(0,.7071068,0,.7071068)`, yaw +PI/2, face -X west |
| CamTerraceCityLook | `(-80,.8,9.4)` |
| DeckFloor_COL | Empty center `(-6,-.11,9.65)`, half_extents `[4.8,.11,2.35]`, surface_y=0, collision=floor |
| DeckRail_COL | Identity empty containing `COL_TerraceRail_*` obstacle meshes |
| Light_TerraceAccess | `(-4.2575,2.6,6.5)`, existing Light_* extras convention |

The outdoor deck is x [-10.8,-1.2], z [7.3,12], top y=0. The neck is 1.4m wide,
from the real removed rear-wall cassette to z=7.3; there is no stair or threshold lip.
Railings are 1.10m high with toe boards and close vertical infill. The western view
has no glass, roof or cladding above rail height, leaving the 1.65m eye sightline clear.
The enclosing COL_Bounds is expanded and explicit void blockers prevent walking off
the nonrectangular footprint. Existing runtime COL_* AABB extraction supports these.
DeckFloor_COL is support metadata, **not a wall**; DeckRail_COL is a metadata parent.
Do not turn either empty into an enclosing obstacle box.

Collision evidence: sampled 404 positions with player radius .55m along local floor route
`(0,4.05) -> (-4.2575,3.8) -> (-4.2575,6.5) -> (-4.2575,9.4) -> (-7.6,9.4)`
(x,z pairs), zero obstacle intersections against actual exported collider AABBs.
Cab/lift nodes are preserved; the original source `observatory.blend` is unchanged.

**Integrated browser verification:** source integration 4fb6596 (tested via its descendant
f78f558 dev server) now reuses the existing city west of L2. A local HTTP review proxy
served this candidate GLB over that unmodified app. The inside-to-neck passage and west
city view were inspected in Orca at 1440x900; the runtime loaded the authored terrace
spawn and kept both exact roof meshes hidden by default. Both named meshes were toggled
on and off inside; the ceiling and its light strips disappear together, exposing the sky.
Real keyboard movement walked from local `(-4.2575,3.8)` through the cassette and neck
to `(-4.2575,9.32)` and west to `(-7.1375,9.32)`, keeping floor y=-30 in world space.
Further west movement stopped at world x=589.7425 and remained there under continued
input, against the western rail (deck outer edge x=589.2). The .55m player route therefore
passes the opening and is blocked by the perimeter. Browser console had no errors;
there was a pre-existing THREE.Clock deprecation warning and Vite proxy websocket fallback.
Browser screenshot evidence
is `design/renders/connected/slim-terrace-*.png`. No city redesign is included in the GLB.

Rebuild with Blender 4.2 LTS:
`blender -b --factory-startup --python-exit-code 1 -P design/blender/build_observatory_terrace.py`.
The editable `observatory.blend` remains a construction reference only, and the separate
editable `observatory_terrace.blend` retains that scene plus the new geometry. The runtime
generator exports **only the new geometry** from Blender, then invokes
`compose_observatory_terrace.cjs` to remove the wall cassette and append the terrace into
the pinned `design/blender/observatory_slim_base.glb` from 3aacccb. Its SHA-256 must be
`de7a2cd0947446c4f2dc1448b9482475e9175c7feec34a4c3315f0581e1801af`; the generator asserts this
and the editable-reference hash before export. It never re-exports baseline geometry
through Blender. Two complete runs produced candidate SHA-256
`3277e25e6c6ebda536cf55852698ffba786bb0adfe828ecbcbd9c74e6ef62744`.
Composer/verifier require @gltf-transform/core/functions/extensions v4, gl-matrix and
gltf-validator in NODE_PATH (this machine: `%TEMP%/model-acceptance-tools/node_modules`).
Run `verify_slim_terrace.cjs` for the comparison of all three baselines, exact node/roof/clip
checks and validator evidence; output is `design/renders/connected/slim-terrace-validation.json`.
Shared palette/1K embedded trim come from
`build_connected_environments.py` / `connected_trim.jpg` in landing delivery 07aa54d.
The runtime GLB applies independently of landings.glb. Review JPGs are in
`design/renders/connected/terrace_*.jpg`. Typecheck and Vite build pass.
