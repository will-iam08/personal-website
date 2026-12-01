# v2 Visual Redesign: look and feel like a real block game (owned by Opus)

Owner feedback (2026-11-30): "Your aesthetic needs work. Can it be designed after the real Minecraft?" Reference: https://www.minecraft.net/en-us/about-minecraft

The v1 problem: it looks like a **web page dropped into a dark box**. It has floating HTML-style cards with Inter text inside the 3D world, a red carpet, a cramped dark room with noisy textures and no sky, and a book that is a two-column web layout full of dark tag chips. A player of the real game would not recognise any of it.

## Goal
Anyone who has played Minecraft should feel at home within one second, while all art stays **original and procedural**.

## Hard legal line (do not cross)
- Do not use Mojang textures, sounds, the Minecraft logo or wordmark, the word "Minecraft" anywhere on the site, Steve or Alex skins, mob designs, or fan-ripped "Minecraft" fonts.
- Use genre conventions only: voxel blocks, a hotbar, beveled gray GUI buttons, a pixel font, splash text, item tooltips, and a book GUI. Draw every texture yourself with code.

## 1. World (Carbon, `src/world/**`)
- **Spawn outdoors in daylight.** The player starts on a grassy plot in front of the cabin. Use a bright sky gradient (`#78A7FF` at the top, paler at the horizon), a square pixel sun, flat blocky clouds drifting slowly, and distance fog in the sky colour. There is no void and no black background anywhere.
- **Terrain.** Use a small island of about 48×48 blocks. Grass blocks get a green top, a dirt side with a ragged green fringe and a dirt bottom. Add a few dirt and gravel patches, 4 to 6 oak-style trees (log trunks with leaf canopies using alpha-cutout pixels), tall grass and flower sprites as crossed quads, and a small pond if it is cheap.
- **Cabin exterior.** A cobblestone or deepslate foundation, dark-oak log corner pillars, plank walls, a stair-block roof, glass-pane windows with a pixel frame, a door, torches on the walls, and a lantern over the door.
- **Interior.** Make it warm, bright and readable, not dim. Keep the planks floor and drop the red carpet. Place the bookshelves, the lectern with an open book, a chest, a crafting-table-style desk for contact, and wall torches. Put a trapdoor plus stairs into the basement.
- **Basement.** Stone bricks, redstone dust lines on the floor, redstone lamps that light up as you approach, and a minecart rail into the barricaded tunnel (05). Show each project bay's cover image as a **framed painting or map on the wall**, a pixelated image in a plank frame, not an HTML card.
- **Textures.** Use crisp 16×16 canvases and `NearestFilter`. Follow the real game's logic: use a **limited palette per block (4 to 6 shades)**, keep the noise subtle, give planks visible board seams, give logs bark on the sides and growth rings on top, give cobblestone irregular stones with dark mortar, and use alpha cutout for leaves and glass. Fill each block as a solid mass with no outline.
- **Lighting.** This change matters most. Add **per-vertex ambient occlusion** (darker corners where blocks meet), face shading like the real game (top 100%, sides about 80% / 60%, bottom 50%), warm torch light inside, and soft daylight outside. Do not use dramatic shadows.
- **No floating web cards in 3D.**
  - Station labels become **oak signs on posts or walls**, with black pixel text drawn onto the sign texture at a size readable from about 3 blocks away.
  - The interaction hint lives in the HUD (see UI), not in the world.
  - Project facts belong in the book.
- **Title panorama (`cinematic` prop).** While `cinematic` is true, slowly orbit the camera around the cabin exterior at about 1 revolution per 90 s, slightly above the ground. Take no input and do not lock the pointer. When it turns false, place the player at the spawn point facing the door.
- **Player.** In first person, show a simple blocky arm or held item in the lower right. The third-person avatar must be original: plain blocky proportions with a UWaterloo-gold shirt. It must not look like Steve.
- **Budget.** Keep about 60 fps on a laptop and about 300 draw calls or fewer. Merge static geometry by chunk or material, and use instancing for foliage.

