import * as THREE from 'three';
import type { AABB, AudioReactiveState, Interactable, TextureLibrary } from '../types';
import { MEZZANINE_Y } from '../config/layout';
import type { SharedWorldResources } from './sharedMaterials';

export interface MezzanineBuildResult {
  group: THREE.Group;
  colliders: AABB[];
  interactables: Interactable[];
  setLightsActive: (active: boolean) => void;
  update: (dt: number, audio: AudioReactiveState, elapsed: number) => void;
}

interface SkyDrink {
  name: string;
  colorHex: number;
  note: string;
}

const SKY_LOUNGE_DRINKS: SkyDrink[] = [
  { name: 'Dom Rosé Flute', colorHex: 0xff6bb5, note: 'vintage rosé bubbles & chilled crystal' },
  { name: 'Gold Leaf Spritz', colorHex: 0xffd046, note: 'prosecco, elderflower & 24k shimmer' },
  { name: 'Midnight Espresso Martini', colorHex: 0xc97b3e, note: 'velvet cold brew & dark crema' },
];

export function buildMezzanine(
  scene: THREE.Scene,
  textures: TextureLibrary,
  shared: SharedWorldResources
): MezzanineBuildResult {
  const tileTexture = shared.getTiledTexture;
  const group = new THREE.Group();
  group.name = 'level2-mezzanine';
  scene.add(group);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];
  const dummy = new THREE.Object3D();

  const Y = MEZZANINE_Y; // 3.20m
  const SLAB_H = 0.16;
  const SLAB_CY = Y - SLAB_H * 0.5; // 3.12m (bottom 3.04, top 3.20)

  // Shared Materials
  const deckFloorMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.wood, 6, 4),
    color: 0x2c202c,
    roughness: 0.32,
    metalness: 0.16,
  });
  const slabUndersideMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 6, 4),
    color: 0x14131c,
    roughness: 0.78,
    metalness: 0.14,
  });
  const darkMetalMat = shared.materials.darkMetal;
  const brassMat = shared.materials.brass;
  const marbleMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 2, 3),
    color: 0x2a2434,
    roughness: 0.14,
    metalness: 0.26,
  });
  const leatherMat = shared.materials.leather;
  const smokedGlassMat = shared.materials.smokedGlass;

  // Balanced Emissive Neon & LED Accents (crisp color without blinding white bloom!)
  const goldLedMat = new THREE.MeshStandardMaterial({
    color: 0xffd278,
    emissive: new THREE.Color(0xffaa33),
    emissiveIntensity: 0.9,
    roughness: 0.22,
  });
  const magentaLedMat = new THREE.MeshStandardMaterial({
    color: 0xff46e4,
    emissive: new THREE.Color(0xff1ed6),
    emissiveIntensity: 0.9,
    roughness: 0.22,
  });
  const cyanLedMat = new THREE.MeshStandardMaterial({
    color: 0x42f6ff,
    emissive: new THREE.Color(0x00dce8),
    emissiveIntensity: 0.92,
    roughness: 0.22,
  });

  // =========================================================================
  // 1. U-SHAPED LEVEL 2 MEZZANINE FLOOR SLABS (exact stairwell cutouts!)
  // =========================================================================
  const addDeckSlab = (minX: number, maxX: number, minZ: number, maxZ: number): void => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    // Structural underside slab
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, SLAB_H - 0.02, d), slabUndersideMat);
    base.position.set(cx, SLAB_CY - 0.01, cz);
    group.add(base);

    // Polished dark walnut top veneer flush at y = 3.20
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), deckFloorMat);
    top.position.set(cx, Y - 0.01, cz);
    top.receiveShadow = true;
    group.add(top);
  };

  // South Center Overlook (between west/east stairwell cutouts)
  addDeckSlab(-4.8, 4.8, 1.8, 5.9);
  // South-West Front Walkway Strip (in front of West stairwell cutout)
  addDeckSlab(-11.2, -4.8, 1.8, 3.8);
  // South-East Front Walkway Strip (in front of East stairwell cutout)
  addDeckSlab(4.8, 11.2, 1.8, 3.8);
  // South-West Top Stair Landing
  addDeckSlab(-13.9, -11.2, 1.8, 5.9);
  // South-East Top Stair Landing
  addDeckSlab(11.2, 13.9, 1.8, 5.9);
  // West Upper Gallery (above Bar)
  addDeckSlab(-13.9, -8.4, -7.5, 1.8);
  // East Upper Sky-VIP Deck (above VIP Lounge)
  addDeckSlab(8.4, 13.9, -7.5, 1.8);

  // =========================================================================
  // 2. SMOKED-GLASS & BRASS BALCONY RAILINGS (Level 2 colliders minY: 3.1, maxY: 4.8!)
  //    All vertical brass balusters batched into a single InstancedMesh!
  // =========================================================================
  const balusterTransforms: THREE.Matrix4[] = [];
  const addBalconyRailing = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    colliderId: string,
    ledMat: THREE.MeshStandardMaterial = goldLedMat
  ): void => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;

    const railGroup = new THREE.Group();
    railGroup.position.set(mx, Y, mz);
    railGroup.rotation.y = angle;

    // Brushed brass fascia trim covering slab edge
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, len), brassMat);
    fascia.position.y = -0.08;
    railGroup.add(fascia);

    // Glowing under-rail LED accent strip
    const underLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, len), ledMat);
    underLed.position.y = -0.175;
    railGroup.add(underLed);

    // Top brass handrail (y = 3.20 + 1.04 = 4.24)
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, len), brassMat);
    topRail.position.y = 1.04;
    railGroup.add(topRail);

    // Smoked glass balustrade panel
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.9, Math.max(0.1, len - 0.1)),
      smokedGlassMat
    );
    glass.position.y = 0.54;
    railGroup.add(glass);

    // Collect vertical brass balusters for InstancedMesh
    const postCount = Math.max(2, Math.round(len / 1.8) + 1);
    const dirX = len > 0.001 ? dx / len : 0;
    const dirZ = len > 0.001 ? dz / len : 1;
    for (let i = 0; i < postCount; i++) {
      const t = i / (postCount - 1) - 0.5;
      dummy.position.set(mx + dirX * t * len, Y + 0.52, mz + dirZ * t * len);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      balusterTransforms.push(dummy.matrix.clone());
    }

    group.add(railGroup);

    colliders.push({
      id: colliderId,
      minX: Math.min(x0, x1) - 0.1,
      maxX: Math.max(x0, x1) + 0.1,
      minZ: Math.min(z0, z1) - 0.1,
      maxZ: Math.max(z0, z1) + 0.1,
      minY: 3.1,
      maxY: 4.8,
      active: true,
    });
  };

  // Main U-Balcony overlook railings
  addBalconyRailing(-8.44, 1.84, 8.44, 1.84, 'mezz-rail-south', magentaLedMat);
  addBalconyRailing(-8.44, -7.48, -8.44, 1.84, 'mezz-rail-west', cyanLedMat);
  addBalconyRailing(-13.85, -7.46, -8.44, -7.46, 'mezz-rail-west-north', cyanLedMat);
  addBalconyRailing(8.44, -7.48, 8.44, 1.84, 'mezz-rail-east', goldLedMat);
  addBalconyRailing(8.44, -7.46, 13.85, -7.46, 'mezz-rail-east-north', goldLedMat);

  // Stairwell Cutout Safety Railings on Level 2 (leaves top landings x = ±11.2 wide open!)
  addBalconyRailing(-11.18, 3.78, -4.82, 3.78, 'mezz-cutout-west-front', goldLedMat);
  addBalconyRailing(-4.84, 3.78, -4.84, 5.82, 'mezz-cutout-west-end', goldLedMat);
  addBalconyRailing(4.82, 3.78, 11.18, 3.78, 'mezz-cutout-east-front', goldLedMat);
  addBalconyRailing(4.84, 3.78, 4.84, 5.82, 'mezz-cutout-east-end', goldLedMat);

  if (balusterTransforms.length > 0) {
    const balusterGeo = new THREE.CylinderGeometry(0.026, 0.032, 1.04, 10);
    const balusterInst = new THREE.InstancedMesh(balusterGeo, brassMat, balusterTransforms.length);
    for (let i = 0; i < balusterTransforms.length; i++) {
      balusterInst.setMatrixAt(i, balusterTransforms[i]);
    }
    balusterInst.instanceMatrix.needsUpdate = true;
    group.add(balusterInst);
  }

  // =========================================================================
  // 3. TWO SYMMETRICAL GRAND ILLUMINATED STAIRCASES (y = 0 -> 3.2)
  //    West: x = -5.2 (y=0) -> x = -11.2 (y=3.2), z = 3.8..5.8
  //    East: x = +5.2 (y=0) -> x = +11.2 (y=3.2), z = 3.8..5.8
  //    Includes stepped underside blockers + side glass/stringer rail colliders!
  // =========================================================================
  const stairStanchionTransforms: THREE.Matrix4[] = [];
  const stairRunTotal = 6.0;
  const stairSlopeLen = Math.hypot(stairRunTotal, Y);
  const sharedStringerGeo = new THREE.BoxGeometry(stairSlopeLen, 0.24, 0.08);
  const sharedHandrailGeo = new THREE.BoxGeometry(stairSlopeLen, 0.055, 0.065);
  const sharedGlassPanelGeo = new THREE.BoxGeometry(stairSlopeLen - 0.1, 0.72, 0.024);

  const buildGrandStaircase = (side: -1 | 1): void => {
    const sideName = side < 0 ? 'west' : 'east';
    const steps = 14;
    const xStart = side * 5.2; // bottom step edge (y = 0)
    const xEnd = side * 11.2; // top step meets landing (y = 3.2)
    const runTotal = stairRunTotal;
    const stepRun = runTotal / steps;
    const stepRise = Y / steps;
    const stairZ = 4.8;
    const stairWidth = 1.96;

    const stairGroup = new THREE.Group();
    stairGroup.name = `${sideName}-grand-staircase`;

    // Instanced step treads & glowing LED nosing strips
    const treadGeo = new THREE.BoxGeometry(stepRun + 0.04, stepRise * 0.92, stairWidth);
    const nosingGeo = new THREE.BoxGeometry(0.032, 0.028, stairWidth - 0.08);
    const treadInst = new THREE.InstancedMesh(treadGeo, darkMetalMat, steps);
    const nosingMat = side < 0 ? cyanLedMat : magentaLedMat;
    const nosingInst = new THREE.InstancedMesh(nosingGeo, nosingMat, steps);

    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sx = xStart + side * t * runTotal;
      const topY = ((i + 1) / steps) * Y;

      dummy.position.set(sx, topY - stepRise * 0.46, stairZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      treadInst.setMatrixAt(i, dummy.matrix);

      // Glowing LED nosing on the approaching front lip of each step
      dummy.position.set(sx - side * (stepRun * 0.48), topY - 0.014, stairZ);
      dummy.updateMatrix();
      nosingInst.setMatrixAt(i, dummy.matrix);
    }
    treadInst.instanceMatrix.needsUpdate = true;
    nosingInst.instanceMatrix.needsUpdate = true;
    stairGroup.add(treadInst, nosingInst);

    // Sloped steel side stringers & glowing sloped brass handrails along z = 3.84 & z = 5.76
    const slopeAngle = Math.atan2(Y, runTotal) * (side < 0 ? -1 : 1);
    const midX = (xStart + xEnd) * 0.5;
    const midY = Y * 0.5;

    for (const railZ of [3.84, 5.76]) {
      const stringer = new THREE.Mesh(sharedStringerGeo, darkMetalMat);
      stringer.position.set(midX, midY - 0.14, railZ);
      stringer.rotation.z = slopeAngle;
      stairGroup.add(stringer);

      const handrail = new THREE.Mesh(sharedHandrailGeo, brassMat);
      handrail.position.set(midX, midY + 0.94, railZ);
      handrail.rotation.z = slopeAngle;
      stairGroup.add(handrail);

      const glassPanel = new THREE.Mesh(sharedGlassPanelGeo, smokedGlassMat);
      glassPanel.position.set(midX, midY + 0.48, railZ);
      glassPanel.rotation.z = slopeAngle;
      stairGroup.add(glassPanel);

      // Collect 4 vertical stanchions for InstancedMesh
      for (let p = 0; p < 4; p++) {
        const frac = p / 3;
        const px = xStart + side * frac * runTotal;
        const py = frac * Y;
        dummy.position.set(px, py + 0.48, railZ);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stairStanchionTransforms.push(dummy.matrix.clone());
      }
    }

    // Illuminated glowing entry threshold strip on floor at bottom of stairs
    const entryGlow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, stairWidth), nosingMat);
    entryGlow.position.set(xStart - side * 0.04, 0.01, stairZ);
    stairGroup.add(entryGlow);

    group.add(stairGroup);

    // Grand Staircase Colliders:
    // Helper to convert |x| range [a, b] to signed [minX, maxX]
    const xRange = (a: number, b: number): { minX: number; maxX: number } =>
      side < 0 ? { minX: -b, maxX: -a } : { minX: a, maxX: b };

    // 1. Front glass/stringer rail collider (z = 3.76..3.90):
    //    - Lower/mid run |x| in [5.2, 8.95]: minY=0 blocks ground players clipping sideways onto mid-stairs
    //    - High run |x| in [8.95, 11.2]: minY=1.95 guards stair climbers while keeping y<1.95 walkway clear to Arcade/Ruby
    const lowRailX = xRange(5.2, 8.95);
    const highRailX = xRange(8.95, 11.2);
    const fullRailX = xRange(5.2, 11.2);
    colliders.push(
      {
        id: `stair-${sideName}-front-rail-low`,
        minX: lowRailX.minX,
        maxX: lowRailX.maxX,
        minZ: 3.76,
        maxZ: 3.9,
        minY: 0,
        maxY: 4.5,
        active: true,
      },
      {
        id: `stair-${sideName}-front-rail-high`,
        minX: highRailX.minX,
        maxX: highRailX.maxX,
        minZ: 3.76,
        maxZ: 3.9,
        minY: 1.95,
        maxY: 4.5,
        active: true,
      },
      {
        id: `stair-${sideName}-back-rail`,
        minX: fullRailX.minX,
        maxX: fullRailX.maxX,
        minZ: 5.7,
        maxZ: 5.86,
        minY: 0,
        maxY: 4.5,
        active: true,
      }
    );

    // 2. Stepped underside solid blockers under the low/mid treads (|x| in [6.6, 8.95]):
    //    Blocks ground-floor players (footY=0 -> 0.35 < maxY) while letting stair climbers pass overhead cleanly!
    const underSegs: Array<[number, number, number]> = [
      [6.6, 7.4, 0.65],
      [7.4, 8.2, 1.05],
      [8.2, 8.95, 1.48],
    ];
    for (let u = 0; u < underSegs.length; u++) {
      const [xa, xb, maxY] = underSegs[u];
      const rx = xRange(xa, xb);
      colliders.push({
        id: `stair-${sideName}-underside-${u}`,
        minX: rx.minX,
        maxX: rx.maxX,
        minZ: 3.84,
        maxZ: 5.76,
        minY: 0,
        maxY,
        active: true,
      });
    }
  };

  buildGrandStaircase(-1);
  buildGrandStaircase(1);

  if (stairStanchionTransforms.length > 0) {
    const stanchionGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.96, 8);
    const stanchionInst = new THREE.InstancedMesh(
      stanchionGeo,
      brassMat,
      stairStanchionTransforms.length
    );
    for (let i = 0; i < stairStanchionTransforms.length; i++) {
      stanchionInst.setMatrixAt(i, stairStanchionTransforms[i]);
    }
    stanchionInst.instanceMatrix.needsUpdate = true;
    group.add(stanchionInst);
  }

  // =========================================================================
  // 4. LEVEL 2 SKY LOUNGE PROPS & INTERACTABLES
  // =========================================================================

  // A. Glowing "SKY LOUNGE · LEVEL 2" Neon Sign on South Back Wall (z = 5.72, y = 4.95)
  const skySignTex = textures.signTexture('SKY LOUNGE  ·  LEVEL 2', '#ffd25a', '#0a0414', 1024, 200);
  const skySignMat = new THREE.MeshStandardMaterial({
    map: skySignTex,
    emissiveMap: skySignTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.98,
    roughness: 0.24,
  });
  const skySignFrame = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.82, 0.08), darkMetalMat);
  skySignFrame.position.set(0, 4.95, 5.76);
  group.add(skySignFrame);
  const skySignFace = new THREE.Mesh(new THREE.PlaneGeometry(4.42, 0.7), skySignMat);
  skySignFace.position.set(0, 4.95, 5.71);
  skySignFace.rotation.y = Math.PI;
  group.add(skySignFace);

  // B. Upper Sky Champagne Bar along East Balcony Wall (x = 11.7..13.8, y = 3.2, z = -5.2..-0.8)
  //    Counter front x = 11.7; clear workspace x = 12.25..13.2 for Bartender Chloe at (12.6, 3.2, -3.0)!
  {
    const skyBar = new THREE.Group();
    skyBar.position.set(0, Y, 0);

    // Front counter body (x: 11.7..12.2, z: -5.1..-0.9)
    const counterBody = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.04, 4.2), darkMetalMat);
    counterBody.position.set(11.95, 0.52, -3.0);
    skyBar.add(counterBody);

    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 4.35), marbleMat);
    counterTop.position.set(11.95, 1.07, -3.0);
    skyBar.add(counterTop);

    // Glowing gold/rose under-counter strip & brass rail
    const barGlow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 4.18), goldLedMat);
    barGlow.position.set(11.69, 1.01, -3.0);
    skyBar.add(barGlow);

    const footGlow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 4.16), magentaLedMat);
    footGlow.position.set(11.69, 0.06, -3.0);
    skyBar.add(footGlow);

    // Return ends (north z = -5.0, south z = -1.0, leaving small entry gap behind counter)
    const northWing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.06, 0.45), darkMetalMat);
    northWing.position.set(12.6, 0.53, -5.0);
    skyBar.add(northWing);

    // Back-Bar Illuminated Champagne Bottle Display along East Wall (x = 13.35..13.86)
    const backCredenza = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.92, 4.2), darkMetalMat);
    backCredenza.position.set(13.6, 0.46, -3.0);
    skyBar.add(backCredenza);

    for (const sy of [1.18, 1.62, 2.06]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 3.9), smokedGlassMat);
      shelf.position.set(13.66, sy, -3.0);
      skyBar.add(shelf);
      const sLed = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 3.85), goldLedMat);
      sLed.position.set(13.83, sy + 0.025, -3.0);
      skyBar.add(sLed);
    }

    // Instanced golden & rosé champagne bottles (36 bottles across 3 shelves)
    const bottleGeo = new THREE.CylinderGeometry(0.022, 0.038, 0.3, 10);
    const bottleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.48,
      emissive: new THREE.Color(0x281814),
      emissiveIntensity: 0.4,
    });
    const bottleInst = new THREE.InstancedMesh(bottleGeo, bottleMat, 36);
    const champColors = [
      new THREE.Color(0xffd25a),
      new THREE.Color(0xff7ec4),
      new THREE.Color(0x1f6b3a),
      new THREE.Color(0xfff0cc),
    ];
    let bIdx = 0;
    for (const sy of [1.34, 1.78, 2.22]) {
      for (let i = 0; i < 12; i++) {
        dummy.position.set(13.64, sy, -4.72 + (i / 11) * 3.44);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 0.9 + (i % 3) * 0.08, 1);
        dummy.updateMatrix();
        bottleInst.setMatrixAt(bIdx, dummy.matrix);
        bottleInst.setColorAt(bIdx, champColors[(i + bIdx) % champColors.length]);
        bIdx++;
      }
    }
    bottleInst.instanceMatrix.needsUpdate = true;
    if (bottleInst.instanceColor) bottleInst.instanceColor.needsUpdate = true;
    skyBar.add(bottleInst);

    // Frosty Translucent Champagne Ice Buckets & Flutes on Sky Bar Countertop (no whiteout glare!)
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xbce6f7,
      emissive: new THREE.Color(0x2d8bb8),
      emissiveIntensity: 0.14,
      roughness: 0.16,
      metalness: 0.12,
      transparent: true,
      opacity: 0.78,
    });
    for (const bz of [-3.9, -2.0]) {
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.22, 14), iceMat);
      bucket.position.set(11.95, 1.21, bz);
      skyBar.add(bucket);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 0.28, 10), brassMat);
      neck.position.set(11.95, 1.35, bz);
      neck.rotation.z = -0.22;
      skyBar.add(neck);
    }

    // "CHAMPAGNE BAR" neon header above shelves
    const cBarTex = textures.signTexture('CHAMPAGNE BAR', '#ffd066', '#0c0516', 512, 140);
    const cBarMat = new THREE.MeshStandardMaterial({
      map: cBarTex,
      emissiveMap: cBarTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.92,
      roughness: 0.24,
    });
    const cBarSign = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.52), cBarMat);
    cBarSign.position.set(13.84, 2.68, -3.0);
    cBarSign.rotation.y = -Math.PI / 2;
    skyBar.add(cBarSign);

    group.add(skyBar);

    colliders.push(
      {
        id: 'mezz-skybar-counter',
        minX: 11.62,
        maxX: 12.28,
        minZ: -5.2,
        maxZ: -0.82,
        minY: 3.1,
        maxY: 4.8,
        active: true,
      },
      {
        id: 'mezz-skybar-back',
        minX: 13.3,
        maxX: 13.95,
        minZ: -5.2,
        maxZ: -0.8,
        minY: 3.1,
        maxY: 4.8,
        active: true,
      }
    );

    let skyDrinkIdx = 0;
    interactables.push(
      {
        id: 'sky-bar-order',
        label: 'Order Sky Lounge Champagne',
        position: new THREE.Vector3(11.55, Y + 1.15, -2.35),
        radius: 2.6,
        getLabel: () => `Order ${SKY_LOUNGE_DRINKS[skyDrinkIdx].name}`,
        onInteract: (ctx) => {
          const drink = SKY_LOUNGE_DRINKS[skyDrinkIdx];
          skyDrinkIdx = (skyDrinkIdx + 1) % SKY_LOUNGE_DRINKS.length;
          const intox = ctx.getIntoxication();
          ctx.giveDrink(drink.name, drink.colorHex);

          if (intox.drinksConsumed >= 8.5) {
            ctx.showToast(
              `Chloe (Sky Bar): Easy up here — one more and security's stepping in! Sip your ${drink.name} slow.`,
              4800
            );
          } else if (intox.drinksConsumed >= 6.0) {
            ctx.showToast(
              `Chloe (Sky Bar): Living large in the Sky Lounge! Enjoy your ${drink.name} — pace yourself.`,
              4600
            );
          } else {
            ctx.showToast(
              `Chloe (Sky Bar): Poured a chilled ${drink.name} (${drink.note}) — Press [F] to sip!`,
              4400
            );
          }
        },
      },
      {
        id: 'sky-bar-water',
        label: 'Order Chilled Sparkling Water / Espresso',
        position: new THREE.Vector3(11.55, Y + 1.15, -4.35),
        radius: 2.4,
        onInteract: (ctx) => {
          ctx.soberUp(1.0);
          ctx.playSfx('water');
          ctx.showToast(
            'Chloe (Sky Bar): Chilled Pellegrino & cold espresso tonic — clear head, crisp view! (-1.0 drink)',
            4200
          );
        },
      }
    );
  }

  // C. Balcony DMX Light-Show Console on South Center Overlook ((0, 3.2, 2.25))
  const dmxBtnMats: THREE.MeshStandardMaterial[] = [];
  {
    const dmx = new THREE.Group();
    dmx.position.set(0, Y, 2.25);

    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.92, 0.44), darkMetalMat);
    pedestal.position.y = 0.46;
    dmx.add(pedestal);

    // Angled tactile DMX desk surface facing +Z (player stands at z ~ 2.9..3.6 looking north over dance floor!)
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 0.56), darkMetalMat);
    deskTop.position.set(0, 0.96, 0.04);
    deskTop.rotation.x = 0.24;
    dmx.add(deskTop);

    const brassTrim = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.03, 0.58), brassMat);
    brassTrim.position.set(0, 0.92, 0.04);
    brassTrim.rotation.x = 0.24;
    dmx.add(brassTrim);

    // Glowing backlit DMX faders & program buttons
    const btnColors = [0xff2bd6, 0x00f0ff, 0xffaa33, 0x39ff14];
    for (let i = 0; i < 4; i++) {
      const bMat = new THREE.MeshStandardMaterial({
        color: btnColors[i],
        emissive: new THREE.Color(btnColors[i]),
        emissiveIntensity: 0.95,
        roughness: 0.22,
      });
      dmxBtnMats.push(bMat);
      const bx = -0.45 + i * 0.3;
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.1), bMat);
      btn.position.set(bx, 1.03, 0.12);
      btn.rotation.x = 0.24;
      dmx.add(btn);

      // Fader slot & glowing slider cap
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.22), slabUndersideMat);
      slot.position.set(bx, 1.03, -0.08);
      slot.rotation.x = 0.24;
      dmx.add(slot);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.04), bMat);
      cap.position.set(bx, 1.05, -0.1 + (i % 2) * 0.08);
      cap.rotation.x = 0.24;
      dmx.add(cap);
    }

    // Mini glowing "DMX LIVE" telemetry screen mounted on front lip of console
    const dmxScreenTex = textures.signTexture('DMX LIGHT SHOW', '#00f0ff', '#070412', 512, 160);
    const dmxScreenMat = new THREE.MeshStandardMaterial({
      map: dmxScreenTex,
      emissiveMap: dmxScreenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.92,
      roughness: 0.24,
    });
    const screenHousing = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.26, 0.04), darkMetalMat);
    screenHousing.position.set(0, 1.16, -0.18);
    screenHousing.rotation.x = -0.28;
    dmx.add(screenHousing);
    const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.2), dmxScreenMat);
    screenFace.position.set(0, 1.16, -0.155);
    screenFace.rotation.x = -0.28;
    dmx.add(screenFace);

    group.add(dmx);

    colliders.push({
      id: 'mezz-dmx-console',
      minX: -0.76,
      maxX: 0.76,
      minZ: 1.92,
      maxZ: 2.58,
      minY: 3.1,
      maxY: 4.8,
      active: true,
    });

    interactables.push({
      id: 'balcony-laser-mode',
      label: 'Switch Club Lighting Program',
      position: new THREE.Vector3(0, Y + 1.15, 2.25),
      radius: 2.5,
      onInteract: (ctx) => {
        ctx.cycleLightingProgram();
        ctx.markMilestone('dmx-console');
      },
    });
  }

  // D. Plush Low Lounge Sofas & Glowing High-Top Tables (West Gallery & East Sky Deck)
  //    Leaves wide >= 2.0m walkable aisles along all balcony railings & NPC spots!
  const addSkyLoungeSet = (
    sofaX: number,
    sofaZ: number,
    tableX: number,
    facingSign: 1 | -1,
    idPrefix: string
  ): void => {
    const set = new THREE.Group();
    set.position.set(0, Y, sofaZ);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.42, 2.2), leatherMat);
    seat.position.set(sofaX, 0.21, 0);
    set.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.92, 2.28), leatherMat);
    back.position.set(sofaX - facingSign * 0.4, 0.48, 0);
    set.add(back);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 2.24), brassMat);
    trim.position.set(sofaX - facingSign * 0.26, 0.94, 0);
    set.add(trim);

    // Sleek glowing cocktail table in front of sofa
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.56, 12), darkMetalMat);
    ped.position.set(tableX, 0.28, 0);
    set.add(ped);
    const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 18), smokedGlassMat);
    tTop.position.set(tableX, 0.58, 0);
    set.add(tTop);
    const tRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.015, 8, 24).rotateX(Math.PI / 2),
      facingSign > 0 ? cyanLedMat : goldLedMat
    );
    tRing.position.set(tableX, 0.58, 0);
    set.add(tRing);

    group.add(set);

    colliders.push(
      {
        id: `${idPrefix}-sofa`,
        minX: sofaX - 0.58,
        maxX: sofaX + 0.58,
        minZ: sofaZ - 1.16,
        maxZ: sofaZ + 1.16,
        minY: 3.1,
        maxY: 4.8,
        active: true,
      },
      {
        id: `${idPrefix}-table`,
        minX: tableX - 0.44,
        maxX: tableX + 0.44,
        minZ: sofaZ - 0.44,
        maxZ: sofaZ + 0.44,
        minY: 3.1,
        maxY: 4.8,
        active: true,
      }
    );
  };

  // West Gallery lounges tucked against west wall (x = -13.15, table -12.05) -> leaves x = -11.5..-8.6 wide open!
  addSkyLoungeSet(-13.15, -4.6, -12.05, 1, 'mezz-west-north');
  addSkyLoungeSet(-13.15, -1.2, -12.05, 1, 'mezz-west-south');

  // East Sky Deck lounge tucked against east wall south of Champagne Bar (x = 13.15, z = 0.65)
  addSkyLoungeSet(13.15, 0.65, 12.05, -1, 'mezz-east-lounge');

  // E. Subtle Localized Sky Lounge Overhead Lights (2 non-shadow PointLights for warm Level 2 richness!)
  const westGalleryLight = new THREE.PointLight(0x6cf0ff, 11, 13, 1.55);
  westGalleryLight.position.set(-11.0, 5.45, -2.5);
  group.add(westGalleryLight);

  const eastSkyLight = new THREE.PointLight(0xffcb82, 13, 14, 1.5);
  eastSkyLight.position.set(11.0, 5.45, -2.5);
  group.add(eastSkyLight);

  const setLightsActive = (active: boolean): void => {
    westGalleryLight.visible = active;
    westGalleryLight.intensity = active ? 11 : 0;
    eastSkyLight.visible = active;
    eastSkyLight.intensity = active ? 13 : 0;
  };

  const update = (_dt: number, audio: AudioReactiveState, elapsed: number): void => {
    const pulse = audio.bass * 0.22 + Math.sin(elapsed * 2.2) * 0.05;
    goldLedMat.emissiveIntensity = 0.85 + pulse;
    magentaLedMat.emissiveIntensity = 0.85 + pulse;
    cyanLedMat.emissiveIntensity = 0.88 + pulse;

    for (let i = 0; i < dmxBtnMats.length; i++) {
      dmxBtnMats[i].emissiveIntensity =
        0.78 + Math.max(0, Math.sin(elapsed * 4.5 + i * 1.4)) * 0.35 + audio.energy * 0.18;
    }
  };

  return { group, colliders, interactables, setLightsActive, update };
}
