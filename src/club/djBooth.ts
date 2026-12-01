import * as THREE from 'three';
import type {
  AABB,
  AudioReactiveState,
  Interactable,
  LightingProgram,
  TextureLibrary,
} from '../types';

export interface DjBoothResult {
  colliders: AABB[];
  interactables: Interactable[];
  speakerPositions: THREE.Vector3[];
  triggerHypeBurst: () => void;
  getHypeFactor: () => number;
  update: (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    lightingProgram?: LightingProgram
  ) => void;
  dispose: () => void;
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
  shortTitle: string;
  keyLabel: string;
}

const TRACK_PALETTES: readonly TrackPalette[] = [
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
    shortTitle: 'VELVET PULSE',
    keyLabel: '8A Fm',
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
    shortTitle: 'SUBZERO',
    keyLabel: '7A Dm',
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
    shortTitle: 'NEON MIRAGE',
    keyLabel: '8A Am',
  },
  // 3: Midnight Two-Step — UK Garage
  {
    primary: '#9b4dff',
    secondary: '#00ffaa',
    accent: '#ffcc44',
    bgTop: '#12082b',
    bgBot: '#040812',
    primaryHex: 0x9b4dff,
    secondaryHex: 0x00ffaa,
    accentHex: 0xffcc44,
    shortTitle: 'MIDNIGHT 2-STEP',
    keyLabel: '5A Cm',
  },
  // 4: Velvet After-Hours — Liquid DnB
  {
    primary: '#2299ff',
    secondary: '#ff4d94',
    accent: '#7df9ff',
    bgTop: '#051630',
    bgBot: '#070312',
    primaryHex: 0x2299ff,
    secondaryHex: 0xff4d94,
    accentHex: 0x7df9ff,
    shortTitle: 'AFTER-HOURS DNB',
    keyLabel: '9A Em',
  },
];

const CUE_PAD_NAMES = [
  'SUB DROP BOOM',
  'DUB LASER SIREN',
  'RAVE AIRHORN',
  'VINYL BACKSPIN',
] as const;

// Reusable scratch objects (zero per-frame allocations)
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _targetA = new THREE.Color();
const _targetB = new THREE.Color();
const _colorAccent = new THREE.Color();
const _targetAccent = new THREE.Color();
const _instCol = new THREE.Color();
const _vuGreen = new THREE.Color(0x00ff66);
const _vuAmber = new THREE.Color(0xffbb00);
const _vuRed = new THREE.Color(0xff2244);
const _vuOff = new THREE.Color(0x12151e);
const _whiteCol = new THREE.Color(0xffffff);
const _tmpMatrix = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3(1, 1, 1);

