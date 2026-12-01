import * as THREE from 'three';
import type { AABB, AudioReactiveState, Interactable, TextureLibrary } from '../types';
import type { SharedWorldResources } from './sharedMaterials';

export interface InteriorBuildResult {
  group: THREE.Group;
  colliders: AABB[];
  interactables: Interactable[];
  setCoatChecked: (checked: boolean) => void;
  setVestibuleLightActive: (active: boolean) => void;
  setMainLightsActive: (active: boolean) => void;
  update: (dt: number, audio: AudioReactiveState, elapsed: number) => void;
}

export function buildInterior(
  scene: THREE.Scene,
  textures: TextureLibrary,
  shared: SharedWorldResources
): InteriorBuildResult {
  const tileTexture = shared.getTiledTexture;
  const group = new THREE.Group();
  group.name = 'interior-world';
  scene.add(group);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];
  const coveNeonMats: Array<{ mat: THREE.MeshStandardMaterial; base: number; hueShift: number }> = [];
  const dummy = new THREE.Object3D();

  // Shared PBR Materials (balanced albedo so rooms & VIP booths read cleanly without crushing to black!)
  const concreteFloorMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 10, 8),
    color: 0x323240,
    roughness: 0.28,
    metalness: 0.16,
  });
  const darkWallMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 8, 2.5),
    color: 0x222130,
    roughness: 0.74,
    metalness: 0.12,
  });
  const acousticMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.acousticPanel, 6, 3),
    color: 0x201e2b,
    roughness: 0.88,
    metalness: 0.05,
  });
  const walnutMat = shared.materials.walnut;
  const darkMetalMat = shared.materials.darkMetal;
  const brassMat = shared.materials.brass;
  const crimsonVelvetMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.velvet, 3, 2),
    color: 0x6b0b24,
    roughness: 0.86,
    metalness: 0.04,
  });
  const plumVelvetMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.velvet, 3, 2),
    color: 0x2c0e38,
    roughness: 0.84,
    metalness: 0.05,
  });
  const leatherMat = shared.materials.leather;
  const smokedGlassMat = shared.materials.smokedGlass;

  // Balanced Emissive Neon Accent Materials (crisp color without harsh bloom blowout)
  const magentaCoveMat = new THREE.MeshStandardMaterial({
    color: 0xff3be2,
    emissive: new THREE.Color(0xff1ed6),
    emissiveIntensity: 1.0,
    roughness: 0.22,
  });
  const cyanCoveMat = new THREE.MeshStandardMaterial({
    color: 0x3cf4ff,
    emissive: new THREE.Color(0x00dce8),
    emissiveIntensity: 0.95,
    roughness: 0.22,
  });
  const goldVipMat = new THREE.MeshStandardMaterial({
    color: 0xffd078,
    emissive: new THREE.Color(0xffaa33),
    emissiveIntensity: 0.95,
    roughness: 0.22,
  });
  const violetVipMat = new THREE.MeshStandardMaterial({
    color: 0xc255ff,
    emissive: new THREE.Color(0x9a2cff),
    emissiveIntensity: 0.98,
    roughness: 0.22,
  });
  coveNeonMats.push(
    { mat: magentaCoveMat, base: 0.95, hueShift: 0 },
    { mat: cyanCoveMat, base: 0.9, hueShift: 1.2 },
    { mat: goldVipMat, base: 0.9, hueShift: 2.1 },
    { mat: violetVipMat, base: 0.92, hueShift: 0.7 }
  );

  // =========================================================================
  // 1. SOUNDLOCK VESTIBULE (x = -4..+4, z = +6..+10, ceiling y = 3.5)
  // =========================================================================
  const vestFloor = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 4.2), concreteFloorMat);
  vestFloor.rotation.x = -Math.PI / 2;
  vestFloor.position.set(0, 0, 8.0);
  vestFloor.receiveShadow = true;
  group.add(vestFloor);

  // Plush crimson soundlock runner between exterior door (z=10) & interior door (z=6)
  const vestRunner = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.012, 3.85), crimsonVelvetMat);
  vestRunner.position.set(0, 0.006, 8.0);
  group.add(vestRunner);

  // Vestibule ceiling (y = 3.5)
  const vestCeiling = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.2, 4.2), darkWallMat);
  vestCeiling.position.set(0, 3.6, 8.0);
  group.add(vestCeiling);

  // Vestibule side walls at x = -4 and x = +4 (z = 6..10, y = 0..3.6)
  const vestWestWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.6, 4.1), darkWallMat);
  vestWestWall.position.set(-4.1, 1.8, 8.0);
  group.add(vestWestWall);

  const vestEastWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.6, 4.1), darkWallMat);
  vestEastWall.position.set(4.1, 1.8, 8.0);
  group.add(vestEastWall);

  // Dark velvet acoustic wall upholstery panels inside vestibule
  for (const sx of [-3.92, 3.92]) {
    const velvetPanel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.1, 3.6), plumVelvetMat);
    velvetPanel.position.set(sx, 1.65, 8.0);
    group.add(velvetPanel);
  }

  // Moody red/magenta neon wall strips inside vestibule
  for (const sx of [-3.86, 3.86]) {
    for (const sz of [6.45, 9.55]) {
      const vStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.9, 0.05), magentaCoveMat);
      vStrip.position.set(sx, 1.65, sz);
      group.add(vStrip);
    }
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 3.7), magentaCoveMat);
    topStrip.position.set(sx, 3.38, 8.0);
    group.add(topStrip);
  }
  for (const sz of [6.22, 9.76]) {
    const crossStrip = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.045, 0.045), magentaCoveMat);
    crossStrip.position.set(0, 3.38, sz);
    group.add(crossStrip);
  }

  // Coat-Check Counter on Left (x = -3.85..-2.25, z = 7.0..9.2)
  const coatBase = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.02, 2.2), walnutMat);
  coatBase.position.set(-2.52, 0.51, 8.1);
  group.add(coatBase);
  const coatTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 2.3), darkMetalMat);
  coatTop.position.set(-2.5, 1.05, 8.1);
  group.add(coatTop);
  const coatTrim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 2.18), goldVipMat);
  coatTrim.position.set(-2.23, 0.96, 8.1);
  group.add(coatTrim);

  // Gleaming brass coatroom service bell on counter top
  const bellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.02, 14), darkMetalMat);
  bellBase.position.set(-2.34, 1.09, 8.75);
  group.add(bellBase);
  const bellDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    brassMat
  );
  bellDome.position.set(-2.34, 1.095, 8.75);
  group.add(bellDome);
  const bellBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.025, 10), brassMat);
  bellBtn.position.set(-2.34, 1.165, 8.75);
  group.add(bellBtn);

  let bellRingCount = 0;
  const bellToasts = [
    'DING! Elena (Coat Check): Right with you — drop your jacket anytime!',
    'DING-DING! Elena (Coat Check): Easy on the brass bell, VIP!',
    'DING! Elena (Coat Check): You really love that bell, huh? Enjoy Velvet Pulse!',
  ];
  interactables.push({
    id: 'vestibule-bell',
    label: 'Ring Brass Service Bell',
    position: new THREE.Vector3(-2.34, 1.18, 8.75),
    radius: 2.0,
    onInteract: (ctx) => {
      ctx.playSfx('bell');
      ctx.showToast(bellToasts[bellRingCount % bellToasts.length], 3800);
      bellRingCount++;
    },
  });

  // Numbered wooden claim-ticket cubbies along west vestibule coatroom wall
  const cubbyBack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 1.95), walnutMat);
  cubbyBack.position.set(-3.82, 2.02, 8.1);
  group.add(cubbyBack);
  for (let c = 0; c < 6; c++) {
    const cz = 7.3 + c * 0.32;
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8).rotateZ(Math.PI / 2), brassMat);
    peg.position.set(-3.72, 2.04, cz);
    group.add(peg);
    const ticketTag = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.12, 0.08), brassMat);
    ticketTag.position.set(-3.7, 1.94, cz);
    group.add(ticketTag);
  }

  // Coat rack & hanging silhouetted jackets behind coat check
  const rackRail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 2.05, 8).rotateX(Math.PI / 2),
    brassMat
  );
  rackRail.position.set(-3.46, 1.72, 8.1);
  group.add(rackRail);
  const coatMat = new THREE.MeshStandardMaterial({
    color: 0x1a1a24,
    roughness: 0.85,
    metalness: 0.05,
  });
  const coatGeo = new THREE.BoxGeometry(0.14, 0.88, 0.16);
  const coatInst = new THREE.InstancedMesh(coatGeo, coatMat, 7);
  for (let i = 0; i < 7; i++) {
    // Keep z = 8.88 clear on the south end of the rail for the player's checked jacket!
    const cz = 7.22 + i * 0.22;
    dummy.position.set(-3.48, 1.24, cz);
    dummy.rotation.set(0, i % 2 === 0 ? 0.06 : -0.05, 0);
    dummy.scale.set(1, 0.9 + (i % 3) * 0.08, 1);
    dummy.updateMatrix();
    coatInst.setMatrixAt(i, dummy.matrix);
  }
  coatInst.instanceMatrix.needsUpdate = true;
  group.add(coatInst);

  // Side Hook on South End of Back Rail holding Player's Sleek Night Jacket (clear of Elena at z = 8.1!)
  const playerJacketGroup = new THREE.Group();
  playerJacketGroup.position.set(-3.48, 1.22, 8.88);
  playerJacketGroup.visible = false;

  const hanger = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.011, 8, 14, Math.PI),
    brassMat
  );
  hanger.position.y = 0.36;
  hanger.rotation.y = Math.PI / 2;
  playerJacketGroup.add(hanger);

  const jacketMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.velvet, 1, 2),
    color: 0x1e2848,
    roughness: 0.42,
    metalness: 0.22,
  });
  const jacketBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.88, 0.38), jacketMat);
  playerJacketGroup.add(jacketBody);

  const satinLapelMat = new THREE.MeshStandardMaterial({
    color: 0x2c4b7a,
    roughness: 0.28,
    metalness: 0.4,
  });
  const jacketLapelL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.07), satinLapelMat);
  jacketLapelL.position.set(0.075, 0.2, -0.07);
  playerJacketGroup.add(jacketLapelL);
  const jacketLapelR = jacketLapelL.clone();
  jacketLapelR.position.z = 0.07;
  playerJacketGroup.add(jacketLapelR);

  const claimTag = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.11, 0.07), brassMat);
  claimTag.position.set(0.09, 0.36, 0);
  playerJacketGroup.add(claimTag);
  group.add(playerJacketGroup);

  let isCoatCheckedLocal = false;
  const setCoatChecked = (checked: boolean): void => {
    isCoatCheckedLocal = checked;
    playerJacketGroup.visible = checked;
  };

  interactables.push({
    id: 'coat-check',
    label: 'Check Coat & Get Claim Ticket',
    position: new THREE.Vector3(-2.0, 1.25, 7.65),
    radius: 2.5,
    getLabel: () =>
      isCoatCheckedLocal ? 'Claim Checked Coat' : 'Check Coat & Get Claim Ticket',
    onInteract: (ctx) => {
      const res = ctx.toggleCoatCheck();
      setCoatChecked(res.checked);
      if (res.checked) {
        ctx.markMilestone('coat-check');
        ctx.showToast(
          `Elena (Coat Check): Got your jacket safely racked! Claim Ticket #${res.ticketNumber ?? 42} — feel lighter on the floor!`,
          4600
        );
      } else {
        ctx.showToast(
          'Elena (Coat Check): Here is your jacket back — stay warm out on the boulevard!',
          4600
        );
      }
    },
  });

  // Illuminated "COAT CHECK" sign above counter (crisp non-bloom-clipped emissive)
  const coatSignTex = textures.signTexture('COAT CHECK', '#ffb84d', '#0e0716', 512, 160);
  const coatSignMat = new THREE.MeshStandardMaterial({
    map: coatSignTex,
    emissiveMap: coatSignTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.95,
    roughness: 0.24,
  });
  const coatSign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.44), coatSignMat);
  coatSign.position.set(-3.84, 2.58, 8.1);
  coatSign.rotation.y = Math.PI / 2;
  group.add(coatSign);

  // Right Vestibule Wall: Glowing Club Emblem & Velvet Waiting Bench
  const emblemTex = textures.signTexture('VELVET PULSE', '#ff2bd6', '#10041c', 512, 256);
  const emblemMat = new THREE.MeshStandardMaterial({
    map: emblemTex,
    emissiveMap: emblemTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const emblemFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 1.95), brassMat);
  emblemFrame.position.set(3.84, 2.05, 8.0);
  group.add(emblemFrame);
  const emblemFace = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 0.92), emblemMat);
  emblemFace.position.set(3.79, 2.05, 8.0);
  emblemFace.rotation.y = -Math.PI / 2;
  group.add(emblemFace);

  const vestBench = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 2.1), crimsonVelvetMat);
  vestBench.position.set(3.52, 0.23, 8.0);
  group.add(vestBench);

  // Subtle localized vestibule light (distance 7.5 so it stays contained!)
  const vestLight = new THREE.PointLight(0xff4ac8, 7.5, 7.5, 1.8);
  vestLight.position.set(0, 3.15, 8.0);
  group.add(vestLight);

  // Vestibule Colliders (maxY bounded cleanly to vestibule ceiling)
  colliders.push(
    { id: 'vestibule-west', minX: -4.3, maxX: -3.9, minZ: 6.0, maxZ: 10.0, maxY: 3.6, active: true },
    { id: 'vestibule-east', minX: 3.9, maxX: 4.3, minZ: 6.0, maxZ: 10.0, maxY: 3.6, active: true },
    { id: 'vestibule-coatcheck', minX: -3.9, maxX: -2.18, minZ: 6.95, maxZ: 9.25, maxY: 2.6, active: true },
    { id: 'vestibule-bench', minX: 3.2, maxX: 3.9, minZ: 6.9, maxZ: 9.1, maxY: 2.0, active: true }
  );

  // =========================================================================
  // 2. MAIN CLUB HALL (x = -14..+14, z = -16..+6, ceiling y = 6.5)
  // =========================================================================
  // Main floor at y = 0 (cleanly below lighting-dj's dance floor at y = 0.02!)
  const mainFloor = new THREE.Mesh(new THREE.PlaneGeometry(28.4, 22.4), concreteFloorMat);
  mainFloor.rotation.x = -Math.PI / 2;
  mainFloor.position.set(0, 0, -5.0);
  mainFloor.receiveShadow = true;
  group.add(mainFloor);

  // Ceiling slab at y = 6.5 (plus solid outer roof cap over entire building so zero sky leaks!)
  const mainCeiling = new THREE.Mesh(new THREE.BoxGeometry(28.6, 0.3, 22.6), darkWallMat);
  mainCeiling.position.set(0, 6.65, -5.0);
  group.add(mainCeiling);

  const outerRoof = new THREE.Mesh(new THREE.BoxGeometry(28.6, 0.3, 26.5), darkWallMat);
  outerRoof.position.set(0, 7.35, -3.0);
  group.add(outerRoof);

  // Perimeter Walls of Main Hall (y = 0..6.5)
  // North wall behind DJ backdrop (z = -16)
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(28.6, 6.8, 0.36), darkWallMat);
  northWall.position.set(0, 3.4, -16.15);
  group.add(northWall);

  // West wall (x = -14) split cleanly around BOTH Restrooms (z = -11.4..-9.6) & Arcade Lounge (z = +3.85..+5.35)
  const westWallNorth = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.8, 4.9), darkWallMat);
  westWallNorth.position.set(-14.15, 3.4, -13.85);
  group.add(westWallNorth);

  const westDoorHeaderRR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.2, 1.8), darkWallMat);
  westDoorHeaderRR.position.set(-14.15, 4.7, -10.5);
  group.add(westDoorHeaderRR);

  const westWallMid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.8, 13.45), darkWallMat);
  westWallMid.position.set(-14.15, 3.4, -2.875);
  group.add(westWallMid);

  const westDoorHeaderArcade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.2, 1.5), darkWallMat);
  westDoorHeaderArcade.position.set(-14.15, 4.7, 4.6);
  group.add(westDoorHeaderArcade);

  const westWallSouthCorner = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.8, 0.95), darkWallMat);
  westWallSouthCorner.position.set(-14.15, 3.4, 5.825);
  group.add(westWallSouthCorner);

  // East wall (x = +14) split cleanly around BOTH Backstage (z = -11.4..-9.6) & Ruby Room (z = +3.85..+5.35)
  const eastWallNorth = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.8, 4.9), darkWallMat);
  eastWallNorth.position.set(14.15, 3.4, -13.85);
  group.add(eastWallNorth);

  const eastDoorHeaderBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.2, 1.8), darkWallMat);
  eastDoorHeaderBack.position.set(14.15, 4.7, -10.5);
  group.add(eastDoorHeaderBack);

  const eastWallMid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.8, 13.45), darkWallMat);
  eastWallMid.position.set(14.15, 3.4, -2.875);
  group.add(eastWallMid);

  const eastDoorHeaderRuby = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.2, 1.5), darkWallMat);
  eastDoorHeaderRuby.position.set(14.15, 4.7, 4.6);
  group.add(eastDoorHeaderRuby);

  const eastWallSouthCorner = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.8, 0.95), darkWallMat);
  eastWallSouthCorner.position.set(14.15, 3.4, 5.825);
  group.add(eastWallSouthCorner);

  // South wall separating main hall from vestibule (z = 6, clean cutout x = -1.2..+1.2, y = 0..2.6)
  const southLeft = new THREE.Mesh(new THREE.BoxGeometry(12.8, 6.8, 0.36), darkWallMat);
  southLeft.position.set(-7.6, 3.4, 6.0);
  group.add(southLeft);

  const southRight = new THREE.Mesh(new THREE.BoxGeometry(12.8, 6.8, 0.36), darkWallMat);
  southRight.position.set(7.6, 3.4, 6.0);
  group.add(southRight);

  const southHeader = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.2, 0.36), darkWallMat);
  southHeader.position.set(0, 4.7, 6.0);
  group.add(southHeader);

  // Main Hall Perimeter Colliders (split cleanly around all 4 side doorways + Level 2 upper seals!)
  colliders.push(
    { id: 'club-north', minX: -14.5, maxX: 14.5, minZ: -16.4, maxZ: -15.88, maxY: 6.8, active: true },
    { id: 'club-west-north', minX: -14.38, maxX: -13.88, minZ: -16.4, maxZ: -11.4, maxY: 6.8, active: true },
    { id: 'club-west-mid', minX: -14.38, maxX: -13.88, minZ: -9.6, maxZ: 3.85, maxY: 6.8, active: true },
    { id: 'club-west-south', minX: -14.38, maxX: -13.88, minZ: 5.35, maxZ: 6.3, maxY: 6.8, active: true },
    { id: 'club-west-arcade-upper', minX: -14.38, maxX: -13.88, minZ: 3.85, maxZ: 5.35, minY: 2.8, maxY: 6.8, active: true },
    { id: 'club-east-north', minX: 13.88, maxX: 14.38, minZ: -16.4, maxZ: -11.4, maxY: 6.8, active: true },
    { id: 'club-east-mid', minX: 13.88, maxX: 14.38, minZ: -9.6, maxZ: 3.85, maxY: 6.8, active: true },
    { id: 'club-east-south', minX: 13.88, maxX: 14.38, minZ: 5.35, maxZ: 6.3, maxY: 6.8, active: true },
    { id: 'club-east-ruby-upper', minX: 13.88, maxX: 14.38, minZ: 3.85, maxZ: 5.35, minY: 2.8, maxY: 6.8, active: true },
    { id: 'club-south-left', minX: -14.4, maxX: -1.2, minZ: 5.76, maxZ: 6.24, maxY: 6.8, active: true },
    { id: 'club-south-right', minX: 1.2, maxX: 14.4, minZ: 5.76, maxZ: 6.24, maxY: 6.8, active: true },
    // Seal Level 2 Sky Lounge above door-vestibule so balcony walkers behind the DMX console cannot drop through
    { id: 'club-south-header-upper', minX: -1.25, maxX: 1.25, minZ: 5.76, maxZ: 6.24, minY: 2.8, maxY: 6.8, active: true }
  );

  // Acoustic Foam Backing & Instanced Vertical Wood Slats on Walls
  // Placed cleanly around zones without overlapping DJ screen, Bar display, or Doors
  const acousticWallSections: Array<{
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    rotY: number;
  }> = [
    // South wall flanking doorway
    { x: -7.6, y: 2.9, z: 5.78, w: 11.4, h: 5.2, rotY: Math.PI },
    { x: 7.6, y: 2.9, z: 5.78, w: 11.4, h: 5.2, rotY: Math.PI },
    // North wall flanking DJ LED screen (x = -5.8..+5.8)
    { x: -10.1, y: 3.1, z: -15.92, w: 7.2, h: 5.6, rotY: 0 },
    { x: 10.1, y: 3.1, z: -15.92, w: 7.2, h: 5.6, rotY: 0 },
    // West wall north of restrooms & south of bar
    { x: -13.92, y: 3.1, z: -13.8, w: 4.0, h: 5.4, rotY: Math.PI / 2 },
    { x: -13.92, y: 3.1, z: -7.5, w: 3.0, h: 5.4, rotY: Math.PI / 2 },
    // East wall north of backstage & behind VIP
    { x: 13.92, y: 3.1, z: -13.8, w: 4.0, h: 5.4, rotY: -Math.PI / 2 },
    { x: 13.92, y: 3.1, z: -7.5, w: 3.0, h: 5.4, rotY: -Math.PI / 2 },
  ];

  const slatTransforms: THREE.Matrix4[] = [];
  for (const sec of acousticWallSections) {
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(sec.w, sec.h, 0.08), acousticMat);
    backPanel.position.set(sec.x, sec.y, sec.z);
    backPanel.rotation.y = sec.rotY;
    group.add(backPanel);

    const slatSpacing = 0.38;
    const count = Math.floor((sec.w - 0.3) / slatSpacing);
    const startOffset = -((count - 1) * slatSpacing) * 0.5;
    const nx = Math.sin(sec.rotY);
    const nz = Math.cos(sec.rotY);
    const tx = Math.cos(sec.rotY);
    const tz = -Math.sin(sec.rotY);

    for (let i = 0; i < count; i++) {
      const along = startOffset + i * slatSpacing;
      dummy.position.set(
        sec.x + tx * along + nx * 0.065,
        sec.y,
        sec.z + tz * along + nz * 0.065
      );
      dummy.rotation.set(0, sec.rotY, 0);
      dummy.scale.set(1, sec.h / 5.4, 1);
      dummy.updateMatrix();
      slatTransforms.push(dummy.matrix.clone());
    }
  }
  if (slatTransforms.length > 0) {
    const slatGeo = new THREE.BoxGeometry(0.085, 5.4, 0.07);
    const slatInst = new THREE.InstancedMesh(slatGeo, walnutMat, slatTransforms.length);
    for (let i = 0; i < slatTransforms.length; i++) {
      slatInst.setMatrixAt(i, slatTransforms[i]);
    }
    slatInst.instanceMatrix.needsUpdate = true;
    group.add(slatInst);
  }

  // Structural Industrial Columns along x = ±7.2 at z = -8.5 and z = +1.95
  // (Supports the Mezzanine front beam cleanly and leaves West/East Grand Stair entries 100% open!)
  const colPositions: Array<[number, number]> = [
    [-7.2, -8.5],
    [7.2, -8.5],
    [-7.2, 1.95],
    [7.2, 1.95],
  ];
  for (const [cx, cz] of colPositions) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.56, 6.5, 0.56), darkMetalMat);
    col.position.set(cx, 3.25, cz);
    group.add(col);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.24, 0.72), darkWallMat);
    plinth.position.set(cx, 0.12, cz);
    group.add(plinth);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.76), darkWallMat);
    cap.position.set(cx, 6.38, cz);
    group.add(cap);

    // Subtle vertical neon edge accent facing dance floor center
    const stripX = cx + (cx < 0 ? 0.29 : -0.29);
    const stripMat = cx < 0 ? cyanCoveMat : magentaCoveMat;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 5.6, 0.05), stripMat);
    strip.position.set(stripX, 3.2, cz);
    group.add(strip);

    colliders.push({
      id: `column-${cx}-${cz}`,
      minX: cx - 0.36,
      maxX: cx + 0.36,
      minZ: cz - 0.36,
      maxZ: cz + 0.36,
      active: true,
    });
  }

  // Ceiling Dark Steel I-Beam Rafters & Side HVAC Air Ducts (clear of truss x=-6.5..6.5, y=5.6!)
  const rafterZs = [-13.5, -10.0, -6.5, -3.0, 0.5, 4.0];
  const rafterGeo = new THREE.BoxGeometry(27.8, 0.28, 0.22);
  const rafterInst = new THREE.InstancedMesh(rafterGeo, darkMetalMat, rafterZs.length);
  for (let i = 0; i < rafterZs.length; i++) {
    dummy.position.set(0, 6.34, rafterZs[i]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rafterInst.setMatrixAt(i, dummy.matrix);
  }
  rafterInst.instanceMatrix.needsUpdate = true;
  group.add(rafterInst);

  // Industrial cylindrical ceiling HVAC ducts along x = ±10.6, y = 5.95
  const ductGeo = new THREE.CylinderGeometry(0.32, 0.32, 21.2, 14);
  ductGeo.rotateX(Math.PI / 2);
  for (const dx of [-10.6, 10.6]) {
    const duct = new THREE.Mesh(ductGeo, darkMetalMat);
    duct.position.set(dx, 5.98, -5.0);
    group.add(duct);
  }

  // Glowing Neon Perimeter Cove Lighting along Upper Walls (y = 6.12) & Baseboards (y = 0.07)
  // Upper north & south cove strips
  const northCove = new THREE.Mesh(new THREE.BoxGeometry(27.4, 0.06, 0.06), magentaCoveMat);
  northCove.position.set(0, 6.12, -15.88);
  group.add(northCove);

  const southCove = new THREE.Mesh(new THREE.BoxGeometry(27.4, 0.06, 0.06), cyanCoveMat);
  southCove.position.set(0, 6.12, 5.76);
  group.add(southCove);

  // Upper west (cyan) & east (violet/magenta) cove strips
  const westCove = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 21.6), cyanCoveMat);
  westCove.position.set(-13.88, 6.12, -5.0);
  group.add(westCove);

  const eastCove = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 21.6), violetVipMat);
  eastCove.position.set(13.88, 6.12, -5.0);
  group.add(eastCove);

  // Subtle floor baseboard neon lines on south wall flanking entrance
  for (const bx of [-7.6, 7.6]) {
    const baseLine = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.04, 0.04), magentaCoveMat);
    baseLine.position.set(bx, 0.06, 5.78);
    group.add(baseLine);
  }

  // Illuminated Directional Zone Signs
  const addIlluminatedSign = (
    text: string,
    color: string,
    x: number,
    y: number,
    z: number,
    rotY: number,
    width: number,
    height: number
  ): void => {
    const tex = textures.signTexture(text, color, '#090414', 512, 160);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.98,
      roughness: 0.24,
    });
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = rotY;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.12, height + 0.1, 0.08), darkMetalMat);
    holder.add(frame);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    face.position.z = 0.046;
    holder.add(face);
    group.add(holder);
  };

  // "VIP LOUNGE" (east wing, facing -X toward dance floor — sits cleanly beneath y = 3.04 Mezzanine!)
  addIlluminatedSign('VIP LOUNGE', '#ffcc4d', 7.45, 2.72, 0.5, -Math.PI / 2, 2.25, 0.52);
  // "BAR" (west wing, facing +X toward dance floor — sits cleanly beneath y = 3.04 Mezzanine!)
  addIlluminatedSign('BAR', '#00f0ff', -7.65, 2.72, -0.8, Math.PI / 2, 1.85, 0.52);
  // "RESTROOMS" (west wall x = -13.9, z = -10.5 — sits cleanly above openable y = 2.6 doorway)
  addIlluminatedSign('RESTROOMS', '#00e5ff', -13.86, 2.95, -10.5, Math.PI / 2, 1.85, 0.46);
  // "BACKSTAGE" (east wall x = +13.9, z = -10.5 — sits cleanly above openable y = 2.6 doorway)
  addIlluminatedSign('BACKSTAGE', '#ff3b9b', 13.86, 2.95, -10.5, -Math.PI / 2, 1.85, 0.46);
  // "ARCADE & LOUNGE" (south-west doorway x = -13.86, z = 4.6, tucked cleanly under y = 3.04 Mezzanine)
  addIlluminatedSign('ARCADE & LOUNGE', '#00f0ff', -13.86, 2.78, 4.6, Math.PI / 2, 1.72, 0.36);
  // "THE RUBY ROOM" (south-east doorway x = +13.86, z = 4.6, tucked cleanly under y = 3.04 Mezzanine)
  addIlluminatedSign('THE RUBY ROOM', '#ff3456', 13.86, 2.78, 4.6, -Math.PI / 2, 1.72, 0.36);

  // =========================================================================
  // 3. VIP LOUNGE (East Wing: x = +7.5..+13.5, z = -6..+3.52, elevation y = 0.35)
  //    L-notched south-west corner (x = 7.5..10.65 trimmed to z = 2.72) leaves a wide 1.05m
  //    ground-floor walkway past the East Grand Staircase rail to The Ruby Room!
  // =========================================================================
  const vipCarpetMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.velvet, 5, 6),
    color: 0x230d2f,
    roughness: 0.78,
    metalness: 0.06,
  });
  // Main VIP deck (x: 7.5..13.98, z: -6.0..+2.72)
  const vipPlatformMain = new THREE.Mesh(new THREE.BoxGeometry(6.48, 0.35, 8.72), vipCarpetMat);
  vipPlatformMain.position.set(10.74, 0.175, -1.64);
  vipPlatformMain.receiveShadow = true;
  group.add(vipPlatformMain);
  // South-east extension under Booth #2 (x: 10.65..13.98, z: 2.72..3.52)
  const vipPlatformSouthExt = new THREE.Mesh(new THREE.BoxGeometry(3.33, 0.35, 0.8), vipCarpetMat);
  vipPlatformSouthExt.position.set(12.315, 0.175, 3.12);
  vipPlatformSouthExt.receiveShadow = true;
  group.add(vipPlatformSouthExt);

  // Sleek metallic step edge & glowing gold/purple LED recessed perimeter strip
  const vipEdgeWestA = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 5.5), goldVipMat);
  vipEdgeWestA.position.set(7.49, 0.34, -3.25);
  group.add(vipEdgeWestA);
  const vipEdgeWestB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.26), goldVipMat);
  vipEdgeWestB.position.set(7.49, 0.34, 2.09);
  group.add(vipEdgeWestB);
  const vipEdgeNorth = new THREE.Mesh(new THREE.BoxGeometry(6.45, 0.05, 0.05), violetVipMat);
  vipEdgeNorth.position.set(10.72, 0.34, -6.01);
  group.add(vipEdgeNorth);
  const vipEdgeSouthA = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.05, 0.05), violetVipMat);
  vipEdgeSouthA.position.set(9.08, 0.34, 2.72);
  group.add(vipEdgeSouthA);
  const vipEdgeSouthB = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.05, 0.05), violetVipMat);
  vipEdgeSouthB.position.set(12.32, 0.34, 3.51);
  group.add(vipEdgeSouthB);

  // Smooth Entry Steps at x = 7.12..7.5, z = -0.45..+1.45 (leaves VIP bouncer at (6.9, 0, 1.6) completely flat!)
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 1.9), darkMetalMat);
  step1.position.set(7.24, 0.06, 0.5);
  group.add(step1);
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.9), darkMetalMat);
  step2.position.set(7.4, 0.12, 0.5);
  group.add(step2);
  const stepGlow1 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 1.88), goldVipMat);
  stepGlow1.position.set(7.11, 0.115, 0.5);
  group.add(stepGlow1);
  const stepGlow2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 1.88), goldVipMat);
  stepGlow2.position.set(7.28, 0.235, 0.5);
  group.add(stepGlow2);

  // Glass & Brass Balustrade Railings around VIP Lounge Perimeter (posts instanced!)
  const vipPostTransforms: THREE.Matrix4[] = [];
  const addBalustrade = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    colliderId: string
  ): void => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const baseY = 0.35;

    const railGroup = new THREE.Group();
    railGroup.position.set(mx, baseY, mz);
    railGroup.rotation.y = angle;

    // Top brass handrail
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.055, len), brassMat);
    topRail.position.y = 0.96;
    railGroup.add(topRail);

    // Smoked glass balustrade sheet
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.82, Math.max(0.1, len - 0.1)), smokedGlassMat);
    glass.position.y = 0.52;
    railGroup.add(glass);

    // Collect vertical brass posts for a single InstancedMesh
    const postCount = Math.max(2, Math.round(len / 1.45) + 1);
    const dirX = len > 0.001 ? dx / len : 0;
    const dirZ = len > 0.001 ? dz / len : 1;
    for (let i = 0; i < postCount; i++) {
      const t = i / (postCount - 1) - 0.5;
      dummy.position.set(mx + dirX * t * len, baseY + 0.48, mz + dirZ * t * len);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      vipPostTransforms.push(dummy.matrix.clone());
    }
    group.add(railGroup);

    colliders.push({
      id: colliderId,
      minX: Math.min(x0, x1) - 0.1,
      maxX: Math.max(x0, x1) + 0.1,
      minZ: Math.min(z0, z1) - 0.1,
      maxZ: Math.max(z0, z1) + 0.1,
      minY: 0,
      maxY: 2.2,
      active: true,
    });
  };

  addBalustrade(7.56, -5.96, 7.56, -0.46, 'vip-rail-west-north');
  addBalustrade(7.56, 1.46, 7.56, 2.72, 'vip-rail-west-south');
  addBalustrade(7.56, -5.96, 13.85, -5.96, 'vip-rail-north');
  addBalustrade(7.56, 2.72, 10.65, 2.72, 'vip-rail-south-west');
  addBalustrade(10.65, 2.72, 10.65, 3.48, 'vip-rail-south-step');
  addBalustrade(10.65, 3.48, 13.85, 3.48, 'vip-rail-south-east');

  if (vipPostTransforms.length > 0) {
    const vipPostGeo = new THREE.CylinderGeometry(0.026, 0.032, 0.96, 10);
    const vipPostInst = new THREE.InstancedMesh(vipPostGeo, brassMat, vipPostTransforms.length);
    for (let i = 0; i < vipPostTransforms.length; i++) {
      vipPostInst.setMatrixAt(i, vipPostTransforms[i]);
    }
    vipPostInst.instanceMatrix.needsUpdate = true;
    group.add(vipPostInst);
  }

  // 3 Curved/U-Shaped Tufted Dark Leather Banquette Booths + Glowing Cocktail Tables (shared geometries!)
  const boothZs = [-3.9, -0.75, 2.4];
  const iceBucketMat = new THREE.MeshStandardMaterial({
    color: 0xdaf4ff,
    emissive: new THREE.Color(0x6ad4ff),
    emissiveIntensity: 0.75,
    roughness: 0.18,
    metalness: 0.2,
  });
  const champagneBottleMat = new THREE.MeshStandardMaterial({
    color: 0x164222,
    roughness: 0.15,
    metalness: 0.45,
  });
  const ledCoasterMat = new THREE.MeshStandardMaterial({
    color: 0xff5ce8,
    emissive: new THREE.Color(0xff2bd6),
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const edgeGlowPurpleMat = new THREE.MeshStandardMaterial({
    color: 0xb54dff,
    emissive: new THREE.Color(0x8e24ff),
    emissiveIntensity: 1.05,
    roughness: 0.22,
  });
  const edgeGlowGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffcb6b,
    emissive: new THREE.Color(0xff9d2e),
    emissiveIntensity: 1.05,
    roughness: 0.22,
  });

  // Shared geometries across all 3 VIP booths
  const boothSeatGeo = new THREE.BoxGeometry(1.1, 0.44, 2.35);
  const boothBackGeo = new THREE.BoxGeometry(0.36, 1.08, 2.48);
  const boothTrimGeo = new THREE.BoxGeometry(0.06, 0.04, 2.48);
  const boothPipeGeo = new THREE.BoxGeometry(0.03, 0.03, 2.34);
  const wingSeatGeo = new THREE.BoxGeometry(1.25, 0.44, 0.48);
  const wingBackGeo = new THREE.BoxGeometry(1.3, 0.88, 0.22);
  const wingTrimGeo = new THREE.BoxGeometry(1.28, 0.03, 0.04);
  const tablePedGeo = new THREE.CylinderGeometry(0.18, 0.26, 0.48, 14);
  const tableUnderGeo = new THREE.BoxGeometry(0.76, 0.025, 1.26);
  const tableTopGeo = new THREE.BoxGeometry(0.82, 0.035, 1.32);
  const stripLongGeo = new THREE.BoxGeometry(0.018, 0.022, 1.34);
  const stripShortGeo = new THREE.BoxGeometry(0.84, 0.022, 0.018);
  const bucketGeo = new THREE.CylinderGeometry(0.11, 0.085, 0.22, 14);
  const bottleGeo = new THREE.CylinderGeometry(0.028, 0.042, 0.3, 10);
  const foilCapGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.08, 10);
  const coasterGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.012, 12);

  for (let i = 0; i < boothZs.length; i++) {
    const bz = boothZs[i];
    const baseY = 0.35;
    const boothGroup = new THREE.Group();
    boothGroup.position.set(0, baseY, bz);

    const seatBase = new THREE.Mesh(boothSeatGeo, leatherMat);
    seatBase.position.set(12.95, 0.22, 0);
    boothGroup.add(seatBase);

    const backRest = new THREE.Mesh(boothBackGeo, leatherMat);
    backRest.position.set(13.6, 0.62, 0);
    boothGroup.add(backRest);

    const backTrim = new THREE.Mesh(boothTrimGeo, brassMat);
    backTrim.position.set(13.42, 1.15, 0);
    boothGroup.add(backTrim);

    const seatPiping = new THREE.Mesh(boothPipeGeo, brassMat);
    seatPiping.position.set(12.4, 0.435, 0);
    boothGroup.add(seatPiping);

    const wingOffset = i === 2 ? 0.86 : 1.04;
    const wingBackOffset = i === 2 ? 1.02 : 1.24;
    for (const side of [-1, 1]) {
      const wingSeat = new THREE.Mesh(wingSeatGeo, leatherMat);
      wingSeat.position.set(12.25, 0.22, side * wingOffset);
      boothGroup.add(wingSeat);

      const wingBack = new THREE.Mesh(wingBackGeo, leatherMat);
      wingBack.position.set(12.25, 0.5, side * wingBackOffset);
      boothGroup.add(wingBack);

      const wingTrim = new THREE.Mesh(wingTrimGeo, brassMat);
      wingTrim.position.set(12.25, 0.94, side * wingBackOffset);
      boothGroup.add(wingTrim);
    }

    const tablePedestal = new THREE.Mesh(tablePedGeo, darkMetalMat);
    tablePedestal.position.set(11.25, 0.24, 0);
    boothGroup.add(tablePedestal);

    const tableUnder = new THREE.Mesh(tableUnderGeo, darkMetalMat);
    tableUnder.position.set(11.25, 0.475, 0);
    boothGroup.add(tableUnder);

    const tableTop = new THREE.Mesh(tableTopGeo, smokedGlassMat);
    tableTop.position.set(11.25, 0.505, 0);
    boothGroup.add(tableTop);

    const edgeGlowMat = i === 1 ? edgeGlowGoldMat : edgeGlowPurpleMat;
    for (const ex of [-0.415, 0.415]) {
      const stripLong = new THREE.Mesh(stripLongGeo, edgeGlowMat);
      stripLong.position.set(11.25 + ex, 0.495, 0);
      boothGroup.add(stripLong);
    }
    for (const ez of [-0.665, 0.665]) {
      const stripShort = new THREE.Mesh(stripShortGeo, edgeGlowMat);
      stripShort.position.set(11.25, 0.495, ez);
      boothGroup.add(stripShort);
    }

    const bucket = new THREE.Mesh(bucketGeo, iceBucketMat);
    bucket.position.set(11.25, 0.63, 0.08);
    boothGroup.add(bucket);

    const bottle = new THREE.Mesh(bottleGeo, champagneBottleMat);
    bottle.position.set(11.25, 0.78, 0.08);
    bottle.rotation.z = 0.22;
    boothGroup.add(bottle);

    const foilCap = new THREE.Mesh(foilCapGeo, brassMat);
    foilCap.position.set(11.21, 0.92, 0.08);
    foilCap.rotation.z = 0.22;
    boothGroup.add(foilCap);

    for (const cz of [-0.36, 0.42]) {
      const coaster = new THREE.Mesh(coasterGeo, ledCoasterMat);
      coaster.position.set(11.12, 0.53, cz);
      boothGroup.add(coaster);
    }

    group.add(boothGroup);

    const boothHalfZ = i === 2 ? 1.06 : 1.32;
    colliders.push(
      {
        id: `vip-booth-${i}`,
        minX: 11.75,
        maxX: 13.85,
        minZ: bz - boothHalfZ,
        maxZ: bz + boothHalfZ,
        minY: 0,
        maxY: 2.2,
        active: true,
      },
      {
        id: `vip-table-${i}`,
        minX: 10.8,
        maxX: 11.68,
        minZ: bz - 0.68,
        maxZ: bz + 0.68,
        minY: 0,
        maxY: 2.0,
        active: true,
      }
    );
  }

  // VIP Bottle Service Sparkler Fountain (InstancedMesh burst over all 3 VIP champagne bottles!)
  const SPARK_COUNT = 45;
  const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffdf7a,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
  sparkInst.visible = false;
  group.add(sparkInst);
  let bottleServiceTimer = 0;

  interactables.push({
    id: 'vip-bottle-service',
    label: 'Order VIP Bottle Service (Sparklers!)',
    position: new THREE.Vector3(11.25, 1.15, -0.75),
    radius: 2.8,
    onInteract: (ctx) => {
      bottleServiceTimer = 7.5;
      sparkInst.visible = true;
      ctx.playSfx('sparkler');
      ctx.triggerBottleService();
      ctx.giveDrink('Dom Velvet Magnum', 0xffd25a);
      ctx.showToast(
        'VIP Bottle Service: Sparklers lit across every VIP table — the whole lounge cheers!',
        4800
      );
    },
  });

  // Warm Purple/Gold Uplight Sconces along East VIP Wall (tucked cleanly under y = 3.04 Mezzanine slab)
  const sconceHousingGeo = new THREE.BoxGeometry(0.14, 1.55, 0.22);
  const sconceGlowGeo = new THREE.BoxGeometry(0.05, 1.44, 0.1);
  for (const sz of [-5.4, -2.32, 0.82, 3.15]) {
    const sconceHousing = new THREE.Mesh(sconceHousingGeo, darkMetalMat);
    sconceHousing.position.set(13.88, 2.05, sz);
    group.add(sconceHousing);

    const sconceGlow = new THREE.Mesh(sconceGlowGeo, goldVipMat);
    sconceGlow.position.set(13.8, 2.05, sz);
    group.add(sconceGlow);
  }

  // Subtle localized warm VIP booth fill so tufted leather booths read warmly under Mezzanine
  const vipBoothLight = new THREE.PointLight(0xffb88c, 10, 11, 1.5);
  vipBoothLight.position.set(11.4, 2.65, -1.2);
  group.add(vipBoothLight);

  let vestLightActive = true;
  let mainLightsActive = true;

  const setVestibuleLightActive = (active: boolean): void => {
    vestLightActive = active;
    vestLight.visible = active;
    if (!active) vestLight.intensity = 0;
  };

  const setMainLightsActive = (active: boolean): void => {
    mainLightsActive = active;
    vipBoothLight.visible = active;
    vipBoothLight.intensity = active ? 10 : 0;
  };

  const update = (dt: number, audio: AudioReactiveState, elapsed: number): void => {
    const beatBoost = audio.bass * 0.25 + (audio.isDrop ? 0.18 : 0);
    for (const entry of coveNeonMats) {
      const wave = Math.sin(elapsed * 2.1 + entry.hueShift) * 0.06;
      entry.mat.emissiveIntensity = entry.base + beatBoost + wave;
    }
    if (vestLightActive) {
      vestLight.intensity = 7.5 + audio.bass * 2.0;
    }

    if (bottleServiceTimer > 0) {
      bottleServiceTimer = Math.max(0, bottleServiceTimer - dt);
      const fade = Math.min(1, bottleServiceTimer / 1.2);
      sparkMat.opacity = fade * 0.95;
      iceBucketMat.emissiveIntensity = 0.75 + fade * 1.4;
      if (mainLightsActive) {
        vipBoothLight.intensity = 10 + fade * (6 + Math.sin(elapsed * 26) * 2.5);
      }

      for (let i = 0; i < SPARK_COUNT; i++) {
        const boothIdx = i % 3;
        const bz = boothZs[boothIdx];
        const phase = (elapsed * 2.8 + i * 0.37) % 1.0;
        const angle = i * 2.39996 + elapsed * 3.2;
        const r = phase * (0.32 + (i % 4) * 0.08);
        const y = 1.32 + phase * 0.72 - phase * phase * 0.45;
        dummy.position.set(11.18 + Math.cos(angle) * r, y, bz + 0.08 + Math.sin(angle) * r);
        dummy.rotation.set(elapsed * 5 + i, elapsed * 4, i);
        const s = (1 - phase * 0.75) * fade * (0.7 + Math.sin(elapsed * 22 + i) * 0.35);
        dummy.scale.setScalar(Math.max(0.001, s));
        dummy.updateMatrix();
        sparkInst.setMatrixAt(i, dummy.matrix);
      }
      sparkInst.instanceMatrix.needsUpdate = true;

      if (bottleServiceTimer === 0) {
        sparkInst.visible = false;
        iceBucketMat.emissiveIntensity = 0.75;
        if (mainLightsActive) vipBoothLight.intensity = 10;
      }
    }
  };

  return {
    group,
    colliders,
    interactables,
    setCoatChecked,
    setVestibuleLightActive,
    setMainLightsActive,
    update,
  };
}
