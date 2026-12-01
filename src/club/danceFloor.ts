import * as THREE from 'three';
import type { AudioReactiveState, LightingProgram, TextureLibrary } from '../types';

export interface DanceFloorResult {
  update: (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    hypeFactor?: number,
    lightingProgram?: LightingProgram
  ) => void;
  dispose: () => void;
}

const FLOOR_PALETTES = [
  // 0: Deep House — magenta / electric cyan / warm amber
  { a: 0xff2e97, b: 0x00e5ff, c: 0xffaa33 },
  // 1: Berlin Techno — electric ice cyan / crimson / cool white-blue
  { a: 0x00f0ff, b: 0xff1744, c: 0xb8ecff },
  // 2: Synthwave — hot pink / neon purple / turquoise
  { a: 0xff2a85, b: 0xa033ff, c: 0x00ffd5 },
  // 3: UK Garage — vibrant ultraviolet / mint emerald / amber gold
  { a: 0x9b4dff, b: 0x00ffaa, c: 0xffcc44 },
  // 4: Liquid DnB — cobalt sapphire / rose coral / crystalline cyan
  { a: 0x2299ff, b: 0xff4d94, c: 0x7df9ff },
];

const _colA = new THREE.Color();
const _colB = new THREE.Color();
const _colC = new THREE.Color();
const _tgtA = new THREE.Color();
const _tgtB = new THREE.Color();
const _tgtC = new THREE.Color();

