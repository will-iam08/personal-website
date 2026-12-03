# v5 asset + cinematics contract (world code ⇄ Astra)

Written by the world-code worker (Orchestrator Neon cover). The world code (`src/world/opening/StationOpening.tsx`,
`cinematics.ts`) already reads everything below. Anything marked **(optional)** has a code fallback.
Units are metres. Three.js axes after glTF export: **+Y up, nose = −Z, ramp/rear = +Z, +X right**. (In Blender: Z up, nose = +Y.)

## 1. `public/models/shuttle.glb` (replaces `public/models/anim/shuttle.glb` in code once it exists)

Root node `Shuttle` (origin = ground contact under the middle of the hull, so the pad and the gear feet sit at y = 0).
Real hollow interior, ≈ 14 m long, deck ≈ 0.7 m above ground, cabin headroom ≥ 2.2 m, cabin width ≥ 3 m, ramp opening ≥ 2.4 m wide.

| Node / group | Purpose |
| --- | --- |
| `Hull`, `Cockpit`, `Cabin`, `Engines`, `Lights` | group empties (mirror the Blender collections) |
| `Ramp` | **hinge pivot** at the deck sill. Rotation about local X only. `rotation.x = 0` is closed, open = ramp lying on the ground. Clips scrub it, code also sets it directly |
| `Gear` | pivot at the belly; clips `GearDown` / `GearUp` retract/extend it |
| `CamSeat` | **empty = the player's seated eye position** (eye height ≈ 1.2 m above the deck for a seated 1.65 m eye) |
| `CamRampBottom`, `CamRampTop` | eye positions (standing eye = surface + 1.65 m) at the foot of the open ramp and at the sill |
| `CamCockpit` **(opt.)** | standing eye position behind the pilot seats, used for the descent-through-the-canopy shot |
| `PilotSeat` | where `pilot.glb` is placed (origin of pilot = seat-surface point under the pelvis) |
| `ThrustL`, `ThrustR` **(opt.)** | empties holding the flame meshes; code scales their local axis along the exhaust for thrust |
| `Light_Cabin`, `Light_Cockpit`, `Light_Ramp`, `Light_Landing` **(opt.)** | empties; code adds point lights at them |
| `Screen_Nav`, `Screen_Dash0..3`, `Screen_Overhead`, … **(opt.)** | flat quads, UV 0..1 over the full face. Any mesh named `Screen_*` gets its material replaced by a live canvas (radar / scroll text), so keep a unique material per screen |
| `NavLightL/R`, `Beacon`, `EngineGlowL/R` | emissive meshes (clips pulse them) |

Materials are named by role (`hull_paint`, `glass_canopy`, `glass_window`, `seat_fabric`, `light_*`, `screen_*`, `engine_glow` …). Glass must be
alpha-blended (not `alphaMode: OPAQUE`). Emission via `KHR_materials_emissive_strength` is fine.

Clips (names are exact; paired Open/Close and Down/Up takes reverse their endpoints):
`RampOpen`, `RampClose`, `GearDown`, `GearUp`, `Hover` (loop, on `Shuttle`), `EngineGlow` (loop), `NavBlink` (loop).
Code scrubs `RampOpen`/`GearDown` by time and plays `Hover`/`EngineGlow`/`NavBlink` looped.

Budget: shuttle.glb + pilot.glb ≤ ~600 KB combined; no Draco/meshopt unless Opus confirms the decoder is wired.

### Seated flight and continuous rear walk (MSI follow-up, 2026-12-02)

All anchors below are **eye positions**, in shuttle-root metres after glTF export. Use `inverse(Shuttle.matrixWorld) * node.matrixWorld`, including any intermediate `Anchors` group. Do not read `node.position` alone, add 1.65 m, or add the seat transform twice. Blender `(x,y,z)` becomes Three.js `(x,z,-y)`; +Y is up, -Z is nose/city view, +Z is rear travel. Anchor rotations are identity; **explicit camera look points in the JSON own gaze**. Position anchors are fixed children of `Anchors`, never children of the moving ramp. Extract/verify the rear path with `RampOpen` scrubbed to its complete endpoint, gear down, shuttle root identity. They remain fixed when the ramp closes.

