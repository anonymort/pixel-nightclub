import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type OutfitStyle =
  | 'bouncer'
  | 'dj'
  | 'djNova'
  | 'bartender'
  | 'flairBartender'
  | 'skyBartender'
  | 'coatcheck'
  | 'pedestrian'
  | 'paparazzi'
  | 'tech'
  | 'tracksuit'
  | 'hostess'
  | 'celebrity'
  | 'producer'
  | 'suit'
  | 'jacket'
  | 'dress'
  | 'smartCasual';

export type HairStyle = 'shortFade' | 'texturedCrop' | 'bob' | 'longWaves' | 'highBun' | 'ponytail' | 'buzz';

export interface AvatarAppearance {
  seed: number;
  outfit: OutfitStyle;
  heightScale?: number;
  buildScale?: number;
  hairStyle?: HairStyle;
  hasSunglasses?: boolean;
  hasHeadphones?: boolean;
  hasNeckHeadphones?: boolean;
  hasHeadband?: boolean;
  hasWristband?: boolean;
  wristbandColor?: number;
  hasLanyard?: boolean;
  lanyardColor?: number;
  hasBeard?: boolean;
  hasLipstick?: boolean;
  includeDrinkProp?: boolean;
  drinkColor?: number;
  drinkType?: 'highball' | 'martini';
  includePhoneProp?: boolean;
  includeShakerProp?: boolean;
  includeCameraProp?: boolean;
  includeClipboardProp?: boolean;
  includeTabletProp?: boolean;
  includeToteProp?: boolean;
}

export interface AvatarRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  baseHipY: number;
  heightScale: number;
  drinkGroup: THREE.Group | null;
  phoneGroup: THREE.Group | null;
  shakerGroup: THREE.Group | null;
  cameraGroup: THREE.Group | null;
  clipboardGroup: THREE.Group | null;
  tabletGroup: THREE.Group | null;
  headphoneLedMat: THREE.MeshStandardMaterial | null;
  cameraFlashMat: THREE.MeshStandardMaterial | null;
  ownedGeometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  setDrinkVisible: (visible: boolean) => void;
  setPhoneVisible: (visible: boolean) => void;
  setShakerVisible: (visible: boolean) => void;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

const SKIN_TONES = [
  0xf2cfb6, 0xe6b896, 0xd8a27c, 0xc6885e, 0xa86b45, 0x875031, 0x623822, 0xecc4a8,
] as const;

const HAIR_COLORS = [
  0x111013, 0x1e1612, 0x352218, 0x523320, 0x8d633d, 0xc49a62, 0x6e2720, 0x2a2433,
] as const;

const JACKET_COLORS = [
  0x15161c, 0x201826, 0x1a2232, 0x381520, 0x142624, 0x2b2420, 0x1f1e24, 0x2f1936,
] as const;

const TOP_COLORS = [
  0xdedae6, 0x181920, 0x7d1e3e, 0x184b5c, 0x45225c, 0xb88c52, 0x24334a, 0x8f2854, 0x1d4d42,
] as const;

const DRESS_COLORS = [
  0x141219, 0x7a1432, 0x192b54, 0x52185e, 0x0f4d43, 0x991e4b, 0x311d42, 0x8a6126,
] as const;

const PANTS_COLORS = [
  0x121318, 0x1a1e2b, 0x222026, 0x161b24, 0x282321, 0x101114,
] as const;

const SHOE_COLORS = [0x0f0f12, 0x1e1816, 0x26262e, 0x361c1a] as const;
const LIPSTICK_COLORS = [0xa82442, 0x851b38, 0xc23e5b, 0x942e3c] as const;
const WRISTBAND_COLORS = [0x00f0ff, 0xff2a9d, 0xa855f7, 0x38ff9c] as const;
const DRINK_COLORS = [0xff2a6d, 0x00e5ff, 0xffa62b, 0x2ef28a, 0xc84bff] as const;

interface SharedGeometries {
  pelvis: THREE.CylinderGeometry;
  waist: THREE.CylinderGeometry;
  chest: THREE.CylinderGeometry;
  belt: THREE.CylinderGeometry;
  beltBuckle: THREE.BoxGeometry;
  shoulderCap: THREE.SphereGeometry;
  jointCap: THREE.SphereGeometry;
  neck: THREE.CylinderGeometry;
  head: THREE.SphereGeometry;
  jaw: THREE.SphereGeometry;
  ear: THREE.SphereGeometry;
  earring: THREE.TorusGeometry;
  noseBridge: THREE.BoxGeometry;
  noseTip: THREE.SphereGeometry;
  sclera: THREE.SphereGeometry;
  pupil: THREE.SphereGeometry;
  brow: THREE.BoxGeometry;
  lips: THREE.BoxGeometry;
  chinBeard: THREE.SphereGeometry;
  mustache: THREE.BoxGeometry;
  upperArm: THREE.CylinderGeometry;
  forearm: THREE.CylinderGeometry;
  hand: THREE.SphereGeometry;
  thigh: THREE.CylinderGeometry;
  shin: THREE.CylinderGeometry;
  shoe: THREE.BoxGeometry;
  shoeSole: THREE.BoxGeometry;
  shoeToe: THREE.SphereGeometry;
  skirt: THREE.CylinderGeometry;
  shirtV: THREE.BoxGeometry;
  collarFlap: THREE.BoxGeometry;
  tie: THREE.BoxGeometry;
  tieKnot: THREE.BoxGeometry;
  bowtieWing: THREE.BoxGeometry;
  pocketSquare: THREE.BoxGeometry;
  button: THREE.SphereGeometry;
  apronFront: THREE.BoxGeometry;
  lapel: THREE.BoxGeometry;
  furCollar: THREE.TorusGeometry;
  shawlWrap: THREE.TorusGeometry;
  stripeBar: THREE.BoxGeometry;
  lanyardStrap: THREE.TorusGeometry;
  lanyardBadge: THREE.BoxGeometry;
  necklace: THREE.TorusGeometry;
  goldChain: THREE.TorusGeometry;
  pendant: THREE.OctahedronGeometry;
  sunglassLens: THREE.BoxGeometry;
  sunglassFrame: THREE.BoxGeometry;
  sunglassBridge: THREE.BoxGeometry;
  earpiece: THREE.CylinderGeometry;
  earpieceCoil: THREE.CylinderGeometry;
  headphoneBand: THREE.TorusGeometry;
  headphoneCup: THREE.CylinderGeometry;
  headphoneRing: THREE.TorusGeometry;
  headband: THREE.TorusGeometry;
  wristband: THREE.TorusGeometry;
  hairCap: THREE.SphereGeometry;
  hairTop: THREE.SphereGeometry;
  hairSide: THREE.CapsuleGeometry;
  hairBackLong: THREE.BoxGeometry;
  hairBun: THREE.SphereGeometry;
  hairPonytail: THREE.ConeGeometry;
  capCrown: THREE.SphereGeometry;
  capBrim: THREE.BoxGeometry;
  highballGlass: THREE.CylinderGeometry;
  highballLiquid: THREE.CylinderGeometry;
  martiniStem: THREE.CylinderGeometry;
  martiniBase: THREE.CylinderGeometry;
  martiniBowl: THREE.ConeGeometry;
  martiniLiquid: THREE.ConeGeometry;
  phoneBody: THREE.BoxGeometry;
  phoneScreen: THREE.PlaneGeometry;
  shakerBody: THREE.CylinderGeometry;
  shakerCap: THREE.CylinderGeometry;
  cameraBody: THREE.BoxGeometry;
  cameraPrism: THREE.BoxGeometry;
  cameraGrip: THREE.BoxGeometry;
  cameraLensOuter: THREE.CylinderGeometry;
  cameraLensInner: THREE.CylinderGeometry;
  cameraLensRing: THREE.TorusGeometry;
  cameraFlashUnit: THREE.BoxGeometry;
  cameraFlashBulb: THREE.PlaneGeometry;
  clipboardBoard: THREE.BoxGeometry;
  clipboardPaper: THREE.PlaneGeometry;
  clipboardClip: THREE.BoxGeometry;
  tabletBody: THREE.BoxGeometry;
  tabletScreen: THREE.PlaneGeometry;
  scarf: THREE.TorusGeometry;
  coatHem: THREE.CylinderGeometry;
  toteBody: THREE.BoxGeometry;
  toteHandle: THREE.TorusGeometry;
}

class SharedAvatarCache {
  readonly geo: SharedGeometries;
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  readonly glass: THREE.MeshStandardMaterial;
  readonly chrome: THREE.MeshStandardMaterial;
  readonly gold: THREE.MeshStandardMaterial;
  readonly darkGlassTint: THREE.MeshStandardMaterial;
  readonly darkGlassOpaque: THREE.MeshStandardMaterial;
  readonly sclera: THREE.MeshStandardMaterial;
  readonly pupil: THREE.MeshStandardMaterial;
  readonly whiteShirt: THREE.MeshStandardMaterial;
  readonly whiteSole: THREE.MeshStandardMaterial;
  readonly furTrim: THREE.MeshStandardMaterial;
  readonly earpiece: THREE.MeshStandardMaterial;
  readonly phoneBody: THREE.MeshStandardMaterial;
  readonly phoneScreen: THREE.MeshStandardMaterial;
  readonly cameraBody: THREE.MeshStandardMaterial;
  readonly cameraAccentRed: THREE.MeshStandardMaterial;
  readonly clipboardBoard: THREE.MeshStandardMaterial;
  readonly clipboardPaper: THREE.MeshStandardMaterial;
  readonly tabletScreen: THREE.MeshStandardMaterial;

