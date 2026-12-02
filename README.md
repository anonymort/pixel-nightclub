# VELVET PULSE — 3D First-Person Nightclub Simulation

A smooth 60 FPS web-based 3D first-person nightclub simulation built with **Vite + TypeScript + Three.js** and a 100% procedural **Web Audio API** club music & spatial acoustics engine (zero external asset downloads).

## Features

- **Lifelike Exterior City Boulevard & Traffic**
  - Wet reflective 2-lane asphalt boulevard with 6 varied moving 3D vehicles (headlight cones, brake lights, lane headway, red-light stopping, and pedestrian braking + car horn SFX) and safe sidewalk spawning.
  - Interactive crosswalk button, opposite sidewalk storefronts (**Midnight Ramen** hot sobering noodle bowl & **Vinyl Records** crate-digging secret track unlock), Step-and-Repeat press wall, **Bus Shelter "Call a Cab / Leave in Style"** positive Night Recap ending, red-carpet queue, entrance bouncer, and DSLR paparazzi.
- **Multi-Level Explorable Nightclub (7 Zones, 2 Floors)**
  - **Soundlock Vestibule & Functional Coatroom**: Check your coat with **Elena** for a numbered claim ticket, hanging jacket on the rack, Polaroid outfit reflection, brass service bell, and a +6% movement agility perk.
  - **Main Dance Floor & Walkable DJ Stage**: Custom GLSL LED tile dance floor synced to the Balcony DMX program, real-FFT 32-band LED video wall & desk fascia, volumetric DMX moving-head spotlights, lasers, bass-thumping subwoofer cones, **DJ Nova**, live DJ Booth controls (Filter/Buildup Drop trigger, Tempo Nudge, Beat-Quantized Cue Pads), and an interactive **CO2 Cryo Hype Cannon**.
  - **Main Bar & VIP Lounge**: 144+ instanced backlit liquor bottles, flair bartender **Rico**, 3-sip signature cocktails plus non-alcoholic Sparkling Water / Cold Espresso to sober up, neon glowstick dispenser, VIP gate & bouncer, tufted booths, celebrity guest **Lady Vance**, and **VIP Bottle Service** with table sparklers & crowd cheers.
  - **Level 2 Mezzanine & Sky Lounge**: Two symmetrical illuminated grand staircases climbing to the panoramic U-shaped balcony, **Sky Champagne Bar** with **Chloe**, and an interactive **Balcony DMX Light-Show Console** unifying 4 live club lighting programs (*Neon Pulse*, *Cyber Strobe*, *Velvet Chill*, *Rave Overdrive*) across lights, dance floor, and DJ booth.
  - **Neon Arcade & Chill Lounge**: Expanded room accessed via an unobstructed neon doorway (`z = 2.70`), playable **5-Beat Neon Arcade Rhythm Mini-Game** synced live to `audio.beatPhase` with `localStorage` high scores, jukebox, candlelit date booths, **4-Frame Photo Booth Strip** capture mode, and **Julian**.
  - **The Ruby Room**: Expanded underground crimson-grid techno vault accessed via an unobstructed neon doorway (`z = 2.70`), with its own localized minimal-techno stem, diagonal laser bars, interactive vinyl scratch booth, Vinyl DJ **Vex**, and **Aria**.
  - **Backstage Green Room & Restrooms**: Artist sofa with **Kairo**, Hollywood vanity mirror, **Rolling Wardrobe Rack** for mid-night costume swaps, cold-water mini-fridge, collectible Backstage Pass & **Club Shades** (with toggleable Neon Visor HUD/shader tint), bright restrooms with 3 stalls, flush Easter egg, escalating stall-knock banter, hand dryer, and cold-water sink sober-up.
- **Zero-Gore Disagreement, Club Security & Street Brawl System**
  - Start heated nightlife arguments (`X`) or throw costumed 1st-person punches (`C`) and hold guard (`Space`) with kinetic spark rings (strictly zero blood/gore).
  - Brawling indoors triggers security whistles and a cinematic **Bouncer Ejection** onto the sidewalk (with a 20s club re-entry lockout), while street brawls continue to **Knockout** — sending rivals into a comical orbiting-stars slump or triggering a **severe-inebriation-style Player KO** dizzy slump with **"Shake It Off"** recovery.
