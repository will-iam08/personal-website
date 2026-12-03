# Seated city sightline follow-up

Base ride: accepted main `6900993`. This is a separate look-only follow-up, independent of the elevator fix. No src, model, eye anchor, pilot mount, seat, cowl, route, yaw curve, timing, event, FOV or handoff pose changes.

## Selected view

The seated look now pitches up **0.22 rad (12.61°)** instead of 0.12 rad (6.88°), with **12° yaw toward the pilot**. Vertical FOV remains 60°. The editable Blender source and both exported JSONs are updated. Boarding/rising gaze transitions retain their existing authored interpolation. `CamCopilot=(0.62,1.92,-3.55)` and the character fit are unchanged; no cowl change was necessary.

The 12° and 15° candidates were compared at the same raised pitch. 12° leaves slightly more exterior area visible than 15°, because it places the canopy frame more favourably. It is the delivered choice.

## Fixed-time desktop comparison

All captures use 1440×900, the actual scene and dev cinematic sampler, and the accepted data's same positions. A 48×28 ray grid measures the visible region between the 9vh letterbox bars, excluding transparent glass and counting opaque shuttle/character surfaces as cockpit. “Exterior” includes city **and sky**; it is not a claim that buildings fill every one of those pixels.

| Frame | Accepted view exterior | Selected 12° exterior | Assessed 15° exterior |
| --- | ---: | ---: | ---: |
| Inbound 20 s | 58.56% | **66.37%** | 65.70% |
| Inbound 27.5 s | 58.04% | **66.29%** | 65.70% |
| Outbound 20 s | 59.08% | **67.04%** | 66.82% |
| Outbound 27.5 s | 58.41% | **66.52%** | 66.00% |

Approximately 86–87% of the upper 65% of the visible frame is clear exterior aperture; the canopy frame remains visible. The cowl/dash is concentrated in the lower third. The lit districts are visibly present on both routes: distant coloured windows form the skyline band at the high-altitude 20 s frames, and nearby lit towers occupy the upper window area during both 27.5 s approaches. The 20 s climb still includes dark sky, as expected at the unchanged ~172–190 m cruise altitude. This change does not retime or redirect the flights to fill the sky with buildings.

| Frame | Before | Delivered | 15° assessment |
| --- | --- | --- | --- |
| Inbound 20 s | [baseline](baseline-flight_in-20.png) | [12°](yaw12-flight_in-20.png) | [15°](yaw15-flight_in-20.png) |
| Inbound 27.5 s | [baseline](baseline-flight_in-27_5.png) | [12°](yaw12-flight_in-27_5.png) | [15°](yaw15-flight_in-27_5.png) |
| Outbound 20 s | [baseline](baseline-flight_out-20.png) | [12°](yaw12-flight_out-20.png) | [15°](yaw15-flight_out-20.png) |
| Outbound 27.5 s | [baseline](baseline-flight_out-27_5.png) | [12°](yaw12-flight_out-27_5.png) | [15°](yaw15-flight_out-27_5.png) |

Raw measurements and actual camera poses: [baseline-metrics.json](baseline-metrics.json), [yaw12-metrics.json](yaw12-metrics.json), [yaw15-metrics.json](yaw15-metrics.json).

## Pilot visibility and lighting

The pilot face does **not** enter the left edge at either 12° or 15°. The grid recorded zero visible pilot samples in all four frames for both candidates. The pilot sits almost directly beside the preserved eye (roughly 90° to the left), while the 60° vertical FOV at aspect 1.6 gives a horizontal half-angle of 42.73°. A 12–15° look turn cannot include that adjacent head. A materially larger side look, wider FOV or eye displacement would be needed; the requested city framing and fixed eye/mount were retained instead. Character geometry and placement were not altered to fake visibility.

Before and after use identical runtime lighting/exposure: measured renderer exposure **0.82**, same ambient/directional lights, same cabin lights, and unchanged glass materials (canopy BLEND alpha 0.48; side-window BLEND alpha 0.16). No exposure, opacity, tone mapping, light or district brightness overrides were applied. The sky/city colour differences between times come from actual scene positions and lights. Opus owns the further runtime window/exposure treatment; compare these fixed times again after those code changes. Green overhead practicals appear at the upper canopy edge in the raised view; their intensity is unchanged.

## Verification and reproduction

`validate_cockpit.cjs` proves that only `camera.look` differs from accepted main JSON: 587 inbound and 534 outbound look samples changed. All other fields are byte-equivalent as parsed, including eye path, root positions/quaternions, events, duration, FOV and endpoints. Shuttle/pilot GLBs are byte-identical to `6900993`, so crew budget remains 596,012 bytes and the accepted fit is preserved. [Data validation](data-validation.json).

The full [production-sampler verifier](verify.log) passes at 120 Hz against 4,779 skyline boxes. Forward seated rays clear all opaque cockpit geometry. Ship yaw remains 39.330°/s inbound and 43.263°/s outbound; city clearance stays 4.35 / 3.70 m, pad-structure clearance 0.50 / 0.81 m, and minimum opaque eye clearance ~0.171 m. Gaze continuity, grounded exit and final world pose checks pass. Typecheck, build and whitespace checks also pass; the existing large-chunk build advisory remains.

```powershell
blender -b --factory-startup --python-exit-code 1 -P design/cinematics/build_flights.py -- --build
node design/cinematics/validate_cockpit.cjs
node --no-warnings design/cinematics/verify_flights.mjs
node design/blender/capture_cockpit.cjs <Orca-page-id> baseline
node design/blender/capture_cockpit.cjs <Orca-page-id> yaw12
node design/blender/capture_cockpit.cjs <Orca-page-id> yaw15
npm run typecheck
npm run build
```

The comparison script extracts the accepted baseline from Git, uses the existing dev cinematic hook, and adjusts steady-seat look vectors only for candidate screenshots. Its local QA page suspends the older app's long fallback UI timers while the cinematic time is frozen, preventing an unrelated title/boarding overlay during a multi-frame audit. It does not replace the camera or change scene lighting. Final shipped JSON comes from the Blender authoring script. The generated baseline comparison JSON is not checked in.
