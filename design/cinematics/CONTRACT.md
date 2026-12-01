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

Clips (names are exact, all start closed/retracted/rest and end open/down/active):
`RampOpen`, `RampClose`, `GearDown`, `GearUp`, `Hover` (loop, on `Shuttle`), `EngineGlow` (loop), `NavBlink` (loop).
Code scrubs `RampOpen`/`GearDown` by time and plays `Hover`/`EngineGlow`/`NavBlink` looped.

Budget: shuttle.glb + pilot.glb ≤ ~600 KB combined; no Draco/meshopt unless Opus confirms the decoder is wired.

## 2. `public/models/pilot.glb` (seated pilot, optional until it lands)

Root `Pilot`, seated, origin at the seat surface under the pelvis, facing −Z, ≈ 1.78 m tall when standing-equivalent.
Nodes `Head`, `Torso`, `ArmL`, `ArmR` (hands already on the yoke). Clips: `Idle` (loop, breathing), `TurnToCabin` (head+torso turn ≈ 35° toward +Z, then hold), `TurnBack`.

## 3. `public/models/researcher.glb`

Currently 1.78 m after code-side rescale (code measures the bounding box and scales to 1.78). If Astra re-exports at exactly 1.78 m the code rescale becomes a no-op.
Keep nodes `LegL LegR ArmL ArmR Head Torso` and clips `Idle Walk Talk Wave Shrug`.

## 4. `design/cinematics/flight_in.json` and `flight_out.json`

`flight_in` = station → lab, starting the instant the camera stands at `CamRampTop` with the shuttle on the station pad (`STPAD`) and the ramp open.
It ends when the camera stands on the lab rooftop spawn (see `end.spawn`) and the shuttle sits on the lab pad (`LPAD`, yaw 180°).
`flight_out` = lab → station, starting with the camera at the foot of the open ramp on the lab pad, ending at the station pad with the ramp closing and the shuttle leaving.
If a file is absent the code uses the built-in placeholder in `src/world/opening/placeholder_flight_*.json` (same schema).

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