| Exact node | Root-relative eye `[x,y,z]` | Travel role |
| --- | --- | --- |
| `CamCopilot` | `[0.62,1.92,-3.55]` | Seated beside pilot, 1.20 m above deck; gaze pitch +0.22 rad and yaw +12° toward pilot through canopy |
| `ExitSeatRise` | `[0.62,2.37,-3.55]` | Rise vertically in front of headrest before moving backward |
| `ExitStand` | `[0.62,2.37,-2.65]` | Standing behind copilot backrest |
| `ExitCockpitDoor` | `[0,2.37,-2.3]` | Central bulkhead opening; avoid the pedestal and side seats |
| `ExitAisle` | `[0,2.37,1]` | Centre aisle, before rear door |
| `ExitRearDoor` | `[0,2.37,5.7]` | Exact alias of preserved `CamRampTop` |
| `ExitRampHinge` | `[0,2.457,6.03]` | Eye 1.65 m above upper walking face of open ramp |
| `ExitRampTip` | `[0,1.833,8.46]` | Follow sloped walking face to its outer tip |
| `ExitRampFoot` | `[0,1.68,8.5]` | Exact alias of preserved `CamRampBottom`; outer step, 3 cm above deck eye |

Travel order out is `CamCopilot → ExitSeatRise → ExitStand → ExitCockpitDoor → ExitAisle → ExitRearDoor → ExitRampHinge → ExitRampTip → ExitRampFoot → ground`. Boarding reverses this route; inbound already starts at the rear sill. Legacy `CamSeat` remains `[-1.1,1.92,1.46]`, and `CamCockpit`, `CamStand`, `CoPilotSeat` and all previous node names remain available. No passenger body or hands are included in this asset; the separately owned `pilot.glb` is unchanged.

The accepted geometry is retained. `CamCopilot` is 0.17048 m forward of the headrest's front edge (minimum required 0.15 m). A horizontal central gaze intersects an opaque instrument hood; the authored +0.22-radian gaze with 12° yaw toward the pilot clears it and all opaque geometry through the canopy. The steeper gaze enlarges the city/window area while preserving the eye, cowl and character fit; the adjacent pilot face remains outside the 60° vertical-FOV view at 12–15° turns. `measure_shuttle.py` regenerates [cockpit_measurements.json](cockpit_measurements.json): `PilotSeat` mount `[-0.62,1.18,-3.55]`, identity rotation and scale; seat pan centre `[-0.62,1.12,-3.57]`, top y=1.185; authored backrest local-X angle -0.12 rad (-6.87549°, top tilted toward nose); pilot eye target `[-0.62,1.92,-3.55]`; grip centres `[-0.82,1.625,-4.186]` and `[-0.42,1.625,-4.186]`, long axes +Y.

`RampOpen` and `RampClose` now each last **1.30 s**, and remain complete one-shots with their hydraulic tracks. At 24 fps, Blender's native forced sampler exports whole frames; `optimize_acceptance.cjs` retimes both complete ramp takes to exactly 1.30 s. Runtime scrubs with linear elapsed progress and retains the authored easing; do not ease the progress a second time. Open angle is +104° about glTF local X, closed is 0°. The tip has a small physical step to the pad; `ExitRampTip → ExitRampFoot → ground` explicitly follows that step continuously. Close no longer swings beyond the closed hull plane. Gear remains 1.00 s.

## 2. `public/models/pilot.glb` (seated pilot, optional until it lands)

Root `Pilot`, seated, origin at the seat surface under the pelvis, facing −Z, ≈ 1.78 m tall when standing-equivalent.
Nodes `Head`, `Torso`, `ArmL`, `ArmR` (hands already on the yoke). Clips: `Idle` (loop, breathing), `TurnToCabin` (head+torso turn ≈ 35° toward +Z, then hold), `TurnBack`.

## 3. `public/models/researcher.glb`

