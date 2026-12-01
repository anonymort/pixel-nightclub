import * as THREE from 'three';
import type { AudioReactiveState, LightingProgram, TextureLibrary } from '../types';

export interface LightingProgramInfo {
  id: LightingProgram;
  label: string;
}

export interface ClubLightingResult {
  cycleLightingProgram: () => LightingProgramInfo;
  getLightingProgram: () => LightingProgramInfo;
  update: (dt: number, audio: AudioReactiveState, elapsed: number, hypeFactor?: number) => void;
  dispose: () => void;
}

const LIGHTING_PROGRAMS: readonly LightingProgramInfo[] = [
  { id: 'neon-pulse', label: 'Neon Pulse' },
  { id: 'cyber-strobe', label: 'Cyber Strobe' },
  { id: 'velvet-chill', label: 'Velvet Chill' },
  { id: 'rave-overdrive', label: 'Rave Overdrive' },
] as const;

interface LightPalette {
  beamA: number;
  beamB: number;
  laserA: number;
  laserB: number;
  washA: number;
  washB: number;
}

const LIGHT_PALETTES: readonly LightPalette[] = [
  // 0: Velvet Pulse — Deep House
  {
    beamA: 0xff2e97,
    beamB: 0x00e5ff,
    laserA: 0x00ff99,
    laserB: 0x00e5ff,
    washA: 0xff2e97,
    washB: 0x00ccff,
  },
  // 1: Subzero — Berlin Techno
  {
    beamA: 0x00f0ff,
    beamB: 0xff1e56,
    laserA: 0x00f0ff,
    laserB: 0xff1e56,
    washA: 0x00c8ff,
    washB: 0xff1744,
  },
  // 2: Neon Mirage — Synthwave
  {
    beamA: 0xff2a85,
    beamB: 0xa033ff,
    laserA: 0x00ffd5,
    laserB: 0xff2a85,
    washA: 0xff3b9a,
    washB: 0x8b3dff,
  },
  // 3: Midnight Two-Step — UK Garage
  {
    beamA: 0x9b4dff,
    beamB: 0x00ffaa,
    laserA: 0x00ffaa,
    laserB: 0xffcc44,
    washA: 0x9b4dff,
    washB: 0x00e5a0,
  },
  // 4: Velvet After-Hours — Liquid DnB
  {
    beamA: 0x2299ff,
    beamB: 0xff4d94,
    laserA: 0x7df9ff,
    laserB: 0xff4d94,
    washA: 0x2299ff,
    washB: 0xff4d94,
  },
];

// Scratch objects for zero per-frame allocations
const _beamColA = new THREE.Color();
const _beamColB = new THREE.Color();
const _tgtBeamA = new THREE.Color();
const _tgtBeamB = new THREE.Color();
const _laserColA = new THREE.Color();
const _laserColB = new THREE.Color();
const _tgtLaserA = new THREE.Color();
const _tgtLaserB = new THREE.Color();
const _washCol = new THREE.Color();
const _tempCol = new THREE.Color();
const _rainbowCol = new THREE.Color();
const _cryoTint = new THREE.Color(0x90f8ff);

