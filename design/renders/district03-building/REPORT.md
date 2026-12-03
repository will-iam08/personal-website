# District 03 single-building production trial

Asset delivery only. No src, preview, flight, city seed, contract or deployment changes.

## Exact integration contract

Replace **one** `SkylineCity` building: seed **5**, loop identity **gx=-20, gz=-104**. Retain every random-number call in the existing generator, including calls inside the removed geometry's `box(..., rnd)`; suppress its geometry writes only. Suppress its base, shoulder and any associated neon/antenna geometry. Skipping the loop iteration would change the rest of the city.

| Property | Value |
| --- | --- |
| Asset | `/models/district03-building.glb` |
| Opening-space footprint base center | `[-17.80845911512545, 0, -102.77234791348332]` |
| World base center, if mounted outside opening root | `[-79.80845911512545, -11.5, 198.0276520865167]` |
| Transform | Y-up metres, yaw `0`, scale `[1,1,1]` |
| Origin | Footprint base center; all node transforms applied |
| Detailed facade | Local `+X`, facing corridor |
| Allotted existing footprint | X `17.7229271288` × Z `17.2362531886` m |
| Actual exported envelope | X `17.4229288101` × Y `137.9474945068` × Z `16.8862533569` m |
| Exact local bounds | X `[-8.6114645004,8.8114643097]`; Y `[0,137.9474945068]`; Z `[-8.5181264877,8.3681268692]` |
| Old base height / old full shoulder top | `128.9471557821` / `137.9474999835` m |
| Best default seated route frame | Authored **flight_in t=8.000 seconds**, FOV **66°** |

Apply `OPEN_OFFSET=[-62,-11.5,300.8]` **once**. Within the existing opening scene root, use opening coordinates directly. Envelope is inset from the original footprint; no runtime scaling is needed.

The final canonical sampler, resolving the current `shuttle.glb` anchor and `CamSeat` add offset, gives camera opening position `[22.3329143757,117.9398716895,-103.3216512606]` and forward `[-0.9668300664,0.0917012714,-0.2383914836]` at t=8. The initial placement mail used an approximate anchor without the add offset; identity, footprint and timestamp are unchanged. The canonical center-eye ray toward this block hits it first among baseline building bounds, at 31.285 m. This verifies geometric visibility; cockpit frames, glazing and runtime fog still require Opus's actual seated capture.

## Asset and validation

| Check | Measured result |
| --- | --- |
| Complete runtime transfer, embedded images included | **1,497,996 bytes** (1.50 MB decimal) |
| Mesh / nodes / material primitives | **1 / 1 / 3** |
| Triangles / exported vertices | **18,588 / 37,176** |
| Modules reused before batching | **120**, four original atlas variants |
| Images | Two shared **1024×1024 RGB JPEGs**, embedded once each |
| Extensions used / required | **None / none**; no Draco, meshopt, KTX2 or transmission extension |
| Khronos glTF Validator | **0 errors, 0 warnings**, one harmless unused UV informational message on untextured metal |
| Min footprint-to-route horizontal distance | **27.700 m**, both authored routes at 10 ms intervals |
| Closest route sample | `flight_out t=14.31`, ship center `[16.241566,83.640199,-82.628604]` |
| Approximate wing-edge clearance | **23.20 m**, subtracting the documented 4.5 m half-span |
| Minimum gap to another original building footprint | **7.849 m** |
| Original footprint lane cap | `null` (outside 12 m lane band); replacement stays inside that footprint |
| Repository verification | `npm run typecheck` and `npm run build` passed |

The verifier executes the **actual current TypeScript city loop and CineSampler**, rather than relying only on a separately reimplemented random sequence. Route clearance is dense numerical sampling, not an analytic swept-volume proof. It has over 15 m headroom above the 12 m centerline clearance rule, before accounting for the replacement's inset envelope. No flight or collision geometry changes are required.

`gltf_validator.json`, `verification.json` and `build_manifest.json` contain the measured evidence and asset hash. Final GLB SHA-256 `617de1ee57109ed2c144feb5a5925d77862e94219a83ed2ab17957d124dd844e`.

## Art and rendering decisions