Currently 1.78 m after code-side rescale (code measures the bounding box and scales to 1.78). If Astra re-exports at exactly 1.78 m the code rescale becomes a no-op.
Keep nodes `LegL LegR ArmL ArmR Head Torso` and clips `Idle Walk Talk Wave Shrug`.

## 4. `design/cinematics/flight_in.json` and `flight_out.json`

`flight_in` = station → lab, starting the instant the camera stands at `CamRampTop` with the shuttle on the station pad (`STPAD`) and the ramp open.
It ends when the camera stands on the lab rooftop spawn (see `end.spawn`) and the shuttle sits on the lab pad (`LPAD`, yaw 180°).
`flight_out` = lab → station, starting with the camera at the foot of the open ramp on the lab pad, ending with a stationary first-person eye on the station gangway watching the shuttle depart.
If a file is absent the code uses the built-in placeholder in `src/world/opening/placeholder_flight_*.json` (same schema).

### Current route timing and phase ownership

The JSON owns boarding, seated flight, stand-up, turn and the complete rear walk on **both** routes. `flight_in` is 52.00 s; `flight_out` is 54.00 s. Preserve frame zero (`CamRampTop` inbound, `CamRampBottom` outbound). Boarding reaches `CamCopilot` at 8.79167 s inbound / 11.00 s outbound; the longer timing preserves walking speed through the actual geometry. RampClose is 11.29167 s; initial lift SFX is 13.50 s inbound / 12.91667 s outbound. Touchdown is 28.79167 / 28.54167 s; RampOpen begins only afterward at 29.04167 / 28.79167 s and finishes 1.30 s later. Hold the seated eye until 31.25 s. Rise vertically, move behind the backrest, and turn aft through the central door over more than 0.8 s. The shuttle holds its dock yaw throughout the stand and walk.

Both routes reach `ExitSeatRise` at 32.04167 s, `ExitStand` at 32.83333 s, central door at 33.66667 s, aisle at 36.33333 s, rear sill at 40.00 s, ramp hinge at 40.33333 s, tip at 42.50 s, legacy foot at 42.79167 s, and the flat deck eye at 43.08333 s. The extra rise marker avoids crossing the headrest. Walking/boarding positions use dense continuous samples; every keyframe supplies a look target. Maximum ship yaw is enforced at 45°/s; dock turns finish while at least 3 m above the applicable deck. Canonical dock poses are inbound `LAB=(62,60,-271.3)`, yaw -180°, nose +Z, and outbound `STATION=(0,40,-20.5)`, yaw 0°, nose -Z. No root yaw changes occur during exit.

Inbound finishes at `ROOFTOP=(62,61.65,-290.6)`, with look `(62,63.253422,-310.6)` (player yaw 0, pitch +0.08 rad); root stays parked. Outbound walks to opening-space eye **`(0,41.65,-10)`**, exactly 1.65 m over the station gangway floor y=40. It stops there at 44.50 s, turns smoothly to face the shuttle by 46.00 s, and changes from ship camera space to **world** camera space at 46.00001 s. The immediately preceding ship key and first world key have identical world eye and look `(0,41.65,-30)`, so the space switch causes no cut. World camera values are in the same **opening coordinates as `shuttle.pos`**, before `OPEN_OFFSET`; they include eye height already. The world eye stays fixed, while look tracks the departure. Ramp closes at 45 s, lift starts at 47 s; final ship pose is `(-3,65,-52)`, yaw 0°, still climbing and about 48.2 m from the observer. Wings finish deploying before the end. Final `end.spawn=(0,41.65,-10)` and `end.look=(-3,66.65,-52)` match the actual last world camera sample.

Src must keep the departing shuttle visible throughout the authored track and only blend from this final pose to STCAM afterward (agreed ~1.8 s). The former elevated `STATION_EYE=(-14,45,-39)` slide is removed; it could not be a floor walk. Stop/reset Hover and any CabinShake translation when grounded so they do not lift the ramp away from the deck. Apply `OPEN_OFFSET` exactly once, based on each key's `camera.space`; never transform a world camera by the shuttle again. Opus owns all src phase, quaternion-interpolation and handoff code. Rerun `verify_flights.mjs` after its interpolation changes; the verifier imports the actual runtime sampler, measures 120 Hz yaw and 100 ms-window yaw acceleration, checks ship/world boundary poses, canopy sightline, eye/surface clearance, ramp handoff and final end poses. The raw 120 Hz acceleration diagnostic can spike under the older piecewise-slerp sampler; the smooth runtime quaternion interpolation must be checked again after integration.

