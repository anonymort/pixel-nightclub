import * as THREE from 'three';
import type { AABB, AudioReactiveState, Interactable, TextureLibrary } from '../types';

export interface DjBoothResult {
  colliders: AABB[];
  interactables: Interactable[];
  speakerPositions: THREE.Vector3[];
  triggerHypeBurst: () => void;
  getHypeFactor: () => number;
  update: (dt: number, audio: AudioReactiveState, elapsed: number) => void;
}

interface TrackPalette {
  primary: string;
  secondary: string;
  accent: string;
  bgTop: string;
  bgBot: string;
  primaryHex: number;
  secondaryHex: number;
  accentHex: number;
}

const TRACK_PALETTES: TrackPalette[] = [
  // 0: Velvet Pulse — Deep House
  {
    primary: '#ff2e97',
    secondary: '#00e5ff',
    accent: '#ffaa33',
    bgTop: '#160426',
    bgBot: '#05020d',
    primaryHex: 0xff2e97,
    secondaryHex: 0x00e5ff,
    accentHex: 0xffaa33,
  },
  // 1: Subzero — Berlin Techno
  {
    primary: '#00f0ff',
    secondary: '#ff1744',
    accent: '#a8e6ff',
    bgTop: '#031222',
    bgBot: '#040509',
    primaryHex: 0x00f0ff,
    secondaryHex: 0xff1744,
    accentHex: 0xa8e6ff,
  },
  // 2: Neon Mirage — Synthwave Club
  {
    primary: '#ff2a85',
    secondary: '#a033ff',
    accent: '#00ffd5',
    bgTop: '#1b0630',
    bgBot: '#0c0314',
    primaryHex: 0xff2a85,
    secondaryHex: 0xa033ff,
    accentHex: 0x00ffd5,
  },
];

// Reusable scratch objects (zero per-frame allocations)
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _targetA = new THREE.Color();
const _targetB = new THREE.Color();
const _colorAccent = new THREE.Color();
const _targetAccent = new THREE.Color();

function createLedFasciaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBass: { value: 0.3 },
      uMid: { value: 0.2 },
      uHigh: { value: 0.2 },
      uBeatPhase: { value: 0 },
      uDrop: { value: 0 },
      uColorA: { value: new THREE.Color(0xff2e97) },
      uColorB: { value: new THREE.Color(0x00e5ff) },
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
      uniform float uMid;
      uniform float uHigh;
      uniform float uBeatPhase;
      uniform float uDrop;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;

      void main() {
        // Horizontal LED bar grid (24 columns x 10 rows)
        vec2 grid = vec2(24.0, 10.0);
        vec2 cell = floor(vUv * grid);
        vec2 f = fract(vUv * grid);

        // Dark housing between LED pixels
        float mask = smoothstep(0.08, 0.18, f.x) * smoothstep(0.92, 0.82, f.x)
                   * smoothstep(0.10, 0.22, f.y) * smoothstep(0.90, 0.78, f.y);

        // Mirrored EQ height from center
        float normX = abs((cell.x + 0.5) / grid.x - 0.5) * 2.0;
        float wave = 0.5 + 0.5 * sin(normX * 7.0 - uTime * 4.5 + uBeatPhase * 6.2831);
        float bassWeight = (1.0 - normX) * uBass;
        float midWeight = (1.0 - abs(normX - 0.5) * 2.0) * uMid;
        float highWeight = normX * uHigh;
        float barHeight = clamp(0.18 + bassWeight * 0.75 + midWeight * 0.45 + highWeight * 0.35 + wave * 0.18, 0.08, 1.0);

        float rowNorm = (cell.y + 0.5) / grid.y;
        float lit = step(rowNorm, barHeight);

        // Subtle scanline pulse sweeping across desk
        float sweep = exp(-pow((vUv.x - fract(uTime * 0.35)) * 7.0, 2.0));
        float beatFlash = pow(max(0.0, 1.0 - uBeatPhase * 2.5), 2.0);

        vec3 barCol = mix(uColorA, uColorB, rowNorm * 0.75 + normX * 0.25);
        if (uDrop > 0.5) {
          barCol = mix(barCol, vec3(1.0, 0.94, 1.0), beatFlash * 0.20);
        }

        vec3 baseBg = vec3(0.025, 0.02, 0.045);
        vec3 led = barCol * (0.20 + lit * (0.86 + beatFlash * 0.32) + sweep * 0.32);
        vec3 finalCol = mix(baseBg, led, mask);

        // Sleek top/bottom trim line (rich color without white bloom blowout)
        float edgeGlow = smoothstep(0.06, 0.0, vUv.y) + smoothstep(0.94, 1.0, vUv.y);
        finalCol += mix(uColorB, uColorA, vUv.x) * edgeGlow * (0.38 + uBass * 0.32);

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

function createCdjScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#060a14';
  ctx.fillRect(0, 0, 256, 128);

  // Header bar
  ctx.fillStyle = '#0e1d36';
  ctx.fillRect(0, 0, 256, 24);
  ctx.fillStyle = '#00e5ff';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('DECK SYNC  124.0 BPM', 10, 16);

  // Waveform bars
  for (let i = 0; i < 64; i++) {
    const h = 14 + Math.abs(Math.sin(i * 0.35) * Math.cos(i * 0.17)) * 42;
    const x = 6 + i * 3.8;
    ctx.fillStyle = i < 32 ? '#00e5ff' : '#ff2e97';
    ctx.fillRect(x, 72 - h * 0.5, 2.5, h);
  }
  // Playhead
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(128, 30, 2, 82);

  // Bottom timecode
  ctx.fillStyle = '#a0c8ff';
  ctx.font = '11px monospace';
  ctx.fillText('02:14.8  -03:45.2   KEY 8A', 10, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLaptopScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070912';
  ctx.fillRect(0, 0, 256, 160);

  // Top software header
  ctx.fillStyle = '#14192d';
  ctx.fillRect(0, 0, 256, 20);
  ctx.fillStyle = '#ff2e97';
  ctx.font = 'bold 11px monospace';
  ctx.fillText('VELVET DJ PRO', 8, 14);
  ctx.fillStyle = '#00e5ff';
  ctx.fillText('MASTER 124 BPM', 152, 14);

  // Dual stacked waveforms
  for (let lane = 0; lane < 2; lane++) {
    const cy = lane === 0 ? 44 : 82;
    ctx.fillStyle = '#0d1222';
    ctx.fillRect(8, cy - 14, 240, 28);
    for (let i = 0; i < 80; i++) {
      const amp = 4 + Math.abs(Math.sin(i * 0.4 + lane * 2.1) * Math.cos(i * 0.13)) * 20;
      ctx.fillStyle = lane === 0 ? '#00e5ff' : '#ff3ca6';
      ctx.fillRect(10 + i * 2.95, cy - amp * 0.5, 2, amp);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(128, cy - 14, 1.5, 28);
  }

  // Playlist rows
  const tracks = ['01 VELVET PULSE  124', '02 SUBZERO       132', '03 NEON MIRAGE   118'];
  ctx.font = '10px monospace';
  tracks.forEach((t, idx) => {
    const y = 114 + idx * 16;
    ctx.fillStyle = idx === 0 ? '#241438' : '#0b0e19';
    ctx.fillRect(8, y - 10, 240, 14);
    ctx.fillStyle = idx === 0 ? '#ff69c2' : '#7e8da8';
    ctx.fillText(t, 14, y);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGrilleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#15171c';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#050608';
  const step = 8;
  for (let y = 0; y < 128; y += step) {
    for (let x = 0; x < 128; x += step) {
      const ox = (y / step) % 2 === 0 ? 0 : step * 0.5;
      ctx.beginPath();
      ctx.arc(x + ox, y + 3, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildDjBooth(scene: THREE.Scene, textures: TextureLibrary): DjBoothResult {
  const root = new THREE.Group();
  root.name = 'DJBoothAndStage';
  scene.add(root);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];

  // Shared materials
  const stageTopMat = new THREE.MeshStandardMaterial({
    map: textures.concrete,
    color: 0x262834,
    roughness: 0.45,
    metalness: 0.25,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    map: textures.metal,
    color: 0x1c1e26,
    roughness: 0.35,
    metalness: 0.82,
  });
  const brushedMetalMat = new THREE.MeshStandardMaterial({
    map: textures.metal,
    color: 0x5c6475,
    roughness: 0.28,
    metalness: 0.88,
  });
  const boothWoodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    color: 0x2a1f24,
    roughness: 0.5,
    metalness: 0.15,
  });
  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x111217,
    roughness: 0.6,
    metalness: 0.25,
  });
  const speakerCabinetMat = new THREE.MeshStandardMaterial({
    map: textures.concrete,
    color: 0x14151b,
    roughness: 0.72,
    metalness: 0.18,
  });
  const grilleTex = createGrilleTexture();
  const speakerGrilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    color: 0x2b2e38,
    roughness: 0.55,
    metalness: 0.65,
  });
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c24,
    roughness: 0.42,
    metalness: 0.3,
  });
  const coneSurroundMat = new THREE.MeshStandardMaterial({
    color: 0x0c0d11,
    roughness: 0.85,
    metalness: 0.05,
  });

  // Reactive neon trim materials (richly saturated under V6 selective bloom)
  const stageNeonPrimaryMat = new THREE.MeshStandardMaterial({
    color: 0xff2e97,
    emissive: 0xff2e97,
    emissiveIntensity: 1.25,
    roughness: 0.22,
    metalness: 0.1,
  });
  const stageNeonSecondaryMat = new THREE.MeshStandardMaterial({
    color: 0x00e5ff,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.2,
    roughness: 0.22,
    metalness: 0.1,
  });

  // =========================================================================
  // 1. RAISED STAGE PLATFORM (x: -5.5..+5.5, z: -15.5..-9.5, top y = 1.1)
  // =========================================================================
  const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(11.0, 1.1, 6.0), stageTopMat);
  stageDeck.position.set(0, 0.55, -12.5);
  stageDeck.receiveShadow = true;
  root.add(stageDeck);

  // Dark metallic front lip trim spanning center riser between the two front staircases (x = -3.5..+3.5)
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(7.04, 0.12, 0.14), darkMetalMat);
  frontLip.position.set(0, 1.05, -9.48);
  root.add(frontLip);

  // Recessed kickplate accent along center front riser
  const frontKickplate = new THREE.Mesh(new THREE.BoxGeometry(6.94, 0.14, 0.06), darkMetalMat);
  frontKickplate.position.set(0, 0.07, -9.48);
  root.add(frontKickplate);

  // Glowing neon edge strips along center front riser & full side edges
  const frontNeonTop = new THREE.Mesh(new THREE.BoxGeometry(6.98, 0.045, 0.045), stageNeonPrimaryMat);
  frontNeonTop.position.set(0, 1.06, -9.41);
  root.add(frontNeonTop);

  const frontNeonBot = new THREE.Mesh(new THREE.BoxGeometry(6.98, 0.035, 0.035), stageNeonSecondaryMat);
  frontNeonBot.position.set(0, 0.09, -9.44);
  root.add(frontNeonBot);

  // Full side top edge neon strips (x = ±5.51, z = -15.5..-9.5)
  for (const side of [-1, 1]) {
    const sideStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 5.96), stageNeonSecondaryMat);
    sideStrip.position.set(side * 5.51, 1.07, -12.5);
    root.add(sideStrip);
  }

  // Front-Corner Wide Illuminated Staircases directly facing the dance floor:
  // Front-Left:  x = -5.5..-3.5, z = -9.5..-7.7 (6 steps rising y = 0 -> 1.1)
  // Front-Right: x = +3.5..+5.5, z = -9.5..-7.7 (6 steps rising y = 0 -> 1.1)
  const numSteps = 6;
  const stairWidth = 2.0; // X span (2.0m wide)
  const stairTotalRun = 1.8; // Z span (-9.5..-7.7)
  const stepRise = 1.1 / numSteps;
  const stepRun = stairTotalRun / numSteps; // 0.30m tread

  const railPostGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.94, 10);
  const railSpanZ = 1.7;
  const railSpanY = 1.06;
  const railLen = Math.hypot(railSpanZ, railSpanY);
  const railBarGeo = new THREE.CylinderGeometry(0.02, 0.02, railLen, 10);
  const railPitch = -Math.atan2(railSpanZ, railSpanY);
  const postCapGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.03, 10);

  for (const side of [-1, 1]) {
    const stairCenterX = side * 4.5; // -4.5 (left) and +4.5 (right)

    for (let i = 0; i < numSteps; i++) {
      const h = (i + 1) * stepRise;
      // i=0 is bottom step closest to dance floor (front edge z = -7.7), i=5 meets stage at z = -9.5
      const frontZ = -7.7 - i * stepRun;
      const centerZ = frontZ - stepRun * 0.5;

      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(stairWidth, h, stepRun + 0.015),
        stageTopMat
      );
      stepMesh.position.set(stairCenterX, h * 0.5, centerZ);
      stepMesh.receiveShadow = true;
      root.add(stepMesh);

      // Crisp illuminated LED step-nosing strip along every tread edge
      const nosingMat = i === numSteps - 1 ? stageNeonPrimaryMat : stageNeonSecondaryMat;
      const nosing = new THREE.Mesh(
        new THREE.BoxGeometry(stairWidth - 0.12, 0.026, 0.028),
        nosingMat
      );
      nosing.position.set(stairCenterX, h - 0.015, frontZ + 0.01);
      root.add(nosing);
    }

    // Sleek brushed-metal side handrails flanking each staircase (wide 1.88m clear passage)
    const railXs = [stairCenterX - 0.96, stairCenterX + 0.96];
    for (const rx of railXs) {
      const postLow = new THREE.Mesh(railPostGeo, brushedMetalMat);
      postLow.position.set(rx, 0.47, -7.75);
      root.add(postLow);

      const postCap = new THREE.Mesh(postCapGeo, stageNeonSecondaryMat);
      postCap.position.set(rx, 0.955, -7.75);
      root.add(postCap);

      const postHigh = new THREE.Mesh(railPostGeo, brushedMetalMat);
      postHigh.position.set(rx, 1.1 + 0.45, -9.45);
      root.add(postHigh);

      const rail = new THREE.Mesh(railBarGeo, brushedMetalMat);
      rail.position.set(rx, 1.47, -8.6);
      rail.rotation.x = railPitch;
      root.add(rail);
    }
  }

  // Split front stage riser collider: ONLY blocks the center riser (x = -3.45..+3.45),
  // leaving both front-corner staircases (x = -5.5..-3.5 and x = +3.5..+5.5) 100% unobstructed!
  colliders.push({
    minX: -3.45,
    maxX: 3.45,
    minZ: -9.6,
    maxZ: -9.3,
    minY: 0,
    maxY: 1.08,
    id: 'dj-stage-front-riser',
  });

  // =========================================================================
  // 2. DJ BOOTH DESK (centered at 0, 1.1, -11.4; W=3.4, D=1.0, H=1.05, top=2.15)
  // =========================================================================
  const deskGroup = new THREE.Group();
  deskGroup.position.set(0, 1.1, -11.4);
  root.add(deskGroup);

  // Main structural cabinet recessed slightly behind front fascia
  const deskBody = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.98, 0.86), boothWoodMat);
  deskBody.position.set(0, 0.49, -0.04);
  deskGroup.add(deskBody);

  // Brushed metal top countertop (y = 1.05 local => y = 2.15 world)
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.07, 1.02), darkMetalMat);
  deskTop.position.set(0, 1.015, 0);
  deskGroup.add(deskTop);

  // Angled / curved faceted front illuminated LED fascia panel (3 angled segments)
  const fasciaMat = createLedFasciaMaterial();
  const centerFascia = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 0.88), fasciaMat);
  centerFascia.position.set(0, 0.51, 0.46);
  centerFascia.rotation.x = -0.07;
  deskGroup.add(centerFascia);

  for (const side of [-1, 1]) {
    const wingFascia = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.88), fasciaMat);
    wingFascia.position.set(side * 1.37, 0.51, 0.36);
    wingFascia.rotation.y = side * 0.34;
    wingFascia.rotation.x = -0.06;
    deskGroup.add(wingFascia);

    // Metallic vertical corner trim post
    const cheekTrim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.02, 0.96), brushedMetalMat);
    cheekTrim.position.set(side * 1.67, 0.51, -0.01);
    deskGroup.add(cheekTrim);
  }

  // Glowing rim bar under front countertop overhang
  const deskLipGlow = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.025, 0.03), stageNeonSecondaryMat);
  deskLipGlow.position.set(0, 0.97, 0.51);
  deskGroup.add(deskLipGlow);

  colliders.push({
    minX: -1.75,
    maxX: 1.75,
    minZ: -11.95,
    maxZ: -10.85,
    minY: 1.0,
    maxY: 2.3,
    id: 'dj-desk',
  });

  // =========================================================================
  // 3. DETAILED DJ EQUIPMENT (on top of desk, y = 2.15 world => local y = 1.05)
  // =========================================================================
  const equipGroup = new THREE.Group();
  equipGroup.position.set(0, 1.05, 0);
  deskGroup.add(equipGroup);

  const cdjScreenTex = createCdjScreenTexture();
  const cdjScreenMat = new THREE.MeshBasicMaterial({ map: cdjScreenTex, toneMapped: false });

  const jogWheelPivots: THREE.Group[] = [];
  const cuePadMats: THREE.MeshBasicMaterial[] = [];

  const padColors = [0x00e5ff, 0xff2e97, 0x00ff88, 0xffaa00, 0xa033ff, 0x00e5ff, 0xff2e97, 0x00ff88];

  // Two CDJ Decks at x = -0.85 and x = +0.85
  for (const xPos of [-0.85, 0.85]) {
    const cdj = new THREE.Group();
    cdj.position.set(xPos, 0, 0.02);
    equipGroup.add(cdj);

    // Chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.075, 0.44), matteBlackMat);
    chassis.position.set(0, 0.0375, 0);
    cdj.add(chassis);

    // Subtle metallic face bezel
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.008, 0.42), darkMetalMat);
    face.position.set(0, 0.077, 0);
    cdj.add(face);

    // Circular Spinning Jog Wheel
    const jogPivot = new THREE.Group();
    jogPivot.position.set(-0.02, 0.088, 0.03);
    cdj.add(jogPivot);
    jogWheelPivots.push(jogPivot);

    const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.112, 0.026, 28), brushedMetalMat);
    jogPivot.add(platter);

    const platterTop = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.028, 24), matteBlackMat);
    jogPivot.add(platterTop);

    // Glowing jog ring
    const jogRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.095, 0.006, 8, 32),
      stageNeonSecondaryMat
    );
    jogRing.rotation.x = Math.PI * 0.5;
    jogRing.position.y = 0.014;
    jogPivot.add(jogRing);

    // Center glowing spinning marker wedge (so rotation is clearly visible)
    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.006, 0.072),
      stageNeonPrimaryMat
    );
    marker.position.set(0, 0.016, -0.04);
    jogPivot.add(marker);

    // Mini angled waveform screen at back of CDJ (facing DJ at -Z, also visible from front)
    const screenHousing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.025), matteBlackMat);
    screenHousing.position.set(0, 0.11, -0.15);
    screenHousing.rotation.x = 0.42;
    cdj.add(screenHousing);

    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.075), cdjScreenMat);
    screenMesh.position.set(0, 0.115, -0.135);
    screenMesh.rotation.x = -0.35;
    cdj.add(screenMesh);

    // Also add screen on DJ-facing side
    const screenBack = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.075), cdjScreenMat);
    screenBack.position.set(0, 0.115, -0.165);
    screenBack.rotation.y = Math.PI;
    screenBack.rotation.x = -0.35;
    cdj.add(screenBack);

    // 8 RGB performance cue pads (4x2 row near front/side of deck)
    for (let p = 0; p < 8; p++) {
      const col = p % 4;
      const row = Math.floor(p / 4);
      const padMat = new THREE.MeshBasicMaterial({
        color: padColors[p],
        toneMapped: false,
      });
      cuePadMats.push(padMat);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.012, 0.024), padMat);
      pad.position.set(-0.09 + col * 0.052, 0.085, 0.155 + row * 0.032);
      cdj.add(pad);
    }

    // Pitch slider track & fader cap on right side
    const pitchTrack = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.14), matteBlackMat);
    pitchTrack.position.set(0.135, 0.083, 0.02);
    cdj.add(pitchTrack);

    const pitchCap = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.018, 0.02), brushedMetalMat);
    pitchCap.position.set(0.135, 0.092, 0.01);
    cdj.add(pitchCap);

    // Glowing Play (green) & Cue (amber) transport buttons
    const playBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.01, 14),
      new THREE.MeshBasicMaterial({ color: 0x00ff66, toneMapped: false })
    );
    playBtn.position.set(-0.13, 0.085, 0.175);
    cdj.add(playBtn);

    const cueBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.01, 14),
      new THREE.MeshBasicMaterial({ color: 0xffaa00, toneMapped: false })
    );
    cueBtn.position.set(-0.13, 0.085, 0.135);
    cdj.add(cueBtn);
  }

  // Center 4-Channel DJ Mixer (x = 0)
  const mixer = new THREE.Group();
  mixer.position.set(0, 0, 0.02);
  equipGroup.add(mixer);

  const mixerBody = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.082, 0.44), matteBlackMat);
  mixerBody.position.set(0, 0.041, 0);
  mixer.add(mixerBody);

  // 4 Channel strips: EQ knobs + vertical faders
  const knobGeo = new THREE.CylinderGeometry(0.011, 0.013, 0.018, 10);
  const faderCapGeo = new THREE.BoxGeometry(0.022, 0.016, 0.014);
  for (let ch = 0; ch < 4; ch++) {
    const cx = -0.135 + ch * 0.09;
    // 4 vertical EQ/Filter knobs per channel
    for (let k = 0; k < 4; k++) {
      const knob = new THREE.Mesh(knobGeo, k === 3 ? brushedMetalMat : darkMetalMat);
      knob.position.set(cx, 0.091, -0.15 + k * 0.042);
      mixer.add(knob);
    }
    // Channel fader slot & cap
    const faderCap = new THREE.Mesh(faderCapGeo, brushedMetalMat);
    faderCap.position.set(cx, 0.09, 0.08 + (ch % 2 === 0 ? -0.02 : 0.02));
    mixer.add(faderCap);
  }
  // Crossfader
  const crossfader = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.024), brushedMetalMat);
  crossfader.position.set(0, 0.09, 0.175);
  mixer.add(crossfader);

  // Glowing Animated LED VU Meter Bars (6 columns × 7 segments = 42 crisp LEDs)
  interface VuColumn {
    segments: THREE.Mesh[];
    band: 'bass' | 'mid' | 'high' | 'energy';
    phaseOffset: number;
  }
  const vuColumns: VuColumn[] = [];
  const vuSegGeo = new THREE.BoxGeometry(0.016, 0.008, 0.012);
  const vuGreenMat = new THREE.MeshBasicMaterial({ color: 0x00ff66, toneMapped: false });
  const vuAmberMat = new THREE.MeshBasicMaterial({ color: 0xffbb00, toneMapped: false });
  const vuRedMat = new THREE.MeshBasicMaterial({ color: 0xff2244, toneMapped: false });
  const vuOffMat = new THREE.MeshBasicMaterial({ color: 0x12151e });

  const vuXPositions = [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15];
  const vuBands: Array<'bass' | 'mid' | 'high' | 'energy'> = [
    'bass',
    'mid',
    'energy',
    'energy',
    'mid',
    'high',
  ];

  for (let c = 0; c < vuXPositions.length; c++) {
    const segs: THREE.Mesh[] = [];
    for (let s = 0; s < 7; s++) {
      const seg = new THREE.Mesh(vuSegGeo, vuOffMat);
      // Positioned neatly along the upper-center bridge of the mixer
      seg.position.set(vuXPositions[c], 0.086, 0.03 - s * 0.021);
      mixer.add(seg);
      segs.push(seg);
    }
    vuColumns.push({ segments: segs, band: vuBands[c], phaseOffset: c * 0.7 });
  }

  // Angled Laptop Stand + Glowing DJ Laptop (x = -1.36, z = -0.05)
  const laptopGroup = new THREE.Group();
  laptopGroup.position.set(-1.35, 0, -0.05);
  laptopGroup.rotation.y = 0.42;
  equipGroup.add(laptopGroup);

  const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.24), brushedMetalMat);
  standBase.position.set(0, 0.007, 0);
  laptopGroup.add(standBase);

  const standArm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.03), brushedMetalMat);
  standArm.position.set(0, 0.12, -0.07);
  standArm.rotation.x = 0.22;
  laptopGroup.add(standArm);

  const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.22), brushedMetalMat);
  laptopBase.position.set(0, 0.23, 0);
  laptopBase.rotation.x = 0.18;
  laptopGroup.add(laptopBase);

  const laptopLid = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.21, 0.01), darkMetalMat);
  laptopLid.position.set(0, 0.34, -0.105);
  laptopLid.rotation.x = -0.16;
  laptopGroup.add(laptopLid);

  const laptopTex = createLaptopScreenTexture();
  const laptopScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.295, 0.185),
    new THREE.MeshBasicMaterial({ map: laptopTex, toneMapped: false })
  );
  laptopScreen.position.set(0, 0.34, -0.098);
  laptopScreen.rotation.x = -0.16;
  laptopGroup.add(laptopScreen);

  // Booth Monitor Speakers on left & right corners of desk
  for (const side of [-1, 1]) {
    const mon = new THREE.Group();
    mon.position.set(side * 1.54, 0, 0.08);
    mon.rotation.y = side * -0.58; // angled inward toward DJ
    equipGroup.add(mon);

    const monStand = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.22, 10), darkMetalMat);
    monStand.position.set(0, 0.11, 0);
    mon.add(monStand);

    const monBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), matteBlackMat);
    monBox.position.set(0, 0.36, 0);
    monBox.rotation.x = -0.14;
    mon.add(monBox);

    // Woofer & tweeter facing DJ (-Z in mon local? Wait: rotation.y angles local -Z toward DJ)
    const monWoofer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.055, 0.018, 16),
      new THREE.MeshStandardMaterial({ color: 0xd4a428, roughness: 0.45, metalness: 0.2 })
    );
    monWoofer.rotation.x = Math.PI * 0.5 - 0.14;
    monWoofer.position.set(0, 0.31, -0.122);
    mon.add(monWoofer);

    const monTweeter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.016, 12),
      brushedMetalMat
    );
    monTweeter.rotation.x = Math.PI * 0.5 - 0.14;
    monTweeter.position.set(0, 0.44, -0.105);
    mon.add(monTweeter);

    const monLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.008, 0.008),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false })
    );
    monLed.position.set(0, 0.48, -0.102);
    mon.add(monLed);
  }

  // DJ Headphones resting on right side of desk
  const hpGroup = new THREE.Group();
  hpGroup.position.set(1.24, 0.028, 0.16);
  hpGroup.rotation.y = 0.65;
  equipGroup.add(hpGroup);
  const hpBand = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 8, 20, Math.PI), darkMetalMat);
  hpBand.rotation.x = Math.PI * 0.5;
  hpGroup.add(hpBand);
  for (const s of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.028, 14), matteBlackMat);
    cup.rotation.z = Math.PI * 0.5;
    cup.position.set(s * 0.085, 0, 0);
    hpGroup.add(cup);
  }

  // =========================================================================
  // 4. GIANT LED VISUAL BACKDROP SCREEN (z = -15.2, x = -5.8..+5.8, y = 1.3..5.6)
  // =========================================================================
  const screenW = 11.6;
  const screenH = 4.3;
  const screenCenterY = 3.45;
  const screenZ = -15.2;

  // Heavy dark steel bezel housing
  const screenFrame = new THREE.Mesh(
    new THREE.BoxGeometry(screenW + 0.36, screenH + 0.34, 0.24),
    darkMetalMat
  );
  screenFrame.position.set(0, screenCenterY, screenZ - 0.13);
  root.add(screenFrame);

  // Rear mounting struts anchoring LED wall to back wall (z = -15.9)
  for (const sx of [-4.6, -1.6, 1.6, 4.6]) {
    for (const sy of [2.1, 4.8]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.72), darkMetalMat);
      strut.position.set(sx, sy, screenZ - 0.48);
      root.add(strut);
    }
  }

  // Offscreen 2D Canvas for audio-reactive club visuals (updated at ~30fps)
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512;
  screenCanvas.height = 256;
  const screenCtx = screenCanvas.getContext('2d')!;

  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.minFilter = THREE.LinearFilter;
  screenTexture.magFilter = THREE.LinearFilter;

  const screenMat = new THREE.MeshBasicMaterial({
    map: screenTexture,
    toneMapped: false,
  });
  const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMat);
  screenPlane.position.set(0, screenCenterY, screenZ + 0.005);
  root.add(screenPlane);

  // Collider behind backdrop so player stays inside stage area
  colliders.push({
    minX: -6.1,
    maxX: 6.1,
    minZ: -15.9,
    maxZ: -15.05,
    minY: 0,
    maxY: 6.0,
    id: 'dj-led-backdrop',
  });

  // Preallocated EQ smoothing buffers for LED canvas (zero per-frame alloc)
  const EQ_BARS = 32;
  const eqValues = new Float32Array(EQ_BARS);
  const eqPeaks = new Float32Array(EQ_BARS);

  // Hype CO2 Cannon burst state (0..3.6s countdown)
  const HYPE_DURATION = 3.6;
  let hypeTimer = 0;

  function renderLedScreen(audio: AudioReactiveState, elapsed: number): void {
    const pal = TRACK_PALETTES[Math.abs(audio.trackIndex) % TRACK_PALETTES.length];
    const hypeActive = hypeTimer > 0.05;
    const hypeNorm = Math.min(1, hypeTimer / HYPE_DURATION);
    const effectiveDrop = audio.isDrop || hypeActive;
    const w = 512;
    const h = 256;
    const cx = w * 0.5;
    const cy = h * 0.5;

    // 1. Background gradient
    const bgGrad = screenCtx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, hypeActive ? '#062638' : pal.bgTop);
    bgGrad.addColorStop(0.55, '#070312');
    bgGrad.addColorStop(1, pal.bgBot);
    screenCtx.fillStyle = bgGrad;
    screenCtx.fillRect(0, 0, w, h);

    // 2. Pulsing Geometric Neon Tunnel (concentric polygons zooming forward)
    const speed = hypeActive ? 2.85 : audio.isDrop ? 1.85 : 0.95;
    const ringCount = 8;
    const sides = audio.trackIndex === 1 ? 4 : audio.trackIndex === 2 ? 6 : 8;
    const rotBase = elapsed * (hypeActive ? 1.05 : audio.isDrop ? 0.55 : 0.22);

    screenCtx.save();
    screenCtx.translate(cx, cy);
    for (let r = 0; r < ringCount; r++) {
      const phase = (r / ringCount + elapsed * speed * 0.35) % 1.0;
      const scale = Math.pow(phase, 1.75) * 290 + 18;
      const alpha = Math.sin(phase * Math.PI) * (0.45 + audio.energy * 0.5 + hypeNorm * 0.35);
      const pulseBoost = 1.0 + audio.bass * 0.14 + hypeNorm * 0.12;

      screenCtx.beginPath();
      for (let s = 0; s <= sides; s++) {
        const ang = (s / sides) * Math.PI * 2 + rotBase + r * 0.12;
        const px = Math.cos(ang) * scale * 1.45 * pulseBoost;
        const py = Math.sin(ang) * scale * 0.85 * pulseBoost;
        if (s === 0) screenCtx.moveTo(px, py);
        else screenCtx.lineTo(px, py);
      }
      screenCtx.closePath();
      screenCtx.strokeStyle = hypeActive && r % 2 === 1 ? '#88f8ff' : r % 2 === 0 ? pal.primary : pal.secondary;
      screenCtx.globalAlpha = Math.min(1, alpha);
      screenCtx.lineWidth = effectiveDrop ? 3.2 : 2.0;
      screenCtx.stroke();
    }
    screenCtx.restore();

    // 3. Radial beat shockwave ring
    const shockR = audio.beatPhase * 260;
    const shockAlpha = Math.max(0, 1.0 - audio.beatPhase) * (0.35 + audio.bass * 0.55 + hypeNorm * 0.35);
    if (shockAlpha > 0.02) {
      screenCtx.save();
      screenCtx.strokeStyle = hypeActive ? '#b8fbff' : pal.accent;
      screenCtx.globalAlpha = Math.min(1, shockAlpha);
      screenCtx.lineWidth = 3 + audio.bass * 4 + hypeNorm * 3;
      screenCtx.beginPath();
      screenCtx.ellipse(cx, cy, shockR * 1.4, shockR * 0.72, 0, 0, Math.PI * 2);
      screenCtx.stroke();
      screenCtx.restore();
    }

    // 4. Mirrored 32-Band Spectrum Equalizer Bars
    const barGap = 2;
    const totalBarW = (w - 40) / EQ_BARS;
    const barW = totalBarW - barGap;

    for (let i = 0; i < EQ_BARS; i++) {
      // Symmetrical frequency weighting (sub-bass in center, highs at edges)
      const distFromCenter = Math.abs((i + 0.5) / EQ_BARS - 0.5) * 2.0;
      const waveA = 0.5 + 0.5 * Math.sin(elapsed * 7.2 + i * 0.55);
      const waveB = 0.5 + 0.5 * Math.cos(elapsed * 11.4 - i * 0.85);

      let target =
        (1.0 - distFromCenter) * audio.bass * 0.92 +
        (1.0 - Math.abs(distFromCenter - 0.45) * 1.8) * Math.max(0, audio.mid) * 0.75 +
        distFromCenter * audio.high * 0.8 +
        (waveA * 0.18 + waveB * 0.12) * (0.35 + audio.energy * 0.65);

      if (effectiveDrop) {
        target = target * 1.25 + (audio.isBeat || hypeActive ? 0.28 : 0);
      }
      target = Math.min(1.0, Math.max(0.06, target));

      // Smooth attack & decay
      if (target > eqValues[i]) {
        eqValues[i] += (target - eqValues[i]) * 0.55;
      } else {
        eqValues[i] += (target - eqValues[i]) * 0.22;
      }
      if (eqValues[i] > eqPeaks[i]) {
        eqPeaks[i] = eqValues[i];
      } else {
        eqPeaks[i] = Math.max(eqValues[i], eqPeaks[i] - 0.02);
      }

      const barH = eqValues[i] * 112;
      const x = 20 + i * totalBarW;
      const yBottom = h - 30;

      // Vertical gradient per bar
      const grad = screenCtx.createLinearGradient(0, yBottom - barH, 0, yBottom);
      grad.addColorStop(0, hypeActive ? '#c8fbff' : pal.accent);
      grad.addColorStop(0.45, pal.secondary);
      grad.addColorStop(1, pal.primary);

      screenCtx.globalAlpha = 0.88;
      screenCtx.fillStyle = grad;
      screenCtx.fillRect(x, yBottom - barH, barW, barH);

      // Peak cap
      const peakY = yBottom - eqPeaks[i] * 112 - 4;
      screenCtx.fillStyle = '#ffffff';
      screenCtx.globalAlpha = 0.9;
      screenCtx.fillRect(x, peakY, barW, 2.5);
    }

    // 5. Center Typography: flashes "DROP IT!" <-> "VELVET PULSE" during CO2 Hype Burst!
    const beatPunch = Math.pow(Math.max(0, 1.0 - audio.beatPhase * 2.4), 2.0);
    const titleScale = 1.0 + beatPunch * 0.06 + (effectiveDrop ? 0.065 : 0) + hypeNorm * 0.05;
    const headline = hypeActive && Math.floor(elapsed * 4.5) % 2 === 0 ? 'DROP IT!' : 'VELVET PULSE';

    screenCtx.save();
    screenCtx.translate(cx, cy - 18);
    screenCtx.scale(titleScale, titleScale);
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.font = hypeActive && headline === 'DROP IT!'
      ? '900 56px "Inter", "Helvetica Neue", Arial, sans-serif'
      : '900 44px "Inter", "Helvetica Neue", Arial, sans-serif';

    // Chromatic aberration ghost layers on drop/hype
    const glitchOffset = effectiveDrop ? 3.8 + beatPunch * 3.2 : 1.5 + audio.bass * 1.5;
    screenCtx.globalAlpha = effectiveDrop ? 0.82 : 0.45;
    screenCtx.fillStyle = pal.primary;
    screenCtx.fillText(headline, -glitchOffset, 0);

    screenCtx.fillStyle = hypeActive ? '#80f8ff' : pal.secondary;
    screenCtx.fillText(headline, glitchOffset, 0);

    // Core glowing white/tinted headline
    screenCtx.globalAlpha = effectiveDrop ? 1.0 : 0.85 + beatPunch * 0.15;
    screenCtx.shadowColor = hypeActive ? '#00f6ff' : audio.isDrop ? pal.accent : pal.primary;
    screenCtx.shadowBlur = effectiveDrop ? 28 : 14;
    screenCtx.fillStyle = effectiveDrop && (beatPunch > 0.45 || hypeActive) ? '#ffffff' : '#f4eeff';
    screenCtx.fillText(headline, 0, 0);
    screenCtx.restore();

    // 6. Track ticker bar at bottom
    screenCtx.save();
    screenCtx.globalAlpha = 0.82;
    screenCtx.fillStyle = '#05040c';
    screenCtx.fillRect(0, h - 24, w, 24);
    screenCtx.fillStyle = hypeActive ? '#80f8ff' : pal.secondary;
    screenCtx.fillRect(0, h - 24, w, 1.5);
    screenCtx.font = 'bold 12px monospace';
    screenCtx.fillStyle = '#e8f4ff';
    screenCtx.textAlign = 'left';
    const trackLabel = (audio.trackName || 'VELVET PULSE').toUpperCase();
    screenCtx.fillText(`NOW PLAYING // ${trackLabel}`, 16, h - 8);
    screenCtx.textAlign = 'right';
    screenCtx.fillStyle = hypeActive ? '#80f8ff' : audio.isDrop ? pal.accent : pal.primary;
    screenCtx.fillText(
      `${Math.round(audio.bpm || 124)} BPM  ${hypeActive ? '● CRYO HYPE DROP' : audio.isDrop ? '● DROP LIVE' : '● LIVE MIX'}`,
      w - 16,
      h - 8
    );
    screenCtx.restore();

    // 7. Subtle LED pixel scanlines for authentic video wall texture
    screenCtx.save();
    screenCtx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    for (let y = 0; y < h; y += 4) {
      screenCtx.fillRect(0, y, w, 1);
    }
    screenCtx.restore();

    screenTexture.needsUpdate = true;
  }

  // =========================================================================
  // 5. MASSIVE CLUB SPEAKER STACKS & SUBWOOFERS
  // =========================================================================
  const wooferCones: Array<{ mesh: THREE.Object3D; baseZ: number }> = [];

  function buildSpeakerStack(x: number, z: number, yaw: number): THREE.Group {
    const stack = new THREE.Group();
    stack.position.set(x, 0, z);
    stack.rotation.y = yaw;
    root.add(stack);

    // Steel isolation plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 1.15), darkMetalMat);
    plinth.position.set(0, 0.04, 0);
    stack.add(plinth);

    // Twin stacked dual-18" subwoofer cabinets (y = 0.08..1.88)
    for (let row = 0; row < 2; row++) {
      const subY = 0.53 + row * 0.9;
      const subBox = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.86, 1.06), speakerCabinetMat);
      subBox.position.set(0, subY, 0);
      stack.add(subBox);

      // Corner steel bumpers
      const trimTop = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 1.1), darkMetalMat);
      trimTop.position.set(0, subY + 0.42, 0);
      stack.add(trimTop);

      // Recessed front baffle
      const baffle = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.74, 0.06), matteBlackMat);
      baffle.position.set(0, subY, 0.51);
      stack.add(baffle);

      // Twin visible 18" woofer cones side by side that physically thump on bass!
      for (const wx of [-0.41, 0.41]) {
        // Outer rubber surround ring
        const surround = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.036, 10, 24), coneSurroundMat);
        surround.position.set(wx, subY, 0.545);
        stack.add(surround);

        // Moving cone group
        const coneGroup = new THREE.Group();
        const baseZ = 0.535;
        coneGroup.position.set(wx, subY, baseZ);
        stack.add(coneGroup);

        const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.27, 0.075, 22, 1, true), coneMat);
        cone.rotation.x = -Math.PI * 0.5;
        coneGroup.add(cone);

        const dustCap = new THREE.Mesh(
          new THREE.SphereGeometry(0.105, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
          matteBlackMat
        );
        dustCap.rotation.x = Math.PI * 0.5;
        dustCap.position.z = -0.02;
        coneGroup.add(dustCap);

        wooferCones.push({ mesh: coneGroup, baseZ });
      }

      // Subtle glowing power status LED on top-right of each sub cabinet
      const powerLed = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.015, 0.02),
        stageNeonSecondaryMat
      );
      powerLed.position.set(0.75, subY + 0.34, 0.535);
      stack.add(powerLed);
    }

    // Mid/High Line-Array Enclosures (3 splayed touring boxes, y = 1.98..3.65)
    for (let m = 0; m < 3; m++) {
      const ay = 2.15 + m * 0.56;
      const tilt = 0.08 + m * 0.05; // progressive downward aim toward dance floor
      const arrGroup = new THREE.Group();
      arrGroup.position.set(0, ay, -0.05 + m * 0.04);
      arrGroup.rotation.x = tilt;
      stack.add(arrGroup);

      const arrBox = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.48, 0.78), speakerCabinetMat);
      arrGroup.add(arrBox);

      const arrGrille = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.40, 0.04), speakerGrilleMat);
      arrGrille.position.set(0, 0, 0.385);
      arrGroup.add(arrGrille);

      // Side steel rigging bars
      for (const sx of [-0.76, 0.76]) {
        const rigBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.52, 0.14), brushedMetalMat);
        rigBar.position.set(sx, 0, 0.25);
        arrGroup.add(rigBar);
      }

      // Subtle glowing accent strip on top box
      if (m === 2) {
        const badgeLed = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.018, 0.02),
          stageNeonPrimaryMat
        );
        badgeLed.position.set(0, 0.21, 0.405);
        arrGroup.add(badgeLed);
      }
    }

    // Top steel flying bumper frame
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.86), brushedMetalMat);
    bumper.position.set(0, 3.68, 0.04);
    stack.add(bumper);

    return stack;
  }

  // Main speaker stacks positioned outward at (±7.8, 0, -11.5) so front-corner stage stairs stay wide open
  buildSpeakerStack(-7.8, -11.5, 0.34);
  buildSpeakerStack(7.8, -11.5, -0.34);

  // Speaker stack colliders
  colliders.push(
    {
      minX: -8.8,
      maxX: -6.8,
      minZ: -12.4,
      maxZ: -10.6,
      minY: 0,
      maxY: 3.8,
      id: 'speaker-stack-left',
    },
    {
      minX: 6.8,
      maxX: 8.8,
      minZ: -12.4,
      maxZ: -10.6,
      minY: 0,
      maxY: 3.8,
      id: 'speaker-stack-right',
    }
  );

  // Rear Fill Speakers mounted high at (-10.5, 5.5, 2.5) and (+10.5, 5.5, 2.5)
  // cleanly above Level 2 Mezzanine head height (y = 3.2..5.0)
  const targetFloor = new THREE.Vector3(0, 1.4, -3.0);
  for (const sx of [-10.5, 10.5]) {
    const rearFill = new THREE.Group();
    rearFill.position.set(sx, 5.5, 2.5);
    rearFill.lookAt(targetFloor);
    root.add(rearFill);

    const rfBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.96, 0.54), speakerCabinetMat);
    rearFill.add(rfBox);

    const rfGrille = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.84, 0.04), speakerGrilleMat);
    rfGrille.position.z = 0.265;
    rearFill.add(rfGrille);

    const rfLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.02), stageNeonSecondaryMat);
    rfLed.position.set(0, 0.44, 0.28);
    rearFill.add(rfLed);

    // Ceiling steel yoke bracket up to y = 6.5 ceiling
    const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8), darkMetalMat);
    yoke.position.set(sx, 6.0, 2.5);
    root.add(yoke);
  }

  const speakerPositions = [
    new THREE.Vector3(-7.8, 2.0, -11.5),
    new THREE.Vector3(7.8, 2.0, -11.5),
  ];

  // =========================================================================
  // 6. STAGE-EDGE CO2 CRYO JET NOZZLES, CONSOLE PEDESTAL & VOLUMETRIC PLUMES
  // =========================================================================
  const cryoLedMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00f0ff,
    emissiveIntensity: 1.25,
    roughness: 0.22,
  });

  const nozzleXs = [-2.8, 2.8];
  const nozzleBaseGeo = new THREE.BoxGeometry(0.28, 0.08, 0.28);
  const nozzleBarrelGeo = new THREE.CylinderGeometry(0.048, 0.064, 0.34, 14);
  const nozzleCollarGeo = new THREE.TorusGeometry(0.056, 0.012, 8, 18);

  for (const nx of nozzleXs) {
    const nozzleGroup = new THREE.Group();
    nozzleGroup.position.set(nx, 1.14, -9.6);
    root.add(nozzleGroup);

    const plate = new THREE.Mesh(nozzleBaseGeo, darkMetalMat);
    nozzleGroup.add(plate);

    // Tilted upward & forward (+Z) toward the dance floor
    const barrelPivot = new THREE.Group();
    barrelPivot.position.set(0, 0.08, 0);
    barrelPivot.rotation.x = 0.36;
    nozzleGroup.add(barrelPivot);

    const barrel = new THREE.Mesh(nozzleBarrelGeo, brushedMetalMat);
    barrel.position.y = 0.14;
    barrelPivot.add(barrel);

    const collar = new THREE.Mesh(nozzleCollarGeo, cryoLedMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.y = 0.29;
    barrelPivot.add(collar);
  }

  // Sleek CO2 Cryo FX Trigger Pedestal right beside DJ desk on stage (2.0, 1.1, -11.2)
  const fxStand = new THREE.Group();
  fxStand.position.set(2.0, 1.1, -11.2);
  root.add(fxStand);

  const fxPedestalBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 16), darkMetalMat);
  fxPedestalBase.position.y = 0.03;
  fxStand.add(fxPedestalBase);

  const fxPost = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.86, 12), brushedMetalMat);
  fxPost.position.y = 0.46;
  fxStand.add(fxPost);

  const fxDeck = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.26), matteBlackMat);
  fxDeck.position.set(0, 0.91, 0);
  fxDeck.rotation.x = 0.22;
  fxStand.add(fxDeck);

  const fxButtonMat = new THREE.MeshStandardMaterial({
    color: 0x00f6ff,
    emissive: 0x00f6ff,
    emissiveIntensity: 1.45,
    roughness: 0.2,
  });
  const fxButton = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    fxButtonMat
  );
  fxButton.position.set(0, 0.955, 0.01);
  fxStand.add(fxButton);

  // Volumetric Billowing CO2 Cryo Particle Jets (240 preallocated puffs — zero per-frame allocs)
  const CRYO_COUNT = 240;
  const cryoPositions = new Float32Array(CRYO_COUNT * 3);
  const cryoVelocities = new Float32Array(CRYO_COUNT * 3);
  const cryoAges = new Float32Array(CRYO_COUNT);
  const cryoLifetimes = new Float32Array(CRYO_COUNT);
  const cryoAlphas = new Float32Array(CRYO_COUNT);
  const cryoSizes = new Float32Array(CRYO_COUNT);

  for (let i = 0; i < CRYO_COUNT; i++) {
    cryoAges[i] = 99;
    cryoLifetimes[i] = 1;
    cryoAlphas[i] = 0;
    cryoSizes[i] = 1;
  }

  const cryoGeo = new THREE.BufferGeometry();
  const cryoPosAttr = new THREE.BufferAttribute(cryoPositions, 3);
  const cryoAlphaAttr = new THREE.BufferAttribute(cryoAlphas, 1);
  const cryoSizeAttr = new THREE.BufferAttribute(cryoSizes, 1);
  cryoGeo.setAttribute('position', cryoPosAttr);
  cryoGeo.setAttribute('aAlpha', cryoAlphaAttr);
  cryoGeo.setAttribute('aSize', cryoSizeAttr);

  const cryoMat = new THREE.ShaderMaterial({
    uniforms: {
      uColorCore: { value: new THREE.Color(0xe8fcff) },
      uColorEdge: { value: new THREE.Color(0x4ae8ff) },
    },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(-mvPosition.z, 0.8);
        gl_PointSize = clamp((aSize * 290.0) / dist, 2.0, 145.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorCore;
      uniform vec3 uColorEdge;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float puff = pow(1.0 - d, 1.85);
        vec3 col = mix(uColorEdge, uColorCore, puff);
        gl_FragColor = vec4(col, puff * vAlpha * 0.62);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const cryoPoints = new THREE.Points(cryoGeo, cryoMat);
  cryoPoints.name = 'CO2CryoPlumes';
  cryoPoints.frustumCulled = false;
  cryoPoints.visible = false;
  root.add(cryoPoints);

  let cryoSeed = 4201;
  const cryoRand = (): number => {
    cryoSeed = (cryoSeed * 16807) % 2147483647;
    return (cryoSeed - 1) / 2147483646;
  };
  let cryoSpawnCursor = 0;
  let cryoActiveCount = 0;

  function spawnCryoPuff(nozzleIdx: number): void {
    const idx = cryoSpawnCursor % CRYO_COUNT;
    cryoSpawnCursor++;
    const nx = nozzleXs[nozzleIdx];
    const spreadX = (cryoRand() - 0.5) * 1.15;
    const spreadZ = (cryoRand() - 0.5) * 0.9;

    cryoPositions[idx * 3 + 0] = nx + (cryoRand() - 0.5) * 0.14;
    cryoPositions[idx * 3 + 1] = 1.42;
    cryoPositions[idx * 3 + 2] = -9.48;

    cryoVelocities[idx * 3 + 0] = spreadX + (nozzleIdx === 0 ? 0.35 : -0.35);
    cryoVelocities[idx * 3 + 1] = 5.4 + cryoRand() * 3.1;
    cryoVelocities[idx * 3 + 2] = 2.6 + cryoRand() * 1.7 + spreadZ;

    cryoAges[idx] = 0;
    cryoLifetimes[idx] = 0.72 + cryoRand() * 0.58;
    cryoAlphas[idx] = 0.95;
    cryoSizes[idx] = 0.35;
  }

  function triggerHypeBurst(): void {
    hypeTimer = HYPE_DURATION;
    cryoPoints.visible = true;
    // Immediate pressurized blast out of both nozzles
    for (let k = 0; k < 18; k++) {
      spawnCryoPuff(k % 2);
    }
  }

  function getHypeFactor(): number {
    if (hypeTimer <= 0) return 0;
    // Smooth attack & lingering tail envelope
    return Math.min(1, hypeTimer / 1.4);
  }

  // =========================================================================
  // 7. INTERACTABLES: "dj-track-switch" & "dj-hype-cannon"
  // =========================================================================
  interactables.push(
    {
      id: 'dj-track-switch',
      label: 'Request Next DJ Track',
      position: new THREE.Vector3(0, 1.8, -10.5),
      radius: 3.2,
      onInteract: (ctx) => {
        const next = ctx.cycleTrack();
        ctx.showToast('DJ switched track: ' + next, 4200);
      },
    },
    {
      id: 'dj-hype-cannon',
      label: 'Fire CO2 Cryo Cannon & Hype Drop',
      position: new THREE.Vector3(2.0, 2.05, -11.2),
      radius: 2.4,
      onInteract: (ctx) => {
        ctx.triggerHypeBurst();
        ctx.showToast('CO2 CRYO CANNONS FIRED — THE CROWD GOES WILD!', 4200);
      },
    }
  );

  // Initial palette + first screen render so frame 0 looks crisp immediately
  _colorA.setHex(TRACK_PALETTES[0].primaryHex);
  _colorB.setHex(TRACK_PALETTES[0].secondaryHex);
  _colorAccent.setHex(TRACK_PALETTES[0].accentHex);

  const initAudio: AudioReactiveState = {
    started: false,
    muted: false,
    volume: 0.8,
    trackIndex: 0,
    trackName: 'Velvet Pulse — Deep House',
    bpm: 124,
    bass: 0.35,
    mid: 0.25,
    high: 0.2,
    energy: 0.3,
    beatPhase: 0,
    barPhase: 0,
    isBeat: false,
    isDrop: false,
    acousticZone: 'interior',
  };
  renderLedScreen(initAudio, 0);

  let canvasAccum = 0;

  function update(dt: number, audio: AudioReactiveState, elapsed: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const pal = TRACK_PALETTES[Math.abs(audio.trackIndex) % TRACK_PALETTES.length];

    // Smooth color transitions between tracks
    _targetA.setHex(pal.primaryHex);
    _targetB.setHex(pal.secondaryHex);
    _targetAccent.setHex(pal.accentHex);
    const colorLerp = Math.min(1, safeDt * 3.5);
    _colorA.lerp(_targetA, colorLerp);
    _colorB.lerp(_targetB, colorLerp);
    _colorAccent.lerp(_targetAccent, colorLerp);

    // Pulse stage neon strips (rich velvety glow without white bloom clipping)
    const beatPunch = Math.pow(Math.max(0, 1.0 - audio.beatPhase * 2.2), 2.0);
    stageNeonPrimaryMat.color.copy(_colorA);
    stageNeonPrimaryMat.emissive.copy(_colorA);
    stageNeonPrimaryMat.emissiveIntensity =
      1.12 + audio.bass * 0.5 + (audio.isDrop ? beatPunch * 0.38 : 0);

    stageNeonSecondaryMat.color.copy(_colorB);
    stageNeonSecondaryMat.emissive.copy(_colorB);
    stageNeonSecondaryMat.emissiveIntensity = 1.08 + audio.high * 0.44 + beatPunch * 0.22;

    // Update front DJ desk LED fascia shader
    fasciaMat.uniforms.uTime.value = elapsed;
    fasciaMat.uniforms.uBass.value = audio.bass;
    fasciaMat.uniforms.uMid.value = audio.mid;
    fasciaMat.uniforms.uHigh.value = audio.high;
    fasciaMat.uniforms.uBeatPhase.value = audio.beatPhase;
    fasciaMat.uniforms.uDrop.value = audio.isDrop ? 1.0 : 0.0;
    (fasciaMat.uniforms.uColorA.value as THREE.Color).copy(_colorA);
    (fasciaMat.uniforms.uColorB.value as THREE.Color).copy(_colorB);

    // Spin CDJ jog wheels
    const jogSpeed = (audio.bpm || 124) / 60 * 1.4;
    for (let i = 0; i < jogWheelPivots.length; i++) {
      jogWheelPivots[i].rotation.y -= safeDt * jogSpeed * (i === 0 ? 1.0 : 0.94);
    }

    // Subtle RGB cue pad pulse
    const activePad = Math.floor(audio.barPhase * 8) % 8;
    for (let i = 0; i < cuePadMats.length; i++) {
      const idx = i % 8;
      const baseHex = padColors[idx];
      if (idx === activePad) {
        cuePadMats[i].color.setHex(0xffffff);
      } else {
        cuePadMats[i].color.setHex(baseHex).multiplyScalar(0.55 + beatPunch * 0.45);
      }
    }

    // Animate 4-channel Mixer LED VU meters
    for (let c = 0; c < vuColumns.length; c++) {
      const col = vuColumns[c];
      let val = audio.energy;
      if (col.band === 'bass') val = audio.bass;
      else if (col.band === 'mid') val = audio.mid;
      else if (col.band === 'high') val = audio.high;

      const jitter = 0.12 * Math.sin(elapsed * 14.0 + col.phaseOffset);
      const level = Math.min(1, Math.max(0.05, val * 1.15 + beatPunch * 0.25 + jitter));
      const litCount = Math.round(level * col.segments.length);

      for (let s = 0; s < col.segments.length; s++) {
        if (s < litCount) {
          col.segments[s].material = s >= 6 ? vuRedMat : s >= 4 ? vuAmberMat : vuGreenMat;
        } else {
          col.segments[s].material = vuOffMat;
        }
      }
    }

    // Physically thump subwoofer cones on bass + kick transient!
    const kickExcursion = Math.min(1, audio.bass * 0.85 + beatPunch * 0.55);
    const coneOffset = kickExcursion * 0.048; // up to ~4.8cm visible excursion
    for (let i = 0; i < wooferCones.length; i++) {
      wooferCones[i].mesh.position.z = wooferCones[i].baseZ + coneOffset;
    }

    // Advance CO2 Cryo Hype Burst & particle simulation
    if (hypeTimer > 0) {
      hypeTimer = Math.max(0, hypeTimer - safeDt);
      // Emit pressurized cryo jets during the first ~2.55s of the burst
      if (hypeTimer > HYPE_DURATION - 2.55) {
        const bursts = Math.max(2, Math.round(safeDt * 130));
        for (let b = 0; b < bursts; b++) {
          spawnCryoPuff(b % 2);
        }
      }
    }

    if (cryoPoints.visible) {
      cryoActiveCount = 0;
      const drag = Math.exp(-2.15 * safeDt);
      for (let i = 0; i < CRYO_COUNT; i++) {
        const age = cryoAges[i] + safeDt;
        cryoAges[i] = age;
        const life = cryoLifetimes[i];
        if (age < life) {
          cryoActiveCount++;
          const t = age / life;
          const i3 = i * 3;
          cryoVelocities[i3 + 0] *= drag;
          cryoVelocities[i3 + 1] = cryoVelocities[i3 + 1] * drag + 0.35 * safeDt;
          cryoVelocities[i3 + 2] *= drag;

          cryoPositions[i3 + 0] += cryoVelocities[i3 + 0] * safeDt;
          cryoPositions[i3 + 1] += cryoVelocities[i3 + 1] * safeDt;
          cryoPositions[i3 + 2] += cryoVelocities[i3 + 2] * safeDt;

          // Billow outward & fade smoothly
          cryoSizes[i] = 0.35 + t * 2.15;
          cryoAlphas[i] = Math.sin(Math.min(1, t * 4.0) * Math.PI * 0.5) * Math.pow(1.0 - t, 1.45);
        } else {
          cryoAlphas[i] = 0;
        }
      }
      cryoPosAttr.needsUpdate = true;
      cryoAlphaAttr.needsUpdate = true;
      cryoSizeAttr.needsUpdate = true;
      if (cryoActiveCount === 0 && hypeTimer <= 0) {
        cryoPoints.visible = false;
      }
    }

    // Pulse CO2 Cryo nozzle collar & console push-button
    const hypeNow = getHypeFactor();
    if (hypeNow > 0.01) {
      cryoLedMat.color.setHex(0xbef6ff);
      cryoLedMat.emissive.setHex(0x66e8ff);
      cryoLedMat.emissiveIntensity = 1.7 + Math.sin(elapsed * 24) * 0.35;
      fxButtonMat.color.setHex(0xdafaff);
      fxButtonMat.emissive.setHex(0x00e5ff);
      fxButtonMat.emissiveIntensity = 1.95;
      fxButton.position.y = 0.942;
    } else {
      cryoLedMat.color.copy(_colorB);
      cryoLedMat.emissive.copy(_colorB);
      cryoLedMat.emissiveIntensity = 0.95 + beatPunch * 0.35;
      fxButtonMat.color.copy(_colorA);
      fxButtonMat.emissive.copy(_colorA);
      fxButtonMat.emissiveIntensity = 1.15 + beatPunch * 0.45;
      fxButton.position.y = 0.955;
    }

    // Update Giant LED Backdrop CanvasTexture at ~30fps
    canvasAccum += safeDt;
    if (canvasAccum >= 1 / 30) {
      canvasAccum = canvasAccum % (1 / 30);
      renderLedScreen(audio, elapsed);
    }
  }

  return {
    colliders,
    interactables,
    speakerPositions,
    triggerHypeBurst,
    getHypeFactor,
    update,
  };
}
