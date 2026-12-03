# Overhead practical isolation

Base: integrated ride `442b1ac`. No src, camera, city, cinematic, pilot or renderer changes.

The green ceiling-edge halo is the joined `OverheadLeds` mesh in the canonical
Blender source. The optimized GLB combines it with three pedestal status LEDs in
`B14` using shared `led_green`. The existing B14 triangles are partitioned into
two material primitives (36 pedestal triangles, 180 overhead triangles).

| Property (linear RGB) | Before overhead | After overhead |
| --- | --- | --- |
| Material | shared led_green | isolated led_overhead |
| Base color | (0.1, 1.0, 0.35, 1) | (0.48, 0.62, 0.72, 1) |
| Emission color | (0.1, 1.0, 0.35) | (0.48, 0.62, 0.72) |
| Emission strength | 4 | 0.65 |
| Effective emitted RGB | (0.4, 4, 1.4) | (0.312, 0.403, 0.468) |

Metallic stays 0, roughness 0.4, double-sided true. Pedestal led_green is
unchanged (including the float32 values in the original GLB). build_shuttle.py
authors the independent overhead material; shuttle.blend has the identical
isolated material assigned to OverheadLeds. Blender 4.2.23 LTS successfully
rebuilt and exported the complete source to temporary verification outputs.
The Blender exporter encodes strength below 1 as premultiplied emissiveFactor;
this is equivalent to the explicit 0.65 strength in the tuned optimized GLB.

## Evidence and checks

- `before-*.png` / `after-*.png`: 1440×900 desktop, DPR 1.5, default gaze,
  flight_in and flight_out at 12 and 27.5 seconds. All four camera/ship poses
  and FOV match exactly; exposure matches to <1e-8 at settled 1.085.
- `before-metrics.json`, `after-metrics.json`, `comparison.json`: captures and
  pixel check. In ceiling ROI x=[250,800), y=[0,220), green-dominant pixels
  (G exceeds R and B by >12) fall from 53,785–67,554 to 0. The subdued cool
  lamps remain legible in every inspected after frame.
- Integrated bloom and exposure code remains in use: flight bloom strength
  0.16, threshold 1.8; no renderer overrides. The QA script advances only the
  existing opening callback 240 × 0.05 s at frozen cinematic time, letting
  the real seat grade settle despite inactive Orca tab RAF throttling.
- QA-only CSS hides letterboxes, skip and captions to show the fixture edge;
  the canvas and framing are unchanged. Dynamic traffic/pilot timing outside
  the fixed cinematic is not a pixel-identical assertion.
- `asset-validation.json`: geometry and all named nodes/animations preserved;
  unchanged original materials, vertex bytes and buffer views. Only the 648
  existing B14 indices are regrouped with the same triangle winding; one new
  accessor and one material/primitive isolate the fixture. 152 nodes, 105
  meshes, 105→106 primitives; 500,264→500,792 bytes (+528, 0.106%).
- `gltf-validation.json`: Khronos validator: 0 errors, 0 warnings. 31 info
  messages are existing empty anchors, NPOT screen textures and unused UVs.
- `npm run typecheck` and `npm run build`: passed. Browser console has the
  existing Three.Clock deprecation warning, no observed errors.

## Reproduction and limits

Run Blender 4.2 with `-b --factory-startup -P design/blender/tune_overhead.py`
from the repo root on the accepted optimized asset. The operation is idempotent
and deliberately avoids recompressing/requantizing accepted geometry. For a
full future rebuild use build_shuttle.py followed by the established acceptance
optimizer pipeline. Runtime snapshots used the accepted integrated 442b1ac
renderer and its existing pilot; later renderer/performance changes need their
own integration check. No deployment was performed.

Capture with `node design/blender/capture_ceiling.cjs <Orca-page-id> before`
or `after` after reloading the corresponding asset. For numeric comparison,
install pngjs in an external tools folder and run compare_ceiling.cjs with
NODE_PATH pointing to its node_modules. The script excludes final fullscreen
postprocessing render.info counts, which do not describe scene draw calls.