  constructor() {
    this.geo = {
      pelvis: new THREE.CylinderGeometry(0.142, 0.148, 0.16, 14),
      waist: new THREE.CylinderGeometry(0.146, 0.13, 0.21, 14),
      chest: new THREE.CylinderGeometry(0.186, 0.146, 0.27, 14),
      belt: new THREE.CylinderGeometry(0.142, 0.144, 0.036, 14),
      beltBuckle: new THREE.BoxGeometry(0.048, 0.032, 0.016),
      shoulderCap: new THREE.SphereGeometry(0.066, 10, 8),
      jointCap: new THREE.SphereGeometry(0.043, 8, 8),
      neck: new THREE.CylinderGeometry(0.05, 0.056, 0.095, 10),
      head: new THREE.SphereGeometry(0.104, 16, 14),
      jaw: new THREE.SphereGeometry(0.062, 10, 8),
      ear: new THREE.SphereGeometry(0.021, 6, 6),
      earring: new THREE.TorusGeometry(0.015, 0.0028, 6, 12),
      noseBridge: new THREE.BoxGeometry(0.015, 0.028, 0.02),
      noseTip: new THREE.SphereGeometry(0.011, 6, 6),
      sclera: new THREE.SphereGeometry(0.015, 8, 8),
      pupil: new THREE.SphereGeometry(0.0095, 8, 8),
      brow: new THREE.BoxGeometry(0.035, 0.0075, 0.012),
      lips: new THREE.BoxGeometry(0.036, 0.011, 0.014),
      // Strictly low chin-beard cap (never rises over lips/cheeks!)
      chinBeard: new THREE.SphereGeometry(0.062, 10, 8, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44),
      mustache: new THREE.BoxGeometry(0.04, 0.0075, 0.012),
      upperArm: new THREE.CylinderGeometry(0.051, 0.043, 0.28, 12),
      forearm: new THREE.CylinderGeometry(0.041, 0.032, 0.25, 12),
      hand: new THREE.SphereGeometry(0.035, 8, 8),
      thigh: new THREE.CylinderGeometry(0.077, 0.057, 0.44, 12),
      shin: new THREE.CylinderGeometry(0.054, 0.039, 0.42, 12),
      shoe: new THREE.BoxGeometry(0.092, 0.052, 0.2),
      shoeSole: new THREE.BoxGeometry(0.096, 0.014, 0.21),
      shoeToe: new THREE.SphereGeometry(0.044, 8, 6),
      skirt: new THREE.CylinderGeometry(0.144, 0.215, 0.44, 16),
      shirtV: new THREE.BoxGeometry(0.115, 0.23, 0.028),
      collarFlap: new THREE.BoxGeometry(0.052, 0.032, 0.018),
      tie: new THREE.BoxGeometry(0.026, 0.22, 0.014),
      tieKnot: new THREE.BoxGeometry(0.034, 0.026, 0.018),
      bowtieWing: new THREE.BoxGeometry(0.028, 0.02, 0.012),
      pocketSquare: new THREE.BoxGeometry(0.036, 0.018, 0.01),
      button: new THREE.SphereGeometry(0.0065, 6, 6),
      apronFront: new THREE.BoxGeometry(0.29, 0.46, 0.03),
      lapel: new THREE.BoxGeometry(0.044, 0.23, 0.022),
      furCollar: new THREE.TorusGeometry(0.115, 0.036, 8, 18),
      shawlWrap: new THREE.TorusGeometry(0.195, 0.032, 8, 20),
      stripeBar: new THREE.BoxGeometry(0.018, 0.24, 0.012),
      lanyardStrap: new THREE.TorusGeometry(0.11, 0.006, 6, 16),
      lanyardBadge: new THREE.BoxGeometry(0.072, 0.098, 0.008),
      necklace: new THREE.TorusGeometry(0.068, 0.004, 6, 16),
      goldChain: new THREE.TorusGeometry(0.088, 0.0085, 6, 18),
      pendant: new THREE.OctahedronGeometry(0.015, 0),
      sunglassLens: new THREE.BoxGeometry(0.044, 0.02, 0.006),
      sunglassFrame: new THREE.BoxGeometry(0.118, 0.0045, 0.009),
      sunglassBridge: new THREE.BoxGeometry(0.022, 0.005, 0.008),
      earpiece: new THREE.CylinderGeometry(0.007, 0.007, 0.026, 6),
      earpieceCoil: new THREE.CylinderGeometry(0.004, 0.004, 0.14, 6),
      headphoneBand: new THREE.TorusGeometry(0.122, 0.014, 8, 16, Math.PI),
      headphoneCup: new THREE.CylinderGeometry(0.044, 0.044, 0.034, 12),
      headphoneRing: new THREE.TorusGeometry(0.034, 0.0055, 6, 14),
      headband: new THREE.TorusGeometry(0.104, 0.012, 6, 20),
      wristband: new THREE.TorusGeometry(0.037, 0.006, 6, 12),
      // Upper-crown-only hair cap (0..0.42*PI) tilted back so forehead/brows/eyes are ALWAYS 100% open!
      hairCap: new THREE.SphereGeometry(0.108, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      hairTop: new THREE.SphereGeometry(0.092, 12, 8),
      hairSide: new THREE.CapsuleGeometry(0.032, 0.14, 4, 8),
      hairBackLong: new THREE.BoxGeometry(0.195, 0.28, 0.075),
      hairBun: new THREE.SphereGeometry(0.056, 8, 8),
      hairPonytail: new THREE.ConeGeometry(0.044, 0.22, 8),
      // Upper-only cap crown (never dips over brow/eyes!)
      capCrown: new THREE.SphereGeometry(0.109, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.4),
      capBrim: new THREE.BoxGeometry(0.135, 0.01, 0.088),
      highballGlass: new THREE.CylinderGeometry(0.034, 0.028, 0.13, 10, 1, true),
      highballLiquid: new THREE.CylinderGeometry(0.03, 0.025, 0.095, 10),
      martiniStem: new THREE.CylinderGeometry(0.006, 0.006, 0.08, 6),
      martiniBase: new THREE.CylinderGeometry(0.032, 0.034, 0.008, 8),
      martiniBowl: new THREE.ConeGeometry(0.052, 0.068, 10, 1, true),
      martiniLiquid: new THREE.ConeGeometry(0.043, 0.052, 10),
      phoneBody: new THREE.BoxGeometry(0.068, 0.138, 0.01),
      phoneScreen: new THREE.PlaneGeometry(0.058, 0.122),
      shakerBody: new THREE.CylinderGeometry(0.042, 0.032, 0.18, 12),
      shakerCap: new THREE.CylinderGeometry(0.022, 0.04, 0.048, 10),
      cameraBody: new THREE.BoxGeometry(0.155, 0.105, 0.08),
      cameraPrism: new THREE.BoxGeometry(0.068, 0.036, 0.066),
      cameraGrip: new THREE.BoxGeometry(0.038, 0.102, 0.092),
      cameraLensOuter: new THREE.CylinderGeometry(0.042, 0.045, 0.155, 14),
      cameraLensInner: new THREE.CylinderGeometry(0.035, 0.035, 0.012, 12),
      cameraLensRing: new THREE.TorusGeometry(0.043, 0.0035, 6, 16),
      cameraFlashUnit: new THREE.BoxGeometry(0.066, 0.062, 0.052),
      cameraFlashBulb: new THREE.PlaneGeometry(0.054, 0.036),
      clipboardBoard: new THREE.BoxGeometry(0.22, 0.3, 0.012),
      clipboardPaper: new THREE.PlaneGeometry(0.185, 0.25),
      clipboardClip: new THREE.BoxGeometry(0.08, 0.024, 0.022),
      tabletBody: new THREE.BoxGeometry(0.21, 0.27, 0.012),
      tabletScreen: new THREE.PlaneGeometry(0.182, 0.236),
      scarf: new THREE.TorusGeometry(0.095, 0.026, 7, 16),
      coatHem: new THREE.CylinderGeometry(0.158, 0.21, 0.42, 14),
      toteBody: new THREE.BoxGeometry(0.11, 0.26, 0.26),
      toteHandle: new THREE.TorusGeometry(0.072, 0.008, 6, 12, Math.PI),
    };

    this.geo.martiniBowl.rotateX(Math.PI);
    this.geo.martiniLiquid.rotateX(Math.PI);
    this.geo.cameraLensOuter.rotateX(Math.PI / 2);
    this.geo.cameraLensInner.rotateX(Math.PI / 2);

    this.glass = new THREE.MeshStandardMaterial({
      color: 0xdff6ff,
      roughness: 0.1,
      metalness: 0.12,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    this.chrome = new THREE.MeshStandardMaterial({
      color: 0xd8dee9,
      roughness: 0.18,
      metalness: 0.92,
    });
    this.gold = new THREE.MeshStandardMaterial({
      color: 0xeac76c,
      roughness: 0.2,
      metalness: 0.9,
    });
    // Sleek semi-transparent smoked lenses so eyes remain subtly readable behind shades!
    this.darkGlassTint = new THREE.MeshStandardMaterial({
      color: 0x101322,
      roughness: 0.08,
      metalness: 0.72,
      transparent: true,
      opacity: 0.56,
    });
    this.darkGlassOpaque = new THREE.MeshStandardMaterial({
      color: 0x090a10,
      roughness: 0.1,
      metalness: 0.86,
    });
    this.sclera = new THREE.MeshStandardMaterial({
      color: 0xf4f6fa,
      roughness: 0.24,
      metalness: 0.02,
    });
    this.pupil = new THREE.MeshStandardMaterial({
      color: 0x0b0c12,
      roughness: 0.12,
      metalness: 0.18,
    });
    this.whiteShirt = new THREE.MeshStandardMaterial({
      color: 0xf0f1f7,
      roughness: 0.62,
      metalness: 0.02,
    });
    this.whiteSole = new THREE.MeshStandardMaterial({
      color: 0xe0e2ea,
      roughness: 0.55,
      metalness: 0.05,
    });
    this.furTrim = new THREE.MeshStandardMaterial({
      color: 0xf2f0f6,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.earpiece = new THREE.MeshStandardMaterial({
      color: 0xe8eef5,
      roughness: 0.32,
      metalness: 0.2,
    });
    this.phoneBody = new THREE.MeshStandardMaterial({
      color: 0x111218,
      roughness: 0.25,
      metalness: 0.65,
    });
    this.phoneScreen = new THREE.MeshStandardMaterial({
      color: 0x9fd8ff,
      emissive: 0x55aaff,
      emissiveIntensity: 1.55,
      roughness: 0.15,
    });
    this.cameraBody = new THREE.MeshStandardMaterial({
      color: 0x14151a,
      roughness: 0.36,
      metalness: 0.55,
    });
    this.cameraAccentRed = new THREE.MeshStandardMaterial({
      color: 0xcc1d2e,
      roughness: 0.3,
      metalness: 0.4,
    });
    this.clipboardBoard = new THREE.MeshStandardMaterial({
      color: 0x262932,
      roughness: 0.45,
      metalness: 0.4,
    });
    this.clipboardPaper = new THREE.MeshStandardMaterial({
      color: 0xe6e8f0,
      emissive: 0x3b4863,
      emissiveIntensity: 0.28,
      roughness: 0.8,
    });
    this.tabletScreen = new THREE.MeshStandardMaterial({
      color: 0xffd2f4,
      emissive: 0xff2a9d,
      emissiveIntensity: 1.35,
      roughness: 0.14,
    });
  }

  getMaterial(
    color: number,
    roughness = 0.72,
    metalness = 0.05,
    emissive = 0x000000,
    emissiveIntensity = 0
  ): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}_${emissive}_${emissiveIntensity.toFixed(2)}`;
    let mat = this.materials.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        emissive,
        emissiveIntensity,
      });
      this.materials.set(key, mat);
    }
    return mat;
  }

  dispose(): void {
    const geos = Object.values(this.geo) as THREE.BufferGeometry[];
    for (let i = 0; i < geos.length; i++) {
      geos[i].dispose();
    }
    this.glass.dispose();
    this.chrome.dispose();
    this.gold.dispose();
    this.darkGlassTint.dispose();
    this.darkGlassOpaque.dispose();
    this.sclera.dispose();
    this.pupil.dispose();
    this.whiteShirt.dispose();
    this.whiteSole.dispose();
    this.furTrim.dispose();
    this.earpiece.dispose();
    this.phoneBody.dispose();
    this.phoneScreen.dispose();
    this.cameraBody.dispose();
    this.cameraAccentRed.dispose();
    this.clipboardBoard.dispose();
    this.clipboardPaper.dispose();
    this.tabletScreen.dispose();
    for (const mat of this.materials.values()) {
      mat.dispose();
    }
    this.materials.clear();
  }
}

let sharedCache: SharedAvatarCache | null = null;
function getCache(): SharedAvatarCache {
  if (!sharedCache) {
    sharedCache = new SharedAvatarCache();
  }
  return sharedCache;
}

export function disposeAvatarCache(): void {
  if (sharedCache) {
    sharedCache.dispose();
    sharedCache = null;
  }
}

export function disposeAvatarRig(rig: AvatarRig): void {
  for (let i = 0; i < rig.ownedGeometries.length; i++) {
    rig.ownedGeometries[i].dispose();
  }
  rig.ownedGeometries.length = 0;
  for (let i = 0; i < rig.ownedMaterials.length; i++) {
    rig.ownedMaterials[i].dispose();
  }
  rig.ownedMaterials.length = 0;
}

const _identityMat4 = new THREE.Matrix4();

function collectStaticMeshes(
  node: THREE.Object3D,
  parentMatrix: THREE.Matrix4,
  exclude: ReadonlySet<THREE.Object3D>,
  out: Array<{ mesh: THREE.Mesh; matrix: THREE.Matrix4; directChild: boolean }>,
  isRoot: boolean
): void {
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (exclude.has(child)) continue;

    child.updateMatrix();
    const localMatrix = isRoot
      ? child.matrix.clone()
      : parentMatrix.clone().multiply(child.matrix);

    if (child instanceof THREE.Mesh) {
      out.push({ mesh: child, matrix: localMatrix, directChild: isRoot });
    } else if (child instanceof THREE.Group) {
      collectStaticMeshes(child, localMatrix, exclude, out, false);
    }
  }
}

function mergeStaticGroupMeshes(
  group: THREE.Group,
  exclude: ReadonlySet<THREE.Object3D>,
  ownedGeometries: THREE.BufferGeometry[]
): void {
  const entries: Array<{ mesh: THREE.Mesh; matrix: THREE.Matrix4; directChild: boolean }> = [];
  collectStaticMeshes(group, _identityMat4, exclude, entries, true);
  if (entries.length === 0) return;

  const byMaterial = new Map<
    THREE.Material,
    Array<{ mesh: THREE.Mesh; matrix: THREE.Matrix4; directChild: boolean }>
  >();

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const mat = e.mesh.material;
    if (Array.isArray(mat)) continue;
    let bucket = byMaterial.get(mat);
    if (!bucket) {
      bucket = [];
      byMaterial.set(mat, bucket);
    }
    bucket.push(e);
  }

  for (const [mat, bucket] of byMaterial) {
    // Keep single direct-child meshes untouched so they continue sharing SharedAvatarCache geometries
    if (bucket.length === 1 && bucket[0].directChild) continue;

    let hasIndexed = false;
    let hasNonIndexed = false;
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i].mesh.geometry.index) hasIndexed = true;
      else hasNonIndexed = true;
    }
    const forceNonIndexed = hasIndexed && hasNonIndexed;

    const prepared: THREE.BufferGeometry[] = [];
    for (let i = 0; i < bucket.length; i++) {
      const src = bucket[i].mesh.geometry;
      const g = forceNonIndexed && src.index ? src.toNonIndexed() : src.clone();
      g.applyMatrix4(bucket[i].matrix);
      prepared.push(g);
    }

    const merged = mergeGeometries(prepared, false);
    for (let i = 0; i < prepared.length; i++) {
      prepared[i].dispose();
    }

    if (merged) {
      for (let i = 0; i < bucket.length; i++) {
        bucket[i].mesh.removeFromParent();
      }
      const mergedMesh = new THREE.Mesh(merged, mat);
      group.add(mergedMesh);
      ownedGeometries.push(merged);
    }
  }

  // Prune static wrapper groups that became empty after merging
  for (let i = group.children.length - 1; i >= 0; i--) {
    const child = group.children[i];
    if (!exclude.has(child) && child instanceof THREE.Group && child.children.length === 0) {
      group.remove(child);
    }
  }
}

function buildDrinkProp(
  cache: SharedAvatarCache,
  colorHex: number,
  drinkType: 'highball' | 'martini'
): THREE.Group {
  const group = new THREE.Group();
  const liquidMat = cache.getMaterial(colorHex, 0.2, 0.05, colorHex, 1.35);

  if (drinkType === 'martini') {
    const base = new THREE.Mesh(cache.geo.martiniBase, cache.glass);
    base.position.y = 0.004;
    const stem = new THREE.Mesh(cache.geo.martiniStem, cache.glass);
    stem.position.y = 0.044;
    const bowl = new THREE.Mesh(cache.geo.martiniBowl, cache.glass);
    bowl.position.y = 0.114;
    const liquid = new THREE.Mesh(cache.geo.martiniLiquid, liquidMat);
    liquid.position.y = 0.106;
    group.add(base, stem, bowl, liquid);
  } else {
    const glass = new THREE.Mesh(cache.geo.highballGlass, cache.glass);
    glass.position.y = 0.065;
    const liquid = new THREE.Mesh(cache.geo.highballLiquid, liquidMat);
    liquid.position.y = 0.05;
    group.add(glass, liquid);
  }
  return group;
}

function buildPhoneProp(cache: SharedAvatarCache): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(cache.geo.phoneBody, cache.phoneBody);
  const screen = new THREE.Mesh(cache.geo.phoneScreen, cache.phoneScreen);
  screen.position.z = 0.0056;
  group.add(body, screen);
  return group;
}

function buildShakerProp(cache: SharedAvatarCache): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(cache.geo.shakerBody, cache.chrome);
  body.position.y = 0.04;
  const cap = new THREE.Mesh(cache.geo.shakerCap, cache.chrome);
  cap.position.y = 0.15;
  group.add(body, cap);
  return group;
}

function buildCameraProp(cache: SharedAvatarCache): {
  group: THREE.Group;
  flashMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const body = new THREE.Mesh(cache.geo.cameraBody, cache.cameraBody);
  const prism = new THREE.Mesh(cache.geo.cameraPrism, cache.cameraBody);
  prism.position.set(0, 0.065, 0.004);
  const grip = new THREE.Mesh(cache.geo.cameraGrip, cache.cameraBody);
  grip.position.set(-0.065, -0.002, 0.01);

  const lens = new THREE.Mesh(cache.geo.cameraLensOuter, cache.cameraBody);
  lens.position.set(0.006, -0.004, 0.11);
  const lensRing = new THREE.Mesh(cache.geo.cameraLensRing, cache.cameraAccentRed);
  lensRing.position.set(0.006, -0.004, 0.16);
  const lensGlass = new THREE.Mesh(cache.geo.cameraLensInner, cache.darkGlassOpaque);
  lensGlass.position.set(0.006, -0.004, 0.186);

  const flashUnit = new THREE.Mesh(cache.geo.cameraFlashUnit, cache.cameraBody);
  flashUnit.position.set(0, 0.114, 0.014);

  // Crisp emissive xenon flash lens (no permanent PointLight hurting PBR fragment shaders scene-wide!)
  const flashMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf6faff,
    emissiveIntensity: 0.15,
    roughness: 0.12,
  });
  const flashBulb = new THREE.Mesh(cache.geo.cameraFlashBulb, flashMat);
  flashBulb.position.set(0, 0.116, 0.042);

  group.add(body, prism, grip, lens, lensRing, lensGlass, flashUnit, flashBulb);
  return { group, flashMat };
}

function buildClipboardProp(cache: SharedAvatarCache): THREE.Group {
  const group = new THREE.Group();
  const board = new THREE.Mesh(cache.geo.clipboardBoard, cache.clipboardBoard);
  const paper = new THREE.Mesh(cache.geo.clipboardPaper, cache.clipboardPaper);
  paper.position.set(0, -0.008, 0.007);
  const clip = new THREE.Mesh(cache.geo.clipboardClip, cache.chrome);
  clip.position.set(0, 0.132, 0.012);
  group.add(board, paper, clip);
  return group;
}

function buildTabletProp(cache: SharedAvatarCache): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(cache.geo.tabletBody, cache.phoneBody);
  const screen = new THREE.Mesh(cache.geo.tabletScreen, cache.tabletScreen);
  screen.position.z = 0.0065;
  group.add(body, screen);
  return group;
}

function buildToteProp(cache: SharedAvatarCache, colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const mat = cache.getMaterial(colorHex, 0.52, 0.1);
  const body = new THREE.Mesh(cache.geo.toteBody, mat);
  body.position.y = -0.18;
  const handle = new THREE.Mesh(cache.geo.toteHandle, cache.gold);
  handle.rotation.y = Math.PI / 2;
  handle.position.y = -0.04;
  group.add(body, handle);
  return group;
}

function buildHair(
  cache: SharedAvatarCache,
  style: HairStyle,
  hairMat: THREE.MeshStandardMaterial
): THREE.Group {
  const hair = new THREE.Group();

  // Tilted-back crown cap (0..0.42*PI) so forehead, brows, and eyes are NEVER obscured!
  const cap = new THREE.Mesh(cache.geo.hairCap, hairMat);
  cap.scale.set(0.95, 1.04, 1.0);
  cap.rotation.x = -0.34;
  cap.position.set(0, 0.014, -0.018);
  hair.add(cap);

  if (style === 'buzz') {
    cap.scale.set(0.94, 1.02, 0.98);
    return hair;
  }

  if (style === 'shortFade') {
    const top = new THREE.Mesh(cache.geo.hairTop, hairMat);
    top.scale.set(0.84, 0.42, 0.96);
    top.position.set(0, 0.092, -0.01);
    hair.add(top);
  } else if (style === 'texturedCrop') {
    const top = new THREE.Mesh(cache.geo.hairTop, hairMat);
    top.scale.set(0.94, 0.52, 1.02);
    top.position.set(0, 0.095, -0.006);
    hair.add(top);
  } else if (style === 'bob') {
    // Side panels kept strictly behind cheekbones (z <= 0.0) so front & 3/4 face is 100% open!
    const leftSide = new THREE.Mesh(cache.geo.hairSide, hairMat);
    leftSide.position.set(0.094, -0.015, -0.032);
    const rightSide = new THREE.Mesh(cache.geo.hairSide, hairMat);
    rightSide.position.set(-0.094, -0.015, -0.032);
    const back = new THREE.Mesh(cache.geo.hairBackLong, hairMat);
    back.scale.set(0.96, 0.62, 0.88);
    back.position.set(0, -0.018, -0.078);
    hair.add(leftSide, rightSide, back);
  } else if (style === 'longWaves') {
    const leftSide = new THREE.Mesh(cache.geo.hairSide, hairMat);
    leftSide.scale.set(0.96, 1.32, 1.0);
    leftSide.position.set(0.096, -0.055, -0.034);
    const rightSide = new THREE.Mesh(cache.geo.hairSide, hairMat);
    rightSide.scale.set(0.96, 1.32, 1.0);
    rightSide.position.set(-0.096, -0.055, -0.034);
    const back = new THREE.Mesh(cache.geo.hairBackLong, hairMat);
    back.position.set(0, -0.082, -0.082);
    hair.add(leftSide, rightSide, back);
  } else if (style === 'highBun') {
    const bun = new THREE.Mesh(cache.geo.hairBun, hairMat);
    bun.position.set(0, 0.132, -0.052);
    hair.add(bun);
  } else if (style === 'ponytail') {
    const tail = new THREE.Mesh(cache.geo.hairPonytail, hairMat);
    tail.rotation.x = 0.48;
    tail.position.set(0, -0.025, -0.142);
    hair.add(tail);
  }

  return hair;
}

export function buildAvatar(appearance: AvatarAppearance): AvatarRig {
  const cache = getCache();
  const rng = mulberry32(appearance.seed);
  const outfit = appearance.outfit;

  const isDress = outfit === 'dress' || outfit === 'hostess' || outfit === 'celebrity';
  const isBouncer = outfit === 'bouncer';
  const isDJ = outfit === 'dj' || outfit === 'djNova';
  const isDJNova = outfit === 'djNova';
  const isBartender =
    outfit === 'bartender' || outfit === 'flairBartender' || outfit === 'skyBartender';
  const isFlairBartender = outfit === 'flairBartender';
  const isSkyBartender = outfit === 'skyBartender';
  const isCoatCheck = outfit === 'coatcheck';
  const isPedestrian = outfit === 'pedestrian';
  const isPaparazzi = outfit === 'paparazzi';
  const isTech = outfit === 'tech';
  const isTracksuit = outfit === 'tracksuit';
  const isHostess = outfit === 'hostess';
  const isCelebrity = outfit === 'celebrity';
  const isProducer = outfit === 'producer';

  const heightScale =
    appearance.heightScale ??
    (isBouncer ? 1.06 + rng() * 0.03 : isDress ? 0.94 + rng() * 0.06 : 0.96 + rng() * 0.09);

  const buildScale =
    appearance.buildScale ??
    (isBouncer ? 1.16 : isDress ? 0.9 : 0.95 + rng() * 0.12);

  const skinColor = pick(SKIN_TONES, rng);
  const skinMat = cache.getMaterial(skinColor, 0.56, 0.02);

  const hairColor = isCelebrity ? 0xd8d3dc : isDJNova ? 0x1b1530 : pick(HAIR_COLORS, rng);
  const hairMat = cache.getMaterial(hairColor, 0.54, 0.08);

  let topColor: number;
  let topRoughness = 0.62;
  let topMetalness = 0.06;
  let topEmissive = 0x000000;
  let topEmissiveInt = 0;
  let pantsColor: number;
  let sleeveMat: THREE.MeshStandardMaterial;
  let forearmMat: THREE.MeshStandardMaterial;

  if (isBouncer) {
    topColor = 0x101116;
    topRoughness = 0.48;
    topMetalness = 0.1;
    pantsColor = 0x0e0f14;
    const suitMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = suitMat;
    forearmMat = suitMat;
  } else if (isDJNova) {
    // Iridescent holographic violet-cyan metallic bomber!
    topColor = 0x261d48;
    topRoughness = 0.24;
    topMetalness = 0.65;
    topEmissive = 0x2a145c;
    topEmissiveInt = 0.45;
    pantsColor = 0x11121a;
    const novaMat = cache.getMaterial(topColor, topRoughness, topMetalness, topEmissive, topEmissiveInt);
    sleeveMat = novaMat;
    forearmMat = novaMat;
  } else if (isDJ) {
    topColor = 0x151622;
    topRoughness = 0.34;
    topMetalness = 0.22;
    pantsColor = 0x121319;
    const djMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = djMat;
    forearmMat = djMat;
  } else if (isFlairBartender) {
    // Rico's crisp white waistcoat + dark rolled-sleeve shirt!
    topColor = 0xe8eaf2;
    topRoughness = 0.48;
    topMetalness = 0.06;
    pantsColor = 0x121318;
    sleeveMat = cache.getMaterial(0x16171f, 0.6, 0.05);
    forearmMat = skinMat;
  } else if (isSkyBartender) {
    // Chloe's sleek midnight-navy & gold champagne bar vest!
    topColor = 0x16182c;
    topRoughness = 0.42;
    topMetalness = 0.2;
    pantsColor = 0x11121a;
    sleeveMat = cache.whiteShirt;
    forearmMat = skinMat;
  } else if (isCoatCheck) {
    // Elena's chic black-and-gold velvet coatroom attendant uniform!
    topColor = 0x171420;
    topRoughness = 0.58;
    topMetalness = 0.14;
    pantsColor = 0x121118;
    sleeveMat = cache.whiteShirt;
    forearmMat = cache.whiteShirt;
  } else if (isPedestrian) {
    // Varied urban night coats / trench coats / hoodies!
    topColor = pick([0x2d241e, 0x1d2430, 0x2a2d24, 0x382028, 0x201e26, 0x453528] as const, rng);
    topRoughness = 0.72;
    topMetalness = 0.04;
    pantsColor = pick(PANTS_COLORS, rng);
    const coatMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = coatMat;
    forearmMat = coatMat;
  } else if (isBartender) {
    topColor = 0x1b1c24;
    topRoughness = 0.54;
    pantsColor = 0x121318;
    sleeveMat = cache.whiteShirt;
    forearmMat = skinMat;
  } else if (isTracksuit) {
    // Marco's retro neon-piped athletic tracksuit
    topColor = 0x151a34;
    topRoughness = 0.42;
    topMetalness = 0.16;
    pantsColor = 0x14182e;
    const trMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = trMat;
    forearmMat = trMat;
  } else if (isHostess) {
    // Sasha's sparkling crimson & gold evening dress
    topColor = 0x991638;
    topRoughness = 0.24;
    topMetalness = 0.42;
    topEmissive = 0x3b0616;
    topEmissiveInt = 0.3;
    pantsColor = topColor;
    sleeveMat = skinMat;
    forearmMat = skinMat;
  } else if (isCelebrity) {
    // Lady Vance's shimmering silver/ivory evening coat
    topColor = 0xdce0eb;
    topRoughness = 0.28;
    topMetalness = 0.46;
    pantsColor = 0xcfd4e2;
    const celebMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = celebMat;
    forearmMat = celebMat;
  } else if (isProducer) {
    // Kairo's lush emerald velvet jacket
    topColor = 0x0f5c45;
    topRoughness = 0.66;
    topMetalness = 0.14;
    pantsColor = 0x121318;
    const prodMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = prodMat;
    forearmMat = prodMat;
  } else if (isPaparazzi) {
    topColor = pick([0x1c2028, 0x262320] as const, rng);
    topRoughness = 0.64;
    pantsColor = 0x171a22;
    const pMat = cache.getMaterial(topColor, topRoughness, 0.08);
    sleeveMat = pMat;
    forearmMat = pMat;
  } else if (isTech) {
    topColor = 0x14151a;
    topRoughness = 0.72;
    pantsColor = 0x181a20;
    const crewMat = cache.getMaterial(topColor, topRoughness, 0.05);
    sleeveMat = crewMat;
    forearmMat = skinMat;
  } else if (outfit === 'suit') {
    topColor = pick([0x141724, 0x1e1928, 0x16161b, 0x261a24] as const, rng);
    topRoughness = 0.48;
    topMetalness = 0.1;
    pantsColor = topColor;
    const suitMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = suitMat;
    forearmMat = suitMat;
  } else if (outfit === 'dress') {
    topColor = pick(DRESS_COLORS, rng);
    topRoughness = 0.3;
    topMetalness = 0.28;
    pantsColor = topColor;
    sleeveMat = skinMat;
    forearmMat = skinMat;
  } else if (outfit === 'jacket') {
    topColor = pick(JACKET_COLORS, rng);
    topRoughness = 0.32;
    topMetalness = 0.18;
    pantsColor = pick(PANTS_COLORS, rng);
    const jMat = cache.getMaterial(topColor, topRoughness, topMetalness);
    sleeveMat = jMat;
    forearmMat = jMat;
  } else {
    topColor = pick(TOP_COLORS, rng);
    topRoughness = 0.6;
    pantsColor = pick(PANTS_COLORS, rng);
    const tMat = cache.getMaterial(topColor, topRoughness, 0.06);
    sleeveMat = tMat;
    forearmMat = rng() > 0.45 ? skinMat : tMat;
  }

  const torsoMat = cache.getMaterial(topColor, topRoughness, topMetalness, topEmissive, topEmissiveInt);
  const pantsMat = cache.getMaterial(pantsColor, 0.66, 0.04);
  const legLowerMat = isDress ? (isCelebrity ? skinMat : rng() > 0.4 ? skinMat : cache.getMaterial(0x17141d, 0.55, 0.05)) : pantsMat;
  const shoeMat = isTracksuit
    ? cache.getMaterial(0xebedf5, 0.36, 0.1)
    : cache.getMaterial(pick(SHOE_COLORS, rng), 0.3, 0.18);
  const isSneaker =
    outfit === 'jacket' || outfit === 'smartCasual' || isPaparazzi || isTech || isDJ || isTracksuit;

  const root = new THREE.Group();
  root.scale.set(1, heightScale, 1);

  const baseHipY = 0.94;
  const hips = new THREE.Group();
  hips.position.set(0, baseHipY, 0);
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(cache.geo.pelvis, isDress ? torsoMat : pantsMat);
  pelvisMesh.scale.set(buildScale * (isDress ? 1.02 : 0.98), 1, 0.78);
  hips.add(pelvisMesh);

  if (isDress) {
    const skirt = new THREE.Mesh(cache.geo.skirt, torsoMat);
    skirt.scale.set(buildScale, 1, 0.84);
    skirt.position.y = -0.18;
    hips.add(skirt);

    const belt = new THREE.Mesh(cache.geo.belt, cache.gold);
    belt.scale.set(buildScale * 0.94, 0.72, 0.74);
    belt.position.y = 0.07;
    hips.add(belt);
  } else if (isPedestrian) {
    // Long urban trench/overcoat skirt hem
    const coatHem = new THREE.Mesh(cache.geo.coatHem, torsoMat);
    coatHem.scale.set(buildScale, 1, 0.82);
    coatHem.position.y = -0.15;
    hips.add(coatHem);
  } else if (!isBartender) {
    const beltMat = cache.getMaterial(0x0c0c10, 0.28, 0.15);
    const belt = new THREE.Mesh(cache.geo.belt, beltMat);
    belt.scale.set(buildScale * 0.99, 1, 0.76);
    belt.position.y = 0.068;
    const buckle = new THREE.Mesh(cache.geo.beltBuckle, isBouncer || outfit === 'suit' ? cache.chrome : cache.gold);
    buckle.position.set(0, 0.068, 0.114);
    hips.add(belt, buckle);
  }

  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0);
  hips.add(torso);

  const waistMesh = new THREE.Mesh(cache.geo.waist, torsoMat);
  waistMesh.scale.set(buildScale * (isDress ? 0.85 : 0.98), 1, 0.72);
  waistMesh.position.y = 0.105;
  torso.add(waistMesh);

  const chestMesh = new THREE.Mesh(cache.geo.chest, torsoMat);
  chestMesh.scale.set(buildScale * (isDress ? 0.9 : 1.04), 1, 0.74);
  chestMesh.position.y = 0.335;
  torso.add(chestMesh);

  // Outfit-specific tailored torso details
  if (isBouncer || outfit === 'suit') {
    const shirt = new THREE.Mesh(cache.geo.shirtV, cache.whiteShirt);
    shirt.position.set(0, 0.345, 0.122);
    torso.add(shirt);

    const lCollar = new THREE.Mesh(cache.geo.collarFlap, cache.whiteShirt);
    lCollar.position.set(0.036, 0.455, 0.112);
    lCollar.rotation.z = -0.35;
    const rCollar = new THREE.Mesh(cache.geo.collarFlap, cache.whiteShirt);
    rCollar.position.set(-0.036, 0.455, 0.112);
    rCollar.rotation.z = 0.35;
    torso.add(lCollar, rCollar);

    const tieColor = isBouncer ? 0x0b0b10 : pick([0x66122c, 0x13284a, 0x16161c, 0x3b184a] as const, rng);
    const tieMat = cache.getMaterial(tieColor, 0.36, 0.16);
    const tie = new THREE.Mesh(cache.geo.tie, tieMat);
    tie.position.set(0, 0.315, 0.138);
    const knot = new THREE.Mesh(cache.geo.tieKnot, tieMat);
    knot.position.set(0, 0.435, 0.138);
    torso.add(tie, knot);

    const leftLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    leftLapel.position.set(0.07 * buildScale, 0.34, 0.126);
    leftLapel.rotation.z = -0.18;
    const rightLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    rightLapel.position.set(-0.07 * buildScale, 0.34, 0.126);
    rightLapel.rotation.z = 0.18;
    const pocketSq = new THREE.Mesh(cache.geo.pocketSquare, cache.whiteShirt);
    pocketSq.position.set(0.095 * buildScale, 0.34, 0.132);
    pocketSq.rotation.z = 0.08;
    torso.add(leftLapel, rightLapel, pocketSq);

    for (let b = 0; b < 2; b++) {
      const btn = new THREE.Mesh(cache.geo.button, cache.chrome);
      btn.position.set(0, 0.17 - b * 0.065, 0.118);
      torso.add(btn);
    }
  } else if (isCoatCheck) {
    const shirt = new THREE.Mesh(cache.geo.shirtV, cache.whiteShirt);
    shirt.position.set(0, 0.35, 0.122);
    const lLapel = new THREE.Mesh(cache.geo.lapel, cache.gold);
    lLapel.scale.set(0.65, 0.92, 0.8);
    lLapel.position.set(0.064 * buildScale, 0.34, 0.126);
    lLapel.rotation.z = -0.18;
    const rLapel = new THREE.Mesh(cache.geo.lapel, cache.gold);
    rLapel.scale.set(0.65, 0.92, 0.8);
    rLapel.position.set(-0.064 * buildScale, 0.34, 0.126);
    rLapel.rotation.z = 0.18;
    torso.add(shirt, lLapel, rLapel);
    for (let b = 0; b < 3; b++) {
      const btn = new THREE.Mesh(cache.geo.button, cache.gold);
      btn.position.set(0, 0.24 - b * 0.06, 0.122);
      torso.add(btn);
    }
  } else if (isPedestrian) {
    const scarfColor = pick([0x8c1e34, 0x224a5e, 0xc29864, 0x3b2a4a, 0xd4d2dc] as const, rng);
    const scarf = new THREE.Mesh(cache.geo.scarf, cache.getMaterial(scarfColor, 0.85, 0.02));
    scarf.rotation.x = Math.PI * 0.48;
    scarf.position.set(0, 0.46, 0.01);
    const lLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    lLapel.position.set(0.072 * buildScale, 0.34, 0.124);
    lLapel.rotation.z = -0.22;
    const rLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    rLapel.position.set(-0.072 * buildScale, 0.34, 0.124);
    rLapel.rotation.z = 0.22;
    torso.add(scarf, lLapel, rLapel);
  } else if (isBartender) {
    const shirt = new THREE.Mesh(cache.geo.shirtV, isFlairBartender ? cache.getMaterial(0x16171f, 0.6, 0.04) : cache.whiteShirt);
    shirt.position.set(0, 0.35, 0.122);
    torso.add(shirt);

    const bowMat = isSkyBartender
      ? cache.gold
      : cache.getMaterial(isFlairBartender ? 0xc9183e : 0x8c1638, 0.34, 0.16);
    const bLeft = new THREE.Mesh(cache.geo.bowtieWing, bowMat);
    bLeft.position.set(0.018, 0.445, 0.132);
    bLeft.rotation.z = 0.15;
    const bRight = new THREE.Mesh(cache.geo.bowtieWing, bowMat);
    bRight.position.set(-0.018, 0.445, 0.132);
    bRight.rotation.z = -0.15;
    torso.add(bLeft, bRight);

    for (let b = 0; b < 3; b++) {
      const btn = new THREE.Mesh(cache.geo.button, cache.gold);
      btn.position.set(0, 0.25 - b * 0.062, 0.122);
      torso.add(btn);
    }

    const apronMat = cache.getMaterial(0x101116, 0.76, 0.03);
    const apron = new THREE.Mesh(cache.geo.apronFront, apronMat);
    apron.scale.set(buildScale, 1, 1);
    apron.position.set(0, -0.08, 0.118);
    hips.add(apron);
  } else if (isDJ) {
    const cyanTrim = cache.getMaterial(0x00f0ff, 0.22, 0.25, 0x00e5ff, 1.45);
    const zip = new THREE.Mesh(cache.geo.tie, cyanTrim);
    zip.scale.set(0.45, 1.45, 0.6);
    zip.position.set(0, 0.28, 0.136);
    torso.add(zip);

    if (isDJNova) {
      // Glowing magenta neon shoulder & lapel accents for DJ Nova!
      const magTrim = cache.getMaterial(0xff2a9d, 0.22, 0.25, 0xff2a9d, 1.55);
      const lPipe = new THREE.Mesh(cache.geo.stripeBar, magTrim);
      lPipe.position.set(0.115 * buildScale, 0.32, 0.112);
      lPipe.rotation.z = -0.12;
      const rPipe = new THREE.Mesh(cache.geo.stripeBar, magTrim);
      rPipe.position.set(-0.115 * buildScale, 0.32, 0.112);
      rPipe.rotation.z = 0.12;
      torso.add(lPipe, rPipe);
    }
  } else if (isTracksuit) {
    // Marco's retro neon-piped tracksuit stripes!
    const cyanPipe = cache.getMaterial(0x00f0ff, 0.25, 0.15, 0x00e5ff, 1.35);
    const magPipe = cache.getMaterial(0xff2a9d, 0.25, 0.15, 0xff2a9d, 1.35);
    const zip = new THREE.Mesh(cache.geo.tie, cache.whiteShirt);
    zip.scale.set(0.35, 1.6, 0.55);
    zip.position.set(0, 0.27, 0.134);
    const sL = new THREE.Mesh(cache.geo.stripeBar, cyanPipe);
    sL.position.set(0.115 * buildScale, 0.31, 0.11);
    const sR = new THREE.Mesh(cache.geo.stripeBar, magPipe);
    sR.position.set(-0.115 * buildScale, 0.31, 0.11);
    torso.add(zip, sL, sR);
  } else if (isProducer) {
    // Kairo's emerald velvet jacket over dark tee + thick gold chain!
    const tee = new THREE.Mesh(cache.geo.shirtV, cache.getMaterial(0x14151a, 0.72, 0.02));
    tee.scale.set(1.08, 1.25, 1);
    tee.position.set(0, 0.3, 0.118);
    const lLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    lLapel.position.set(0.072 * buildScale, 0.34, 0.125);
    lLapel.rotation.z = -0.2;
    const rLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    rLapel.position.set(-0.072 * buildScale, 0.34, 0.125);
    rLapel.rotation.z = 0.2;
    const chain = new THREE.Mesh(cache.geo.goldChain, cache.gold);
    chain.rotation.x = Math.PI * 0.35;
    chain.position.set(0, 0.395, 0.068);
    const pend = new THREE.Mesh(cache.geo.pendant, cache.gold);
    pend.scale.setScalar(1.25);
    pend.position.set(0, 0.32, 0.136);
    torso.add(tee, lLapel, rLapel, chain, pend);
  } else if (isCelebrity) {
    // Lady Vance's plush white fur-trim collar & sparkling necklace!
    const collarSkin = new THREE.Mesh(cache.geo.shirtV, skinMat);
    collarSkin.scale.set(0.96, 0.36, 0.9);
    collarSkin.position.set(0, 0.43, 0.114);
    const furCollar = new THREE.Mesh(cache.geo.furCollar, cache.furTrim);
    furCollar.rotation.x = Math.PI * 0.48;
    furCollar.scale.set(1.28, 1.0, 0.9);
    furCollar.position.set(0, 0.455, 0.005);
    const diamondMat = cache.getMaterial(0xffffff, 0.1, 0.9, 0xdff6ff, 0.9);
    const chain = new THREE.Mesh(cache.geo.necklace, diamondMat);
    chain.rotation.x = Math.PI * 0.44;
    chain.position.set(0, 0.435, 0.04);
    const pend = new THREE.Mesh(cache.geo.pendant, diamondMat);
    pend.scale.setScalar(1.15);
    pend.position.set(0, 0.402, 0.116);
    torso.add(collarSkin, furCollar, chain, pend);
  } else if (isHostess) {
    // Sasha's sparkling crimson/gold dress + metallic gold evening wrap!
    const collarSkin = new THREE.Mesh(cache.geo.shirtV, skinMat);
    collarSkin.scale.set(1.05, 0.35, 0.9);
    collarSkin.position.set(0, 0.43, 0.114);
    const wrap = new THREE.Mesh(cache.geo.shawlWrap, cache.gold);
    wrap.rotation.x = Math.PI * 0.46;
    wrap.scale.set(1.06, 0.85, 0.88);
    wrap.position.set(0, 0.38, -0.005);
    const neckChain = new THREE.Mesh(cache.geo.necklace, cache.gold);
    neckChain.rotation.x = Math.PI * 0.44;
    neckChain.position.set(0, 0.445, 0.036);
    torso.add(collarSkin, wrap, neckChain);
  } else if (outfit === 'jacket' || isPaparazzi) {
    const innerColor = isPaparazzi ? 0x24262f : pick(TOP_COLORS, rng);
    const innerTee = new THREE.Mesh(cache.geo.shirtV, cache.getMaterial(innerColor, 0.68, 0.03));
    innerTee.scale.set(1.12, 1.24, 1);
    innerTee.position.set(0, 0.3, 0.118);
    torso.add(innerTee);

    const lLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    lLapel.position.set(0.075 * buildScale, 0.35, 0.124);
    lLapel.rotation.z = -0.26;
    const rLapel = new THREE.Mesh(cache.geo.lapel, torsoMat);
    rLapel.position.set(-0.075 * buildScale, 0.35, 0.124);
    rLapel.rotation.z = 0.26;
    torso.add(lLapel, rLapel);
  } else if (isDress) {
    const collarSkin = new THREE.Mesh(cache.geo.shirtV, skinMat);
    collarSkin.scale.set(1.05, 0.34, 0.9);
    collarSkin.position.set(0, 0.43, 0.114);
    torso.add(collarSkin);

    const neckChain = new THREE.Mesh(cache.geo.necklace, cache.gold);
    neckChain.rotation.x = Math.PI * 0.44;
    neckChain.position.set(0, 0.445, 0.036);
    const pend = new THREE.Mesh(cache.geo.pendant, cache.gold);
    pend.position.set(0, 0.415, 0.112);
    torso.add(neckChain, pend);
  }

  // Optional Press / Backstage / VIP Lanyard Badge
  if (appearance.hasLanyard ?? (isPaparazzi || isTech)) {
    const lColor = appearance.lanyardColor ?? (isPaparazzi ? 0xff2a9d : 0x00f0ff);
    const strapMat = cache.getMaterial(lColor, 0.45, 0.1, lColor, 0.6);
    const badgeMat = cache.getMaterial(0xf4f6ff, 0.28, 0.1, lColor, 0.75);
    const strap = new THREE.Mesh(cache.geo.lanyardStrap, strapMat);
    strap.scale.set(0.75, 1.35, 0.35);
    strap.position.set(0, 0.34, 0.115);
    const badge = new THREE.Mesh(cache.geo.lanyardBadge, badgeMat);
    badge.position.set(0, 0.2, 0.145);
    torso.add(strap, badge);
  }

  // Studio headphones resting cleanly around neck (for Kairo — keeps face 100% open!)
  if (appearance.hasNeckHeadphones ?? isProducer) {
    const hpMat = cache.getMaterial(0x161822, 0.28, 0.65);
    const ledMat = cache.getMaterial(0x38ff9c, 0.2, 0.2, 0x38ff9c, 1.4);
    const collarBand = new THREE.Mesh(cache.geo.headphoneBand, hpMat);
    collarBand.rotation.x = Math.PI * 0.56;
    collarBand.scale.set(0.95, 0.85, 0.95);
    collarBand.position.set(0, 0.455, -0.02);
    const lCup = new THREE.Mesh(cache.geo.headphoneCup, hpMat);
    lCup.rotation.z = Math.PI * 0.32;
    lCup.position.set(0.088, 0.43, 0.085);
    const lRing = new THREE.Mesh(cache.geo.headphoneRing, ledMat);
    lRing.position.set(0.092, 0.43, 0.106);
    const rCup = new THREE.Mesh(cache.geo.headphoneCup, hpMat);
    rCup.rotation.z = -Math.PI * 0.32;
    rCup.position.set(-0.088, 0.43, 0.085);
    const rRing = new THREE.Mesh(cache.geo.headphoneRing, ledMat);
    rRing.position.set(-0.092, 0.43, 0.106);
    torso.add(collarBand, lCup, lRing, rCup, rRing);
  }

  // Neck & Head
  const neck = new THREE.Group();
  neck.position.set(0, 0.47, 0);
  torso.add(neck);

  const neckMesh = new THREE.Mesh(cache.geo.neck, skinMat);
  neckMesh.position.y = 0.04;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.085, 0);
  neck.add(head);

  // Sculpted head cranium (center at y = 0.092, front surface at z = +0.100)
  const headMesh = new THREE.Mesh(cache.geo.head, skinMat);
  headMesh.scale.set(0.92, 1.06, 0.96);
  headMesh.position.y = 0.092;
  head.add(headMesh);

  // Subtle sculpted chin contour (recessed behind lips so mouth is 100% proud!)
  const jawMesh = new THREE.Mesh(cache.geo.jaw, skinMat);
  jawMesh.scale.set(0.86, 0.72, 0.82);
  jawMesh.position.set(0, 0.028, 0.015);
  head.add(jawMesh);

  // Ears (+ hoop earrings for stylish evening outfits)
  const leftEar = new THREE.Mesh(cache.geo.ear, skinMat);
  leftEar.scale.set(0.55, 1.1, 0.7);
  leftEar.position.set(0.095, 0.09, -0.008);
  const rightEar = new THREE.Mesh(cache.geo.ear, skinMat);
  rightEar.scale.set(0.55, 1.1, 0.7);
  rightEar.position.set(-0.095, 0.09, -0.008);
  head.add(leftEar, rightEar);

  if (isDress || (outfit === 'smartCasual' && rng() < 0.25)) {
    const earMat = isCelebrity ? cache.chrome : cache.gold;
    const lEarring = new THREE.Mesh(cache.geo.earring, earMat);
    lEarring.rotation.y = Math.PI / 2;
    lEarring.position.set(0.098, 0.066, -0.006);
    const rEarring = new THREE.Mesh(cache.geo.earring, earMat);
    rEarring.rotation.y = Math.PI / 2;
    rEarring.position.set(-0.098, 0.066, -0.006);
    head.add(lEarring, rEarring);
  }

  // Sculpted Nose (proud on +Z)
  const noseBridge = new THREE.Mesh(cache.geo.noseBridge, skinMat);
  noseBridge.position.set(0, 0.088, 0.098);
  noseBridge.rotation.x = -0.18;
  const noseTip = new THREE.Mesh(cache.geo.noseTip, skinMat);
  noseTip.position.set(0, 0.074, 0.109);
  head.add(noseBridge, noseTip);

  // Expressive Eyes (white sclera + distinct dark iris/pupil + crisp angled eyebrows — 100% proud & unobscured!)
  const lSclera = new THREE.Mesh(cache.geo.sclera, cache.sclera);
  lSclera.scale.set(1.18, 0.82, 0.55);
  lSclera.position.set(0.035, 0.102, 0.094);
  const rSclera = new THREE.Mesh(cache.geo.sclera, cache.sclera);
  rSclera.scale.set(1.18, 0.82, 0.55);
  rSclera.position.set(-0.035, 0.102, 0.094);

  const lPupil = new THREE.Mesh(cache.geo.pupil, cache.pupil);
  lPupil.scale.set(0.95, 0.95, 0.55);
  lPupil.position.set(0.035, 0.102, 0.099);
  const rPupil = new THREE.Mesh(cache.geo.pupil, cache.pupil);
  rPupil.scale.set(0.95, 0.95, 0.55);
  rPupil.position.set(-0.035, 0.102, 0.099);

  const leftBrow = new THREE.Mesh(cache.geo.brow, hairMat);
  leftBrow.position.set(0.036, 0.123, 0.096);
  leftBrow.rotation.z = -0.07;
  const rightBrow = new THREE.Mesh(cache.geo.brow, hairMat);
  rightBrow.position.set(-0.036, 0.123, 0.096);
  rightBrow.rotation.z = 0.07;
  head.add(lSclera, rSclera, lPupil, rPupil, leftBrow, rightBrow);

  // Mouth / Lips (cleanly proud at z = 0.094)
  const useLipstick = appearance.hasLipstick ?? (isDress && (isHostess || isCelebrity || rng() < 0.72));
  const lipColor = useLipstick ? pick(LIPSTICK_COLORS, rng) : 0x99584f;
  const lipMat = cache.getMaterial(lipColor, useLipstick ? 0.26 : 0.62, 0.05);
  const lips = new THREE.Mesh(cache.geo.lips, lipMat);
  lips.position.set(0, 0.046, 0.094);
  head.add(lips);

  // Strictly low chin-beard / neat mustache (well below mouth y = 0.046 — NEVER mask-like!)
  const hasBeard =
    appearance.hasBeard ??
    (!isDress && (isBouncer ? rng() < 0.55 : isTech ? true : rng() < 0.22));
  if (hasBeard) {
    const chinBeard = new THREE.Mesh(cache.geo.chinBeard, hairMat);
    chinBeard.scale.set(0.84, 0.72, 0.85);
    chinBeard.position.set(0, 0.026, 0.022);
    const stache = new THREE.Mesh(cache.geo.mustache, hairMat);
    stache.position.set(0, 0.059, 0.096);
    head.add(chinBeard, stache);
  }

  // Hairstyle (tilted back crown cap + rear-positioned sides = 100% open face!)
  const defaultHairStyles: HairStyle[] = isDress
    ? ['bob', 'longWaves', 'highBun', 'ponytail']
    : isBouncer
      ? ['buzz', 'shortFade']
      : ['shortFade', 'texturedCrop', 'bob', 'longWaves', 'highBun', 'ponytail', 'buzz'];
  const hairStyle = appearance.hairStyle ?? pick(defaultHairStyles, rng);
  const hairGroup = buildHair(cache, hairStyle, hairMat);
  hairGroup.position.y = 0.092;
  head.add(hairGroup);

  // Pushed-back neon athletic headband for Marco (above brows, face 100% open!)
  if (appearance.hasHeadband ?? isTracksuit) {
    const hbMat = cache.getMaterial(0xff2a9d, 0.35, 0.1, 0xff2a9d, 0.9);
    const hb = new THREE.Mesh(cache.geo.headband, hbMat);
    hb.rotation.x = Math.PI * 0.42;
    hb.position.set(0, 0.148, -0.008);
    head.add(hb);
  }

  // Upper-only cap for paparazzi/tech (tilted back so brows & eyes are completely clear!)
  if (isPaparazzi || isTech) {
    const capMat = cache.getMaterial(isPaparazzi ? 0x14151c : 0x1a1d26, 0.65, 0.05);
    const capCrown = new THREE.Mesh(cache.geo.capCrown, capMat);
    capCrown.scale.set(0.95, 1.0, 1.0);
    capCrown.rotation.x = -0.28;
    capCrown.position.set(0, 0.114, -0.016);
    const capBrim = new THREE.Mesh(cache.geo.capBrim, capMat);
    capBrim.position.set(0, 0.156, isTech ? -0.104 : 0.095);
    capBrim.rotation.x = isTech ? 0.16 : -0.18; // tilted slightly up in front!
    head.add(capCrown, capBrim);
  }

  // Sleek, thin-framed semi-transparent sunglasses — ONLY on Bouncers + explicit appearances (NOT most dancers!)
  if (appearance.hasSunglasses ?? isBouncer) {
    const glasses = new THREE.Group();
    const lLens = new THREE.Mesh(cache.geo.sunglassLens, cache.darkGlassTint);
    lLens.position.set(0.036, 0.102, 0.108);
    const rLens = new THREE.Mesh(cache.geo.sunglassLens, cache.darkGlassTint);
    rLens.position.set(-0.036, 0.102, 0.108);
    const frameBar = new THREE.Mesh(cache.geo.sunglassFrame, cache.chrome);
    frameBar.position.set(0, 0.113, 0.107);
    const bridge = new THREE.Mesh(cache.geo.sunglassBridge, cache.chrome);
    bridge.position.set(0, 0.104, 0.108);
    glasses.add(lLens, rLens, frameBar, bridge);
    head.add(glasses);
  }

  // Bouncer security earpiece
  if (isBouncer) {
    const bud = new THREE.Mesh(cache.geo.earpiece, cache.earpiece);
    bud.position.set(-0.102, 0.088, -0.002);
    const coil = new THREE.Mesh(cache.geo.earpieceCoil, cache.earpiece);
    coil.position.set(-0.094, 0.016, -0.018);
    coil.rotation.z = -0.18;
    head.add(bud, coil);
  }

  // Over-ear Studio DJ Headphones with glowing LED accent rings
  let headphoneLedMat: THREE.MeshStandardMaterial | null = null;
  if (appearance.hasHeadphones ?? isDJ) {
    const hp = new THREE.Group();
    const hpMat = cache.getMaterial(0x161720, 0.28, 0.68);
    headphoneLedMat = new THREE.MeshStandardMaterial({
      color: isDJNova ? 0xff2a9d : 0x00f0ff,
      emissive: isDJNova ? 0xff2a9d : 0x00f0ff,
      emissiveIntensity: 1.85,
      roughness: 0.18,
    });

    const band = new THREE.Mesh(cache.geo.headphoneBand, hpMat);
    band.position.set(0, 0.102, -0.006);
    hp.add(band);

    const lCup = new THREE.Mesh(cache.geo.headphoneCup, hpMat);
    lCup.rotation.z = Math.PI / 2;
    lCup.position.set(0.114, 0.092, -0.006);
    const lRing = new THREE.Mesh(cache.geo.headphoneRing, headphoneLedMat);
    lRing.rotation.y = Math.PI / 2;
    lRing.position.set(0.132, 0.092, -0.006);

    const rCup = new THREE.Mesh(cache.geo.headphoneCup, hpMat);
    rCup.rotation.z = Math.PI / 2;
    rCup.position.set(-0.114, 0.092, -0.006);
    const rRing = new THREE.Mesh(cache.geo.headphoneRing, headphoneLedMat);
    rRing.rotation.y = Math.PI / 2;
    rRing.position.set(-0.132, 0.092, -0.006);

    hp.add(lCup, lRing, rCup, rRing);
    head.add(hp);
  }

  // Arms
  const shoulderX = 0.205 * buildScale;
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(shoulderX, 0.42, 0);
  torso.add(leftShoulder);

  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(-shoulderX, 0.42, 0);
  torso.add(rightShoulder);

  const armScale = isBouncer ? 1.15 : isDress ? 0.88 : 0.98;

  const buildArm = (shoulder: THREE.Group, isRight: boolean): THREE.Group => {
    const cap = new THREE.Mesh(cache.geo.shoulderCap, sleeveMat);
    cap.scale.setScalar(armScale);
    shoulder.add(cap);

    const upper = new THREE.Mesh(cache.geo.upperArm, sleeveMat);
    upper.scale.set(armScale, 1, armScale);
    upper.position.y = -0.14;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(cache.geo.jointCap, forearmMat);
    elbowCap.scale.setScalar(armScale * 0.96);
    elbow.add(elbowCap);

    const fore = new THREE.Mesh(cache.geo.forearm, forearmMat);
    fore.scale.set(armScale, 1, armScale);
    fore.position.y = -0.125;
    elbow.add(fore);

    if (isCelebrity) {
      // Plush white fur-trim wrist cuffs on Lady Vance's coat!
      const cuff = new THREE.Mesh(cache.geo.wristband, cache.furTrim);
      cuff.scale.set(1.25, 1.25, 2.5);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.22;
      elbow.add(cuff);
    }

    const hand = new THREE.Mesh(cache.geo.hand, skinMat);
    hand.scale.set(0.85 * armScale, 1.05, 0.72 * armScale);
    hand.position.y = -0.265;
    elbow.add(hand);

    if (
      !isRight &&
      !isCelebrity &&
      (appearance.hasWristband ?? (!isBouncer && !isBartender && !isPaparazzi && rng() < 0.36))
    ) {
      const wbColor = appearance.wristbandColor ?? pick(WRISTBAND_COLORS, rng);
      const wbMat = cache.getMaterial(wbColor, 0.25, 0.1, wbColor, 1.5);
      const wb = new THREE.Mesh(cache.geo.wristband, wbMat);
      wb.rotation.x = Math.PI / 2;
      wb.position.y = -0.22;
      elbow.add(wb);
    }

    return elbow;
  };

  const leftElbow = buildArm(leftShoulder, false);
  const rightElbow = buildArm(rightShoulder, true);

  // Hand props
  let drinkGroup: THREE.Group | null = null;
  if (appearance.includeDrinkProp) {
    const drinkColor = appearance.drinkColor ?? pick(DRINK_COLORS, rng);
    const drinkType = appearance.drinkType ?? (rng() > 0.45 ? 'highball' : 'martini');
    drinkGroup = buildDrinkProp(cache, drinkColor, drinkType);
    drinkGroup.position.set(0, -0.27, 0.035);
    drinkGroup.rotation.x = Math.PI * 0.44;
    rightElbow.add(drinkGroup);
  }

  let phoneGroup: THREE.Group | null = null;
  if (appearance.includePhoneProp) {
    phoneGroup = buildPhoneProp(cache);
    phoneGroup.position.set(0, -0.27, 0.032);
    phoneGroup.rotation.set(-0.35, 0.15, 0);
    leftElbow.add(phoneGroup);
  }

  let shakerGroup: THREE.Group | null = null;
  if (appearance.includeShakerProp) {
    shakerGroup = buildShakerProp(cache);
    shakerGroup.position.set(0, -0.27, 0.035);
    shakerGroup.rotation.x = Math.PI * 0.32;
    rightElbow.add(shakerGroup);
  }

  let cameraGroup: THREE.Group | null = null;
  let cameraFlashMat: THREE.MeshStandardMaterial | null = null;
  if (appearance.includeCameraProp) {
    const cam = buildCameraProp(cache);
    cameraGroup = cam.group;
    cameraFlashMat = cam.flashMat;
    cameraGroup.position.set(0.08, -0.27, 0.05);
    cameraGroup.rotation.set(Math.PI * 0.48, 0, 0);
    rightElbow.add(cameraGroup);
  }

  let clipboardGroup: THREE.Group | null = null;
  if (appearance.includeClipboardProp) {
    clipboardGroup = buildClipboardProp(cache);
    clipboardGroup.position.set(-0.02, -0.27, 0.04);
    clipboardGroup.rotation.set(-0.4, 0.15, 0.08);
    leftElbow.add(clipboardGroup);
  }

  let tabletGroup: THREE.Group | null = null;
  if (appearance.includeTabletProp) {
    tabletGroup = buildTabletProp(cache);
    tabletGroup.position.set(-0.02, -0.26, 0.045);
    tabletGroup.rotation.set(-0.38, 0.16, 0.05);
    leftElbow.add(tabletGroup);
  }

  if (appearance.includeToteProp) {
    const toteColor = pick([0x241d26, 0x452c22, 0x1b2b36] as const, rng);
    const tote = buildToteProp(cache, toteColor);
    tote.position.set(0.03, -0.24, 0.0);
    rightElbow.add(tote);
  }

  // Legs
  const hipX = 0.095 * (isBouncer ? 1.08 : 1.0);
  const leftHip = new THREE.Group();
  leftHip.position.set(hipX, -0.02, 0);
  hips.add(leftHip);

  const rightHip = new THREE.Group();
  rightHip.position.set(-hipX, -0.02, 0);
  hips.add(rightHip);

  const legScale = isBouncer ? 1.1 : isDress ? 0.88 : 0.98;

  const buildLeg = (hip: THREE.Group): THREE.Group => {
    const thigh = new THREE.Mesh(cache.geo.thigh, isDress ? legLowerMat : pantsMat);
    thigh.scale.set(legScale, 1, legScale);
    thigh.position.y = -0.22;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(cache.geo.jointCap, legLowerMat);
    kneeCap.scale.setScalar(legScale * 1.25);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(cache.geo.shin, legLowerMat);
    shin.scale.set(legScale, 1, legScale);
    shin.position.y = -0.21;
    knee.add(shin);

    const shoe = new THREE.Mesh(cache.geo.shoe, shoeMat);
    shoe.position.set(0, -0.446, 0.045);
    knee.add(shoe);

    if (isSneaker) {
      const sole = new THREE.Mesh(cache.geo.shoeSole, cache.whiteSole);
      sole.position.set(0, -0.473, 0.046);
      knee.add(sole);
    }

    const toe = new THREE.Mesh(cache.geo.shoeToe, shoeMat);
    toe.scale.set(1.0, 0.62, 1.15);
    toe.position.set(0, -0.452, 0.135);
    knee.add(toe);

    return knee;
  };

  const leftKnee = buildLeg(leftHip);
  const rightKnee = buildLeg(rightHip);

  // Per-bone static geometry merging grouped by material (cuts ~3,200 NPC meshes -> ~900 draw calls)
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  if (headphoneLedMat) ownedMaterials.push(headphoneLedMat);
  if (cameraFlashMat) ownedMaterials.push(cameraFlashMat);

  const emptyExclude = new Set<THREE.Object3D>();
  const leftElbowExclude = new Set<THREE.Object3D>();
  if (phoneGroup) leftElbowExclude.add(phoneGroup);
  if (clipboardGroup) leftElbowExclude.add(clipboardGroup);
  if (tabletGroup) leftElbowExclude.add(tabletGroup);

  const rightElbowExclude = new Set<THREE.Object3D>();
  if (drinkGroup) rightElbowExclude.add(drinkGroup);
  if (shakerGroup) rightElbowExclude.add(shakerGroup);
  if (cameraGroup) rightElbowExclude.add(cameraGroup);

  mergeStaticGroupMeshes(hips, new Set<THREE.Object3D>([torso, leftHip, rightHip]), ownedGeometries);
  mergeStaticGroupMeshes(
    torso,
    new Set<THREE.Object3D>([neck, leftShoulder, rightShoulder]),
    ownedGeometries
  );
  mergeStaticGroupMeshes(neck, new Set<THREE.Object3D>([head]), ownedGeometries);
  mergeStaticGroupMeshes(head, emptyExclude, ownedGeometries);
  mergeStaticGroupMeshes(leftShoulder, new Set<THREE.Object3D>([leftElbow]), ownedGeometries);
  mergeStaticGroupMeshes(leftElbow, leftElbowExclude, ownedGeometries);
  mergeStaticGroupMeshes(rightShoulder, new Set<THREE.Object3D>([rightElbow]), ownedGeometries);
  mergeStaticGroupMeshes(rightElbow, rightElbowExclude, ownedGeometries);
  mergeStaticGroupMeshes(leftHip, new Set<THREE.Object3D>([leftKnee]), ownedGeometries);
  mergeStaticGroupMeshes(leftKnee, emptyExclude, ownedGeometries);
  mergeStaticGroupMeshes(rightHip, new Set<THREE.Object3D>([rightKnee]), ownedGeometries);
  mergeStaticGroupMeshes(rightKnee, emptyExclude, ownedGeometries);

  // Also merge static sub-primitives inside toggleable hand props
  if (drinkGroup) mergeStaticGroupMeshes(drinkGroup, emptyExclude, ownedGeometries);
  if (phoneGroup) mergeStaticGroupMeshes(phoneGroup, emptyExclude, ownedGeometries);
  if (shakerGroup) mergeStaticGroupMeshes(shakerGroup, emptyExclude, ownedGeometries);
  if (cameraGroup) mergeStaticGroupMeshes(cameraGroup, emptyExclude, ownedGeometries);
  if (clipboardGroup) mergeStaticGroupMeshes(clipboardGroup, emptyExclude, ownedGeometries);
  if (tabletGroup) mergeStaticGroupMeshes(tabletGroup, emptyExclude, ownedGeometries);

  return {
    root,
    hips,
    torso,
    neck,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    rightHip,
    rightKnee,
    baseHipY,
    heightScale,
    drinkGroup,
    phoneGroup,
    shakerGroup,
    cameraGroup,
    clipboardGroup,
    tabletGroup,
    headphoneLedMat,
    cameraFlashMat,
    ownedGeometries,
    ownedMaterials,
    setDrinkVisible(visible: boolean) {
      if (drinkGroup) drinkGroup.visible = visible;
    },
    setPhoneVisible(visible: boolean) {
      if (phoneGroup) phoneGroup.visible = visible;
    },
    setShakerVisible(visible: boolean) {
      if (shakerGroup) shakerGroup.visible = visible;
    },
  };
}
