import * as THREE from 'three';
import type { AABB, AudioReactiveState, Interactable, TextureLibrary } from '../types';
import type { SharedWorldResources } from './sharedMaterials';

export interface BarBuildResult {
  group: THREE.Group;
  colliders: AABB[];
  interactables: Interactable[];
  setLightActive: (active: boolean) => void;
  update: (dt: number, audio: AudioReactiveState, elapsed: number) => void;
}

interface SignatureDrink {
  name: string;
  colorHex: number;
  note: string;
}

const SIGNATURE_DRINKS: SignatureDrink[] = [
  { name: 'Neon Negroni', colorHex: 0xff2a6d, note: 'bitter citrus & neon glow' },
  { name: 'Velvet Martini', colorHex: 0xc84bff, note: 'chilled blackberry & violet mist' },
  { name: 'Electric Mojito', colorHex: 0x10ffb8, note: 'crisp mint & lime spark' },
  { name: 'Midnight Old Fashioned', colorHex: 0xff9b26, note: 'smoked bourbon & orange peel' },
];

function createLiquorBottleGeometry(): THREE.LatheGeometry {
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.045, 0.165),
    new THREE.Vector2(0.038, 0.195),
    new THREE.Vector2(0.017, 0.225),
    new THREE.Vector2(0.016, 0.285),
    new THREE.Vector2(0.019, 0.295),
    new THREE.Vector2(0.017, 0.305),
    new THREE.Vector2(0.0, 0.305),
  ];
  return new THREE.LatheGeometry(points, 12);
}

