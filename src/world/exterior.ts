import * as THREE from 'three';
import type { AABB, AudioReactiveState, Interactable, TextureLibrary } from '../types';
import type { SharedWorldResources } from './sharedMaterials';

export interface ExteriorBuildResult {
  group: THREE.Group;
  colliders: AABB[];
  interactables: Interactable[];
  consumeCarHornEvent: () => boolean;
  setActive: (visible: boolean, shadowsEnabled: boolean) => void;
  update: (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ) => void;
}

type VehicleKind = 'taxi' | 'suv' | 'coupe' | 'sedan' | 'van';

interface MovingVehicle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  tailLightMat: THREE.MeshStandardMaterial;
  collider: AABB;
  laneZ: number;
  dir: 1 | -1; // +1 = eastbound (+X), -1 = westbound (-X)
  x: number;
  speed: number;
  cruiseSpeed: number;
  halfLen: number;
  halfWidth: number;
}

function createHeadlightPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  // Tapered soft headlight cone extending left (0, near car) -> right (256, far)
  for (let x = 0; x < 256; x++) {
    const u = x / 255; // 0 = at headlight, 1 = far end
    const longitudinal = Math.pow(1 - u, 1.85) * Math.min(1, u * 10);
    const halfSpread = 16 + u * 44; // widens naturally from narrow lamp to wide cone
    const grad = ctx.createLinearGradient(x, 64 - halfSpread, x, 64 + halfSpread);
    const peak = Math.max(0, Math.min(1, longitudinal * 0.92));
    grad.addColorStop(0.0, 'rgba(255, 242, 204, 0)');
    grad.addColorStop(0.3, `rgba(255, 242, 204, ${(peak * 0.45).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(255, 246, 220, ${peak.toFixed(3)})`);
    grad.addColorStop(0.7, `rgba(255, 242, 204, ${(peak * 0.45).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(255, 242, 204, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 64 - halfSpread, 1, halfSpread * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSkyDome(): THREE.Mesh {
  const skyGeo = new THREE.SphereGeometry(95, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x03040d) },
      uMidColor: { value: new THREE.Color(0x0a0920) },
      uHorizonColor: { value: new THREE.Color(0x1b0e2e) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.22, 0.85, h));

        if (h > 0.18) {
          vec2 starUv = floor(vWorldDir.xz / (h + 0.35) * 90.0);
          float s = hash(starUv);
          if (s > 0.9965) {
            float twinkle = (s - 0.9965) / 0.0035;
            col += vec3(0.65, 0.75, 1.0) * twinkle * smoothstep(0.18, 0.55, h) * 0.55;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.name = 'night-sky-dome';
  return mesh;
}

function buildTrafficVehicle(
  kind: VehicleKind,
  colorHex: number,
  dir: 1 | -1,
  shared: {
    cabinGlassMat: THREE.MeshStandardMaterial;
    trimMat: THREE.MeshStandardMaterial;
    wheelMat: THREE.MeshStandardMaterial;
    rimMat: THREE.MeshStandardMaterial;
    headLightMat: THREE.MeshStandardMaterial;
    beamPoolMat: THREE.MeshBasicMaterial;
    tireGeo: THREE.CylinderGeometry;
    hubGeo: THREE.CylinderGeometry;
    spokeGeo: THREE.BoxGeometry;
    beamPoolGeo: THREE.PlaneGeometry;
    headLightGeo: THREE.BoxGeometry;
    tailLightGeo: THREE.BoxGeometry;
    taxiSignMat: THREE.MeshStandardMaterial;
    taxiSignGeo: THREE.BoxGeometry;
  }
): {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  tailLightMat: THREE.MeshStandardMaterial;
  halfLen: number;
  halfWidth: number;
} {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: kind === 'van' ? 0.42 : 0.2,
    metalness: kind === 'van' ? 0.35 : 0.76,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: new THREE.Color(0xff1428),
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  const isSuv = kind === 'suv';
  const isVan = kind === 'van';
  const isCoupe = kind === 'coupe';

  const length = isVan ? 4.95 : isSuv ? 4.7 : isCoupe ? 4.25 : 4.45;
  const width = isVan ? 1.98 : isSuv ? 1.94 : 1.84;
  const halfLen = length * 0.5;
  const halfWidth = width * 0.5;

  // Lower chassis
  const lowerH = isVan ? 0.72 : isSuv ? 0.64 : isCoupe ? 0.48 : 0.56;
  const lower = new THREE.Mesh(new THREE.BoxGeometry(length, lowerH, width), bodyMat);
  lower.position.y = 0.34 + lowerH * 0.5;
  group.add(lower);

  // Upper greenhouse / cargo box
  if (isVan) {
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(3.55, 1.02, width - 0.06), bodyMat);
    cargo.position.set(-0.62, 1.48, 0);
    group.add(cargo);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, width - 0.14), shared.cabinGlassMat);
    cab.position.set(1.5, 1.34, 0);
    group.add(cab);
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.12, width - 0.1), bodyMat);
    cabRoof.position.set(1.48, 1.72, 0);
    group.add(cabRoof);
  } else {
    const mid = new THREE.Mesh(
      new THREE.BoxGeometry(length - 0.28, 0.24, width - 0.08),
      bodyMat
    );
    mid.position.set(0.06, lower.position.y + lowerH * 0.5 + 0.08, 0);
    group.add(mid);

    const cabinLen = isSuv ? 2.65 : isCoupe ? 1.82 : 2.15;
    const cabinH = isSuv ? 0.68 : isCoupe ? 0.44 : 0.54;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(cabinLen, cabinH, width - 0.28),
      shared.cabinGlassMat
    );
    cabin.position.set(isSuv ? -0.35 : -0.22, mid.position.y + 0.12 + cabinH * 0.5, 0);
    group.add(cabin);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(cabinLen - 0.32, 0.08, width - 0.34),
      bodyMat
    );
    roof.position.set(cabin.position.x - 0.04, cabin.position.y + cabinH * 0.5 + 0.03, 0);
    group.add(roof);

    if (kind === 'taxi') {
      const taxiSign = new THREE.Mesh(shared.taxiSignGeo, shared.taxiSignMat);
      taxiSign.position.set(roof.position.x, roof.position.y + 0.13, 0);
      group.add(taxiSign);
    }
  }

  // Front & rear bumpers (shared per vehicle)
  const bumperGeo = new THREE.BoxGeometry(0.14, 0.28, width + 0.02);
  for (const bx of [-halfLen - 0.04, halfLen + 0.04]) {
    const bumper = new THREE.Mesh(bumperGeo, shared.trimMat);
    bumper.position.set(bx, 0.42, 0);
    group.add(bumper);
  }

  // Headlights (+X front) & Taillights (-X rear)
  const lampZ = width * 0.35;
  for (const zOff of [-lampZ, lampZ]) {
    const hl = new THREE.Mesh(shared.headLightGeo, shared.headLightMat);
    hl.position.set(halfLen + 0.02, 0.7, zOff);
    group.add(hl);

    const tl = new THREE.Mesh(shared.tailLightGeo, tailLightMat);
    tl.position.set(-halfLen - 0.02, 0.72, zOff);
    group.add(tl);
  }

  // Soft additive tapered headlight beam cones gliding across wet asphalt (shared geometry)
  for (const zOff of [-lampZ * 0.8, lampZ * 0.8]) {
    const pool = new THREE.Mesh(shared.beamPoolGeo, shared.beamPoolMat);
    pool.position.set(halfLen + 3.1, 0.02, zOff);
    group.add(pool);
  }

  // Rotating Wheels (shared tire/hub/spoke geometries)
  const wheelX = halfLen - 0.82;
  const wheelZ = width * 0.49;
  const wheelCoords: Array<[number, number]> = [
    [wheelX, wheelZ],
    [wheelX, -wheelZ],
    [-wheelX, wheelZ],
    [-wheelX, -wheelZ],
  ];
  for (const [wx, wz] of wheelCoords) {
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(wx, 0.34, wz);
    const tire = new THREE.Mesh(shared.tireGeo, shared.wheelMat);
    const hub = new THREE.Mesh(shared.hubGeo, shared.rimMat);
    const spoke = new THREE.Mesh(shared.spokeGeo, shared.rimMat);
    wheelPivot.add(tire, hub, spoke);
    group.add(wheelPivot);
    wheels.push(wheelPivot);
  }

  if (dir < 0) {
    group.rotation.y = Math.PI;
  }

  return { group, wheels, tailLightMat, halfLen, halfWidth };
}

export function buildExterior(
  scene: THREE.Scene,
  textures: TextureLibrary,
  shared: SharedWorldResources
): ExteriorBuildResult {
  const tileTexture = shared.getTiledTexture;
  const group = new THREE.Group();
  group.name = 'exterior-world';
  scene.add(group);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];
  const pulsingNeonMats: Array<{ mat: THREE.MeshStandardMaterial; base: number; phase: number }> = [];
  const dummy = new THREE.Object3D();

  // 1. Night Sky Dome
  group.add(createSkyDome());

  // =========================================================================
  // 2. EXPANDED 2-LANE WET URBAN BOULEVARD (z = 16..25.6, x = -48..+48, y = -0.05)
  // =========================================================================
  const asphaltColor = tileTexture(textures.asphalt, 18, 3.2);
  const asphaltRough = tileTexture(textures.asphaltRoughness, 18, 3.2);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltColor,
    roughnessMap: asphaltRough,
    roughness: 0.72,
    metalness: 0.24,
  });
  const asphaltMesh = new THREE.Mesh(new THREE.PlaneGeometry(96, 10.0), asphaltMat);
  asphaltMesh.rotation.x = -Math.PI / 2;
  asphaltMesh.position.set(0, -0.05, 20.8);
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // Rain-slicked wet puddle reflection patches across both lanes
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x090b14,
    roughness: 0.05,
    metalness: 0.84,
    transparent: true,
    opacity: 0.56,
  });
  const puddleSpecs: Array<[number, number, number, number]> = [
    [0.6, 18.2, 4.4, 1.8],
    [-6.2, 17.8, 3.4, 1.6],
    [6.4, 19.0, 3.6, 1.7],
    [-2.0, 23.0, 4.0, 1.8],
    [5.0, 23.6, 3.2, 1.5],
    [-15.0, 20.5, 4.0, 1.8],
    [15.0, 21.2, 4.2, 1.9],
  ];
  const puddleGeo = new THREE.CircleGeometry(1, 22);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddleInst = new THREE.InstancedMesh(puddleGeo, puddleMat, puddleSpecs.length);
  for (let i = 0; i < puddleSpecs.length; i++) {
    const [px, pz, rx, rz] = puddleSpecs[i];
    dummy.position.set(px, -0.044, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(rx, 1, rz);
    dummy.updateMatrix();
    puddleInst.setMatrixAt(i, dummy.matrix);
  }
  puddleInst.instanceMatrix.needsUpdate = true;
  group.add(puddleInst);

  // Double amber center boulevard markings along z = 20.8
  const amberPaintMat = new THREE.MeshStandardMaterial({
    color: 0xd4a63a,
    roughness: 0.62,
    metalness: 0.05,
    transparent: true,
    opacity: 0.68,
  });
  const dashGeo = new THREE.PlaneGeometry(2.6, 0.12);
  dashGeo.rotateX(-Math.PI / 2);
  const dashInst = new THREE.InstancedMesh(dashGeo, amberPaintMat, 40);
  let dIdx = 0;
  for (let i = 0; i < 20; i++) {
    const lx = -38 + i * 4.0;
    for (const dz of [-0.14, 0.14]) {
      dummy.position.set(lx, -0.042, 20.8 + dz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dashInst.setMatrixAt(dIdx++, dummy.matrix);
    }
  }
  dashInst.instanceMatrix.needsUpdate = true;
  group.add(dashInst);

  // Crisp White Zebra Crosswalk Stripes at x = -11.5 & x = +11.5 + Stop Lines
  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: 0xdce2ea,
    roughness: 0.58,
    metalness: 0.05,
    transparent: true,
    opacity: 0.72,
  });
  const zebraGeo = new THREE.PlaneGeometry(2.3, 0.48);
  zebraGeo.rotateX(-Math.PI / 2);
  const zebraInst = new THREE.InstancedMesh(zebraGeo, whitePaintMat, 18);
  let zIdx = 0;
  for (const cx of [-11.5, 11.5]) {
    for (let s = 0; s < 9; s++) {
      dummy.position.set(cx, -0.041, 16.7 + s * 1.02);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      zebraInst.setMatrixAt(zIdx++, dummy.matrix);
    }
  }
  zebraInst.instanceMatrix.needsUpdate = true;
  group.add(zebraInst);

  // Stop lines before crosswalks (Near lane +X at x = -13.6, Far lane -X at x = +13.6)
  const stopLineNear = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 4.2).rotateX(-Math.PI / 2), whitePaintMat);
  stopLineNear.position.set(-13.5, -0.041, 18.4);
  group.add(stopLineNear);
  const stopLineFar = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 4.2).rotateX(-Math.PI / 2), whitePaintMat);
  stopLineFar.position.set(13.5, -0.041, 23.2);
  group.add(stopLineFar);

  // Recessed Storm Drain Grates & Cast-Iron Manhole Covers
  const castIronMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.metal, 2, 2),
    color: 0x262832,
    roughness: 0.55,
    metalness: 0.75,
  });
  for (const [gx, gz] of [
    [-7.5, 16.36],
    [7.5, 16.36],
    [-7.5, 25.24],
    [7.5, 25.24],
  ]) {
    const grate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.015, 0.42), castIronMat);
    grate.position.set(gx, -0.044, gz);
    group.add(grate);
  }
  for (const mx of [-4.5, 6.2]) {
    const manhole = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.014, 16), castIronMat);
    manhole.position.set(mx, -0.043, 20.8);
    group.add(manhole);
  }

  // =========================================================================
  // 3. CLUB SIDEWALK (z = 10..16) & OPPOSITE SIDEWALK (z = 25.6..32.0)
  // =========================================================================
  const sidewalkTex = tileTexture(textures.sidewalk, 28, 3);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.56,
    metalness: 0.08,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 24, 1),
    color: 0x626570,
    roughness: 0.72,
    metalness: 0.05,
  });

  // Club Sidewalk (z = 10..16, x = -46..+46, top flush at y = 0.005)
  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(92, 0.06, 6.0), sidewalkMat);
  sidewalk.position.set(0, -0.025, 13.0);
  sidewalk.receiveShadow = true;
  group.add(sidewalk);

  const nearCurb = new THREE.Mesh(new THREE.BoxGeometry(92, 0.075, 0.24), curbMat);
  nearCurb.position.set(0, -0.02, 16.02);
  group.add(nearCurb);

  // Opposite Sidewalk (z = 25.6..31.6, x = -46..+46, top at y = 0.005)
  const farSidewalk = new THREE.Mesh(new THREE.BoxGeometry(92, 0.06, 6.0), sidewalkMat);
  farSidewalk.position.set(0, -0.025, 28.6);
  farSidewalk.receiveShadow = true;
  group.add(farSidewalk);

  const farCurb = new THREE.Mesh(new THREE.BoxGeometry(92, 0.075, 0.24), curbMat);
  farCurb.position.set(0, -0.02, 25.58);
  group.add(farCurb);

  // Plush crimson entrance red carpet runner from curb (z = 15.8) to doorway (z = 10.0)
  const carpetTex = tileTexture(textures.velvet, 1.5, 4);
  const carpetMat = new THREE.MeshStandardMaterial({
    map: carpetTex,
    color: 0x8f0d2b,
    roughness: 0.85,
    metalness: 0.04,
  });
  const carpet = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.014, 5.75), carpetMat);
  carpet.position.set(0, 0.012, 12.92);
  carpet.receiveShadow = true;
  group.add(carpet);

  const brassMat = shared.materials.brass;
  for (const sx of [-1.2, 1.2]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.016, 5.76), brassMat);
    trim.position.set(sx, 0.013, 12.92);
    group.add(trim);
  }

  // =========================================================================
  // 4. CLUB FRONT FACADE WALL AT z = 10 (x = -14..+14, y = 0..7.5)
  // =========================================================================
  const brickColor = tileTexture(textures.brick, 7, 3.5);
  const brickBump = tileTexture(textures.brickBump, 7, 3.5);
  const facadeBrickMat = new THREE.MeshStandardMaterial({
    map: brickColor,
    bumpMap: brickBump,
    bumpScale: 0.05,
    color: 0x4f445c,
    roughness: 0.8,
    metalness: 0.06,
  });
  const concreteTrimMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 4, 1),
    color: 0x32313e,
    roughness: 0.62,
    metalness: 0.14,
  });
  const darkMetalMat = shared.materials.darkMetal;

  const leftFacade = new THREE.Mesh(new THREE.BoxGeometry(12.8, 7.5, 0.36), facadeBrickMat);
  leftFacade.position.set(-7.6, 3.75, 10.0);
  leftFacade.receiveShadow = true;
  group.add(leftFacade);

  const rightFacade = new THREE.Mesh(new THREE.BoxGeometry(12.8, 7.5, 0.36), facadeBrickMat);
  rightFacade.position.set(7.6, 3.75, 10.0);
  rightFacade.receiveShadow = true;
  group.add(rightFacade);

  const headerFacade = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.9, 0.36), facadeBrickMat);
  headerFacade.position.set(0, 5.05, 10.0);
  group.add(headerFacade);

  const leftPlinth = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.85, 0.14), concreteTrimMat);
  leftPlinth.position.set(-7.6, 0.425, 10.22);
  group.add(leftPlinth);
  const rightPlinth = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.85, 0.14), concreteTrimMat);
  rightPlinth.position.set(7.6, 0.425, 10.22);
  group.add(rightPlinth);

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(28.4, 0.48, 0.65), concreteTrimMat);
  cornice.position.set(0, 7.52, 10.12);
  group.add(cornice);

  const pilasterXs = [-13.6, -10.2, -6.2, -2.0, 2.0, 6.2, 10.2, 13.6];
  const pilasterGeo = new THREE.BoxGeometry(0.46, 7.3, 0.24);
  const pilasterInst = new THREE.InstancedMesh(pilasterGeo, concreteTrimMat, pilasterXs.length);
  for (let i = 0; i < pilasterXs.length; i++) {
    dummy.position.set(pilasterXs[i], 3.65, 10.22);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pilasterInst.setMatrixAt(i, dummy.matrix);
  }
  pilasterInst.instanceMatrix.needsUpdate = true;
  group.add(pilasterInst);

  const upperWindowMat = new THREE.MeshStandardMaterial({
    color: 0x160a24,
    emissive: new THREE.Color(0x521268),
    emissiveIntensity: 0.65,
    roughness: 0.14,
    metalness: 0.85,
  });
  for (const wx of [-11.9, -8.2, 8.2, 11.9]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.9, 0.14), darkMetalMat);
    frame.position.set(wx, 5.2, 10.2);
    group.add(frame);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 1.66), upperWindowMat);
    pane.position.set(wx, 5.2, 10.28);
    group.add(pane);
  }

  colliders.push(
    { id: 'facade-left', minX: -14.2, maxX: -1.2, minZ: 9.75, maxZ: 10.28, maxY: 7.5, active: true },
    { id: 'facade-right', minX: 1.2, maxX: 14.2, minZ: 9.75, maxZ: 10.28, maxY: 7.5, active: true }
  );

  // =========================================================================
  // 5. NEON MARQUEE CANOPY, HERO SIGN & POSTER LIGHTBOXES
  // =========================================================================
  const marqueeBody = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.62, 2.2), darkMetalMat);
  marqueeBody.position.set(0, 3.14, 11.25);
  marqueeBody.castShadow = true;
  group.add(marqueeBody);

  for (const ty of [2.82, 3.46]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(7.72, 0.05, 2.28), brassMat);
    bezel.position.set(0, ty, 11.25);
    group.add(bezel);
  }

  const rodGeo = new THREE.CylinderGeometry(0.028, 0.028, 2.25, 8);
  for (const rx of [-3.1, 3.1]) {
    const rod = new THREE.Mesh(rodGeo, darkMetalMat);
    rod.position.set(rx, 4.15, 11.1);
    rod.rotation.x = Math.PI / 4;
    group.add(rod);
  }

  const marqueeTex = textures.signTexture(
    'NIGHTCLUB  •  LIVE DJ  •  VIP LOUNGE',
    '#00f0ff',
    '#090312',
    1440,
    144
  );
  const marqueeSignMat = new THREE.MeshStandardMaterial({
    map: marqueeTex,
    emissiveMap: marqueeTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.15,
    roughness: 0.22,
    metalness: 0.1,
  });
  const marqueeSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.56), marqueeSignMat);
  marqueeSign.position.set(0, 3.14, 12.37);
  group.add(marqueeSign);
  pulsingNeonMats.push({ mat: marqueeSignMat, base: 1.12, phase: 0 });

  const sideSignTex = textures.signTexture('NIGHTCLUB', '#00f0ff', '#090312', 512, 160);
  const sideSignMat = new THREE.MeshStandardMaterial({
    map: sideSignTex,
    emissiveMap: sideSignTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.15,
    roughness: 0.24,
  });
  const leftSideSign = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 0.48), sideSignMat);
  leftSideSign.position.set(-3.82, 3.14, 11.25);
  leftSideSign.rotation.y = -Math.PI / 2;
  group.add(leftSideSign);

  const rightSideSign = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 0.48), sideSignMat);
  rightSideSign.position.set(3.82, 3.14, 11.25);
  rightSideSign.rotation.y = Math.PI / 2;
  group.add(rightSideSign);

  const heroSignTex = textures.signTexture('VELVET PULSE', '#ff34dc', '#070210', 1024, 300);
  const heroSignMat = new THREE.MeshStandardMaterial({
    map: heroSignTex,
    emissiveMap: heroSignTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  const heroBacking = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.85, 0.14), darkMetalMat);
  heroBacking.position.set(0, 5.25, 10.26);
  group.add(heroBacking);
  const heroSign = new THREE.Mesh(new THREE.PlaneGeometry(8.3, 1.62), heroSignMat);
  heroSign.position.set(0, 5.25, 10.35);
  group.add(heroSign);
  pulsingNeonMats.push({ mat: heroSignMat, base: 1.3, phase: 0.5 });

  const magentaTubeMat = new THREE.MeshStandardMaterial({
    color: 0xff3ee0,
    emissive: new THREE.Color(0xff1fd4),
    emissiveIntensity: 1.32,
    roughness: 0.18,
  });
  const cyanTubeMat = new THREE.MeshStandardMaterial({
    color: 0x3ef5ff,
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 1.24,
    roughness: 0.18,
  });
  pulsingNeonMats.push(
    { mat: magentaTubeMat, base: 1.28, phase: 0.2 },
    { mat: cyanTubeMat, base: 1.2, phase: 1.4 }
  );

  const frontTopTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 7.65, 8).rotateZ(Math.PI / 2),
    cyanTubeMat
  );
  frontTopTube.position.set(0, 3.47, 12.39);
  group.add(frontTopTube);
  const frontBotTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 7.65, 8).rotateZ(Math.PI / 2),
    magentaTubeMat
  );
  frontBotTube.position.set(0, 2.81, 12.39);
  group.add(frontBotTube);

  for (const hy of [4.32, 6.18]) {
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 8.6, 8).rotateZ(Math.PI / 2),
      cyanTubeMat
    );
    bar.position.set(0, hy, 10.37);
    group.add(bar);
  }

  for (const ex of [-1.46, 1.46]) {
    const vTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.74, 10), magentaTubeMat);
    vTube.position.set(ex, 1.38, 10.24);
    group.add(vTube);
    const outerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.55, 8), cyanTubeMat);
    outerTube.position.set(ex + (ex < 0 ? -0.18 : 0.18), 1.32, 10.24);
    group.add(outerTube);
  }

  const downlightMat = new THREE.MeshStandardMaterial({
    color: 0xffe9d2,
    emissive: new THREE.Color(0xffcfa0),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  for (const dx of [-2.4, -0.8, 0.8, 2.4]) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 14), downlightMat);
    disc.position.set(dx, 2.82, 11.35);
    group.add(disc);
  }

  const posters: Array<{ x: number; title: string; color: string }> = [
    { x: -4.1, title: 'TONIGHT: DEEP HOUSE', color: '#ff34d4' },
    { x: 4.1, title: 'VELVET VIP LOUNGE', color: '#00eeff' },
    { x: -8.2, title: 'LIVE DJ // 124 BPM', color: '#b44dff' },
    { x: 8.2, title: 'SIGNATURE COCKTAILS', color: '#ffaa33' },
  ];
  for (const p of posters) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.58, 1.92, 0.12), darkMetalMat);
    box.position.set(p.x, 1.92, 10.22);
    group.add(box);
    const pTex = textures.signTexture(p.title, p.color, '#0c0618', 512, 640);
    const pMat = new THREE.MeshStandardMaterial({
      map: pTex,
      emissiveMap: pTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.55,
      roughness: 0.2,
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.76), pMat);
    face.position.set(p.x, 1.92, 10.29);
    group.add(face);
  }

  // =========================================================================
  // 6. VELVET ROPE QUEUE & VIP STEP-AND-REPEAT PHOTO BACKDROP
  // =========================================================================
  const postXs = [-7.0, -5.65, -4.3, -2.95, -1.65];
  const postZs = [11.25, 13.05];
  const totalPosts = postXs.length * postZs.length;

  const baseGeo = new THREE.CylinderGeometry(0.15, 0.18, 0.045, 16);
  const poleGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.94, 12);
  const ballGeo = new THREE.SphereGeometry(0.048, 14, 10);

  const baseInst = new THREE.InstancedMesh(baseGeo, brassMat, totalPosts);
  const poleInst = new THREE.InstancedMesh(poleGeo, brassMat, totalPosts);
  const ballInst = new THREE.InstancedMesh(ballGeo, brassMat, totalPosts);

  let idx = 0;
  for (const pz of postZs) {
    for (const px of postXs) {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(px, 0.025, pz);
      dummy.updateMatrix();
      baseInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(px, 0.49, pz);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(px, 0.98, pz);
      dummy.updateMatrix();
      ballInst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
  }
  baseInst.instanceMatrix.needsUpdate = true;
  poleInst.instanceMatrix.needsUpdate = true;
  ballInst.instanceMatrix.needsUpdate = true;
  group.add(baseInst, poleInst, ballInst);

  const ropeMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.velvet, 3, 1),
    color: 0xa60c2c,
    roughness: 0.78,
    metalness: 0.06,
  });
  for (const pz of postZs) {
    for (let i = 0; i < postXs.length - 1; i++) {
      const x0 = postXs[i];
      const x1 = postXs[i + 1];
      const xm = (x0 + x1) * 0.5;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(x0, 0.88, pz),
        new THREE.Vector3(xm, 0.62, pz),
        new THREE.Vector3(x1, 0.88, pz)
      );
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.026, 8, false), ropeMat));
    }
  }
  colliders.push(
    { id: 'rope-queue-front', minX: -7.15, maxX: -1.55, minZ: 12.92, maxZ: 13.2, maxY: 1.5, active: true },
    { id: 'rope-queue-back', minX: -7.15, maxX: -1.55, minZ: 11.1, maxZ: 11.4, maxY: 1.5, active: true }
  );

  // VIP Step-and-Repeat Photo Backdrop on East Sidewalk
  {
    const photoWall = new THREE.Group();
    photoWall.position.set(5.65, 0, 11.35);
    photoWall.rotation.y = -0.42;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.48, 0.1), darkMetalMat);
    frame.position.y = 1.26;
    photoWall.add(frame);

    const brassTop = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.06, 0.14), brassMat);
    brassTop.position.y = 2.51;
    photoWall.add(brassTop);

    const stepRepeatTex = textures.signTexture('VELVET PULSE  ★  VIP PRESS', '#ff3de0', '#12061e', 768, 768);
    const stepRepeatMat = new THREE.MeshStandardMaterial({
      map: stepRepeatTex,
      emissiveMap: stepRepeatTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.35,
      roughness: 0.3,
    });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.3), stepRepeatMat);
    banner.position.set(0, 1.26, 0.056);
    photoWall.add(banner);

    for (const bx of [-1.14, 1.14]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.38, 8), cyanTubeMat);
      tube.position.set(bx, 1.26, 0.065);
      photoWall.add(tube);
    }

    group.add(photoWall);
    colliders.push({
      id: 'exterior-step-repeat',
      minX: 4.5,
      maxX: 6.75,
      minZ: 10.75,
      maxZ: 11.95,
      maxY: 2.7,
      active: true,
    });

    interactables.push({
      id: 'press-wall-pose',
      label: 'Strike a Pose at VIP Press Wall',
      position: new THREE.Vector3(5.65, 1.35, 11.95),
      radius: 2.6,
      onInteract: (ctx) => {
        ctx.triggerPaparazzi('RED CARPET ARRIVAL — VELVET PULSE VIP PRESS!');
      },
    });
  }

  const photoMedallion = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.48, 28).rotateX(-Math.PI / 2),
    brassMat
  );
  photoMedallion.position.set(0, 0.022, 12.6);
  group.add(photoMedallion);

  // =========================================================================
  // 7. OPPOSITE SIDEWALK STOREFRONTS, BUS SHELTER, BOLLARDS & STREETLAMPS
  // =========================================================================
  const flankMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 4, 6),
    color: 0x26273a,
    roughness: 0.82,
    metalness: 0.12,
  });
  const flankBrickMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.brick, 4, 6),
    color: 0x2f283f,
    roughness: 0.84,
    metalness: 0.06,
  });

  // Flanking urban buildings on club side:
  // Front wings trimmed strictly to z in [6.0, 10.0] + outer blocks outside |x| >= 25.6
  // so x = ±14, z = 1.85..3.55 doorways and expanded ±25m Arcade / Ruby rooms are 100% unobstructed!
  const leftBldg = new THREE.Mesh(new THREE.BoxGeometry(28, 14, 4.0), flankBrickMat);
  leftBldg.position.set(-28, 7, 8.0);
  group.add(leftBldg);
  const leftBldgOuter = new THREE.Mesh(new THREE.BoxGeometry(18, 14, 22), flankBrickMat);
  leftBldgOuter.position.set(-34.6, 7, -5.0);
  group.add(leftBldgOuter);

  const rightBldg = new THREE.Mesh(new THREE.BoxGeometry(28, 15.5, 4.0), flankMat);
  rightBldg.position.set(28, 7.75, 8.0);
  group.add(rightBldg);
  const rightBldgOuter = new THREE.Mesh(new THREE.BoxGeometry(18, 15.5, 22), flankMat);
  rightBldgOuter.position.set(34.6, 7.75, -5.0);
  group.add(rightBldgOuter);

  // Opposite City Block Buildings (z = 30.2..38.2 facing -Z toward boulevard)
  const oppBlocks: Array<[number, number, number, number]> = [
    [-26, 13, 18, 34.4],
    [-9, 15.5, 16, 34.4],
    [9, 14, 16, 34.4],
    [26, 16.5, 18, 34.4],
  ];
  for (const [bx, bh, bw, bz] of oppBlocks) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 8.2), bx < 0 ? flankBrickMat : flankMat);
    b.position.set(bx, bh * 0.5, bz);
    group.add(b);
  }

  // Late-Night Storefront #1: "MIDNIGHT RAMEN" (x = -8.5, z = 30.25)
  {
    const ramenWinMat = new THREE.MeshStandardMaterial({
      color: 0xffb35c,
      emissive: new THREE.Color(0xff8424),
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const ramenWin = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.5), ramenWinMat);
    ramenWin.position.set(-8.5, 1.55, 30.24);
    ramenWin.rotation.y = Math.PI;
    group.add(ramenWin);

    const ramenAwning = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.36, 1.2), darkMetalMat);
    ramenAwning.position.set(-8.5, 3.1, 29.7);
    group.add(ramenAwning);

    const ramenTex = textures.signTexture('MIDNIGHT RAMEN', '#ff9933', '#140804', 768, 180);
    const ramenSignMat = new THREE.MeshStandardMaterial({
      map: ramenTex,
      emissiveMap: ramenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    const ramenSign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.92), ramenSignMat);
    ramenSign.position.set(-8.5, 3.85, 30.22);
    ramenSign.rotation.y = Math.PI;
    group.add(ramenSign);

    interactables.push({
      id: 'midnight-ramen',
      label: 'Order Steaming Bowl at Midnight Ramen',
      position: new THREE.Vector3(-8.5, 1.4, 28.6),
      radius: 3.3,
      onInteract: (ctx) => {
        ctx.soberUp(2.5);
        ctx.playSfx('ramen');
        ctx.markMilestone('ramen');
        ctx.showToast(
          'Midnight Ramen: Rich tonkotsu broth & scallions — hits the spot! (-2.5 drinks)',
          4600
        );
      },
    });
  }

  // Late-Night Storefront #2: "VINYL RECORDS" (x = +8.5, z = 30.25)
  {
    const vinylWinMat = new THREE.MeshStandardMaterial({
      color: 0x3b2c66,
      emissive: new THREE.Color(0x522699),
      emissiveIntensity: 1.05,
      roughness: 0.18,
    });
    const vinylWin = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.5), vinylWinMat);
    vinylWin.position.set(8.5, 1.55, 30.24);
    vinylWin.rotation.y = Math.PI;
    group.add(vinylWin);

    // Colorful LP sleeves displayed inside the record store window
    const lpGeo = new THREE.BoxGeometry(0.58, 0.58, 0.04);
    const lpColors = [0xff34d4, 0x00eeff, 0xffcc33, 0x38ff7a, 0xff5252];
    for (let i = 0; i < 5; i++) {
      const lp = new THREE.Mesh(
        lpGeo,
        new THREE.MeshStandardMaterial({
          color: lpColors[i],
          emissive: new THREE.Color(lpColors[i]),
          emissiveIntensity: 0.45,
          roughness: 0.35,
        })
      );
      lp.position.set(6.5 + i * 1.0, 1.35, 30.18);
      group.add(lp);
    }

    const vinylAwning = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.36, 1.2), darkMetalMat);
    vinylAwning.position.set(8.5, 3.1, 29.7);
    group.add(vinylAwning);

    const vinylTex = textures.signTexture('VINYL RECORDS', '#00f0ff', '#090418', 768, 180);
    const vinylSignMat = new THREE.MeshStandardMaterial({
      map: vinylTex,
      emissiveMap: vinylTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    const vinylSign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.92), vinylSignMat);
    vinylSign.position.set(8.5, 3.85, 30.22);
    vinylSign.rotation.y = Math.PI;
    group.add(vinylSign);

    let dugCrate = false;
    interactables.push({
      id: 'vinyl-records',
      label: 'Dig Through Late-Night Vinyl Crates',
      position: new THREE.Vector3(8.5, 1.4, 28.6),
      radius: 3.3,
      getLabel: () =>
        dugCrate ? 'Browse Rare White-Label Vinyls' : 'Dig Through Late-Night Vinyl Crates',
      onInteract: (ctx) => {
        const unlocked = ctx.unlockBonusTrack();
        ctx.markMilestone('vinyl-secret');
        ctx.playSfx('scratch');
        dugCrate = true;
        if (unlocked) {
          ctx.showToast(
            'Vinyl Records: Found a rare white-label 12"! Secret bonus track unlocked in the DJ rotation (Press [T])!',
            5200
          );
        } else {
          ctx.showToast(
            'Vinyl Records: Already snagged the rare white-label 12" — press [T] or visit the DJ Booth to spin it!',
            4400
          );
        }
      },
    });
  }

  // Illuminated Glass Bus Shelter on Opposite Sidewalk (x = 0, z = 28.8)
  {
    const shelter = new THREE.Group();
    shelter.position.set(0, 0, 28.95);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 1.45), darkMetalMat);
    roof.position.y = 2.48;
    shelter.add(roof);

    const shelterGlassMat = shared.materials.smokedGlass;
    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.35, 0.06), shelterGlassMat);
    backGlass.position.set(0, 1.24, 0.65);
    shelter.add(backGlass);

    const shelterPostGeo = new THREE.BoxGeometry(0.1, 2.45, 0.1);
    for (const px of [-1.75, 1.75]) {
      const post = new THREE.Mesh(shelterPostGeo, darkMetalMat);
      post.position.set(px, 1.22, -0.58);
      shelter.add(post);
      const backPost = new THREE.Mesh(shelterPostGeo, darkMetalMat);
      backPost.position.set(px, 1.22, 0.65);
      shelter.add(backPost);
    }

    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.46), darkMetalMat);
    bench.position.set(-0.45, 0.48, 0.34);
    shelter.add(bench);

    // Backlit glowing city transit event poster panel on right end of bus shelter
    const busAdTex = textures.signTexture('VELVET PULSE // TONIGHT', '#ff34dc', '#0b0418', 512, 640);
    const busAdMat = new THREE.MeshStandardMaterial({
      map: busAdTex,
      emissiveMap: busAdTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.7,
      roughness: 0.2,
    });
    const adBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 1.22), darkMetalMat);
    adBox.position.set(1.75, 1.22, 0.05);
    shelter.add(adBox);
    const adFace = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.88), busAdMat);
    adFace.position.set(1.66, 1.22, 0.05);
    adFace.rotation.y = -Math.PI / 2;
    shelter.add(adFace);

    group.add(shelter);

    interactables.push({
      id: 'bus-shelter-cab',
      label: 'Call a Cab / Leave in Style',
      position: new THREE.Vector3(0, 1.35, 28.25),
      radius: 3.1,
      onInteract: (ctx) => {
        ctx.playSfx('cab');
        ctx.callCabEnding();
      },
    });
  }

  // Sidewalk Bollards & Urban Litter Bins (InstancedMesh + Colliders!)
  const bollardCoords: Array<[number, number]> = [
    [-8.5, 15.65],
    [-5.5, 15.65],
    [5.5, 15.65],
    [8.5, 15.65],
    [-8.5, 25.95],
    [8.5, 25.95],
  ];
  const bollardGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.85, 10);
  const bollardInst = new THREE.InstancedMesh(bollardGeo, darkMetalMat, bollardCoords.length);
  for (let i = 0; i < bollardCoords.length; i++) {
    const [bx, bz] = bollardCoords[i];
    dummy.position.set(bx, 0.425, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollardInst.setMatrixAt(i, dummy.matrix);
    colliders.push({
      id: `exterior-bollard-${i}`,
      minX: bx - 0.14,
      maxX: bx + 0.14,
      minZ: bz - 0.14,
      maxZ: bz + 0.14,
      minY: 0,
      maxY: 1.2,
      active: true,
    });
  }
  bollardInst.instanceMatrix.needsUpdate = true;
  group.add(bollardInst);

  const binCoords: Array<[number, number]> = [
    [-14.8, 10.85],
    [14.8, 10.85],
    [-4.5, 28.5],
  ];
  const binGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.82, 12);
  const binInst = new THREE.InstancedMesh(binGeo, darkMetalMat, binCoords.length);
  for (let i = 0; i < binCoords.length; i++) {
    const [bx, bz] = binCoords[i];
    dummy.position.set(bx, 0.41, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    binInst.setMatrixAt(i, dummy.matrix);
    colliders.push({
      id: `exterior-bin-${i}`,
      minX: bx - 0.28,
      maxX: bx + 0.28,
      minZ: bz - 0.28,
      maxZ: bz + 0.28,
      minY: 0,
      maxY: 1.2,
      active: true,
    });
  }
  binInst.instanceMatrix.needsUpdate = true;
  group.add(binInst);

  // Cobra-Head Streetlamps on BOTH Sides of the Boulevard (InstancedMesh: 32 -> 4 draw calls!)
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffdfad,
    emissive: new THREE.Color(0xffbb66),
    emissiveIntensity: 2.6,
    roughness: 0.1,
  });
  const streetLampPositions: Array<[number, number, number]> = [
    [-10, 15.75, 1],
    [10, 15.75, 1],
    [-25, 15.75, 1],
    [25, 15.75, 1],
    [-10, 25.85, -1],
    [10, 25.85, -1],
    [-25, 25.85, -1],
    [25, 25.85, -1],
  ];
  const lampPoleGeo = new THREE.CylinderGeometry(0.075, 0.11, 5.6, 10);
  const lampArmGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.65, 8).rotateX(Math.PI / 2);
  const lampHeadGeo = new THREE.BoxGeometry(0.36, 0.1, 0.68);
  const lampBulbGeo = new THREE.PlaneGeometry(0.28, 0.54).rotateX(Math.PI / 2);

  const lampCount = streetLampPositions.length;
  const lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, darkMetalMat, lampCount);
  const lampArmInst = new THREE.InstancedMesh(lampArmGeo, darkMetalMat, lampCount);
  const lampHeadInst = new THREE.InstancedMesh(lampHeadGeo, darkMetalMat, lampCount);
  const lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, lampBulbMat, lampCount);

  for (let i = 0; i < lampCount; i++) {
    const [lx, lz, armDirZ] = streetLampPositions[i];
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(lx, 2.8, lz);
    dummy.updateMatrix();
    lampPoleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 5.55, lz + armDirZ * 0.72);
    dummy.updateMatrix();
    lampArmInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 5.56, lz + armDirZ * 1.45);
    dummy.updateMatrix();
    lampHeadInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 5.5, lz + armDirZ * 1.45);
    dummy.updateMatrix();
    lampBulbInst.setMatrixAt(i, dummy.matrix);

    if (Math.abs(lx) <= 15) {
      colliders.push({
        id: `streetlamp-${lx}-${lz}`,
        minX: lx - 0.22,
        maxX: lx + 0.22,
        minZ: lz - 0.22,
        maxZ: lz + 0.22,
        maxY: 5.8,
        active: true,
      });
    }
  }
  lampPoleInst.instanceMatrix.needsUpdate = true;
  lampArmInst.instanceMatrix.needsUpdate = true;
  lampHeadInst.instanceMatrix.needsUpdate = true;
  lampBulbInst.instanceMatrix.needsUpdate = true;
  group.add(lampPoleInst, lampArmInst, lampHeadInst, lampBulbInst);

  // =========================================================================
  // 8. LIVE TRAFFIC SIGNALS AT (±13.5, 0, 16.0) & CROSSWALK BUTTON
  // =========================================================================
  const redSignalMat = new THREE.MeshStandardMaterial({
    color: 0x3a080c,
    emissive: new THREE.Color(0xff1828),
    emissiveIntensity: 0.12,
    roughness: 0.2,
  });
  const amberSignalMat = new THREE.MeshStandardMaterial({
    color: 0x3a2408,
    emissive: new THREE.Color(0xffaa18),
    emissiveIntensity: 0.12,
    roughness: 0.2,
  });
  const greenSignalMat = new THREE.MeshStandardMaterial({
    color: 0x083a1c,
    emissive: new THREE.Color(0x18ff68),
    emissiveIntensity: 2.5,
    roughness: 0.2,
  });
  const crosswalkLedMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });

  for (const sx of [-13.5, 13.5]) {
    const sigPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5.2, 10), darkMetalMat);
    sigPole.position.set(sx, 2.6, 16.0);
    group.add(sigPole);

    const cantArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 3.2, 8).rotateX(Math.PI / 2),
      darkMetalMat
    );
    cantArm.position.set(sx, 5.05, 17.5);
    group.add(cantArm);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.02, 0.34), darkMetalMat);
    housing.position.set(sx, 4.75, 18.85);
    group.add(housing);

    // Signal lenses visible from both +X and -X approaches
    const lensMats = [redSignalMat, amberSignalMat, greenSignalMat];
    for (let b = 0; b < 3; b++) {
      const ly = 5.05 - b * 0.3;
      for (const faceX of [-0.2, 0.2]) {
        const lens = new THREE.Mesh(
          new THREE.CircleGeometry(0.11, 14).rotateY(faceX > 0 ? Math.PI / 2 : -Math.PI / 2),
          lensMats[b]
        );
        lens.position.set(sx + faceX, ly, 18.85);
        group.add(lens);
      }
    }

    colliders.push({
      id: `traffic-pole-${sx}`,
      minX: sx - 0.22,
      maxX: sx + 0.22,
      minZ: 15.78,
      maxZ: 16.22,
      maxY: 5.4,
      active: true,
    });
  }

  // Interactive Crosswalk Push-Button Box on West Signal Pole (-13.2, 1.3, 15.8)
  const cwBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 0.16), darkMetalMat);
  cwBox.position.set(-13.34, 1.28, 15.84);
  group.add(cwBox);
  const cwBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12).rotateX(Math.PI / 2), crosswalkLedMat);
  cwBtn.position.set(-13.34, 1.26, 15.74);
  group.add(cwBtn);

  // Traffic Light State (18s auto cycle: 0..11s green, 11..13.5s amber, 13.5..18s red)
  let signalTimer = 1.5; // start on green so traffic glides smoothly on frame 1!
  let forcedRedTimer = 0;

  interactables.push({
    id: 'crosswalk-button',
    label: 'Press Crosswalk Signal Button',
    position: new THREE.Vector3(-13.2, 1.3, 15.8),
    radius: 2.5,
    getLabel: () =>
      forcedRedTimer > 0.2 ? 'Crosswalk Signal Active (WALK)' : 'Press Crosswalk Signal Button',
    onInteract: (ctx) => {
      forcedRedTimer = 7.0;
      signalTimer = 14.0;
      ctx.showToast(
        'Crosswalk Signal: RED LIGHT — Boulevard traffic halting so you can cross safely!',
        4400
      );
    },
  });

  // =========================================================================
  // 9. MOVING 3D CITY TRAFFIC (6 VARIED VEHICLES ACROSS 2 LANES!)
  // =========================================================================
  const sharedVehicleMats = {
    cabinGlassMat: new THREE.MeshStandardMaterial({
      color: 0x0b101b,
      roughness: 0.08,
      metalness: 0.86,
    }),
    trimMat: new THREE.MeshStandardMaterial({
      color: 0x14151a,
      roughness: 0.6,
      metalness: 0.3,
    }),
    wheelMat: new THREE.MeshStandardMaterial({
      color: 0x101114,
      roughness: 0.78,
      metalness: 0.15,
    }),
    rimMat: new THREE.MeshStandardMaterial({
      color: 0xc2cbd6,
      roughness: 0.24,
      metalness: 0.9,
    }),
    headLightMat: new THREE.MeshStandardMaterial({
      color: 0xfff5dc,
      emissive: new THREE.Color(0xffebc2),
      emissiveIntensity: 2.4,
      roughness: 0.15,
    }),
    beamPoolMat: new THREE.MeshBasicMaterial({
      map: createHeadlightPoolTexture(),
      color: 0xfff2cc,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    taxiSignMat: new THREE.MeshStandardMaterial({
      color: 0xffe066,
      emissive: new THREE.Color(0xffb822),
      emissiveIntensity: 2.3,
      roughness: 0.2,
    }),
    tireGeo: new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16).rotateX(Math.PI / 2),
    hubGeo: new THREE.CylinderGeometry(0.2, 0.2, 0.26, 10).rotateX(Math.PI / 2),
    spokeGeo: new THREE.BoxGeometry(0.32, 0.05, 0.27),
    beamPoolGeo: new THREE.PlaneGeometry(6.4, 2.3).rotateX(-Math.PI / 2),
    headLightGeo: new THREE.BoxGeometry(0.08, 0.14, 0.34),
    tailLightGeo: new THREE.BoxGeometry(0.08, 0.14, 0.4),
    taxiSignGeo: new THREE.BoxGeometry(0.32, 0.18, 0.68),
  };

  const vehicleSpecs: Array<{
    kind: VehicleKind;
    color: number;
    laneZ: number;
    dir: 1 | -1;
    startX: number;
    cruise: number;
  }> = [
    // Near lane z = 18.4 (+X eastbound) — staggered cleanly outside x = -6..+6 on frame 1!
    { kind: 'taxi', color: 0xe6b41c, laneZ: 18.4, dir: 1, startX: -14.5, cruise: 7.4 },
    { kind: 'suv', color: 0x141720, laneZ: 18.4, dir: 1, startX: -32.5, cruise: 7.0 },
    { kind: 'coupe', color: 0x8e1228, laneZ: 18.4, dir: 1, startX: 14.0, cruise: 8.2 },
    // Far lane z = 23.2 (-X westbound)
    { kind: 'sedan', color: 0x182236, laneZ: 23.2, dir: -1, startX: 14.5, cruise: 7.2 },
    { kind: 'van', color: 0x2a2e3a, laneZ: 23.2, dir: -1, startX: 33.0, cruise: 6.4 },
    { kind: 'coupe', color: 0x221830, laneZ: 23.2, dir: -1, startX: -14.5, cruise: 7.8 },
  ];

  const vehicles: MovingVehicle[] = [];
  for (let i = 0; i < vehicleSpecs.length; i++) {
    const spec = vehicleSpecs[i];
    const built = buildTrafficVehicle(spec.kind, spec.color, spec.dir, sharedVehicleMats);
    built.group.position.set(spec.startX, -0.05, spec.laneZ);
    group.add(built.group);

    // Dynamic AABB collider updated every frame so players cannot ghost through vehicles
    const carCollider: AABB = {
      id: `traffic-vehicle-${i}`,
      minX: spec.startX - built.halfLen,
      maxX: spec.startX + built.halfLen,
      minZ: spec.laneZ - built.halfWidth,
      maxZ: spec.laneZ + built.halfWidth,
      minY: 0,
      maxY: 2.0,
      active: Math.abs(spec.startX) < 22,
    };
    colliders.push(carCollider);

    vehicles.push({
      group: built.group,
      wheels: built.wheels,
      tailLightMat: built.tailLightMat,
      collider: carCollider,
      laneZ: spec.laneZ,
      dir: spec.dir,
      x: spec.startX,
      speed: spec.cruise * 0.7,
      cruiseSpeed: spec.cruise,
      halfLen: built.halfLen,
      halfWidth: built.halfWidth,
    });
  }

  let carHornPending = false;
  let hornCooldown = 0;

  // =========================================================================
  // 10. DISTANT NIGHT SKYLINE SILHOUETTES
  // =========================================================================
  const skylineMat = new THREE.MeshBasicMaterial({ color: 0x070714 });
  const skylineWindowMat = new THREE.MeshBasicMaterial({ color: 0xffd39a });
  const skyBldgs: Array<[number, number, number, number, number]> = [
    [-46, 28, -10, 11, 10],
    [-44, 34, 8, 10, 10],
    [-44, 30, 28, 12, 10],
    [-32, 42, 48, 13, 10],
    [-12, 46, 54, 14, 10],
    [10, 40, 56, 13, 10],
    [30, 44, 48, 13, 10],
    [44, 34, 28, 11, 10],
    [44, 36, 8, 10, 10],
    [46, 28, -12, 11, 10],
    [-20, 32, -34, 12, 10],
    [2, 42, -38, 14, 10],
    [22, 35, -34, 12, 10],
  ];
  const winGeo = new THREE.PlaneGeometry(0.7, 0.9);
  const winTransforms: THREE.Matrix4[] = [];
  for (const [sx, sh, sz, sw, sd] of skyBldgs) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), skylineMat);
    tower.position.set(sx, sh * 0.5, sz);
    group.add(tower);

    const faceZ = sz > 18 ? sz - sd * 0.5 - 0.08 : sz + sd * 0.5 + 0.08;
    const rotY = sz > 18 ? Math.PI : 0;
    for (let row = 4; row < sh - 2; row += 2.8) {
      for (let col = -sw * 0.35; col <= sw * 0.35; col += 2.2) {
        const hash = Math.sin(sx * 12.9 + row * 78.2 + col * 37.7) * 43758.5453;
        if (hash - Math.floor(hash) > 0.68) {
          dummy.position.set(sx + col, row, faceZ);
          dummy.rotation.set(0, rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          winTransforms.push(dummy.matrix.clone());
        }
      }
    }
  }
  if (winTransforms.length > 0) {
    const skyWinInst = new THREE.InstancedMesh(winGeo, skylineWindowMat, winTransforms.length);
    for (let i = 0; i < winTransforms.length; i++) {
      skyWinInst.setMatrixAt(i, winTransforms[i]);
    }
    skyWinInst.instanceMatrix.needsUpdate = true;
    group.add(skyWinInst);
  }

  // =========================================================================
  // 11. EXTERIOR STREET & MARQUEE LIGHTS (finite distance — zero interior bleed!)
  // =========================================================================
  const entranceSpot = new THREE.SpotLight(0xffb8e8, 22, 16, Math.PI * 0.44, 0.65, 1.5);
  entranceSpot.position.set(0, 3.05, 11.5);
  entranceSpot.target.position.set(0, 0, 12.2);
  entranceSpot.castShadow = true;
  entranceSpot.shadow.mapSize.set(1024, 1024);
  entranceSpot.shadow.bias = -0.0005;
  entranceSpot.shadow.camera.near = 0.5;
  entranceSpot.shadow.camera.far = 16;
  group.add(entranceSpot, entranceSpot.target);

  const marqueeGlow = new THREE.PointLight(0xff4ee0, 20, 24, 1.48);
  marqueeGlow.position.set(0, 4.4, 12.8);
  group.add(marqueeGlow);

  // Warm facade uplight bounce so sidewalk, brick pilasters & flanking walls read clearly
  const facadeWarmBounce = new THREE.PointLight(0xffd0a8, 12, 22, 1.5);
  facadeWarmBounce.position.set(0, 2.2, 15.2);
  group.add(facadeWarmBounce);

  const leftStreetLight = new THREE.PointLight(0xffb562, 24, 24, 1.55);
  leftStreetLight.position.set(-10, 5.2, 17.5);
  group.add(leftStreetLight);

  const rightStreetLight = new THREE.PointLight(0xffb562, 24, 24, 1.55);
  rightStreetLight.position.set(10, 5.2, 17.5);
  group.add(rightStreetLight);

  const oppositeStoreGlow = new THREE.PointLight(0xffa652, 16, 20, 1.6);
  oppositeStoreGlow.position.set(-7.5, 3.5, 27.6);
  group.add(oppositeStoreGlow);

  const oppositeVinylGlow = new THREE.PointLight(0x3ad8ff, 14, 18, 1.6);
  oppositeVinylGlow.position.set(7.5, 3.5, 27.6);
  group.add(oppositeVinylGlow);

  const exteriorStaticLights: Array<{ light: THREE.Light; baseIntensity: number }> = [
    { light: entranceSpot, baseIntensity: 22 },
    { light: facadeWarmBounce, baseIntensity: 12 },
    { light: leftStreetLight, baseIntensity: 24 },
    { light: rightStreetLight, baseIntensity: 24 },
    { light: oppositeStoreGlow, baseIntensity: 16 },
    { light: oppositeVinylGlow, baseIntensity: 14 },
  ];
  let exteriorVisible = true;

  const setActive = (visible: boolean, shadowsEnabled: boolean): void => {
    exteriorVisible = visible;
    group.visible = visible;
    entranceSpot.castShadow = visible && shadowsEnabled;
    for (let i = 0; i < exteriorStaticLights.length; i++) {
      const entry = exteriorStaticLights[i];
      entry.light.visible = visible;
      entry.light.intensity = visible ? entry.baseIntensity : 0;
    }
    marqueeGlow.visible = visible;
    if (!visible) {
      marqueeGlow.intensity = 0;
    }
  };

  // =========================================================================
  // 12. PLAYABLE BOULEVARD PERIMETER COLLIDERS (x = -17.5..+17.5, z = 10..28.2)
  // =========================================================================
  colliders.push(
    { id: 'street-west', minX: -18.5, maxX: -17.5, minZ: 10.0, maxZ: 29.0, maxY: 6.0, active: true },
    { id: 'street-east', minX: 17.5, maxX: 18.5, minZ: 10.0, maxZ: 29.0, maxY: 6.0, active: true },
    { id: 'street-south', minX: -18.5, maxX: 18.5, minZ: 28.2, maxZ: 29.5, maxY: 6.0, active: true },
    { id: 'flank-west-front', minX: -18.0, maxX: -14.0, minZ: 9.7, maxZ: 10.5, maxY: 6.0, active: true },
    { id: 'flank-east-front', minX: 14.0, maxX: 18.0, minZ: 9.7, maxZ: 10.5, maxY: 6.0, active: true }
  );

  const consumeCarHornEvent = (): boolean => {
    if (!carHornPending) return false;
    carHornPending = false;
    return true;
  };

  const update = (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void => {
    if (exteriorVisible) {
      const bassPulse = audio.bass * 0.55;
      for (const entry of pulsingNeonMats) {
        const shimmer = Math.sin(elapsed * 2.4 + entry.phase) * 0.08;
        entry.mat.emissiveIntensity = entry.base + bassPulse + shimmer;
      }
      marqueeGlow.intensity = 17 + audio.bass * 6 + (audio.isDrop ? 4 : 0);
    }

    // Update Traffic Signals (18s auto cycle + crosswalk button override)
    if (forcedRedTimer > 0) {
      forcedRedTimer = Math.max(0, forcedRedTimer - dt);
    } else {
      signalTimer = (signalTimer + dt) % 18.0;
    }
    const isRed = forcedRedTimer > 0 || signalTimer >= 13.5;
    const isAmber = !isRed && signalTimer >= 11.0;
    const isGreen = !isRed && !isAmber;

    if (exteriorVisible) {
      redSignalMat.emissiveIntensity = isRed ? 2.8 : 0.08;
      amberSignalMat.emissiveIntensity = isAmber ? 2.6 : 0.08;
      greenSignalMat.emissiveIntensity = isGreen ? 2.5 : 0.08;
      crosswalkLedMat.emissiveIntensity = isRed ? 2.8 : 1.1;
    }

    if (hornCooldown > 0) {
      hornCooldown = Math.max(0, hornCooldown - dt);
    }

    // Update 6 Moving Vehicles (zero allocations!)
    const WRAP_HALF = 43.0;
    const WRAP_SPAN = WRAP_HALF * 2;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      let targetSpeed = v.cruiseSpeed;
      let braking = false;

      // 1. Check Red/Amber Traffic Signal at Stop Line before Crosswalk
      if (isRed || isAmber) {
        const stopX = v.dir > 0 ? -13.9 : 13.9;
        const distToStop = (stopX - v.x) * v.dir - v.halfLen;
        if (distToStop > -0.5 && distToStop < 11.5) {
          targetSpeed = Math.min(targetSpeed, Math.max(0, (distToStop - 0.6) * 1.1));
          braking = true;
        }
      }

      // 2. Keep Safe Headway behind Lead Car in Same Lane
      for (let j = 0; j < vehicles.length; j++) {
        if (i === j) continue;
        const other = vehicles[j];
        if (other.dir !== v.dir) continue;
        let gap = (other.x - v.x) * v.dir;
        if (gap < -WRAP_HALF) gap += WRAP_SPAN;
        if (gap > WRAP_HALF) gap -= WRAP_SPAN;
        const clearGap = gap - (v.halfLen + other.halfLen);
        if (clearGap > 0 && clearGap < 10.5) {
          targetSpeed = Math.min(targetSpeed, Math.max(0, (clearGap - 2.4) * 1.25));
          if (clearGap < 6.5) braking = true;
        }
      }

      // 3. Smart Pedestrian Yield & Car Horn when Player Steps in Lane Ahead
      if (playerPos.z > 10.0 && Math.abs(playerPos.z - v.laneZ) < 1.9) {
        const aheadDist = (playerPos.x - v.x) * v.dir - v.halfLen;
        if (aheadDist > -0.4 && aheadDist < 7.8) {
          targetSpeed = 0;
          braking = true;
          if (hornCooldown <= 0 && v.speed > 1.2) {
            carHornPending = true;
            hornCooldown = 5.0;
          }
        }
      }

      // Smooth Acceleration / Braking
      const rate = targetSpeed < v.speed ? 6.8 : 2.6;
      v.speed += (targetSpeed - v.speed) * (1 - Math.exp(-rate * dt));
      if (v.speed < 0.04 && targetSpeed === 0) v.speed = 0;

      v.x += v.dir * v.speed * dt;
      if (v.dir > 0 && v.x > WRAP_HALF) v.x -= WRAP_SPAN;
      if (v.dir < 0 && v.x < -WRAP_HALF) v.x += WRAP_SPAN;

      // Sync live dynamic vehicle AABB collider
      v.collider.minX = v.x - v.halfLen;
      v.collider.maxX = v.x + v.halfLen;
      v.collider.minZ = v.laneZ - v.halfWidth;
      v.collider.maxZ = v.laneZ + v.halfWidth;
      v.collider.active = Math.abs(v.x) < 22.0;

      if (exteriorVisible) {
        v.group.position.x = v.x;

        // Spin wheels cleanly proportional to travel distance
        const wheelSpin = (v.speed * dt) / 0.34;
        for (let w = 0; w < v.wheels.length; w++) {
          v.wheels[w].rotation.z -= wheelSpin;
        }

        // Brighten brake lights when slowing or halted
        v.tailLightMat.emissiveIntensity = braking || v.speed < 0.5 ? 3.4 : 1.55;
      }
    }
  };

  return { group, colliders, interactables, consumeCarHornEvent, setActive, update };
}