```jsonc
{
  "version": 1,
  "name": "flight_in",
  "duration": 52.0,                    // seconds, last keyframe t <= duration
  "space": "opening",                  // shuttle pos is in "opening space" (src/world/opening/skyline.ts; STPAD=(0,40,-20.5), LPAD=(62,60,-271.3))
  "keyframes": [
    {
      "t": 0.0,
      "shuttle": { "pos": [0, 40, -20.5], "quat": [0, 0, 0, 1] },   // quaternion x y z w, three.js axes, nose = -Z
      "camera": {
        "offset": "CamRampTop",        // shuttle-LOCAL eye position: [x,y,z] | "AnchorNodeName" | {"anchor":"CamSeat","add":[0,0.1,0]}
        "look":   [0, 1.8, -6],        // shuttle-LOCAL look-at point, same three forms
        "fov": 62                      // degrees (vertical)
      }
    }
  ],
  "events": [
    { "t": 3.0, "type": "ramp",  "value": "close" },                 // "open" | "close" (code plays the clip; sfx are separate)
    { "t": 3.0, "type": "sfx",   "name": "ramp-close" },            // forwarded as CustomEvent('pw:sfx', {detail: name})
    { "t": 4.0, "type": "pilot", "clip": "TurnToCabin" },           // optional pilot clip
    { "t": 4.2, "type": "caption", "speaker": "PILOT // W.LI-01", "en": "Hold tight, we'll be there soon.", "zh": "坐稳了，我们马上就到。", "kind": "comms", "hold": 3.5 },
    { "t": 9.0, "type": "gear",  "value": "up" },                   // "up" | "down"
    { "t": 9.0, "type": "shake", "amp": 0.35, "dur": 3.0 },         // camera shake amplitude 0..1 (smoothly eased in/out over dur)
    { "t": 40.0, "type": "light", "cabin": 0.4 }                    // optional: cabin light multiplier (0..1.5) eased over 1 s
  ]
}
```

Interpolation: shuttle `pos`, camera `offset`/`look`/`fov` use smooth (Catmull-Rom style) interpolation over keyframe times, shuttle `quat` uses slerp. Place keyframes densely where the shuttle banks (≈ one per second).
The shuttle's roll/bank is carried by its quaternion. The camera is parented to the shuttle (so it banks with it); a `pilot`/`seat` look-around parallax from the mouse is added in code.
Event `type`s understood by the code: `sfx`, `caption`, `ramp`, `shake` (required by the brief) plus `gear`, `pilot`, `light`.
Standard sfx names (Sol): `ramp-open`, `ramp-close`, `shuttle-takeoff`, `shuttle-land`, `scene:flight`, `scene:lab`, `scene:station`, `dialog-blip`.

### Flight-path rules (so the city never clips)

The city cap rule is derived from the `shuttle.pos` track: any building whose footprint comes within **12 m** (horizontal) of the flown path is capped
16 m below the path's altitude there (or removed if that leaves < 10 m); buildings further out stay full height, so a low path forms a "canyon".
Keep the path ≥ 14 m away (3-D) from every `SKY_LANES` entry in `src/world/opening/skyline.ts` and from the three billboards listed in `SkylineCity.tsx`.
Cloud layer sits at **y ≈ 120–135 (opening space)**; fly above ≈ 150 for the "above the clouds" beat.

## 5. Editing in Blender (Astra)

Author the shuttle path as an animated empty (`CIN_ShuttlePath`) plus camera-anchor empties and export to the JSON above; the README next to the JSONs should say how.

## 6. `public/models/lab.glb` — the lab interior (Astra) — read by the world code when present