export function buildDanceFloor(scene: THREE.Scene, textures: TextureLibrary): DanceFloorResult {
  const group = new THREE.Group();
  group.name = 'IlluminatedDanceFloor';
  // Centered at x = 0, z = -3; size 11m x 10m (x: -5.5..+5.5, z: -8..+2)
  group.position.set(0, 0, -3);
  scene.add(group);

  const width = 11.0;
  const depth = 10.0;
  const surfaceY = 0.02;

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  // =========================================================================
  // 1. SLEEK BRUSHED-METAL BEVELED PERIMETER FRAME (Instanced for 2 draw calls)
  // =========================================================================
  const frameMat = new THREE.MeshStandardMaterial({
    map: textures.metal,
    color: 0x3b4252,
    roughness: 0.28,
    metalness: 0.88,
  });
  const borderGlowMat = new THREE.MeshStandardMaterial({
    color: 0x00e5ff,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.2,
    toneMapped: false,
  });
  disposableMats.push(frameMat, borderGlowMat);

  const frameThick = 0.16;
  const frameHeight = 0.024;
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  disposableGeos.push(unitBoxGeo);

  const railInst = new THREE.InstancedMesh(unitBoxGeo, frameMat, 4);
  const glowInst = new THREE.InstancedMesh(unitBoxGeo, borderGlowMat, 4);
  const dummy = new THREE.Object3D();

  // 0..1: North & South rails, 2..3: East & West rails
  let idx = 0;
  for (const sz of [-1, 1]) {
    dummy.position.set(0, frameHeight * 0.5, sz * (depth * 0.5 + frameThick * 0.5));
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(width + frameThick * 2, frameHeight, frameThick);
    dummy.updateMatrix();
    railInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(0, surfaceY + 0.004, sz * (depth * 0.5 + 0.015));
    dummy.scale.set(width + 0.06, 0.008, 0.022);
    dummy.updateMatrix();
    glowInst.setMatrixAt(idx, dummy.matrix);
    idx++;
  }
  for (const sx of [-1, 1]) {
    dummy.position.set(sx * (width * 0.5 + frameThick * 0.5), frameHeight * 0.5, 0);
    dummy.scale.set(frameThick, frameHeight, depth);
    dummy.updateMatrix();
    railInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(sx * (width * 0.5 + 0.015), surfaceY + 0.004, 0);
    dummy.scale.set(0.022, 0.008, depth + 0.06);
    dummy.updateMatrix();
    glowInst.setMatrixAt(idx, dummy.matrix);
    idx++;
  }
  railInst.instanceMatrix.needsUpdate = true;
  glowInst.instanceMatrix.needsUpdate = true;
  group.add(railInst, glowInst);

  // =========================================================================
  // 2. GPU-DRIVEN ILLUMINATED LED TILE SHADER (22 x 20 frosted glass tiles)
  // =========================================================================
  const floorShader = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBass: { value: 0.35 },
      uMid: { value: 0.25 },
      uHigh: { value: 0.2 },
      uEnergy: { value: 0.3 },
      uBeatPhase: { value: 0 },
      uBarPhase: { value: 0 },
      uDrop: { value: 0 },
      uBuildup: { value: 0 },
      uProgramMode: { value: 0 }, // 0=neon-pulse, 1=cyber-strobe, 2=velvet-chill, 3=rave-overdrive
      uColorA: { value: new THREE.Color(FLOOR_PALETTES[0].a) },
      uColorB: { value: new THREE.Color(FLOOR_PALETTES[0].b) },
      uColorC: { value: new THREE.Color(FLOOR_PALETTES[0].c) },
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
      uniform float uBass;
      uniform float uMid;
      uniform float uHigh;
      uniform float uEnergy;
      uniform float uBeatPhase;
      uniform float uBarPhase;
      uniform float uDrop;
      uniform float uBuildup;
      uniform float uProgramMode;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorC;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        // 22 x 20 tiles (each 0.5m x 0.5m)
        vec2 gridSize = vec2(22.0, 20.0);
        vec2 scaled = vUv * gridSize;
        vec2 tileId = floor(scaled);
        vec2 tileUv = fract(scaled);

        vec2 tileNorm = (tileId + 0.5) / gridSize * 2.0 - 1.0;
        float distCenter = length(tileNorm * vec2(1.1, 1.0));
        float angle = atan(tileNorm.y, tileNorm.x);

        float edgeX = min(tileUv.x, 1.0 - tileUv.x);
        float edgeY = min(tileUv.y, 1.0 - tileUv.y);
        float minEdge = min(edgeX, edgeY);

        float groutMask = smoothstep(0.055, 0.095, minEdge);
        float innerRim = smoothstep(0.24, 0.095, minEdge) * groutMask;
        float centerDiffuser = smoothstep(0.62, 0.0, length(tileUv - 0.5));

        // 1. Expanding Beat Ripple from center (inward convergence during buildup!)
        float ripplePhase = uBuildup > 0.05 ? (1.0 - uBeatPhase) : uBeatPhase;
        float rippleRadius = ripplePhase * 1.55;
        float ripple1 = exp(-pow((distCenter - rippleRadius) * 5.6, 2.0));
        float ripple2 = exp(-pow((distCenter - fract(ripplePhase + 0.5) * 1.55) * 6.4, 2.0)) * 0.45;
        float beatPunch = pow(max(0.0, 1.0 - uBeatPhase * 2.3), 2.0);

        // 2. Sweeping Neon Diagonal & Radial Waves (speed tuned per DMX program)
        float speedScale = uProgramMode > 2.5 ? 1.55 : (uProgramMode > 1.5 ? 0.55 : 1.0);
        float sweepWave = 0.5 + 0.5 * sin(tileNorm.x * 3.8 + tileNorm.y * 2.6 - uTime * 2.4 * speedScale);
        float radialWave = 0.5 + 0.5 * sin(distCenter * 7.5 - uTime * 3.6 * speedScale + sin(angle * 4.0) * 0.6);

        // 3. Rhythmic Checkerboard / Sparkle Tiles
        float checker = mod(tileId.x + tileId.y, 2.0);
        float tileRnd = hash21(tileId);
        float sparkle = pow(0.5 + 0.5 * sin(uTime * 4.2 + tileRnd * 28.0), 5.0) * (0.18 + uHigh * 0.65);

        // 4. Perimeter Chase Ring
        float borderDist = max(abs(tileNorm.x), abs(tileNorm.y));
        float perimeterMask = smoothstep(0.84, 0.94, borderDist);
        float chase = 0.5 + 0.5 * sin(angle * 6.0 - uBarPhase * 12.56637);

        float intensity = 0.035
          + ripple1 * (0.34 + uBass * 0.46)
          + ripple2 * uBass * 0.24
          + sweepWave * (0.11 + uMid * 0.22)
          + radialWave * (0.07 + uEnergy * 0.16)
          + sparkle * 0.34
          + perimeterMask * chase * (0.28 + uEnergy * 0.26 + uBuildup * 0.32);

        // DMX Cyber Strobe mode: crisp geometric beat-synced checker snap
        if (uProgramMode > 0.5 && uProgramMode < 1.5) {
          float cyberGrid = mix(checker, 1.0 - checker, step(0.5, uBeatPhase));
          intensity += cyberGrid * beatPunch * 0.34;
        }
        // Velvet Chill mode: softer serene glow
        if (uProgramMode > 1.5 && uProgramMode < 2.5) {
          intensity *= 0.82;
        }
        // Drop or Rave Overdrive starburst
        if (uDrop > 0.5 || uProgramMode > 2.5) {
          float star = 0.5 + 0.5 * cos(angle * 8.0 + uBarPhase * 6.28318);
          float dropChecker = mix(checker, 1.0 - checker, step(0.5, uBeatPhase));
          intensity += star * 0.20 + dropChecker * beatPunch * 0.30;
        }
        intensity = min(intensity, 1.04);

        float colorMix = clamp(sweepWave * 0.65 + distCenter * 0.35, 0.0, 1.0);
        vec3 tileColor = mix(uColorA, uColorB, colorMix);
        tileColor = mix(tileColor, uColorC, clamp(ripple1 * 0.40 + sparkle * 0.35 + perimeterMask * 0.22, 0.0, 0.72));

        if (uDrop > 0.5) {
          tileColor = mix(tileColor, vec3(1.0, 0.94, 1.0), beatPunch * ripple1 * 0.25);
        }

        vec3 darkGlass = vec3(0.015, 0.013, 0.026);
        vec3 litTile = darkGlass + tileColor * intensity * (0.42 + centerDiffuser * 0.42 + innerRim * 0.34);

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = vec3(0.0, 1.0, 0.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.8);

        vec3 Ldj = normalize(vec3(0.0, 3.5, -15.2) - vWorldPos);
        vec3 Hdj = normalize(Ldj + V);
        float specDj = pow(max(dot(N, Hdj), 0.0), 42.0) * (0.20 + uEnergy * 0.24);

        vec3 Ltop = normalize(vec3(0.0, 5.4, -3.0) - vWorldPos);
        vec3 Htop = normalize(Ltop + V);
        float specTop = pow(max(dot(N, Htop), 0.0), 28.0) * 0.14;

        vec3 reflectionCol = mix(uColorB, uColorA, 0.5) * (specDj + specTop + fresnel * 0.14);

        vec3 groutColor = vec3(0.008, 0.009, 0.014);
        vec3 finalColor = mix(groutColor, litTile + reflectionCol, groutMask);

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposableMats.push(floorShader);

  const floorGeo = new THREE.PlaneGeometry(width, depth);
  disposableGeos.push(floorGeo);
  const floorPlane = new THREE.Mesh(floorGeo, floorShader);
  floorPlane.rotation.x = -Math.PI * 0.5;
  floorPlane.position.y = surfaceY;
  group.add(floorPlane);

  _colA.setHex(FLOOR_PALETTES[0].a);
  _colB.setHex(FLOOR_PALETTES[0].b);
  _colC.setHex(FLOOR_PALETTES[0].c);

  function update(
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    hypeFactor = 0,
    lightingProgram: LightingProgram = 'neon-pulse'
  ): void {
    // Off-zone culling: skip uniform churn when player is outside Main Hall / Mezzanine / Vestibule
    const visible =
      audio.acousticZone === 'interior' ||
      audio.acousticZone === 'mezzanine' ||
      audio.acousticZone === 'vestibule';
    if (!visible) return;

    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const pal = FLOOR_PALETTES[Math.abs(audio.trackIndex) % FLOOR_PALETTES.length];

    let programMode = 0;
    if (lightingProgram === 'cyber-strobe') {
      programMode = 1;
      _tgtA.setHex(0x00f5ff);
      _tgtB.setHex(0x00ff88);
      _tgtC.setHex(0xb8fcff);
    } else if (lightingProgram === 'velvet-chill') {
      programMode = 2;
      _tgtA.setHex(0xff9b3d);
      _tgtB.setHex(0xff528b);
      _tgtC.setHex(0xb255ff);
    } else if (lightingProgram === 'rave-overdrive') {
      programMode = 3;
      const baseHue = (elapsed * 0.24) % 1.0;
      _tgtA.setHSL(baseHue, 1.0, 0.55);
      _tgtB.setHSL((baseHue + 0.42) % 1.0, 1.0, 0.55);
      _tgtC.setHSL((baseHue + 0.75) % 1.0, 1.0, 0.6);
    } else {
      _tgtA.setHex(pal.a);
      _tgtB.setHex(pal.b);
      _tgtC.setHex(pal.c);
    }

    const k = Math.min(1, safeDt * (lightingProgram === 'rave-overdrive' ? 7.5 : 3.5));
    _colA.lerp(_tgtA, k);
    _colB.lerp(_tgtB, k);
    _colC.lerp(_tgtC, k);

    const u = floorShader.uniforms;
    u.uTime.value = elapsed;
    u.uBass.value = Math.min(1, audio.bass + hypeFactor * 0.35);
    u.uMid.value = audio.mid;
    u.uHigh.value = Math.min(1, audio.high + hypeFactor * 0.35);
    u.uEnergy.value = Math.min(1, audio.energy + hypeFactor * 0.4);
    u.uBeatPhase.value = audio.beatPhase;
    u.uBarPhase.value = audio.barPhase;
    u.uDrop.value = audio.isDrop || hypeFactor > 0.15 ? 1.0 : 0.0;
    u.uBuildup.value = audio.buildupProgress;
    u.uProgramMode.value = programMode;
    (u.uColorA.value as THREE.Color).copy(_colA);
    (u.uColorB.value as THREE.Color).copy(_colB);
    (u.uColorC.value as THREE.Color).copy(_colC);

    borderGlowMat.color.copy(_colB);
    borderGlowMat.emissive.copy(_colB);
    borderGlowMat.emissiveIntensity =
      (lightingProgram === 'velvet-chill' ? 0.95 : 1.2) +
      audio.bass * 1.1 +
      (audio.isDrop || hypeFactor > 0.1 ? 0.65 : 0);
  }

  function dispose(): void {
    scene.remove(group);
    for (let i = 0; i < disposableGeos.length; i++) {
      disposableGeos[i].dispose();
    }
    for (let i = 0; i < disposableMats.length; i++) {
      disposableMats[i].dispose();
    }
  }

  return { update, dispose };
}
