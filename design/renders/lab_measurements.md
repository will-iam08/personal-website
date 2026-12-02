# Lab scale and lighting

The lab is authored in metres. All station view markers sit 1.65 m above their respective walking floors. The atrium, arrival, hobby and basement comparisons pair the previous still on the left with the revised still on the right.

[Before and after](lab_before_after.jpg) · [Atrium](lab_atrium.jpg) · [Arrival](lab_arrival.jpg) · [Hobby alcoves](lab_hobby_corner.jpg) · [Server core](lab_basement.jpg)

| Feature | Authored dimension |
| --- | --- |
| Reception lectern and electronics worktop | 1.195 m and 1.20 m to the top |
| Resume and comms consoles | 1.20 m to the centre of the controls |
| Project display | 6.30 × 3.38 m, centre 2.39 m up, 4.57 m from the focus eye in plan |
| Signal Wall | 4.03 × 2.23 m, 4.61 m from the focus eye in plan, physical title above the canvas |
| City observation ports | 6.10 × 4.50 m each, with structural mullions and headers outside the canvas |
| Film print and hobby alcoves | 1.36 × 1.76 m print, 3.74 × 2.96 m alcove opening envelope |
| Lounge sofa | 2.20 m wide, 0.45 m seat, 0.82 m back |
| Weight bench | 1.28 × 0.46 m, with a 0.45 m seat and two rack tiers at 0.43 and 0.82 m |
| Tennis arcade | 1.78 m top, screen centred at 1.40 m |
| Server core and rack | 3.40 m clear corridor ceiling, 2.20 × 0.75 m rack bodies |
| Lab lift | 1.65 × 2.30 m door opening, two 0.836 m outward leaf slides |

The slate deck uses roughness 0.27. The brushed titanium ribs use metallic 0.55 and roughness 0.34. Two 1024 px JPEG occlusion atlases are limited to the acoustic infill. The project, observation, scope, tennis and Signal Wall surfaces retain their live canvas nodes.

[Observation headers](lab_observation.jpg) · [Training signs](lab_training.jpg) · [Signal Wall](lab_signal.jpg) · [L1 lift sealed](lab_lift.jpg) · [L1 lift open](lab_lift_open.jpg) · [B1 landing sealed](lab_b1_lift.jpg) · [B1 landing open](lab_b1_lift_open.jpg)

The top row of the [live label checks](lab_labels_live.jpg) shows Signal Wall and the gym from their 1.65 m focus cameras. The bottom row shows the two observation headers from standing positions in front of the live viewports.

Each lab-side lift clip runs 1.20 s and animates `LabDoor_L`, `LabDoor_R`, `B1Door_L` and `B1Door_R`. The B1 leaves and `Btn_Call_B1` sit under `Basement`. The call marker is 1.24 m above the B1 floor. Both landings can scrub `DoorsClose` over 0.70 s and `DoorsOpen` over 0.60 s to match the cab. The separate cab and its landing modules live in the elevator asset.