If `/models/lab.glb` exists the world loads it **instead of** the procedural lab interior (main floor + atrium + mezzanine) and reads anchors, focus framing,
colliders, spawns and NPC paths from it; if it is absent or invalid the procedural lab ships (`LabTowerAndStations.tsx` + `LabAtrium.tsx`, scale 1.7).
The exterior tower, rooftop, station, lab pad and the basement server room stay as they are until noted below.

**Space.** Metres, glTF axes (+Y up, +X right, −Z = "north" = the project-screen wall, +Z = "south" = the exit-door wall / front hall).
The glb origin is the **centre of the main floor at floor level**: the world code places the scene root at world `(0, −80, 0)` (`LAB_Y`),
so a point at glb `(x, y, z)` is at world `(x, y − 80, z)`. Author at final world size (no further scaling is applied).
The current procedural lab, for reference, is x ∈ [−27, +27], z ∈ [−24, +43], ceiling 19.7 m plus a ~28 m atrium; the exit door is centred on the south wall; the skills hologram table is at `(0, 0, −5)`.
Player eye height is 1.65 m (the lab is a real-scale hall, not the old 3× scaled one) — **but** until the owner confirms otherwise the code keeps the existing 4.9 m lab eye height; tell Opus if you author at true human scale.

**Required empties** (plain empties, any display type; position matters, rotation only where noted). Stand-point empties sit **on the floor**.

| Node | Meaning |
| --- | --- |
| `Spawn_Entry` | where the visitor appears when walking in from the rooftop door; the empty's **−Z axis is the facing direction** |
| `Spawn_Elevator` | where the visitor appears when coming back up from the server room (−Z = facing) |
| `Spawn_ExitDoor` **(opt.)** | centre of the exit-door sill; walking within ~1.5 m triggers the `exit` station (code falls back to `Station_exit`) |
| `Station_<id>` | stand point of a station. −Z axis points at the object. Optional custom property `radius` (default 4.4 m) = distance at which the `[E]` prompt appears |
| `Focus_<id>` | auto-focus camera **eye** for that station (required for the nine auto-focus stations below, optional for the rest) |
| `FocusLook_<id>` | auto-focus camera **look-at** target for that station (same rule) |
| `Holo_Center` **(opt.)** | centre of the skills hologram: the orbiting skill labels and the project-screen light column are anchored here (default = above `Station_skills`) |
| `Light_<n>` **(opt.)** | the code adds a point light here for the animated parts (custom properties `color` hex string, `intensity`, `distance`); baked lighting needs none |
| `NPC_<id>_<n>` **(opt.)** | patrol waypoints in order n = 1..k for NPC ids `aria`, `dr-volt`, `courier-7`, `pong-bot`, `byte` (byte only needs `_1`, he follows the visitor) |

**Exact station ids** (case-sensitive; the same ids as `StationId` in `src/types/portfolio.ts`):
auto-focus (need `Station_`, `Focus_`, `FocusLook_`): `project-screen`, `skills`, `hobbies`, `gym`, `hiking`, `tennis`, `sign-wall`, `bench`, `awards`.
direct action (need `Station_`, `Focus_`/`FocusLook_` optional): `lectern` (reception lab terminal), `resume-chest` (resume locker), `contact-desk` (comms terminal), `trapdoor` (the elevator down to the server room), `exit` (the exit door).
Clicking/tapping a station raycasts a hidden proxy placed at `FocusLook_<id>` (radius 2.2 m), so put `FocusLook_` on the visible object.

