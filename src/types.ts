import * as THREE from 'three';

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  id?: string;
  active?: boolean;
}

export interface CircleCollider {
  id: string;
  x: number;
  y: number; // floor elevation of the entity
  z: number;
  radius: number;
  active: boolean;
}

export interface NPCCollisionAudit {
  npcCount: number;
  overlappingPairs: number;
  minPairDistance: number;
  overlapDetails: string[];
}

export interface HeldDrinkState {
  name: string;
  colorHex: number;
  sipsRemaining: number;
  maxSips: number;
}

export type CostumeId =
  | 'midnight-tux'
  | 'cyber-rave'
  | 'velvet-glamour'
  | 'street-icon'
  | 'after-hours-gold';

export interface PlayerLoadout {
  drink: HeldDrinkState | null;
  hasVipPass: boolean;
  hasBackstagePass: boolean;
  hasGlowstick: boolean;
  glowstickColor: number;
  hasShades: boolean;
  coatChecked: boolean;
  coatTicketNumber: number | null;
  costume: CostumeId;
  romancePartner: string | null;
  isDancing: boolean;
}

export type LightingProgram =
  | 'neon-pulse'
  | 'cyber-strobe'
  | 'velvet-chill'
  | 'rave-overdrive';

export type IntoxicationStage =
  | 'sober'
  | 'warmed-up'
  | 'euphoric'
  | 'tipsy'
  | 'sloshed'
  | 'blackout';

export interface IntoxicationState {
  drinksConsumed: number; // 0..10 (+1/3 per sip)
  level: number; // 0..1 scaled from drink 3 -> 10
  stage: IntoxicationStage;
  isBeingRemoved: boolean;
}

export interface Interactable {
  id: string;
  label: string;
  position: THREE.Vector3;
  radius: number;
  getLabel?: () => string;
  onInteract: (ctx: InteractionContext) => void;
}

export type MilestoneId =
  | 'coat-check'
  | 'vip-access'
  | 'partner-dance'
  | 'romance'
  | 'dmx-console'
  | 'ruby-scratch'
  | 'ramen'
  | 'vinyl-secret'
  | 'arcade-play'
  | 'all-zones';

export type AcousticZone =
  | 'exterior'
  | 'vestibule'
  | 'interior'
  | 'backrooms'
  | 'mezzanine'
  | 'arcade'
  | 'ruby';

export interface NightStats {
  milestones: MilestoneId[];
  visitedZones: AudioReactiveState['acousticZone'][];
  drinksConsumed: number;
  arcadeHighScore: number;
  nightTimeLabel: string;
}

export interface PlayerCombatState {
  active: boolean;
  stage: 'none' | 'disagreement' | 'brawl' | 'ko-player' | 'ko-opponent' | 'security-eject';
  opponentId: string | null;
  opponentName: string | null;
  playerComposure: number;
  opponentComposure: number;
  indoorPunchesThrown: number;
  isBlocking: boolean;
  koDazeLevel: number;
}

export type SfxId =
  | 'water'
  | 'dryer'
  | 'arcade'
  | 'scratch'
  | 'romance'
  | 'whistle'
  | 'bell'
  | 'ramen'
  | 'flush'
  | 'sparkler'
  | 'cab'
  | 'cue'
  | 'argue'
  | 'punch'
  | 'block'
  | 'hit-stagger'
  | 'ko-bell';

export interface InteractionContext {
  showToast: (text: string, duration?: number) => void;
  giveDrink: (drinkName: string, colorHex: number) => void;
  cycleTrack: () => string;
  setVipAccess: (granted: boolean) => void;
  hasVipAccess: () => boolean;
  giveAccessory: (
    item: 'glowstick' | 'vip-pass' | 'backstage-pass' | 'shades',
    colorHex?: number
  ) => void;
  triggerHypeBurst: () => void;
  triggerPaparazzi: (headline?: string) => void;
  soberUp: (drinksAmount: number) => void;
  getIntoxication: () => IntoxicationState;
  toggleCoatCheck: () => { checked: boolean; ticketNumber: number | null };
  cycleLightingProgram: () => { id: LightingProgram; label: string };
  playSfx: (sfx: SfxId) => void;
  setRomancePartner: (name: string) => void;
  consumeDrinkForGift: () => string | null;
  toggleDance: () => boolean;
  cycleCostume: () => CostumeId;
  triggerPhotoBooth: () => void;
  openArcadeRhythm: (cabinetName: string) => void;
  callCabEnding: () => void;
  unlockBonusTrack: () => boolean;
  toggleShadesVisor: () => boolean;
  triggerBottleService: () => void;
  triggerDjBuildup: () => void;
  nudgeDjTempo: () => number;
  triggerDjCuePad: (padIndex: number) => void;
  markMilestone: (id: MilestoneId) => void;
  getPlayerElevation: () => number;
}

export interface DoorController {
  id: 'exterior' | 'vestibule' | 'vip' | 'backstage' | 'restrooms' | 'arcade' | 'ruby';
  position: THREE.Vector3;
  isOpen: boolean;
  openness: number; // 0..1
  locked: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  pulseOpenForNPC: (duration?: number) => void;
}

export interface AudioReactiveState {
  started: boolean;
  muted: boolean;
  volume: number;
  trackIndex: number;
  trackName: string;
  bpm: number;
  bass: number;
  mid: number;
  high: number;
  energy: number;
  beatPhase: number;
  barPhase: number;
  isBeat: boolean;
  isDrop: boolean;
  section: 'groove' | 'breakdown' | 'buildup' | 'drop';
  buildupProgress: number;
  dropTriggered: boolean;
  fftBands: Float32Array;
  acousticZone:
    | 'exterior'
    | 'vestibule'
    | 'interior'
    | 'backrooms'
    | 'mezzanine'
    | 'arcade'
    | 'ruby';
}

export interface TextureLibrary {
  asphalt: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  leather: THREE.CanvasTexture;
  velvet: THREE.CanvasTexture;
  metal: THREE.CanvasTexture;
  acousticPanel: THREE.CanvasTexture;
  signTexture: (
    text: string,
    color: string,
    bg?: string,
    width?: number,
    height?: number
  ) => THREE.CanvasTexture;
  dispose?: () => void;
}
