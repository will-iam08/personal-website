# v3 design: Neon Noir pixel city (locked 2026-12-01, owned by Opus)

The owner approved this direction after several rounds. The block-game look of v2 (daylight cabin, Pixel Perfection textures, parchment book) is retired.

**Reference implementation:** `design/neon-noir-mockup.html`. Open it in a browser. It is a single-file three.js build of the title city, the lab tower, traffic, crowd, the fly-in and fly-out, and the HUD pieces. Port from it, don't reinvent: its city generator, merged-geometry boxes, instanced traffic and camera curves are the intended approach. Live copy: https://claude.ai/artifact/SdwwcWLgmMPkEQh3fkAtAC

## Fixed style (do not mix in anything else)
- **Mood.** "Neon rain" only: a pixelated rainy megacity at night, Blade Runner 2049 / Cyberpunk 2077 atmosphere with a Tron touch (glowing grid lines, light walls). Use mood only. No logos, fonts, characters or UI from those works.
- **Palette.**
  - Ground: near-black `#05060d`, panels `#0a0f1ed9`, edges `#1b2a44`
  - Text: ink `#d8f6ff`, muted text `#8094aa`
  - Accents: magenta `#ff2bd6`, cyan `#00e5ff`, amber `#ffb000`, violet `#8f6bff`
  - Sky gradient: `#03040a` → `#0d0a28` → `#2c1048`
  - Fog: `#150d2e`
