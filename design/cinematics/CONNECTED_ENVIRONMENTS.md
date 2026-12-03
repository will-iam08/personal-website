# Connected environment asset delivery

## Elevator landings

`public/models/landings.glb` is additive and does not replace elevator.glb.
Rebuild with Blender 4.2 LTS:
`blender -b --factory-startup --python-exit-code 1 -P design/blender/build_connected_environments.py -- landings`.
Source: `design/blender/landings.blend`. Original 1024px reusable ceramic trim:
`public/models/connected_trim.jpg`, embedded in the GLB.

All positions below are exported glTF metres (+Y up, -Z from cab into hall), scale 1.
`Landing_L2`, `Landing_L1`, `Landing_B1` each have identity transforms. They intentionally
overlap: show exactly one root. Place its scene at `ELEVATOR_ORIGIN=(0,-400,0)`.
Keep origin-floor root during selection/closing; switch while doors are closed, then reveal
destination root. Hide all `COL_*` meshes after reading collision boxes. Optional
`Light_Landing_<floor>` anchors carry color/intensity/distance extras.

`LandingThreshold_L2/L1/B1` each sit at cab-local `(0,0,-1.488)`.
The cab DoorCab pivots are at z=-1.334 and the cab sill ends at z=-1.488.
The landing floor starts at z=-1.480 (8mm horizontal overlap with sill), top exactly y=0.
`LandingSpawn_<floor>=(0,0,-3.5)` is a floor point; add 1.65m eye height, face -Z.
The central approach has >2.4m free width after benches/racks and opens into a cross hall.
The entry aperture is x +/-0.90m, clear to y=3.33m; the cab remains the narrower portal.

Source integration by Opus: remove/hide existing reveal background plane `(0,1.4,-3.4)`
and procedural floor plane at y=.01; both obscure the true hall and its flush threshold.
This delivery does not alter any cab node, door clip, shaft stencil or live panel.
DoorsClose/DoorsOpen remain in the independently integrated elevator asset (1.2 seconds).

Actual exported budget: 362,672 bytes total, 6 visible primitives/draws per selected floor.
L2 1,019 triangles; L1 995 triangles; B1 1,898 triangles. Hidden collision meshes are extra
and must not be drawn. No Draco, KTX2 or meshopt. Review stills are under
`design/renders/connected/Landing_*_cab_eye.png`, from exported-contract eye
`(.05,1.65,.85)` facing through the opening. These are lit Cycles reviews, not browser evidence.
Run `node design/blender/inspect_connected_glb.mjs public/models/landings.glb` to inspect
actual nodes, bounds, extras, triangles and primitives. Typecheck and Vite build pass.
