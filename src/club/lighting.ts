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

const LIGHT_PALETTES: LightPalette[] = [
  // 0: Velvet Pulse — Deep House (magenta / cyan / emerald laser)
  {
    beamA: 0xff2e97,
    beamB: 0x00e5ff,
    laserA: 0x00ff99,
    laserB: 0x00e5ff,
    washA: 0xff2e97,
    washB: 0x00ccff,
  },
  // 1: Subzero — Berlin Techno (ice cyan / crimson / emerald-cyan laser)
  {
    beamA: 0x00f0ff,
    beamB: 0xff1e56,
    laserA: 0x00f0ff,
    laserB: 0xff1e56,
    washA: 0x00c8ff,
    washB: 0xff1744,
  },
  // 2: Neon Mirage — Synthwave (hot pink / violet / turquoise-magenta laser)
  {
    beamA: 0xff2a85,
    beamB: 0xa033ff,
    laserA: 0x00ffd5,
    laserB: 0xff2a85,
    washA: 0xff3b9a,
    washB: 0x8b3dff,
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
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _downVec = new THREE.Vector3(0, -1, 0);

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
        // vUv.y = 1.0 at spotlight lens apex, 0.0 at bottom of 9.5m cone
        float along = 1.0 - vUv.y; // 0 at lens -> 1 at far end

        // Longitudinal attenuation: bright core near fixture, silky fade down
        float lenFade = pow(clamp(1.0 - along, 0.0, 1.0), 1.45);
        // Slight soft ramp right at the lens rim
        float apexFade = smoothstep(0.0, 0.04, along);

        // Fresnel edge softness so cylinder sides dissolve smoothly into air
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = abs(dot(normalize(vNormalWorld), viewDir));
        float fresnel = pow(ndotv, 1.75);

        // Clean floor & wall fade so beam never pokes visibly beneath y=0
        float floorFade = smoothstep(0.02, 0.65, vWorldPos.y);

        // Subtle drifting club haze / smoke wisp modulation inside the beam
        float smoke1 = 0.5 + 0.5 * sin(vWorldPos.y * 1.4 - uTime * 0.75 + vWorldPos.x * 0.6 + uPhase);
        float smoke2 = 0.5 + 0.5 * cos(vWorldPos.z * 1.1 + uTime * 0.52 - vWorldPos.y * 0.9);
        float haze = 0.74 + 0.26 * (smoke1 * 0.6 + smoke2 * 0.4);

        // Concentrated bright inner beam core near lens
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
        // vUv.y = 0 at laser projector aperture, 1 at far end across the club
        float dist = vUv.y;
        // Converge coordinates toward projector apex so beams fan cleanly out from a point
        float halfWidth = mix(0.02, 0.5 * uSpread, dist);
        float centeredX = (vUv.x - 0.5) / max(halfWidth, 0.005);

        // Clip outside fan triangle
        float fanMask = smoothstep(1.02, 0.92, abs(centeredX));

        // 11 discrete crisp laser rays radiating within the fan sheet
        float rayCount = mix(9.0, 13.0, uDrop);
        float waveShift = sin(uTime * 1.9 + uSeed) * 0.15;
        float rayCoord = (centeredX + waveShift) * rayCount;
        float rayLine = pow(max(0.0, cos(rayCoord * 3.14159)), 24.0);

        // Subtle thin haze sheet connecting the rays
        float sheetMist = 0.085 * (0.65 + 0.35 * sin(vWorldPos.z * 0.9 - uTime * 2.2 + uSeed));

        // Longitudinal distance attenuation & crisp apex fade-in
        float distFade = smoothstep(0.0, 0.04, dist) * pow(clamp(1.0 - dist * 0.85, 0.0, 1.0), 1.25);

        // Subtle high-frequency laser flicker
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

function createHazePoints(scene: THREE.Scene): THREE.ShaderMaterial {
  const count = 600;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3); // x: phase, y: size, z: speed

  // Deterministic pseudo-random distribution across x:-12..12, y:0.5..6.0, z:-14..5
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
        // Gentle club air-current drift (100% GPU)
        p.x += sin(t * 0.45 + p.y * 0.4) * 0.55;
        p.y += cos(t * 0.35 + p.x * 0.25) * 0.32 + sin(uTime * 1.8 + aSeed.x) * uEnergy * 0.08;
        p.z += sin(t * 0.38 + p.z * 0.3) * 0.55;

        // Keep particles inside ceiling & floor nicely
        p.y = clamp(p.y, 0.35, 6.1);

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float dist = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp((28.0 * aSeed.y) / dist, 1.5, 16.0);

        vMix = 0.5 + 0.5 * sin(aSeed.x + p.z * 0.2);
        // Stronger visibility in the central beam/dance zone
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
  return mat;
}

export function buildClubLighting(
  scene: THREE.Scene,
  textures: TextureLibrary
): ClubLightingResult {
  const root = new THREE.Group();
  root.name = 'ClubLightingRig';
  scene.add(root);

  const trussMat = new THREE.MeshStandardMaterial({
    map: textures.metal,
    color: 0x262a34,
    roughness: 0.38,
    metalness: 0.86,
  });
  const fixtureMat = new THREE.MeshStandardMaterial({
    color: 0x13151c,
    roughness: 0.45,
    metalness: 0.72,
  });

  // =========================================================================
  // 1. OVERHEAD BOX-TRUSS RIG (y = 5.6, x = -6.5..+6.5, z = -12..+1.65)
  // Positioned cleanly in front of the Level 2 South Overlook (z = 1.8..5.9)
  // so balcony visitors get an unobstructed panoramic view over the dance floor.
  // =========================================================================
  const trussY = 5.6;
  const trussH = 0.28;
  const trussW = 0.28;

  // Build modular truss chords cleanly using simple boxes & instanced cross-bracing
  const trussSegments: Array<{ x1: number; z1: number; x2: number; z2: number }> = [
    // Perimeter box
    { x1: -6.5, z1: -12.0, x2: 6.5, z2: -12.0 },
    { x1: -6.5, z1: 1.65, x2: 6.5, z2: 1.65 },
    { x1: -6.5, z1: -12.0, x2: -6.5, z2: 1.65 },
    { x1: 6.5, z1: -12.0, x2: 6.5, z2: 1.65 },
    // Transverse cross-beams over dance floor
    { x1: -6.5, z1: -7.5, x2: 6.5, z2: -7.5 },
    { x1: -6.5, z1: -2.8, x2: 6.5, z2: -2.8 },
  ];

  // Count struts for InstancedMesh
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

    // 4 parallel main aluminum chords per truss beam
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

    // Diagonal webbing struts every ~0.85m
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

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const chordInst = new THREE.InstancedMesh(unitBoxGeo, trussMat, chordMatrices.length);
  chordMatrices.forEach((m, idx) => chordInst.setMatrixAt(idx, m));
  chordInst.instanceMatrix.needsUpdate = true;
  root.add(chordInst);

  const strutInst = new THREE.InstancedMesh(unitBoxGeo, trussMat, strutMatrices.length);
  strutMatrices.forEach((m, idx) => strutInst.setMatrixAt(idx, m));
  strutInst.instanceMatrix.needsUpdate = true;
  root.add(strutInst);

  // Vertical steel aircraft suspension cables to ceiling (y = 5.6..6.5)
  const cableGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.9, 6);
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
  for (const [cx, cz] of cableNodes) {
    const cable = new THREE.Mesh(cableGeo, trussMat);
    cable.position.set(cx, 6.05, cz);
    root.add(cable);
  }

  // =========================================================================
  // 2. LINEAR NEON CEILING & STAGE ARCH ACCENT TUBES
  // =========================================================================
  const neonTubeAMat = new THREE.MeshStandardMaterial({
    color: 0xff2e97,
    emissive: 0xff2e97,
    emissiveIntensity: 1.25,
    roughness: 0.22,
  });
  const neonTubeBMat = new THREE.MeshStandardMaterial({
    color: 0x00e5ff,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.25,
    roughness: 0.22,
  });

  // Dance floor perimeter neon ceiling strips along underside of outer truss
  const tubeFront = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.035, 0.035), neonTubeAMat);
  tubeFront.position.set(0, trussY - 0.16, -12.0);
  root.add(tubeFront);

  const tubeBack = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.035, 0.035), neonTubeAMat);
  tubeBack.position.set(0, trussY - 0.16, 1.65);
  root.add(tubeBack);

  for (const sx of [-6.5, 6.5]) {
    const sideTube = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 13.5), neonTubeBMat);
    sideTube.position.set(sx, trussY - 0.16, -5.175);
    root.add(sideTube);
  }

  // Vertical neon framing pillars flanking the giant LED screen / DJ stage
  for (const sx of [-6.05, 6.05]) {
    const archVert = new THREE.Mesh(new THREE.BoxGeometry(0.045, 4.5, 0.045), neonTubeBMat);
    archVert.position.set(sx, 3.4, -15.1);
    root.add(archVert);
  }
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(12.14, 0.045, 0.045), neonTubeAMat);
  archTop.position.set(0, 5.66, -15.1);
  root.add(archTop);

  // =========================================================================
  // 3. 8 MOVING-HEAD DMX SPOTLIGHTS WITH VOLUMETRIC BEAMS & FLOOR POOLS
  // =========================================================================
  interface MovingHeadRig {
    yoke: THREE.Group;
    head: THREE.Group;
    lensMat: THREE.MeshBasicMaterial;
    beamMat: THREE.ShaderMaterial;
    poolMesh: THREE.Mesh;
    poolMat: THREE.ShaderMaterial;
    mountPos: THREE.Vector3;
    side: number; // -1 left, +1 right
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

  // Shared geometries for moving heads
  const baseGeo = new THREE.BoxGeometry(0.28, 0.12, 0.24);
  const armGeo = new THREE.BoxGeometry(0.045, 0.28, 0.08);
  const headBodyGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.28, 14);
  const lensGeo = new THREE.CircleGeometry(0.095, 16);
  // Open tapered cone extending 9.5m along local -Y from y=0 (lens apex)
  const beamGeo = new THREE.CylinderGeometry(0.105, 1.38, 9.5, 20, 1, true);
  beamGeo.translate(0, -4.75, 0);

  const poolGeo = new THREE.PlaneGeometry(3.2, 3.2);
  poolGeo.rotateX(-Math.PI * 0.5);

  fixtureSpecs.forEach((spec, idx) => {
    const mountY = trussY - 0.19;
    const fixtureRoot = new THREE.Group();
    fixtureRoot.position.set(spec.x, mountY, spec.z);
    root.add(fixtureRoot);

    // Clamp base attached to truss
    const base = new THREE.Mesh(baseGeo, fixtureMat);
    fixtureRoot.add(base);

    // Rotating Pan Yoke
    const yoke = new THREE.Group();
    yoke.position.set(0, -0.06, 0);
    fixtureRoot.add(yoke);

    const yokeBridge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.08), fixtureMat);
    yoke.add(yokeBridge);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(armGeo, fixtureMat);
      arm.position.set(s * 0.145, -0.15, 0);
      yoke.add(arm);
    }

    // Tilting Head
    const head = new THREE.Group();
    head.position.set(0, -0.24, 0);
    yoke.add(head);

    const headBody = new THREE.Mesh(headBodyGeo, fixtureMat);
    head.add(headBody);

    const initialHex = spec.secondary ? LIGHT_PALETTES[0].beamB : LIGHT_PALETTES[0].beamA;
    const lensMat = new THREE.MeshBasicMaterial({
      color: initialHex,
      toneMapped: false,
    });
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.rotation.x = Math.PI * 0.5;
    lens.position.y = -0.142;
    head.add(lens);

    // Volumetric Light Beam Cone
    const beamMat = createVolumetricBeamMaterial(initialHex);
    beamMat.uniforms.uPhase.value = idx * 1.17;
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = -0.14;
    beamMesh.frustumCulled = false;
    head.add(beamMesh);

    // Dynamic floor light pool (additive radial glow on floor)
    const poolMat = createFloorPoolMaterial(initialHex);
    const poolMesh = new THREE.Mesh(poolGeo, poolMat);
    poolMesh.position.set(spec.x * 0.5, 0.032, spec.z * 0.5);
    root.add(poolMesh);

    movingHeads.push({
      yoke,
      head,
      lensMat,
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
  // 4. SWEEPING CLUB LASER ARRAY (2 projectors at x = ±3.2, y = 5.2, z = -14.2)
  // =========================================================================
  interface LaserRig {
    pivot: THREE.Group;
    mat: THREE.ShaderMaterial;
    apertureMat: THREE.MeshBasicMaterial;
    side: number;
  }
  const lasers: LaserRig[] = [];

  // Fan plane: local origin at projector aperture, extending 16.5m forward along +Z, width 15m
  const laserPlaneGeo = new THREE.PlaneGeometry(15.0, 16.5, 1, 1);
  // Rotate PlaneGeometry (XY -> XZ) so +Y becomes +Z (vUv.y = 0 at projector, 1 at far end!)
  laserPlaneGeo.rotateX(Math.PI * 0.5);
  laserPlaneGeo.translate(0, 0, 8.25);

  for (const side of [-1, 1]) {
    const projGroup = new THREE.Group();
    projGroup.position.set(side * 3.2, 5.2, -14.2);
    root.add(projGroup);

    // Projector housing
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.36), fixtureMat);
    projGroup.add(body);

    const mountRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 8), trussMat);
    mountRod.position.set(0, 0.65, 0);
    projGroup.add(mountRod);

    const initLaserHex = side < 0 ? LIGHT_PALETTES[0].laserA : LIGHT_PALETTES[0].laserB;
    const apertureMat = new THREE.MeshBasicMaterial({
      color: initLaserHex,
      toneMapped: false,
    });
    const aperture = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.02), apertureMat);
    aperture.position.set(0, 0, 0.185);
    projGroup.add(aperture);

    // Sweeping laser fan pivot
    const fanPivot = new THREE.Group();
    fanPivot.position.set(0, 0, 0.18);
    projGroup.add(fanPivot);

    const laserMat = createLaserFanMaterial(initLaserHex);
    laserMat.uniforms.uSeed.value = side < 0 ? 0.0 : 2.4;

    const fanMesh = new THREE.Mesh(laserPlaneGeo, laserMat);
    fanMesh.frustumCulled = false;
    fanPivot.add(fanMesh);

    lasers.push({ pivot: fanPivot, mat: laserMat, apertureMat, side });
  }

  // =========================================================================
  // 5. STROBE LIGHT BARS ALONG THE TRUSS (visible from both dance floor & DJ stage!)
  // =========================================================================
  const strobeMats: THREE.MeshBasicMaterial[] = [];
  const strobeSpecs: Array<{ x: number; y: number; z: number; faceDir: number }> = [
    { x: -2.0, y: trussY - 0.16, z: -11.9, faceDir: 1 },
    { x: 2.0, y: trussY - 0.16, z: -11.9, faceDir: 1 },
    { x: -2.2, y: trussY - 0.16, z: -2.8, faceDir: 1 },
    { x: 2.2, y: trussY - 0.16, z: -2.8, faceDir: 1 },
    // Rear truss strobe bars facing -Z so the DJ stage vista looking out over the crowd looks epic!
    { x: -2.0, y: trussY - 0.16, z: 1.55, faceDir: -1 },
    { x: 2.0, y: trussY - 0.16, z: 1.55, faceDir: -1 },
  ];

  for (const sp of strobeSpecs) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.14), fixtureMat);
    housing.position.set(sp.x, sp.y, sp.z);
    root.add(housing);

    const ledMat = new THREE.MeshBasicMaterial({
      color: 0x161a24,
      toneMapped: false,
    });
    strobeMats.push(ledMat);

    const ledFace = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.055, 0.03), ledMat);
    ledFace.position.set(sp.x, sp.y - 0.015, sp.z + sp.faceDir * 0.068);
    root.add(ledFace);
  }

  // =========================================================================
  // 6. SMART REAL DYNAMIC LIGHTS (Performance Budget: 1 Hemi + 4 PointLights, NO shadows)
  // Balanced cool-indigo sky + warm rose-amber bounce illuminates dark corners,
  // VIP booths, Level 2 alcoves & NPC faces cleanly without flattening neon contrast.
  // =========================================================================
  const hemiLight = new THREE.HemisphereLight(0x7c8cff, 0x4a2f4a, 0.96);
  root.add(hemiLight);

  // 1) Dance floor & South Overlook Balcony dynamic color wash light
  const danceFloorLight = new THREE.PointLight(0xff2e97, 20, 22, 1.4);
  danceFloorLight.position.set(0, 4.8, -2.5);
  root.add(danceFloorLight);

  // 2) DJ Stage rim light
  const djStageLight = new THREE.PointLight(0x00e5ff, 16, 16, 1.45);
  djStageLight.position.set(0, 4.1, -11.6);
  root.add(djStageLight);

  // 3) West Bar & Level 2 West Gallery warm amber-rose fill light
  const barFillLight = new THREE.PointLight(0xff9466, 19, 17, 1.35);
  barFillLight.position.set(-10.2, 4.1, -1.0);
  root.add(barFillLight);

  // 4) East VIP Lounge & Level 2 Sky Champagne Bar warm orchid-violet fill light
  const vipFillLight = new THREE.PointLight(0xd888ff, 24, 17, 1.35);
  vipFillLight.position.set(11.2, 4.2, -1.2);
  root.add(vipFillLight);

  // =========================================================================
  // 7. FLOATING CLUB HAZE / DUST MOTES (600 GPU particles)
  // =========================================================================
  const hazeMat = createHazePoints(scene);

  // Active switchable DMX Lighting Program (controlled from Level 2 Balcony DMX Console)
  let programIndex = 0;

  function getLightingProgram(): LightingProgramInfo {
    return LIGHTING_PROGRAMS[programIndex];
  }

  function cycleLightingProgram(): LightingProgramInfo {
    programIndex = (programIndex + 1) % LIGHTING_PROGRAMS.length;
    return LIGHTING_PROGRAMS[programIndex];
  }

  // Initialize smooth palette colors
  _beamColA.setHex(LIGHT_PALETTES[0].beamA);
  _beamColB.setHex(LIGHT_PALETTES[0].beamB);
  _laserColA.setHex(LIGHT_PALETTES[0].laserA);
  _laserColB.setHex(LIGHT_PALETTES[0].laserB);

  function update(
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    hypeFactor = 0
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const program = LIGHTING_PROGRAMS[programIndex].id;
    const pal = LIGHT_PALETTES[Math.abs(audio.trackIndex) % LIGHT_PALETTES.length];
    const isHyped = hypeFactor > 0.08;
    const isHighEnergy = audio.isDrop || isHyped;

    // Determine target beam & laser palette per active DMX Lighting Program
    if (program === 'neon-pulse') {
      _tgtBeamA.setHex(pal.beamA);
      _tgtBeamB.setHex(pal.beamB);
      _tgtLaserA.setHex(pal.laserA);
      _tgtLaserB.setHex(pal.laserB);
    } else if (program === 'cyber-strobe') {
      // Electric ice-blue, razor emerald & crisp white cyber aesthetic
      _tgtBeamA.setHex(0x00f5ff);
      _tgtBeamB.setHex(0x00ff88);
      _tgtLaserA.setHex(0x00ff99);
      _tgtLaserB.setHex(0xb8fcff);
    } else if (program === 'velvet-chill') {
      // Lush warm amber, rose-gold & deep velvet purple
      _tgtBeamA.setHex(0xff9b3d);
      _tgtBeamB.setHex(0xff528b);
      _tgtLaserA.setHex(0xb255ff);
      _tgtLaserB.setHex(0xff8a5c);
    } else {
      // 'rave-overdrive': Full-spectrum high-tempo neon rainbow cycle
      const baseHue = (elapsed * 0.24) % 1.0;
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

    // Update linear neon ceiling & stage arch tubes (rich saturated glow, no harsh white blowout)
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

    // Coordinated DMX Pattern Selection per Lighting Program
    const cue = isHighEnergy ? 3 : Math.floor(elapsed / 12.0) % 3;

    for (let i = 0; i < movingHeads.length; i++) {
      const mh = movingHeads[i];
      const phase = i * 0.785;
      let targetPan = 0;
      let targetTilt = 0.38;

      if (program === 'velvet-chill' && !isHyped) {
        // Slow dreamy lounge sweeps
        targetPan = mh.side * -0.45 + Math.sin(elapsed * 0.35 + phase) * 0.38;
        targetTilt = 0.48 + Math.cos(elapsed * 0.42 + i * 0.5) * 0.16;
      } else if (program === 'cyber-strobe') {
        // Crisp geometric synchronized DMX snaps synced to eighth/quarter beats
        const stepQuant = Math.floor(elapsed * 2.2 + (i % 2)) * 0.85;
        targetPan = mh.side * -0.42 + Math.sin(stepQuant) * 0.62;
        targetTilt = 0.34 + ((i + Math.floor(audio.barPhase * 4)) % 2) * 0.34 + beatPunch * 0.1;
      } else if (program === 'rave-overdrive') {
        // Double-speed high-energy full-room sweeps
        const t = elapsed * 2.6 + phase;
        targetPan = mh.side * -0.35 + Math.sin(t) * 0.88;
        targetTilt = 0.32 + Math.cos(t * 1.65) * 0.36 + beatPunch * 0.18;
      } else if (cue === 0) {
        // Neon Pulse Cue 0: Criss-Cross Sweep across dance floor center
        targetPan = mh.side * -0.55 + Math.sin(elapsed * 0.85 + phase) * 0.45;
        targetTilt = 0.46 + Math.cos(elapsed * 1.15 + i * 0.6) * 0.24;
      } else if (cue === 1) {
        // Neon Pulse Cue 1: Synchronized Fan-Out Breathe synced to barPhase
        const breathe = Math.sin(audio.barPhase * Math.PI * 2.0);
        targetPan = mh.side * (-0.35 + breathe * 0.48);
        targetTilt = 0.38 + (0.5 + 0.5 * breathe) * 0.34;
      } else if (cue === 2) {
        // Neon Pulse Cue 2: Smooth Circle Orbit Lissajous sweep
        const t = elapsed * 1.1 + phase;
        targetPan = Math.sin(t) * 0.85;
        targetTilt = 0.42 + Math.cos(t * 1.5) * 0.28;
      } else {
        // Drop / CO2 Hype Overdrive: Energetic rhythmic tilt & fast symmetrical sweep!
        const speedMult = isHyped ? 1.55 : 1.0;
        const snap = Math.sin(audio.beatPhase * Math.PI * 2.0 * speedMult + (i % 2) * Math.PI);
        targetPan = mh.side * (-0.4 + Math.sin(elapsed * 2.4 * speedMult + phase) * 0.72);
        targetTilt = 0.36 + snap * 0.34 + beatPunch * 0.16;
      }

      // Smooth damped actuator rotation (snappier on Cyber Strobe & Rave Overdrive, silky on Velvet Chill)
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
      mh.yoke.rotation.y += (targetPan - mh.yoke.rotation.y) * smooth;
      mh.head.rotation.x += (targetTilt - mh.head.rotation.x) * smooth;

      // Per-fixture color selection
      let activeCol: THREE.Color;
      if (program === 'rave-overdrive') {
        _rainbowCol.setHSL((elapsed * 0.35 + i * 0.125) % 1.0, 1.0, 0.56);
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
          hypeFactor * 0.18) *
        progBeamScale;
      mh.beamMat.uniforms.uIntensity.value = beamIntensity;

      // Project beam direction onto floor plane (y = 0.032) for dynamic floor color pool
      mh.head.getWorldQuaternion(_worldQuat);
      _rayDir.copy(_downVec).applyQuaternion(_worldQuat);
      mh.head.getWorldPosition(_rayOrigin);

      if (_rayDir.y < -0.12) {
        const tFloor = (0.032 - _rayOrigin.y) / _rayDir.y;
        const hitX = _rayOrigin.x + _rayDir.x * tFloor;
        const hitZ = _rayOrigin.z + _rayDir.z * tFloor;
        // Clamp pool cleanly inside main hall boundaries
        const insideHall =
          hitX > -12.5 && hitX < 12.5 && hitZ > -14.8 && hitZ < 5.0 && tFloor > 0 && tFloor < 13.0;
        mh.poolMesh.visible = insideHall;
        if (insideHall) {
          mh.poolMesh.position.set(hitX, 0.032, hitZ);
          const scale = 0.75 + tFloor * 0.12;
          mh.poolMesh.scale.set(scale, 1, scale);
          (mh.poolMat.uniforms.uColor.value as THREE.Color).copy(activeCol);
          mh.poolMat.uniforms.uIntensity.value = beamIntensity * 0.52;
        }
      } else {
        mh.poolMesh.visible = false;
      }
    }

    // Update Sweeping Club Laser Array (2 projectors above DJ backdrop, framing Level 2 view cleanly!)
    for (let i = 0; i < lasers.length; i++) {
      const lz = lasers[i];
      const speedMult =
        program === 'rave-overdrive'
          ? 2.1
          : program === 'cyber-strobe'
            ? 1.45
            : program === 'velvet-chill'
              ? 0.45
              : 1.0;
      const pitchSpeed = (isHyped ? 3.8 : audio.isDrop ? 2.6 : 0.95) * speedMult;
      // Gently angled across the upper dance floor void (y = 3.2..4.6 at balcony edge)
      const pitchBase = 0.075 + 0.045 * Math.sin(elapsed * pitchSpeed + i * Math.PI);
      const rollAmp = program === 'cyber-strobe' ? 0.06 : program === 'rave-overdrive' ? 0.24 : 0.16;
      const rollTilt =
        Math.sin(elapsed * (isHyped ? 3.2 : audio.isDrop ? 2.1 : 0.7) * speedMult + i * 1.4) *
        rollAmp;
      const yawSweep =
        lz.side * -0.14 + Math.cos(elapsed * (isHyped ? 1.4 : 0.65) * speedMult + i * 1.2) * 0.14;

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

      // Laser intensity tailored per DMX program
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

    // Update Controlled Strobe Light Bars (rhythmic crisp bursts on drops, CO2 hype, Cyber Strobe & Rave Overdrive)
    let strobeOn = false;
    if (isHighEnergy) {
      strobeOn = Math.sin(elapsed * (isHyped ? 34.0 : 26.0)) > (isHyped ? 0.45 : 0.62);
    } else if (program === 'cyber-strobe') {
      strobeOn = beatPunch > 0.55 && Math.sin(elapsed * 30.0) > 0.35;
    } else if (program === 'rave-overdrive') {
      strobeOn = Math.sin(elapsed * 28.0) > 0.68;
    }

    for (let i = 0; i < strobeMats.length; i++) {
      if (strobeOn) {
        if (program === 'rave-overdrive') {
          _rainbowCol.setHSL((elapsed * 0.8 + i * 0.17) % 1.0, 0.9, 0.72);
          strobeMats[i].color.copy(_rainbowCol);
        } else {
          const isWhite = (i + Math.floor(elapsed * 8)) % 2 === 0;
          strobeMats[i].color.setHex(
            program === 'cyber-strobe'
              ? isWhite
                ? 0xdaf8ff
                : 0x00e69a
              : isWhite
                ? 0xc6eeff
                : 0x62dcf8
          );
        }
      } else {
        // Subtle dim standby glow matching secondary palette
        _tempCol.copy(_beamColB).multiplyScalar(0.18 + beatPunch * 0.15 + hypeFactor * 0.25);
        strobeMats[i].color.copy(_tempCol);
      }
    }

    // Update Smart Real Dynamic PointLights (washing Level 1 & Level 2 cleanly!)
    // 1. Dance floor & South Overlook wash gently orbits & shifts between palette colors
    const washMix = 0.5 + 0.5 * Math.sin(elapsed * (program === 'rave-overdrive' ? 2.1 : 0.75));
    _washCol.copy(_beamColA).lerp(_beamColB, washMix);
    if (isHyped) {
      _tempCol.setHex(0x88f8ff);
      _washCol.lerp(_tempCol, hypeFactor * 0.35);
    }
    danceFloorLight.color.copy(_washCol);
    danceFloorLight.position.set(
      Math.sin(elapsed * 0.6) * 1.8,
      4.8,
      -2.5 + Math.cos(elapsed * 0.45) * 1.5
    );
    const washBoost = program === 'rave-overdrive' ? 4.5 : program === 'velvet-chill' ? -1.5 : 0;
    danceFloorLight.intensity =
      18 + washBoost + audio.bass * 8.5 + (strobeOn ? 5 : 0) + hypeFactor * 8;

    // 2. DJ Stage rim light complements dance floor light (and catches cryo plumes!)
    _tempCol.copy(_beamColB).lerp(_beamColA, washMix * 0.7);
    if (isHyped) {
      _tempCol.lerp(_cryoTint, hypeFactor * 0.45);
    }
    djStageLight.color.copy(_tempCol);
    djStageLight.intensity = 15.5 + audio.energy * 6.5 + beatPunch * 3 + hypeFactor * 9.5;

    // 3. West Bar / Level 2 West Gallery & East VIP / Level 2 Sky Champagne Bar fills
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

    // 4. Floating Haze / Dust Motes GPU uniforms
    hazeMat.uniforms.uTime.value = elapsed;
    hazeMat.uniforms.uEnergy.value = Math.min(
      1,
      audio.energy + hypeFactor * 0.5 + (program === 'velvet-chill' ? 0.15 : 0)
    );
    (hazeMat.uniforms.uColorA.value as THREE.Color).copy(_beamColA);
    (hazeMat.uniforms.uColorB.value as THREE.Color).copy(_beamColB);
  }

  return {
    cycleLightingProgram,
    getLightingProgram,
    update,
  };
}