## 2. UI (Sonnet, `src/ui/**`, `src/styles/**`, plus new `public/fonts/**`)
- **Font.** Use **Fusion Pixel 12px proportional** (OFL-1.1, https://github.com/TakWolf/fusion-pixel-font, zh_hans variant), self-hosted from `public/fonts/`. It covers Latin and Simplified Chinese in one pixel font.
  - Draw text the game way: white with a 1-step (`2px` at 2× scale) dark-gray drop shadow `#3F3F3F` on dark backgrounds, and black with no shadow on parchment.
  - Use integer scales only (12 / 24 / 36 px, or 16 px if it renders crisply) and turn off font smoothing.
  - Drop Inter and Noto Sans SC entirely if the pixel font stays readable at body size, which should be 16 to 24 px. Tell Opus which `index.html` font links to remove.
- **Title screen** (`screen === 'title'`). This is the new landing page and the recruiter fast path.
  - The panorama world sits behind it, blurred very slightly.
  - Show an original **"WILLIAM LI" logo** in chunky stone-textured pixel letters with a bevel, drawn in CSS or canvas, not the game's logo. Under it, show `title.subtitle`.
  - Show a **yellow splash text** rotated −20°, pulsing gently, chosen at random from `content.splashes`.
  - The buttons are classic **wide gray beveled GUI buttons**: light-gray face `#8B8B8B` / `#C6C6C6`, a white top-left bevel, a dark bottom-right bevel, a black 2px outline, and a hover state with a white or highlight border.
    - Row 1, full width: `title.play`, which calls `setScreen('play')`.
    - Row 2, full width: `title.book`, which opens the book straight away for the under-30 s recruiter path.
    - Row 3, half width each: `hud.resume` and the language toggle.
    - Add small corner text: bottom left shows `v2.0 · github.com/will-iam08`, bottom right shows the email.
- **In-game HUD** (`screen === 'play'`).
  - Use a **9-slot hotbar** at the bottom centre with dark translucent slots and a white selection frame. The slots hold pixel item icons drawn as small canvas or SVG pixel art: 1 Book (目录), 2 Resume (paper), 3 Map or compass (jump to basement), 4 Sign (guestbook), 5 Feather (contact), 6 Globe (EN/中文), 7 Eye (1st/3rd view), 8 Note block (mute), 9 Door (`menu.backToTitle`).
  - Keys 1–9 and the mouse wheel change `hotbarSlot`. Click, or right-click or E on the selected slot, uses it. When the slot changes, the item name shows above the hotbar for about 2 s, exactly like the game.
  - Show a small **crosshair** in the middle.
  - The focus hint is a **game-style tooltip** with a dark purple-black box and pixel text, for example "Lectern · Press E", placed above the hotbar.
  - Visitor count and stars go in a small debug-style text block in the top left, white with a shadow.
  - Remove the top button bar. Title-screen buttons and the hotbar replace it.
  - **Mobile:** the hotbar stays at the bottom (it may scroll horizontally if needed). Joystick at bottom left, jump and use buttons at bottom right, all in the same beveled style.
- **Book** (book-and-quill GUI). Show a single parchment page centred on screen, about the size of the game's book screen scaled to the viewport, with a dark dimmed background.
  - Put "Page 1 of N" at the top right in small dark text, and the pixel-arrow page buttons at the bottom corners.
  - Use **black pixel text on parchment**. Drop the dark chips, coloured stat cards and two-column web layout. Keep the facts and add game-native styling:
    - Chapter titles are bold or underlined, the way the game formats book text.
    - Stack lists read like `▪ ESP32  ▪ React …`.
    - Metrics are simple lines such as `90–100%  rep detection`.
    - The cover image is a framed pixel picture with `image-rendering: pixelated` on a small rescale, or a normal image in a plank frame.
    - Links are underlined dark-blue text.
  - The first page is the 目录 (contents), with each chapter as a clickable line. Keep the coloured ribbon tabs on the right edge as book ribbons.
  - Navigation is the arrow keys or the on-screen arrows. Esc closes the book.
  - On a desktop, a two-page spread is allowed only if it still looks like two book pages, not a web layout.
- **Modals** for Resume, Guestbook and Contact use the game's **container GUI**: a light-gray `#C6C6C6` panel with a bevel, a dark title at the top left, slot-style insets for fields, and beveled buttons. The guestbook looks like the sign-editing screen (a big oak sign with 4 text lines).
- **Loading screen.** Show a dirt-texture tiled background with "Generating world…" and a pixel progress bar.

## 3. Content (Neon, `src/content/**`)
- Fill the 4 new `UIStringKey`s (`title.play`, `title.book`, `title.subtitle`, `menu.backToTitle`) in EN and ZH.
- Add `splashes`: 8 to 12 short, playful, **resume-backed** lines in EN and ZH, for example "320+ unit tests!", "Now with Bluetooth!", "Firmware lead!", "Offline-first!" and "Also try Pebble!". They must be true and not cringe.
- Write short sign texts so the 3D signs fit 3 short lines.
- If the book now reads as plain text, make sure each chapter fits roughly 2 to 3 book pages: short paragraphs, then bullet lines.

## 4. Integration (Opus)
- The contract change in `src/types/portfolio.ts` and `src/state/store.ts` is done:
  - `screen: 'title' | 'play'` and `setScreen`
  - `hotbarSlot` and `setHotbarSlot`
  - `WorldProps.cinematic`
  - `PortfolioContent.splashes`
  - 4 new UI string keys
- `selectPaused` is now also true on the title screen.
- After all three deliver, Opus wires everything, Hydrogen re-runs QA (including the <30 s path title → book), and Opus posts screenshots for the owner.

## 1b. Player model and third-person camera (Carbon), added 2026-11-30 after owner feedback
Owner: "I want the third-person view to be like the real game; the current one is bad. I'd rather use the real action/animation setup."
Java mods and Steve's skin cannot be used, because they are Java-only and copyrighted. Reproduce the same **behaviour** with our own model and skin:
- **Model.** Standard blocky humanoid in pixel units: head 8×8×8, body 8×12×4, arms 4×12×4, legs 4×12×4, with an outer "hat/jacket" layer slightly inflated. Map UVs to the standard **64×64 skin layout**, so any skin made in a common skin editor drops in at `public/skins/player.png`. Ship an **original default skin**: dark hair, UWaterloo gold-and-black hoodie, jeans, sneakers. It must not look like Steve or Alex.
- **Animations** (driven by real movement speed, not timers):
  - Walking: legs swing opposite each other (about ±0.6 rad × speed), arms swing opposite their legs, amplitude eased in and out.
  - Sprinting: faster and larger swing, plus +10% FOV.
  - Idle: a subtle arm sway as breathing.
  - Jumping: limbs ease.
  - Head pitch follows the camera. Body yaw lags behind head yaw by up to 50° and catches up when the player walks, like the real game.
  - Interacting (E or click): a quick right-arm swing.
- **Camera modes** cycle like the F5 key: **first person → third person behind → third person front** (F5 key and hotbar slot 7).
  - Behind: the camera sits 4 blocks behind the eye along the view direction, using the same yaw and pitch as first person. It raycasts against blocks and pulls in so it never clips through walls.
  - Front: the camera faces the player's face.
  - Mouse look and WASD stay relative to the view, exactly as in first person.
- **First-person view.** The player's own right arm, from the skin, shows in the lower right. It bobs while walking and swings on interact. Add gentle view bobbing, which can be disabled under `prefers-reduced-motion`.
- **Implementation.** Write a small custom module inside `src/world`. Do not add a second copy of three.js; for example, skinview3d bundles its own three version, so no extra npm package unless it is peer-compatible with three 0.187. Ask Opus before adding any dependency.
