# W.LI-01 flight cinematics

`flight_in.blend` flies from Skyline Station 7 to the lab in 52 seconds. `flight_out.blend` returns to the station in 54 seconds, including a stationary deck view of the departing shuttle. Both run at 24 fps. The matching JSON is consumed by `src/world/opening/cinematics.ts`; current phase timing, transforms and anchor coordinates are in [CONTRACT.md](CONTRACT.md).

## Edit and export

1. Open a flight in Blender 4.2. Use camera view and scrub the timeline to review the boarding, climb, cloud tops, approach and landing markers. The preview includes the shuttle, pilot, pads and a proxy of the seeded city.
2. Key the shuttle on `CIN_ShuttlePath`. The scene uses metres, with Blender +Z up and +Y forward. The exporter converts positions and rotations to the opening-space Three.js axes. The world applies `OPEN_OFFSET` during playback.
3. Key `CIN_Camera` in local space for head motion. Its parent is `CamCopilot`. Move `CIN_LookAt` to change gaze; Camera Data → Lens changes vertical FOV. Seated eye is 1.20 m above the deck, standing eye 1.65 m. Hold the seat until touchdown and full ramp opening, rise vertically at `ExitSeatRise` to clear the headrest, then follow the central doorway, aisle and open ramp markers. Outbound from 46 seconds the authoring script compensates local camera keys to hold the opening-space deck eye; the JSON exports this segment with `camera.space="world"` and a duplicate-pose boundary key.
4. Move an event by dragging its numbered timeline marker. Edit its payload in Scene Properties → Custom Properties → `events_json`. Marker numbers follow the order of the event array. Event times are rounded to the nearest frame.
5. Save the scene. From the project root, run the corresponding command and then check both exports.

```sh
Blender -b design/cinematics/flight_in.blend --python-exit-code 1 -P design/cinematics/build_flights.py
Blender -b design/cinematics/flight_out.blend --python-exit-code 1 -P design/cinematics/build_flights.py
node design/cinematics/verify_flights.mjs
```

The exporter includes every authored rotation frame (24 Hz) and every edited camera key. The verifier samples the production `CineSampler` and exported ramp, gear and wing animations at 120 Hz. It compares the animated envelope with seeded skyline boxes, traffic lanes and both pads' above-deck fixture triangles; it measures eye/surface clearance, ramp support, right-wing/station clearance, ship yaw (≤45°/s), 100 ms-window yaw acceleration, gaze continuity and final world poses. `--motion-only` skips collision scans for quick iteration. It also checks actual exported anchors, the byte budget, clip endpoints, screen UVs and pilot hand placement.

## Rebuild the authored scenes and models

Use these commands to regenerate the checked-in art from the Python authoring scripts. The flight build uses the current project’s Node dependencies to regenerate the city reference. Save edited scenes separately before running a rebuild.

```sh
Blender -b --python-exit-code 1 -P design/blender/build_shuttle.py -- design/blender/shuttle.blend public/models/shuttle.glb
Blender -b --python-exit-code 1 -P design/blender/build_characters.py -- design/blender public/models
Blender -b --python-exit-code 1 -P design/cinematics/build_flights.py -- --build
Blender -b --python-exit-code 1 -P design/blender/render_shuttle.py -- public/models design/renders
Blender -b --python-exit-code 1 -P design/blender/render_researcher.py -- public/models design/renders
```

After rebuilding the shuttle, run `optimize_acceptance.cjs <raw-model-dir> <optimized-dir> shuttle`, then copy only its shuttle GLB into `public/models` before rebuilding the flights. The optimizer preserves contract nodes and the accepted geometry, applies standard `KHR_mesh_quantization` without a decoder, and retimes whole-frame Blender ramp takes to exactly 1.30 s. See [flight-walk/REPORT.md](../renders/flight-walk/REPORT.md) for exact Windows reproduction commands and current measurements. The separate pilot GLB is read-only in this follow-up.

The model sources retain the editable hull cutters, rig pivots and named NLA tracks. Open the NLA Editor and solo a track to inspect its take. Wing clips last 67 frames at 24 fps (2.79 s). Both wings start folded at 78° and deploy to level. The stabilizer is fixed. The two authored flights cue deployment 0.8 s after lift and fold 2.875 s before touchdown. The raw GLBs use +Y up, −Z forward and +X right. The shuttle root is on the pad surface and the pilot origin aligns with `PilotSeat` at the seat cushion.

## Integration and verification

| Runtime model | Editable source | Uncompressed size | GLB animation clips |
| --- | --- | ---: | --- |
| `/models/shuttle.glb` | [shuttle.blend](../blender/shuttle.blend) | 500,264 B | RampOpen, RampClose, GearDown, GearUp, Hover, EngineSpool, CabinShake, EngineGlow, NavBlink, WingsDeploy, WingsFold |
| `/models/pilot.glb` | [pilot.blend](../blender/pilot.blend) | 95,748 B | Idle, TurnToCabin (1.50 s), TurnBack, ThrottlePush |
| `/models/researcher.glb` | [researcher.blend](../blender/researcher.blend) | 155,736 B | Idle, Walk, Wave, Talk, Shrug |

The researcher measures 1.780 m from the soles to the top of the hair in the exported rest pose.

Both routes retain the accepted flight positions, peak near 190 m, and spend just over four seconds above 150 m. The inbound shuttle parks at `(62,60,-271.3)`, nose +Z, and hands off at the existing rooftop eye. Return touches down at `(0,40,-20.5)`, nose -Z; the player walks continuously to the gangway eye `(0,41.65,-10)` and watches departure to `(-3,65,-52)`. [The follow-up report](../renders/flight-walk/REPORT.md) contains current collision and motion measurements against 4,779 skyline boxes.

[Exterior](../renders/shuttle_exterior.jpg) · [Eye-level approach](../renders/shuttle_eye_level.jpg) · [Half-folded](../renders/shuttle_folding.jpg) · [Boarding ramp](../renders/shuttle_boarding.jpg) · [Cockpit with pilot](../renders/shuttle_cockpit_pilot.jpg) · [Cabin](../renders/shuttle_cabin.jpg) · [Researcher height reference](../renders/researcher_1_78m.jpg)