**Colliders.** Boxes only. Make them cube meshes (or empties with `empty_display_type = CUBE` and scale = half extents) named `COL_<anything>`; the code reads the world AABB of each and **hides** the node (never rendered).
`COL_Bounds` is special: one box = the walkable hall rectangle (the player's centre cannot leave its x/z extent). Cover every table, desk, hologram plinth, pillar, console, couch, plant and the elevator housing with a `COL_*` box. Colliders are tested against the player's 0.55 m radius between y = floor + 0.15 and floor + 4.2.

**Screens.** Flat quads named `Screen_<id>` with a full 0..1 UV. Supported replacements right now: `Screen_project-screen` → the live project showcase canvas (cover image, title, Chinese name, metric, stack),
`Screen_viewport_L`, `Screen_viewport_R` → the night-city viewport texture. Any other `Screen_*` keeps its baked material (the live scope / pong / guestbook textures stay on the procedural lab until a follow-up says otherwise).
Do not bake the project screen's content — it changes.

**Server room (optional, same file).** Floor at glb y = −60 (world `BASEMENT_Y = −140`). If present: `Spawn_Basement`, `Station_bay_<n>` + `Focus_bay_<n>` + `FocusLook_bay_<n>` for n = 1..6 (assigned in order to the content's bay projects), `Station_tunnel`, `Station_trapdoor_basement`,
and `COL_*` boxes at that height (they are picked by y). Until this lands the basement stays procedural.

**Budget.** lab.glb ≤ ~1.5 MB uncompressed; textures ≤ 1024 px; no Draco/meshopt (ask Opus first); baked lighting should read correctly with the existing ACES tone mapping, bloom (threshold 1.0 outdoors, 1.5 indoors) and no real-time lights beyond `Light_<n>`.

## 7. Elevator (`public/models/elevator.glb`)

The `Elevator` root is at the centre of the cab’s walking surface. Author and place it at scale 1 in metres. Three.js uses +X right, +Y up, −Z toward the doorway and +Z toward the rear window. In Blender, +Z is up and +Y faces the doorway. Mount `Elevator` at `ELEVATOR_ORIGIN` `(0, −400, 0)` in the ride scene. The cab has about 2.4 m clear width at the wall liners, 2.5 m clear depth and 2.56 m minimum headroom under the practicals. Its 1.65 × 2.30 m doorway clears the floor at local z ≈ −1.34.

| Exact node | Runtime use |
| --- | --- |
| `CamElevator` | Cab-local eye `(0.05, 1.65, 0.85)`. `CamElevatorLook` looks through the front door and `CamElevatorLookRear` looks through the rear window. Use a more central eye position when framing the rear window during the ride. |
| `Screen_Floor` | Single inward-facing quad above the cab door with full 0..1 UVs. Replace its material with the live `L2`/`L1`/`B1` canvas in sRGB with `flipY = false`. |
| `Screen_Status` | Side-panel status OLED quad, using the same sRGB and `flipY = false` convention as `Screen_Floor`. Put the current ride phase in the lower half, below the fixed title and separator. |
| `Btn_Floor_L2`, `Btn_Floor_L1`, `Btn_Floor_B1` | Individually raycastable flush keycaps on the right wall. Route the nodes to `pw:elevator-pick` choices `l2`, `main`, `basement` respectively. `Light_Floor_L2`, `Light_Floor_L1`, `Light_Floor_B1` are the individual indicator meshes. Clone their materials before changing the selected floor. |
| `DoorCab_L`, `DoorCab_R` | Cab door slide pivots at the bottom centres of the leaves. Each travels 0.836 m outward on local X, from ±0.411 m to ±1.247 m. The file rests closed. In the open pose, approximately 5.8 cm of each interlocking edge remains visible at the jamb. The sill rails sit flush with the walking surface. |
| `DoorOutside_Main`, `DoorOutside_Basement` | Standalone landing-door modules parked at GLB scene x = 5 m and 9 m. Mount each module’s origin at its landing sill and align its −Z axis toward the landing. Each contains animated `_L` and `_R` leaves with the same travel as the cab. L2 supplies its landing doors in §8. |
| `Glass_Rear_L`, `Glass_Rear_R` | Smoked, alpha-blended rear viewport at z ≈ +1.33 m with an inward-facing surface. |
| `ShaftLoopNear`, `ShaftLoopFar` | Vertical tiled steel ribs and cyan/amber marker lights behind the viewport. Offset each group along local Y using positive modulo 8 m. Apply signed travel upward on descent and downward on ascent. The far group travels at 0.56× the near group. The two rib planes sit at local z ≈ +2.28 m and +4.70 m, with the shaft backing at +6.45 m. Stencils and light strips repeat with the ribs. Hold both groups still when reduced motion is active. |
| `Light_Cabin`, `Light_Threshold`, `Light_Status` | The first two are cab-local point-light anchors. The third contains the header’s emissive strip and the side-panel status pip, which change colour together. Clone its material before changing its colour so the jamb lights keep their own amber. |

`DoorsClose` and `DoorsOpen` each last 1.20 s and include the six X-slide tracks for the cab and both landing modules. For a mixer rooted at a cloned module, keep only the tracks whose node names belong to that module. Scrub the appropriate clip from 0 to its full duration with linear beat progress to retain the authored ease. With timed playback, use `action.setDuration(0.70)` for closing and `action.setDuration(0.60)` for opening, clamp each one-shot, and stop the previous action before starting the next. The runtime closes at 0.0–0.7 s, starts shaft motion at 0.7 s, settles from 2.9 s, opens at 3.3–3.9 s and returns control by 4.0 s. Runtime controls direction, camera motion, status colour, floor labels and the destination reveal. The corridor shown in the open-door preview is a Blender-only set.



## 8. L2 Observatory (`public/models/observatory.glb`)

`Ceiling raft` and `PressureShell light_inset_sand` must remain separate named mesh nodes with their geometry intact. ObservatoryL2 hides each independently to expose the Milky Way; exclude both from static batching and simplification.

Mount `Observatory` at world `(600, −30, 0)` as the isolated L2 deck, scale 1. The authored floor is local y = 0, +Y is up and −Z points from the lift into the panorama. The main lab and basement currently use world y = −80 and −140, and the ride cab uses −400. The footprint is approximately 17.2 m wide × 11.2 m deep and the ceiling tops out at 4.48 m.

| Exact node | Runtime use |
| --- | --- |
| `Spawn_L2_Elevator` | Landing pose at local `(0, 0, 4.05)`, facing local −Z into the room. Add the 1.65 m eye height separately. |
| `Landing_L2` | Lift sill at local `(0, 0, 5.44)`, with −Z facing into the room and the same 1.65 × 2.30 m clearance as §7. The ride scene can use its own aligned cab. |
| `DoorOutside_L2_L`, `DoorOutside_L2_R` | Landing slides from local X ±0.411 to ±1.247 m. The asset rests closed. `DoorsOpen` and `DoorsClose` are 1.20 s one-shots, independent of the telescope. |
| `Btn_Call_L2` | Visible call plate beside the lift at `(1.31, 1.13, 5.30)`. Use this as the return interaction target. |
| `Station_telescope`, `Focus_telescope`, `FocusLook_telescope` | Floor point, 1.65 m camera eye, and parked ocular target. Use the stand point for interaction and the two focus nodes for the lead-in before displaying a telescope still. `CamEyepiece` aliases the eye. Hold or park the scope during the ocular transition. |
| `Station_deck` | Floor point in the clear eastern gallery aisle with local −Z facing into the panorama. |
| `COL_Bounds`, `COL_*` | Box meshes following §6. Use each mesh's world AABB and hide the mesh after extraction. `COL_Bounds` is the enclosing rectangle. Arc boxes close the perimeter. Hold `COL_LiftDoor` as a landing boundary while the cab runs in a separate scene. |
| `Light_*` | Optional point-light anchors with the §6 `color`, `intensity` and `distance` extras. Use only on L2. |

`TelescopeSlew` loops azimuth and elevation together over 12 s, returns to the parked pose and retains the mount’s fixed base. The panorama and ceiling glazing are fixed. Set the sky for this floor from `/models/sky_galaxy.jpg` (sRGB, 4096 × 2048, Three.js `EquirectangularReflectionMapping`) and clear the L2 sky when leaving. On a default Three.js `SphereGeometry` sky dome, set the sky texture’s `repeat.x = -1` and `offset.x = 1` to match the equirectangular longitude convention and place the galactic core in front of the panoramic windows. For the telescope overlay, cycle `/models/telescope_view_nebula.jpg`, `/models/telescope_view_galaxy.jpg` and `/models/telescope_view_saturn.jpg` (all sRGB, 1600 × 900). All four images are original procedural illustrations. Regenerate the geometry, illustrations and renders with `design/blender/build_observatory.py`.
