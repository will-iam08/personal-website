# W.LI-01 flight cinematics

`flight_in.blend` flies from Skyline Station 7 to the lab. `flight_out.blend` reverses the route and ends with a short departure after the station touchdown. Each timeline runs 22 seconds at 24 fps. The matching JSON is consumed by `src/world/opening/cinematics.ts`.

## Edit and export

1. Open a flight in Blender 4.2. Use camera view and scrub the timeline to review the boarding, climb, cloud tops, approach and landing markers. The preview includes the shuttle, pilot, pads and a proxy of the seeded city.
2. Key the shuttle on `CIN_ShuttlePath`. The scene uses metres, with Blender +Z up and +Y forward. The exporter converts positions and rotations to the opening-space Three.js axes. The world applies `OPEN_OFFSET` during playback.
3. Key `CIN_Camera` in local space for head motion. Its parent is the cabin's `CamSeat` anchor. Move `CIN_LookAt` to change the gaze. Key Camera Data → Lens to change the vertical FOV. The default cabin eye is 1.20 m above the deck for the seated passenger. The standing ramp anchors use the 1.65 m player eye height.
4. Move an event by dragging its numbered timeline marker. Edit its payload in Scene Properties → Custom Properties → `events_json`. Marker numbers follow the order of the event array. Event times are rounded to the nearest frame.
5. Save the scene. From the project root, run the corresponding command and then check both exports.

```sh
Blender -b design/cinematics/flight_in.blend --python-exit-code 1 -P design/cinematics/build_flights.py
Blender -b design/cinematics/flight_out.blend --python-exit-code 1 -P design/cinematics/build_flights.py
node design/cinematics/verify_flights.mjs
```

The exporter samples every six frames and includes edited keyframes between those samples. The verifier uses the production `CineSampler` and seeded `SkylineCity` geometry at 120 samples per second. It checks the combined shuttle envelope against city geometry and traffic, tests pad fixtures against the individual shuttle mesh bounds, and validates the runtime GLB nodes, clips, materials and anchors.

## Rebuild the authored scenes and models

Use these commands to regenerate the checked-in art from the Python authoring scripts. The flight build uses the current project’s Node dependencies to regenerate the city reference. Save edited scenes separately before running a rebuild.

```sh
Blender -b --python-exit-code 1 -P design/blender/build_shuttle.py -- design/blender/shuttle.blend public/models/shuttle.glb
Blender -b --python-exit-code 1 -P design/blender/build_characters.py -- design/blender public/models
Blender -b --python-exit-code 1 -P design/cinematics/build_flights.py -- --build
Blender -b --python-exit-code 1 -P design/blender/render_v5.py -- public/models design/renders
```

The model sources retain the editable hull cutters, rig pivots and named NLA tracks. Open the NLA Editor and solo a track to inspect its take. The raw GLBs use +Y up, −Z forward and +X right. The shuttle root is on the pad surface and the pilot origin aligns with `PilotSeat` at the seat cushion.

## Integration and verification

| Runtime model | Editable source | Uncompressed size | GLB animation clips |
| --- | --- | ---: | --- |
| `/models/shuttle.glb` | [shuttle.blend](../blender/shuttle.blend) | 531,424 B | RampOpen, RampClose, GearDown, GearUp, Hover, EngineSpool, CabinShake, EngineGlow, NavBlink |
| `/models/pilot.glb` | [pilot.blend](../blender/pilot.blend) | 118,808 B | Idle, TurnToCabin (1.50 s), TurnBack, ThrottlePush |
| `/models/researcher.glb` | [researcher.blend](../blender/researcher.blend) | 140,792 B | Idle, Walk, Wave, Talk, Shrug |

The shuttle and pilot together are 650 KB against the contract’s approximate 600 KB budget. The researcher measures 1.780 m from the soles to the top of the hair in the exported rest pose.

Both flights have a peak altitude of 190.01 m and spend just over four seconds above 150 m. Minimum shuttle envelope clearance from the 4,779 seeded city building, antenna and trim boxes is 4.47 m inbound and 4.65 m on return. The nearest traffic axis is 21.96 m from the shuttle origin on both routes. The inbound shuttle parks at `(62, 60, -271.3)` with its nose toward +Z and hands the camera off at the rooftop eye. The return touches down at `(0, 40, -20.5)` with its nose toward −Z before the final lift.

[Exterior](../renders/shuttle_exterior.jpg) · [Boarding ramp](../renders/shuttle_boarding.jpg) · [Cockpit with pilot](../renders/shuttle_cockpit_pilot.jpg) · [Cabin](../renders/shuttle_cabin.jpg) · [Researcher height reference](../renders/researcher_1_78m.jpg)