- **Pixel look.**
  - Render the 3D scene at 1/3 resolution and upscale with `image-rendering: pixelated`.
  - Add a light scanline overlay and a vignette.
  - All canvas textures use NearestFilter, no mipmaps and SRGBColorSpace.
  - Vertex colours are authored in sRGB and converted to linear (the mockup's `pow(v, 2.2)`), so darks stay dark.
- **Type.**
  - Silkscreen for display, buttons and labels.
  - VT323 for terminal and body text.
  - Fusion Pixel (already in `public/fonts`) for all Chinese.
  - Self-host Silkscreen and VT323 in `public/fonts`; both are OFL.
- **UI shapes.**
  - Panels have chamfered corners (`clip-path`), a 2px neon inset edge and a dark translucent fill.
  - Buttons sweep a highlight on hover and press down 2px on click.
- **No crosshair.** Interactable objects get a neon outline or glow when looked at or hovered, plus the prompt pill `[E] 动作 // action`.
- **Naming.** The building is the **lab / 实验室**. Never call it a workshop or 工坊. The sign reads "LAB 实验室".
- **Easter egg.** Typing `l n d` shows a glitching hologram "李南东" for 2.6 s. The Chinese name is not shown anywhere else.
- **Reduced motion.** Under `prefers-reduced-motion`, rain, glitches and flicker stop, and transitions jump to their end.

## Flow
1. **Title** (`screen: 'title'`). The camera glides down the street, and the mouse adds parallax. Title UI: the "WILLIAM LI" glitch logo, the line `computer_engineering @ uwaterloo // firmware · full-stack`, and these buttons:
   - ENTER THE LAB
   - RECRUITER MODE (opens the book immediately, with no transition)
   - RESUME
   - EN / 中文
2. **Fly-in** (`screen: 'entering'`, about 5 s).
   - The title glitches out.
   - The camera dives down the street (FOV kick, rain streaks lengthen), climbs the lab tower and lands on the roof facing the lab pavilion door.
   - Boot text types in: `> LINK ESTABLISHED / > loading lab.map ... OK / > welcome, recruiter.`
   - The HUD then slides in.
   - SKIP and Esc/Space call `skipTransition()`. The world must call `onTransitionEnd('play')` when the fly-in finishes. App has a 7 s safety net.
3. **Play** (`screen: 'play'`). Walk the rooftop and go through the pavilion door into the lab (main floor). An elevator goes down to the server-room lab (basement).
4. **Fly-out** (`screen: 'leaving'`, about 4 s). Triggered by BACK TO TITLE, Esc while playing, or hotbar slot 9.
   - The HUD glitches out.
   - The camera lifts off, pulls back over the street looking at the tower and settles at street level.
   - The title reassembles.
   - The world calls `onTransitionEnd('title')`.

## World (Carbon, `src/world/**`, `public/textures/**`, `public/skins/**`)
- **City.** Port it from the mockup:
  - Stepped towers with ledges, neon corner trims and neon top edges.
  - Shopfronts with puddle reflections, sidewalks with lamps, sky bridges, sagging cables.
  - Vertical hanzi neon signs that flicker, animated billboards (oscilloscope, marquee, HIRE ME), and distant megatowers with blinking aviation lights.
  - A Tron grid on the street.
  - Recycled segments around the camera.
- **Life.**
  - 40 ground cars with headlights, taillights and underglow.
  - 10 light cycles with light walls.
  - About 30 flying cars.
  - About 170 pedestrians, 40% with glowing umbrellas and some with visors.
  - All instanced.
- **Lab tower.** Port it from the mockup:
  - Podium with an amber entrance and the "W.LI LAB" sign, glass-curtain facade, and the 实验室 blade sign.
  - Roof: railing and grid deck, a glass pavilion with server racks and blinking LEDs, an amber door with a scan bar and a LAB-01 ONLINE screen, a rotating radar dish, a beacon, a holo ring and searchlights.
- **Interior: the lab main floor.** Stations keep their `StationId`s; only the look changes.
  - `lectern`: a holo terminal with a floating data-shard book. It opens the book.
  - `resume-chest`: a resume locker or terminal.
  - `sign-wall`: the Signal Wall, a holographic board showing guestbook `signs`.
  - `contact-desk`: a comms terminal.
  - `trapdoor`: an elevator down. It still triggers the floor change.
  - Use the same palette, neon trims and glass.
- **Basement: the server-room lab.**
  - `bay:<projectId>`: a glowing rack or bay per project with its cover image on a screen.
  - `tunnel` (05): a sealed corridor with hazard tape, flicker and "UNDER CONSTRUCTION".
- **Interaction.** The focused station gets a neon outline. There is no crosshair.
- **Player.** Keep DESIGN v2 §1b behaviour: the skin-format blocky model, Java-Edition-style animation curves, the F5 camera cycle and the first-person arm. Restyle the default skin to fit: a dark jacket with neon trim. It must stay original.
- **Remove** the v2 daylight island, cabin and Pixel Perfection textures. Delete `public/textures/**`, since CC BY-SA attribution is no longer needed once those files are gone.
- **Performance.** At least 50 fps on a laptop. Use merged geometry and instancing. The world chunk may grow, but keep it under about 450 KB gzip.

## UI (Sonnet, `src/ui/**`, `src/styles/**`, `public/fonts/**`)
- Restyle everything to the fixed style above:
  - Title screen and buttons
  - Skip button and boot text
  - HUD: the location line `> rooftop // lab.map`, BACK TO TITLE and REPLAY INTRO, the prompt pill, and the 9-slot chamfered hotbar with item-name pop
  - Stats
  - Book as data shards: chamfered cyan panel, amber big numbers, `>` bullet lists, 00–05 tabs, scan-wipe page change
  - Modals: guestbook is "LEAVE A SIGNAL / TRANSMIT"; contact and resume use the same window style
  - Loading screen
- **Screen flow.**
  - ENTER THE LAB calls `setScreen('entering')`.
  - BACK TO TITLE, Esc while playing and hotbar slot 9 call `setScreen('leaving')`.
  - SKIP and Esc/Space during a transition call `skipTransition()`.
  - The HUD shows only when `screen === 'play'`; the title UI only when `screen === 'title'`.
  - Boot text plays when the screen turns `'play'`.
  - Recruiter Mode works from any screen.
- **Housekeeping.** Remove the Pixel Perfection credit line. Remove the crosshair. Add the `lnd` easter egg.

## Content (Neon, `src/content/**`)
- Rename everything from cabin, workshop or chest wording to lab wording, in EN and ZH. For example: lab terminal, resume locker, Signal Wall, comms terminal, elevator, server-room bay, sealed corridor.
- Update the sign copy for the new stations.
- Replace the splashes with short neon-terminal lines, or drop them; the title no longer shows a splash.
- Never put 李南东 in visible copy. It lives only in the easter egg.

## v3.1 additions (owner, 2026-12-01)
The owner asked for a more Star Wars-like lab, more features and a hobbies corner. All of it is shown in the updated mockup: walk in with E at the rooftop door.
- **Lab exterior (Carbon).** Starship / space-station feel, mood only, with no Star Wars designs, ships, logos or droids:
  - greebled facade panels in rows
  - an angled visor and side fins on the pavilion
  - a hexagonal door with an amber ring
  - a **giant project screen** on the tower facade that cycles projects (cover image, title, Chinese name, key metric, stack)
- **Street (Carbon).** Billboards show his work:
  - a projects marquee
  - cycling metrics (320+ tests, 90%+ rep detection, 10 firmware engineers, Pebble v2.3)
  - an ESP32 / MPU6050 scope
  - HIRE ME with the email
  - big project screens on back-row towers
  - Data comes from `content.projects` and `profile`.
- **Lab interior (Carbon).** A main floor like a starship bridge:
  - angled panelled walls with light slits, ceiling light bars, a grid floor
  - a central **holo table** with a blue wireframe hologram and a light cone (`lectern` can live here: interacting opens the book)
  - a **main project screen** on the back wall (`project-screen`; interacting shows the next project) between two city viewports
  - consoles with blinking buttons
  - the **Signal Wall** (`sign-wall`) on the right
  - the elevator (`trapdoor`)
  - the resume locker and comms terminal
- **Hobbies corner (Carbon + Neon + Sonnet).** The `hobbies` station sits on the left wall under a "HOBBIES // 兴趣 · 电影" sign:
  - Show a featured movie poster in a lit magenta frame with a spotlight and a popcorn prop.
  - The featured movie is **Project Hail Mary (2026)**. The poster must be **original pixel art**, not the official artwork and not an actor's likeness. It shows deep space, the dimming orange sun, an astronaut, a small ship, and the title "PROJECT HAIL MARY", which is what makes it recognisable.
  - Interacting opens the `movie` modal (Sonnet): a big pixelated poster, the title, "2026 favorite film", the `note`, and "pixel fan art".
- **Floors.** The world reports `onFloorChange('rooftop')` while on the roof, `'main'` inside the lab and `'basement'` in the server room. The HUD location line follows: `> rooftop // lab.map`, `> lab // main.floor`, `> server_room // basement.map`.
- **Replay intro.** REPLAY INTRO can set `screen` straight from `'play'` to `'entering'`. The world must then restart the fly-in from the street pose (snap to the title camera, then fly).