function createVolumetricBeamMaterial(initialColor: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(initialColor) },
      uIntensity: { value: 0.45 },
      uPhase: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uPhase;

      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        float along = 1.0 - vUv.y;
        float lenFade = pow(clamp(1.0 - along, 0.0, 1.0), 1.45);
        float apexFade = smoothstep(0.0, 0.04, along);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = abs(dot(normalize(vNormalWorld), viewDir));
        float fresnel = pow(ndotv, 1.75);

        float floorFade = smoothstep(0.02, 0.65, vWorldPos.y);

        float smoke1 = 0.5 + 0.5 * sin(vWorldPos.y * 1.4 - uTime * 0.75 + vWorldPos.x * 0.6 + uPhase);
        float smoke2 = 0.5 + 0.5 * cos(vWorldPos.z * 1.1 + uTime * 0.52 - vWorldPos.y * 0.9);
        float haze = 0.74 + 0.26 * (smoke1 * 0.6 + smoke2 * 0.4);

        float coreHotspot = exp(-along * 5.0) * pow(ndotv, 3.0) * 0.55;

        float alpha = (lenFade * apexFade * fresnel * haze + coreHotspot * apexFade) * floorFade * uIntensity;
        alpha = clamp(alpha, 0.0, 0.58);

        vec3 col = mix(uColor, vec3(1.0), coreHotspot * 0.28);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createFloorPoolMaterial(initialColor: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(initialColor) },
      uIntensity: { value: 0.35 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float glow = exp(-d * d * 3.8) * smoothstep(1.0, 0.2, d);
        float alpha = glow * uIntensity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

function createLaserFanMaterial(initialColor: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(initialColor) },
      uIntensity: { value: 0.5 },
      uSpread: { value: 1.0 },
      uDrop: { value: 0.0 },
      uSeed: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uSpread;
      uniform float uDrop;
      uniform float uSeed;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        float dist = vUv.y;
        float halfWidth = mix(0.02, 0.5 * uSpread, dist);
        float centeredX = (vUv.x - 0.5) / max(halfWidth, 0.005);

        float fanMask = smoothstep(1.02, 0.92, abs(centeredX));

        float rayCount = mix(9.0, 13.0, uDrop);
        float waveShift = sin(uTime * 1.9 + uSeed) * 0.15;
        float rayCoord = (centeredX + waveShift) * rayCount;
        float rayLine = pow(max(0.0, cos(rayCoord * 3.14159)), 24.0);

        float sheetMist = 0.085 * (0.65 + 0.35 * sin(vWorldPos.z * 0.9 - uTime * 2.2 + uSeed));
        float distFade = smoothstep(0.0, 0.04, dist) * pow(clamp(1.0 - dist * 0.85, 0.0, 1.0), 1.25);
        float shimmer = 0.82 + 0.18 * sin(uTime * 26.0 + centeredX * 9.0 + uSeed * 5.0);

        float alpha = (rayLine * 0.92 + sheetMist) * fanMask * distFade * shimmer * uIntensity;
        alpha = clamp(alpha, 0.0, 0.88);

        vec3 col = mix(uColor, vec3(1.0), rayLine * 0.48);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createHazePoints(scene: THREE.Scene): {
  points: THREE.Points;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
} {
  const count = 600;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  let s = 1337;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (rand() - 0.5) * 24.0;
    positions[i * 3 + 1] = 0.5 + rand() * 5.5;
    positions[i * 3 + 2] = -14.0 + rand() * 19.0;

    seeds[i * 3 + 0] = rand() * Math.PI * 2;
    seeds[i * 3 + 1] = 0.65 + rand() * 1.45;
    seeds[i * 3 + 2] = 0.35 + rand() * 0.85;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0.3 },
      uColorA: { value: new THREE.Color(0xff2e97) },
      uColorB: { value: new THREE.Color(0x00e5ff) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uEnergy;
      varying float vMix;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        float t = uTime * aSeed.z + aSeed.x;
        p.x += sin(t * 0.45 + p.y * 0.4) * 0.55;
        p.y += cos(t * 0.35 + p.x * 0.25) * 0.32 + sin(uTime * 1.8 + aSeed.x) * uEnergy * 0.08;
        p.z += sin(t * 0.38 + p.z * 0.3) * 0.55;

        p.y = clamp(p.y, 0.35, 6.1);

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float dist = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp((28.0 * aSeed.y) / dist, 1.5, 16.0);

        vMix = 0.5 + 0.5 * sin(aSeed.x + p.z * 0.2);
        float centerBoost = 1.0 - smoothstep(2.0, 14.0, length(p.xz - vec2(0.0, -4.5)));
        vAlpha = (0.14 + centerBoost * 0.22) * (0.75 + uEnergy * 0.5);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying float vMix;
      varying float vAlpha;

      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float soft = pow(1.0 - d, 2.2);
        vec3 col = mix(uColorA, uColorB, vMix);
        col = mix(col, vec3(0.92, 0.94, 1.0), 0.38);
        gl_FragColor = vec4(col, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'ClubHazeDustMotes';
  points.frustumCulled = false;
  scene.add(points);
  return { points, geo, mat };
}

export function buildClubLighting(
  scene: THREE.Scene,
  textures: TextureLibrary
): ClubLightingResult {
  const root = new THREE.Group();
  root.name = 'ClubLightingRig';
  scene.add(root);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  const trussMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.metal,
      color: 0x262a34,
      roughness: 0.38,
      metalness: 0.86,
    })
  );
  const fixtureMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x13151c,
      roughness: 0.45,
      metalness: 0.72,
    })
  );

  // =========================================================================
  // 1. OVERHEAD BOX-TRUSS RIG & INSTANCED SUSPENSION CABLES
  // =========================================================================
  const trussY = 5.6;
  const trussH = 0.28;
  const trussW = 0.28;

  const trussSegments: Array<{ x1: number; z1: number; x2: number; z2: number }> = [
    { x1: -6.5, z1: -12.0, x2: 6.5, z2: -12.0 },
    { x1: -6.5, z1: 1.65, x2: 6.5, z2: 1.65 },
    { x1: -6.5, z1: -12.0, x2: -6.5, z2: 1.65 },
    { x1: 6.5, z1: -12.0, x2: 6.5, z2: 1.65 },
    { x1: -6.5, z1: -7.5, x2: 6.5, z2: -7.5 },
    { x1: -6.5, z1: -2.8, x2: 6.5, z2: -2.8 },
  ];

  const chordMatrices: THREE.Matrix4[] = [];
  const strutMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const seg of trussSegments) {
    const dx = seg.x2 - seg.x1;
    const dz = seg.z2 - seg.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const mx = (seg.x1 + seg.x2) * 0.5;
    const mz = (seg.z1 + seg.z2) * 0.5;

    for (const oy of [-trussH * 0.5, trussH * 0.5]) {
      for (const ox of [-trussW * 0.5, trussW * 0.5]) {
        const perpX = Math.cos(angle) * ox;
        const perpZ = -Math.sin(angle) * ox;
        dummy.position.set(mx + perpX, trussY + oy, mz + perpZ);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(0.036, 0.036, len);
        dummy.updateMatrix();
        chordMatrices.push(dummy.matrix.clone());
      }
    }

    const bays = Math.max(4, Math.floor(len / 0.85));
    const step = len / bays;
    for (let i = 0; i < bays; i++) {
      const frac = (i + 0.5) / bays;
      const bx = seg.x1 + dx * frac;
      const bz = seg.z1 + dz * frac;
      const sign = i % 2 === 0 ? 1 : -1;

      for (const side of [-1, 1]) {
        const ox = side * trussW * 0.5;
        const perpX = Math.cos(angle) * ox;
        const perpZ = -Math.sin(angle) * ox;
        dummy.position.set(bx + perpX, trussY, bz + perpZ);
        dummy.rotation.set(sign * 0.55, angle, 0);
        dummy.scale.set(0.018, Math.hypot(trussH, step * 0.7), 0.018);
        dummy.updateMatrix();
        strutMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const chordInst = new THREE.InstancedMesh(unitBoxGeo, trussMat, chordMatrices.length);
  chordMatrices.forEach((m, idx) => chordInst.setMatrixAt(idx, m));
  chordInst.instanceMatrix.needsUpdate = true;
  root.add(chordInst);

  const strutInst = new THREE.InstancedMesh(unitBoxGeo, trussMat, strutMatrices.length);
  strutMatrices.forEach((m, idx) => strutInst.setMatrixAt(idx, m));
  strutInst.instanceMatrix.needsUpdate = true;
  root.add(strutInst);

  // 8 Vertical steel suspension cables -> 1 InstancedMesh!
  const cableGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 6));
  const cableNodes: Array<[number, number]> = [
    [-6.5, -12.0],
    [6.5, -12.0],
    [-6.5, -7.5],
    [6.5, -7.5],
    [-6.5, -2.8],
    [6.5, -2.8],
    [-6.5, 1.65],
    [6.5, 1.65],
  ];
  const cableInst = new THREE.InstancedMesh(cableGeo, trussMat, cableNodes.length);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  for (let i = 0; i < cableNodes.length; i++) {
    dummy.position.set(cableNodes[i][0], 6.05, cableNodes[i][1]);
    dummy.updateMatrix();
    cableInst.setMatrixAt(i, dummy.matrix);
  }
  cableInst.instanceMatrix.needsUpdate = true;
  root.add(cableInst);

  // =========================================================================
  // 2. LINEAR NEON CEILING & STAGE ARCH ACCENT TUBES (2 InstancedMeshes!)
  // =========================================================================
  const neonTubeAMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2e97,
      emissive: 0xff2e97,
      emissiveIntensity: 1.25,
      roughness: 0.22,
    })
  );
  const neonTubeBMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.25,
      roughness: 0.22,
    })
  );

  const neonAInst = new THREE.InstancedMesh(unitBoxGeo, neonTubeAMat, 3);
  const neonASpecs: Array<[number, number, number, number, number, number]> = [
    [0, trussY - 0.16, -12.0, 12.8, 0.035, 0.035],
    [0, trussY - 0.16, 1.65, 12.8, 0.035, 0.035],
    [0, 5.66, -15.1, 12.14, 0.045, 0.045],
  ];
  dummy.rotation.set(0, 0, 0);
  neonASpecs.forEach(([x, y, z, sx, sy, sz], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    neonAInst.setMatrixAt(i, dummy.matrix);
  });
  neonAInst.instanceMatrix.needsUpdate = true;
  root.add(neonAInst);

  const neonBInst = new THREE.InstancedMesh(unitBoxGeo, neonTubeBMat, 4);
  const neonBSpecs: Array<[number, number, number, number, number, number]> = [
    [-6.5, trussY - 0.16, -5.175, 0.035, 0.035, 13.5],
    [6.5, trussY - 0.16, -5.175, 0.035, 0.035, 13.5],
    [-6.05, 3.4, -15.1, 0.045, 4.5, 0.045],
    [6.05, 3.4, -15.1, 0.045, 4.5, 0.045],
  ];
  neonBSpecs.forEach(([x, y, z, sx, sy, sz], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    neonBInst.setMatrixAt(i, dummy.matrix);
  });
  neonBInst.instanceMatrix.needsUpdate = true;
  root.add(neonBInst);

  // =========================================================================
  // 3. 8 MOVING-HEAD DMX SPOTLIGHTS (Shared Geometries + Trig Floor Projection!)
  // =========================================================================
  interface MovingHeadRig {
    yoke: THREE.Group;
    head: THREE.Group;
    lensMat: THREE.MeshBasicMaterial;
    beamMesh: THREE.Mesh;
    beamMat: THREE.ShaderMaterial;
    poolMesh: THREE.Mesh;
    poolMat: THREE.ShaderMaterial;
    mountPos: THREE.Vector3;
    side: number;
    index: number;
    useSecondary: boolean;
  }

  const movingHeads: MovingHeadRig[] = [];

  const fixtureSpecs: Array<{ x: number; z: number; side: number; secondary: boolean }> = [
    { x: -4.2, z: -11.9, side: -1, secondary: false },
    { x: 4.2, z: -11.9, side: 1, secondary: true },
    { x: -5.4, z: -7.5, side: -1, secondary: true },
    { x: 5.4, z: -7.5, side: 1, secondary: false },
    { x: -5.4, z: -2.8, side: -1, secondary: false },
    { x: 5.4, z: -2.8, side: 1, secondary: true },
    { x: -3.8, z: 1.55, side: -1, secondary: true },
    { x: 3.8, z: 1.55, side: 1, secondary: false },
  ];

  // Shared geometries across all 8 fixtures (zero redundant allocations)
  const baseGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.12, 0.24));
  const yokeBridgeGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.04, 0.08));
  const armGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.28, 0.08));
  const headBodyGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.28, 12));
  const lensGeo = trackGeo(new THREE.CircleGeometry(0.095, 14));
  const beamGeo = trackGeo(new THREE.CylinderGeometry(0.105, 1.38, 9.5, 18, 1, true));
  beamGeo.translate(0, -4.75, 0);
  const poolGeo = trackGeo(new THREE.PlaneGeometry(3.2, 3.2));
  poolGeo.rotateX(-Math.PI * 0.5);

  // Instance all 8 static clamp bases in 1 draw call
  const mountY = trussY - 0.19;
  const baseInst = new THREE.InstancedMesh(baseGeo, fixtureMat, fixtureSpecs.length);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  fixtureSpecs.forEach((spec, idx) => {
    dummy.position.set(spec.x, mountY, spec.z);
    dummy.updateMatrix();
    baseInst.setMatrixAt(idx, dummy.matrix);
  });
  baseInst.instanceMatrix.needsUpdate = true;
  root.add(baseInst);

  fixtureSpecs.forEach((spec, idx) => {
    const yoke = new THREE.Group();
    yoke.position.set(spec.x, mountY - 0.06, spec.z);
    root.add(yoke);

    yoke.add(new THREE.Mesh(yokeBridgeGeo, fixtureMat));
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(armGeo, fixtureMat);
      arm.position.set(s * 0.145, -0.15, 0);
      yoke.add(arm);
    }

    const head = new THREE.Group();
    head.position.set(0, -0.24, 0);
    yoke.add(head);

    head.add(new THREE.Mesh(headBodyGeo, fixtureMat));

    const initialHex = spec.secondary ? LIGHT_PALETTES[0].beamB : LIGHT_PALETTES[0].beamA;
    const lensMat = trackMat(new THREE.MeshBasicMaterial({ color: initialHex, toneMapped: false }));
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.rotation.x = Math.PI * 0.5;
    lens.position.y = -0.142;
    head.add(lens);

    const beamMat = trackMat(createVolumetricBeamMaterial(initialHex));
    beamMat.uniforms.uPhase.value = idx * 1.17;
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = -0.14;
    beamMesh.frustumCulled = false;
    head.add(beamMesh);

    const poolMat = trackMat(createFloorPoolMaterial(initialHex));
    const poolMesh = new THREE.Mesh(poolGeo, poolMat);
    poolMesh.position.set(spec.x * 0.5, 0.032, spec.z * 0.5);
    root.add(poolMesh);

    movingHeads.push({
      yoke,
      head,
      lensMat,
      beamMesh,
      beamMat,
      poolMesh,
      poolMat,
      mountPos: new THREE.Vector3(spec.x, mountY - 0.3, spec.z),
      side: spec.side,
      index: idx,
      useSecondary: spec.secondary,
    });
  });

  // =========================================================================
  // 4. SWEEPING CLUB LASER ARRAY (Shared Geometries!)
  // =========================================================================
  interface LaserRig {
    pivot: THREE.Group;
    fanMesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    apertureMat: THREE.MeshBasicMaterial;
    side: number;
  }
  const lasers: LaserRig[] = [];

  const laserPlaneGeo = trackGeo(new THREE.PlaneGeometry(15.0, 16.5, 1, 1));
  laserPlaneGeo.rotateX(Math.PI * 0.5);
  laserPlaneGeo.translate(0, 0, 8.25);

  const laserBodyGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.24, 0.36));
  const laserRodGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 8));
  const laserApertureGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.035, 0.02));

  for (const side of [-1, 1]) {
    const projGroup = new THREE.Group();
    projGroup.position.set(side * 3.2, 5.2, -14.2);
    root.add(projGroup);

    projGroup.add(new THREE.Mesh(laserBodyGeo, fixtureMat));

    const mountRod = new THREE.Mesh(laserRodGeo, trussMat);
    mountRod.position.set(0, 0.65, 0);
    projGroup.add(mountRod);

    const initLaserHex = side < 0 ? LIGHT_PALETTES[0].laserA : LIGHT_PALETTES[0].laserB;
    const apertureMat = trackMat(
      new THREE.MeshBasicMaterial({ color: initLaserHex, toneMapped: false })
    );
    const aperture = new THREE.Mesh(laserApertureGeo, apertureMat);
    aperture.position.set(0, 0, 0.185);
    projGroup.add(aperture);

    const fanPivot = new THREE.Group();
    fanPivot.position.set(0, 0, 0.18);
    projGroup.add(fanPivot);

    const laserMat = trackMat(createLaserFanMaterial(initLaserHex));
    laserMat.uniforms.uSeed.value = side < 0 ? 0.0 : 2.4;

    const fanMesh = new THREE.Mesh(laserPlaneGeo, laserMat);
    fanMesh.frustumCulled = false;
    fanPivot.add(fanMesh);

    lasers.push({ pivot: fanPivot, fanMesh, mat: laserMat, apertureMat, side });
  }

  // =========================================================================
  // 5. STROBE LIGHT BARS ALONG THE TRUSS (Instanced housings + shared LED face geo!)
  // =========================================================================
  const strobeSpecs: Array<{ x: number; y: number; z: number; faceDir: number }> = [
    { x: -2.0, y: trussY - 0.16, z: -11.9, faceDir: 1 },
    { x: 2.0, y: trussY - 0.16, z: -11.9, faceDir: 1 },
    { x: -2.2, y: trussY - 0.16, z: -2.8, faceDir: 1 },
    { x: 2.2, y: trussY - 0.16, z: -2.8, faceDir: 1 },
    { x: -2.0, y: trussY - 0.16, z: 1.55, faceDir: -1 },
    { x: 2.0, y: trussY - 0.16, z: 1.55, faceDir: -1 },
  ];

  const strobeHousingGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.1, 0.14));
  const strobeHousingInst = new THREE.InstancedMesh(strobeHousingGeo, fixtureMat, strobeSpecs.length);
  const strobeFaceGeo = trackGeo(new THREE.BoxGeometry(0.98, 0.055, 0.03));
  const strobeFaceMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const strobeFaceInst = new THREE.InstancedMesh(strobeFaceGeo, strobeFaceMat, strobeSpecs.length);

  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  strobeSpecs.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y, sp.z);
    dummy.updateMatrix();
    strobeHousingInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sp.x, sp.y - 0.015, sp.z + sp.faceDir * 0.068);
    dummy.updateMatrix();
    strobeFaceInst.setMatrixAt(i, dummy.matrix);
    strobeFaceInst.setColorAt(i, _tempCol.setHex(0x161a24));
  });
  strobeHousingInst.instanceMatrix.needsUpdate = true;
  strobeFaceInst.instanceMatrix.needsUpdate = true;
  if (strobeFaceInst.instanceColor) strobeFaceInst.instanceColor.needsUpdate = true;
  root.add(strobeHousingInst, strobeFaceInst);

  // =========================================================================
  // 6. SMART REAL DYNAMIC LIGHTS (1 Hemi + 4 PointLights, NO shadows)
  // =========================================================================
  const hemiLight = new THREE.HemisphereLight(0x7c8cff, 0x4a2f4a, 0.96);
  root.add(hemiLight);

  const danceFloorLight = new THREE.PointLight(0xff2e97, 20, 22, 1.4);
  danceFloorLight.position.set(0, 4.8, -2.5);
  root.add(danceFloorLight);

  const djStageLight = new THREE.PointLight(0x00e5ff, 16, 16, 1.45);
  djStageLight.position.set(0, 4.1, -11.6);
  root.add(djStageLight);

  const barFillLight = new THREE.PointLight(0xff9466, 19, 17, 1.35);
  barFillLight.position.set(-10.2, 4.1, -1.0);
  root.add(barFillLight);

  const vipFillLight = new THREE.PointLight(0xd888ff, 24, 17, 1.35);
  vipFillLight.position.set(11.2, 4.2, -1.2);
  root.add(vipFillLight);

  // =========================================================================
  // 7. FLOATING CLUB HAZE / DUST MOTES (600 GPU particles)
  // =========================================================================
  const haze = createHazePoints(scene);
  disposableGeos.push(haze.geo);
  disposableMats.push(haze.mat);

  let programIndex = 0;
  // Continuous beat-synced clock (zero BPM drift!)
  let musicalTime = 0;
  let lastEffectsVisible = true;

  function getLightingProgram(): LightingProgramInfo {
    return LIGHTING_PROGRAMS[programIndex];
  }

  function cycleLightingProgram(): LightingProgramInfo {
    programIndex = (programIndex + 1) % LIGHTING_PROGRAMS.length;
    return LIGHTING_PROGRAMS[programIndex];
  }

  _beamColA.setHex(LIGHT_PALETTES[0].beamA);
  _beamColB.setHex(LIGHT_PALETTES[0].beamB);
  _laserColA.setHex(LIGHT_PALETTES[0].laserA);
  _laserColB.setHex(LIGHT_PALETTES[0].laserB);

  function setVolumetricVisibility(visible: boolean): void {
    if (lastEffectsVisible === visible) return;
    lastEffectsVisible = visible;
    haze.points.visible = visible;
    for (let i = 0; i < movingHeads.length; i++) {
      movingHeads[i].beamMesh.visible = visible;
      if (!visible) movingHeads[i].poolMesh.visible = false;
    }
    for (let i = 0; i < lasers.length; i++) {
      lasers[i].fanMesh.visible = visible;
    }
  }

  function update(
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    hypeFactor = 0
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const bpm = audio.bpm || 124;
    const beatsPerSec = bpm / 60;
    musicalTime += safeDt * beatsPerSec;

    // Off-zone culling: hide volumetric cones, laser fans, floor pools, and haze points outside Main Hall/Mezzanine/Vestibule
    const zone = audio.acousticZone;
    const effectsVisible = zone === 'interior' || zone === 'mezzanine' || zone === 'vestibule';
    setVolumetricVisibility(effectsVisible);

    // Also dim Main Hall point lights when completely outside in isolated rooms so PBR fragments skip wasted work
    if (!effectsVisible) {
      danceFloorLight.visible = false;
      djStageLight.visible = false;
      barFillLight.visible = false;
      vipFillLight.visible = false;
      return;
    }
    danceFloorLight.visible = true;
    djStageLight.visible = true;
    barFillLight.visible = true;
    vipFillLight.visible = true;

    const program = LIGHTING_PROGRAMS[programIndex].id;
    const pal = LIGHT_PALETTES[Math.abs(audio.trackIndex) % LIGHT_PALETTES.length];
    const isHyped = hypeFactor > 0.08;
    const isBuildup = audio.section === 'buildup' && !isHyped;
    const isHighEnergy = audio.isDrop || isHyped;

    // Target beam & laser palette per active DMX Lighting Program
    if (program === 'neon-pulse') {
      _tgtBeamA.setHex(pal.beamA);
      _tgtBeamB.setHex(pal.beamB);
      _tgtLaserA.setHex(pal.laserA);
      _tgtLaserB.setHex(pal.laserB);
    } else if (program === 'cyber-strobe') {
      _tgtBeamA.setHex(0x00f5ff);
      _tgtBeamB.setHex(0x00ff88);
      _tgtLaserA.setHex(0x00ff99);
      _tgtLaserB.setHex(0xb8fcff);
    } else if (program === 'velvet-chill') {
      _tgtBeamA.setHex(0xff9b3d);
      _tgtBeamB.setHex(0xff528b);
      _tgtLaserA.setHex(0xb255ff);
      _tgtLaserB.setHex(0xff8a5c);
    } else {
      const baseHue = (musicalTime * 0.12) % 1.0;
      _tgtBeamA.setHSL(baseHue, 1.0, 0.56);
      _tgtBeamB.setHSL((baseHue + 0.45) % 1.0, 1.0, 0.56);
      _tgtLaserA.setHSL((baseHue + 0.22) % 1.0, 1.0, 0.58);
      _tgtLaserB.setHSL((baseHue + 0.72) % 1.0, 1.0, 0.58);
    }

    const lerpRate = Math.min(1, safeDt * (program === 'rave-overdrive' ? 8.0 : 4.2));
    _beamColA.lerp(_tgtBeamA, lerpRate);
    _beamColB.lerp(_tgtBeamB, lerpRate);
    _laserColA.lerp(_tgtLaserA, lerpRate);
    _laserColB.lerp(_tgtLaserB, lerpRate);

    const beatPunch = Math.pow(Math.max(0, 1.0 - audio.beatPhase * 2.2), 2.0);
    const barRad = audio.barPhase * Math.PI * 2.0;
    const beatRad = audio.beatPhase * Math.PI * 2.0;
    const beatQuarter = Math.floor(audio.barPhase * 4);

    // Linear neon ceiling & stage arch tubes
    const neonIntensityBoost =
      program === 'velvet-chill' ? -0.18 : program === 'rave-overdrive' ? 0.28 : 0;
    neonTubeAMat.color.copy(_beamColA);
    neonTubeAMat.emissive.copy(_beamColA);
    neonTubeAMat.emissiveIntensity =
      1.08 +
      neonIntensityBoost +
      audio.bass * 0.45 +
      (isHighEnergy ? beatPunch * 0.35 + hypeFactor * 0.35 : 0);

    neonTubeBMat.color.copy(_beamColB);
    neonTubeBMat.emissive.copy(_beamColB);
    neonTubeBMat.emissiveIntensity =
      1.05 + neonIntensityBoost + audio.high * 0.42 + beatPunch * 0.22 + hypeFactor * 0.35;

    // Beat-synced DMX Pattern Selection (16-beat cues synced to BPM!)
    const cue = isHighEnergy ? 3 : Math.floor(musicalTime / 16) % 3;

    for (let i = 0; i < movingHeads.length; i++) {
      const mh = movingHeads[i];
      const phase = i * 0.785;
      let targetPan = 0;
      let targetTilt = 0.38;

      if (isBuildup) {
        // Dramatic converging upward tension beams during musical buildup
        const bProg = audio.buildupProgress;
        targetPan = mh.side * (-0.22 - bProg * 0.32) + Math.sin(barRad * 2 + phase) * 0.25;
        targetTilt = 0.16 + (1.0 - bProg) * 0.42 + beatPunch * 0.08;
      } else if (program === 'velvet-chill' && !isHyped) {
        targetPan = mh.side * -0.45 + Math.sin(musicalTime * 0.2 + phase) * 0.38;
        targetTilt = 0.48 + Math.cos(musicalTime * 0.25 + i * 0.5) * 0.16;
      } else if (program === 'cyber-strobe') {
        // Crisp geometric DMX snaps quantized strictly to eighth/quarter beats (zero BPM drift!)
        const stepQuant = Math.floor(musicalTime * 1.0 + (i % 2)) * 0.85;
        targetPan = mh.side * -0.42 + Math.sin(stepQuant) * 0.62;
        targetTilt = 0.34 + ((i + beatQuarter) % 2) * 0.34 + beatPunch * 0.1;
      } else if (program === 'rave-overdrive') {
        const t = musicalTime * 1.25 + phase;
        targetPan = mh.side * -0.35 + Math.sin(t) * 0.88;
        targetTilt = 0.32 + Math.cos(t * 1.5) * 0.36 + beatPunch * 0.18;
      } else if (cue === 0) {
        targetPan = mh.side * -0.55 + Math.sin(barRad + phase) * 0.45;
        targetTilt = 0.46 + Math.cos(barRad * 1.5 + i * 0.6) * 0.24;
      } else if (cue === 1) {
        const breathe = Math.sin(barRad);
        targetPan = mh.side * (-0.35 + breathe * 0.48);
        targetTilt = 0.38 + (0.5 + 0.5 * breathe) * 0.34;
      } else if (cue === 2) {
        const t = musicalTime * 0.5 + phase;
        targetPan = Math.sin(t) * 0.85;
        targetTilt = 0.42 + Math.cos(t * 1.5) * 0.28;
      } else {
        const speedMult = isHyped ? 1.5 : 1.0;
        const snap = Math.sin(beatRad * speedMult + (i % 2) * Math.PI);
        targetPan = mh.side * (-0.4 + Math.sin(musicalTime * 1.0 * speedMult + phase) * 0.72);
        targetTilt = 0.36 + snap * 0.34 + beatPunch * 0.16;
      }

      const actuatorSpeed = isHyped
        ? 13.5
        : program === 'cyber-strobe'
          ? 14.0
          : program === 'rave-overdrive'
            ? 12.0
            : program === 'velvet-chill'
              ? 2.6
              : audio.isDrop
                ? 9.5
                : 5.0;
      const smooth = Math.min(1, safeDt * actuatorSpeed);
      const pan = mh.yoke.rotation.y + (targetPan - mh.yoke.rotation.y) * smooth;
      const tilt = mh.head.rotation.x + (targetTilt - mh.head.rotation.x) * smooth;
      mh.yoke.rotation.y = pan;
      mh.head.rotation.x = tilt;

      let activeCol: THREE.Color;
      if (program === 'rave-overdrive') {
        _rainbowCol.setHSL((musicalTime * 0.16 + i * 0.125) % 1.0, 1.0, 0.56);
        activeCol = _rainbowCol;
      } else if (program === 'cyber-strobe' && beatPunch > 0.62 && i % 2 === 0) {
        _tempCol.setHex(0xe8fcff);
        activeCol = _tempCol;
      } else {
        const swap = isHighEnergy && audio.beatPhase > 0.5;
        const useB = swap ? !mh.useSecondary : mh.useSecondary;
        activeCol = useB ? _beamColB : _beamColA;
      }

      mh.lensMat.color.copy(activeCol);
      (mh.beamMat.uniforms.uColor.value as THREE.Color).copy(activeCol);
      mh.beamMat.uniforms.uTime.value = elapsed;

      const progBeamScale =
        program === 'velvet-chill'
          ? 0.82
          : program === 'rave-overdrive'
            ? 1.24
            : program === 'cyber-strobe'
              ? 1.12
              : 1.0;
      const beamIntensity =
        (0.34 +
          audio.energy * 0.22 +
          beatPunch * (isHighEnergy || program === 'rave-overdrive' ? 0.3 : 0.14) +
          hypeFactor * 0.18 +
          audio.buildupProgress * 0.14) *
        progBeamScale;
      mh.beamMat.uniforms.uIntensity.value = beamIntensity;

      // Exact analytic ray projection from precomputed mountPos + pan/tilt trig
      // (eliminates 16/frame getWorldQuaternion / getWorldPosition calls!)
      const sinTilt = Math.sin(tilt);
      const dirX = -sinTilt * Math.sin(pan);
      const dirY = -Math.cos(tilt);
      const dirZ = -sinTilt * Math.cos(pan);

      if (dirY < -0.12) {
        const ox = mh.mountPos.x;
        const oy = mh.mountPos.y;
        const oz = mh.mountPos.z;

        // First test intersection with raised DJ stage deck (y = 1.12, x in [-5.5..5.5], z in [-15.4..-9.45])
        const tStage = (1.12 - oy) / dirY;
        const stageHitX = ox + dirX * tStage;
        const stageHitZ = oz + dirZ * tStage;
        const hitsStage =
          tStage > 0 &&
          tStage < 11.5 &&
          stageHitX >= -5.5 &&
          stageHitX <= 5.5 &&
          stageHitZ >= -15.4 &&
          stageHitZ <= -9.45;

        if (hitsStage) {
          mh.poolMesh.visible = true;
          mh.poolMesh.position.set(stageHitX, 1.12, stageHitZ);
          const scale = 0.72 + tStage * 0.12;
          mh.poolMesh.scale.set(scale, 1, scale);
          (mh.poolMat.uniforms.uColor.value as THREE.Color).copy(activeCol);
          mh.poolMat.uniforms.uIntensity.value = beamIntensity * 0.52;
        } else {
          const tFloor = (0.032 - oy) / dirY;
          const hitX = ox + dirX * tFloor;
          const hitZ = oz + dirZ * tFloor;
          // Prevent floor pool from clipping underneath the DJ stage footprint
          const underStage = hitX > -5.55 && hitX < 5.55 && hitZ > -15.5 && hitZ < -9.45;
          const insideHall =
            !underStage &&
            hitX > -12.5 &&
            hitX < 12.5 &&
            hitZ > -14.8 &&
            hitZ < 5.0 &&
            tFloor > 0 &&
            tFloor < 13.0;
          mh.poolMesh.visible = insideHall;
          if (insideHall) {
            mh.poolMesh.position.set(hitX, 0.032, hitZ);
            const scale = 0.75 + tFloor * 0.12;
            mh.poolMesh.scale.set(scale, 1, scale);
            (mh.poolMat.uniforms.uColor.value as THREE.Color).copy(activeCol);
            mh.poolMat.uniforms.uIntensity.value = beamIntensity * 0.52;
          }
        }
      } else {
        mh.poolMesh.visible = false;
      }
    }

    // Sweeping Club Laser Array (BPM-synced!)
    for (let i = 0; i < lasers.length; i++) {
      const lz = lasers[i];
      const speedMult =
        program === 'rave-overdrive'
          ? 2.0
          : program === 'cyber-strobe'
            ? 1.4
            : program === 'velvet-chill'
              ? 0.45
              : 1.0;
      const pitchSpeed = (isHyped ? 1.8 : audio.isDrop ? 1.25 : 0.5) * speedMult;
      const pitchBase = 0.075 + 0.045 * Math.sin(musicalTime * pitchSpeed + i * Math.PI);
      const rollAmp =
        program === 'cyber-strobe' ? 0.06 : program === 'rave-overdrive' ? 0.24 : 0.16;
      const rollTilt =
        Math.sin(musicalTime * (isHyped ? 1.5 : audio.isDrop ? 1.0 : 0.35) * speedMult + i * 1.4) *
        rollAmp;
      const yawSweep =
        lz.side * -0.14 +
        Math.cos(musicalTime * (isHyped ? 0.7 : 0.35) * speedMult + i * 1.2) * 0.14;

      lz.pivot.rotation.set(pitchBase, yawSweep, rollTilt);

      const lCol = i === 0 ? _laserColA : _laserColB;
      lz.apertureMat.color.copy(lCol);
      (lz.mat.uniforms.uColor.value as THREE.Color).copy(lCol);
      lz.mat.uniforms.uTime.value = elapsed;
      lz.mat.uniforms.uDrop.value =
        isHighEnergy || program === 'cyber-strobe' || program === 'rave-overdrive' ? 1.0 : 0.0;
      lz.mat.uniforms.uSpread.value =
        (program === 'rave-overdrive' ? 0.92 : program === 'velvet-chill' ? 0.62 : 0.72) +
        audio.high * 0.35 +
        (isHighEnergy ? 0.22 : 0) +
        hypeFactor * 0.16;

      const laserScale =
        program === 'velvet-chill'
          ? 0.55
          : program === 'rave-overdrive'
            ? 1.32
            : program === 'cyber-strobe'
              ? 1.25
              : 1.0;
      const laserInt =
        (0.24 +
          audio.high * 0.42 +
          (isHighEnergy ? 0.34 + beatPunch * 0.22 : beatPunch * 0.12) +
          hypeFactor * 0.28) *
        laserScale;
      lz.mat.uniforms.uIntensity.value = laserInt;
    }

    // Beat-Quantized Strobe Light Bars (strictly synced to audio.beatPhase / 16th subdivisions!)
    const sixteenthPhase = (audio.beatPhase * 4) % 1;
    const eighthPhase = (audio.beatPhase * 2) % 1;
    let strobeOn = false;
    if (audio.dropTriggered) {
      strobeOn = true;
    } else if (isHighEnergy) {
      strobeOn = sixteenthPhase < (isHyped ? 0.32 : 0.24);
    } else if (isBuildup && audio.buildupProgress > 0.5) {
      strobeOn = sixteenthPhase < 0.22 * audio.buildupProgress;
    } else if (program === 'cyber-strobe') {
      strobeOn = beatPunch > 0.5 && eighthPhase < 0.28;
    } else if (program === 'rave-overdrive') {
      strobeOn = sixteenthPhase < 0.2;
    }

    const strobeParity = Math.floor(audio.barPhase * 16);
    for (let i = 0; i < strobeSpecs.length; i++) {
      if (strobeOn) {
        if (program === 'rave-overdrive') {
          _rainbowCol.setHSL((musicalTime * 0.4 + i * 0.17) % 1.0, 0.9, 0.72);
          strobeFaceInst.setColorAt(i, _rainbowCol);
        } else {
          const isWhite = (i + strobeParity) % 2 === 0;
          _tempCol.setHex(
            program === 'cyber-strobe'
              ? isWhite
                ? 0xdaf8ff
                : 0x00e69a
              : isWhite
                ? 0xc6eeff
                : 0x62dcf8
          );
          strobeFaceInst.setColorAt(i, _tempCol);
        }
      } else {
        _tempCol.copy(_beamColB).multiplyScalar(0.18 + beatPunch * 0.15 + hypeFactor * 0.25);
        strobeFaceInst.setColorAt(i, _tempCol);
      }
    }
    if (strobeFaceInst.instanceColor) strobeFaceInst.instanceColor.needsUpdate = true;

    // Smart Real Dynamic PointLights
    const washMix = 0.5 + 0.5 * Math.sin(musicalTime * (program === 'rave-overdrive' ? 1.0 : 0.38));
    _washCol.copy(_beamColA).lerp(_beamColB, washMix);
    if (isHyped) {
      _tempCol.setHex(0x88f8ff);
      _washCol.lerp(_tempCol, hypeFactor * 0.35);
    }
    danceFloorLight.color.copy(_washCol);
    danceFloorLight.position.set(
      Math.sin(musicalTime * 0.28) * 1.8,
      4.8,
      -2.5 + Math.cos(musicalTime * 0.22) * 1.5
    );
    const washBoost = program === 'rave-overdrive' ? 4.5 : program === 'velvet-chill' ? -1.5 : 0;
    danceFloorLight.intensity =
      18 + washBoost + audio.bass * 8.5 + (strobeOn ? 5 : 0) + hypeFactor * 8;

    _tempCol.copy(_beamColB).lerp(_beamColA, washMix * 0.7);
    if (isHyped) {
      _tempCol.lerp(_cryoTint, hypeFactor * 0.45);
    }
    djStageLight.color.copy(_tempCol);
    djStageLight.intensity = 15.5 + audio.energy * 6.5 + beatPunch * 3 + hypeFactor * 9.5;

    if (program === 'velvet-chill') {
      barFillLight.color.setHex(0xffab6b);
      vipFillLight.color.setHex(0xe894ff);
    } else if (program === 'cyber-strobe') {
      barFillLight.color.setHex(0x70f0ff);
      vipFillLight.color.setHex(0x82ffd0);
    } else {
      barFillLight.color.setHex(0xff9466);
      vipFillLight.color.setHex(0xd888ff);
    }
    barFillLight.intensity = 19 + audio.mid * 3.0;
    vipFillLight.intensity = 24 + audio.bass * 3.5;

    // Floating Haze / Dust Motes GPU uniforms
    haze.mat.uniforms.uTime.value = elapsed;
    haze.mat.uniforms.uEnergy.value = Math.min(
      1,
      audio.energy + hypeFactor * 0.5 + (program === 'velvet-chill' ? 0.15 : 0)
    );
    (haze.mat.uniforms.uColorA.value as THREE.Color).copy(_beamColA);
    (haze.mat.uniforms.uColorB.value as THREE.Color).copy(_beamColB);
  }

  function dispose(): void {
    scene.remove(root);
    scene.remove(haze.points);
    for (let i = 0; i < disposableGeos.length; i++) {
      disposableGeos[i].dispose();
    }
    for (let i = 0; i < disposableMats.length; i++) {
      disposableMats[i].dispose();
    }
  }

  return {
    cycleLightingProgram,
    getLightingProgram,
    update,
    dispose,
  };
}
