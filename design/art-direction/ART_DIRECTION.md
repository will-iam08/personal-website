# W.Li Lab — Art Direction Notes for Astra (Round 1)

**Visual Goal:** Move every asset from "low-poly clay diorama / beginner neon" to **cinematic AA Imperial-era / Interstellar industrial sci-fi** — disciplined dark-vs-light value hierarchy, real metallic/roughness material separation, human-true proportions (1.65 m eye height / 1.78 m visitor), monumental silhouettes, and weighty mechanical animation. All designs strictly original (mood only, zero copied IP).

**Reference Style Frames Created in `design/art-direction/`:**
- `design/art-direction/01-shuttle-silhouette-sheet.png` — W.LI-01 folding-wing 3-view, exact metre dimensions & 6-swatch PBR palette
- `design/art-direction/02-lab-scale-lighting-sheet.png` — 1.65 m human-scale prop ruler, 70/20/10 material rule & render bug kill-list
- `design/art-direction/03-elevator-animation-storyboard.png` — 4-beat 4.0 s elevator transition & hydraulic wing/ramp/camera timing curves

---

## 1. W.LI-01 Folding-Wing Shuttle (`design/blender/build_shuttle.py`) — Highest Priority ("做帅一点")
Current renders (`shuttle_exterior.jpg`, `shuttle_boarding.jpg`, `shuttle_cabin.jpg`, `shuttle_cockpit_pilot.jpg`) read as a chubby pill-bus with tiny triangle wings, plunger landing gear, floating fin beacon, pinched cockpit nose pole, and clashing purple underglow.

1. **Double the wingspan & give it a predatory tri-wing silhouette:**
   - Currently `WingSpar` only extends `2.69 m` past the pivot (`x = 3.12..5.81`), making wingspan shorter than the fuselage. Extend each wing to **`6.2 m` past the pivot** (`x = 2.75..8.95`, total deployed span **`17.9 m`** vs `13.6 m` hull = **1.32:1 heroic ratio**), tapered with swept gunmetal leading edges.
   - Set **deployed flight pose to `-14°` anhedral** (downward predator sweep) and **parked folded pose to `+78°` upright** so the landed silhouette towers like an imposing V-wing cathedral.
   - Raise `DorsalStabilizer` from `z = 6.45 m` to **`z = 8.4 m`** (`4.5 m` above crown, swept back at `34°`) and **embed the strobe beacon flush into the fin tip** (fixes the floating pink cube bug).
2. **Replace the rounded bread-loaf hull & fishbowl canopy with faceted stealth armor:**
   - Lower superellipse rounding into crisp **hexagonal/chined faceted plates** (sharp upper shoulder chine + dark gunmetal lower chine undercut).
   - Elongate the nose (`y = 3.2..7.6 m`) with an **armored recessed multi-pane flat visor brow** painted dark charcoal inside (not white).
   - **Fix the cockpit nose-cone defect** visible dead-ahead in `shuttle_cockpit_pilot.jpg`: rebuild the pinched UV-sphere pole with clean quad topology, add a matte-black anti-glare glare-shield coaming + HUD combiner glass, and replace the chrome bicycle-pipe yokes with matte-dark sculpted HOTAS/flight yokes and modular backlit switch banks.
3. **Kill the purple underglow & discipline hull materials:**
   - **Delete `light_underglow` purple/blue belly strips** — they make the shuttle look like a street-racer.
   - Replace uniform dark UV-grid stripes (`panel_line`) with **asymmetric staggered hull plates** across 3 subtle tonal/roughness steps: Primary Hull `sRGB(0.72, 0.75, 0.76) m=0.25 r=0.38`, Secondary Panel `sRGB(0.43, 0.46, 0.49) m=0.40 r=0.44`, Gunmetal Chine `sRGB(0.23, 0.27, 0.31) m=0.65 r=0.34`, Seam/Nozzle `sRGB(0.08, 0.10, 0.13) m=0.75 r=0.45`. Lock exterior emissives strictly to **Safety Amber `#E87A14`** + **Ion Cyan `#19C8F0`**.
4. **Add mechanical depth to engines, ramp, gear & cabin:**
   - Deeply recess engine nozzles with dark metallic stator petals/baffles; dim idle glow while parked/boarding (kill flat solid-cyan exhaust circles).
   - Replace suction-cup plunger landing gear with **angled articulated hydraulic struts + wide armored skid pads** inside recessed belly bays.
   - Add **twin hydraulic ramp pistons**, dark armored threshold framing, scuffed metal treads, and replace the blank beige doorway header with dark recessed backlit signage.
   - Inside cabin (`shuttle_cabin.jpg`): replace blocky benches with bolstered contoured seats, add heavy fuselage structural ribs between every window, bevel dark metallic window bezels with weighted normals to kill the smooth-shading gradients, and deepen lower-cabin shadow contrast.
   - Shoot hero exterior preview renders from a **low human-eye-level 28–35 mm camera** (not high 3/4 tabletop angle).