export function buildBar(
  scene: THREE.Scene,
  textures: TextureLibrary,
  shared: SharedWorldResources
): BarBuildResult {
  const tileTexture = shared.getTiledTexture;
  const group = new THREE.Group();
  group.name = 'bar-area';
  scene.add(group);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];
  const dummy = new THREE.Object3D();

  // Shared PBR Materials
  const marbleTopMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.wood, 2, 5),
    color: 0x26202b,
    roughness: 0.16,
    metalness: 0.24,
  });
  const darkWalnutMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.wood, 3, 2),
    color: 0x35221a,
    roughness: 0.52,
    metalness: 0.08,
  });
  const ribbedFrontMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.wood, 1, 2),
    color: 0x24191e,
    roughness: 0.44,
    metalness: 0.14,
  });
  const chromeMat = shared.materials.chrome;
  const brassMat = shared.materials.brass;
  const darkMetalMat = shared.materials.darkMetal;
  const leatherStoolMat = shared.materials.leather;
  const mirrorBackdropMat = new THREE.MeshStandardMaterial({
    color: 0x1c2030,
    roughness: 0.06,
    metalness: 0.95,
  });
  const frostedShelfMat = new THREE.MeshStandardMaterial({
    color: 0xcbe8f5,
    emissive: new THREE.Color(0x287b98),
    emissiveIntensity: 0.25,
    roughness: 0.18,
    metalness: 0.1,
    transparent: true,
    opacity: 0.72,
  });

  // Balanced Emissive Neon Accent Materials (crisp color without white glare)
  const cyanStripMat = new THREE.MeshStandardMaterial({
    color: 0x42f6ff,
    emissive: new THREE.Color(0x00dce8),
    emissiveIntensity: 0.98,
    roughness: 0.22,
  });
  const magentaStripMat = new THREE.MeshStandardMaterial({
    color: 0xff46e4,
    emissive: new THREE.Color(0xff1ed6),
    emissiveIntensity: 0.95,
    roughness: 0.22,
  });
  const amberWarmMat = new THREE.MeshStandardMaterial({
    color: 0xffd596,
    emissive: new THREE.Color(0xff9c38),
    emissiveIntensity: 1.05,
    roughness: 0.22,
  });

  // =========================================================================
  // 1. L / U-SHAPED BAR COUNTER (Front edge x = -8.8, z = -5.0..+2.55, top y = 1.12)
  //    Trimmed south edge to z = 2.55 (outer edge 2.80) for a wide 1.02m Arcade corridor!
  // =========================================================================
  // Main front counter body (x: -9.6..-8.8, z: -5.0..+2.55, y: 0..1.06)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.06, 7.55), darkWalnutMat);
  mainBody.position.set(-9.2, 0.53, -1.225);
  group.add(mainBody);

  // Polished bar countertop overhang (y = 1.06..1.12, x: -9.66..-8.70)
  const mainTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.065, 7.72), marbleTopMat);
  mainTop.position.set(-9.18, 1.09, -1.225);
  group.add(mainTop);

  // Return counter wing (north at z = -5.0, x: -12.6..-8.8)
  const northReturnBody = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.06, 0.76), darkWalnutMat);
  northReturnBody.position.set(-10.7, 0.53, -5.0);
  group.add(northReturnBody);
  const northReturnTop = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.065, 0.9), marbleTopMat);
  northReturnTop.position.set(-10.7, 1.09, -5.0);
  group.add(northReturnTop);

  // Return counter wing (south at z = +2.55, x: -12.6..-8.8) — leaves staff flap gap x: -13.8..-12.6
  const southReturnBody = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.06, 0.48), darkWalnutMat);
  southReturnBody.position.set(-10.7, 0.53, 2.55);
  group.add(southReturnBody);
  const southReturnTop = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.065, 0.56), marbleTopMat);
  southReturnTop.position.set(-10.7, 1.09, 2.55);
  group.add(southReturnTop);

  // Hinged dark bar staff flap at south return (x: -13.6..-12.6, z = 2.55)
  const staffFlap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.46), darkWalnutMat);
  staffFlap.position.set(-13.1, 1.08, 2.55);
  group.add(staffFlap);

  // Instanced Ribbed Dark Wood Vertical Flutes along Front Facade (x = -8.78)
  const ribCount = 46;
  const ribGeo = new THREE.BoxGeometry(0.045, 0.94, 0.085);
  const ribInst = new THREE.InstancedMesh(ribGeo, ribbedFrontMat, ribCount);
  for (let i = 0; i < ribCount; i++) {
    const rz = -4.85 + (i / (ribCount - 1)) * 7.25;
    dummy.position.set(-8.78, 0.5, rz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ribInst.setMatrixAt(i, dummy.matrix);
  }
  ribInst.instanceMatrix.needsUpdate = true;
  group.add(ribInst);

  // Recessed Glowing Cyan/Magenta Neon Under-Counter Strips
  const frontCyanStrip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 7.52), cyanStripMat);
  frontCyanStrip.position.set(-8.76, 1.03, -1.225);
  group.add(frontCyanStrip);

  const frontFootGlow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 7.48), magentaStripMat);
  frontFootGlow.position.set(-8.78, 0.05, -1.225);
  group.add(frontFootGlow);

  for (const rz of [-5.39, 2.81]) {
    const sideGlow = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.035, 0.03), cyanStripMat);
    sideGlow.position.set(-10.7, 1.03, rz);
    group.add(sideGlow);
  }

  // Brushed Brass Footrest Rail along Front Edge (x = -8.56, y = 0.22)
  const footRail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 7.45, 12).rotateX(Math.PI / 2),
    brassMat
  );
  footRail.position.set(-8.56, 0.22, -1.225);
  group.add(footRail);
  const bracketGeo = new THREE.BoxGeometry(0.24, 0.04, 0.04);
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.22, 8);
  for (const bz of [-4.6, -2.8, -1.0, 0.8, 2.25]) {
    const bracket = new THREE.Mesh(bracketGeo, brassMat);
    bracket.position.set(-8.68, 0.22, bz);
    group.add(bracket);
    const stem = new THREE.Mesh(stemGeo, brassMat);
    stem.position.set(-8.56, 0.11, bz);
    group.add(stem);
  }

  // Bar Counter Colliders (maxY = 2.6 so Level 2 West Gallery walkers above y = 3.2 are 100% clear!)
  colliders.push(
    { id: 'bar-front', minX: -9.68, maxX: -8.68, minZ: -5.42, maxZ: 2.82, minY: 0, maxY: 2.6, active: true },
    { id: 'bar-return-north', minX: -12.7, maxX: -8.68, minZ: -5.45, maxZ: -4.55, minY: 0, maxY: 2.6, active: true },
    { id: 'bar-return-south', minX: -13.85, maxX: -8.68, minZ: 2.34, maxZ: 2.82, minY: 0, maxY: 2.6, active: true }
  );

  // =========================================================================
  // 2. BAR STOOLS (8 sleek chrome & leather stools via InstancedMesh along x = -7.9 + colliders!)
  // =========================================================================
  const stoolCount = 8;
  const stoolBaseGeo = new THREE.CylinderGeometry(0.21, 0.24, 0.035, 16);
  const stoolPoleGeo = new THREE.CylinderGeometry(0.028, 0.034, 0.72, 12);
  const stoolRingGeo = new THREE.TorusGeometry(0.16, 0.014, 8, 20);
  stoolRingGeo.rotateX(Math.PI / 2);
  const stoolSeatGeo = new THREE.CylinderGeometry(0.2, 0.18, 0.09, 18);
  const stoolBackGeo = new THREE.BoxGeometry(0.06, 0.22, 0.32);

  const stoolBaseInst = new THREE.InstancedMesh(stoolBaseGeo, chromeMat, stoolCount);
  const stoolPoleInst = new THREE.InstancedMesh(stoolPoleGeo, chromeMat, stoolCount);
  const stoolRingInst = new THREE.InstancedMesh(stoolRingGeo, chromeMat, stoolCount);
  const stoolSeatInst = new THREE.InstancedMesh(stoolSeatGeo, leatherStoolMat, stoolCount);
  const stoolBackInst = new THREE.InstancedMesh(stoolBackGeo, leatherStoolMat, stoolCount);

  for (let i = 0; i < stoolCount; i++) {
    // Exact spacing 0.875m keeps seated patrons at z = -4.2 (i=0), -2.45 (i=2), +1.925 (i=7) aligned!
    const sz = -4.2 + i * 0.875;
    const sx = -7.9;
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(sx, 0.018, sz);
    dummy.updateMatrix();
    stoolBaseInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, 0.38, sz);
    dummy.updateMatrix();
    stoolPoleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, 0.26, sz);
    dummy.updateMatrix();
    stoolRingInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, 0.75, sz);
    dummy.updateMatrix();
    stoolSeatInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx + 0.18, 0.89, sz);
    dummy.updateMatrix();
    stoolBackInst.setMatrixAt(i, dummy.matrix);

    colliders.push({
      id: `bar-stool-${i}`,
      minX: sx - 0.22,
      maxX: sx + 0.22,
      minZ: sz - 0.22,
      maxZ: sz + 0.22,
      minY: 0,
      maxY: 1.35,
      active: true,
    });
  }
  stoolBaseInst.instanceMatrix.needsUpdate = true;
  stoolPoleInst.instanceMatrix.needsUpdate = true;
  stoolRingInst.instanceMatrix.needsUpdate = true;
  stoolSeatInst.instanceMatrix.needsUpdate = true;
  stoolBackInst.instanceMatrix.needsUpdate = true;
  group.add(stoolBaseInst, stoolPoleInst, stoolRingInst, stoolSeatInst, stoolBackInst);

  // =========================================================================
  // 3. BACK-BAR LIQUOR DISPLAY (x = -13.1, z = -4.8..+2.45) & 144 INSTANCED BOTTLES
  // =========================================================================
  // Lower credenza cabinet along west wall (ends cleanly at z = +2.50!)
  const credenza = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.96, 7.4), darkWalnutMat);
  credenza.position.set(-13.42, 0.48, -1.2);
  group.add(credenza);
  const credenzaTop = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.05, 7.48), marbleTopMat);
  credenzaTop.position.set(-13.4, 0.985, -1.2);
  group.add(credenzaTop);

  // Mirror backdrop & framed architectural surround (tucked cleanly under y = 3.04 Mezzanine ceiling)
  const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.56, 7.45), darkMetalMat);
  mirrorFrame.position.set(-13.86, 1.76, -1.2);
  group.add(mirrorFrame);
  const mirrorPane = new THREE.Mesh(new THREE.PlaneGeometry(7.22, 1.44), mirrorBackdropMat);
  mirrorPane.position.set(-13.78, 1.76, -1.2);
  mirrorPane.rotation.y = Math.PI / 2;
  group.add(mirrorPane);

  // 4 Tiered Illuminated Frosted Glass Shelves (compact height beneath y = 3.04 Mezzanine)
  const shelfYs = [1.10, 1.46, 1.82, 2.18];
  const shelfGeo = new THREE.BoxGeometry(0.56, 0.032, 7.15);
  const shelfStripGeo = new THREE.BoxGeometry(0.035, 0.038, 7.1);
  for (let s = 0; s < shelfYs.length; s++) {
    const sy = shelfYs[s];
    const shelf = new THREE.Mesh(shelfGeo, frostedShelfMat);
    shelf.position.set(-13.48, sy, -1.2);
    group.add(shelf);

    // Warm/cyan alternating backlight LED strip tucked along mirror edge behind bottles
    const stripMat = s % 2 === 0 ? amberWarmMat : cyanStripMat;
    const strip = new THREE.Mesh(shelfStripGeo, stripMat);
    strip.position.set(-13.74, sy + 0.028, -1.2);
    group.add(strip);
  }

  // Vertical decorative divider ribs framing back-bar display
  const dividerGeo = new THREE.BoxGeometry(0.62, 1.54, 0.07);
  for (const vz of [-4.8, -2.35, 0.05, 2.45]) {
    const divider = new THREE.Mesh(dividerGeo, brassMat);
    divider.position.set(-13.52, 1.76, vz);
    group.add(divider);
  }

  // 144 Instanced Colorful Glass Liquor Bottles (36 per shelf across 4 shelves!)
  const bottlesPerShelf = 36;
  const totalBottles = shelfYs.length * bottlesPerShelf;
  const bottleGeo = createLiquorBottleGeometry();
  const bottleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.14,
    metalness: 0.22,
    emissive: new THREE.Color(0x1b1526),
    emissiveIntensity: 0.45,
  });
  const bottleInst = new THREE.InstancedMesh(bottleGeo, bottleMat, totalBottles);

  const bottlePalette = [
    new THREE.Color(0x14d97d), // emerald gin/absinthe
    new THREE.Color(0xff9f24), // amber whiskey
    new THREE.Color(0xe62048), // ruby campari/aperitif
    new THREE.Color(0x1f8aff), // cobalt curacao/gin
    new THREE.Color(0xeef6ff), // crystal vodka/silver tequila
    new THREE.Color(0xffd24c), // golden rum/champagne
    new THREE.Color(0xb342ff), // violet liqueur
    new THREE.Color(0x1aa66e), // dark forest botanical
  ];

  let bIdx = 0;
  for (let s = 0; s < shelfYs.length; s++) {
    const sy = shelfYs[s] + 0.018;
    for (let i = 0; i < bottlesPerShelf; i++) {
      // Deterministic organic variation
      const seed = s * 73 + i * 19 + 11;
      const r1 = Math.sin(seed * 12.9898) * 43758.5453;
      const frac1 = r1 - Math.floor(r1);
      const r2 = Math.sin(seed * 78.233) * 43758.5453;
      const frac2 = r2 - Math.floor(r2);

      // Avoid intersecting the 2 internal vertical dividers at z = -2.35 and z = +0.05
      let bz = -4.64 + (i / (bottlesPerShelf - 1)) * 6.95;
      if (Math.abs(bz - -2.35) < 0.09) bz += 0.11;
      if (Math.abs(bz - 0.05) < 0.09) bz += 0.11;

      const bx = -13.56 + (i % 2 === 0 ? 0.09 : -0.05) + (frac1 - 0.5) * 0.04;
      const scaleY = 0.82 + frac1 * 0.44;
      const scaleXZ = 0.82 + frac2 * 0.34;

      dummy.position.set(bx, sy, bz);
      dummy.rotation.set(0, frac2 * Math.PI * 2, 0);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();
      bottleInst.setMatrixAt(bIdx, dummy.matrix);

      const col = bottlePalette[(i + s * 3 + Math.floor(frac1 * 3)) % bottlePalette.length];
      bottleInst.setColorAt(bIdx, col);
      bIdx++;
    }
  }
  bottleInst.instanceMatrix.needsUpdate = true;
  if (bottleInst.instanceColor) bottleInst.instanceColor.needsUpdate = true;
  group.add(bottleInst);

  colliders.push({
    id: 'bar-back-credenza',
    minX: -14.0,
    maxX: -12.85,
    minZ: -5.0,
    maxZ: 2.55,
    minY: 0,
    maxY: 2.6,
    active: true,
  });

  // =========================================================================
  // 4. BAR TOP DETAILS (Tap Tower, Cocktail Shakers, Glasses, Neon Signs & Pendants)
  // =========================================================================
  const counterTopY = 1.122;

  // Sleek 4-Tap Draft / Cocktail Tower with Glowing Medallions (centered at z = -1.6)
  const tapBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.06, 16), chromeMat);
  tapBase.position.set(-9.18, counterTopY + 0.03, -1.6);
  group.add(tapBase);
  const tapColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.44, 14), chromeMat);
  tapColumn.position.set(-9.18, counterTopY + 0.26, -1.6);
  group.add(tapColumn);
  const tapBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.58, 12).rotateX(Math.PI / 2),
    chromeMat
  );
  tapBar.position.set(-9.18, counterTopY + 0.46, -1.6);
  group.add(tapBar);

  const tapColors = [0x00f0ff, 0xff2bd6, 0xffaa2b, 0x10ffb8];
  for (let t = 0; t < 4; t++) {
    const tz = -1.81 + t * 0.14;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.01, 0.16, 8), darkMetalMat);
    handle.position.set(-9.12, counterTopY + 0.55, tz);
    handle.rotation.z = -0.18;
    group.add(handle);

    const medMat = new THREE.MeshStandardMaterial({
      color: tapColors[t],
      emissive: new THREE.Color(tapColors[t]),
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const med = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.018, 12).rotateZ(Math.PI / 2), medMat);
    med.position.set(-9.08, counterTopY + 0.63, tz);
    group.add(med);
  }

  // Stainless Steel Cocktail Shakers on Bar Top
  for (const [sx, sz] of [
    [-9.25, -0.35],
    [-9.12, 1.45],
  ]) {
    const shakerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.18, 14), chromeMat);
    shakerBody.position.set(sx, counterTopY + 0.09, sz);
    group.add(shakerBody);
    const shakerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.042, 0.06, 14), chromeMat);
    shakerCap.position.set(sx, counterTopY + 0.21, sz);
    group.add(shakerCap);
  }

  // Instanced Stacked Glassware & Coasters along Bar Top
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdcf4ff,
    roughness: 0.08,
    metalness: 0.18,
    transparent: true,
    opacity: 0.55,
  });
  const glassGeo = new THREE.CylinderGeometry(0.038, 0.03, 0.11, 12);
  const glassCoords: Array<[number, number, number]> = [
    [-9.32, 0, -3.4],
    [-9.22, 0, -3.32],
    [-9.32, 0, -3.22],
    [-9.26, 0.11, -3.32],
    [-8.95, 0, -0.9],
    [-8.98, 0, 0.45],
    [-9.28, 0, 2.25],
    [-9.18, 0, 2.34],
    [-9.24, 0.11, 2.3],
    [-8.95, 0, 2.65],
  ];
  const glassInst = new THREE.InstancedMesh(glassGeo, glassMat, glassCoords.length);
  for (let i = 0; i < glassCoords.length; i++) {
    const [gx, gy, gz] = glassCoords[i];
    dummy.position.set(gx, counterTopY + 0.055 + gy, gz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    glassInst.setMatrixAt(i, dummy.matrix);
  }
  glassInst.instanceMatrix.needsUpdate = true;
  group.add(glassInst);

  // Neon "VELVET BAR" Sign & Stylized Neon Cocktail Glass Tube Sign Mounted Below y = 2.95 Mezzanine!
  const barSignTex = textures.signTexture('VELVET BAR', '#00f0ff', '#090312', 640, 180);
  const barSignMat = new THREE.MeshStandardMaterial({
    map: barSignTex,
    emissiveMap: barSignTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.05,
    roughness: 0.24,
  });
  const barSignBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 2.15), darkMetalMat);
  barSignBack.position.set(-13.84, 2.78, -0.8);
  group.add(barSignBack);
  const barSignPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.04, 0.38), barSignMat);
  barSignPlane.position.set(-13.79, 2.78, -0.8);
  barSignPlane.rotation.y = Math.PI / 2;
  group.add(barSignPlane);

  // Stylized Glowing Neon Martini Glass Tube Sculpture flanking the sign (scaled to stay cleanly under y = 3.0)
  const addNeonCocktailArt = (cz: number): void => {
    const art = new THREE.Group();
    art.position.set(-13.76, 2.76, cz);
    art.scale.setScalar(0.58);

    // Cone rim (horizontal bar)
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8).rotateX(Math.PI / 2),
      magentaStripMat
    );
    rim.position.y = 0.22;
    art.add(rim);

    // Left & right V-sides of martini bowl (\/ shape meeting rim z=±0.28 and stem top y=-0.09)
    const sideL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 8), magentaStripMat);
    sideL.position.set(0, 0.065, -0.14);
    sideL.rotation.x = -0.73;
    art.add(sideL);

    const sideR = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 8), magentaStripMat);
    sideR.position.set(0, 0.065, 0.14);
    sideR.rotation.x = 0.73;
    art.add(sideR);

    // Stem & base
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 8), cyanStripMat);
    stem.position.set(0, -0.26, 0);
    art.add(stem);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.3, 8).rotateX(Math.PI / 2),
      cyanStripMat
    );
    base.position.set(0, -0.43, 0);
    art.add(base);

    // Neon olive & skewer
    const olive = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), amberWarmMat);
    olive.position.set(0.01, 0.14, 0.05);
    art.add(olive);

    group.add(art);
  };
  addNeonCocktailArt(-2.8);
  addNeonCocktailArt(1.2);

  // Under-Mezzanine Glow Strip & 4 Warm Amber Pendant Lamps hanging cleanly from y = 3.02 ceiling
  const soffitEdgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 8.8), cyanStripMat);
  soffitEdgeGlow.position.set(-8.46, 3.01, -0.75);
  group.add(soffitEdgeGlow);

  const pendantZs = [-3.6, -1.7, 0.2, 2.1];
  for (const pz of pendantZs) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), darkMetalMat);
    cord.position.set(-9.05, 2.8, pz);
    group.add(cord);

    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.22, 16, 1, true), brassMat);
    shade.position.set(-9.05, 2.54, pz);
    group.add(shade);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), amberWarmMat);
    bulb.position.set(-9.05, 2.47, pz);
    group.add(bulb);
  }

  // Localized Warm Back-Bar Fill Light (non-shadow for 60fps!)
  const barLight = new THREE.PointLight(0xffb466, 11, 11, 1.65);
  barLight.position.set(-10.5, 2.65, -0.8);
  group.add(barLight);

  let lightActive = true;
  const setLightActive = (active: boolean): void => {
    lightActive = active;
    barLight.visible = active;
    if (!active) barLight.intensity = 0;
  };

  // =========================================================================
  // 5. INTERACTABLES: "bar-order" (cocktails) & "bar-water" (sobering hydration)
  // =========================================================================
  let drinkIndex = 0;
  interactables.push(
    {
      id: 'bar-order',
      label: 'Order Signature Cocktail',
      position: new THREE.Vector3(-8.8, 1.2, -1.2),
      radius: 2.6,
      getLabel: () => `Order ${SIGNATURE_DRINKS[drinkIndex].name}`,
      onInteract: (ctx) => {
        const drink = SIGNATURE_DRINKS[drinkIndex];
        drinkIndex = (drinkIndex + 1) % SIGNATURE_DRINKS.length;
        const intox = ctx.getIntoxication();
        ctx.giveDrink(drink.name, drink.colorHex);

        if (intox.drinksConsumed >= 8.5) {
          ctx.showToast(
            `Bartender: Careful — one more and security's walking you out! Here's your ${drink.name}.`,
            4800
          );
        } else if (intox.drinksConsumed >= 6.0) {
          ctx.showToast(
            `Bartender: Feeling loose tonight! Pacing yourself? Enjoy your ${drink.name}.`,
            4600
          );
        } else if (intox.drinksConsumed >= 3.0) {
          ctx.showToast(
            `Bartender: Vibe's kicking in — fresh ${drink.name}, coming right up!`,
            4400
          );
        } else {
          ctx.showToast(
            `Bartender: Served ${drink.name} (${drink.note}) — Press [F] to sip`,
            4200
          );
        }
      },
    },
    {
      id: 'bar-water',
      label: 'Order Sparkling Water / Cold Espresso',
      position: new THREE.Vector3(-8.8, 1.2, 1.35),
      radius: 2.4,
      onInteract: (ctx) => {
        ctx.soberUp(1.0);
        ctx.playSfx('water');
        ctx.showToast(
          'Bartender: Ice-cold sparkling water & espresso shot — head feels sharper! (-1.0 drink)',
          4200
        );
      },
    }
  );

  const update = (_dt: number, audio: AudioReactiveState, elapsed: number): void => {
    const pulse = audio.bass * 0.22 + Math.sin(elapsed * 2.2) * 0.05;
    cyanStripMat.emissiveIntensity = 0.92 + pulse;
    magentaStripMat.emissiveIntensity = 0.9 + pulse;
    if (lightActive) {
      barLight.intensity = 12.5 + audio.mid * 2.0;
    }
  };

  return { group, colliders, interactables, setLightActive, update };
}
