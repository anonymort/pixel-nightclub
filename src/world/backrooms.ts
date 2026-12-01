import * as THREE from 'three';
import type { AABB, AudioReactiveState, Interactable, TextureLibrary } from '../types';
import type { SharedWorldResources } from './sharedMaterials';

export interface BackroomsBuildResult {
  group: THREE.Group;
  colliders: AABB[];
  interactables: Interactable[];
  setGreenRoomActive: (visible: boolean) => void;
  setRestroomsActive: (visible: boolean) => void;
  update: (dt: number, audio: AudioReactiveState, elapsed: number) => void;
}

const GLOWSTICK_PALETTE: Array<{ name: string; hex: number }> = [
  { name: 'Electric Cyan', hex: 0x00f5ff },
  { name: 'Hot Magenta', hex: 0xff2ad6 },
  { name: 'Acid Lime', hex: 0x39ff14 },
  { name: 'Ultraviolet', hex: 0xb642ff },
  { name: 'Solar Gold', hex: 0xffc824 },
];

export function buildBackrooms(
  scene: THREE.Scene,
  textures: TextureLibrary,
  shared: SharedWorldResources
): BackroomsBuildResult {
  const tileTexture = shared.getTiledTexture;
  const group = new THREE.Group();
  group.name = 'club-backrooms';
  scene.add(group);

  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];
  const dummy = new THREE.Object3D();

  // Shared PBR Materials (cleanly readable albedo so back rooms & restrooms never look dark!)
  const hardwoodFloorMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.wood, 5, 5),
    color: 0x5c3e2e,
    roughness: 0.34,
    metalness: 0.08,
  });
  const slateFloorMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 5, 5),
    color: 0x353c4f,
    roughness: 0.24,
    metalness: 0.16,
  });
  const warmBrickWallMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.brick, 4, 2),
    bumpMap: tileTexture(textures.brickBump, 4, 2),
    bumpScale: 0.04,
    color: 0x503d4c,
    roughness: 0.78,
    metalness: 0.06,
  });
  const restroomTileWallMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.concrete, 6, 3),
    color: 0x343d52,
    roughness: 0.32,
    metalness: 0.12,
  });
  const darkCeilingMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.acousticPanel, 4, 4),
    color: 0x201f2e,
    roughness: 0.86,
    metalness: 0.05,
  });
  const leatherSofaMat = shared.materials.leather;
  const rugMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.velvet, 3, 4),
    color: 0x3e102e,
    roughness: 0.9,
    metalness: 0.03,
  });
  const walnutMat = shared.materials.walnut;
  const darkMetalMat = shared.materials.darkMetal;
  const chromeMat = shared.materials.chrome;
  const brassMat = shared.materials.brass;
  const mirrorMat = shared.materials.mirror;
  const porcelainMat = shared.materials.porcelain;

  // Balanced Emissive Neon & Lighting Accents (crisp color without whiteout glare)
  const warmBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe6bd,
    emissive: new THREE.Color(0xffbd66),
    emissiveIntensity: 1.15,
    roughness: 0.18,
  });
  const cyanNeonMat = new THREE.MeshStandardMaterial({
    color: 0x42f6ff,
    emissive: new THREE.Color(0x00dcee),
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const magentaNeonMat = new THREE.MeshStandardMaterial({
    color: 0xff44e2,
    emissive: new THREE.Color(0xff1fd6),
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const violetNeonMat = new THREE.MeshStandardMaterial({
    color: 0xc055ff,
    emissive: new THREE.Color(0x9a2cff),
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  const addRoomSign = (
    parent: THREE.Object3D,
    text: string,
    color: string,
    x: number,
    y: number,
    z: number,
    rotY: number,
    width: number,
    height: number
  ): void => {
    const tex = textures.signTexture(text, color, '#0a0414', 512, 160);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.0,
      roughness: 0.24,
    });
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, height + 0.08, 0.07), darkMetalMat);
    holder.add(frame);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    face.position.z = 0.04;
    holder.add(face);
    parent.add(holder);
  };

  // =========================================================================
  // 1. BACKSTAGE GREEN ROOM & ARTIST LOUNGE (x = +14.0..+22.0, z = -16.5..-7.5, y = 3.5)
  // =========================================================================
  const gr = new THREE.Group();
  gr.name = 'backstage-green-room';
  group.add(gr);

  let grWarmLight!: THREE.PointLight;
  let grAccentLight!: THREE.PointLight;

  {

    // Floor & Ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 9.4), hardwoodFloorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(18.0, 0, -12.0);
    floor.receiveShadow = true;
    gr.add(floor);

    const rug = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.015, 4.6), rugMat);
    rug.position.set(19.3, 0.008, -12.0);
    gr.add(rug);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.24, 9.5), darkCeilingMat);
    ceiling.position.set(18.0, 3.62, -12.0);
    gr.add(ceiling);

    // Perimeter Walls (x = +22.0 east, z = -16.5 north, z = -7.5 south, plus west seal z = -16.5..-16.0)
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.7, 9.4), warmBrickWallMat);
    eastWall.position.set(22.14, 1.85, -12.0);
    gr.add(eastWall);

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.7, 0.32), warmBrickWallMat);
    northWall.position.set(18.0, 1.85, -16.64);
    gr.add(northWall);

    const southWall = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.7, 0.32), warmBrickWallMat);
    southWall.position.set(18.0, 1.85, -7.36);
    gr.add(southWall);

    // Seal tiny gap at x = 14.15 between main hall north wall (-16.0) and green room north wall (-16.5)
    const westNorthSeal = new THREE.Mesh(new THREE.BoxGeometry(0.36, 3.7, 0.7), warmBrickWallMat);
    westNorthSeal.position.set(14.15, 1.85, -16.25);
    gr.add(westNorthSeal);

    // Overhead steel cable tray & track lighting rails
    const cableTray = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.08, 0.45), darkMetalMat);
    cableTray.position.set(18.0, 3.28, -10.5);
    gr.add(cableTray);

    const trackBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 6.2), darkMetalMat);
    trackBar.position.set(18.8, 3.42, -12.0);
    gr.add(trackBar);
    for (const tz of [-14.2, -12.0, -9.8]) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 10), darkMetalMat);
      can.position.set(18.8, 3.3, tz);
      can.rotation.z = -0.35;
      gr.add(can);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.065, 10), warmBulbMat);
      lens.position.set(18.87, 3.22, tz);
      lens.rotation.y = Math.PI / 2;
      gr.add(lens);
    }

    // Ceiling perimeter neon cove strips
    const grCoveEast = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 8.6), magentaNeonMat);
    grCoveEast.position.set(21.94, 3.38, -12.0);
    gr.add(grCoveEast);
    const grCoveSouth = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.05, 0.05), cyanNeonMat);
    grCoveSouth.position.set(18.0, 3.38, -7.54);
    gr.add(grCoveSouth);

    // Plush Tufted Artist Sofa against East Wall (x = 20.1..21.7, z = -12.0)
    // Backstage Producer NPC sits cleanly at (20.1, 0, -12.0) facing -X!
    const sofaGroup = new THREE.Group();
    sofaGroup.position.set(20.9, 0, -12.0);

    const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.42, 3.3), leatherSofaMat);
    sofaSeat.position.set(-0.22, 0.22, 0);
    sofaGroup.add(sofaSeat);

    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.05, 3.42), leatherSofaMat);
    sofaBack.position.set(0.55, 0.54, 0);
    sofaGroup.add(sofaBack);

    const sofaTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 3.38), brassMat);
    sofaTrim.position.set(0.34, 1.06, 0);
    sofaGroup.add(sofaTrim);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.68, 0.34), leatherSofaMat);
      arm.position.set(-0.08, 0.34, side * 1.56);
      sofaGroup.add(arm);
    }
    gr.add(sofaGroup);

    // Low Rider Table (x = 18.6, z = -12.0, top y = 0.50)
    const riderTable = new THREE.Group();
    riderTable.position.set(18.6, 0, -12.0);

    const rTop = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 1.82), walnutMat);
    rTop.position.y = 0.48;
    riderTable.add(rTop);
    const rRim = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.025, 1.84), brassMat);
    rRim.position.y = 0.45;
    riderTable.add(rRim);
    for (const [lx, lz] of [
      [-0.36, -0.78],
      [0.36, -0.78],
      [-0.36, 0.78],
      [0.36, 0.78],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.45, 8), brassMat);
      leg.position.set(lx, 0.225, lz);
      riderTable.add(leg);
    }

    // Champagne Ice Bucket, Bottle & Flutes
    const iceBucketMat = new THREE.MeshStandardMaterial({
      color: 0xdff5ff,
      emissive: new THREE.Color(0x52c4ff),
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.25,
    });
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.22, 14), iceBucketMat);
    bucket.position.set(0.05, 0.62, -0.45);
    riderTable.add(bucket);
    const champBottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.04, 0.3, 10),
      new THREE.MeshStandardMaterial({ color: 0x164a24, roughness: 0.16, metalness: 0.4 })
    );
    champBottle.position.set(0.05, 0.76, -0.45);
    champBottle.rotation.z = 0.2;
    riderTable.add(champBottle);

    // Fruit Bowl on Rider Table
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.09, 0.08, 16), porcelainMat);
    bowl.position.set(-0.08, 0.55, 0.45);
    riderTable.add(bowl);
    const fruitColors = [0xff8c1a, 0x3ad62d, 0xffd22e, 0xd8284e];
    for (let f = 0; f < 4; f++) {
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 10, 8),
        new THREE.MeshStandardMaterial({ color: fruitColors[f], roughness: 0.4 })
      );
      const ang = (f / 4) * Math.PI * 2;
      fruit.position.set(-0.08 + Math.cos(ang) * 0.06, 0.6, 0.45 + Math.sin(ang) * 0.06);
      riderTable.add(fruit);
    }

    // Glowing Backstage Artist Pass Lanyard resting on center of Rider Table!
    const passGroup = new THREE.Group();
    passGroup.position.set(0.06, 0.525, 0.02);
    const passCard = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.012, 0.17),
      new THREE.MeshStandardMaterial({
        color: 0xff46df,
        emissive: new THREE.Color(0xff1ed6),
        emissiveIntensity: 1.85,
        roughness: 0.2,
      })
    );
    passGroup.add(passCard);
    const passStripe = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.014, 0.032), brassMat);
    passStripe.position.z = -0.05;
    passGroup.add(passStripe);
    const lanyardLoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.008, 8, 18).rotateX(Math.PI / 2),
      brassMat
    );
    lanyardLoop.position.set(-0.08, 0.004, -0.11);
    passGroup.add(lanyardLoop);
    riderTable.add(passGroup);
    gr.add(riderTable);

    // Hollywood Vanity Mirror Station along North Wall (x = 16.8..20.2, z = -16.05)
    const vanityDesk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.72), walnutMat);
    vanityDesk.position.set(18.5, 0.76, -16.05);
    gr.add(vanityDesk);
    for (const vx of [17.0, 20.0]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.74, 0.64), darkMetalMat);
      leg.position.set(vx, 0.37, -16.05);
      gr.add(leg);
    }
    // Mirror + Frame
    const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.38, 0.09), darkMetalMat);
    mirrorFrame.position.set(18.5, 1.62, -16.42);
    gr.add(mirrorFrame);
    const vanityMirror = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 1.12), mirrorMat);
    vanityMirror.position.set(18.5, 1.62, -16.36);
    gr.add(vanityMirror);

    // 14 Instanced Glowing Hollywood Marquee Vanity Bulbs around Mirror!
    const bulbPositions: Array<[number, number]> = [
      // Top row (6)
      [17.22, 2.24],
      [17.73, 2.24],
      [18.24, 2.24],
      [18.76, 2.24],
      [19.27, 2.24],
      [19.78, 2.24],
      // Left side (4)
      [17.16, 1.96],
      [17.16, 1.68],
      [17.16, 1.4],
      [17.16, 1.12],
      // Right side (4)
      [19.84, 1.96],
      [19.84, 1.68],
      [19.84, 1.4],
      [19.84, 1.12],
    ];
    const bulbGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const bulbInst = new THREE.InstancedMesh(bulbGeo, warmBulbMat, bulbPositions.length);
    for (let i = 0; i < bulbPositions.length; i++) {
      dummy.position.set(bulbPositions[i][0], bulbPositions[i][1], -16.34);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    }
    bulbInst.instanceMatrix.needsUpdate = true;
    gr.add(bulbInst);

    // Vanity Stool tucked off-center
    const vStoolBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.44, 14), brassMat);
    vStoolBase.position.set(19.35, 0.22, -15.22);
    gr.add(vStoolBase);
    const vStoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 16), leatherSofaMat);
    vStoolSeat.position.set(19.35, 0.48, -15.22);
    gr.add(vStoolSeat);

    // Gleaming Neon Club Shades resting on Vanity Desk (x = 17.8, y = 0.81, z = -15.85)!
    const shadesGroup = new THREE.Group();
    shadesGroup.position.set(17.8, 0.82, -15.85);
    shadesGroup.rotation.y = 0.25;
    const shadeLensMat = new THREE.MeshStandardMaterial({
      color: 0x00f5ff,
      emissive: new THREE.Color(0x00d8ff),
      emissiveIntensity: 1.5,
      roughness: 0.08,
      metalness: 0.9,
    });
    for (const sx of [-0.045, 0.045]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.042, 0.012), shadeLensMat);
      lens.position.set(sx, 0.02, 0.04);
      shadesGroup.add(lens);
      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.14), darkMetalMat);
      temple.position.set(sx < 0 ? -0.08 : 0.08, 0.022, -0.03);
      shadesGroup.add(temple);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.014), brassMat);
    bridge.position.set(0, 0.028, 0.04);
    shadesGroup.add(bridge);
    gr.add(shadesGroup);

    // Touring Flight Cases stacked in North-West Corner (clear of Stage Tech at (16.0, 0, -14.2)!)
    const addFlightCase = (x: number, y: number, z: number, w: number, h: number, d: number, rotY = 0): void => {
      const c = new THREE.Group();
      c.position.set(x, y + h * 0.5, z);
      c.rotation.y = rotY;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkMetalMat);
      c.add(body);
      const trimTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.04, d + 0.03), chromeMat);
      trimTop.position.y = h * 0.5 - 0.02;
      c.add(trimTop);
      const trimBot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.04, d + 0.03), chromeMat);
      trimBot.position.y = -h * 0.5 + 0.02;
      c.add(trimBot);
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.015), magentaNeonMat);
      tape.position.set(0, 0.06, d * 0.5 + 0.008);
      c.add(tape);
      gr.add(c);
    };
    addFlightCase(14.95, 0, -15.6, 0.92, 0.68, 0.72, 0.08);
    addFlightCase(14.95, 0.68, -15.6, 0.74, 0.42, 0.58, -0.14);

    // Coiled Black XLR Cables on floor near Flight Cases
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x101116, roughness: 0.7 });
    for (let c = 0; c < 3; c++) {
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(0.18 + c * 0.035, 0.014, 8, 20).rotateX(Math.PI / 2),
        cableMat
      );
      coil.position.set(15.65, 0.018 + c * 0.022, -15.85);
      gr.add(coil);
    }

    // 3 Framed Gold & Platinum Vinyl Records on East Wall above Artist Sofa
    const recordSpecs: Array<{ z: number; metalColor: number }> = [
      { z: -13.4, metalColor: 0xe6c15a },
      { z: -12.0, metalColor: 0xdce4f0 },
      { z: -10.6, metalColor: 0xe6c15a },
    ];
    for (const rec of recordSpecs) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.76, 0.76), darkMetalMat);
      frame.position.set(21.94, 2.08, rec.z);
      gr.add(frame);

      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.26, 0.02, 24).rotateZ(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: rec.metalColor, roughness: 0.16, metalness: 0.94 })
      );
      disc.position.set(21.89, 2.08, rec.z);
      gr.add(disc);

      const label = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.025, 16).rotateZ(Math.PI / 2),
        magentaNeonMat
      );
      label.position.set(21.885, 2.08, rec.z);
      gr.add(label);
    }

    // Rolling Wardrobe Coat Rack with Metallic DJ Jackets (south-east corner x = 20.6, z = -8.4)
    const rackBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.45), chromeMat);
    rackBase.position.set(20.6, 0.06, -8.35);
    gr.add(rackBase);
    for (const rx of [20.0, 21.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 8), chromeMat);
      post.position.set(rx, 0.92, -8.35);
      gr.add(post);
    }
    const topBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 1.28, 8).rotateZ(Math.PI / 2),
      chromeMat
    );
    topBar.position.set(20.6, 1.76, -8.35);
    gr.add(topBar);
    const jacketColors = [0xc8d4ec, 0x9c1878, 0x1b1e2c, 0xd8a842];
    for (let j = 0; j < jacketColors.length; j++) {
      const jacket = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.82, 0.36),
        new THREE.MeshStandardMaterial({
          color: jacketColors[j],
          roughness: 0.26,
          metalness: 0.72,
        })
      );
      jacket.position.set(20.22 + j * 0.25, 1.28, -8.35);
      gr.add(jacket);
    }

    // Compact Backstage Mini-Fridge with Illuminated Glass Door (south-west corner x = 15.2, z = -8.15)
    const fridgeBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.95, 0.62), darkMetalMat);
    fridgeBody.position.set(15.2, 0.475, -8.12);
    gr.add(fridgeBody);
    const fridgeGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.78),
      new THREE.MeshStandardMaterial({
        color: 0xaef4ff,
        emissive: new THREE.Color(0x28c8ff),
        emissiveIntensity: 0.75,
        roughness: 0.12,
      })
    );
    fridgeGlow.position.set(15.2, 0.48, -8.44);
    fridgeGlow.rotation.y = Math.PI;
    gr.add(fridgeGlow);

    // Glowing "GREEN ROOM" & "ON AIR" Neon Signs
    addRoomSign(gr, 'GREEN ROOM', '#ffb84d', 18.0, 2.48, -7.56, Math.PI, 2.2, 0.52);
    addRoomSign(gr, 'ON AIR', '#ff2a4d', 14.34, 2.86, -10.5, Math.PI / 2, 1.35, 0.38);

    // Warm Readable Backstage Lights (finite distance, zero shadows -> 60fps!)
    grWarmLight = new THREE.PointLight(0xffd29a, 22, 15, 1.38);
    grWarmLight.position.set(18.8, 3.08, -12.8);
    gr.add(grWarmLight);

    grAccentLight = new THREE.PointLight(0xff6ae0, 14, 13, 1.45);
    grAccentLight.position.set(16.0, 2.95, -10.2);
    gr.add(grAccentLight);

    // Backstage Colliders (sealed perimeter + furniture + vanity stool)
    colliders.push(
      { id: 'gr-east', minX: 21.85, maxX: 22.35, minZ: -16.7, maxZ: -7.3, active: true },
      { id: 'gr-north', minX: 14.0, maxX: 22.35, minZ: -16.8, maxZ: -16.3, active: true },
      { id: 'gr-south', minX: 14.0, maxX: 22.35, minZ: -7.65, maxZ: -7.15, active: true },
      { id: 'gr-sofa', minX: 20.05, maxX: 21.85, minZ: -13.75, maxZ: -10.25, active: true },
      { id: 'gr-rider-table', minX: 18.14, maxX: 19.06, minZ: -12.94, maxZ: -11.06, active: true },
      { id: 'gr-vanity', minX: 16.85, maxX: 20.15, minZ: -16.45, maxZ: -15.65, active: true },
      { id: 'gr-vanity-stool', minX: 19.08, maxX: 19.62, minZ: -15.49, maxZ: -14.95, minY: 0, maxY: 1.2, active: true },
      { id: 'gr-flight-cases', minX: 14.42, maxX: 15.48, minZ: -16.05, maxZ: -15.18, active: true },
      { id: 'gr-coat-rack', minX: 19.9, maxX: 21.3, minZ: -8.62, maxZ: -8.08, active: true },
      { id: 'gr-fridge', minX: 14.84, maxX: 15.56, minZ: -8.46, maxZ: -7.76, active: true }
    );

    // Backstage Interactables
    let passTaken = false;
    interactables.push({
      id: 'pickup-backstage-pass',
      label: 'Take Backstage Artist Pass',
      position: new THREE.Vector3(18.6, 0.72, -12.0),
      radius: 2.5,
      getLabel: () => (passTaken ? 'Adjust Backstage Artist Pass' : 'Take Backstage Artist Pass'),
      onInteract: (ctx) => {
        passTaken = true;
        passGroup.visible = false;
        ctx.giveAccessory('backstage-pass');
        ctx.showToast(
          'Equipped Backstage Artist Pass lanyard — paparazzi & DJ booth controls unlocked!',
          4200
        );
      },
    });

    let shadesTaken = false;
    interactables.push({
      id: 'pickup-shades',
      label: 'Put On Neon Club Shades',
      position: new THREE.Vector3(17.8, 0.95, -15.7),
      radius: 2.5,
      getLabel: () => (shadesTaken ? 'Toggle Neon Shades Visor' : 'Put On Neon Club Shades'),
      onInteract: (ctx) => {
        if (!shadesTaken) {
          shadesTaken = true;
          shadesGroup.visible = false;
          ctx.giveAccessory('shades');
          const visorOn = ctx.toggleShadesVisor();
          ctx.showToast(
            visorOn
              ? 'Equipped Neon Club Shades — cyber visor tint engaged!'
              : 'Equipped Neon Club Shades — instant after-hours icon.',
            4200
          );
        } else {
          const visorOn = ctx.toggleShadesVisor();
          ctx.showToast(
            visorOn ? 'Neon Club Shades: Visor tint ON.' : 'Neon Club Shades: Visor tint OFF.',
            3200
          );
        }
      },
    });

    const COSTUME_LABELS: Record<string, string> = {
      'midnight-tux': 'Midnight Tuxedo',
      'cyber-rave': 'Cyber Rave Fit',
      'velvet-glamour': 'Velvet Glamour',
      'street-icon': 'Street Icon',
      'after-hours-gold': 'After-Hours Gold',
    };
    interactables.push(
      {
        id: 'backstage-wardrobe',
        label: 'Swap Outfit at Rolling Wardrobe',
        position: new THREE.Vector3(20.6, 1.35, -8.35),
        radius: 2.5,
        onInteract: (ctx) => {
          const next = ctx.cycleCostume();
          const label = COSTUME_LABELS[next] ?? next;
          ctx.showToast(
            `Backstage Wardrobe: Changed into "${label}" — ready for the cameras!`,
            4200
          );
        },
      },
      {
        id: 'backstage-fridge',
        label: 'Grab Cold Water from Mini-Fridge',
        position: new THREE.Vector3(15.2, 0.85, -8.15),
        radius: 2.4,
        onInteract: (ctx) => {
          ctx.soberUp(1.0);
          ctx.playSfx('water');
          ctx.showToast(
            'Backstage Mini-Fridge: Ice-cold mineral water — feeling refreshed! (-1.0 drink)',
            4200
          );
        },
      }
    );
  }

  // =========================================================================
  // 2. OVERHAULED NEON CLUB RESTROOMS (x = -21.0..-14.0, z = -14.5..-7.0, y = 3.4)
  //    Bright crisp vanity lighting, 3 detailed stalls w/ porcelain toilets & working doors,
  //    interactive sink & chrome hand dryer, Touch-Up bench!
  // =========================================================================
  interface StallDoorState {
    pivot: THREE.Object3D;
    collider: AABB;
    isOpen: boolean;
    openness: number;
  }
  const stallDoors: StallDoorState[] = [];

  const rr = new THREE.Group();
  rr.name = 'neon-restrooms';
  group.add(rr);

  let rrMirrorLight!: THREE.PointLight;
  let rrStallLight!: THREE.PointLight;

  {

    // Floor & Ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 7.9), slateFloorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(-17.5, 0, -10.75);
    floor.receiveShadow = true;
    rr.add(floor);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.24, 8.0), darkCeilingMat);
    ceiling.position.set(-17.5, 3.52, -10.75);
    rr.add(ceiling);

    // 2 Recessed Frosted LED Ceiling Light Panels (crisp clean restroom illumination)
    const ceilingPanelMat = new THREE.MeshStandardMaterial({
      color: 0xeef8ff,
      emissive: new THREE.Color(0xd0eeff),
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    for (const lz of [-8.8, -12.2]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.72).rotateX(Math.PI / 2), ceilingPanelMat);
      panel.position.set(-17.2, 3.38, lz);
      rr.add(panel);
    }

    // Perimeter Walls (x = -21.0 west, z = -14.5 north, z = -7.0 south)
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 7.9), restroomTileWallMat);
    westWall.position.set(-21.14, 1.8, -10.75);
    rr.add(westWall);

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3.6, 0.32), restroomTileWallMat);
    northWall.position.set(-17.5, 1.8, -14.64);
    rr.add(northWall);

    // South wall trimmed strictly to z in [-7.02, -6.90] so zero overlap with Arcade northWall ([-6.90, -6.78])!
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3.6, 0.12), restroomTileWallMat);
    southWall.position.set(-17.5, 1.8, -6.96);
    rr.add(southWall);

    // Ceiling cyan/violet perimeter neon cove strips
    const rrCoveSouth = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.04, 0.04), cyanNeonMat);
    rrCoveSouth.position.set(-17.5, 3.3, -7.06);
    rr.add(rrCoveSouth);
    const rrCoveNorth = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.04, 0.04), violetNeonMat);
    rrCoveNorth.position.set(-17.5, 3.3, -14.42);
    rr.add(rrCoveNorth);

    // Upgraded Marble Vanity Counter & 3 Glossy Vessel Sinks along South Wall (z = -7.65..-7.04)
    // Leaves (-16.8, 0, -8.2) Restroom Clubber & (-15.5, 0, -8.3) Attendant 100% open!
    const vanityMarbleMat = new THREE.MeshStandardMaterial({
      map: tileTexture(textures.concrete, 3, 1),
      color: 0xd0d6e2,
      roughness: 0.16,
      metalness: 0.12,
    });
    const vanitySlab = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 0.62), vanityMarbleMat);
    vanitySlab.position.set(-17.3, 0.84, -7.35);
    rr.add(vanitySlab);
    const vanityUnderGlow = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.028, 0.028), cyanNeonMat);
    vanityUnderGlow.position.set(-17.3, 0.77, -7.65);
    rr.add(vanityUnderGlow);

    const sinkXs = [-18.5, -17.3, -16.1];
    const basinGeo = new THREE.CylinderGeometry(0.24, 0.16, 0.16, 18);
    const drainGeo = new THREE.CylinderGeometry(0.2, 0.13, 0.15, 18);
    const spoutBaseGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.24, 8);
    const spoutArmGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8).rotateX(Math.PI / 2);
    const soapGeo = new THREE.CylinderGeometry(0.035, 0.038, 0.14, 10);
    const soapMat = new THREE.MeshStandardMaterial({ color: 0xe69f38, roughness: 0.25, metalness: 0.2 });
    for (const sx of sinkXs) {
      const basin = new THREE.Mesh(basinGeo, porcelainMat);
      basin.position.set(sx, 0.96, -7.34);
      rr.add(basin);
      const innerDrain = new THREE.Mesh(drainGeo, slateFloorMat);
      innerDrain.position.set(sx, 0.975, -7.34);
      rr.add(innerDrain);

      // Arched chrome faucet
      const spoutBase = new THREE.Mesh(spoutBaseGeo, chromeMat);
      spoutBase.position.set(sx, 1.02, -7.12);
      rr.add(spoutBase);
      const spoutArm = new THREE.Mesh(spoutArmGeo, chromeMat);
      spoutArm.position.set(sx, 1.13, -7.2);
      rr.add(spoutArm);

      // Soap dispenser bottle
      const soap = new THREE.Mesh(soapGeo, soapMat);
      soap.position.set(sx + 0.3, 0.97, -7.24);
      rr.add(soap);
    }

    // Backlit Framed Vanity Mirror Wall (soft balanced backlight)
    const mirrorBackGlow = new THREE.Mesh(new THREE.BoxGeometry(4.64, 1.34, 0.035), cyanNeonMat);
    mirrorBackGlow.position.set(-17.3, 1.72, -7.05);
    rr.add(mirrorBackGlow);
    const rrMirror = new THREE.Mesh(new THREE.BoxGeometry(4.46, 1.18, 0.05), mirrorMat);
    rrMirror.position.set(-17.3, 1.72, -7.09);
    rr.add(rrMirror);

    // Interactive Chrome Wall Hand Dryer on East Wall (-14.3, 1.35, -7.8) + Trash Bin
    const dryer = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.28), chromeMat);
    dryer.position.set(-14.34, 1.35, -7.8);
    rr.add(dryer);
    const dryerNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.06, 12), darkMetalMat);
    dryerNozzle.position.set(-14.34, 1.16, -7.8);
    rr.add(dryerNozzle);

    const trashBin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.56, 14), chromeMat);
    trashBin.position.set(-14.68, 0.28, -7.38);
    rr.add(trashBin);

    // 3 Detailed Working Stalls along West Wall (x = -20.85..-19.1, z = -14.1..-8.7)
    // Shared toilet geometries + per-toilet colliders + flush Easter egg!
    const stallDividerZs = [-14.1, -12.3, -10.5, -8.7];
    const dividerGeo = new THREE.BoxGeometry(1.82, 2.08, 0.07);
    for (const sz of stallDividerZs) {
      const divider = new THREE.Mesh(dividerGeo, darkMetalMat);
      divider.position.set(-20.02, 1.24, sz);
      rr.add(divider);
      colliders.push({
        id: `rr-stall-div-${sz}`,
        minX: -21.0,
        maxX: -19.08,
        minZ: sz - 0.06,
        maxZ: sz + 0.06,
        minY: 0,
        maxY: 2.4,
        active: true,
      });
    }

    const toiletFootGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.24, 14);
    const toiletBowlGeo = new THREE.CylinderGeometry(0.22, 0.15, 0.22, 18);
    const toiletSeatGeo = new THREE.TorusGeometry(0.17, 0.032, 10, 18).rotateX(Math.PI / 2);
    const toiletTankGeo = new THREE.BoxGeometry(0.24, 0.44, 0.44);
    const toiletLidGeo = new THREE.BoxGeometry(0.26, 0.04, 0.46);
    const toiletLeverGeo = new THREE.BoxGeometry(0.03, 0.025, 0.09);
    const tpBarGeo = new THREE.BoxGeometry(0.14, 0.04, 0.05);
    const tpRollGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.11, 14).rotateZ(Math.PI / 2);

    const addPorcelainToilet = (id: number, tz: number): void => {
      const toilet = new THREE.Group();
      toilet.position.set(-20.48, 0, tz);

      const foot = new THREE.Mesh(toiletFootGeo, porcelainMat);
      foot.position.set(0.06, 0.12, 0);
      toilet.add(foot);
      const bowl = new THREE.Mesh(toiletBowlGeo, porcelainMat);
      bowl.scale.set(1.22, 1, 0.92);
      bowl.position.set(0.1, 0.34, 0);
      toilet.add(bowl);
      const seatRing = new THREE.Mesh(toiletSeatGeo, porcelainMat);
      seatRing.scale.set(1.18, 1, 0.9);
      seatRing.position.set(0.1, 0.455, 0);
      toilet.add(seatRing);

      const tank = new THREE.Mesh(toiletTankGeo, porcelainMat);
      tank.position.set(-0.22, 0.62, 0);
      toilet.add(tank);
      const tankLid = new THREE.Mesh(toiletLidGeo, porcelainMat);
      tankLid.position.set(-0.22, 0.85, 0);
      toilet.add(tankLid);
      const lever = new THREE.Mesh(toiletLeverGeo, chromeMat);
      lever.position.set(-0.1, 0.78, 0.18);
      toilet.add(lever);

      const tpBar = new THREE.Mesh(tpBarGeo, chromeMat);
      tpBar.position.set(0.32, 0.64, -0.82);
      toilet.add(tpBar);
      const tpRoll = new THREE.Mesh(tpRollGeo, porcelainMat);
      tpRoll.position.set(0.32, 0.62, -0.78);
      toilet.add(tpRoll);

      rr.add(toilet);

      colliders.push({
        id: `rr-toilet-${id}`,
        minX: -20.92,
        maxX: -20.08,
        minZ: tz - 0.28,
        maxZ: tz + 0.28,
        minY: 0,
        maxY: 1.15,
        active: true,
      });
    };

    const stallConfigs: Array<{ id: number; z: number; occupied: boolean }> = [
      { id: 1, z: -13.2, occupied: false },
      { id: 2, z: -11.4, occupied: false },
      { id: 3, z: -9.6, occupied: true },
    ];
    const transomGeo = new THREE.BoxGeometry(0.07, 0.14, 1.8);
    const stallLedGeo = new THREE.BoxGeometry(0.03, 0.055, 0.2);
    const stallDoorLeafGeo = new THREE.BoxGeometry(0.055, 1.98, 1.62);
    const stallHandleGeo = new THREE.BoxGeometry(0.06, 0.22, 0.03);

    let stall3KnockCount = 0;
    const stall3Lines = [
      'Stall #3: Occupied! Give me a sec!',
      'Stall #3: Hey, still occupied — there are two wide-open stalls right next to me!',
      'Stall #3: Seriously?! Stop knocking, the bass is rattling the lock!',
      'Stall #3: Do you mind? I am texting my situationship in peace!',
      'Stall #3: That is it — I am telling the VIP bouncer about you!',
    ];

    for (const st of stallConfigs) {
      addPorcelainToilet(st.id, st.z);

      // Overhead transom header + vacant/occupied LED
      const transom = new THREE.Mesh(transomGeo, darkMetalMat);
      transom.position.set(-19.12, 2.24, st.z);
      rr.add(transom);

      const ledHex = st.occupied ? 0xff2244 : 0x18ffb0;
      const ledMat = new THREE.MeshStandardMaterial({
        color: ledHex,
        emissive: new THREE.Color(ledHex),
        emissiveIntensity: 1.05,
        roughness: 0.22,
      });
      const led = new THREE.Mesh(stallLedGeo, ledMat);
      led.position.set(-19.07, 2.24, st.z);
      rr.add(led);

      // Hinged stall door pivoting cleanly at z = st.z - 0.82 (swings outward +X with +rotation.y!)
      const pivot = new THREE.Group();
      pivot.position.set(-19.12, 0, st.z - 0.82);
      rr.add(pivot);

      const doorLeaf = new THREE.Mesh(stallDoorLeafGeo, walnutMat);
      doorLeaf.position.set(0, 1.2, 0.82);
      pivot.add(doorLeaf);
      const handle = new THREE.Mesh(stallHandleGeo, chromeMat);
      handle.position.set(0.04, 1.08, 1.44);
      pivot.add(handle);

      const doorCollider: AABB = {
        id: `rr-stall-door-${st.id}`,
        minX: -19.22,
        maxX: -19.02,
        minZ: st.z - 0.85,
        maxZ: st.z + 0.85,
        minY: 0,
        maxY: 2.3,
        active: true,
      };
      colliders.push(doorCollider);

      if (!st.occupied) {
        const doorState: StallDoorState = {
          pivot,
          collider: doorCollider,
          isOpen: false,
          openness: 0,
        };
        stallDoors.push(doorState);

        interactables.push(
          {
            id: `stall-door-${st.id}`,
            label: `Open Stall #${st.id} Door`,
            position: new THREE.Vector3(-19.05, 1.2, st.z),
            radius: 2.1,
            getLabel: () => (doorState.isOpen ? `Close Stall #${st.id} Door` : `Open Stall #${st.id} Door`),
            onInteract: () => {
              doorState.isOpen = !doorState.isOpen;
            },
          },
          {
            id: `toilet-flush-${st.id}`,
            label: `Flush Stall #${st.id} Toilet`,
            position: new THREE.Vector3(-20.42, 0.88, st.z),
            radius: 1.85,
            onInteract: (ctx) => {
              ctx.playSfx('flush');
              ctx.showToast(
                `Stall #${st.id}: *WHOOOSH!* Industrial club plumbing working overtime.`,
                3600
              );
            },
          }
        );
      } else {
        interactables.push({
          id: 'stall-door-3',
          label: 'Knock on Stall #3 (Occupied)',
          position: new THREE.Vector3(-19.05, 1.2, st.z),
          radius: 2.0,
          onInteract: (ctx) => {
            ctx.showToast(stall3Lines[stall3KnockCount % stall3Lines.length], 4200);
            stall3KnockCount++;
          },
        });
      }
    }

    // Glowing "POWDER ROOM" Neon Sign + Stylish Velvet "TOUCH UP" Lounge Bench on North Wall
    addRoomSign(rr, 'POWDER ROOM', '#ff3de0', -17.1, 2.48, -14.42, 0, 2.3, 0.48);

    const touchUpBench = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.44, 0.56),
      new THREE.MeshStandardMaterial({
        map: tileTexture(textures.velvet, 2, 1),
        color: 0x7c1438,
        roughness: 0.78,
      })
    );
    touchUpBench.position.set(-17.1, 0.22, -14.08);
    rr.add(touchUpBench);

    // Framed Neon Wall Art beside bench
    const artTex = textures.signTexture('TOUCH UP', '#00f0ff', '#120822', 384, 160);
    const artPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.42),
      new THREE.MeshStandardMaterial({
        map: artTex,
        emissiveMap: artTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.95,
        roughness: 0.22,
      })
    );
    artPlane.position.set(-17.1, 1.48, -14.44);
    rr.add(artPlane);

    // Moody Potted Corner Palm Plant (north-east corner x = -14.95, z = -13.75)
    const planter = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.52, 14), darkMetalMat);
    planter.position.set(-14.95, 0.26, -13.75);
    rr.add(planter);
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x1e6b48,
      roughness: 0.52,
      metalness: 0.08,
    });
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.025), frondMat);
      frond.position.set(-14.95 + Math.cos(ang) * 0.22, 0.92, -13.75 + Math.sin(ang) * 0.22);
      frond.rotation.y = -ang;
      frond.rotation.z = -0.45;
      rr.add(frond);
    }

    // Crisp Bright Restroom Illumination (2 balanced non-shadow PointLights!)
    rrMirrorLight = new THREE.PointLight(0xe0f6ff, 22, 13, 1.35);
    rrMirrorLight.position.set(-17.2, 2.85, -8.6);
    rr.add(rrMirrorLight);

    rrStallLight = new THREE.PointLight(0xdcc0ff, 16, 12, 1.4);
    rrStallLight.position.set(-17.6, 2.95, -12.3);
    rr.add(rrStallLight);

    // Restroom Perimeter & Fixture Colliders
    colliders.push(
      { id: 'rr-west', minX: -21.35, maxX: -20.85, minZ: -14.7, maxZ: -6.8, minY: 0, maxY: 3.5, active: true },
      { id: 'rr-north', minX: -21.35, maxX: -14.0, minZ: -14.8, maxZ: -14.32, minY: 0, maxY: 3.5, active: true },
      { id: 'rr-south', minX: -21.35, maxX: -14.0, minZ: -7.15, maxZ: -6.7, minY: 0, maxY: 3.5, active: true },
      { id: 'rr-vanity', minX: -19.65, maxX: -14.95, minZ: -7.72, maxZ: -6.95, minY: 0, maxY: 2.0, active: true },
      { id: 'rr-bench', minX: -18.22, maxX: -15.98, minZ: -14.42, maxZ: -13.76, minY: 0, maxY: 1.5, active: true },
      { id: 'rr-planter', minX: -15.32, maxX: -14.58, minZ: -14.12, maxZ: -13.38, minY: 0, maxY: 1.8, active: true }
    );

    // Mirror & Sink Interactable: "freshen-up" (plays running water SFX + sobers up if >= 2 drinks!)
    let mirrorLineIdx = 0;
    const mirrorLines = [
      'Restroom Mirror: Looking sharp — ready to own the Velvet Pulse floor.',
      'Restroom Mirror: Cool splash of water — muffled bass still rumbling through the tile.',
      'Restroom Mirror: Neon vanity glow hits different in here. Vibe check 10/10.',
      'Restroom Mirror: Fit is crisp, lights are flashing — back to the dance floor!',
    ];
    interactables.push(
      {
        id: 'freshen-up',
        label: 'Freshen Up at Sink & Mirror',
        position: new THREE.Vector3(-17.3, 1.35, -7.7),
        radius: 2.5,
        onInteract: (ctx) => {
          ctx.playSfx('water');
          const intox = ctx.getIntoxication();
          if (intox.drinksConsumed >= 2.0) {
            ctx.soberUp(1.5);
            ctx.showToast(
              'Restroom Mirror: Splashed cold water on your face — head feels noticeably clearer! (-1.5 drinks)',
              4600
            );
            return;
          }
          ctx.showToast(mirrorLines[mirrorLineIdx % mirrorLines.length], 4600);
          mirrorLineIdx++;
        },
      },
      {
        id: 'hand-dryer',
        label: 'Use Hand Dryer',
        position: new THREE.Vector3(-14.3, 1.35, -7.8),
        radius: 2.3,
        onInteract: (ctx) => {
          ctx.playSfx('dryer');
          ctx.showToast(
            'Hand Dryer: WHOOOSH! Warm jet-air blast — hands dry in seconds.',
            4200
          );
        },
      }
    );
  }

  // =========================================================================
  // 3. GLOWING NEON GLOWSTICK BUCKET DISPENSER at (-3.2, 0, 5.25)
  //    Placed along south Main Hall wall west of entrance (100% clear of z = 1.25..4.05 corridor!)
  // =========================================================================
  const glowstickBowlMat = new THREE.MeshStandardMaterial({
    color: 0xd8f8ff,
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 0.75,
    roughness: 0.16,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
  });
  {
    const gsGroup = new THREE.Group();
    gsGroup.position.set(-3.2, 0, 5.25);

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.76, 16), darkMetalMat);
    pedestal.position.y = 0.38;
    gsGroup.add(pedestal);

    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.015, 8, 20).rotateX(Math.PI / 2),
      magentaNeonMat
    );
    pedRing.position.y = 0.75;
    gsGroup.add(pedRing);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.16, 0.24, 16), glowstickBowlMat);
    bowl.position.y = 0.88;
    gsGroup.add(bowl);

    // 18 vibrant neon glowsticks fanned out in the bowl (single InstancedMesh -> 1 draw call!)
    const stickGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.34, 8);
    const stickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    const stickInst = new THREE.InstancedMesh(stickGeo, stickMat, 18);
    const colorTmp = new THREE.Color();
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const ringR = i % 2 === 0 ? 0.1 : 0.05;
      const colHex = GLOWSTICK_PALETTE[i % GLOWSTICK_PALETTE.length].hex;
      dummy.position.set(Math.cos(ang) * ringR, 0.99, Math.sin(ang) * ringR);
      dummy.rotation.set(Math.sin(ang) * 0.42, ang, -Math.cos(ang) * 0.42);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stickInst.setMatrixAt(i, dummy.matrix);
      stickInst.setColorAt(i, colorTmp.setHex(colHex));
    }
    stickInst.instanceMatrix.needsUpdate = true;
    if (stickInst.instanceColor) stickInst.instanceColor.needsUpdate = true;
    gsGroup.add(stickInst);

    group.add(gsGroup);

    colliders.push({
      id: 'glowstick-dispenser',
      minX: -3.5,
      maxX: -2.9,
      minZ: 4.95,
      maxZ: 5.55,
      minY: 0,
      maxY: 2.0,
      active: true,
    });

    let gsIdx = 0;
    interactables.push({
      id: 'pickup-glowstick',
      label: 'Grab Neon Glowstick',
      position: new THREE.Vector3(-3.2, 0.95, 5.25),
      radius: 2.4,
      getLabel: () => `Grab ${GLOWSTICK_PALETTE[gsIdx].name} Glowstick`,
      onInteract: (ctx) => {
        const pick = GLOWSTICK_PALETTE[gsIdx];
        gsIdx = (gsIdx + 1) % GLOWSTICK_PALETTE.length;
        ctx.giveAccessory('glowstick', pick.hex);
        ctx.showToast(
          `Grabbed an ${pick.name} Glowstick — wave it on the dance floor!`,
          4000
        );
      },
    });
  }

  const setGreenRoomActive = (visible: boolean): void => {
    gr.visible = visible;
    grWarmLight.visible = visible;
    grWarmLight.intensity = visible ? 22 : 0;
    grAccentLight.visible = visible;
    grAccentLight.intensity = visible ? 14 : 0;
  };

  const setRestroomsActive = (visible: boolean): void => {
    rr.visible = visible;
    rrMirrorLight.visible = visible;
    rrMirrorLight.intensity = visible ? 22 : 0;
    rrStallLight.visible = visible;
    rrStallLight.intensity = visible ? 16 : 0;
  };

  const update = (dt: number, audio: AudioReactiveState, elapsed: number): void => {
    const pulse = audio.bass * 0.25 + Math.sin(elapsed * 2.3) * 0.06;
    cyanNeonMat.emissiveIntensity = 0.9 + pulse;
    magentaNeonMat.emissiveIntensity = 0.9 + pulse;
    violetNeonMat.emissiveIntensity = 0.85 + pulse;
    glowstickBowlMat.emissiveIntensity = 0.32 + audio.energy * 0.2;

    // Smoothly damp hinged restroom stall doors + live colliders
    const damp = 1 - Math.exp(-8.0 * Math.min(dt, 0.1));
    for (let i = 0; i < stallDoors.length; i++) {
      const sd = stallDoors[i];
      const target = sd.isOpen ? 1 : 0;
      sd.openness += (target - sd.openness) * damp;
      if (Math.abs(sd.openness - target) < 0.002) sd.openness = target;
      sd.pivot.rotation.y = sd.openness * 1.48;
      sd.collider.active = sd.openness < 0.55;
    }
  };

  return { group, colliders, interactables, setGreenRoomActive, setRestroomsActive, update };
}
