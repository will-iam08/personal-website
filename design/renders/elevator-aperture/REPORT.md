# Elevator rear-aperture lettering fix

This replaces the rejected `813030e` proposal. The fix is authored from the original main elevator, so its commit can be cherry-picked directly onto current main without `813030e` or its revert. No src files changed.

## Change

The far-loop lettering/backing now sits ahead of the fixed conduits **and** near moving elevation rail, at Blender y=-2.020 / glTF z=+2.020. To fit the runtime rear aperture it moves inward from x=0.86 to 0.63 m, reduces font size from 0.220 to 0.158 m, reduces backing half-width from 0.79 to 0.59 m and half-height from 0.150 to 0.085 m, and moves each row 0.05 m upward. This keeps all of SECTOR L2, SECTOR B1 and SHAFT 01 inside one glazed pane at the audited moving-ride times. Cab, window, rails, cable geometry, node names and animation clips are preserved.

The earlier test used a Blender y=-0.55 eye, closer to the window than runtime, and excluded the near window frame. The new verifier uses `PlayerController`'s actual rear eye: glTF `(0,1.65,-0.25)` / Blender `(0,+0.25,1.65)`, its interpolated pan-back eye at 2.7 s, and the actual cab jitter and 24 m / 8 m loop equations. It casts rays to every exported glyph and backing vertex against the frame, mullion, near moving rails and fixed conduits. It tests both L1→B1 and L2→L1 at 1.7 / 2.2 / 2.7 s, plus a held authored rear eye with shaft time 2.7 s. Rows entering/leaving vertically are distinguished from centred rows; the assertion requires every vertex of each centred row to clear. At 1.7 s no complete far-label row is centred in the aperture.

## Results

| Export audited | Glyph samples | Backing samples | Frame blocks | Rail/conduit blocks | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Original main (`dadc1c3`) | 1,458 | 240 | 0 | 306 | Rejected: C/rail obstruction |
| Rejected `813030e` | 1,138 | 192 | 304 | 0 | Rejected: aperture clipping |
| Revised asset | 1,108 | 192 | 0 | 0 | Pass |

See [baseline-validation.json](baseline-validation.json), [rejected-validation.json](rejected-validation.json) and [validation.json](validation.json). These results explicitly reproduce the two different failure modes.

[Asset validation](asset-validation.json): **598,672 bytes**, zero glTF errors/warnings, 29 contract nodes with unchanged transforms, unchanged DoorsOpen/DoorsClose targets and 1.20 s duration. No Draco/meshopt decoder is required. Typecheck, build and whitespace checks pass; the build retains its existing large-chunk advisory.

## Browser evidence

Captured through Orca's browser at 1440×900 on the Windows 150% desktop scale, using the actual loaded revised GLB and unmodified runtime camera, lighting, exposure, HUD and loop animation. `capture_sector.cjs` freezes the existing development `__ride` clock at the stated time; it does not replace the camera. It also records [browser-poses.json](browser-poses.json) with actual camera and loop transforms.

- L1→B1: [1.7 s](l1-to-b1-1_7.png), [2.2 s](l1-to-b1-2_2.png), [2.7 s](l1-to-b1-2_7.png).
- L2→L1: [1.7 s](l2-to-l1-1_7.png), [2.2 s](l2-to-l1-2_2.png), [2.7 s](l2-to-l1-2_7.png).
- Additional held rear inspections at shaft time 2.7 s: [L1→B1](l1-to-b1-held-rear-shaft-2_7.png), [L2→L1](l2-to-l1-held-rear-shaft-2_7.png).

The normal camera has already panned toward the side panel at 2.7 s. The last two captures intentionally hold the *authored normal rear eye at camera time 2.2 s* while the shaft uses 2.7 s; they are labelled inspection views, separate from normal playback. The 2.2 s normal views show the complete SHAFT 01 and SECTOR L2, and the held-rear views show complete SECTOR B1. S and C are visible, with no frame, cable or rail cutting a stroke. Passing labels naturally leave the window vertically as the shaft moves.

## Reproduce

```powershell
blender -b --factory-startup --python-exit-code 1 -P design/blender/build_elevator.py -- design/blender/elevator.blend design/renders/elevator-aperture/elevator.glb
$env:NODE_PATH = Join-Path $env:TEMP 'model-acceptance-tools/node_modules'
node design/blender/optimize_acceptance.cjs design/renders/elevator-aperture design/renders/elevator-aperture/optimized elevator
Copy-Item design/renders/elevator-aperture/optimized/elevator.glb public/models/elevator.glb
blender -b --factory-startup --python-exit-code 1 -P design/blender/verify_sector.py
node design/blender/validate_sector.cjs
node design/blender/capture_sector.cjs <Orca-browser-page-id>
npm run typecheck
npm run build
```

The optional arguments to `verify_sector.py` are `<glb> <report.json>`; use a GLB extracted from the corresponding Git revision to reproduce either rejection. The original/rejected binary intermediates are not checked in. The validator reads original contract transforms directly from `dadc1c3`. No code changes or dependencies on the rejected fix are required.
