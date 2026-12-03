# Observatory outdoor terrace

Runtime replacement: `public/models/observatory.glb`, 1,366,924 bytes, 80 visible
primitives and 27,817 triangles after hiding collision meshes. Compared with integrated
base: +4 draws, +2,420 triangles. There are no new compression extensions.
Preserves existing Landing_L2, lift leaves, call button, telescope, focus and eye nodes,
with the same local translations; DoorsOpen/DoorsClose and TelescopeSlew remain exported.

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

**Source dependency for Opus:** L2 is isolated at x=600 and currently the asset's review
background only shows the galaxy. Reuse/expose the existing city skyline west of L2
within the active floor's draw/fog range so the city appears below the terrace horizon.
The sky dome/fog and exterior visibility remain source owned. No city redesign or
invented skyline is included in this GLB. Review JPGs show asset sightline/access only,
not a completed browser city view. Runtime still needs browser verification after integration.

Rebuild with Blender 4.2 LTS:
`blender -b --factory-startup --python-exit-code 1 -P design/blender/build_observatory_terrace.py`.
It starts from original `observatory.blend`, writes editable `observatory_terrace.blend`,
and exports the replacement. Shared palette/1K embedded trim come from
`build_connected_environments.py` / `connected_trim.jpg` in landing delivery 07aa54d.
The runtime GLB applies independently of landings.glb. Review JPGs are in
`design/renders/connected/terrace_*.jpg`. Typecheck and Vite build pass.
