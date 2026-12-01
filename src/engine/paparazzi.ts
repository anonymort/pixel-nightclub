import * as THREE from 'three';
import type { CostumeId, PlayerLoadout, TextureLibrary } from '../types';

export interface PaparazziSnapshot {
  dataUrl: string;
  headline: string;
  caption: string;
  timestamp: string;
  mode?: 'paparazzi' | 'photobooth';
}

const HEADLINES = [
  'CAUGHT LEAVING VELVET PULSE!',
  'SPOTTED ON THE VELVET CARPET!',
  'AFTER-HOURS ROYALTY AT VELVET PULSE!',
  'PAPARAZZI EXCLUSIVE: LATE NIGHT EXIT!',
  'WHO OWNS THE NIGHT? VELVET PULSE VIP!',
];

const COSTUME_LABELS: Record<CostumeId, string> = {
  'midnight-tux': 'Midnight Tux',
  'cyber-rave': 'Cyber Rave',
  'velvet-glamour': 'Velvet Glamour',
  'street-icon': 'Street Icon',
  'after-hours-gold': 'After-Hours Gold',
};

// Fast linear-to-sRGB lookup table (mild filmic lift when reading from WebGLRenderTarget)
const SRGB_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const lin = i / 255;
  const lifted = Math.min(1, lin * 1.18);
  const srgb =
    lifted <= 0.0031308 ? lifted * 12.92 : 1.055 * Math.pow(lifted, 1 / 2.2) - 0.055;
  SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

