# VELVET PULSE — 3D First-Person Nightclub Simulation

A smooth 60 FPS web-based 3D first-person nightclub simulation built with **Vite + TypeScript + Three.js** and a 100% procedural **Web Audio API** club music & spatial acoustics engine (zero external asset downloads).

## Features

- **Lifelike Exterior City Boulevard & Traffic**
  - Wet reflective 2-lane asphalt boulevard with 6 varied moving 3D vehicles (headlight cones, brake lights, lane headway, red-light stopping, and pedestrian braking + car horn SFX).
  - Live cycling traffic lights with an interactive crosswalk button, opposite sidewalk storefronts (*Midnight Ramen*, *Vinyl Records*), strolling street pedestrians, red-carpet queue, entrance bouncer, and DSLR paparazzi.
- **Multi-Level Explorable Nightclub**
  - **Soundlock Vestibule & Functional Coatroom**: Check your coat with **Elena** for a numbered claim ticket, hanging jacket on the rack, Polaroid outfit reflection, and a +6% movement agility perk.
  - **Main Dance Floor & Walkable DJ Stage**: Custom GLSL LED tile dance floor, volumetric DMX moving-head spotlights, lasers, bass-thumping subwoofer cones, **DJ Nova**, illuminated front-corner stage staircases, and an interactive **CO2 Cryo Hype Cannon**.
  - **Main Bar & VIP Lounge**: 144+ instanced backlit liquor bottles, flair bartender **Rico**, 3-sip signature cocktails with visible liquid depletion, neon glowstick dispenser, VIP gate & bouncer, tufted booths, and celebrity guest **Lady Vance**.
  - **Level 2 Mezzanine & Sky Lounge**: Two symmetrical illuminated grand staircases climbing to the panoramic U-shaped balcony, **Sky Champagne Bar** with **Chloe**, and an interactive **Balcony DMX Light-Show Console** switching 4 live club lighting programs (*Neon Pulse*, *Cyber Strobe*, *Velvet Chill*, *Rave Overdrive*).
  - **Neon Arcade & Chill Lounge**: Playable retro neon arcade cabinets, jukebox, candlelit date booths, interactive **Photo Booth**, and **Julian**.
  - **The Ruby Room**: Underground crimson-grid techno vault with diagonal laser bars, interactive vinyl scratch booth, Vinyl DJ **Vex**, and **Aria**.
  - **Backstage Green Room & Overhauled Restrooms**: Artist sofa with **Kairo**, Hollywood vanity mirror, collectible Backstage Pass & Club Shades, bright restrooms with 3 detailed stalls & openable stall doors, porcelain toilets, hand dryer, and cold-water sink sober-up.
- **69 Autonomous NPCs with Non-Collision Physics**
  - Unobscured expressive faces, tailored nightlife wardrobes, zero-overlap Player ↔ NPC and NPC ↔ NPC collision separation + right-hand passing & anti-stuck recovery.
  - Multi-area autonomous activity brain circulating patrons across the street, coatroom, main floor, Level 2 Mezzanine, Arcade, Ruby Room, and Restrooms.
  - **Meet, Flirt, Share Drinks & Romance** 6 signature characters, **Solo/Partner Dancing (`V`)**, and occasional **Club Brawls** broken up by a sprinting Security Patrol Bouncer.
- **5 Night Costumes & 3D Paparazzi Polaroid Snapshots**
  - Selectable start-screen costumes (*Midnight Tux*, *Cyber Rave*, *Velvet Glamour*, *Street Icon*, *After-Hours Gold*) rendered onto an offscreen 3D Polaroid snapshot showing your exact carried items, drink sip level, coat ticket, and romance headline.
- **Progressive Intoxication (Drinks 3 → 10) & Dynamic Sobering**
  - GPU post-processing shader (euphoric warm glow → tipsy chromatic aberration & UV swim → sloshed double vision, camera roll, drift, and heavy eyelid blinks), dynamic alcohol wear-off over time (faster while dancing or splashing cold water in the restrooms), and a cinematic **10/10 Bouncer Removal & Force Game Over** sequence.
- **100% Procedural Web Audio Engine**
  - 3 switchable club tracks (*Deep House*, *Berlin Techno*, *Synthwave Club*) with real-time beat/spectrum analysis, 7 spatial acoustic zones, door-coupled muffling, intoxication audio modulation, and procedural SFX.

## Controls

| Key | Action |
| --- | --- |
| `W A S D` | Move |
| `Shift` | Sprint |
| `Mouse` / `Arrows` | Look around |
| `E` | Interact (doors, bouncers, bars, NPCs, arcade, DMX console, coat check, stalls) |
| `F` | Sip held cocktail (3 sips per drink) |
| `V` | Toggle Solo / Partner Dance |
| `T` | Switch DJ track |
| `M` | Mute / Unmute audio |
| `Q` | Toggle Bloom quality |
| `Esc` | Pause / Dismiss modal |

## Getting Started

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```