function createLedFasciaMaterial(fftUniform: Float32Array): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBass: { value: 0.3 },
      uBeatPhase: { value: 0 },
      uDrop: { value: 0 },
      uFft: { value: fftUniform },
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
      uniform float uBeatPhase;
      uniform float uDrop;
      uniform float uFft[24];
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;

      void main() {
        vec2 grid = vec2(24.0, 10.0);
        vec2 cell = floor(vUv * grid);
        vec2 f = fract(vUv * grid);

        float mask = smoothstep(0.08, 0.18, f.x) * smoothstep(0.92, 0.82, f.x)
                   * smoothstep(0.10, 0.22, f.y) * smoothstep(0.90, 0.78, f.y);

        int colIdx = int(clamp(cell.x, 0.0, 23.0));
        float fftVal = uFft[colIdx];
        float barHeight = clamp(0.10 + fftVal * 0.92, 0.08, 1.0);

        float normX = abs((cell.x + 0.5) / grid.x - 0.5) * 2.0;
        float rowNorm = (cell.y + 0.5) / grid.y;
        float lit = step(rowNorm, barHeight);

        float sweep = exp(-pow((vUv.x - fract(uTime * 0.35)) * 7.0, 2.0));
        float beatFlash = pow(max(0.0, 1.0 - uBeatPhase * 2.5), 2.0);

        vec3 barCol = mix(uColorA, uColorB, rowNorm * 0.75 + normX * 0.25);
        if (uDrop > 0.5) {
          barCol = mix(barCol, vec3(1.0, 0.94, 1.0), beatFlash * 0.20);
        }

        vec3 baseBg = vec3(0.025, 0.02, 0.045);
        vec3 led = barCol * (0.20 + lit * (0.86 + beatFlash * 0.32) + sweep * 0.32);
        vec3 finalCol = mix(baseBg, led, mask);

        float edgeGlow = smoothstep(0.06, 0.0, vUv.y) + smoothstep(0.94, 1.0, vUv.y);
        finalCol += mix(uColorB, uColorA, vUv.x) * edgeGlow * (0.38 + uBass * 0.32);

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

function drawCdjScreen(
  ctx: CanvasRenderingContext2D,
  trackIndex: number,
  bpm: number
): void {
  const pal = TRACK_PALETTES[Math.abs(trackIndex) % TRACK_PALETTES.length];
  ctx.fillStyle = '#060a14';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = '#0e1d36';
  ctx.fillRect(0, 0, 256, 24);
  ctx.fillStyle = pal.secondary;
  ctx.font = 'bold 12px monospace';
  ctx.fillText(`DECK SYNC  ${bpm.toFixed(1)} BPM`, 10, 16);

  // Waveform seeded by trackIndex so each track displays a unique waveform signature
  const seed = (trackIndex + 1) * 0.73;
  for (let i = 0; i < 64; i++) {
    const h = 14 + Math.abs(Math.sin(i * 0.35 + seed) * Math.cos(i * 0.17 + seed * 1.4)) * 42;
    const x = 6 + i * 3.8;
    ctx.fillStyle = i < 32 ? pal.secondary : pal.primary;
    ctx.fillRect(x, 72 - h * 0.5, 2.5, h);
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(128, 30, 2, 82);

  ctx.fillStyle = '#a0c8ff';
  ctx.font = '11px monospace';
  ctx.fillText(`${pal.shortTitle.slice(0, 14).padEnd(15)} ${pal.keyLabel}`, 10, 120);
}

function drawLaptopScreen(
  ctx: CanvasRenderingContext2D,
  trackIndex: number,
  bpm: number
): void {
  const pal = TRACK_PALETTES[Math.abs(trackIndex) % TRACK_PALETTES.length];
  ctx.fillStyle = '#070912';
  ctx.fillRect(0, 0, 256, 160);

  ctx.fillStyle = '#14192d';
  ctx.fillRect(0, 0, 256, 20);
  ctx.fillStyle = pal.primary;
  ctx.font = 'bold 11px monospace';
  ctx.fillText('VELVET DJ PRO', 8, 14);
  ctx.fillStyle = pal.secondary;
  ctx.fillText(`MASTER ${bpm.toFixed(1)}`, 156, 14);

  const seed = (trackIndex + 1) * 0.61;
  for (let lane = 0; lane < 2; lane++) {
    const cy = lane === 0 ? 38 : 66;
    ctx.fillStyle = '#0d1222';
    ctx.fillRect(8, cy - 11, 240, 22);
    for (let i = 0; i < 80; i++) {
      const amp = 4 + Math.abs(Math.sin(i * 0.4 + lane * 2.1 + seed) * Math.cos(i * 0.13 + seed)) * 16;
      ctx.fillStyle = lane === 0 ? pal.secondary : pal.primary;
      ctx.fillRect(10 + i * 2.95, cy - amp * 0.5, 2, amp);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(128, cy - 11, 1.5, 22);
  }

  const playlist = [
    '01 VELVET PULSE     124',
    '02 SUBZERO          132',
    '03 NEON MIRAGE      118',
    '04 MIDNIGHT 2-STEP  130',
    '05 AFTER-HOURS DNB  172',
  ];
  ctx.font = '9px monospace';
  const activeIdx = Math.abs(trackIndex) % playlist.length;
  for (let idx = 0; idx < playlist.length; idx++) {
    const y = 94 + idx * 13;
    ctx.fillStyle = idx === activeIdx ? '#241438' : '#0b0e19';
    ctx.fillRect(8, y - 9, 240, 12);
    ctx.fillStyle = idx === activeIdx ? pal.primary : '#7e8da8';
    ctx.fillText(playlist[idx], 12, y);
  }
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

function createScanlineOverlayCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }
  return canvas;
}

export function buildDjBooth(scene: THREE.Scene, textures: TextureLibrary): DjBoothResult {
  const root = new THREE.Group();
  root.name = 'DJBoothAndStage';
  scene.add(root);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTexs.push(t);
    return t;
  };

  // Shared materials
  const stageTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concrete,
      color: 0x262834,
      roughness: 0.45,
      metalness: 0.25,
    })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.metal,
      color: 0x1c1e26,
      roughness: 0.35,
      metalness: 0.82,
    })
  );
  const brushedMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.metal,
      color: 0x5c6475,
      roughness: 0.28,
      metalness: 0.88,
    })
  );
  const boothWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.wood,
      color: 0x2a1f24,
      roughness: 0.5,
      metalness: 0.15,
    })
  );
  const matteBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111217,
      roughness: 0.6,
      metalness: 0.25,
    })
  );
  const speakerCabinetMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concrete,
      color: 0x14151b,
      roughness: 0.72,
      metalness: 0.18,
    })
  );
  const grilleTex = trackTex(createGrilleTexture());
  const speakerGrilleMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: grilleTex,
      color: 0x2b2e38,
      roughness: 0.55,
      metalness: 0.65,
    })
  );
  const coneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1c24,
      roughness: 0.42,
      metalness: 0.3,
    })
  );
  const coneSurroundMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0c0d11,
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  const monWooferMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a428,
      roughness: 0.45,
      metalness: 0.2,
    })
  );
  const stageNeonPrimaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2e97,
      emissive: 0xff2e97,
      emissiveIntensity: 1.25,
      roughness: 0.22,
      metalness: 0.1,
    })
  );
  const stageNeonSecondaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.2,
      roughness: 0.22,
      metalness: 0.1,
    })
  );

  // Batch helper for static unit-box instancing (cuts ~120+ box meshes into ~6 InstancedMeshes!)
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const boxBuckets = new Map<THREE.Material, THREE.Matrix4[]>();
  const dummy = new THREE.Object3D();

  const pushBox = (
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    parentMatrix?: THREE.Matrix4
  ): void => {
    let arr = boxBuckets.get(mat);
    if (!arr) {
      arr = [];
      boxBuckets.set(mat, arr);
    }
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    const m = dummy.matrix.clone();
    if (parentMatrix) {
      m.premultiply(parentMatrix);
    }
    arr.push(m);
  };

  // =========================================================================
  // 1. RAISED STAGE PLATFORM & STAIRCASES (Instanced, no indoor receiveShadow!)
  // =========================================================================
  // Stage deck (x: -5.5..+5.5, z: -15.5..-9.5, top y = 1.1)
  pushBox(stageTopMat, 0, 0.55, -12.5, 11.0, 1.1, 6.0);
  // Front lip & kickplate
  pushBox(darkMetalMat, 0, 1.05, -9.48, 7.04, 0.12, 0.14);
  pushBox(darkMetalMat, 0, 0.07, -9.48, 6.94, 0.14, 0.06);
  // Front & side neon edge strips
  pushBox(stageNeonPrimaryMat, 0, 1.06, -9.41, 6.98, 0.045, 0.045);
  pushBox(stageNeonSecondaryMat, 0, 0.09, -9.44, 6.98, 0.035, 0.035);
  for (const side of [-1, 1]) {
    pushBox(stageNeonSecondaryMat, side * 5.51, 1.07, -12.5, 0.04, 0.04, 5.96);
  }

  // Front-Corner Wide Illuminated Staircases (instanced steps, nosings, and handrails)
  const numSteps = 6;
  const stairWidth = 2.0;
  const stairTotalRun = 1.8;
  const stepRise = 1.1 / numSteps;
  const stepRun = stairTotalRun / numSteps;

  const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.94, 10));
  const railSpanZ = 1.7;
  const railSpanY = 1.06;
  const railLen = Math.hypot(railSpanZ, railSpanY);
  const railBarGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, railLen, 10));
  const railPitch = -Math.atan2(railSpanZ, railSpanY);
  const postCapGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 10));

  const railPostMats: THREE.Matrix4[] = [];
  const postCapMats: THREE.Matrix4[] = [];
  const railBarMats: THREE.Matrix4[] = [];

  for (const side of [-1, 1]) {
    const stairCenterX = side * 4.5;

    for (let i = 0; i < numSteps; i++) {
      const h = (i + 1) * stepRise;
      const frontZ = -7.7 - i * stepRun;
      const centerZ = frontZ - stepRun * 0.5;
      pushBox(stageTopMat, stairCenterX, h * 0.5, centerZ, stairWidth, h, stepRun + 0.015);

      const nosingMat = i === numSteps - 1 ? stageNeonPrimaryMat : stageNeonSecondaryMat;
      pushBox(nosingMat, stairCenterX, h - 0.015, frontZ + 0.01, stairWidth - 0.12, 0.026, 0.028);
    }

    for (const rx of [stairCenterX - 0.96, stairCenterX + 0.96]) {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(rx, 0.47, -7.75);
      dummy.updateMatrix();
      railPostMats.push(dummy.matrix.clone());

      dummy.position.set(rx, 0.955, -7.75);
      dummy.updateMatrix();
      postCapMats.push(dummy.matrix.clone());

      dummy.position.set(rx, 1.55, -9.45);
      dummy.updateMatrix();
      railPostMats.push(dummy.matrix.clone());

      dummy.position.set(rx, 1.47, -8.6);
      dummy.rotation.set(railPitch, 0, 0);
      dummy.updateMatrix();
      railBarMats.push(dummy.matrix.clone());
    }
  }

  const addInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: THREE.Matrix4[]
  ): THREE.InstancedMesh => {
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    root.add(inst);
    return inst;
  };

  addInst(railPostGeo, brushedMetalMat, railPostMats);
  addInst(postCapGeo, stageNeonSecondaryMat, postCapMats);
  addInst(railBarGeo, brushedMetalMat, railBarMats);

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
  root.updateMatrixWorld(true);
  const deskMat4 = deskGroup.matrixWorld.clone();

  pushBox(boothWoodMat, 0, 0.49, -0.04, 3.26, 0.98, 0.86, 0, 0, 0, deskMat4);
  pushBox(darkMetalMat, 0, 1.015, 0, 3.42, 0.07, 1.02, 0, 0, 0, deskMat4);
  pushBox(stageNeonSecondaryMat, 0, 0.97, 0.51, 3.38, 0.025, 0.03, 0, 0, 0, deskMat4);
  for (const side of [-1, 1]) {
    pushBox(brushedMetalMat, side * 1.67, 0.51, -0.01, 0.08, 1.02, 0.96, 0, 0, 0, deskMat4);
  }

  // Faceted front illuminated LED fascia panel (fed by real 24-band FFT!)
  const fasciaFft = new Float32Array(24);
  const fasciaMat = trackMat(createLedFasciaMaterial(fasciaFft));
  const centerFasciaGeo = trackGeo(new THREE.PlaneGeometry(2.15, 0.88));
  const wingFasciaGeo = trackGeo(new THREE.PlaneGeometry(0.64, 0.88));

  const centerFascia = new THREE.Mesh(centerFasciaGeo, fasciaMat);
  centerFascia.position.set(0, 0.51, 0.46);
  centerFascia.rotation.x = -0.07;
  deskGroup.add(centerFascia);

  for (const side of [-1, 1]) {
    const wingFascia = new THREE.Mesh(wingFasciaGeo, fasciaMat);
    wingFascia.position.set(side * 1.37, 0.51, 0.36);
    wingFascia.rotation.y = side * 0.34;
    wingFascia.rotation.x = -0.06;
    deskGroup.add(wingFascia);
  }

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
  // 3. DETAILED DJ EQUIPMENT (Instanced VU meters, Cue Pads, Knobs, CDJ parts)
  // =========================================================================
  const equipGroup = new THREE.Group();
  equipGroup.position.set(0, 1.05, 0);
  deskGroup.add(equipGroup);
  root.updateMatrixWorld(true);
  const equipMat4 = equipGroup.matrixWorld.clone();

  // Dynamic CDJ canvas texture (redrawn on track/BPM change)
  const cdjCanvas = document.createElement('canvas');
  cdjCanvas.width = 256;
  cdjCanvas.height = 128;
  const cdjCtx = cdjCanvas.getContext('2d')!;
  drawCdjScreen(cdjCtx, 0, 124);
  const cdjScreenTex = trackTex(new THREE.CanvasTexture(cdjCanvas));
  cdjScreenTex.colorSpace = THREE.SRGBColorSpace;
  const cdjScreenMat = trackMat(new THREE.MeshBasicMaterial({ map: cdjScreenTex, toneMapped: false }));

  // Shared geometries across both CDJs
  const platterGeo = trackGeo(new THREE.CylinderGeometry(0.105, 0.112, 0.026, 24));
  const platterTopGeo = trackGeo(new THREE.CylinderGeometry(0.086, 0.086, 0.028, 20));
  const jogRingGeo = trackGeo(new THREE.TorusGeometry(0.095, 0.006, 8, 28));
  const jogMarkerGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.006, 0.072));
  const cdjScreenGeo = trackGeo(new THREE.PlaneGeometry(0.21, 0.075));
  const transportBtnGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 12));
  const playBtnMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x00ff66, toneMapped: false }));
  const cueBtnMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffaa00, toneMapped: false }));

  const jogWheelPivots: THREE.Group[] = [];
  const padColorsHex = [0x00e5ff, 0xff2e97, 0x00ff88, 0xffaa00, 0xa033ff, 0x00e5ff, 0xff2e97, 0x00ff88];

  // 16 Cue Pads -> 1 InstancedMesh!
  const cuePadGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.012, 0.024));
  const cuePadInstMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const cuePadInst = new THREE.InstancedMesh(cuePadGeo, cuePadInstMat, 16);
  equipGroup.add(cuePadInst);

  const playBtnMatrices: THREE.Matrix4[] = [];
  const cueBtnMatrices: THREE.Matrix4[] = [];
  let cuePadCursor = 0;

  for (const xPos of [-0.85, 0.85]) {
    const cdjMat4 = new THREE.Matrix4().makeTranslation(xPos, 0, 0.02).premultiply(equipMat4);

    // Chassis, face, screen housing, pitch track & cap -> instanced unit boxes
    pushBox(matteBlackMat, 0, 0.0375, 0, 0.36, 0.075, 0.44, 0, 0, 0, cdjMat4);
    pushBox(darkMetalMat, 0, 0.077, 0, 0.34, 0.008, 0.42, 0, 0, 0, cdjMat4);
    pushBox(matteBlackMat, 0, 0.11, -0.15, 0.24, 0.09, 0.025, 0.42, 0, 0, cdjMat4);
    pushBox(matteBlackMat, 0.135, 0.083, 0.02, 0.016, 0.008, 0.14, 0, 0, 0, cdjMat4);
    pushBox(brushedMetalMat, 0.135, 0.092, 0.01, 0.028, 0.018, 0.02, 0, 0, 0, cdjMat4);

    // Spinning jog wheel pivot (stays dynamic)
    const jogPivot = new THREE.Group();
    jogPivot.position.set(xPos - 0.02, 0.088, 0.05);
    equipGroup.add(jogPivot);
    jogWheelPivots.push(jogPivot);

    jogPivot.add(new THREE.Mesh(platterGeo, brushedMetalMat));
    jogPivot.add(new THREE.Mesh(platterTopGeo, matteBlackMat));

    const jogRing = new THREE.Mesh(jogRingGeo, stageNeonSecondaryMat);
    jogRing.rotation.x = Math.PI * 0.5;
    jogRing.position.y = 0.014;
    jogPivot.add(jogRing);

    const marker = new THREE.Mesh(jogMarkerGeo, stageNeonPrimaryMat);
    marker.position.set(0, 0.016, -0.04);
    jogPivot.add(marker);

    // Mini waveform screens (front + DJ-facing back)
    const screenMesh = new THREE.Mesh(cdjScreenGeo, cdjScreenMat);
    screenMesh.position.set(xPos, 0.115, -0.115);
    screenMesh.rotation.x = -0.35;
    equipGroup.add(screenMesh);

    const screenBack = new THREE.Mesh(cdjScreenGeo, cdjScreenMat);
    screenBack.position.set(xPos, 0.115, -0.145);
    screenBack.rotation.y = Math.PI;
    screenBack.rotation.x = -0.35;
    equipGroup.add(screenBack);

    // 8 RGB performance cue pads added into the single cuePadInst
    for (let p = 0; p < 8; p++) {
      const col = p % 4;
      const row = Math.floor(p / 4);
      dummy.position.set(xPos - 0.09 + col * 0.052, 0.085, 0.175 + row * 0.032);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cuePadInst.setMatrixAt(cuePadCursor, dummy.matrix);
      _instCol.setHex(padColorsHex[p]);
      cuePadInst.setColorAt(cuePadCursor, _instCol);
      cuePadCursor++;
    }

    // Transport buttons
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(xPos - 0.13, 0.085, 0.195);
    dummy.updateMatrix();
    playBtnMatrices.push(dummy.matrix.clone().premultiply(equipMat4));

    dummy.position.set(xPos - 0.13, 0.085, 0.155);
    dummy.updateMatrix();
    cueBtnMatrices.push(dummy.matrix.clone().premultiply(equipMat4));
  }
  cuePadInst.instanceMatrix.needsUpdate = true;
  if (cuePadInst.instanceColor) cuePadInst.instanceColor.needsUpdate = true;
  addInst(transportBtnGeo, playBtnMat, playBtnMatrices);
  addInst(transportBtnGeo, cueBtnMat, cueBtnMatrices);

  // Center 4-Channel DJ Mixer (x = 0)
  const mixerMat4 = new THREE.Matrix4().makeTranslation(0, 0, 0.02).premultiply(equipMat4);
  pushBox(matteBlackMat, 0, 0.041, 0, 0.44, 0.082, 0.44, 0, 0, 0, mixerMat4);
  pushBox(brushedMetalMat, 0, 0.09, 0.175, 0.018, 0.016, 0.024, 0, 0, 0, mixerMat4);

  const knobGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.018, 10));
  const darkKnobMats: THREE.Matrix4[] = [];
  const brushedKnobMats: THREE.Matrix4[] = [];

  for (let ch = 0; ch < 4; ch++) {
    const cx = -0.135 + ch * 0.09;
    for (let k = 0; k < 4; k++) {
      dummy.position.set(cx, 0.091, -0.15 + k * 0.042);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      const m = dummy.matrix.clone().premultiply(mixerMat4);
      if (k === 3) brushedKnobMats.push(m);
      else darkKnobMats.push(m);
    }
    pushBox(
      brushedMetalMat,
      cx,
      0.09,
      0.08 + (ch % 2 === 0 ? -0.02 : 0.02),
      0.022,
      0.016,
      0.014,
      0,
      0,
      0,
      mixerMat4
    );
  }
  addInst(knobGeo, darkMetalMat, darkKnobMats);
  addInst(knobGeo, brushedMetalMat, brushedKnobMats);

  // 42 LED VU Meter Bars (6 columns × 7 segments) -> 1 InstancedMesh!
  const vuSegGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.008, 0.012));
  const vuInstMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const vuInst = new THREE.InstancedMesh(vuSegGeo, vuInstMat, 42);
  equipGroup.add(vuInst);

  const vuXPositions = [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15];
  const vuBands: ReadonlyArray<'bass' | 'mid' | 'high' | 'energy'> = [
    'bass',
    'mid',
    'energy',
    'energy',
    'mid',
    'high',
  ];

  let vuCursor = 0;
  for (let c = 0; c < 6; c++) {
    for (let s = 0; s < 7; s++) {
      dummy.position.set(vuXPositions[c], 0.086, 0.05 - s * 0.021);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      vuInst.setMatrixAt(vuCursor, dummy.matrix);
      vuInst.setColorAt(vuCursor, _vuOff);
      vuCursor++;
    }
  }
  vuInst.instanceMatrix.needsUpdate = true;
  if (vuInst.instanceColor) vuInst.instanceColor.needsUpdate = true;

  // Angled Laptop Stand + Dynamic DJ Laptop Screen
  const laptopGroup = new THREE.Group();
  laptopGroup.position.set(-1.35, 0, -0.05);
  laptopGroup.rotation.y = 0.42;
  equipGroup.add(laptopGroup);
  root.updateMatrixWorld(true);
  const laptopMat4 = laptopGroup.matrixWorld.clone();

  pushBox(brushedMetalMat, 0, 0.007, 0, 0.24, 0.014, 0.24, 0, 0, 0, laptopMat4);
  pushBox(brushedMetalMat, 0, 0.12, -0.07, 0.04, 0.24, 0.03, 0.22, 0, 0, laptopMat4);
  pushBox(brushedMetalMat, 0, 0.23, 0, 0.32, 0.014, 0.22, 0.18, 0, 0, laptopMat4);
  pushBox(darkMetalMat, 0, 0.34, -0.105, 0.32, 0.21, 0.01, -0.16, 0, 0, laptopMat4);

  const laptopCanvas = document.createElement('canvas');
  laptopCanvas.width = 256;
  laptopCanvas.height = 160;
  const laptopCtx = laptopCanvas.getContext('2d')!;
  drawLaptopScreen(laptopCtx, 0, 124);
  const laptopTex = trackTex(new THREE.CanvasTexture(laptopCanvas));
  laptopTex.colorSpace = THREE.SRGBColorSpace;
  const laptopScreenMat = trackMat(new THREE.MeshBasicMaterial({ map: laptopTex, toneMapped: false }));
  const laptopScreenGeo = trackGeo(new THREE.PlaneGeometry(0.295, 0.185));
  const laptopScreen = new THREE.Mesh(laptopScreenGeo, laptopScreenMat);
  laptopScreen.position.set(0, 0.34, -0.098);
  laptopScreen.rotation.x = -0.16;
  laptopGroup.add(laptopScreen);

  // Booth Monitor Speakers on left & right corners of desk (shared geometries + instanced)
  const monStandGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.032, 0.22, 10));
  const monWooferGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.055, 0.018, 14));
  const monTweeterGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.016, 12));
  const monStandMats: THREE.Matrix4[] = [];
  const monWooferMats: THREE.Matrix4[] = [];
  const monTweeterMats: THREE.Matrix4[] = [];

  for (const side of [-1, 1]) {
    const mon = new THREE.Object3D();
    mon.position.set(side * 1.54, 0, 0.08);
    mon.rotation.y = side * -0.58;
    mon.updateMatrix();
    const monMat4 = mon.matrix.clone().premultiply(equipMat4);

    pushBox(matteBlackMat, 0, 0.36, 0, 0.24, 0.34, 0.24, -0.14, 0, 0, monMat4);
    pushBox(stageNeonSecondaryMat, 0, 0.48, -0.102, 0.022, 0.008, 0.008, 0, 0, 0, monMat4);

    dummy.scale.set(1, 1, 1);
    dummy.position.set(0, 0.11, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    monStandMats.push(dummy.matrix.clone().premultiply(monMat4));

    dummy.position.set(0, 0.31, -0.122);
    dummy.rotation.set(Math.PI * 0.5 - 0.14, 0, 0);
    dummy.updateMatrix();
    monWooferMats.push(dummy.matrix.clone().premultiply(monMat4));

    dummy.position.set(0, 0.44, -0.105);
    dummy.rotation.set(Math.PI * 0.5 - 0.14, 0, 0);
    dummy.updateMatrix();
    monTweeterMats.push(dummy.matrix.clone().premultiply(monMat4));
  }
  addInst(monStandGeo, darkMetalMat, monStandMats);
  addInst(monWooferGeo, monWooferMat, monWooferMats);
  addInst(monTweeterGeo, brushedMetalMat, monTweeterMats);

  // DJ Headphones resting on right side of desk
  const hpGroup = new THREE.Group();
  hpGroup.position.set(1.24, 0.028, 0.16);
  hpGroup.rotation.y = 0.65;
  equipGroup.add(hpGroup);
  const hpBandGeo = trackGeo(new THREE.TorusGeometry(0.085, 0.011, 8, 18, Math.PI));
  const hpCupGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.028, 12));
  const hpBand = new THREE.Mesh(hpBandGeo, darkMetalMat);
  hpBand.rotation.x = Math.PI * 0.5;
  hpGroup.add(hpBand);
  for (const s of [-1, 1]) {
    const cup = new THREE.Mesh(hpCupGeo, matteBlackMat);
    cup.rotation.z = Math.PI * 0.5;
    cup.position.set(s * 0.085, 0, 0);
    hpGroup.add(cup);
  }

  // =========================================================================
  // 4. GIANT LED VISUAL BACKDROP SCREEN (Cached Gradients & Scanline Overlay!)
  // =========================================================================
  const screenW = 11.6;
  const screenH = 4.3;
  const screenCenterY = 3.45;
  const screenZ = -15.2;

  pushBox(darkMetalMat, 0, screenCenterY, screenZ - 0.13, screenW + 0.36, screenH + 0.34, 0.24);
  for (const sx of [-4.6, -1.6, 1.6, 4.6]) {
    for (const sy of [2.1, 4.8]) {
      pushBox(darkMetalMat, sx, sy, screenZ - 0.48, 0.14, 0.14, 0.72);
    }
  }

  const LED_W = 512;
  const LED_H = 256;
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = LED_W;
  screenCanvas.height = LED_H;
  const screenCtx = screenCanvas.getContext('2d')!;

  // Pre-rendered scanline overlay (1 drawImage per frame instead of 64 fillRects!)
  const scanlineCanvas = createScanlineOverlayCanvas(LED_W, LED_H);

  // Cached CanvasGradients per (trackIndex, dmxProgram, hypeActive) key — ZERO per-tick allocations!
  const bgGradCache = new Map<string, CanvasGradient>();
  const barGradCache = new Map<string, CanvasGradient>();

  const getCachedGradients = (
    key: string,
    bgTop: string,
    bgBot: string,
    primary: string,
    secondary: string,
    accent: string
  ): { bg: CanvasGradient; bar: CanvasGradient } => {
    let bg = bgGradCache.get(key);
    if (!bg) {
      bg = screenCtx.createLinearGradient(0, 0, 0, LED_H);
      bg.addColorStop(0, bgTop);
      bg.addColorStop(0.55, '#070312');
      bg.addColorStop(1, bgBot);
      bgGradCache.set(key, bg);
    }
    let bar = barGradCache.get(key);
    if (!bar) {
      bar = screenCtx.createLinearGradient(0, LED_H - 142, 0, LED_H - 30);
      bar.addColorStop(0, accent);
      bar.addColorStop(0.45, secondary);
      bar.addColorStop(1, primary);
      barGradCache.set(key, bar);
    }
    return { bg, bar };
  };

  const screenTexture = trackTex(new THREE.CanvasTexture(screenCanvas));
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.minFilter = THREE.LinearFilter;
  screenTexture.magFilter = THREE.LinearFilter;

  const screenMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: screenTexture,
      toneMapped: false,
    })
  );
  const screenPlaneGeo = trackGeo(new THREE.PlaneGeometry(screenW, screenH));
  const screenPlane = new THREE.Mesh(screenPlaneGeo, screenMat);
  screenPlane.position.set(0, screenCenterY, screenZ + 0.005);
  root.add(screenPlane);

  colliders.push({
    minX: -6.1,
    maxX: 6.1,
    minZ: -15.9,
    maxZ: -15.05,
    minY: 0,
    maxY: 6.0,
    id: 'dj-led-backdrop',
  });

  const EQ_BARS = 32;
  const eqValues = new Float32Array(EQ_BARS);
  const eqPeaks = new Float32Array(EQ_BARS);

  const HYPE_DURATION = 3.6;
  let hypeTimer = 0;
  let latchedBeat = false;
  let cueFlashTimer = 0;
  let nextCuePadIdx = 0;
  let lastScreenTrackIdx = -1;
  let lastScreenBpmKey = -1;

  function renderLedScreen(
    audio: AudioReactiveState,
    elapsed: number,
    lightingProgram: LightingProgram
  ): void {
    const pal = TRACK_PALETTES[Math.abs(audio.trackIndex) % TRACK_PALETTES.length];
    const hypeActive = hypeTimer > 0.05;
    const hypeNorm = Math.min(1, hypeTimer / HYPE_DURATION);
    const effectiveDrop = audio.isDrop || hypeActive;
    const isBuildup = audio.section === 'buildup' && !hypeActive;
    const isBeatNow = latchedBeat;
    latchedBeat = false;

    const w = LED_W;
    const h = LED_H;
    const cx = w * 0.5;
    const cy = h * 0.5;

    // Resolve unified DMX + track palette
    let pPrimary = pal.primary;
    let pSecondary = pal.secondary;
    let pAccent = pal.accent;
    let pBgTop = pal.bgTop;
    let pBgBot = pal.bgBot;

    if (hypeActive) {
      pBgTop = '#062638';
      pAccent = '#c8fbff';
    } else if (lightingProgram === 'cyber-strobe') {
      pPrimary = '#00f5ff';
      pSecondary = '#00ff88';
      pAccent = '#d6fcff';
      pBgTop = '#041a24';
      pBgBot = '#03080e';
    } else if (lightingProgram === 'velvet-chill') {
      pPrimary = '#ff9b3d';
      pSecondary = '#ff528b';
      pAccent = '#c77dff';
      pBgTop = '#220b1f';
      pBgBot = '#0a0310';
    } else if (lightingProgram === 'rave-overdrive') {
      pPrimary = '#ff33cc';
      pSecondary = '#00ffea';
      pAccent = '#ffee44';
      pBgTop = '#1f0633';
      pBgBot = '#080214';
    }

    const gradKey = `${audio.trackIndex}|${lightingProgram}|${hypeActive ? 1 : 0}`;
    const { bg: bgGrad, bar: barGrad } = getCachedGradients(
      gradKey,
      pBgTop,
      pBgBot,
      pPrimary,
      pSecondary,
      pAccent
    );

    // 1. Background (cached gradient)
    screenCtx.fillStyle = bgGrad;
    screenCtx.fillRect(0, 0, w, h);

    // 2. Pulsing Geometric Neon Tunnel
    const speed = hypeActive
      ? 2.85
      : isBuildup
        ? 1.3 + audio.buildupProgress * 1.4
        : audio.isDrop
          ? 1.85
          : 0.95;
    const ringCount = 8;
    const sides =
      audio.trackIndex === 1
        ? 4
        : audio.trackIndex === 2
          ? 6
          : audio.trackIndex === 3
            ? 5
            : audio.trackIndex === 4
              ? 3
              : 8;
    const rotBase = elapsed * (hypeActive ? 1.05 : audio.isDrop ? 0.55 : 0.22);

    screenCtx.save();
    screenCtx.translate(cx, cy);
    for (let r = 0; r < ringCount; r++) {
      const phase = (r / ringCount + elapsed * speed * 0.35) % 1.0;
      const scale = Math.pow(phase, 1.75) * 290 + 18;
      const alpha = Math.sin(phase * Math.PI) * (0.45 + audio.energy * 0.5 + hypeNorm * 0.35);
      const pulseBoost = 1.0 + audio.bass * 0.14 + hypeNorm * 0.12 + (isBeatNow ? 0.05 : 0);

      screenCtx.beginPath();
      for (let s = 0; s <= sides; s++) {
        const ang = (s / sides) * Math.PI * 2 + rotBase + r * 0.12;
        const px = Math.cos(ang) * scale * 1.45 * pulseBoost;
        const py = Math.sin(ang) * scale * 0.85 * pulseBoost;
        if (s === 0) screenCtx.moveTo(px, py);
        else screenCtx.lineTo(px, py);
      }
      screenCtx.closePath();
      screenCtx.strokeStyle =
        hypeActive && r % 2 === 1 ? '#88f8ff' : r % 2 === 0 ? pPrimary : pSecondary;
      screenCtx.globalAlpha = Math.min(1, alpha);
      screenCtx.lineWidth = effectiveDrop ? 3.2 : 2.0;
      screenCtx.stroke();
    }
    screenCtx.restore();

    // 3. Radial beat shockwave ring
    const shockR = audio.beatPhase * 260;
    const shockAlpha =
      Math.max(0, 1.0 - audio.beatPhase) * (0.35 + audio.bass * 0.55 + hypeNorm * 0.35);
    if (shockAlpha > 0.02) {
      screenCtx.save();
      screenCtx.strokeStyle = hypeActive ? '#b8fbff' : pAccent;
      screenCtx.globalAlpha = Math.min(1, shockAlpha);
      screenCtx.lineWidth = 3 + audio.bass * 4 + hypeNorm * 3;
      screenCtx.beginPath();
      screenCtx.ellipse(cx, cy, shockR * 1.4, shockR * 0.72, 0, 0, Math.PI * 2);
      screenCtx.stroke();
      screenCtx.restore();
    }

    // 4. Real 32-Band FFT Spectrum Equalizer Bars (zero per-bar gradient allocs!)
    const barGap = 2;
    const totalBarW = (w - 40) / EQ_BARS;
    const barW = totalBarW - barGap;
    const yBottom = h - 30;
    const fft = audio.fftBands;

    screenCtx.fillStyle = barGrad;
    screenCtx.globalAlpha = 0.88;

    for (let i = 0; i < EQ_BARS; i++) {
      // Symmetrical center-bass -> outer-treble mapping of real 32-band FFT
      const mirrorIdx = Math.min(
        fft.length - 1,
        Math.floor(Math.abs(i - (EQ_BARS - 1) * 0.5) * 2)
      );
      let target = fft.length > 0 ? fft[mirrorIdx] : audio.energy;
      if (effectiveDrop) {
        target = target * 1.18 + (isBeatNow || hypeActive ? 0.22 : 0);
      }
      target = Math.min(1.0, Math.max(0.05, target));

      if (target > eqValues[i]) {
        eqValues[i] += (target - eqValues[i]) * 0.6;
      } else {
        eqValues[i] += (target - eqValues[i]) * 0.24;
      }
      if (eqValues[i] > eqPeaks[i]) {
        eqPeaks[i] = eqValues[i];
      } else {
        eqPeaks[i] = Math.max(eqValues[i], eqPeaks[i] - 0.022);
      }

      const barH = eqValues[i] * 112;
      const x = 20 + i * totalBarW;
      screenCtx.fillRect(x, yBottom - barH, barW, barH);
    }

    // Batch peak caps with a single fillStyle switch
    screenCtx.fillStyle = '#ffffff';
    screenCtx.globalAlpha = 0.9;
    for (let i = 0; i < EQ_BARS; i++) {
      const x = 20 + i * totalBarW;
      const peakY = yBottom - eqPeaks[i] * 112 - 4;
      screenCtx.fillRect(x, peakY, barW, 2.5);
    }

    // 5. Center Typography (crisp 2-pass glow — ZERO expensive CPU shadowBlur!)
    const beatPunch = Math.pow(Math.max(0, 1.0 - audio.beatPhase * 2.4), 2.0);
    const titleScale =
      1.0 + beatPunch * 0.06 + (effectiveDrop ? 0.065 : 0) + hypeNorm * 0.05 + (isBeatNow ? 0.02 : 0);
    const headline =
      hypeActive && Math.floor(elapsed * 4.5) % 2 === 0
        ? 'DROP IT!'
        : isBuildup
          ? 'BUILDUP...'
          : 'VELVET PULSE';

    screenCtx.save();
    screenCtx.translate(cx, cy - 18);
    screenCtx.scale(titleScale, titleScale);
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.font =
      hypeActive && headline === 'DROP IT!'
        ? '900 56px "Inter", "Helvetica Neue", Arial, sans-serif'
        : '900 44px "Inter", "Helvetica Neue", Arial, sans-serif';

    const glitchOffset = effectiveDrop ? 3.8 + beatPunch * 3.2 : 1.5 + audio.bass * 1.5;

    // Pass 1: Soft outer neon halo stroke (fast alternative to shadowBlur = 28)
    screenCtx.globalAlpha = effectiveDrop ? 0.38 : 0.25;
    screenCtx.lineWidth = effectiveDrop ? 9 : 5;
    screenCtx.strokeStyle = hypeActive ? '#00f6ff' : audio.isDrop ? pAccent : pPrimary;
    screenCtx.strokeText(headline, 0, 0);

    // Chromatic aberration ghost layers
    screenCtx.globalAlpha = effectiveDrop ? 0.82 : 0.45;
    screenCtx.fillStyle = pPrimary;
    screenCtx.fillText(headline, -glitchOffset, 0);

    screenCtx.fillStyle = hypeActive ? '#80f8ff' : pSecondary;
    screenCtx.fillText(headline, glitchOffset, 0);

    // Pass 2: Crisp glowing core headline
    screenCtx.globalAlpha = effectiveDrop ? 1.0 : 0.88 + beatPunch * 0.12;
    screenCtx.fillStyle = effectiveDrop && (beatPunch > 0.45 || hypeActive) ? '#ffffff' : '#f4eeff';
    screenCtx.fillText(headline, 0, 0);
    screenCtx.restore();

    // Optional buildup progress gauge bar beneath headline
    if (isBuildup) {
      screenCtx.save();
      screenCtx.globalAlpha = 0.85;
      screenCtx.fillStyle = '#180d2c';
      screenCtx.fillRect(cx - 110, cy + 16, 220, 6);
      screenCtx.fillStyle = pAccent;
      screenCtx.fillRect(cx - 110, cy + 16, 220 * audio.buildupProgress, 6);
      screenCtx.restore();
    }

    // 6. Track ticker bar at bottom
    screenCtx.save();
    screenCtx.globalAlpha = 0.84;
    screenCtx.fillStyle = '#05040c';
    screenCtx.fillRect(0, h - 24, w, 24);
    screenCtx.fillStyle = hypeActive ? '#80f8ff' : pSecondary;
    screenCtx.fillRect(0, h - 24, w, 1.5);
    screenCtx.font = 'bold 12px monospace';
    screenCtx.fillStyle = '#e8f4ff';
    screenCtx.textAlign = 'left';
    const trackLabel = (audio.trackName || 'VELVET PULSE').toUpperCase();
    screenCtx.fillText(`NOW PLAYING // ${trackLabel}`, 16, h - 8);
    screenCtx.textAlign = 'right';
    screenCtx.fillStyle = hypeActive ? '#80f8ff' : audio.isDrop ? pAccent : pPrimary;
    const statusTag = hypeActive
      ? '● CRYO HYPE DROP'
      : isBuildup
        ? '● BUILDUP'
        : audio.isDrop
          ? '● DROP LIVE'
          : '● LIVE MIX';
    screenCtx.fillText(`${Math.round(audio.bpm || 124)} BPM  ${statusTag}`, w - 16, h - 8);
    screenCtx.restore();

    // 7. Cached scanline overlay blit (1 drawImage instead of 64 fillRects)
    screenCtx.globalAlpha = 1.0;
    screenCtx.drawImage(scanlineCanvas, 0, 0);

    screenTexture.needsUpdate = true;
  }

  // =========================================================================
  // 5. MASSIVE CLUB SPEAKER STACKS & SUBWOOFERS (Instanced — 70 parts -> ~9 draw calls!)
  // =========================================================================
  const surroundGeo = trackGeo(new THREE.TorusGeometry(0.28, 0.036, 10, 22));
  const coneGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.27, 0.075, 20, 1, true));
  coneGeo.rotateX(-Math.PI * 0.5);
  const dustCapGeo = trackGeo(
    new THREE.SphereGeometry(0.105, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)
  );
  dustCapGeo.rotateX(Math.PI * 0.5);

  const surroundMatrices: THREE.Matrix4[] = [];
  const wooferBaseWorld: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion; forward: THREE.Vector3 }> = [];

  function addSpeakerStack(x: number, z: number, yaw: number): void {
    const stack = new THREE.Object3D();
    stack.position.set(x, 0, z);
    stack.rotation.y = yaw;
    stack.updateMatrix();
    const stackMat4 = stack.matrix.clone();
    const stackQuat = stack.quaternion.clone();
    const stackFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(stackQuat);

    // Steel isolation plinth
    pushBox(darkMetalMat, 0, 0.04, 0, 1.78, 0.08, 1.15, 0, 0, 0, stackMat4);

    // Twin stacked dual-18" subwoofer cabinets
    for (let row = 0; row < 2; row++) {
      const subY = 0.53 + row * 0.9;
      pushBox(speakerCabinetMat, 0, subY, 0, 1.7, 0.86, 1.06, 0, 0, 0, stackMat4);
      pushBox(darkMetalMat, 0, subY + 0.42, 0, 1.74, 0.04, 1.1, 0, 0, 0, stackMat4);
      pushBox(matteBlackMat, 0, subY, 0.51, 1.56, 0.74, 0.06, 0, 0, 0, stackMat4);
      pushBox(stageNeonSecondaryMat, 0.75, subY + 0.34, 0.535, 0.035, 0.015, 0.02, 0, 0, 0, stackMat4);

      for (const wx of [-0.41, 0.41]) {
        dummy.position.set(wx, subY, 0.545);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        surroundMatrices.push(dummy.matrix.clone().premultiply(stackMat4));

        const worldBase = new THREE.Vector3(wx, subY, 0.535).applyMatrix4(stackMat4);
        wooferBaseWorld.push({ pos: worldBase, quat: stackQuat, forward: stackFwd });
      }
    }

    // 3 Splayed Line-Array Enclosures
    for (let m = 0; m < 3; m++) {
      const ay = 2.15 + m * 0.56;
      const tilt = 0.08 + m * 0.05;
      const arr = new THREE.Object3D();
      arr.position.set(0, ay, -0.05 + m * 0.04);
      arr.rotation.x = tilt;
      arr.updateMatrix();
      const arrMat4 = arr.matrix.clone().premultiply(stackMat4);

      pushBox(speakerCabinetMat, 0, 0, 0, 1.48, 0.48, 0.78, 0, 0, 0, arrMat4);
      pushBox(speakerGrilleMat, 0, 0, 0.385, 1.36, 0.4, 0.04, 0, 0, 0, arrMat4);
      for (const sx of [-0.76, 0.76]) {
        pushBox(brushedMetalMat, sx, 0, 0.25, 0.05, 0.52, 0.14, 0, 0, 0, arrMat4);
      }
      if (m === 2) {
        pushBox(stageNeonPrimaryMat, 0, 0.21, 0.405, 0.28, 0.018, 0.02, 0, 0, 0, arrMat4);
      }
    }

    // Top steel flying bumper frame
    pushBox(brushedMetalMat, 0, 3.68, 0.04, 1.56, 0.08, 0.86, 0, 0, 0, stackMat4);
  }

  addSpeakerStack(-7.8, -11.5, 0.34);
  addSpeakerStack(7.8, -11.5, -0.34);

  addInst(surroundGeo, coneSurroundMat, surroundMatrices);

  // 8 animated subwoofer cones + dust caps -> 2 InstancedMeshes!
  const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, wooferBaseWorld.length);
  const dustCapInst = new THREE.InstancedMesh(dustCapGeo, matteBlackMat, wooferBaseWorld.length);
  root.add(coneInst, dustCapInst);

  const updateWooferMatrices = (offset: number): void => {
    for (let i = 0; i < wooferBaseWorld.length; i++) {
      const w = wooferBaseWorld[i];
      _tmpPos.copy(w.pos).addScaledVector(w.forward, offset);
      _tmpMatrix.compose(_tmpPos, w.quat, _tmpScale);
      coneInst.setMatrixAt(i, _tmpMatrix);

      _tmpPos.addScaledVector(w.forward, -0.02);
      _tmpMatrix.compose(_tmpPos, w.quat, _tmpScale);
      dustCapInst.setMatrixAt(i, _tmpMatrix);
    }
    coneInst.instanceMatrix.needsUpdate = true;
    dustCapInst.instanceMatrix.needsUpdate = true;
  };
  updateWooferMatrices(0);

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

  // Rear Fill Speakers mounted high at (±10.5, 5.5, 2.5)
  const targetFloor = new THREE.Vector3(0, 1.4, -3.0);
  const rearYokeGeo = trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8));
  const rearYokeMats: THREE.Matrix4[] = [];
  for (const sx of [-10.5, 10.5]) {
    const rearFill = new THREE.Object3D();
    rearFill.position.set(sx, 5.5, 2.5);
    rearFill.lookAt(targetFloor);
    rearFill.updateMatrix();
    const rfMat4 = rearFill.matrix.clone();

    pushBox(speakerCabinetMat, 0, 0, 0, 0.68, 0.96, 0.54, 0, 0, 0, rfMat4);
    pushBox(speakerGrilleMat, 0, 0, 0.265, 0.58, 0.84, 0.04, 0, 0, 0, rfMat4);
    pushBox(stageNeonSecondaryMat, 0, 0.44, 0.28, 0.06, 0.015, 0.02, 0, 0, 0, rfMat4);

    dummy.position.set(sx, 6.0, 2.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rearYokeMats.push(dummy.matrix.clone());
  }
  addInst(rearYokeGeo, darkMetalMat, rearYokeMats);

  // Flush all batched static boxes into 1 InstancedMesh per material!
  for (const [mat, matrices] of boxBuckets) {
    addInst(unitBoxGeo, mat, matrices);
  }

  const speakerPositions = [
    new THREE.Vector3(-7.8, 2.0, -11.5),
    new THREE.Vector3(7.8, 2.0, -11.5),
  ];

  // =========================================================================
  // 6. STAGE-EDGE CO2 CRYO JET NOZZLES, CONSOLE PEDESTAL & VOLUMETRIC PLUMES
  // =========================================================================
  const cryoLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.25,
      roughness: 0.22,
    })
  );

  const nozzleXs = [-2.8, 2.8];
  const nozzleBaseGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.08, 0.28));
  const nozzleBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.064, 0.34, 14));
  const nozzleCollarGeo = trackGeo(new THREE.TorusGeometry(0.056, 0.012, 8, 18));

  const nozzleBaseMats: THREE.Matrix4[] = [];
  const nozzleBarrelMats: THREE.Matrix4[] = [];
  const nozzleCollarMats: THREE.Matrix4[] = [];

  for (const nx of nozzleXs) {
    dummy.position.set(nx, 1.14, -9.6);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    nozzleBaseMats.push(dummy.matrix.clone());

    const pivot = new THREE.Object3D();
    pivot.position.set(nx, 1.22, -9.6);
    pivot.rotation.x = 0.36;
    pivot.updateMatrix();

    dummy.position.set(0, 0.14, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    nozzleBarrelMats.push(dummy.matrix.clone().premultiply(pivot.matrix));

    dummy.position.set(0, 0.29, 0);
    dummy.rotation.set(Math.PI * 0.5, 0, 0);
    dummy.updateMatrix();
    nozzleCollarMats.push(dummy.matrix.clone().premultiply(pivot.matrix));
  }
  addInst(nozzleBaseGeo, darkMetalMat, nozzleBaseMats);
  addInst(nozzleBarrelGeo, brushedMetalMat, nozzleBarrelMats);
  addInst(nozzleCollarGeo, cryoLedMat, nozzleCollarMats);

  // CO2 Cryo FX Trigger Pedestal beside DJ desk on stage (2.0, 1.1, -11.2)
  const fxStand = new THREE.Group();
  fxStand.position.set(2.0, 1.1, -11.2);
  root.add(fxStand);

  const fxBaseMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 16)),
    darkMetalMat
  );
  fxBaseMesh.position.y = 0.03;
  fxStand.add(fxBaseMesh);

  const fxPostMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.042, 0.05, 0.86, 12)),
    brushedMetalMat
  );
  fxPostMesh.position.y = 0.46;
  fxStand.add(fxPostMesh);

  const fxDeckMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.09, 0.26)),
    matteBlackMat
  );
  fxDeckMesh.position.set(0, 0.91, 0);
  fxDeckMesh.rotation.x = 0.22;
  fxStand.add(fxDeckMesh);

  const fxButtonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00f6ff,
      emissive: 0x00f6ff,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    })
  );
  const fxButton = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.055, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    fxButtonMat
  );
  fxButton.position.set(0, 0.955, 0.01);
  fxStand.add(fxButton);

  // Volumetric Billowing CO2 Cryo Particle Jets (240 preallocated puffs)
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

  const cryoGeo = trackGeo(new THREE.BufferGeometry());
  const cryoPosAttr = new THREE.BufferAttribute(cryoPositions, 3);
  const cryoAlphaAttr = new THREE.BufferAttribute(cryoAlphas, 1);
  const cryoSizeAttr = new THREE.BufferAttribute(cryoSizes, 1);
  cryoGeo.setAttribute('position', cryoPosAttr);
  cryoGeo.setAttribute('aAlpha', cryoAlphaAttr);
  cryoGeo.setAttribute('aSize', cryoSizeAttr);

  const cryoMat = trackMat(
    new THREE.ShaderMaterial({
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
    })
  );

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
    for (let k = 0; k < 18; k++) {
      spawnCryoPuff(k % 2);
    }
  }

  function getHypeFactor(): number {
    if (hypeTimer <= 0) return 0;
    return Math.min(1, hypeTimer / 1.4);
  }

  // =========================================================================
  // 7. INTERACTABLES: Track Switch, CO2 Cannon + Live DJ Booth Controls!
  // =========================================================================
  interactables.push(
    {
      id: 'dj-track-switch',
      label: 'Request Next DJ Track',
      position: new THREE.Vector3(0, 1.8, -10.45),
      radius: 2.6,
      onInteract: (ctx) => {
        const next = ctx.cycleTrack();
        ctx.showToast('DJ switched track: ' + next, 4200);
      },
    },
    {
      id: 'dj-hype-cannon',
      label: 'Fire CO2 Cryo Cannon & Hype Drop',
      position: new THREE.Vector3(2.0, 2.05, -11.2),
      radius: 2.1,
      onInteract: (ctx) => {
        ctx.triggerHypeBurst();
        ctx.showToast('CO2 CRYO CANNONS FIRED — THE CROWD GOES WILD!', 4200);
      },
    },
    {
      id: 'dj-buildup-drop',
      label: 'Trigger DJ Filter Buildup & Drop',
      position: new THREE.Vector3(-1.35, 2.15, -11.4),
      radius: 1.7,
      onInteract: (ctx) => {
        ctx.triggerDjBuildup();
      },
    },
    {
      id: 'dj-cue-pads',
      label: 'Trigger Beat-Quantized DJ Cue Pad FX',
      position: new THREE.Vector3(0.0, 2.15, -11.6),
      radius: 1.7,
      getLabel: () => `Launch DJ Cue Pad FX (${CUE_PAD_NAMES[nextCuePadIdx]})`,
      onInteract: (ctx) => {
        const pad = nextCuePadIdx;
        nextCuePadIdx = (nextCuePadIdx + 1) % CUE_PAD_NAMES.length;
        cueFlashTimer = 0.45;
        ctx.triggerDjCuePad(pad);
        ctx.showToast(`Cue Pad FX: ${CUE_PAD_NAMES[pad]}!`, 2800);
      },
    },
    {
      id: 'dj-tempo-nudge',
      label: 'Nudge DJ Deck Tempo (±8%)',
      position: new THREE.Vector3(1.05, 2.15, -11.45),
      radius: 1.7,
      onInteract: (ctx) => {
        ctx.nudgeDjTempo();
      },
    }
  );

  // Initial palette + frame 0 screen render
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
    section: 'drop',
    buildupProgress: 0,
    dropTriggered: false,
    fftBands: new Float32Array(32),
    acousticZone: 'interior',
  };
  renderLedScreen(initAudio, 0, 'neon-pulse');

  let canvasAccum = 0;

  function update(
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    lightingProgram: LightingProgram = 'neon-pulse'
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);

    // Always latch beats & tick hype timer even if culled so state stays accurate
    if (audio.isBeat) {
      latchedBeat = true;
    }
    if (cueFlashTimer > 0) {
      cueFlashTimer = Math.max(0, cueFlashTimer - safeDt);
    }
    if (hypeTimer > 0) {
      hypeTimer = Math.max(0, hypeTimer - safeDt);
      if (hypeTimer > HYPE_DURATION - 2.55) {
        const bursts = Math.max(2, Math.round(safeDt * 130));
        for (let b = 0; b < bursts; b++) {
          spawnCryoPuff(b % 2);
        }
      }
    }

    // Off-zone culling: skip expensive LED canvas uploads & booth animations outside Main Hall / Mezzanine
    const inMainView =
      audio.acousticZone === 'interior' ||
      audio.acousticZone === 'mezzanine' ||
      audio.acousticZone === 'vestibule';
    if (!inMainView) {
      if (cryoPoints.visible) cryoPoints.visible = false;
      return;
    }

    // Dynamic CDJ & Laptop Screen texture updates whenever track or BPM changes
    const bpmKey = Math.round((audio.bpm || 124) * 10);
    if (audio.trackIndex !== lastScreenTrackIdx || bpmKey !== lastScreenBpmKey) {
      lastScreenTrackIdx = audio.trackIndex;
      lastScreenBpmKey = bpmKey;
      drawCdjScreen(cdjCtx, audio.trackIndex, audio.bpm || 124);
      cdjScreenTex.needsUpdate = true;
      drawLaptopScreen(laptopCtx, audio.trackIndex, audio.bpm || 124);
      laptopTex.needsUpdate = true;
    }

    const pal = TRACK_PALETTES[Math.abs(audio.trackIndex) % TRACK_PALETTES.length];

    // Unified DMX palette override
    if (lightingProgram === 'cyber-strobe') {
      _targetA.setHex(0x00f5ff);
      _targetB.setHex(0x00ff88);
      _targetAccent.setHex(0xb8fcff);
    } else if (lightingProgram === 'velvet-chill') {
      _targetA.setHex(0xff9b3d);
      _targetB.setHex(0xff528b);
      _targetAccent.setHex(0xb255ff);
    } else if (lightingProgram === 'rave-overdrive') {
      const baseHue = (elapsed * 0.24) % 1.0;
      _targetA.setHSL(baseHue, 1.0, 0.56);
      _targetB.setHSL((baseHue + 0.45) % 1.0, 1.0, 0.56);
      _targetAccent.setHSL((baseHue + 0.22) % 1.0, 1.0, 0.6);
    } else {
      _targetA.setHex(pal.primaryHex);
      _targetB.setHex(pal.secondaryHex);
      _targetAccent.setHex(pal.accentHex);
    }

    const colorLerp = Math.min(1, safeDt * (lightingProgram === 'rave-overdrive' ? 7.5 : 3.5));
    _colorA.lerp(_targetA, colorLerp);
    _colorB.lerp(_targetB, colorLerp);
    _colorAccent.lerp(_targetAccent, colorLerp);

    const beatPunch = Math.pow(Math.max(0, 1.0 - audio.beatPhase * 2.2), 2.0);
    stageNeonPrimaryMat.color.copy(_colorA);
    stageNeonPrimaryMat.emissive.copy(_colorA);
    stageNeonPrimaryMat.emissiveIntensity =
      (lightingProgram === 'velvet-chill' ? 0.92 : 1.12) +
      audio.bass * 0.5 +
      (audio.isDrop ? beatPunch * 0.38 : 0);

    stageNeonSecondaryMat.color.copy(_colorB);
    stageNeonSecondaryMat.emissive.copy(_colorB);
    stageNeonSecondaryMat.emissiveIntensity =
      (lightingProgram === 'velvet-chill' ? 0.88 : 1.08) + audio.high * 0.44 + beatPunch * 0.22;

    // Feed real FFT into 24-column DJ desk LED fascia (mirrored center bass -> outer treble)
    const fft = audio.fftBands;
    for (let i = 0; i < 24; i++) {
      const mirrorIdx = Math.min(fft.length - 1, Math.floor(Math.abs(i - 11.5) * 2.5));
      fasciaFft[i] = fft.length > 0 ? fft[mirrorIdx] : audio.energy;
    }
    fasciaMat.uniforms.uTime.value = elapsed;
    fasciaMat.uniforms.uBass.value = audio.bass;
    fasciaMat.uniforms.uBeatPhase.value = audio.beatPhase;
    fasciaMat.uniforms.uDrop.value = audio.isDrop ? 1.0 : 0.0;
    (fasciaMat.uniforms.uColorA.value as THREE.Color).copy(_colorA);
    (fasciaMat.uniforms.uColorB.value as THREE.Color).copy(_colorB);

    // Spin CDJ jog wheels synced to live BPM
    const jogSpeed = ((audio.bpm || 124) / 60) * 1.4;
    for (let i = 0; i < jogWheelPivots.length; i++) {
      jogWheelPivots[i].rotation.y -= safeDt * jogSpeed * (i === 0 ? 1.0 : 0.94);
    }

    // Update single InstancedMesh for all 16 RGB cue pads
    const activePad = Math.floor(audio.barPhase * 8) % 8;
    for (let i = 0; i < 16; i++) {
      const idx = i % 8;
      if (idx === activePad || cueFlashTimer > 0.15) {
        cuePadInst.setColorAt(i, _whiteCol);
      } else {
        _instCol.setHex(padColorsHex[idx]).multiplyScalar(0.55 + beatPunch * 0.45);
        cuePadInst.setColorAt(i, _instCol);
      }
    }
    if (cuePadInst.instanceColor) cuePadInst.instanceColor.needsUpdate = true;

    // Update single InstancedMesh for all 42 Mixer LED VU meters
    let vuIdx = 0;
    for (let c = 0; c < 6; c++) {
      const band = vuBands[c];
      const val =
        band === 'bass'
          ? audio.bass
          : band === 'mid'
            ? audio.mid
            : band === 'high'
              ? audio.high
              : audio.energy;
      const jitter = 0.1 * Math.sin(elapsed * 14.0 + c * 0.7);
      const level = Math.min(1, Math.max(0.05, val * 1.15 + beatPunch * 0.25 + jitter));
      const litCount = Math.round(level * 7);

      for (let s = 0; s < 7; s++) {
        if (s < litCount) {
          vuInst.setColorAt(vuIdx, s >= 6 ? _vuRed : s >= 4 ? _vuAmber : _vuGreen);
        } else {
          vuInst.setColorAt(vuIdx, _vuOff);
        }
        vuIdx++;
      }
    }
    if (vuInst.instanceColor) vuInst.instanceColor.needsUpdate = true;

    // Physically thump instanced subwoofer cones on bass + kick transient
    const kickExcursion = Math.min(1, audio.bass * 0.85 + beatPunch * 0.55);
    updateWooferMatrices(kickExcursion * 0.048);

    // Update CO2 Cryo particle plumes
    if (hypeTimer > 0 && !cryoPoints.visible) {
      cryoPoints.visible = true;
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

          cryoSizes[i] = 0.35 + t * 2.15;
          cryoAlphas[i] =
            Math.sin(Math.min(1, t * 4.0) * Math.PI * 0.5) * Math.pow(1.0 - t, 1.45);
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

    // Update Giant LED Backdrop CanvasTexture at ~30fps (only in Main Hall / Mezzanine!)
    canvasAccum += safeDt;
    if (canvasAccum >= 1 / 30) {
      canvasAccum = canvasAccum % (1 / 30);
      renderLedScreen(audio, elapsed, lightingProgram);
    }
  }

  function dispose(): void {
    scene.remove(root);
    bgGradCache.clear();
    barGradCache.clear();
    for (let i = 0; i < disposableGeos.length; i++) {
      disposableGeos[i].dispose();
    }
    for (let i = 0; i < disposableMats.length; i++) {
      disposableMats[i].dispose();
    }
    for (let i = 0; i < disposableTexs.length; i++) {
      disposableTexs[i].dispose();
    }
  }

  return {
    colliders,
    interactables,
    speakerPositions,
    triggerHypeBurst,
    getHypeFactor,
    update,
    dispose,
  };
}