export class PaparazziStudio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly rtWidth = 480;
  private readonly rtHeight = 460;
  private readonly pixelBuffer: Uint8Array;

  // Reusable 2D composition canvases (zero allocation per capture)
  private readonly photoCanvas: HTMLCanvasElement;
  private readonly photoCtx: CanvasRenderingContext2D;
  private readonly photoImgData: ImageData;
  private readonly cardCanvas: HTMLCanvasElement;
  private readonly cardCtx: CanvasRenderingContext2D;
  private readonly stripCanvas: HTMLCanvasElement;
  private readonly stripCtx: CanvasRenderingContext2D;

  // Toggleable studio backdrops
  private readonly paparazziBackdrop: THREE.Group;
  private readonly photoBoothBackdrop: THREE.Group;
  private readonly ownedTextures: THREE.Texture[] = [];

  // Dynamic avatar & costume parts
  private readonly avatarRoot: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly rightArmGroup: THREE.Group;
  private readonly leftArmGroup: THREE.Group;
  private readonly drinkGroup: THREE.Group;
  private readonly drinkLiquidMesh: THREE.Mesh;
  private readonly drinkLiquidMat: THREE.MeshStandardMaterial;
  private readonly drinkIce1: THREE.Mesh;
  private readonly drinkIce2: THREE.Mesh;
  private readonly glowstickGroup: THREE.Group;
  private readonly glowstickMat: THREE.MeshStandardMaterial;
  private readonly vipPassGroup: THREE.Group;
  private readonly backstagePassGroup: THREE.Group;
  private readonly shadesGroup: THREE.Group;
  private readonly overcoatGroup: THREE.Group;

  // Costume materials & toggleable accessories
  private readonly jacketMat: THREE.MeshStandardMaterial;
  private readonly lapelMat: THREE.MeshStandardMaterial;
  private readonly shirtMat: THREE.MeshStandardMaterial;
  private readonly pocketSqMat: THREE.MeshStandardMaterial;
  private readonly tieMesh: THREE.Mesh;
  private readonly neonTrimGroup: THREE.Group;
  private readonly goldChainGroup: THREE.Group;
  private readonly streetCapGroup: THREE.Group;
  private readonly glamourHairSides: THREE.Group;

  private headlineIdx = 0;

  constructor(renderer: THREE.WebGLRenderer, textures: TextureLibrary) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070512);
    this.scene.fog = new THREE.FogExp2(0x090516, 0.085);

    this.camera = new THREE.PerspectiveCamera(36, this.rtWidth / this.rtHeight, 0.1, 25);
    this.camera.position.set(0.08, 1.44, 2.38);
    this.camera.lookAt(0, 1.32, 0);

    this.renderTarget = new THREE.WebGLRenderTarget(this.rtWidth, this.rtHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    this.pixelBuffer = new Uint8Array(this.rtWidth * this.rtHeight * 4);

    // Preallocate reusable 2D canvases
    this.photoCanvas = document.createElement('canvas');
    this.photoCanvas.width = this.rtWidth;
    this.photoCanvas.height = this.rtHeight;
    this.photoCtx = this.photoCanvas.getContext('2d')!;
    this.photoImgData = this.photoCtx.createImageData(this.rtWidth, this.rtHeight);

    this.cardCanvas = document.createElement('canvas');
    this.cardCanvas.width = 540;
    this.cardCanvas.height = 660;
    this.cardCtx = this.cardCanvas.getContext('2d')!;

    this.stripCanvas = document.createElement('canvas');
    this.stripCanvas.width = 420;
    this.stripCanvas.height = 1120;
    this.stripCtx = this.stripCanvas.getContext('2d')!;

    // Dramatic red-carpet paparazzi studio lighting (clear face visibility + vibrant club rims)
    const hemi = new THREE.HemisphereLight(0xa090ff, 0x261536, 1.25);
    this.scene.add(hemi);

    const flashKey = new THREE.DirectionalLight(0xfff8f2, 2.7);
    flashKey.position.set(1.1, 2.4, 3.3);
    this.scene.add(flashKey);

    const rimMagenta = new THREE.PointLight(0xff2a9d, 5.0, 10, 1.5);
    rimMagenta.position.set(-1.6, 2.1, -0.4);
    this.scene.add(rimMagenta);

    const rimCyan = new THREE.PointLight(0x00e5ff, 4.5, 10, 1.5);
    rimCyan.position.set(1.7, 1.9, -0.3);
    this.scene.add(rimCyan);

    const warmBack = new THREE.PointLight(0xffaa55, 2.4, 8, 1.6);
    warmBack.position.set(0, 2.4, -1.6);
    this.scene.add(warmBack);

    this.paparazziBackdrop = this.buildBackdrop(textures);
    this.scene.add(this.paparazziBackdrop);

    this.photoBoothBackdrop = this.buildPhotoBoothBackdrop(textures);
    this.photoBoothBackdrop.visible = false;
    this.scene.add(this.photoBoothBackdrop);

    const built = this.buildPlayerAvatar();
    this.avatarRoot = built.root;
    this.headGroup = built.headGroup;
    this.rightArmGroup = built.rightArmGroup;
    this.leftArmGroup = built.leftArmGroup;
    this.drinkGroup = built.drinkGroup;
    this.drinkLiquidMesh = built.drinkLiquidMesh;
    this.drinkLiquidMat = built.drinkLiquidMat;
    this.drinkIce1 = built.drinkIce1;
    this.drinkIce2 = built.drinkIce2;
    this.glowstickGroup = built.glowstickGroup;
    this.glowstickMat = built.glowstickMat;
    this.vipPassGroup = built.vipPassGroup;
    this.backstagePassGroup = built.backstagePassGroup;
    this.shadesGroup = built.shadesGroup;
    this.overcoatGroup = built.overcoatGroup;
    this.jacketMat = built.jacketMat;
    this.lapelMat = built.lapelMat;
    this.shirtMat = built.shirtMat;
    this.pocketSqMat = built.pocketSqMat;
    this.tieMesh = built.tieMesh;
    this.neonTrimGroup = built.neonTrimGroup;
    this.goldChainGroup = built.goldChainGroup;
    this.streetCapGroup = built.streetCapGroup;
    this.glamourHairSides = built.glamourHairSides;
    this.scene.add(this.avatarRoot);
  }

  private buildBackdrop(textures: TextureLibrary): THREE.Group {
    const group = new THREE.Group();
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 4.8),
      new THREE.MeshStandardMaterial({
        map: textures.brick,
        bumpMap: textures.brickBump,
        bumpScale: 0.03,
        color: 0x624a6e,
        roughness: 0.78,
      })
    );
    wall.position.set(0, 1.5, -2.0);
    group.add(wall);

    const marqueeTex = textures.signTexture('VELVET PULSE', '#ff2a9d', '#0b0618', 1024, 256);
    const marquee = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.66),
      new THREE.MeshBasicMaterial({ map: marqueeTex })
    );
    marquee.position.set(0, 2.12, -1.92);
    group.add(marquee);

    const cyanBarMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.6, 0.035), cyanBarMat);
    leftBar.position.set(-1.38, 1.35, -1.85);
    group.add(leftBar);

    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.6, 0.035), cyanBarMat);
    rightBar.position.set(1.38, 1.35, -1.85);
    group.add(rightBar);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      roughness: 0.25,
      metalness: 0.88,
    });
    for (const sx of [-1.05, 1.05]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.0, 12), brassMat);
      post.position.set(sx, 0.52, -0.92);
      group.add(post);

      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), brassMat);
      finial.position.set(sx, 1.04, -0.92);
      group.add(finial);
    }

    const ropeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.05, 0.94, -0.92),
      new THREE.Vector3(0, 0.72, -0.92),
      new THREE.Vector3(1.05, 0.94, -0.92),
    ]);
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(ropeCurve, 18, 0.024, 8, false),
      new THREE.MeshStandardMaterial({
        color: 0x9b1138,
        roughness: 0.7,
        metalness: 0.05,
      })
    );
    group.add(rope);

    const bokehData: Array<[number, number, number, number, number]> = [
      [-1.3, 1.95, -1.5, 0.14, 0xff2a9d],
      [1.25, 1.88, -1.55, 0.12, 0x00e5ff],
      [-0.95, 1.32, -1.6, 0.09, 0x9d4edd],
      [1.05, 1.25, -1.45, 0.11, 0xff66cc],
      [-1.55, 1.02, -1.3, 0.08, 0xffe066],
      [0.85, 2.38, -1.6, 0.1, 0x00e5ff],
      [-0.65, 2.42, -1.5, 0.08, 0xff2a9d],
    ];
    for (const [bx, by, bz, br, col] of bokehData) {
      const orb = new THREE.Mesh(
        new THREE.CircleGeometry(br, 20),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      orb.position.set(bx, by, bz);
      group.add(orb);
    }
    return group;
  }

  private buildPhotoBoothBackdrop(textures: TextureLibrary): THREE.Group {
    const group = new THREE.Group();

    // Plush indigo-violet photo booth curtain pleats
    const curtainMat = new THREE.MeshStandardMaterial({
      map: textures.velvet,
      color: 0x4b165e,
      roughness: 0.85,
      metalness: 0.06,
    });
    const pleatGeo = new THREE.CylinderGeometry(0.16, 0.16, 3.6, 12);
    for (let i = -8; i <= 8; i++) {
      const pleat = new THREE.Mesh(pleatGeo, curtainMat);
      pleat.position.set(i * 0.24, 1.55, -1.55 - (i % 2 === 0 ? 0.05 : 0));
      group.add(pleat);
    }

    // Neon glowing ring halo behind subject
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.018, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    );
    ring.position.set(0, 1.56, -1.25);
    group.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.012, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xff2a9d })
    );
    innerRing.position.set(0, 1.56, -1.23);
    group.add(innerRing);

    const boothSignTex = textures.signTexture('PHOTO BOOTH', '#00e5ff', '#120624', 512, 128);
    const boothSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 0.36),
      new THREE.MeshBasicMaterial({ map: boothSignTex })
    );
    boothSign.position.set(0, 2.28, -1.2);
    group.add(boothSign);

    // Twinkling arcade fairy-light bokeh dots
    const dotGeo = new THREE.CircleGeometry(0.055, 14);
    const sparkColors = [0xff2a9d, 0x00e5ff, 0xffc83d, 0xa855f7];
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const rad = 0.82 + (i % 3) * 0.16;
      const dot = new THREE.Mesh(
        dotGeo,
        new THREE.MeshBasicMaterial({
          color: sparkColors[i % sparkColors.length],
          transparent: true,
          opacity: 0.58,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      dot.position.set(Math.cos(angle) * rad, 1.5 + Math.sin(angle) * rad * 0.72, -1.18);
      group.add(dot);
    }

    return group;
  }

  private buildPlayerAvatar() {
    const root = new THREE.Group();
    root.position.set(0, 0, 0);

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xdca583,
      roughness: 0.56,
      metalness: 0.02,
    });
    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x161424,
      roughness: 0.34,
      metalness: 0.22,
    });
    const lapelMat = new THREE.MeshStandardMaterial({
      color: 0x2a2340,
      roughness: 0.24,
      metalness: 0.42,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: 0xf2f0fa,
      roughness: 0.62,
    });
    const pocketSqMat = new THREE.MeshStandardMaterial({
      color: 0xff2a9d,
      emissive: 0xff2a9d,
      emissiveIntensity: 0.25,
      roughness: 0.4,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x1c1522,
      roughness: 0.52,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111018, roughness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe8c04d,
      roughness: 0.22,
      metalness: 0.88,
    });

    // Lower torso / tailored slacks + grounded legs extending past bottom of Polaroid frame
    const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.34, 18), darkMat);
    hips.position.y = 0.88;
    root.add(hips);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.074, 0.9, 16), darkMat);
      leg.position.set(side * 0.092, 0.38, 0);
      root.add(leg);
    }

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.042, 18), darkMat);
    belt.position.y = 0.99;
    root.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.02), goldMat);
    buckle.position.set(0, 0.99, 0.168);
    root.add(buckle);

    // Upper torso tailored nightlife jacket
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.165, 0.46, 20), jacketMat);
    torso.scale.set(1.18, 1, 0.72);
    torso.position.y = 1.24;
    root.add(torso);

    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.04), shirtMat);
    shirtFront.position.set(0, 1.28, 0.125);
    root.add(shirtFront);

    // Gold necktie (shown on Midnight Tux)
    const tieMesh = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.27, 0.015), goldMat);
    tieMesh.position.set(0, 1.27, 0.148);
    root.add(tieMesh);

    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.32, 0.025), lapelMat);
      lapel.position.set(side * 0.068, 1.29, 0.14);
      lapel.rotation.z = side * 0.14;
      root.add(lapel);
    }

    const pocketSq = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.015), pocketSqMat);
    pocketSq.position.set(0.11, 1.32, 0.138);
    pocketSq.rotation.z = -0.15;
    root.add(pocketSq);

    // Cyber Rave LED neon trim strips
    const neonTrimGroup = new THREE.Group();
    const cyanLedMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const pinkLedMat = new THREE.MeshBasicMaterial({ color: 0xff2a9d });
    for (const side of [-1, 1]) {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.38, 0.018),
        side < 0 ? cyanLedMat : pinkLedMat
      );
      trim.position.set(side * 0.135, 1.26, 0.138);
      neonTrimGroup.add(trim);
    }
    const collarLed = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.012, 8, 18, Math.PI * 1.15),
      cyanLedMat
    );
    collarLed.position.set(0, 1.46, 0.01);
    collarLed.rotation.x = Math.PI * 0.5;
    collarLed.rotation.z = Math.PI * 0.92;
    neonTrimGroup.add(collarLed);
    neonTrimGroup.visible = false;
    root.add(neonTrimGroup);

    // Street Icon chunky gold chain
    const goldChainGroup = new THREE.Group();
    const chainRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.095, 0.012, 8, 22, Math.PI * 1.1),
      goldMat
    );
    chainRing.position.set(0, 1.39, 0.132);
    chainRing.rotation.x = 0.25;
    chainRing.rotation.z = Math.PI * 0.95;
    goldChainGroup.add(chainRing);
    goldChainGroup.visible = false;
    root.add(goldChainGroup);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.062, 0.12, 14), skinMat);
    neck.position.y = 1.5;
    root.add(neck);

    // Head with 100% unobscured sculpted facial features
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.65, 0);
    headGroup.rotation.y = -0.06;
    headGroup.rotation.x = -0.015;
    root.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.122, 22, 18), skinMat);
    head.scale.set(0.92, 1.08, 0.96);
    headGroup.add(head);

    // FIXED: Upper-crown tilted hairstyle — cleanly behind/above forehead so eyes & brows are 100% open!
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.127, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.4),
      hairMat
    );
    hairTop.scale.set(0.96, 1.05, 1.0);
    hairTop.position.set(0, 0.028, -0.018);
    hairTop.rotation.x = -0.35;
    headGroup.add(hairTop);

    // Back-of-head volume (strictly -Z)
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 12), hairMat);
    hairBack.scale.set(0.92, 0.96, 0.65);
    hairBack.position.set(0, 0.012, -0.056);
    headGroup.add(hairBack);

    // High swept hair crest seated high above forehead
    const hairCrest = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.078, 8, 12), hairMat);
    hairCrest.rotation.z = Math.PI * 0.46;
    hairCrest.rotation.y = 0.16;
    hairCrest.position.set(0.008, 0.132, -0.004);
    headGroup.add(hairCrest);

    // Velvet Glamour swept side locks (positioned cleanly behind cheekbones, z <= -0.035)
    const glamourHairSides = new THREE.Group();
    for (const side of [-1, 1]) {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.15, 8, 10), hairMat);
      lock.position.set(side * 0.108, -0.02, -0.038);
      lock.rotation.z = side * -0.1;
      glamourHairSides.add(lock);
    }
    glamourHairSides.visible = false;
    headGroup.add(glamourHairSides);

    // Street Icon high-set backwards snapback cap (tilted high & back above forehead — face 100% clear!)
    const streetCapGroup = new THREE.Group();
    const capMat = new THREE.MeshStandardMaterial({ color: 0x0f4c3a, roughness: 0.65 });
    const capCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.129, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.38),
      capMat
    );
    capCrown.scale.set(0.97, 1.02, 1.02);
    capCrown.position.set(0, 0.04, -0.022);
    capCrown.rotation.x = -0.38;
    streetCapGroup.add(capCrown);

    // Backwards visor brim pointing neatly to the back (-Z)
    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.014, 0.088), goldMat);
    capBrim.position.set(0, 0.072, -0.145);
    capBrim.rotation.x = 0.2;
    streetCapGroup.add(capBrim);
    streetCapGroup.visible = false;
    headGroup.add(streetCapGroup);

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), skinMat);
      ear.scale.set(0.55, 1.15, 0.8);
      ear.position.set(side * 0.112, -0.005, -0.005);
      headGroup.add(ear);
    }

    // Crisp expressive eyes, dark pupils, eyebrows, sculpted nose, warm smile — proudly on +Z face
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x14101a, roughness: 0.1 });
    for (const side of [-1, 1]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), scleraMat);
      sclera.scale.set(1.18, 0.78, 0.52);
      sclera.position.set(side * 0.041, 0.016, 0.112);
      headGroup.add(sclera);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 8), pupilMat);
      pupil.position.set(side * 0.041, 0.016, 0.121);
      headGroup.add(pupil);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.0085, 0.01), hairMat);
      brow.position.set(side * 0.042, 0.042, 0.114);
      brow.rotation.z = side * -0.06;
      headGroup.add(brow);
    }

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.036, 8), skinMat);
    nose.position.set(0, -0.008, 0.126);
    nose.rotation.x = 0.32;
    headGroup.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.024, 0.0052, 8, 14, Math.PI * 0.85),
      new THREE.MeshStandardMaterial({ color: 0xa4505b, roughness: 0.42 })
    );
    smile.position.set(0, -0.044, 0.112);
    smile.rotation.z = Math.PI * 1.075;
    headGroup.add(smile);

    // Optional sleek Neon Club Shades
    const shadesGroup = new THREE.Group();
    shadesGroup.position.set(0, 0.016, 0.124);
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x090814,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.42,
      roughness: 0.08,
      metalness: 0.9,
      transparent: true,
      opacity: 0.78,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xff2a9d,
      emissive: 0xff2a9d,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.036, 0.012), lensMat);
    shadesGroup.add(visor);
    const topRim = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.007, 0.016), frameMat);
    topRim.position.y = 0.02;
    shadesGroup.add(topRim);
    for (const side of [-1, 1]) {
      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.009, 0.11), frameMat);
      temple.position.set(side * 0.085, 0.008, -0.052);
      shadesGroup.add(temple);
    }
    shadesGroup.visible = false;
    headGroup.add(shadesGroup);

    // Optional Night Overcoat collar & draped panels (visible when coat is NOT checked)
    const overcoatGroup = new THREE.Group();
    const overcoatMat = new THREE.MeshStandardMaterial({
      color: 0x3b1838,
      roughness: 0.42,
      metalness: 0.14,
    });
    const collarRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.03, 10, 20, Math.PI * 1.45),
      overcoatMat
    );
    collarRing.position.set(0, 1.48, -0.01);
    collarRing.rotation.x = Math.PI * 0.5;
    collarRing.rotation.z = Math.PI * 0.78;
    overcoatGroup.add(collarRing);

    for (const side of [-1, 1]) {
      const coatFlap = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.5, 0.048), overcoatMat);
      coatFlap.position.set(side * 0.155, 1.18, 0.122);
      coatFlap.rotation.y = side * -0.18;
      overcoatGroup.add(coatFlap);

      const shoulderPad = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), overcoatMat);
      shoulderPad.scale.set(1.05, 0.72, 0.95);
      shoulderPad.position.set(side * 0.225, 1.44, 0.0);
      overcoatGroup.add(shoulderPad);
    }
    root.add(overcoatGroup);

    // Optional VIP & Backstage Pass Lanyards
    const vipPassGroup = this.buildLanyardBadge('VIP', 0xffc83d, 0xff2a9d, -0.048);
    vipPassGroup.visible = false;
    root.add(vipPassGroup);

    const backstagePassGroup = this.buildLanyardBadge('ARTIST', 0x00e5ff, 0x10b981, 0.048);
    backstagePassGroup.visible = false;
    root.add(backstagePassGroup);

    // Right arm (viewer's left) — holds cocktail glass
    const rightArmGroup = new THREE.Group();
    rightArmGroup.position.set(-0.24, 1.42, 0);
    root.add(rightArmGroup);

    const rShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), jacketMat);
    rightArmGroup.add(rShoulder);

    const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 8, 12), jacketMat);
    rUpper.position.set(-0.02, -0.14, 0.03);
    rUpper.rotation.x = -0.25;
    rUpper.rotation.z = -0.12;
    rightArmGroup.add(rUpper);

    const rForearmPivot = new THREE.Group();
    rForearmPivot.position.set(-0.045, -0.26, 0.075);
    rForearmPivot.rotation.set(-1.15, 0.25, 0.22);
    rightArmGroup.add(rForearmPivot);

    const rForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.19, 8, 12), jacketMat);
    rForearm.position.y = -0.11;
    rForearmPivot.add(rForearm);

    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), skinMat);
    rHand.position.y = -0.23;
    rForearmPivot.add(rHand);

    const drinkGroup = new THREE.Group();
    drinkGroup.position.set(0, -0.25, 0.025);
    drinkGroup.rotation.set(1.12, 0, -0.18);
    rForearmPivot.add(drinkGroup);

    const glassWall = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.038, 0.125, 20, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xe8f4ff,
        roughness: 0.08,
        metalness: 0.15,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    drinkGroup.add(glassWall);

    const glassBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.037, 0.018, 18),
      new THREE.MeshStandardMaterial({
        color: 0xcbe8ff,
        roughness: 0.12,
        transparent: true,
        opacity: 0.72,
      })
    );
    glassBase.position.y = -0.054;
    drinkGroup.add(glassBase);

    const drinkLiquidMat = new THREE.MeshStandardMaterial({
      color: 0xff2a9d,
      emissive: 0xff2a9d,
      emissiveIntensity: 0.65,
      roughness: 0.15,
      transparent: true,
      opacity: 0.9,
    });
    const drinkLiquidMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.043, 0.035, 0.086, 18),
      drinkLiquidMat
    );
    drinkLiquidMesh.position.y = -0.004;
    drinkGroup.add(drinkLiquidMesh);

    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xe6f7ff,
      roughness: 0.1,
      transparent: true,
      opacity: 0.72,
    });
    const iceGeo = new THREE.BoxGeometry(0.021, 0.021, 0.021);
    const drinkIce1 = new THREE.Mesh(iceGeo, iceMat);
    drinkIce1.position.set(-0.01, 0.022, 0.008);
    drinkIce1.rotation.set(0.3, 0.5, 0.2);
    drinkGroup.add(drinkIce1);

    const drinkIce2 = new THREE.Mesh(iceGeo, iceMat);
    drinkIce2.position.set(0.012, 0.024, -0.008);
    drinkIce2.rotation.set(-0.4, 0.2, 0.6);
    drinkGroup.add(drinkIce2);

    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0032, 0.0032, 0.155, 8),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    );
    straw.position.set(0.018, 0.026, -0.004);
    straw.rotation.z = -0.22;
    drinkGroup.add(straw);

    const garnish = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.006, 12),
      new THREE.MeshStandardMaterial({ color: 0xffa62b, emissive: 0xff6b00, emissiveIntensity: 0.3 })
    );
    garnish.position.set(-0.04, 0.06, 0.006);
    garnish.rotation.set(0.3, 0.2, 1.15);
    drinkGroup.add(garnish);
    drinkGroup.visible = false;

    // Left arm (viewer's right) — holds glowstick
    const leftArmGroup = new THREE.Group();
    leftArmGroup.position.set(0.24, 1.42, 0);
    root.add(leftArmGroup);

    const lShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), jacketMat);
    leftArmGroup.add(lShoulder);

    const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 8, 12), jacketMat);
    lUpper.position.set(0.02, -0.14, 0.03);
    lUpper.rotation.x = -0.25;
    lUpper.rotation.z = 0.12;
    leftArmGroup.add(lUpper);

    const lForearmPivot = new THREE.Group();
    lForearmPivot.position.set(0.045, -0.26, 0.075);
    lForearmPivot.rotation.set(-1.15, -0.25, -0.22);
    leftArmGroup.add(lForearmPivot);

    const lForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.19, 8, 12), jacketMat);
    lForearm.position.y = -0.11;
    lForearmPivot.add(lForearm);

    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), skinMat);
    lHand.position.y = -0.23;
    lForearmPivot.add(lHand);

    const glowstickGroup = new THREE.Group();
    glowstickGroup.position.set(0, -0.25, 0.015);
    glowstickGroup.rotation.set(1.0, 0, 0.24);
    lForearmPivot.add(glowstickGroup);

    const glowstickMat = new THREE.MeshStandardMaterial({
      color: 0x00ffaa,
      emissive: 0x00ffaa,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const stickTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.24, 12), glowstickMat);
    stickTube.position.y = 0.05;
    glowstickGroup.add(stickTube);

    const stickCap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.032, 12), darkMat);
    stickCap.position.y = -0.075;
    glowstickGroup.add(stickCap);
    glowstickGroup.visible = false;

    return {
      root,
      headGroup,
      rightArmGroup,
      leftArmGroup,
      drinkGroup,
      drinkLiquidMesh,
      drinkLiquidMat,
      drinkIce1,
      drinkIce2,
      glowstickGroup,
      glowstickMat,
      vipPassGroup,
      backstagePassGroup,
      shadesGroup,
      overcoatGroup,
      jacketMat,
      lapelMat,
      shirtMat,
      pocketSqMat,
      tieMesh,
      neonTrimGroup,
      goldChainGroup,
      streetCapGroup,
      glamourHairSides,
    };
  }

  private applyCostume(costume: CostumeId): void {
    this.tieMesh.visible = false;
    this.neonTrimGroup.visible = false;
    this.goldChainGroup.visible = false;
    this.streetCapGroup.visible = false;
    this.glamourHairSides.visible = false;

    if (costume === 'midnight-tux') {
      this.jacketMat.color.setHex(0x141220);
      this.jacketMat.metalness = 0.22;
      this.jacketMat.roughness = 0.34;
      this.lapelMat.color.setHex(0x28213d);
      this.shirtMat.color.setHex(0xf3f1fb);
      this.pocketSqMat.color.setHex(0xff2a9d);
      this.pocketSqMat.emissive.setHex(0xff2a9d);
      this.tieMesh.visible = true;
    } else if (costume === 'cyber-rave') {
      this.jacketMat.color.setHex(0x131a34);
      this.jacketMat.metalness = 0.38;
      this.jacketMat.roughness = 0.28;
      this.lapelMat.color.setHex(0x00b4d8);
      this.shirtMat.color.setHex(0xff2a9d);
      this.pocketSqMat.color.setHex(0x00e5ff);
      this.pocketSqMat.emissive.setHex(0x00e5ff);
      this.neonTrimGroup.visible = true;
    } else if (costume === 'velvet-glamour') {
      this.jacketMat.color.setHex(0x7c1034);
      this.jacketMat.metalness = 0.16;
      this.jacketMat.roughness = 0.48;
      this.lapelMat.color.setHex(0xdca94a);
      this.shirtMat.color.setHex(0x241022);
      this.pocketSqMat.color.setHex(0xffd166);
      this.pocketSqMat.emissive.setHex(0xffb703);
      this.glamourHairSides.visible = true;
    } else if (costume === 'street-icon') {
      this.jacketMat.color.setHex(0x0f513e);
      this.jacketMat.metalness = 0.14;
      this.jacketMat.roughness = 0.45;
      this.lapelMat.color.setHex(0xece7dc);
      this.shirtMat.color.setHex(0x15141c);
      this.pocketSqMat.color.setHex(0xe8c04d);
      this.pocketSqMat.emissive.setHex(0x997015);
      this.goldChainGroup.visible = true;
      this.streetCapGroup.visible = true;
    } else if (costume === 'after-hours-gold') {
      this.jacketMat.color.setHex(0xc8a156);
      this.jacketMat.metalness = 0.56;
      this.jacketMat.roughness = 0.26;
      this.lapelMat.color.setHex(0x7f5b24);
      this.shirtMat.color.setHex(0xf7f1e5);
      this.pocketSqMat.color.setHex(0xffffff);
      this.pocketSqMat.emissive.setHex(0xffe599);
    }
  }

  private buildLanyardBadge(
    label: string,
    primaryHex: number,
    accentHex: number,
    xOffset: number
  ): THREE.Group {
    const group = new THREE.Group();
    const strapMat = new THREE.MeshStandardMaterial({
      color: primaryHex,
      emissive: primaryHex,
      emissiveIntensity: 0.35,
      roughness: 0.5,
    });
    const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.28, 0.01), strapMat);
    strapL.position.set(xOffset - 0.03, 1.38, 0.145);
    strapL.rotation.z = -0.18;
    group.add(strapL);

    const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.28, 0.01), strapMat);
    strapR.position.set(xOffset + 0.03, 1.38, 0.145);
    strapR.rotation.z = 0.18;
    group.add(strapR);

    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 176;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0d0a1a';
    ctx.fillRect(0, 0, 128, 176);
    const primCss = `#${primaryHex.toString(16).padStart(6, '0')}`;
    const accCss = `#${accentHex.toString(16).padStart(6, '0')}`;
    ctx.strokeStyle = primCss;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 112, 160);
    ctx.fillStyle = accCss;
    ctx.fillRect(14, 18, 100, 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 64, 96);
    ctx.fillStyle = primCss;
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('VELVET PULSE', 64, 138);

    const badgeTex = new THREE.CanvasTexture(c);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    this.ownedTextures.push(badgeTex);
    const card = new THREE.Mesh(
      new THREE.BoxGeometry(0.072, 0.1, 0.008),
      new THREE.MeshStandardMaterial({
        map: badgeTex,
        emissiveMap: badgeTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      })
    );
    card.position.set(xOffset, 1.2, 0.156);
    card.rotation.z = xOffset < 0 ? 0.07 : -0.07;
    group.add(card);

    return group;
  }

  private syncAvatarToLoadout(loadout: PlayerLoadout): void {
    this.applyCostume(loadout.costume);

    if (loadout.drink && loadout.drink.sipsRemaining > 0) {
      this.drinkGroup.visible = true;
      this.drinkLiquidMat.color.setHex(loadout.drink.colorHex);
      this.drinkLiquidMat.emissive.setHex(loadout.drink.colorHex);
      const frac = Math.max(0.28, loadout.drink.sipsRemaining / loadout.drink.maxSips);
      this.drinkLiquidMesh.scale.y = frac;
      this.drinkLiquidMesh.position.y = -0.045 + 0.043 * frac;
      const iceY = -0.045 + 0.086 * frac - 0.012;
      this.drinkIce1.position.y = iceY;
      this.drinkIce2.position.y = iceY + 0.004;
      this.rightArmGroup.rotation.set(-0.22, 0.12, -0.08);
    } else {
      this.drinkGroup.visible = false;
      this.rightArmGroup.rotation.set(0.32, 0, -0.08);
    }

    if (loadout.hasGlowstick) {
      this.glowstickGroup.visible = true;
      this.glowstickMat.color.setHex(loadout.glowstickColor);
      this.glowstickMat.emissive.setHex(loadout.glowstickColor);
      this.leftArmGroup.rotation.set(-0.35, -0.15, 0.18);
    } else {
      this.glowstickGroup.visible = false;
      this.leftArmGroup.rotation.set(0.32, 0, 0.08);
    }

    this.vipPassGroup.visible = loadout.hasVipPass;
    this.backstagePassGroup.visible = loadout.hasBackstagePass;
    this.vipPassGroup.position.x =
      loadout.hasVipPass && !loadout.hasBackstagePass ? 0.048 : 0;
    this.backstagePassGroup.position.x =
      loadout.hasBackstagePass && !loadout.hasVipPass ? -0.048 : 0;

    this.shadesGroup.visible = loadout.hasShades;
    const showOvercoat =
      !loadout.coatChecked &&
      (loadout.costume === 'midnight-tux' || loadout.costume === 'velvet-glamour');
    this.overcoatGroup.visible = showOvercoat;
  }

  private renderToPhotoCanvas(): void {
    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
    this.renderer.readRenderTargetPixels(
      this.renderTarget,
      0,
      0,
      this.rtWidth,
      this.rtHeight,
      this.pixelBuffer
    );
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.autoClear = prevAutoClear;

    const dst = this.photoImgData.data;
    const src = this.pixelBuffer;
    const rowStride = this.rtWidth * 4;

    for (let y = 0; y < this.rtHeight; y++) {
      const srcRow = (this.rtHeight - 1 - y) * rowStride;
      const dstRow = y * rowStride;
      for (let x = 0; x < rowStride; x += 4) {
        dst[dstRow + x] = SRGB_LUT[src[srcRow + x]];
        dst[dstRow + x + 1] = SRGB_LUT[src[srcRow + x + 1]];
        dst[dstRow + x + 2] = SRGB_LUT[src[srcRow + x + 2]];
        dst[dstRow + x + 3] = 255;
      }
    }
    this.photoCtx.putImageData(this.photoImgData, 0, 0);
  }

  private formatTimestamp(): string {
    const now = new Date();
    const h24 = now.getHours();
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    const hh = String(h12).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm} ${ampm}`;
  }

  private buildCaption(loadout: PlayerLoadout): string {
    const carriedItems: string[] = [`Look: ${COSTUME_LABELS[loadout.costume]}`];
    if (loadout.drink && loadout.drink.sipsRemaining > 0) {
      carriedItems.push(
        `${loadout.drink.name} (${loadout.drink.sipsRemaining}/${loadout.drink.maxSips} sips)`
      );
    }
    if (loadout.hasGlowstick) carriedItems.push('Glowstick');
    if (loadout.hasVipPass) carriedItems.push('VIP Pass');
    if (loadout.hasBackstagePass) carriedItems.push('Artist Pass');
    if (loadout.hasShades) carriedItems.push('Club Shades');
    if (loadout.coatChecked && loadout.coatTicketNumber !== null) {
      carriedItems.push(`Coat #${loadout.coatTicketNumber}`);
    }
    if (loadout.romancePartner) {
      carriedItems.push(`♥ ${loadout.romancePartner}`);
    }
    return `Spotted: ${carriedItems.join(' • ')}`;
  }

  capture(loadout: PlayerLoadout, customHeadline?: string): PaparazziSnapshot {
    this.paparazziBackdrop.visible = true;
    this.photoBoothBackdrop.visible = false;
    this.camera.position.set(0.08, 1.44, 2.38);
    this.camera.lookAt(0, 1.32, 0);
    this.headGroup.rotation.set(-0.015, -0.06, 0);

    this.syncAvatarToLoadout(loadout);
    this.avatarRoot.rotation.y = (Math.random() - 0.5) * 0.16;

    this.renderToPhotoCanvas();

    const cardW = this.cardCanvas.width;
    const cardH = this.cardCanvas.height;
    const ctx = this.cardCtx;
    ctx.clearRect(0, 0, cardW, cardH);

    const paperGrad = ctx.createLinearGradient(0, 0, cardW, cardH);
    paperGrad.addColorStop(0, '#faf8f5');
    paperGrad.addColorStop(1, '#ede8f2');
    ctx.fillStyle = paperGrad;
    ctx.fillRect(0, 0, cardW, cardH);

    ctx.strokeStyle = 'rgba(20, 14, 34, 0.14)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, cardW - 2, cardH - 2);

    const padX = 30;
    const padY = 28;
    const frameW = cardW - padX * 2;
    const frameH = 460;
    ctx.drawImage(this.photoCanvas, padX, padY, frameW, frameH);

    const flare = ctx.createRadialGradient(
      padX + frameW * 0.82,
      padY + frameH * 0.14,
      8,
      padX + frameW * 0.82,
      padY + frameH * 0.14,
      155
    );
    flare.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
    flare.addColorStop(0.35, 'rgba(255, 190, 235, 0.12)');
    flare.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = flare;
    ctx.fillRect(padX, padY, frameW, frameH);

    const vig = ctx.createRadialGradient(
      padX + frameW * 0.5,
      padY + frameH * 0.45,
      frameW * 0.34,
      padX + frameW * 0.5,
      padY + frameH * 0.5,
      frameW * 0.72
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(5, 2, 14, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(padX, padY, frameW, frameH);

    ctx.strokeStyle = 'rgba(10, 6, 20, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(padX, padY, frameW, frameH);

    const timestamp = this.formatTimestamp();

    ctx.save();
    ctx.fillStyle = 'rgba(255, 42, 157, 0.92)';
    ctx.fillRect(padX + 12, padY + 12, 178, 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px "Orbitron", "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('VELVET PULSE • LIVE', padX + 20, padY + 25);

    ctx.fillStyle = 'rgba(8, 6, 18, 0.72)';
    ctx.fillRect(padX + frameW - 94, padY + 12, 82, 26);
    ctx.fillStyle = '#00e5ff';
    ctx.font = '700 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(timestamp, padX + frameW - 53, padY + 25);
    ctx.restore();

    const headline =
      customHeadline ??
      (loadout.romancePartner
        ? `NEW COUPLE ALERT! SPOTTED WITH ${loadout.romancePartner.toUpperCase()}!`
        : HEADLINES[this.headlineIdx++ % HEADLINES.length]);

    const caption = this.buildCaption(loadout);

    ctx.fillStyle = '#140d24';
    ctx.font = '800 18.5px "Orbitron", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(headline, cardW * 0.5, padY + frameH + 18, cardW - 48);

    // Auto-fit & clamp caption to max 3 lines so full loadouts never collide with the bottom rule
    ctx.fillStyle = '#473d5e';
    this.drawFittedWrappedText(
      ctx,
      caption,
      cardW * 0.5,
      padY + frameH + 48,
      cardW - 56,
      cardH - 44 - (padY + frameH + 48)
    );

    const ruleGrad = ctx.createLinearGradient(padX, 0, cardW - padX, 0);
    ruleGrad.addColorStop(0, '#ff2a9d');
    ruleGrad.addColorStop(0.5, '#9d4edd');
    ruleGrad.addColorStop(1, '#00e5ff');
    ctx.fillStyle = ruleGrad;
    ctx.fillRect(padX, cardH - 36, frameW, 3);

    ctx.fillStyle = '#7c6d99';
    ctx.font = '700 11px "Orbitron", sans-serif';
    ctx.fillText('#VELVETPULSEAFTERDARK', cardW * 0.5, cardH - 25);

    return {
      dataUrl: this.cardCanvas.toDataURL('image/png'),
      headline,
      caption,
      timestamp,
      mode: 'paparazzi',
    };
  }

  capturePhotoBoothStrip(loadout: PlayerLoadout): PaparazziSnapshot {
    this.paparazziBackdrop.visible = false;
    this.photoBoothBackdrop.visible = true;
    this.syncAvatarToLoadout(loadout);

    const stripW = this.stripCanvas.width;
    const stripH = this.stripCanvas.height;
    const ctx = this.stripCtx;
    ctx.clearRect(0, 0, stripW, stripH);

    // Glossy midnight-velvet arcade photo strip backing
    const bgGrad = ctx.createLinearGradient(0, 0, 0, stripH);
    bgGrad.addColorStop(0, '#140b24');
    bgGrad.addColorStop(0.5, '#0c0719');
    bgGrad.addColorStop(1, '#190b2a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, stripW, stripH);

    // Neon border frame
    const borderGrad = ctx.createLinearGradient(0, 0, stripW, stripH);
    borderGrad.addColorStop(0, '#00e5ff');
    borderGrad.addColorStop(0.5, '#ff2a9d');
    borderGrad.addColorStop(1, '#ffc83d');
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, stripW - 8, stripH - 8);

    // Header banner
    ctx.fillStyle = '#00e5ff';
    ctx.font = '800 15px "Orbitron", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NEON ARCADE • PHOTO BOOTH', stripW * 0.5, 32);

    const poses: Array<{
      bodyYaw: number;
      headYaw: number;
      headRoll: number;
      camX: number;
      camZ: number;
      rightArmRaise: number;
      leftArmRaise: number;
      tint: string;
      tag: string;
    }> = [
      {
        bodyYaw: -0.1,
        headYaw: 0.08,
        headRoll: 0.05,
        camX: 0.06,
        camZ: 2.15,
        rightArmRaise: -0.25,
        leftArmRaise: 0.25,
        tint: 'rgba(0, 229, 255, 0.07)',
        tag: '01 • CLASSIC',
      },
      {
        bodyYaw: 0.16,
        headYaw: -0.14,
        headRoll: -0.1,
        camX: -0.08,
        camZ: 2.02,
        rightArmRaise: -0.58,
        leftArmRaise: -0.42,
        tint: 'rgba(255, 42, 157, 0.14)',
        tag: '02 • CHEERS',
      },
      {
        bodyYaw: -0.18,
        headYaw: 0.2,
        headRoll: 0.11,
        camX: 0.1,
        camZ: 1.94,
        rightArmRaise: -0.15,
        leftArmRaise: -0.68,
        tint: 'rgba(157, 78, 221, 0.16)',
        tag: '03 • CYBER POP',
      },
      {
        bodyYaw: 0.04,
        headYaw: -0.05,
        headRoll: -0.04,
        camX: 0,
        camZ: 2.22,
        rightArmRaise: -0.4,
        leftArmRaise: -0.35,
        tint: 'rgba(255, 200, 61, 0.12)',
        tag: '04 • AFTER HOURS',
      },
    ];

    const padX = 28;
    const frameW = stripW - padX * 2;
    const frameH = 228;
    const startY = 58;
    const gapY = 18;

    for (let i = 0; i < poses.length; i++) {
      const p = poses[i];
      this.avatarRoot.rotation.y = p.bodyYaw;
      this.headGroup.rotation.set(-0.02, p.headYaw, p.headRoll);
      this.rightArmGroup.rotation.x = p.rightArmRaise;
      this.leftArmGroup.rotation.x = p.leftArmRaise;
      this.camera.position.set(p.camX, 1.48, p.camZ);
      this.camera.lookAt(0, 1.4, 0);

      this.renderToPhotoCanvas();

      const y = startY + i * (frameH + gapY);
      // Draw center-cropped portrait frame
      ctx.drawImage(
        this.photoCanvas,
        0,
        36,
        this.rtWidth,
        this.rtHeight - 108,
        padX,
        y,
        frameW,
        frameH
      );

      // Subtle per-frame photobooth color wash
      ctx.fillStyle = p.tint;
      ctx.fillRect(padX, y, frameW, frameH);

      // Clean white glossy inner frame
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 3;
      ctx.strokeRect(padX, y, frameW, frameH);

      // Frame stamp tag
      ctx.fillStyle = 'rgba(8, 6, 18, 0.72)';
      ctx.fillRect(padX + 8, y + frameH - 24, 114, 18);
      ctx.fillStyle = '#f5f3ff';
      ctx.font = '700 10px "Orbitron", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.tag, padX + 14, y + frameH - 15);
    }

    // Restore paparazzi backdrop & default camera/head pose
    this.paparazziBackdrop.visible = true;
    this.photoBoothBackdrop.visible = false;
    this.headGroup.rotation.set(-0.015, -0.06, 0);
    this.camera.position.set(0.08, 1.44, 2.38);
    this.camera.lookAt(0, 1.32, 0);

    const timestamp = this.formatTimestamp();
    const footerY = startY + poses.length * (frameH + gapY) + 12;

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 13px "Orbitron", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `VELVET PULSE • ${COSTUME_LABELS[loadout.costume].toUpperCase()}`,
      stripW * 0.5,
      footerY
    );

    ctx.fillStyle = '#ff66b2';
    ctx.font = '600 11px monospace';
    ctx.fillText(`4-FRAME STRIP · ${timestamp}`, stripW * 0.5, footerY + 24);

    const headline = loadout.romancePartner
      ? `ARCADE PHOTO BOOTH STRIP · ♥ ${loadout.romancePartner.toUpperCase()}`
      : 'NEON ARCADE 4-FRAME PHOTO BOOTH STRIP!';
    const caption = this.buildCaption(loadout);

    return {
      dataUrl: this.stripCanvas.toDataURL('image/png'),
      headline,
      caption,
      timestamp,
      mode: 'photobooth',
    };
  }

  private drawFittedWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    centerX: number,
    startY: number,
    maxWidth: number,
    maxHeight: number
  ): void {
    const words = text.split(' ');
    const fontSizes = [13, 12, 11, 10.5];
    let chosenFontSize = 10.5;
    let chosenLines: string[] = [];

    for (const fontSize of fontSizes) {
      const lineHeight = Math.round(fontSize * 1.42);
      const maxLines = Math.max(1, Math.floor(maxHeight / lineHeight));
      ctx.font = `500 ${fontSize}px "Inter", sans-serif`;

      const lines: string[] = [];
      let line = '';
      for (let i = 0; i < words.length; i++) {
        const candidate = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(candidate).width > maxWidth && line) {
          lines.push(line);
          line = words[i];
        } else {
          line = candidate;
        }
      }
      if (line) lines.push(line);

      chosenFontSize = fontSize;
      chosenLines = lines;
      if (lines.length <= maxLines) {
        break;
      }
    }

    const lineHeight = Math.round(chosenFontSize * 1.42);
    const maxLines = Math.max(1, Math.floor(maxHeight / lineHeight));
    ctx.font = `500 ${chosenFontSize}px "Inter", sans-serif`;

    if (chosenLines.length > maxLines) {
      chosenLines = chosenLines.slice(0, maxLines);
      let last = chosenLines[maxLines - 1];
      while (last.length > 4 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1).trimEnd();
      }
      chosenLines[maxLines - 1] = `${last}…`;
    }

    for (let i = 0; i < chosenLines.length; i++) {
      ctx.fillText(chosenLines[i], centerX, startY + i * lineHeight);
    }
  }

  dispose(): void {
    this.renderTarget.dispose();
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.length = 0;
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) m.dispose();
        } else {
          obj.material?.dispose();
        }
      }
    });
  }
}
