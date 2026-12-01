import * as THREE from 'three';
import type { AABB, AudioReactiveState, Interactable, TextureLibrary } from '../types';
import type { SharedWorldResources } from './sharedMaterials';

export interface ClubRoomsBuildResult {
  group: THREE.Group;
  colliders: AABB[];
  interactables: Interactable[];
  setArcadeActive: (visible: boolean) => void;
  setRubyActive: (visible: boolean) => void;
  update: (dt: number, audio: AudioReactiveState, elapsed: number) => void;
}

function createRubyFloorMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uBeatPhase: { value: 0 },
      uScratchFlash: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBass;
      uniform float uBeatPhase;
      uniform float uScratchFlash;
      varying vec2 vUv;

      void main() {
        vec2 grid = vec2(10.0, 12.0);
        vec2 gUv = vUv * grid;
        vec2 cell = floor(gUv);
        vec2 local = fract(gUv);

        // Crisp dark smoked-glass grout lines
        float borderX = smoothstep(0.0, 0.08, local.x) * smoothstep(0.0, 0.08, 1.0 - local.x);
        float borderY = smoothstep(0.0, 0.08, local.y) * smoothstep(0.0, 0.08, 1.0 - local.y);
        float tileMask = borderX * borderY;

        vec2 center = (cell + 0.5) / grid - vec2(0.5);
        float dist = length(center);

        float ripple = 0.5 + 0.5 * sin(dist * 16.0 - uTime * 3.8);
        float pulse = pow(1.0 - uBeatPhase, 2.2) * (0.4 + uBass * 0.6);
        float checker = mod(cell.x + cell.y, 2.0);

        vec3 baseDark = vec3(0.08, 0.025, 0.035);
        vec3 rubyCol = mix(vec3(0.75, 0.06, 0.16), vec3(0.92, 0.36, 0.1), checker * 0.4 + ripple * 0.35);
        float intensity = 0.24 + ripple * 0.28 + pulse * 0.32 + uScratchFlash * 0.45;
        vec3 col = mix(vec3(0.04, 0.02, 0.025), baseDark + rubyCol * intensity, tileMask);

        // Clamp peak cleanly below harsh whiteout under bloom
        col = min(col, vec3(0.95, 0.42, 0.28));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function buildClubRooms(
  scene: THREE.Scene,
  textures: TextureLibrary,
  shared: SharedWorldResources
): ClubRoomsBuildResult {
  const tileTexture = shared.getTiledTexture;
  const group = new THREE.Group();
  group.name = 'club-themed-rooms';
  scene.add(group);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];

  // Shared PBR Materials (cleanly readable albedo, zero black crush!)
  const darkMetalMat = shared.materials.darkMetal;
  const brassMat = shared.materials.brass;
  const walnutMat = shared.materials.walnut;
  const ceilingMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.acousticPanel, 5, 5),
    color: 0x1c1a28,
    roughness: 0.86,
    metalness: 0.06,
  });

  // Balanced Neon Accent Materials (crisp color without blinding white bloom!)
  const tealNeonMat = new THREE.MeshStandardMaterial({
    color: 0x3ef4ff,
    emissive: new THREE.Color(0x00d8ee),
    emissiveIntensity: 0.95,
    roughness: 0.22,
  });
  const violetNeonMat = new THREE.MeshStandardMaterial({
    color: 0xc25eff,
    emissive: new THREE.Color(0x9830f0),
    emissiveIntensity: 0.92,
    roughness: 0.22,
  });
  const warmLanternMat = new THREE.MeshStandardMaterial({
    color: 0xffd79e,
    emissive: new THREE.Color(0xffa440),
    emissiveIntensity: 1.05,
    roughness: 0.24,
  });
  const rubyLaserMat = new THREE.MeshStandardMaterial({
    color: 0xff2a44,
    emissive: new THREE.Color(0xff1430),
    emissiveIntensity: 1.15,
    roughness: 0.18,
  });

  const addSign = (
    parent: THREE.Object3D,
    text: string,
    color: string,
    bg: string,
    x: number,
    y: number,
    z: number,
    rotY: number,
    width: number,
    height: number,
    emissiveIntensity = 0.98
  ): void => {
    const tex = textures.signTexture(text, color, bg, 512, 160);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity,
      roughness: 0.25,
    });
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = rotY;
    holder.add(new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, height + 0.08, 0.06), darkMetalMat));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    face.position.z = 0.036;
    holder.add(face);
    parent.add(holder);
  };

  // =========================================================================
  // ROOM 1: NEON ARCADE & CHILL LOUNGE (x = -25.0..-14.0, z = -6.8..+5.6, y = 3.5)
  //         Wide-open 1.70m Doorway at x = -14.0, z = +1.85..+3.55 (center z = 2.70)
  //         Spacious entry foyer & widened 11m room!
  // =========================================================================
  const arcade = new THREE.Group();
  arcade.name = 'neon-arcade-lounge';
  group.add(arcade);

  let arcadeTealLight!: THREE.PointLight;
  let arcadeWarmLight!: THREE.PointLight;

  {
    const floorMat = new THREE.MeshStandardMaterial({
      map: tileTexture(textures.wood, 6, 6),
      color: 0x3b2f45,
      roughness: 0.36,
      metalness: 0.1,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: tileTexture(textures.concrete, 7, 3),
      color: 0x26233d,
      roughness: 0.72,
      metalness: 0.1,
    });
    const roseVelvetMat = new THREE.MeshStandardMaterial({
      map: tileTexture(textures.velvet, 3, 2),
      color: 0x6e1b46,
      roughness: 0.76,
      metalness: 0.06,
    });

    // Floor & Ceiling (widened to x = -25.0..-14.0, center x = -19.5)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 12.8), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(-19.5, 0, -0.6);
    floor.receiveShadow = true;
    arcade.add(floor);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.24, 12.9), ceilingMat);
    ceiling.position.set(-19.5, 3.62, -0.6);
    arcade.add(ceiling);

    // Perimeter Walls (x = -25.0 west, z = -6.8 north trimmed to [-6.90, -6.78] — zero overlap with Restrooms southWall!)
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.7, 12.8), wallMat);
    westWall.position.set(-25.14, 1.85, -0.6);
    arcade.add(westWall);

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(11.4, 3.7, 0.12), wallMat);
    northWall.position.set(-19.5, 1.85, -6.84);
    arcade.add(northWall);

    const southWall = new THREE.Mesh(new THREE.BoxGeometry(11.4, 3.7, 0.32), wallMat);
    southWall.position.set(-19.5, 1.85, 5.74);
    arcade.add(southWall);

    // Subtle Ceiling Perimeter Neon Cove Strips
    const coveWest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 11.8), violetNeonMat);
    coveWest.position.set(-24.92, 3.38, -0.6);
    arcade.add(coveWest);
    const coveNorth = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.05, 0.05), tealNeonMat);
    coveNorth.position.set(-19.5, 3.38, -6.72);
    arcade.add(coveNorth);
    const coveSouth = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.05, 0.05), violetNeonMat);
    coveSouth.position.set(-19.5, 3.38, 5.52);
    arcade.add(coveSouth);

    // Neon Header Sign on North Wall above Arcade Row
    addSign(arcade, 'NEON ARCADE  ·  CHILL LOUNGE', '#00eeff', '#0b061a', -19.5, 2.75, -6.72, 0, 3.9, 0.52, 0.98);

    // 3 Retro Neon Arcade Cabinets along North Wall (z = -6.28, x = -21.2, -19.5, -17.8)
    // Shared geometries across all 3 cabinets; CRT screens pulled forward cleanly in front of z = +0.39!
    const cabinetSpecs: Array<{ x: number; title: string; accent: string; colorHex: number }> = [
      { x: -21.2, title: 'NEON BEAT', accent: '#ff3ce0', colorHex: 0xff2bd6 },
      { x: -19.5, title: 'SYNTH RUNNER', accent: '#00f0ff', colorHex: 0x00e5ff },
      { x: -17.8, title: 'PULSE DRIFT', accent: '#ffd046', colorHex: 0xffb824 },
    ];
    const cabBaseGeo = new THREE.BoxGeometry(0.84, 1.92, 0.78);
    const cabStripGeo = new THREE.BoxGeometry(0.02, 1.82, 0.03);
    const cabMarqueeGeo = new THREE.PlaneGeometry(0.76, 0.24);
    const cabBezelGeo = new THREE.BoxGeometry(0.74, 0.58, 0.06);
    const cabScreenGeo = new THREE.PlaneGeometry(0.66, 0.52);
    const cabDeckGeo = new THREE.BoxGeometry(0.84, 0.08, 0.34);
    const cabShaftGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.08, 8);
    const cabBallGeo = new THREE.SphereGeometry(0.026, 10, 8);
    const cabBtnGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.02, 10);

    for (const cab of cabinetSpecs) {
      const c = new THREE.Group();
      c.position.set(cab.x, 0, -6.28);

      const base = new THREE.Mesh(cabBaseGeo, darkMetalMat);
      base.position.y = 0.96;
      c.add(base);

      // Colored side-panel neon trim
      const trimMat = new THREE.MeshStandardMaterial({
        color: cab.colorHex,
        emissive: new THREE.Color(cab.colorHex),
        emissiveIntensity: 0.95,
        roughness: 0.22,
      });
      for (const sx of [-0.425, 0.425]) {
        const strip = new THREE.Mesh(cabStripGeo, trimMat);
        strip.position.set(sx, 0.96, 0.38);
        c.add(strip);
      }

      // Glowing Marquee Header
      const mTex = textures.signTexture(cab.title, cab.accent, '#090414', 512, 140);
      const mMat = new THREE.MeshStandardMaterial({
        map: mTex,
        emissiveMap: mTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 1.0,
        roughness: 0.24,
      });
      const marquee = new THREE.Mesh(cabMarqueeGeo, mMat);
      marquee.position.set(0, 1.76, 0.405);
      c.add(marquee);

      // Angled Glowing CRT Game Screen + Bezel positioned 100% forward of cabinet face (z = +0.39)
      const bezel = new THREE.Mesh(cabBezelGeo, darkMetalMat);
      bezel.position.set(0, 1.32, 0.425);
      bezel.rotation.x = -0.22;
      c.add(bezel);

      const crtTex = textures.signTexture('PRESS START', cab.accent, '#0c0824', 384, 320);
      const crtMat = new THREE.MeshStandardMaterial({
        map: crtTex,
        emissiveMap: crtTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.98,
        roughness: 0.16,
      });
      const screen = new THREE.Mesh(cabScreenGeo, crtMat);
      screen.position.set(0, 1.32, 0.465);
      screen.rotation.x = -0.22;
      c.add(screen);

      // Control Deck with Joystick Sphere & Arcade Pushbuttons
      const deck = new THREE.Mesh(cabDeckGeo, darkMetalMat);
      deck.position.set(0, 0.94, 0.5);
      c.add(deck);
      const stickShaft = new THREE.Mesh(cabShaftGeo, brassMat);
      stickShaft.position.set(-0.22, 1.01, 0.54);
      c.add(stickShaft);
      const stickBall = new THREE.Mesh(cabBallGeo, trimMat);
      stickBall.position.set(-0.22, 1.06, 0.54);
      c.add(stickBall);
      for (let b = 0; b < 3; b++) {
        const btn = new THREE.Mesh(cabBtnGeo, trimMat);
        btn.position.set(0.06 + b * 0.08, 0.99, 0.54);
        c.add(btn);
      }

      arcade.add(c);
    }

    // Interactive Retro Jukebox at (-15.5, 0, -6.15)
    {
      const jb = new THREE.Group();
      jb.position.set(-15.5, 0, -6.18);

      const jbBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.56, 0.64), walnutMat);
      jbBody.position.y = 0.78;
      jb.add(jbBody);

      const jbArch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.64, 18, 1, false, 0, Math.PI).rotateX(Math.PI / 2),
        walnutMat
      );
      jbArch.position.y = 1.56;
      jb.add(jbArch);

      const archNeon = new THREE.Mesh(
        new THREE.TorusGeometry(0.43, 0.024, 8, 22, Math.PI),
        warmLanternMat
      );
      archNeon.position.set(0, 1.54, 0.33);
      jb.add(archNeon);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.66, 0.04), brassMat);
      grille.position.set(0, 0.52, 0.32);
      jb.add(grille);

      const jbGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), tealNeonMat);
      jbGlass.position.set(0, 1.24, 0.33);
      jb.add(jbGlass);

      arcade.add(jb);
    }

    // Classic Club Photo Booth in South-West Corner (-23.8, 0, 4.0) — clear of z = 2.70 entry foyer!
    {
      const pb = new THREE.Group();
      pb.position.set(-23.8, 0, 4.0);

      // Matte-black retro shell (open on +X side with crimson velvet curtain!)
      const pbBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.28, 1.65), darkMetalMat);
      pbBack.position.set(-0.74, 1.14, 0);
      pb.add(pbBack);
      for (const sz of [-0.8, 0.8]) {
        const pbSide = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.28, 0.1), darkMetalMat);
        pbSide.position.set(0, 1.14, sz);
        pb.add(pbSide);
      }
      const pbRoof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 1.72), darkMetalMat);
      pbRoof.position.set(0, 2.32, 0);
      pb.add(pbRoof);

      // Draped crimson velvet privacy curtain across half the entrance
      const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.98, 0.78), roseVelvetMat);
      curtain.position.set(0.74, 1.14, -0.36);
      pb.add(curtain);

      // Inside stool & glowing flash strip
      const pbStool = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.52, 14), brassMat);
      pbStool.position.set(-0.22, 0.26, 0.1);
      pb.add(pbStool);
      const pbFlash = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.38, 0.32), warmLanternMat);
      pbFlash.position.set(-0.66, 1.38, 0.1);
      pb.add(pbFlash);

      addSign(pb, 'PHOTO BOOTH', '#ff4ce2', '#10041c', 0.78, 2.48, 0, Math.PI / 2, 1.5, 0.34, 1.0);
      arcade.add(pb);
    }

    // 2 Romantic Candlelit Velvet Date Booths along West Wall (x = -24.2, z = -2.6 and z = +0.8)
    const dbSeatGeo = new THREE.BoxGeometry(0.95, 0.44, 2.2);
    const dbBackGeo = new THREE.BoxGeometry(0.32, 1.05, 2.3);
    const dbTrimGeo = new THREE.BoxGeometry(0.04, 0.04, 2.26);
    const dbPedGeo = new THREE.CylinderGeometry(0.12, 0.18, 0.54, 12);
    const dbTopGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.045, 18);
    const dbLanternGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.16, 12);

    for (const bz of [-2.6, 0.8]) {
      const db = new THREE.Group();
      db.position.set(-24.2, 0, bz);

      const seat = new THREE.Mesh(dbSeatGeo, roseVelvetMat);
      seat.position.set(0.15, 0.22, 0);
      db.add(seat);
      const back = new THREE.Mesh(dbBackGeo, roseVelvetMat);
      back.position.set(-0.45, 0.54, 0);
      db.add(back);
      const trim = new THREE.Mesh(dbTrimGeo, brassMat);
      trim.position.set(-0.28, 1.06, 0);
      db.add(trim);

      // Low Cocktail Table + Glowing Warm Candle Lantern
      const tPed = new THREE.Mesh(dbPedGeo, darkMetalMat);
      tPed.position.set(1.25, 0.27, 0);
      db.add(tPed);
      const tTop = new THREE.Mesh(dbTopGeo, walnutMat);
      tTop.position.set(1.25, 0.56, 0);
      db.add(tTop);
      const lantern = new THREE.Mesh(dbLanternGeo, warmLanternMat);
      lantern.position.set(1.25, 0.66, 0);
      db.add(lantern);

      arcade.add(db);

      colliders.push(
        { id: `arcade-booth-${bz}`, minX: -24.95, maxX: -23.55, minZ: bz - 1.16, maxZ: bz + 1.16, minY: 0, maxY: 2.2, active: true },
        { id: `arcade-table-${bz}`, minX: -23.42, maxX: -22.48, minZ: bz - 0.48, maxZ: bz + 0.48, minY: 0, maxY: 1.6, active: true }
      );
    }

    // Warm Readable Localized Fill Lights (2 non-shadow PointLights!)
    arcadeTealLight = new THREE.PointLight(0x52e8ff, 16, 16, 1.45);
    arcadeTealLight.position.set(-19.5, 3.0, -3.5);
    arcade.add(arcadeTealLight);

    arcadeWarmLight = new THREE.PointLight(0xffb574, 16, 16, 1.45);
    arcadeWarmLight.position.set(-19.5, 3.0, 2.2);
    arcade.add(arcadeWarmLight);

    // Arcade Perimeter & Fixture Colliders (widened to x = -25.0..-14.0!)
    colliders.push(
      { id: 'arcade-west', minX: -25.35, maxX: -24.85, minZ: -7.0, maxZ: 5.9, minY: 0, maxY: 3.6, active: true },
      { id: 'arcade-north', minX: -25.35, maxX: -14.0, minZ: -7.1, maxZ: -6.65, minY: 0, maxY: 3.6, active: true },
      { id: 'arcade-south', minX: -25.35, maxX: -14.0, minZ: 5.45, maxZ: 5.95, minY: 0, maxY: 3.6, active: true },
      { id: 'arcade-cabinets', minX: -21.7, maxX: -17.3, minZ: -6.72, maxZ: -5.68, minY: 0, maxY: 2.4, active: true },
      { id: 'arcade-jukebox', minX: -16.02, maxX: -14.98, minZ: -6.62, maxZ: -5.74, minY: 0, maxY: 2.2, active: true },
      { id: 'arcade-photobooth', minX: -24.65, maxX: -23.02, minZ: 3.12, maxZ: 4.88, minY: 0, maxY: 2.6, active: true }
    );

    // Arcade Interactables
    const arcadeGames = ['NEON BEAT', 'SYNTH RUNNER', 'PULSE DRIFT'];
    let gameIdx = 0;
    interactables.push(
      {
        id: 'arcade-play',
        label: 'Play Neon Beat Arcade',
        position: new THREE.Vector3(-19.5, 1.3, -5.72),
        radius: 2.6,
        getLabel: () => `Play ${arcadeGames[gameIdx]} Arcade`,
        onInteract: (ctx) => {
          const cabinetName = arcadeGames[gameIdx];
          gameIdx = (gameIdx + 1) % arcadeGames.length;
          ctx.playSfx('arcade');
          ctx.markMilestone('arcade-play');
          ctx.openArcadeRhythm(cabinetName);
        },
      },
      {
        id: 'arcade-jukebox',
        label: 'Change Club Track on Jukebox',
        position: new THREE.Vector3(-15.5, 1.25, -5.68),
        radius: 2.4,
        onInteract: (ctx) => {
          const next = ctx.cycleTrack();
          ctx.playSfx('arcade');
          ctx.showToast(`Retro Jukebox: Queued up "${next}" across Velvet Pulse!`, 4400);
        },
      },
      {
        id: 'photo-booth',
        label: 'Snap 4-Frame Photo Booth Strip',
        position: new THREE.Vector3(-22.95, 1.3, 4.0),
        radius: 2.6,
        onInteract: (ctx) => {
          ctx.triggerPhotoBooth();
        },
      }
    );
  }

  // =========================================================================
  // ROOM 2: THE RUBY ROOM — UNDERGROUND TECHNO VAULT (x = +14..+25, z = -6.8..+5.6, y = 3.5)
  //         Wide-open 1.70m Doorway at x = +14.0, z = +1.85..+3.55 (center z = 2.70)
  //         NPCs: Aria at (18.5, 0, -1.0), Underground Vinyl DJ at (18.5, 0, -5.0)
  // =========================================================================
  const rubyFloorMat = createRubyFloorMaterial();
  const vinylPlatters: THREE.Object3D[] = [];
  let scratchFlash = 0;

  const ruby = new THREE.Group();
  ruby.name = 'the-ruby-room';
  group.add(ruby);

  let rubyCoreLight!: THREE.PointLight;
  let rubyAmberLight!: THREE.PointLight;

  {
    const rubyBrickMat = new THREE.MeshStandardMaterial({
      map: tileTexture(textures.brick, 6, 2.2),
      bumpMap: tileTexture(textures.brickBump, 6, 2.2),
      bumpScale: 0.045,
      color: 0x4b2430,
      roughness: 0.76,
      metalness: 0.08,
    });
    const rubySlateMat = new THREE.MeshStandardMaterial({
      map: tileTexture(textures.concrete, 6, 6),
      color: 0x2a1f28,
      roughness: 0.3,
      metalness: 0.16,
    });
    const crimsonVelvetMat = new THREE.MeshStandardMaterial({
      map: tileTexture(textures.velvet, 3, 2),
      color: 0x7c0e26,
      roughness: 0.78,
      metalness: 0.05,
    });

    // Floor & Ceiling (widened to x = +14.0..+25.0, center x = +19.5)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 12.8), rubySlateMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(19.5, 0, -0.6);
    floor.receiveShadow = true;
    ruby.add(floor);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.24, 12.9), ceilingMat);
    ceiling.position.set(19.5, 3.62, -0.6);
    ruby.add(ceiling);

    // Perimeter Walls (x = +25.0 east, z = -6.8 north, z = +5.6 south)
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.7, 12.8), rubyBrickMat);
    eastWall.position.set(25.14, 1.85, -0.6);
    ruby.add(eastWall);

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(11.4, 3.7, 0.32), rubyBrickMat);
    northWall.position.set(19.5, 1.85, -6.94);
    ruby.add(northWall);

    const southWall = new THREE.Mesh(new THREE.BoxGeometry(11.4, 3.7, 0.32), rubyBrickMat);
    southWall.position.set(19.5, 1.85, 5.74);
    ruby.add(southWall);

    // Industrial Vault Ceiling Ribs & Diagonal Overhead Red Laser Bars
    const rubyBeamGeo = new THREE.BoxGeometry(10.8, 0.22, 0.24);
    for (const rz of [-4.4, -1.6, 1.2, 4.0]) {
      const beam = new THREE.Mesh(rubyBeamGeo, darkMetalMat);
      beam.position.set(19.5, 3.38, rz);
      ruby.add(beam);
    }
    const rubyLaserBarGeo = new THREE.CylinderGeometry(0.018, 0.018, 9.6, 8).rotateZ(Math.PI / 2);
    for (let l = 0; l < 4; l++) {
      const lz = -3.8 + l * 1.9;
      const bar = new THREE.Mesh(rubyLaserBarGeo, rubyLaserMat);
      bar.position.set(19.5, 3.16, lz);
      bar.rotation.y = l % 2 === 0 ? 0.22 : -0.22;
      ruby.add(bar);
    }

    // Pulsing Crimson Grid Mini-Dancefloor (x = 16.5..22.5, z = -4.2..+1.8, y = 0.02 — spacious foyer at z = 2.70!)
    const danceFrame = new THREE.Mesh(new THREE.BoxGeometry(6.16, 0.024, 6.16), darkMetalMat);
    danceFrame.position.set(19.5, 0.008, -1.2);
    ruby.add(danceFrame);
    const dancePlane = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 6.0), rubyFloorMat);
    dancePlane.rotation.x = -Math.PI / 2;
    dancePlane.position.set(19.5, 0.022, -1.2);
    ruby.add(dancePlane);

    // Underground Vinyl Booth (front deck at z = -4.35, leaving z = -5.8..-4.75 open for Vinyl DJ NPC at (18.5, 0, -5.0)!)
    {
      const booth = new THREE.Group();
      booth.position.set(18.5, 0, -4.35);

      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.02, 0.62), darkMetalMat);
      desk.position.y = 0.51;
      booth.add(desk);

      const topSlab = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.06, 0.72), walnutMat);
      topSlab.position.y = 1.05;
      booth.add(topSlab);

      const frontGlow = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.04, 0.04), rubyLaserMat);
      frontGlow.position.set(0, 0.96, 0.32);
      booth.add(frontGlow);

      // Twin Spinning Vinyl Turntables + Center Mixer
      const vinylMat = new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: 0.22, metalness: 0.45 });
      for (const tx of [-0.68, 0.68]) {
        const ttBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.07, 0.44), darkMetalMat);
        ttBase.position.set(tx, 1.115, 0);
        booth.add(ttBase);

        const platter = new THREE.Group();
        platter.position.set(tx, 1.16, -0.02);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.014, 24), vinylMat);
        const label = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.018, 16), rubyLaserMat);
        const marker = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.018), brassMat);
        marker.position.x = 0.07;
        platter.add(disc, label, marker);
        booth.add(platter);
        vinylPlatters.push(platter);
      }
      const mixer = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.42), darkMetalMat);
      mixer.position.set(0, 1.12, 0);
      booth.add(mixer);

      ruby.add(booth);
    }

    // Glowing "THE RUBY ROOM" Neon Sign on North Brick Wall
    addSign(ruby, 'THE RUBY ROOM', '#ff3456', '#16040a', 19.5, 2.48, -6.72, 0, 3.4, 0.56, 1.05);

    // Towering Sub-Bass Speaker Cabinets in North Corners (shared geometries & cone mat)
    const spkCabGeo = new THREE.BoxGeometry(0.95, 2.15, 0.8);
    const spkConeGeo = new THREE.CylinderGeometry(0.32, 0.24, 0.08, 18).rotateX(Math.PI / 2);
    const spkConeMat = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.6, metalness: 0.3 });
    const spkRingGeo = new THREE.TorusGeometry(0.32, 0.016, 8, 20);
    for (const sx of [15.1, 23.7]) {
      const spk = new THREE.Group();
      spk.position.set(sx, 0, -5.85);
      spk.rotation.y = sx < 19.5 ? 0.35 : -0.35;
      const cab = new THREE.Mesh(spkCabGeo, darkMetalMat);
      cab.position.y = 1.075;
      spk.add(cab);
      for (const wy of [0.58, 1.48]) {
        const cone = new THREE.Mesh(spkConeGeo, spkConeMat);
        cone.position.set(0, wy, 0.38);
        spk.add(cone);
        const ring = new THREE.Mesh(spkRingGeo, rubyLaserMat);
        ring.position.set(0, wy, 0.42);
        spk.add(ring);
      }
      ruby.add(spk);
    }

    // Velvet Bench Seating along East Wall (x = 24.42, z = -3.4..+2.2)
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.44, 5.4), crimsonVelvetMat);
    benchSeat.position.set(24.42, 0.22, -0.6);
    ruby.add(benchSeat);
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.96, 5.45), crimsonVelvetMat);
    benchBack.position.set(24.84, 0.5, -0.6);
    ruby.add(benchBack);

    // Warm Readable Crimson & Amber Bounce Lights (2 non-shadow PointLights!)
    rubyCoreLight = new THREE.PointLight(0xff4c66, 17, 17, 1.45);
    rubyCoreLight.position.set(19.5, 3.05, -2.0);
    ruby.add(rubyCoreLight);

    rubyAmberLight = new THREE.PointLight(0xffa652, 15, 16, 1.45);
    rubyAmberLight.position.set(19.5, 3.0, 2.6);
    ruby.add(rubyAmberLight);

    // Ruby Room Colliders (widened to x = +14.0..+25.0!)
    colliders.push(
      { id: 'ruby-east', minX: 24.85, maxX: 25.35, minZ: -7.0, maxZ: 5.9, minY: 0, maxY: 3.6, active: true },
      { id: 'ruby-north', minX: 14.0, maxX: 25.35, minZ: -7.1, maxZ: -6.65, minY: 0, maxY: 3.6, active: true },
      { id: 'ruby-south', minX: 14.0, maxX: 25.35, minZ: 5.45, maxZ: 5.95, minY: 0, maxY: 3.6, active: true },
      { id: 'ruby-dj-desk', minX: 17.18, maxX: 19.82, minZ: -4.74, maxZ: -3.96, minY: 0, maxY: 2.2, active: true },
      { id: 'ruby-spk-l', minX: 14.55, maxX: 15.65, minZ: -6.4, maxZ: -5.3, minY: 0, maxY: 2.5, active: true },
      { id: 'ruby-spk-r', minX: 23.15, maxX: 24.25, minZ: -6.4, maxZ: -5.3, minY: 0, maxY: 2.5, active: true },
      { id: 'ruby-bench', minX: 24.0, maxX: 24.95, minZ: -3.35, maxZ: 2.15, minY: 0, maxY: 1.6, active: true }
    );

    interactables.push({
      id: 'ruby-scratch',
      label: 'Drop Vinyl Scratch FX',
      position: new THREE.Vector3(18.5, 1.25, -4.15),
      radius: 2.7,
      onInteract: (ctx) => {
        scratchFlash = 1.0;
        ctx.playSfx('scratch');
        ctx.markMilestone('ruby-scratch');
        ctx.showToast(
          'Ruby Room Decks: WICKA-WICKA! Dropped a crisp vinyl backspin across the vault!',
          4400
        );
      },
    });
  }

  let rubyVisible = true;
  let arcadeVisible = true;

  const setArcadeActive = (visible: boolean): void => {
    arcadeVisible = visible;
    arcade.visible = visible;
    arcadeTealLight.visible = visible;
    arcadeTealLight.intensity = visible ? 16 : 0;
    arcadeWarmLight.visible = visible;
    arcadeWarmLight.intensity = visible ? 16 : 0;
  };

  const setRubyActive = (visible: boolean): void => {
    rubyVisible = visible;
    ruby.visible = visible;
    rubyCoreLight.visible = visible;
    rubyCoreLight.intensity = visible ? 17 : 0;
    rubyAmberLight.visible = visible;
    rubyAmberLight.intensity = visible ? 15 : 0;
  };

  const update = (dt: number, audio: AudioReactiveState, elapsed: number): void => {
    scratchFlash = Math.max(0, scratchFlash - dt * 1.4);

    if (rubyVisible) {
      rubyFloorMat.uniforms.uTime.value = elapsed;
      rubyFloorMat.uniforms.uBass.value = audio.bass;
      rubyFloorMat.uniforms.uBeatPhase.value = audio.beatPhase;
      rubyFloorMat.uniforms.uScratchFlash.value = scratchFlash;

      const spinRate = 2.6 + scratchFlash * 10.0;
      for (let i = 0; i < vinylPlatters.length; i++) {
        vinylPlatters[i].rotation.y -= dt * spinRate * (i === 0 ? 1 : -1);
      }

      rubyLaserMat.emissiveIntensity = 0.95 + audio.bass * 0.4 + scratchFlash * 1.1;
    }

    if (arcadeVisible) {
      tealNeonMat.emissiveIntensity = 0.88 + audio.mid * 0.25;
      violetNeonMat.emissiveIntensity = 0.86 + audio.bass * 0.22;
    }
  };

  return { group, colliders, interactables, setArcadeActive, setRubyActive, update };
}