- **Night Progression Loop & HUD**
  - **Dynamic Night Clock** (`11:00 PM DOORS` → `1:30 AM PEAK HOUR` → `3:00 AM LAST CALL` → `3:30 AM CLOSING TIME`, when the house lights come up and a **Closing Time** recap ends the night), collapsible **Night Bucket List / Stamp Card** (`B`) tracking 10 nightlife milestones & all 7 zones, and a live **2-Floor Club Map & Zone Directory** (`Tab`).
  - Voluntary **Bus Shelter Night Recap** or **10/10 Bouncer Kickout** with instant in-game **Play Again** reset (no page reload required).
  - **Saved progress**: nights played, endings seen, every stamp and zone ever earned, costumes worn, the secret bonus track and the arcade best are kept in a versioned local save. Tonight's stamps still start fresh. The Pause Menu shows your record and has **Export Save**, **Import Save** and **Reset Progress** (settings are kept).
- **69 Autonomous NPCs with Grounded Contact Shadows & Non-Collision Physics**
  - Per-bone merged avatars, single-draw-call contact shadows, spatial-grid separation, crowd hands-up buildups & synchronized drop jumps, partner dancing (`V`), flirt & romance paths, and club brawls broken up by Security.
- **5 Night Costumes, 3D Paparazzi Polaroids & 4-Frame Photo Booth Strips**
  - Selectable & mid-night swappable costumes (*Midnight Tux*, *Cyber Rave*, *Velvet Glamour*, *Street Icon*, *After-Hours Gold*) captured via a lazily initialized offscreen 3D studio onto downloadable Polaroids or 4-panel arcade photo strips.
- **Progressive Intoxication Shader, Comfort Mode & Accessibility**
  - Aspect-ratio-corrected linear-HDR intoxication shader (euphoric warm glow → tipsy chromatic aberration & 9-tap peripheral blur → sloshed double vision & heavy eyelid blinks), **Mouse Sensitivity**, **Invert-Y**, **Comfort Mode** (respects `prefers-reduced-motion` to disable camera roll/sway/flashes), ARIA dialog roles, responsive HUD layouts, and touch controls on phones and tablets (floating joystick, drag-anywhere look, hold-to-guard, left-handed layout). Volume, mute, sensitivity, Invert-Y, Comfort Mode and bloom quality are **remembered between visits** (saved in `localStorage`; Comfort Mode keeps following `prefers-reduced-motion` until you change it).
- **100% Procedural Web Audio Engine**
  - 5 club tracks (*Deep House*, *Berlin Techno*, *Synthwave Club*, *UK Garage / 2-Step*, plus unlockable *After-Hours Drum & Bass*), real 32-band FFT + musical sections (`groove`, `breakdown`, `buildup`, `drop`), Ruby Room minimal-techno layer, stereo speaker panning, door-coupled muffling across all 7 zones, and procedural SFX.

## Controls

| Key | Action |
| --- | --- |
| `W A S D` | Move |
| `Shift` | Sprint |
| `Mouse` / `Arrows` | Look around |
| `E` | Interact (doors, bouncers, bars, NPCs, arcade, DMX console, DJ booth, coat check, storefronts) |
| `F` | Sip held cocktail (3 sips per drink) |
| `V` | Toggle Solo / Partner Dance |
| `X` | Provoke / Argue with nearby patron (escalates to brawl) |
| `C` | Throw 1st-person punch (zero-gore kinetic brawl) |
| `Space` (Hold) | Guard / Block incoming punches during combat (-70% composure loss) |
| `Tab` | Toggle 2-Floor Club Map & Zone Directory |
| `B` | Toggle Night Bucket List / Stamp Card |
| `G` | Toggle Club Shades Neon Visor (once picked up) |
| `T` | Switch DJ track |
| `M` | Mute / Unmute audio |
| `Q` | Toggle Bloom quality |
| `Esc` | Pause Menu (freezes simulation & exposes sensitivity, Invert-Y, Comfort Mode) / Dismiss modal |

### Touch controls (phones and tablets)

| Control | Action |
| --- | --- |
| Left thumb, anywhere on the left | Floating joystick: move. Push to the rim to sprint |
| Right thumb, drag anywhere on the right | Look around |
| **Use** (large button) | Interact. Lights up when something is in reach |
| **Hit** / **Argue** / **Dance** | Punch, provoke the nearest patron, toggle dancing |
| **Guard** (hold) | Block during an argument or brawl (only shown then) |
| **Sip** | Sip your drink (only shown while holding one) |
| **Map** / **❚❚** (top right) | Club map / pause menu |

The pause menu on touch devices adds **Touch Look Sensitivity** and a **Left-Handed** layout that mirrors the controls; both are remembered between visits. Controls stay clear of notches and home indicators.

## Getting Started

```bash
npm install
npm run dev
```

Build, test, and preview:

```bash
npm run build
npm test
npm run preview
```