`district03_bay_source.py` retains the actual concept's `interior_trim`, `bay_prototypes` and `bay_instance` definitions from **6e422689bdef177d83b3712df921e51db5cf1455**, independently of that commit. Original bay dimensions **4.8 × 4.2 m**, concrete members, mullions at **-0.10 m**, divider/returns, room backs **0.94 m** deep and four UV variants are retained. The new building uses the concept's four tiers, **2.4 / 5.8 / 8.2 m** facade setbacks, 5 m recessed service floors, louvres, ledges, asymmetric service spine and rooftop plant. Tier shifts are narrowed to fit the chosen 17 m lot; the source concept's entire megablock is not copied into the flight lane.

The concept's five materials become three: mineral concrete with original baked aggregate/runoff JPEG, shared charcoal metal/returns, and the original neutral room atlas. Concrete roughness is a scalar `.79`, metal `.34` with metalness `.55`, and room cards `.31` with metalness `.12` and emission `.8`; these are portable glTF PBR inputs, with no procedural runtime nodes or per-bay materials. No separate ORM map is needed for these constant responses.

This uses the concept review's **opaque mobile glazing alternative**: interior cards sit at the original room depth, while narrow reflective smoked-glaze perimeter strips preserve the **0.32 m** pane datum. Full transmissive panes are omitted. This preserves room/mullion parallax and dark glazed openings while avoiding transmission and alpha-sorting costs; it does **not** claim refractive window glass. Glazing strips are single quads; their initial boxed version exceeded budget and was reduced before delivery. This is the specific tradeoff to inspect under the actual cockpit glazing.

Both JPEG samples render a **reimport of the final exported GLB**, including its embedded images, in Blender 4.2.23 Cycles/OptiX with 32 denoised samples and subdued cool sky/warm bounce. `silhouette.jpg` shows the complete tier profile; `route_t8_asset_only.jpg` uses the canonical seated camera position/direction and 66° vertical FOV. These are asset-only samples: cabin, surrounding city, atmospheric fog, HUD and weather are intentionally absent. The inspected samples show tier shoulders, mineral-concrete/window distinction, projecting mullions, dim varied blinds and service recesses. They establish export appearance, not browser performance or complete cabin sightlines.

## Reproduce

```powershell
blender -b --factory-startup --python-exit-code 1 -P design/blender/build_district03_building.py
npm ci
npm install --prefix design/blender/.district03-qa --no-save --package-lock=false gltf-validator
node design/blender/verify_district03_building.mjs
npm run typecheck
npm run build
```

The Blender script rebuilds geometry, original JPEGs, GLB, export-roundtrip renders and manifest without network or external Python packages. OptiX is used when available, otherwise CPU. The optional local validator dependency is excluded from the commit; the Node verifier uses existing repository `esbuild` and `three`. The committed source JPEG copies are review/reproducibility artifacts; **do not request them separately at runtime**, since the GLB embeds both.

## Opus A/B baseline and acceptance

Use one fixed preview source commit/device/seed, deterministic weather/time and pixel ratio. Capture the untouched baseline before integration. Then capture the replacement with **only this selected identity** changed. Keep the existing distant city representation and flight path.

- Capture actual seated views at outbound t=**6, 7, 8, 9, 10, 12, 14, 18 s** and inbound t=**6, 8, 10, 12, 14, 18 s**. These authored routes last about 22 seconds; the concept's older placeholder timestamps must not be assumed equivalent. Prioritize outbound **8 s**.
- At 1600×900 and 844×475 inspect articulated silhouette, shoulders, mullion/room parallax, dim neutral interiors, louvres and concrete/runoff. At 390 px portrait check silhouette and opening depth, flicker and moiré; tiny blinds need not read.
- Through the actual cabin glass, verify exposure, reflection balance and unobstructed foreground visibility. Do not increase room emission until the cockpit comparison justifies it.
- Cold-cache network trace must show one **1,497,996-byte** GLB request, with no external texture requests. Two full-mipmap RGBA8 1K textures are roughly **10.7 MiB** GPU residency combined.
- Record `renderer.info.render.calls`, triangles and texture counts after warmup at the same frames. This asset contributes at most **3 opaque primitive draws** when visible, before any shadow passes, and 18,588 triangles; measure actual delta after removing the old geometry.
- Run three 30-second warm samples after shader compilation. Record absolute median and p95 CPU/GPU frame times plus deltas; target desktop p95 ≤16.7 ms and ≤1 ms added cost, phone ≤10% regression against baseline. Preload the asset before flight and check for shader/load hitches.
- Browser console, mobile portrait/landscape, cockpit temporal parallax and performance remain **pending integrator A/B**. No live preview was opened or altered by this asset worker.