---

## 2. Global Lighting & Baked Material Architecture (`bl_environment.py`, `World.tsx`, `PostFx.tsx`)
5. **Fix the flat chalky clay look caused by `bl_environment.py` lightmap baking:**
   - Currently `bake()` collapses all floor/wall/metal meshes into one `Roughness = 0.73, Metallic = 0.0, Base Color = 0.065, Emission Strength = 1.0` 1024×1024 JPEG atlas. That destroys ALL metallic sheen, wet/honed floor reflections, and dynamic Three.js specular response, while causing blurry texels and bloom washout.
   - **Fix:** Keep reflective architectural decks (`Roughness 0.24–0.32`), brushed titanium columns/ribs (`Metallic 0.55, Roughness 0.34`), and smoked glass on **real PBR materials** illuminated by the PMREM env map + localized point/spot practicals. Use baked diffuse/AO only on matte plaster/acoustic wall infill (or multiply as `aoMap` instead of `Emission = 1.0`).
6. **Enforce a strict 70 / 20 / 10 colour palette & dark-to-bright focal hierarchy:**
   - **70%** Dark honed architectural base (`#1C222B` charcoal bulkheads + semi-reflective dark slate deck).
   - **20%** Satin brushed titanium ribs (`#6E757B`) + warm **3200K tungsten pools** (`#FFA048`) over Arrival, Awards, and Hobby alcoves.
   - **10%** Disciplined accents: **Cyan `#19C8F0`** (live screens, hologram, science) + **Amber `#E87A14`** (doors, elevator, hazards).
   - **Kill completely:** neon pink/magenta arcade shell, flat purple sky void, beige mall arch, cartoon bright-green plastic plants, mint desk mat, and painted Tron floor stripes.
   - Cut vestibule ambient fill by ~50% so the darker foreground dramatically pulls the visitor's eye toward the illuminated central atrium.

---

## 3. Lab Interior Scale, Collisions & Human-Sized Props (`design/blender/build_lab.py`)
7. **Fix critical architectural collisions & clipped signage immediately:**
   - `lab_atrium.jpg`: Both upper mezzanine catwalks physically crash into the inner corners of the blank blue `CITY OBSERVATION` panels. Terminate catwalks cleanly at structural pilasters well clear of the viewports (or bridge cleanly across a recessed rear gallery), and raise mezzanine clearance so a 1.8 m human never clips ceiling struts.
   - `lab_arrival.jpg`: `RECEPTION` is clipped to `CEPTION`; `ELECTRONICS / ESD` and the 3rd `SELECTED AWARDS` plaque are sliced by arch pillars; the stubby maroon couch physically blocks the awards bench. Widen/clean the portal framing, swap the beige mall arch for dark angled charcoal/titanium bulkheads with recessed rib lighting, and move the couch clear of the awards shelf.
   - Populate blank screens: turn `CITY OBSERVATION` into deep floor-to-ceiling recessed night-city viewports with dark mullions; give `PROJECT INDEX` high-contrast dark-mode telemetry graphics (never a flat blank cyan slab).
