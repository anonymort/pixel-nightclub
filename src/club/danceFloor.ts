import * as THREE from 'three';
import type { AudioReactiveState, TextureLibrary } from '../types';

export interface DanceFloorResult {
  update: (dt: number, audio: AudioReactiveState, elapsed: number, hypeFactor?: number) => void;
}

const FLOOR_PALETTES = [
  // 0: Deep House — magenta / electric cyan / warm amber
  { a: 0xff2e97, b: 0x00e5ff, c: 0xffaa33 },
  // 1: Berlin Techno — electric ice cyan / crimson / cool white-blue
  { a: 0x00f0ff, b: 0xff1744, c: 0xb8ecff },
  // 2: Synthwave — hot pink / neon purple / turquoise
  { a: 0xff2a85, b: 0xa033ff, c: 0x00ffd5 },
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

  // =========================================================================
  // 1. SLEEK BRUSHED-METAL BEVELED PERIMETER FRAME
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

  const frameThick = 0.16;
  const frameHeight = 0.024;

  // North & South metal rails (along X)
  for (const sz of [-1, 1]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(width + frameThick * 2, frameHeight, frameThick),
      frameMat
    );
    rail.position.set(0, frameHeight * 0.5, sz * (depth * 0.5 + frameThick * 0.5));
    group.add(rail);

    const glowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.06, 0.008, 0.022),
      borderGlowMat
    );
    glowStrip.position.set(0, surfaceY + 0.004, sz * (depth * 0.5 + 0.015));
    group.add(glowStrip);
  }

  // East & West metal rails (along Z)
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(frameThick, frameHeight, depth),
      frameMat
    );
    rail.position.set(sx * (width * 0.5 + frameThick * 0.5), frameHeight * 0.5, 0);
    group.add(rail);

    const glowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.008, depth + 0.06),
      borderGlowMat
    );
    glowStrip.position.set(sx * (width * 0.5 + 0.015), surfaceY + 0.004, 0);
    group.add(glowStrip);
  }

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

        // Tile center in normalized -1..+1 floor space
        vec2 tileNorm = (tileId + 0.5) / gridSize * 2.0 - 1.0;
        float distCenter = length(tileNorm * vec2(1.1, 1.0));
        float angle = atan(tileNorm.y, tileNorm.x);

        // Crisp dark bevel grout lines + subtle frosted glass inner diffuser border
        float edgeX = min(tileUv.x, 1.0 - tileUv.x);
        float edgeY = min(tileUv.y, 1.0 - tileUv.y);
        float minEdge = min(edgeX, edgeY);

        float groutMask = smoothstep(0.055, 0.095, minEdge);
        // Brighter inner LED diffuser frame near tile border, softer frosted center
        float innerRim = smoothstep(0.24, 0.095, minEdge) * groutMask;
        float centerDiffuser = smoothstep(0.62, 0.0, length(tileUv - 0.5));

        // 1. Expanding Beat Ripple from center
        float rippleRadius = uBeatPhase * 1.55;
        float ripple1 = exp(-pow((distCenter - rippleRadius) * 5.6, 2.0));
        float ripple2 = exp(-pow((distCenter - fract(uBeatPhase + 0.5) * 1.55) * 6.4, 2.0)) * 0.45;
        float beatPunch = pow(max(0.0, 1.0 - uBeatPhase * 2.3), 2.0);

        // 2. Sweeping Neon Diagonal & Radial Waves
        float sweepWave = 0.5 + 0.5 * sin(tileNorm.x * 3.8 + tileNorm.y * 2.6 - uTime * 2.4);
        float radialWave = 0.5 + 0.5 * sin(distCenter * 7.5 - uTime * 3.6 + sin(angle * 4.0) * 0.6);

        // 3. Rhythmic Checkerboard / Sparkle Tiles
        float checker = mod(tileId.x + tileId.y, 2.0);
        float tileRnd = hash21(tileId);
        float sparkle = pow(0.5 + 0.5 * sin(uTime * 4.2 + tileRnd * 28.0), 5.0) * (0.18 + uHigh * 0.65);

        // 4. Perimeter Chase Ring
        float borderDist = max(abs(tileNorm.x), abs(tileNorm.y));
        float perimeterMask = smoothstep(0.84, 0.94, borderDist);
        float chase = 0.5 + 0.5 * sin(angle * 6.0 - uTime * 6.5);

        // Combine intensities — tuned below bloom whiteout so saturated tile hues & dark grout pop
        float intensity = 0.035
          + ripple1 * (0.34 + uBass * 0.46)
          + ripple2 * uBass * 0.24
          + sweepWave * (0.11 + uMid * 0.22)
          + radialWave * (0.07 + uEnergy * 0.16)
          + sparkle * 0.34
          + perimeterMask * chase * (0.28 + uEnergy * 0.26);

        // Drop overdrive pattern: high-contrast starburst & alternating checker strobe
        if (uDrop > 0.5) {
          float star = 0.5 + 0.5 * cos(angle * 8.0 + uTime * 5.0);
          float dropChecker = mix(checker, 1.0 - checker, step(0.5, uBeatPhase));
          intensity += star * 0.20 + dropChecker * beatPunch * 0.30;
        }
        intensity = min(intensity, 1.02);

        // Color blend across tile space — keep rich neon saturation
        float colorMix = clamp(sweepWave * 0.65 + distCenter * 0.35, 0.0, 1.0);
        vec3 tileColor = mix(uColorA, uColorB, colorMix);
        tileColor = mix(tileColor, uColorC, clamp(ripple1 * 0.40 + sparkle * 0.35 + perimeterMask * 0.22, 0.0, 0.72));

        // During drop peaks add subtle crisp highlight without clipping to flat white
        if (uDrop > 0.5) {
          tileColor = mix(tileColor, vec3(1.0, 0.94, 1.0), beatPunch * ripple1 * 0.25);
        }

        // Unlit dark smoked-glass tile base + LED glow
        vec3 darkGlass = vec3(0.015, 0.013, 0.026);
        vec3 litTile = darkGlass + tileColor * intensity * (0.42 + centerDiffuser * 0.42 + innerRim * 0.34);

        // Specular Fresnel glass sheen reflecting the overhead rig & DJ LED wall
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = vec3(0.0, 1.0, 0.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.8);

        // Specular reflection from DJ LED wall direction (0, 3.5, -15.2)
        vec3 Ldj = normalize(vec3(0.0, 3.5, -15.2) - vWorldPos);
        vec3 Hdj = normalize(Ldj + V);
        float specDj = pow(max(dot(N, Hdj), 0.0), 42.0) * (0.20 + uEnergy * 0.24);

        // Specular reflection from overhead center rig (0, 5.4, -3.0)
        vec3 Ltop = normalize(vec3(0.0, 5.4, -3.0) - vWorldPos);
        vec3 Htop = normalize(Ltop + V);
        float specTop = pow(max(dot(N, Htop), 0.0), 28.0) * 0.14;

        vec3 reflectionCol = mix(uColorB, uColorA, 0.5) * (specDj + specTop + fresnel * 0.14);

        // Grout lines stay deep brushed charcoal for sharp tile definition
        vec3 groutColor = vec3(0.008, 0.009, 0.014);
        vec3 finalColor = mix(groutColor, litTile + reflectionCol, groutMask);

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorShader);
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
    hypeFactor = 0
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const pal = FLOOR_PALETTES[Math.abs(audio.trackIndex) % FLOOR_PALETTES.length];

    _tgtA.setHex(pal.a);
    _tgtB.setHex(pal.b);
    _tgtC.setHex(pal.c);

    const k = Math.min(1, safeDt * 3.0);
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
    (u.uColorA.value as THREE.Color).copy(_colA);
    (u.uColorB.value as THREE.Color).copy(_colB);
    (u.uColorC.value as THREE.Color).copy(_colC);

    // Sync perimeter neon trim with palette & bass
    borderGlowMat.color.copy(_colB);
    borderGlowMat.emissive.copy(_colB);
    borderGlowMat.emissiveIntensity =
      1.2 + audio.bass * 1.1 + (audio.isDrop || hypeFactor > 0.1 ? 0.65 : 0);
  }

  return { update };
}