8. **Rebuild all props to true 1.65 m eye-height human scale (see Sheet 02 ruler):**
   - **Lounge couch:** raise seat height from ~0.25 m to **`0.45 m`** (`0.82 m` backrest, `2.2 m` wide) in dark charcoal woven fabric (`r=0.80`) on brushed steel legs.
   - **Hobby Wing (`lab_hobby_corner.jpg`):** Replace tacked-on trade-show boards with **3 uniform recessed dark-metal architectural alcoves** with focused overhead task spotlights and compact diegetic header strips (remove giant floating `TRAIL RELIEF` / `FREE WEIGHTS` wall text):
     - `01 / FILM`: Crisp dark-framed poster (remove tiny distracting popcorn cup or scale properly on a side console).
     - `02 / TRAINING`: True-scale **`1.28 m × 0.46 m`** dark leather/steel weight bench, an angled **2-tier steel rack with graduated chrome-handled hex dumbbells** (replace the tiny black egg shapes), grounded on an inset dark rubber gym mat.
     - `03 / TRAILS`: Replace wireframe triangles with a **sculpted dark matte-basalt topographic terrain relief** with fine glowing amber elevation contour lines.
   - **`TENNIS / 01` Arcade:** Scale to true **`1.78 m` standing height** in a **dark brushed-metal chassis** (ditch neon pink shell so white header text isn't washed out).
   - **Electronics Bench:** Replace chunky microwave-sized scope and cartoon plants with a slim multi-piece bench (articulated monitor arm, compact digital oscilloscope, ESD mat, architectural dark planters).
   - **Central Atrium Oculus:** Smooth/subdivide the faceted hanging ring into a recessed circular ceiling oculus casting a centered spotlight directly onto the hologram (fix the off-axis right-side god-ray) over a dark machined-metal stepped plinth.
9. **Upgrade `B1` Server Core (`lab_basement.jpg`) from low shoebox to ribbed Imperial engineering hall:**
   - Raise corridor ceiling from ~2.4 m to **`3.4 m`**; frame each bay with repeating **angled dark-steel bulkhead ribs**, recessed baffled ceiling fixtures (kill bare blown-out white tubes), overhead cable trays, and brushed steel coolant pipes.
   - Slim and heighten server racks to true **42U proportions (`2.20 m × 0.75 m`)** with smoked-glass/perforated fronts, fine high-density amber/cyan blade LEDs, and **flush illuminated header tags** (delete floating `BAY 01–06` air text colliding with lights).
   - Replace painted Tron floor lines with dark semi-gloss raised tiles + a central recessed perforated-metal floor trench with subtle under-floor glow leading to a heavy chamfered steel **Sector 05 blast bulkhead** with physical hazard stanchions.

---

## 4. Station & Lab Pad Remodel (`design/blender/build_opening.py`)
10. **Fix mirrored signage & ground both pads in a real night megacity:**
    - **Critical bug (`station.jpg`):** Flip the **mirrored backwards `SKYLINE STATION 01`** gantry sign immediately, and re-orient `07 / SKYLINE` pad markings to read upright from the platform view.
    - Replace continuous Tron wireframe neon strips on railings/bridges/pad rims with **recessed amber/cyan runway marker pucks**, directional pad floodlights, and painted weathered hazard stripes + subtle thruster scorch marks on the deck.
    - Anchor `labpad.jpg` and `station.jpg` with **deep structural steel support piers descending into city haze** (kill the floating tabletop island look), connect the `labpad` bridge to a visible monolithic lab airlock facade, slim bridge railing gauge by ~40%, and integrate `PAD 01` flush into an angled bulkhead instead of a motel pole sign.
    - Replace the flat purple void and floating domino towers with layered silhouette-varied skyscrapers fading into warm/slate horizon fog with distant rooftop aviation beacons.

---

## 5. Elevator Ride Transition (`elevator.glb`), Characters & Animation Timing
11. **Build a tactile 4-beat Elevator Ride Transition (~4.0 s — see Sheet 03):**
    - **0.0–0.7 s (Airlock Seal):** Heavy bi-parting blast doors close with pneumatic ease (`cubic-bezier(0.7, 0, 0.2, 1)`) + 2-frame clunk settle; amber lock bar flips cyan; subtle `-2.5 cm` downward inertia dip.
    - **0.7–2.9 s (Shaft Descent Parallax):** Smoked rear glass reveals vertical steel shaft ribs and conduits accelerating upward (bell curve: 0.6 s ease-in, 1.1 s cruise, 0.5 s ease-out) while a crisp header display ticks `L1 → B1` with subtle 18 Hz cabin vibration (`±1.5 mm`).
    - **2.9–3.4 s (Magnetic Brake & Chime):** Gentle `+2.0 cm` damped-spring settle over 0.35 s as the car locks at B1.
    - **3.4–4.0 s (B1 Reveal):** Blast doors part symmetrically (0.6 s ease-out) framing the illuminated B1 Server Core corridor straight ahead. Remove the abrupt 180 ms hard cyan flash.
12. **Add heavy mechanical weight to shuttle, wing & flight animations (`build_shuttle.py`, `build_flights.py`):**
    - **Wings (`WingsDeploy` / `WingsFold`, ~2.8 s):** Replace light linear motion with 3-phase hydraulic weight: `0.0–0.4 s` lock-pin breakaway (`2°` shudder) → `0.4–2.1 s` steady high-torque sweep (`+78°` ↔ `-14°`) → `2.1–2.8 s` hydraulic damper overshoot (`1.8°`) + crisp lock. Deploy wings at `lift + 0.8 s`; fold wings at `land - 2.6 s` so they lock upright before touchdown.
    - **Touchdown & Ramp:** Add `-0.14 m` chassis suspension compression (`+0.05 m` rebound → settle over `0.45 s`) on touchdown; give `RampOpen` a 0.2 s latch release → gravity drop → soft hydraulic cushion on the final `12°`.
    - **Flight Camera:** Lead camera banking turns `0.25 s` before shuttle roll; add gentle FOV breathe (`56° → 66°`) on throttle push and dim cabin lights to `0.25` above the cloud deck so the night skyline pops cleanly.
13. **Rebuild Researcher & Pilot silhouettes (`build_characters.py`):**
    - Eliminate sphere shoulders, rigid tube arms, nub fists, peg-leg knee seam rings, and the two floating cardboard lab-coat slabs visible in `researcher_1_78m.jpg`.
    - Use clean stylized-realistic 7.5-head human proportions with tapered trapezius/neck transition, articulated hands, draped single-piece tailored lab coat with natural hem and subtle folds, sculpted nose-supported glasses, and a subtle rim light.
    - Add 6° pelvis sway, 10° shoulder counter-twist, natural knee flex on foot plant, and a 0.3 s look-up beat before DR. VOLT waves/speaks.
