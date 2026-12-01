import * as THREE from 'three';
import { MEZZANINE_Y, PLAYER_RADIUS } from '../config/layout';
import type {
  AABB,
  AudioReactiveState,
  CircleCollider,
  DoorController,
  Interactable,
  NPCCollisionAudit,
} from '../types';
import { buildAvatar, type AvatarRig, type OutfitStyle } from './avatarBuilder';

export interface BrawlEvent {
  type: 'start' | 'whistle' | 'ejected';
  message: string;
}

export type DanceStyle =
  | 'deepGroove'
  | 'clubBounce'
  | 'smoothSway'
  | 'handsUpHype'
  | 'chillNod'
  | 'breakdance';

type NPCRole =
  | 'bouncer-entrance'
  | 'bouncer-vip'
  | 'bouncer-patrol'
  | 'dj'
  | 'ruby-dj'
  | 'bartender'
  | 'sky-bartender'
  | 'coatcheck'
  | 'restroom-attendant'
  | 'pedestrian'
  | 'paparazzi'
  | 'hostess'
  | 'backstage-artist'
  | 'stage-tech'
  | 'restroom-guest'
  | 'arcade-guest'
  | 'ruby-dancer'
  | 'queue'
  | 'dancer'
  | 'bar-patron'
  | 'vip-guest'
  | 'mezzanine-guest';

type NPCAction =
  | 'bouncer-idle'
  | 'bouncer-wave'
  | 'bouncer-breakup'
  | 'brawl-fight'
  | 'dj-perform'
  | 'bartender-patrol'
  | 'bartender-wipe'
  | 'bartender-shake'
  | 'bartender-flair'
  | 'bartender-pour'
  | 'bartender-serve'
  | 'sky-bartender-work'
  | 'coatcheck-idle'
  | 'coatcheck-hang'
  | 'pedestrian-walk'
  | 'pedestrian-admire'
  | 'paparazzi-shoot'
  | 'hostess-greet'
  | 'backstage-seated'
  | 'tech-inspect'
  | 'restroom-mirror'
  | 'arcade-play'
  | 'queue-wait'
  | 'walking'
  | 'coatcheck-pause'
  | 'errand-pause'
  | 'dancing'
  | 'partner-dance'
  | 'bar-stand'
  | 'bar-seated'
  | 'vip-seated'
  | 'vip-stand'
  | 'mezzanine-chill';

type NPCZone =
  | 'street'
  | 'queue'
  | 'vestibule'
  | 'dancefloor'
  | 'bar'
  | 'vip'
  | 'mezzanine'
  | 'restrooms'
  | 'backstage'
  | 'arcade'
  | 'ruby';

interface Waypoint {
  x: number;
  z: number;
  floorY: number;
  doorId?: DoorController['id'];
}

interface PoseTarget {
  hipY: number;
  hipRotY: number;
  hipRotZ: number;
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  headX: number;
  headY: number;
  headZ: number;
  lShoulderX: number;
  lShoulderY: number;
  lShoulderZ: number;
  lElbowX: number;
  rShoulderX: number;
  rShoulderY: number;
  rShoulderZ: number;
  rElbowX: number;
  lHipX: number;
  lHipZ: number;
  lKneeX: number;
  rHipX: number;
  rHipZ: number;
  rKneeX: number;
}

interface NPCEntity {
  id: string;
  role: NPCRole;
  action: NPCAction;
  nextAction: NPCAction;
  rig: AvatarRig;
  x: number;
  z: number;
  floorY: number;
  targetFloorY: number;
  yaw: number;
  targetYaw: number;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  homeFloorY: number;
  walkSpeed: number;
  walkCycle: number;
  waypoints: Waypoint[];
  phaseOffset: number;
  energyScale: number;
  danceStyle: DanceStyle;
  stateTimer: number;
  sipTimer: number;
  gestureTimer: number;
  chatReactTimer: number;
  flashPulse: number;
  ambientFlashTimer: number;
  hasDrink: boolean;
  hasPhone: boolean;
  lockedToSpot: boolean;
  radius: number;
  fixed: boolean;
  canYield: boolean;
  queueSlot: number;
  spotIndex: number;
  mezzSpotIndex: number;
  minZBound: number;
  maxZBound: number;
  // V5 Multi-Area Activity Brain & Pedestrian state
  energy: number;
  thirst: number;
  social: number;
  activityTimer: number;
  zone: NPCZone;
  pedDir: 1 | -1;
  pedLaneZ: number;
  pedMinX: number;
  pedMaxX: number;
  postPauseWaypoints: Waypoint[];
  postPauseAction: NPCAction;
  postPauseYaw: number;
  postPauseFloorY: number;
  pauseTriggerCoatCheck: boolean;
  // V6 Anti-Stuck Detector, Social/Romance & Partner Dance
  socialName: string;
  affinity: number; // 0..4
  isRomanceable: boolean;
  partnerDanceActive: boolean;
  stuckCheckTimer: number;
  lastCheckX: number;
  lastCheckZ: number;
  stuckAccum: number;
  evadeTimer: number;
  evadeDirX: number;
  evadeDirZ: number;
}

interface HeartParticle {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
}

interface ActiveBrawl {
  phase: 'confrontation' | 'breakup' | 'escort';
  timer: number;
  instigator: NPCEntity;
  target: NPCEntity;
  centerX: number;
  centerZ: number;
  targetHomeX: number;
  targetHomeZ: number;
  targetHomeYaw: number;
  ejectedEventSent: boolean;
}

// Reusable module-level scratch pose (ZERO per-frame allocations)
const _pose: PoseTarget = {
  hipY: 0.94,
  hipRotY: 0,
  hipRotZ: 0,
  torsoX: 0,
  torsoY: 0,
  torsoZ: 0,
  headX: 0,
  headY: 0,
  headZ: 0,
  lShoulderX: 0,
  lShoulderY: 0,
  lShoulderZ: 0,
  lElbowX: 0,
  rShoulderX: 0,
  rShoulderY: 0,
  rShoulderZ: 0,
  rElbowX: 0,
  lHipX: 0,
  lHipZ: 0,
  lKneeX: 0,
  rHipX: 0,
  rHipZ: 0,
  rKneeX: 0,
};

const SIDEWALK_Y = 0.005;
const FLOOR_Y = 0.0;
const DANCE_FLOOR_Y = 0.02;
const STAGE_Y = 1.1;
const VIP_Y = 0.35;
const MEZZ_Y = MEZZANINE_Y; // 3.2

interface MezzanineSpot {
  x: number;
  z: number;
  yaw: number;
  stairSide: 'west' | 'east';
  occupiedBy: string | null;
}

function createMezzanineSpots(): MezzanineSpot[] {
  // All spots cleanly clear of DMX console (0, 2.25), stairwells (±4.8..±11.2, z=3.8..5.9),
  // West sofas (-12.6, z=-4.5..-0.5), and East Sky Bar (x=11.7..13.8, z=-4.5..-1.5)
  return [
    { x: -2.6, z: 2.55, yaw: Math.PI, stairSide: 'west', occupiedBy: null },
    { x: 2.8, z: 2.55, yaw: Math.PI, stairSide: 'east', occupiedBy: null },
    { x: -10.2, z: -2.6, yaw: Math.PI * 0.45, stairSide: 'west', occupiedBy: null },
    { x: -10.1, z: 0.3, yaw: Math.PI * 0.72, stairSide: 'west', occupiedBy: null },
    { x: 10.3, z: -3.2, yaw: Math.PI * 0.5, stairSide: 'east', occupiedBy: null },
    // 3 open spare spots for patrons climbing the grand stairs from Level 1!
    { x: 9.8, z: -0.9, yaw: -Math.PI * 0.5, stairSide: 'east', occupiedBy: null },
    { x: -4.4, z: 2.65, yaw: Math.PI, stairSide: 'west', occupiedBy: null },
    { x: -10.2, z: -5.2, yaw: Math.PI * 0.45, stairSide: 'west', occupiedBy: null },
  ];
}

const QUEUE_SLOTS: ReadonlyArray<{ x: number; z: number; yaw: number }> = [
  { x: -2.15, z: 12.15, yaw: Math.PI * 0.44 },
  { x: -3.05, z: 12.22, yaw: Math.PI * 0.48 },
  { x: -3.95, z: 12.12, yaw: Math.PI * 0.52 },
  { x: -4.85, z: 12.25, yaw: Math.PI * 0.46 },
  { x: -5.75, z: 12.15, yaw: Math.PI * 0.5 },
];

interface DanceSpot {
  x: number;
  z: number;
  yaw: number;
  style: DanceStyle;
  occupiedBy: string | null;
}

function createDanceSpots(): DanceSpot[] {
  // All spots kept cleanly clear of front-corner DJ stage stairs (x = ±3.5..±5.5, z = -9.5..-7.7)
  const raw: Array<[number, number, number, DanceStyle]> = [
    [-2.4, -6.7, Math.PI - 0.18, 'handsUpHype'],
    [-0.9, -7.0, Math.PI + 0.05, 'clubBounce'],
    [0.7, -6.9, Math.PI - 0.08, 'handsUpHype'],
    [2.3, -6.6, Math.PI + 0.22, 'deepGroove'],
    [-3.7, -5.2, Math.PI - 0.32, 'smoothSway'],
    [-1.8, -5.1, Math.PI - 0.12, 'clubBounce'],
    [0.0, -5.3, Math.PI, 'deepGroove'],
    [1.7, -5.0, Math.PI + 0.14, 'smoothSway'],
    [3.6, -5.2, Math.PI + 0.35, 'clubBounce'],
    [-4.1, -3.2, Math.PI - 0.38, 'chillNod'],
    [-2.3, -3.4, Math.PI * 0.65, 'smoothSway'],
    [-1.25, -3.1, -Math.PI * 0.35, 'deepGroove'],
    [0.6, -3.4, Math.PI + 0.08, 'handsUpHype'],
    [2.4, -3.1, Math.PI + 0.22, 'clubBounce'],
    [4.1, -3.3, Math.PI + 0.42, 'chillNod'],
    [-3.4, -1.1, Math.PI - 0.28, 'deepGroove'],
    [-1.5, -1.2, Math.PI - 0.1, 'smoothSway'],
    [1.4, -1.1, Math.PI + 0.15, 'clubBounce'],
    [3.3, -1.3, Math.PI + 0.3, 'handsUpHype'],
    [-2.8, 0.7, Math.PI - 0.2, 'chillNod'],
    [2.6, 0.6, Math.PI + 0.22, 'deepGroove'],
    [-0.3, -1.6, Math.PI, 'smoothSway'],
  ];
  return raw.map(([x, z, yaw, style]) => ({ x, z, yaw, style, occupiedBy: null }));
}

interface BarStandSpot {
  x: number;
  z: number;
  yaw: number;
  occupiedBy: string | null;
}

function createBarStandSpots(): BarStandSpot[] {
  return [
    { x: -7.05, z: -3.3, yaw: -Math.PI * 0.5, occupiedBy: null },
    { x: -7.05, z: -1.55, yaw: -Math.PI * 0.46, occupiedBy: null },
    { x: -7.05, z: 0.4, yaw: -Math.PI * 0.54, occupiedBy: null },
    { x: -7.05, z: 2.75, yaw: -Math.PI * 0.5, occupiedBy: null },
  ];
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function resetPose(baseHipY: number): void {
  _pose.hipY = baseHipY;
  _pose.hipRotY = 0;
  _pose.hipRotZ = 0;
  _pose.torsoX = 0;
  _pose.torsoY = 0;
  _pose.torsoZ = 0;
  _pose.headX = 0;
  _pose.headY = 0;
  _pose.headZ = 0;
  _pose.lShoulderX = 0;
  _pose.lShoulderY = 0;
  _pose.lShoulderZ = 0.08;
  _pose.lElbowX = -0.15;
  _pose.rShoulderX = 0;
  _pose.rShoulderY = 0;
  _pose.rShoulderZ = -0.08;
  _pose.rElbowX = -0.15;
  _pose.lHipX = 0;
  _pose.lHipZ = 0.02;
  _pose.lKneeX = 0;
  _pose.rHipX = 0;
  _pose.rHipZ = -0.02;
  _pose.rKneeX = 0;
}

function applyDampedPose(rig: AvatarRig, dt: number, lambda = 11): void {
  rig.hips.position.y = damp(rig.hips.position.y, _pose.hipY, lambda, dt);
  rig.hips.rotation.y = damp(rig.hips.rotation.y, _pose.hipRotY, lambda, dt);
  rig.hips.rotation.z = damp(rig.hips.rotation.z, _pose.hipRotZ, lambda, dt);

  rig.torso.rotation.x = damp(rig.torso.rotation.x, _pose.torsoX, lambda, dt);
  rig.torso.rotation.y = damp(rig.torso.rotation.y, _pose.torsoY, lambda, dt);
  rig.torso.rotation.z = damp(rig.torso.rotation.z, _pose.torsoZ, lambda, dt);

  rig.head.rotation.x = damp(rig.head.rotation.x, _pose.headX, lambda, dt);
  rig.head.rotation.y = damp(rig.head.rotation.y, _pose.headY, lambda, dt);
  rig.head.rotation.z = damp(rig.head.rotation.z, _pose.headZ, lambda, dt);

  rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, _pose.lShoulderX, lambda, dt);
  rig.leftShoulder.rotation.y = damp(rig.leftShoulder.rotation.y, _pose.lShoulderY, lambda, dt);
  rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, _pose.lShoulderZ, lambda, dt);
  rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, _pose.lElbowX, lambda, dt);

  rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, _pose.rShoulderX, lambda, dt);
  rig.rightShoulder.rotation.y = damp(rig.rightShoulder.rotation.y, _pose.rShoulderY, lambda, dt);
  rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, _pose.rShoulderZ, lambda, dt);
  rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, _pose.rElbowX, lambda, dt);

  rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, _pose.lHipX, lambda, dt);
  rig.leftHip.rotation.z = damp(rig.leftHip.rotation.z, _pose.lHipZ, lambda, dt);
  rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, _pose.lKneeX, lambda, dt);

  rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, _pose.rHipX, lambda, dt);
  rig.rightHip.rotation.z = damp(rig.rightHip.rotation.z, _pose.rHipZ, lambda, dt);
  rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, _pose.rKneeX, lambda, dt);
}

export class NPCManager {
  readonly interactables: Interactable[] = [];
  private readonly npcs: NPCEntity[] = [];
  private readonly collisionCircles: CircleCollider[] = [];
  private readonly worldColliders: readonly AABB[];
  private readonly doorMap = new Map<DoorController['id'], DoorController>();
  private readonly danceSpots = createDanceSpots();
  private readonly barStandSpots = createBarStandSpots();
  private readonly mezzanineSpots = createMezzanineSpots();

  private entranceBouncer!: NPCEntity;
  private vipBouncer!: NPCEntity;
  private patrolBouncer!: NPCEntity;
  private djNpc!: NPCEntity;
  private rubyDjNpc!: NPCEntity;
  private readonly bartenders: NPCEntity[] = [];
  private readonly paparazzi: NPCEntity[] = [];
  private elenaCoatCheck!: NPCEntity;
  private chloeSkyBartender!: NPCEntity;
  private sashaHostess!: NPCEntity;
  private backstageArtist!: NPCEntity;
  private stageTech!: NPCEntity;
  private restroomGuest!: NPCEntity;
  private restroomAttendant!: NPCEntity;
  private chatDancer!: NPCEntity;
  private chatVipGuest!: NPCEntity;
  private zaraSkyMuse!: NPCEntity;
  private julianArcade!: NPCEntity;
  private ariaRuby!: NPCEntity;

  // Dedicated Escort Bouncer (hidden until triggered at max intoxication -> zero idle draw cost)
  private escortBouncerRig!: AvatarRig;
  private escortActive = false;
  private escortElapsed = 0;
  private currentIntoxication = 0;
  private playerDancingNow = false;

  // V6 Romance Heart Sparkle Pool (pre-allocated, zero GC!)
  private readonly heartPool: HeartParticle[] = [];
  // V6 Occasional Brawl & Security Removal state
  private activeBrawl: ActiveBrawl | null = null;
  private brawlTimer = 58.0;
  private readonly brawlEvents: BrawlEvent[] = [];
  private activePartnerNpc: NPCEntity | null = null;

  private queueAdmitTimer = 11.0;
  private swapTimer = 15.0;
  private activityBrainTimer = 8.5;
  private lastTrackIndex = -1;
  private djTrackReactTimer = 0;
  private hypeBurstTimer = 0;
  private paparazziBurstTimer = 0;
  private playerWasOnStage = false;

  private readonly dialogueIdx = new Map<string, number>();
  private readonly latestPlayerPos = new THREE.Vector3(0, 1.68, 21.5);

  constructor(scene: THREE.Scene, doors: DoorController[], worldColliders: readonly AABB[] = []) {
    this.worldColliders = worldColliders;
    for (const d of doors) {
      this.doorMap.set(d.id, d);
    }

    const group = new THREE.Group();
    group.name = 'NPC_Crowd_System';
    scene.add(group);

    this.initHeartPool(group);
    this.spawnBouncers(group);
    this.spawnEscortBouncer(group);
    this.spawnDJ(group);
    this.spawnBartenders(group);
    this.spawnPaparazzi(group);
    this.spawnStreetPedestrians(group);
    this.spawnCoatCheckElena(group);
    this.spawnMezzanineNPCs(group);
    this.spawnSashaHostess(group);
    this.spawnBackRoomsNPCs(group);
    this.spawnArcadeAndRubyNPCs(group);
    this.spawnQueueGuests(group);
    this.spawnDanceFloorCrowd(group);
    this.spawnBarPatrons(group);
    this.spawnVIPGuests(group);

    // Ensure guaranteed zero initial overlaps & populate pre-allocated CircleCollider[]
    this.resolvePairwiseSeparation(3);
    this.syncCollisionCircles();

    this.registerInteractables();
  }

  private initHeartPool(parent: THREE.Group): void {
    const geo = new THREE.OctahedronGeometry(0.055, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff69b4,
      emissive: 0xff2a9d,
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.2,
    });
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      parent.add(mesh);
      this.heartPool.push({
        mesh,
        active: false,
        age: 0,
        maxAge: 2.0,
        vx: 0,
        vy: 0.7,
        vz: 0,
        phase: i * 0.7,
      });
    }
  }

  private spawnHeartBurst(x: number, y: number, z: number, count = 8): void {
    let spawned = 0;
    for (let i = 0; i < this.heartPool.length && spawned < count; i++) {
      const p = this.heartPool[i];
      if (p.active) continue;
      const angle = (spawned / count) * Math.PI * 2 + (x + z) * 0.3;
      p.active = true;
      p.age = 0;
      p.maxAge = 1.8 + (spawned % 3) * 0.35;
      p.vx = Math.cos(angle) * (0.22 + (spawned % 2) * 0.12);
      p.vy = 0.65 + (spawned % 3) * 0.16;
      p.vz = Math.sin(angle) * (0.22 + (spawned % 2) * 0.12);
      p.mesh.position.set(x + Math.cos(angle) * 0.25, y + 1.35, z + Math.sin(angle) * 0.25);
      p.mesh.scale.setScalar(1.0);
      p.mesh.visible = true;
      spawned++;
    }
  }

  private updateHeartPool(dt: number, elapsed: number): void {
    for (let i = 0; i < this.heartPool.length; i++) {
      const p = this.heartPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const u = p.age / p.maxAge;
      p.mesh.position.x += (p.vx + Math.sin(elapsed * 4.5 + p.phase) * 0.12) * dt;
      p.mesh.position.y += p.vy * (1 - u * 0.45) * dt;
      p.mesh.position.z += (p.vz + Math.cos(elapsed * 4.5 + p.phase) * 0.12) * dt;
      p.mesh.rotation.y += dt * 3.5;
      const s = u < 0.2 ? u / 0.2 : Math.max(0.01, 1 - (u - 0.2) / 0.8);
      p.mesh.scale.setScalar(s);
    }
  }

  get npcCount(): number {
    return this.npcs.length;
  }

  getCollisionCircles(): readonly CircleCollider[] {
    return this.collisionCircles;
  }

  getCollisionAudit(): NPCCollisionAudit {
    const count = this.collisionCircles.length;
    let overlappingPairs = 0;
    let minPairDistance = Infinity;
    const overlapDetails: string[] = [];

    for (let i = 0; i < count; i++) {
      const a = this.collisionCircles[i];
      if (!a.active) continue;
      for (let j = i + 1; j < count; j++) {
        const b = this.collisionCircles[j];
        if (!b.active) continue;
        if (Math.abs(a.y - b.y) >= 1.1) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < minPairDistance) {
          minPairDistance = dist;
        }
        const minAllowed = a.radius + b.radius - 0.02;
        if (dist < minAllowed) {
          overlappingPairs++;
          overlapDetails.push(
            `${a.id} <-> ${b.id}: dist=${dist.toFixed(3)}m < ${(a.radius + b.radius).toFixed(2)}m`
          );
        }
      }
    }

    return {
      npcCount: count,
      overlappingPairs,
      minPairDistance: Number.isFinite(minPairDistance) ? Number(minPairDistance.toFixed(3)) : 999,
      overlapDetails,
    };
  }

  private nextLine(key: string, lines: readonly string[]): string {
    const idx = this.dialogueIdx.get(key) ?? 0;
    this.dialogueIdx.set(key, (idx + 1) % lines.length);
    return lines[idx % lines.length];
  }

  private createBaseEntity(
    partial: Omit<
      NPCEntity,
      | 'walkCycle'
      | 'waypoints'
      | 'chatReactTimer'
      | 'flashPulse'
      | 'ambientFlashTimer'
      | 'lockedToSpot'
      | 'radius'
      | 'fixed'
      | 'canYield'
      | 'mezzSpotIndex'
      | 'minZBound'
      | 'maxZBound'
      | 'energy'
      | 'thirst'
      | 'social'
      | 'activityTimer'
      | 'zone'
      | 'pedDir'
      | 'pedLaneZ'
      | 'pedMinX'
      | 'pedMaxX'
      | 'postPauseWaypoints'
      | 'postPauseAction'
      | 'postPauseYaw'
      | 'postPauseFloorY'
      | 'pauseTriggerCoatCheck'
      | 'socialName'
      | 'affinity'
      | 'isRomanceable'
      | 'partnerDanceActive'
      | 'stuckCheckTimer'
      | 'lastCheckX'
      | 'lastCheckZ'
      | 'stuckAccum'
      | 'evadeTimer'
      | 'evadeDirX'
      | 'evadeDirZ'
    > &
      Partial<
        Pick<
          NPCEntity,
          | 'lockedToSpot'
          | 'radius'
          | 'fixed'
          | 'canYield'
          | 'mezzSpotIndex'
          | 'minZBound'
          | 'maxZBound'
          | 'ambientFlashTimer'
          | 'energy'
          | 'thirst'
          | 'social'
          | 'activityTimer'
          | 'zone'
          | 'pedDir'
          | 'pedLaneZ'
          | 'pedMinX'
          | 'pedMaxX'
          | 'socialName'
          | 'isRomanceable'
        >
      >
  ): NPCEntity {
    const role = partial.role;
    const action = partial.action;
    const isSeated =
      action === 'bar-seated' || action === 'vip-seated' || action === 'backstage-seated';
    const isHeavyStation =
      role === 'bouncer-entrance' ||
      role === 'bouncer-vip' ||
      role === 'bouncer-patrol' ||
      role === 'dj' ||
      role === 'ruby-dj' ||
      role === 'bartender' ||
      role === 'sky-bartender' ||
      role === 'coatcheck' ||
      role === 'restroom-attendant';
    const isAnchoredRole =
      isSeated ||
      isHeavyStation ||
      role === 'paparazzi' ||
      role === 'hostess' ||
      role === 'stage-tech' ||
      role === 'restroom-guest';

    const defaultRadius = isSeated ? 0.28 : isHeavyStation ? 0.34 : 0.3;
    const defaultFixed = isAnchoredRole || Boolean(partial.lockedToSpot);
    const defaultCanYield =
      !isAnchoredRole && !partial.lockedToSpot && role !== 'queue' && role !== 'pedestrian';

    const defaultZone: NPCZone =
      role === 'pedestrian' || role === 'paparazzi' || role === 'bouncer-entrance'
        ? 'street'
        : role === 'queue'
          ? 'queue'
          : role === 'coatcheck'
            ? 'vestibule'
            : role === 'mezzanine-guest' || role === 'sky-bartender'
              ? 'mezzanine'
              : role === 'bar-patron' || role === 'bartender'
                ? 'bar'
                : role === 'vip-guest' || role === 'bouncer-vip'
                  ? 'vip'
                  : role === 'restroom-guest' || role === 'restroom-attendant'
                    ? 'restrooms'
                    : role === 'backstage-artist' || role === 'stage-tech'
                      ? 'backstage'
                      : role === 'arcade-guest'
                        ? 'arcade'
                        : role === 'ruby-dancer' || role === 'ruby-dj'
                          ? 'ruby'
                          : 'dancefloor';

    return {
      walkCycle: 0,
      waypoints: [],
      chatReactTimer: 0,
      flashPulse: 0,
      ambientFlashTimer: 0,
      lockedToSpot: false,
      radius: partial.radius ?? defaultRadius,
      fixed: partial.fixed ?? defaultFixed,
      canYield: partial.canYield ?? defaultCanYield,
      mezzSpotIndex: -1,
      minZBound: 0,
      maxZBound: 0,
      energy: 0.65,
      thirst: 0.35,
      social: 0.6,
      activityTimer: 16 + (partial.phaseOffset % 1) * 14,
      zone: partial.zone ?? defaultZone,
      pedDir: 1,
      pedLaneZ: 15.22,
      pedMinX: -16.5,
      pedMaxX: 16.5,
      postPauseWaypoints: [],
      postPauseAction: partial.action,
      postPauseYaw: partial.homeYaw,
      postPauseFloorY: partial.homeFloorY,
      pauseTriggerCoatCheck: false,
      socialName: partial.socialName ?? 'Club Regular',
      affinity: 0,
      isRomanceable: partial.isRomanceable ?? false,
      partnerDanceActive: false,
      stuckCheckTimer: 1.2,
      lastCheckX: partial.x,
      lastCheckZ: partial.z,
      stuckAccum: 0,
      evadeTimer: 0,
      evadeDirX: 0,
      evadeDirZ: 0,
      ...partial,
    };
  }

  private addNPC(entity: NPCEntity, parent: THREE.Group): void {
    entity.rig.root.position.set(entity.x, entity.floorY, entity.z);
    entity.rig.root.rotation.y = entity.yaw;
    parent.add(entity.rig.root);
    this.npcs.push(entity);
    this.collisionCircles.push({
      id: entity.id,
      x: entity.x,
      y: entity.floorY,
      z: entity.z,
      radius: entity.radius,
      active: true,
    });
  }

  private spawnBouncers(parent: THREE.Group): void {
    const entRig = buildAvatar({
      seed: 1001,
      outfit: 'bouncer',
      heightScale: 1.07,
      buildScale: 1.16,
      hairStyle: 'buzz',
      hasSunglasses: true,
      hasBeard: true,
    });
    this.entranceBouncer = this.createBaseEntity({
      id: 'bouncer-entrance',
      role: 'bouncer-entrance',
      action: 'bouncer-idle',
      nextAction: 'bouncer-idle',
      rig: entRig,
      x: 1.55,
      z: 11.1,
      floorY: SIDEWALK_Y,
      targetFloorY: SIDEWALK_Y,
      yaw: 0.14,
      targetYaw: 0.14,
      homeX: 1.55,
      homeZ: 11.1,
      homeYaw: 0.14,
      homeFloorY: SIDEWALK_Y,
      walkSpeed: 1.3,
      phaseOffset: 0,
      energyScale: 0.4,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
    });
    this.addNPC(this.entranceBouncer, parent);

    const vipRig = buildAvatar({
      seed: 1002,
      outfit: 'bouncer',
      heightScale: 1.06,
      buildScale: 1.15,
      hairStyle: 'shortFade',
      hasSunglasses: true,
      hasBeard: false,
    });
    this.vipBouncer = this.createBaseEntity({
      id: 'bouncer-vip',
      role: 'bouncer-vip',
      action: 'bouncer-idle',
      nextAction: 'bouncer-idle',
      rig: vipRig,
      x: 6.9,
      z: 1.6,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: -Math.PI * 0.36,
      targetYaw: -Math.PI * 0.36,
      homeX: 6.9,
      homeZ: 1.6,
      homeYaw: -Math.PI * 0.36,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.3,
      phaseOffset: 0.4,
      energyScale: 0.5,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
    });
    this.addNPC(this.vipBouncer, parent);

    // 3. Dedicated Security Patrol Bouncer watching the main floor at (-3.2, 0, 2.8) — breaks up brawls!
    const patrolRig = buildAvatar({
      seed: 1003,
      outfit: 'bouncer',
      heightScale: 1.07,
      buildScale: 1.17,
      hairStyle: 'buzz',
      hasSunglasses: true,
      hasBeard: true,
    });
    this.patrolBouncer = this.createBaseEntity({
      id: 'bouncer-patrol',
      role: 'bouncer-patrol',
      action: 'bouncer-idle',
      nextAction: 'bouncer-idle',
      rig: patrolRig,
      x: -3.2,
      z: 2.8,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: Math.PI - 0.25,
      targetYaw: Math.PI - 0.25,
      homeX: -3.2,
      homeZ: 2.8,
      homeYaw: Math.PI - 0.25,
      homeFloorY: FLOOR_Y,
      walkSpeed: 2.55,
      phaseOffset: 1.3,
      energyScale: 0.4,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
      zone: 'dancefloor',
    });
    this.addNPC(this.patrolBouncer, parent);
  }

  private spawnEscortBouncer(parent: THREE.Group): void {
    this.escortBouncerRig = buildAvatar({
      seed: 1099,
      outfit: 'bouncer',
      heightScale: 1.1,
      buildScale: 1.2,
      hairStyle: 'buzz',
      hasSunglasses: true,
      hasBeard: true,
    });
    this.escortBouncerRig.root.visible = false;
    parent.add(this.escortBouncerRig.root);
  }

  private spawnDJ(parent: THREE.Group): void {
    // Signature NPC #1: DJ Nova (Headliner on stage)
    const djRig = buildAvatar({
      seed: 2001,
      outfit: 'djNova',
      heightScale: 1.02,
      buildScale: 1.02,
      hairStyle: 'texturedCrop',
      hasHeadphones: true,
      hasSunglasses: false,
      hasWristband: true,
      wristbandColor: 0x00f0ff,
      hasBeard: false,
    });
    this.djNpc = this.createBaseEntity({
      id: 'resident-dj',
      role: 'dj',
      action: 'dj-perform',
      nextAction: 'dj-perform',
      rig: djRig,
      x: 0,
      z: -12.3,
      floorY: STAGE_Y,
      targetFloorY: STAGE_Y,
      yaw: 0,
      targetYaw: 0,
      homeX: 0,
      homeZ: -12.3,
      homeYaw: 0,
      homeFloorY: STAGE_Y,
      walkSpeed: 1.2,
      phaseOffset: 0,
      energyScale: 1.2,
      danceStyle: 'handsUpHype',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
    });
    this.addNPC(this.djNpc, parent);
  }

  private spawnBartenders(parent: THREE.Group): void {
    // Bartender #1 is Signature NPC Rico (Flair Bartender in white waistcoat & crimson bowtie!)
    const configs = [
      {
        id: 'bartender-1',
        seed: 3001,
        outfit: 'flairBartender' as OutfitStyle,
        z: -2.2,
        minZ: -3.5,
        maxZ: -0.75,
        drinkColor: 0xff2a6d,
      },
      {
        id: 'bartender-2',
        seed: 3002,
        outfit: 'bartender' as OutfitStyle,
        z: 1.4,
        minZ: 0.25,
        maxZ: 2.4,
        drinkColor: 0x00e5ff,
      },
    ];
    for (let i = 0; i < configs.length; i++) {
      const cfg = configs[i];
      const rig = buildAvatar({
        seed: cfg.seed,
        outfit: cfg.outfit,
        heightScale: 0.99 + i * 0.03,
        hairStyle: i === 0 ? 'shortFade' : 'texturedCrop',
        hasBeard: i === 0,
        includeShakerProp: true,
        includeDrinkProp: true,
        drinkColor: cfg.drinkColor,
        drinkType: i === 0 ? 'martini' : 'highball',
      });
      rig.setShakerVisible(false);
      rig.setDrinkVisible(false);

      const npc = this.createBaseEntity({
        id: cfg.id,
        role: 'bartender',
        action: i === 0 ? 'bartender-flair' : 'bartender-wipe',
        nextAction: 'bartender-patrol',
        rig,
        x: -10.8,
        z: cfg.z,
        floorY: FLOOR_Y,
        targetFloorY: FLOOR_Y,
        yaw: Math.PI / 2,
        targetYaw: Math.PI / 2,
        homeX: -10.8,
        homeZ: cfg.z,
        homeYaw: Math.PI / 2,
        homeFloorY: FLOOR_Y,
        walkSpeed: 1.35,
        phaseOffset: i * 1.1,
        energyScale: 0.7,
        danceStyle: 'chillNod',
        stateTimer: 3.5 + i * 2.2,
        sipTimer: 0,
        gestureTimer: 0,
        hasDrink: false,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
        minZBound: cfg.minZ,
        maxZBound: cfg.maxZ,
      });
      this.bartenders.push(npc);
      this.addNPC(npc, parent);
    }
  }

  private spawnPaparazzi(parent: THREE.Group): void {
    // 2 animated Paparazzi flanking the red carpet exit facing (0, 0, 12.2)
    const specs = [
      {
        id: 'paparazzi-1',
        seed: 8101,
        x: 2.6,
        z: 13.8,
        yaw: Math.atan2(0 - 2.6, 12.2 - 13.8),
        ambientTimer: 4.5,
      },
      {
        id: 'paparazzi-2',
        seed: 8102,
        x: -1.9,
        z: 14.4,
        yaw: Math.atan2(0 - -1.9, 12.2 - 14.4),
        ambientTimer: 7.2,
      },
    ];

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const rig = buildAvatar({
        seed: s.seed,
        outfit: 'paparazzi',
        heightScale: 0.99 + i * 0.03,
        hairStyle: i === 0 ? 'texturedCrop' : 'shortFade',
        hasLanyard: true,
        lanyardColor: i === 0 ? 0xff2a9d : 0x00f0ff,
        hasBeard: i === 0,
        includeCameraProp: true,
      });

      const npc = this.createBaseEntity({
        id: s.id,
        role: 'paparazzi',
        action: 'paparazzi-shoot',
        nextAction: 'paparazzi-shoot',
        rig,
        x: s.x,
        z: s.z,
        floorY: SIDEWALK_Y,
        targetFloorY: SIDEWALK_Y,
        yaw: s.yaw,
        targetYaw: s.yaw,
        homeX: s.x,
        homeZ: s.z,
        homeYaw: s.yaw,
        homeFloorY: SIDEWALK_Y,
        walkSpeed: 1.2,
        phaseOffset: i * 1.7,
        energyScale: 0.8,
        danceStyle: 'chillNod',
        stateTimer: 0,
        sipTimer: 0,
        gestureTimer: 0,
        ambientFlashTimer: s.ambientTimer,
        hasDrink: false,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
      });
      this.paparazzi.push(npc);
      this.addNPC(npc, parent);
    }
  }

  private spawnStreetPedestrians(parent: THREE.Group): void {
    // 6 strolling city pedestrians: 3 on club-side outer sidewalk (z = 15.18..15.32, clear of queue & paparazzi)
    // and 3 on the opposite sidewalk (z = 26.85..27.35, clear of 2-lane road traffic!)
    const specs: Array<{
      id: string;
      seed: number;
      x: number;
      z: number;
      dir: 1 | -1;
      minX: number;
      maxX: number;
      speed: number;
      hasPhone: boolean;
      hasTote: boolean;
    }> = [
      { id: 'ped-near-1', seed: 8201, x: -11.5, z: 15.22, dir: 1, minX: -16.5, maxX: 16.5, speed: 1.25, hasPhone: false, hasTote: true },
      { id: 'ped-near-2', seed: 8202, x: 7.2, z: 15.32, dir: -1, minX: -16.5, maxX: 16.5, speed: 1.18, hasPhone: true, hasTote: false },
      { id: 'ped-near-3', seed: 8203, x: -4.2, z: 15.18, dir: 1, minX: -16.5, maxX: 16.5, speed: 1.32, hasPhone: false, hasTote: false },
      { id: 'ped-far-1', seed: 8204, x: -10.5, z: 27.0, dir: 1, minX: -17.0, maxX: 17.0, speed: 1.28, hasPhone: false, hasTote: true },
      { id: 'ped-far-2', seed: 8205, x: 2.2, z: 27.25, dir: -1, minX: -17.0, maxX: 17.0, speed: 1.2, hasPhone: true, hasTote: false },
      { id: 'ped-far-3', seed: 8206, x: 12.8, z: 26.9, dir: -1, minX: -17.0, maxX: 17.0, speed: 1.35, hasPhone: false, hasTote: false },
    ];

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const rig = buildAvatar({
        seed: s.seed,
        outfit: 'pedestrian',
        hasSunglasses: false,
        includePhoneProp: s.hasPhone,
        includeToteProp: s.hasTote,
      });
      rig.setPhoneVisible(s.hasPhone);

      const yaw = s.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      const npc = this.createBaseEntity({
        id: s.id,
        role: 'pedestrian',
        action: 'pedestrian-walk',
        nextAction: 'pedestrian-walk',
        rig,
        x: s.x,
        z: s.z,
        floorY: SIDEWALK_Y,
        targetFloorY: SIDEWALK_Y,
        yaw,
        targetYaw: yaw,
        homeX: s.x,
        homeZ: s.z,
        homeYaw: yaw,
        homeFloorY: SIDEWALK_Y,
        walkSpeed: s.speed,
        phaseOffset: i * 1.15,
        energyScale: 0.6,
        danceStyle: 'chillNod',
        stateTimer: 4 + i * 2.1,
        sipTimer: 0,
        gestureTimer: 0,
        hasDrink: false,
        hasPhone: s.hasPhone,
        queueSlot: -1,
        spotIndex: -1,
        zone: 'street',
        pedDir: s.dir,
        pedLaneZ: s.z,
        pedMinX: s.minX,
        pedMaxX: s.maxX,
      });
      this.addNPC(npc, parent);
    }
  }

  private spawnCoatCheckElena(parent: THREE.Group): void {
    // Vestibule Coatroom Attendant: Elena at (-2.95, 0, 8.1) facing +X toward guests
    const rig = buildAvatar({
      seed: 8401,
      outfit: 'coatcheck',
      heightScale: 0.97,
      hairStyle: 'highBun',
      hasLipstick: true,
      hasSunglasses: false,
    });
    this.elenaCoatCheck = this.createBaseEntity({
      id: 'npc-elena-coatcheck',
      role: 'coatcheck',
      action: 'coatcheck-idle',
      nextAction: 'coatcheck-idle',
      rig,
      x: -2.95,
      z: 8.1,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: Math.PI * 0.5,
      targetYaw: Math.PI * 0.5,
      homeX: -2.95,
      homeZ: 8.1,
      homeYaw: Math.PI * 0.5,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.2,
      phaseOffset: 0.6,
      energyScale: 0.5,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      lockedToSpot: true,
      queueSlot: -1,
      spotIndex: -1,
      zone: 'vestibule',
    });
    this.addNPC(this.elenaCoatCheck, parent);
  }

  private spawnMezzanineNPCs(parent: THREE.Group): void {
    // 1. Sky Lounge Bartender "Chloe" behind East Level 2 Champagne Bar at (12.6, 3.2, -3.0) facing -X
    const chloeRig = buildAvatar({
      seed: 8501,
      outfit: 'skyBartender',
      heightScale: 0.98,
      hairStyle: 'bob',
      hasLipstick: true,
      hasSunglasses: false,
      includeDrinkProp: true,
      drinkColor: 0xffe89e,
      drinkType: 'martini',
    });
    chloeRig.setDrinkVisible(true);

    this.chloeSkyBartender = this.createBaseEntity({
      id: 'npc-sky-bartender',
      role: 'sky-bartender',
      action: 'sky-bartender-work',
      nextAction: 'sky-bartender-work',
      rig: chloeRig,
      x: 12.6,
      z: -3.0,
      floorY: MEZZ_Y,
      targetFloorY: MEZZ_Y,
      yaw: -Math.PI * 0.5,
      targetYaw: -Math.PI * 0.5,
      homeX: 12.6,
      homeZ: -3.0,
      homeYaw: -Math.PI * 0.5,
      homeFloorY: MEZZ_Y,
      walkSpeed: 1.2,
      phaseOffset: 0.8,
      energyScale: 0.7,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: true,
      hasPhone: false,
      lockedToSpot: true,
      queueSlot: -1,
      spotIndex: -1,
      zone: 'mezzanine',
    });
    this.addNPC(this.chloeSkyBartender, parent);

    // 2. 5 Level 2 Mezzanine Balcony Guests (leaving 3 spare Mezzanine spots for climbing patrons!)
    const outfits: OutfitStyle[] = ['dress', 'suit', 'jacket', 'dress', 'smartCasual'];
    const drinkColors = [0xffe89e, 0xff2a9d, 0x00e5ff, 0xffe89e, 0xc84bff];
    const initialCount = 5;
    for (let i = 0; i < initialCount; i++) {
      const spot = this.mezzanineSpots[i];
      const isZara = i === 0; // Romanceable Sky Lounge Muse Zara at (-2.6, 3.2, 2.55)!
      const id = isZara ? 'npc-zara-sky' : `mezz-guest-${i}`;
      spot.occupiedBy = id;

      const rig = buildAvatar({
        seed: 8550 + i * 29,
        outfit: isZara ? 'dress' : outfits[i],
        hairStyle: isZara ? 'longWaves' : undefined,
        hasLipstick: isZara ? true : undefined,
        hasSunglasses: false,
        includeDrinkProp: true,
        drinkColor: drinkColors[i],
        drinkType: i % 2 === 0 ? 'martini' : 'highball',
      });
      rig.setDrinkVisible(true);

      const npc = this.createBaseEntity({
        id,
        role: 'mezzanine-guest',
        action: 'mezzanine-chill',
        nextAction: 'mezzanine-chill',
        rig,
        x: spot.x,
        z: spot.z,
        floorY: MEZZ_Y,
        targetFloorY: MEZZ_Y,
        yaw: spot.yaw,
        targetYaw: spot.yaw,
        homeX: spot.x,
        homeZ: spot.z,
        homeYaw: spot.yaw,
        homeFloorY: MEZZ_Y,
        walkSpeed: 1.38 + (i % 3) * 0.05,
        phaseOffset: i * 0.73,
        energyScale: 0.82,
        danceStyle: i % 2 === 0 ? 'smoothSway' : 'deepGroove',
        stateTimer: 4 + i * 2,
        sipTimer: 3.2 + i * 2.1,
        gestureTimer: 2 + i * 1.4,
        hasDrink: true,
        hasPhone: false,
        lockedToSpot: isZara,
        queueSlot: -1,
        spotIndex: -1,
        mezzSpotIndex: i,
        zone: 'mezzanine',
        energy: 0.85,
        thirst: 0.2,
        social: 0.75,
        activityTimer: 18 + i * 6,
        socialName: isZara ? 'Zara' : 'Sky Lounge Guest',
        isRomanceable: isZara,
      });
      if (isZara) {
        this.zaraSkyMuse = npc;
      }
      this.addNPC(npc, parent);
    }
  }

  private spawnSashaHostess(parent: THREE.Group): void {
    // Signature NPC #3: Sasha (VIP Host / Promoter) welcoming guests near vestibule/dance floor entry
    const sashaRig = buildAvatar({
      seed: 8601,
      outfit: 'hostess',
      heightScale: 0.98,
      hairStyle: 'longWaves',
      hasLipstick: true,
      hasSunglasses: false,
      includeTabletProp: true,
    });
    this.sashaHostess = this.createBaseEntity({
      id: 'npc-sasha-host',
      role: 'hostess',
      action: 'hostess-greet',
      nextAction: 'hostess-greet',
      rig: sashaRig,
      x: 2.35,
      z: 3.65,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: -0.68,
      targetYaw: -0.68,
      homeX: 2.35,
      homeZ: 3.65,
      homeYaw: -0.68,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.2,
      phaseOffset: 0.9,
      energyScale: 0.75,
      danceStyle: 'smoothSway',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 2.0,
      hasDrink: false,
      hasPhone: false,
      lockedToSpot: true,
      queueSlot: -1,
      spotIndex: -1,
      socialName: 'Sasha',
      isRomanceable: true,
    });
    this.addNPC(this.sashaHostess, parent);
  }

  private spawnBackRoomsNPCs(parent: THREE.Group): void {
    // Signature NPC #6: Kairo (Backstage Producer) in emerald velvet jacket, gold chain & neck headphones!
    const artistRig = buildAvatar({
      seed: 9001,
      outfit: 'producer',
      heightScale: 1.01,
      hairStyle: 'texturedCrop',
      hasSunglasses: false,
      hasNeckHeadphones: true,
      hasBeard: true,
      hasWristband: true,
      wristbandColor: 0x38ff9c,
      includeDrinkProp: true,
      drinkColor: 0xffd166,
      drinkType: 'martini',
    });
    artistRig.setDrinkVisible(true);

    this.backstageArtist = this.createBaseEntity({
      id: 'npc-backstage-artist',
      role: 'backstage-artist',
      action: 'backstage-seated',
      nextAction: 'backstage-seated',
      rig: artistRig,
      x: 20.55,
      z: -12.0,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: -Math.PI * 0.5,
      targetYaw: -Math.PI * 0.5,
      homeX: 20.55,
      homeZ: -12.0,
      homeYaw: -Math.PI * 0.5,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.2,
      phaseOffset: 0.3,
      energyScale: 0.8,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 4.5,
      gestureTimer: 2.0,
      hasDrink: true,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
    });
    this.addNPC(this.backstageArtist, parent);

    // 2. Backstage Stage Tech standing near flight cases (x = 16.0, z = -14.2) inspecting gear/clipboard
    const techRig = buildAvatar({
      seed: 9002,
      outfit: 'tech',
      heightScale: 1.03,
      hairStyle: 'shortFade',
      hasLanyard: true,
      lanyardColor: 0x00f0ff,
      hasBeard: true,
      includeClipboardProp: true,
    });

    this.stageTech = this.createBaseEntity({
      id: 'npc-stage-tech',
      role: 'stage-tech',
      action: 'tech-inspect',
      nextAction: 'tech-inspect',
      rig: techRig,
      x: 16.0,
      z: -14.2,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: 0.55,
      targetYaw: 0.55,
      homeX: 16.0,
      homeZ: -14.2,
      homeYaw: 0.55,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.2,
      phaseOffset: 1.2,
      energyScale: 0.5,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 1.5,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
    });
    this.addNPC(this.stageTech, parent);

    // 3. Restroom Clubber near neon vanity mirror (unobscured expressive face!)
    const restroomRig = buildAvatar({
      seed: 9003,
      outfit: 'dress',
      heightScale: 0.97,
      hairStyle: 'longWaves',
      hasSunglasses: false,
      hasLipstick: true,
      hasWristband: true,
      wristbandColor: 0xc84bff,
    });

    this.restroomGuest = this.createBaseEntity({
      id: 'npc-restroom-guest',
      role: 'restroom-guest',
      action: 'restroom-mirror',
      nextAction: 'restroom-mirror',
      rig: restroomRig,
      x: -16.8,
      z: -8.2,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: 0.0, // facing +Z toward vanity mirror at z = -7.3
      targetYaw: 0.0,
      homeX: -16.8,
      homeZ: -8.2,
      homeYaw: 0.0,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.2,
      phaseOffset: 2.1,
      energyScale: 0.7,
      danceStyle: 'smoothSway',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 1.8,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
    });
    this.addNPC(this.restroomGuest, parent);

    // 4. Friendly Bathroom Attendant ("Devon") near the marble vanity (-15.5, 0, -8.3)
    const attRig = buildAvatar({
      seed: 9004,
      outfit: 'coatcheck',
      heightScale: 1.0,
      hairStyle: 'shortFade',
      hasSunglasses: false,
      hasBeard: false,
    });
    this.restroomAttendant = this.createBaseEntity({
      id: 'npc-restroom-attendant',
      role: 'restroom-attendant',
      action: 'coatcheck-idle',
      nextAction: 'coatcheck-idle',
      rig: attRig,
      x: -15.5,
      z: -8.3,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: Math.PI * 0.78,
      targetYaw: Math.PI * 0.78,
      homeX: -15.5,
      homeZ: -8.3,
      homeYaw: Math.PI * 0.78,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.2,
      phaseOffset: 1.4,
      energyScale: 0.45,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      lockedToSpot: true,
      queueSlot: -1,
      spotIndex: -1,
      zone: 'restrooms',
      socialName: 'Devon',
    });
    this.addNPC(this.restroomAttendant, parent);
  }

  private spawnArcadeAndRubyNPCs(parent: THREE.Group): void {
    // =========================================================================
    // NEON ARCADE & CHILL LOUNGE (x = -23..-14, z = -6.8..+5.6, y = 0)
    // =========================================================================
    // 1. Julian (Romanceable smooth retro gamer/charmer at (-17.8, 0, -4.5))
    const julianRig = buildAvatar({
      seed: 9201,
      outfit: 'jacket',
      heightScale: 1.02,
      hairStyle: 'texturedCrop',
      hasSunglasses: false,
      hasWristband: true,
      wristbandColor: 0x00f0ff,
      includeDrinkProp: true,
      drinkColor: 0x00e5ff,
    });
    julianRig.setDrinkVisible(true);

    this.julianArcade = this.createBaseEntity({
      id: 'npc-julian-arcade',
      role: 'arcade-guest',
      action: 'vip-stand',
      nextAction: 'vip-stand',
      rig: julianRig,
      x: -17.8,
      z: -4.5,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: 0.65,
      targetYaw: 0.65,
      homeX: -17.8,
      homeZ: -4.5,
      homeYaw: 0.65,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.3,
      phaseOffset: 0.4,
      energyScale: 0.82,
      danceStyle: 'deepGroove',
      stateTimer: 0,
      sipTimer: 4.5,
      gestureTimer: 2.0,
      hasDrink: true,
      hasPhone: false,
      lockedToSpot: true,
      queueSlot: -1,
      spotIndex: -1,
      zone: 'arcade',
      socialName: 'Julian',
      isRomanceable: true,
    });
    this.addNPC(this.julianArcade, parent);

    // 2. Arcade cabinet player + Chill lounge guest
    const arcadeGuests = [
      { id: 'arcade-gamer-1', seed: 9202, x: -19.5, z: -5.1, yaw: Math.PI, action: 'arcade-play' as NPCAction, outfit: 'smartCasual' as OutfitStyle, hasDrink: false },
      { id: 'arcade-lounge-1', seed: 9203, x: -19.5, z: 1.0, yaw: -Math.PI * 0.45, action: 'vip-stand' as NPCAction, outfit: 'dress' as OutfitStyle, hasDrink: true },
    ];
    for (let i = 0; i < arcadeGuests.length; i++) {
      const g = arcadeGuests[i];
      const rig = buildAvatar({
        seed: g.seed,
        outfit: g.outfit,
        hasSunglasses: false,
        includeDrinkProp: g.hasDrink,
        drinkColor: 0xc84bff,
      });
      rig.setDrinkVisible(g.hasDrink);
      const npc = this.createBaseEntity({
        id: g.id,
        role: 'arcade-guest',
        action: g.action,
        nextAction: g.action,
        rig,
        x: g.x,
        z: g.z,
        floorY: FLOOR_Y,
        targetFloorY: FLOOR_Y,
        yaw: g.yaw,
        targetYaw: g.yaw,
        homeX: g.x,
        homeZ: g.z,
        homeYaw: g.yaw,
        homeFloorY: FLOOR_Y,
        walkSpeed: 1.3,
        phaseOffset: 1.1 + i * 0.9,
        energyScale: 0.78,
        danceStyle: 'chillNod',
        stateTimer: 0,
        sipTimer: 4.0 + i * 2.0,
        gestureTimer: 2.0,
        hasDrink: g.hasDrink,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
        zone: 'arcade',
      });
      this.addNPC(npc, parent);
    }

    // =========================================================================
    // THE RUBY ROOM — UNDERGROUND TECHNO VAULT (x = +14..+23, z = -6.8..+5.6)
    // =========================================================================
    // 1. Aria (Romanceable charismatic crimson techno dancer at (18.5, 0.02, -1.0))
    const ariaRig = buildAvatar({
      seed: 9301,
      outfit: 'hostess',
      heightScale: 0.98,
      hairStyle: 'bob',
      hasLipstick: true,
      hasSunglasses: false,
      hasWristband: true,
      wristbandColor: 0xff2a6d,
      includeDrinkProp: true,
      drinkColor: 0xff2a6d,
      drinkType: 'martini',
    });
    ariaRig.setDrinkVisible(false);

    this.ariaRuby = this.createBaseEntity({
      id: 'npc-aria-ruby',
      role: 'ruby-dancer',
      action: 'dancing',
      nextAction: 'dancing',
      rig: ariaRig,
      x: 18.5,
      z: -1.0,
      floorY: DANCE_FLOOR_Y,
      targetFloorY: DANCE_FLOOR_Y,
      yaw: Math.PI,
      targetYaw: Math.PI,
      homeX: 18.5,
      homeZ: -1.0,
      homeYaw: Math.PI,
      homeFloorY: DANCE_FLOOR_Y,
      walkSpeed: 1.35,
      phaseOffset: 0.15,
      energyScale: 1.12,
      danceStyle: 'smoothSway',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      lockedToSpot: true,
      queueSlot: -1,
      spotIndex: -1,
      zone: 'ruby',
      socialName: 'Aria',
      isRomanceable: true,
    });
    this.addNPC(this.ariaRuby, parent);

    // 2. Underground Vinyl DJ ("Vex") behind Ruby Room decks at (18.5, 0, -4.9)
    const vexRig = buildAvatar({
      seed: 9302,
      outfit: 'dj',
      heightScale: 1.01,
      hairStyle: 'shortFade',
      hasHeadphones: true,
      hasSunglasses: false,
      hasBeard: true,
    });
    this.rubyDjNpc = this.createBaseEntity({
      id: 'npc-ruby-dj',
      role: 'ruby-dj',
      action: 'dj-perform',
      nextAction: 'dj-perform',
      rig: vexRig,
      x: 18.5,
      z: -5.15,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: 0,
      targetYaw: 0,
      homeX: 18.5,
      homeZ: -5.15,
      homeYaw: 0,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.2,
      phaseOffset: 0.5,
      energyScale: 1.1,
      danceStyle: 'handsUpHype',
      stateTimer: 0,
      sipTimer: 0,
      gestureTimer: 0,
      hasDrink: false,
      hasPhone: false,
      lockedToSpot: true,
      queueSlot: -1,
      spotIndex: -1,
      zone: 'ruby',
      socialName: 'Vex',
    });
    this.addNPC(this.rubyDjNpc, parent);

    // 3. 3 Underground Techno Dancers on crimson mini-dancefloor (x = 16..21, z = -4.2..+1.8)
    const rubyCrowd = [
      { id: 'ruby-dancer-1', seed: 9311, x: 16.9, z: -2.4, yaw: Math.PI - 0.25, style: 'clubBounce' as DanceStyle, outfit: 'jacket' as OutfitStyle },
      { id: 'ruby-dancer-2', seed: 9312, x: 20.1, z: -2.2, yaw: Math.PI + 0.25, style: 'deepGroove' as DanceStyle, outfit: 'dress' as OutfitStyle },
      { id: 'ruby-dancer-3', seed: 9313, x: 17.3, z: 0.65, yaw: Math.PI - 0.15, style: 'handsUpHype' as DanceStyle, outfit: 'smartCasual' as OutfitStyle },
    ];
    for (let i = 0; i < rubyCrowd.length; i++) {
      const r = rubyCrowd[i];
      const rig = buildAvatar({
        seed: r.seed,
        outfit: r.outfit,
        hasSunglasses: false,
        hasWristband: true,
        wristbandColor: 0xff2a6d,
      });
      const npc = this.createBaseEntity({
        id: r.id,
        role: 'ruby-dancer',
        action: 'dancing',
        nextAction: 'dancing',
        rig,
        x: r.x,
        z: r.z,
        floorY: DANCE_FLOOR_Y,
        targetFloorY: DANCE_FLOOR_Y,
        yaw: r.yaw,
        targetYaw: r.yaw,
        homeX: r.x,
        homeZ: r.z,
        homeYaw: r.yaw,
        homeFloorY: DANCE_FLOOR_Y,
        walkSpeed: 1.35,
        phaseOffset: 0.2 + i * 0.31,
        energyScale: 1.05,
        danceStyle: r.style,
        stateTimer: 0,
        sipTimer: 0,
        gestureTimer: 0,
        hasDrink: false,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
        zone: 'ruby',
      });
      this.addNPC(npc, parent);
    }
  }

  private spawnQueueGuests(parent: THREE.Group): void {
    const outfits: OutfitStyle[] = ['jacket', 'dress', 'smartCasual', 'jacket', 'dress'];
    const styles: DanceStyle[] = ['deepGroove', 'smoothSway', 'clubBounce', 'chillNod', 'handsUpHype'];
    for (let i = 0; i < QUEUE_SLOTS.length; i++) {
      const slot = QUEUE_SLOTS[i];
      const hasPhone = i === 1 || i === 3;
      const rig = buildAvatar({
        seed: 4001 + i * 17,
        outfit: outfits[i],
        includePhoneProp: true,
        includeDrinkProp: true,
      });
      rig.setPhoneVisible(hasPhone);
      rig.setDrinkVisible(false);

      const npc = this.createBaseEntity({
        id: `queue-guest-${i}`,
        role: 'queue',
        action: 'queue-wait',
        nextAction: 'queue-wait',
        rig,
        x: slot.x,
        z: slot.z,
        floorY: SIDEWALK_Y,
        targetFloorY: SIDEWALK_Y,
        yaw: slot.yaw,
        targetYaw: slot.yaw,
        homeX: slot.x,
        homeZ: slot.z,
        homeYaw: slot.yaw,
        homeFloorY: SIDEWALK_Y,
        walkSpeed: 1.45 + (i % 3) * 0.08,
        phaseOffset: i * 0.63,
        energyScale: 0.85 + (i % 3) * 0.12,
        danceStyle: styles[i],
        stateTimer: 2 + i * 1.4,
        sipTimer: 0,
        gestureTimer: 1.5 + i * 1.1,
        hasDrink: false,
        hasPhone,
        queueSlot: i,
        spotIndex: -1,
      });
      this.addNPC(npc, parent);
    }
  }

  private spawnDanceFloorCrowd(parent: THREE.Group): void {
    const outfits: OutfitStyle[] = ['jacket', 'dress', 'smartCasual', 'dress', 'jacket', 'suit'];
    const count = 19;
    for (let i = 0; i < count; i++) {
      const spot = this.danceSpots[i];
      const id = `dancer-${i}`;
      spot.occupiedBy = id;

      const isMarco = i === 17; // Signature NPC #2: Marco (Shuffle / Breakdance Legend) at (1.4, -1.1)!
      const hasDrink = !isMarco && spot.style === 'chillNod';
      const rig = buildAvatar(
        isMarco
          ? {
              seed: 5517,
              outfit: 'tracksuit',
              heightScale: 1.01,
              hairStyle: 'shortFade',
              hasHeadband: true,
              hasSunglasses: false,
              hasWristband: true,
              wristbandColor: 0x00f0ff,
              includeDrinkProp: false,
              includePhoneProp: false,
            }
          : {
              seed: 5001 + i * 31,
              outfit: outfits[i % outfits.length],
              includeDrinkProp: true,
              includePhoneProp: true,
            }
      );
      rig.setDrinkVisible(hasDrink);
      rig.setPhoneVisible(false);

      const npc = this.createBaseEntity({
        id: isMarco ? 'npc-marco-breakdancer' : id,
        role: 'dancer',
        action: 'dancing',
        nextAction: 'dancing',
        rig,
        x: spot.x,
        z: spot.z,
        floorY: DANCE_FLOOR_Y,
        targetFloorY: DANCE_FLOOR_Y,
        yaw: spot.yaw,
        targetYaw: spot.yaw,
        homeX: spot.x,
        homeZ: spot.z,
        homeYaw: spot.yaw,
        homeFloorY: DANCE_FLOOR_Y,
        walkSpeed: 1.4 + (i % 4) * 0.07,
        phaseOffset: ((i * 37) % 100) * 0.0014,
        energyScale: isMarco ? 1.22 : 0.85 + (i % 5) * 0.1,
        danceStyle: isMarco ? 'breakdance' : spot.style,
        stateTimer: 4 + (i % 6) * 2.5,
        sipTimer: 3 + (i % 5) * 2.2,
        gestureTimer: 0,
        hasDrink,
        hasPhone: false,
        lockedToSpot: isMarco,
        queueSlot: -1,
        spotIndex: i,
        socialName: isMarco ? 'Marco' : `Clubber`,
        isRomanceable: isMarco,
      });
      if (isMarco) {
        this.chatDancer = npc;
      }
      this.addNPC(npc, parent);
    }
  }

  private spawnBarPatrons(parent: THREE.Group): void {
    const seatedConfigs = [
      { z: -4.2, outfit: 'jacket' as OutfitStyle, drinkColor: 0xffa62b },
      { z: -2.45, outfit: 'dress' as OutfitStyle, drinkColor: 0xff2a6d },
      { z: 1.925, outfit: 'smartCasual' as OutfitStyle, drinkColor: 0x00e5ff },
    ];

    for (let i = 0; i < seatedConfigs.length; i++) {
      const cfg = seatedConfigs[i];
      const rig = buildAvatar({
        seed: 6001 + i * 29,
        outfit: cfg.outfit,
        includeDrinkProp: true,
        drinkColor: cfg.drinkColor,
      });
      rig.setDrinkVisible(true);

      const npc = this.createBaseEntity({
        id: `bar-seated-${i}`,
        role: 'bar-patron',
        action: 'bar-seated',
        nextAction: 'bar-seated',
        rig,
        x: -7.9,
        z: cfg.z,
        floorY: FLOOR_Y,
        targetFloorY: FLOOR_Y,
        yaw: -Math.PI * 0.5,
        targetYaw: -Math.PI * 0.5,
        homeX: -7.9,
        homeZ: cfg.z,
        homeYaw: -Math.PI * 0.5,
        homeFloorY: FLOOR_Y,
        walkSpeed: 1.35,
        phaseOffset: i * 0.45,
        energyScale: 0.65,
        danceStyle: 'chillNod',
        stateTimer: 4 + i * 2,
        sipTimer: 2.5 + i * 3.1,
        gestureTimer: 3 + i * 1.9,
        hasDrink: true,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
      });
      this.addNPC(npc, parent);
    }

    const standingSlots = [0, 2];
    const standOutfits: OutfitStyle[] = ['smartCasual', 'dress'];
    for (let i = 0; i < standingSlots.length; i++) {
      const slotIdx = standingSlots[i];
      const spot = this.barStandSpots[slotIdx];
      const id = `bar-stand-${i}`;
      spot.occupiedBy = id;

      const rig = buildAvatar({
        seed: 6101 + i * 41,
        outfit: standOutfits[i],
        includeDrinkProp: true,
        includePhoneProp: true,
      });
      rig.setDrinkVisible(true);
      rig.setPhoneVisible(false);

      const npc = this.createBaseEntity({
        id,
        role: 'bar-patron',
        action: 'bar-stand',
        nextAction: 'bar-stand',
        rig,
        x: spot.x,
        z: spot.z,
        floorY: FLOOR_Y,
        targetFloorY: FLOOR_Y,
        yaw: spot.yaw,
        targetYaw: spot.yaw,
        homeX: spot.x,
        homeZ: spot.z,
        homeYaw: spot.yaw,
        homeFloorY: FLOOR_Y,
        walkSpeed: 1.4,
        phaseOffset: i * 0.8,
        energyScale: 0.85,
        danceStyle: i === 0 ? 'deepGroove' : 'smoothSway',
        stateTimer: 5 + i * 3,
        sipTimer: 3.5 + i * 2.5,
        gestureTimer: 2.0 + i * 2.2,
        hasDrink: true,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: slotIdx,
      });
      this.addNPC(npc, parent);
    }
  }

  private spawnVIPGuests(parent: THREE.Group): void {
    const seatedVIP = [
      { x: 12.78, z: -3.9, yaw: -Math.PI * 0.52, outfit: 'suit' as OutfitStyle, drinkColor: 0xffa62b },
      { x: 12.78, z: -0.75, yaw: -Math.PI * 0.48, outfit: 'dress' as OutfitStyle, drinkColor: 0xc84bff },
      { x: 12.78, z: 2.4, yaw: -Math.PI * 0.54, outfit: 'suit' as OutfitStyle, drinkColor: 0x00e5ff },
    ];
    for (let i = 0; i < seatedVIP.length; i++) {
      const cfg = seatedVIP[i];
      const rig = buildAvatar({
        seed: 7001 + i * 23,
        outfit: cfg.outfit,
        includeDrinkProp: true,
        drinkColor: cfg.drinkColor,
        drinkType: 'martini',
      });
      rig.setDrinkVisible(true);

      const npc = this.createBaseEntity({
        id: `vip-seated-${i}`,
        role: 'vip-guest',
        action: 'vip-seated',
        nextAction: 'vip-seated',
        rig,
        x: cfg.x,
        z: cfg.z,
        floorY: VIP_Y,
        targetFloorY: VIP_Y,
        yaw: cfg.yaw,
        targetYaw: cfg.yaw,
        homeX: cfg.x,
        homeZ: cfg.z,
        homeYaw: cfg.yaw,
        homeFloorY: VIP_Y,
        walkSpeed: 1.3,
        phaseOffset: i * 0.55,
        energyScale: 0.72,
        danceStyle: 'chillNod',
        stateTimer: 4 + i * 2,
        sipTimer: 3 + i * 2.8,
        gestureTimer: 2.2 + i * 1.6,
        hasDrink: true,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
      });
      this.addNPC(npc, parent);
    }

    // Standing VIP guest #0 is Signature NPC #4: Lady Vance (Celebrity Guest in silver fur-trim coat!)
    const standVIP = [
      { x: 9.45, z: -3.3, yaw: 0.72, outfit: 'celebrity' as OutfitStyle, drinkColor: 0xffe89e },
      { x: 10.15, z: -2.2, yaw: -2.42, outfit: 'suit' as OutfitStyle, drinkColor: 0xffa62b },
      { x: 9.55, z: 2.35, yaw: 1.42, outfit: 'jacket' as OutfitStyle, drinkColor: 0x2ef28a },
    ];
    for (let i = 0; i < standVIP.length; i++) {
      const cfg = standVIP[i];
      const isLadyVance = i === 0;
      const rig = buildAvatar({
        seed: 7101 + i * 37,
        outfit: cfg.outfit,
        heightScale: isLadyVance ? 0.99 : undefined,
        hairStyle: isLadyVance ? 'highBun' : undefined,
        hasSunglasses: false,
        hasLipstick: isLadyVance ? true : undefined,
        includeDrinkProp: true,
        drinkColor: cfg.drinkColor,
        drinkType: isLadyVance ? 'martini' : 'highball',
      });
      rig.setDrinkVisible(true);

      const npc = this.createBaseEntity({
        id: `vip-stand-${i}`,
        role: 'vip-guest',
        action: 'vip-stand',
        nextAction: 'vip-stand',
        rig,
        x: cfg.x,
        z: cfg.z,
        floorY: VIP_Y,
        targetFloorY: VIP_Y,
        yaw: cfg.yaw,
        targetYaw: cfg.yaw,
        homeX: cfg.x,
        homeZ: cfg.z,
        homeYaw: cfg.yaw,
        homeFloorY: VIP_Y,
        walkSpeed: 1.3,
        phaseOffset: i * 0.71,
        energyScale: 0.8,
        danceStyle: 'chillNod',
        stateTimer: 4 + i * 1.9,
        sipTimer: 2.5 + i * 3.0,
        gestureTimer: 1.8 + i * 1.7,
        hasDrink: true,
        hasPhone: false,
        lockedToSpot: i === 0,
        queueSlot: -1,
        spotIndex: -1,
        socialName: isLadyVance ? 'Lady Vance' : 'VIP Guest',
        isRomanceable: isLadyVance,
      });
      if (i === 0) {
        this.chatVipGuest = npc;
      }
      this.addNPC(npc, parent);
    }
  }

  private registerInteractables(): void {
    // 1. Entrance Bouncer (rotating witty club banter + intoxication warning when tipsy/drunk!)
    const entranceRepeatLines = [
      'Bouncer: "Door\'s unlocked — head straight inside and feel that bass."',
      'Bouncer: "Sasha is right inside the foyer with tonight\'s club tips — say hi."',
      'Bouncer: "Watch out for the paparazzi on your way out — they love a red-carpet shot."',
      'Bouncer: "Backstage and Restrooms are both open off the side walls tonight."',
    ];
    const entranceDrunkLines = [
      'Bouncer: "Easy on the cocktails — keep it together or I\'m walking you out."',
      'Bouncer: "Whoa, steady on your feet there. Splash cold water in the restrooms before another round."',
      'Bouncer: "Security\'s watching your tab tonight — one too many and it\'s straight to the curb."',
    ];
    let entranceGreeted = false;

    this.interactables.push({
      id: 'bouncer-entrance',
      label: 'Talk to Entrance Bouncer',
      position: new THREE.Vector3(1.55, 1.5, 11.1),
      radius: 2.9,
      onInteract: (ctx) => {
        this.entranceBouncer.action = 'bouncer-wave';
        this.entranceBouncer.stateTimer = 2.8;

        const extDoor = this.doorMap.get('exterior');
        if (extDoor) {
          extDoor.locked = false;
          if (!extDoor.isOpen) {
            extDoor.setOpen(true);
          }
        }

        if (this.currentIntoxication >= 0.55) {
          ctx.showToast(this.nextLine('bouncer-entrance-drunk', entranceDrunkLines), 4900);
        } else if (!entranceGreeted) {
          entranceGreeted = true;
          ctx.showToast(
            'Bouncer: "You\'re on the list tonight. Welcome to Velvet Pulse!"',
            4800
          );
        } else {
          ctx.showToast(this.nextLine('bouncer-entrance', entranceRepeatLines), 4600);
        }
      },
    });

    // 2. VIP Bouncer (grants VIP access + VIP Pass lanyard + intoxication warning!)
    const vipRepeatLines = [
      'VIP Bouncer: "You\'re already rocking the VIP pass — Lady Vance is holding court in the booths."',
      'VIP Bouncer: "Best view of DJ Nova\'s lighting rig is right up here on the east terrace."',
      'VIP Bouncer: "Need an encore? Take the corner stairs straight onto the DJ stage."',
      'VIP Bouncer: "Keep that lanyard visible when you step outside — paparazzi eat it up."',
    ];
    const vipDrunkLines = [
      'VIP Bouncer: "Easy on the drinks up here — keep it classy or I\'m walking you out."',
      'VIP Bouncer: "You\'re swaying pretty hard — hit the restroom mirror for cold water before ordering again."',
      'VIP Bouncer: "Security\'s got an eye on you tonight. Pace those sips or it\'s lights out!"',
    ];

    this.interactables.push({
      id: 'bouncer-vip',
      label: 'Request VIP Access',
      getLabel: () => 'Speak to VIP Bouncer',
      position: new THREE.Vector3(6.9, 1.5, 1.6),
      radius: 2.9,
      onInteract: (ctx) => {
        this.vipBouncer.action = 'bouncer-wave';
        this.vipBouncer.stateTimer = 2.8;

        const already = ctx.hasVipAccess();
        ctx.setVipAccess(true);

        const vipDoor = this.doorMap.get('vip');
        if (vipDoor) {
          vipDoor.locked = false;
          if (!vipDoor.isOpen) {
            vipDoor.setOpen(true);
          }
        }

        if (!already) {
          ctx.giveAccessory('vip-pass');
          ctx.showToast(
            'VIP Bouncer: "VIP Lounge access granted — here\'s your VIP Pass lanyard. Welcome upstairs!"',
            5000
          );
        } else if (this.currentIntoxication >= 0.55) {
          ctx.showToast(this.nextLine('bouncer-vip-drunk', vipDrunkLines), 4900);
        } else {
          ctx.showToast(this.nextLine('bouncer-vip', vipRepeatLines), 4600);
        }
      },
    });

    // 3. Paparazzi Pose on demand!
    this.interactables.push({
      id: 'paparazzi-pose',
      label: 'Pose for Paparazzi',
      position: new THREE.Vector3(2.6, 1.5, 13.8),
      radius: 3.3,
      onInteract: (ctx) => {
        this.triggerPaparazziFlash();
        ctx.triggerPaparazzi('RED CARPET EXCLUSIVE AT VELVET PULSE!');
      },
    });

    // 4. Signature NPC: Kairo (Backstage Producer in emerald velvet jacket)
    const kairoLines = [
      'Kairo: "Yo, welcome to the Green Room! Grab the Artist Pass off the rider table."',
      'Kairo: "Just finished mastering DJ Nova\'s midnight drop — try the neon shades over at the vanity!"',
      'Kairo: "Walk up the front-corner stairs onto the main stage and fire the CO2 Cryo Cannon — pure madness."',
      'Kairo: "Hear that muffled sub-bass through the concrete wall? Best creative pocket in the city."',
      'Kairo: "Step outside holding a drink and your pass — the paparazzi will turn it into a front-page cover."',
    ];
    this.interactables.push({
      id: 'npc-backstage-artist',
      label: 'Chat with Kairo (Producer)',
      position: new THREE.Vector3(20.55, 1.35, -12.0),
      radius: 3.1,
      onInteract: (ctx) => {
        this.backstageArtist.chatReactTimer = 3.2;
        ctx.showToast(this.nextLine('npc-backstage-artist', kairoLines), 5000);
      },
    });

    // 5. Backstage Stage Tech
    const stageTechLines = [
      'Stage Tech: "All 8 moving-head DMX fixtures are dialed in at 60Hz — zero lag tonight."',
      'Stage Tech: "Cryo CO2 tanks on DJ Nova\'s stage are pressurized and ready for your drop cue."',
      'Stage Tech: "Just finished gaff-taping the XLR snakes so nobody trips walking backstage."',
      'Stage Tech: "We moved the twin subwoofer stacks wide so you can stroll right up the corner stage stairs!"',
    ];
    this.interactables.push({
      id: 'npc-stage-tech',
      label: 'Chat with Stage Tech',
      position: new THREE.Vector3(16.0, 1.5, -14.2),
      radius: 2.9,
      onInteract: (ctx) => {
        this.stageTech.chatReactTimer = 3.0;
        ctx.showToast(this.nextLine('npc-stage-tech', stageTechLines), 4800);
      },
    });

    // 6. Restroom Clubber
    const restroomLines = [
      'Clubber: "Okay, the lighting in this powder room is literally elite — instant confidence boost."',
      'Clubber: "Pro tip: if the cocktails hit too hard, splash cold water at the mirror to sober right up!"',
      'Clubber: "The acoustic drop when you shut that heavy door is wild... alright, back to the bass."',
      'Clubber: "Grab Kairo\'s shades from the Green Room — you\'ll look iconic in the paparazzi photos."',
    ];
    this.interactables.push({
      id: 'npc-restroom-guest',
      label: 'Chat with Clubber',
      position: new THREE.Vector3(-16.8, 1.5, -8.2),
      radius: 2.9,
      onInteract: (ctx) => {
        this.restroomGuest.chatReactTimer = 3.0;
        ctx.showToast(this.nextLine('npc-restroom-guest', restroomLines), 4800);
      },
    });

    // 7. Signature NPC: DJ Nova (Headliner on Stage)
    const djNovaLines = [
      'DJ Nova: "Welcome up to the booth! Hit the CO2 Cryo Cannon next to me and watch Marco & the floor erupt!"',
      'DJ Nova: "Tap [T] or my front console anytime if you want me to flip to Berlin Techno or Synthwave."',
      'DJ Nova: "Look out over that LED dance floor from up here — best view in Velvet Pulse!"',
      'DJ Nova: "Kairo cooked this bassline backstage just for tonight — throw your glowstick up!"',
    ];
    this.interactables.push({
      id: 'npc-dj-chat',
      label: 'Chat with DJ Nova',
      position: new THREE.Vector3(0, 2.35, -12.3),
      radius: 2.9,
      onInteract: (ctx) => {
        this.djTrackReactTimer = 3.0;
        ctx.showToast(this.nextLine('npc-dj-chat', djNovaLines), 4800);
      },
    });

    // 8. Signature NPC: Rico (Flair Bartender — intoxication-aware!)
    const ricoLines = [
      'Rico: "Watch the tin spin! Every signature cocktail is good for three crisp sips — press [F] to toast!"',
      'Rico: "Grab a glowing neon stick from the bucket at the south corner of the bar before dancing!"',
      'Rico: "Pace yourself tonight — ten drinks and security will personally escort you out front!"',
      'Rico: "Neon Negroni and Electric Mojito are flying off the rail tonight!"',
    ];
    const ricoDrunkLines = [
      'Rico: "Whoa, easy superstar! You\'re getting pretty woozy — splash cold water in the restrooms!"',
      'Rico: "Careful! The bouncers are already eyeing your balance — pace those cocktails or it\'s taxi time!"',
      'Rico: "I love the enthusiasm, but a few more sips and security\'s cutting you off for the night!"',
    ];
    this.interactables.push({
      id: 'npc-bartender-chat',
      label: 'Chat with Rico (Flair Bartender)',
      position: new THREE.Vector3(-9.4, 1.4, -2.7),
      radius: 2.7,
      onInteract: (ctx) => {
        if (this.bartenders[0]) {
          this.bartenders[0].chatReactTimer = 2.8;
        }
        const lines = this.currentIntoxication >= 0.55 ? ricoDrunkLines : ricoLines;
        const key = this.currentIntoxication >= 0.55 ? 'npc-rico-drunk' : 'npc-bartender-chat';
        ctx.showToast(this.nextLine(key, lines), 4800);
      },
    });

    // 9–14: 6 Rich Social & Romanceable Characters (Meet -> Flirt -> Gift Cocktail -> Club Romance ♥♥!)
    this.registerSocialInteractable({
      id: 'npc-dancer-chat',
      npc: this.chatDancer,
      name: 'Marco',
      roleTag: 'Breakdancer',
      position: new THREE.Vector3(this.chatDancer.x, 1.45, this.chatDancer.z),
      radius: 2.7,
      meetLine:
        'Marco: "Hey, I\'m Marco! Love that outfit — catch my spin-to-freeze on the fourth beat, then hit [V] to dance with me!"',
      flirtLines: [
        'Marco: "You\'ve got rhythm — stay right on these LED tiles and press [V] to partner-dance with me!"',
        'Marco: "Fresh sneakers, neon lights, and the best company on the dance floor. Vibe check is off the charts!"',
        'Marco: "Hold the circle down with me all night — nobody else moves like you in Velvet Pulse ♥"',
      ],
      romanceLine:
        'Marco: "Sparks are flying on the dance floor! You\'re officially my Velvet Pulse partner tonight ♥♥ (Press [V] to dance together!)"',
    });

    this.registerSocialInteractable({
      id: 'npc-vip-chat',
      npc: this.chatVipGuest,
      name: 'Lady Vance',
      roleTag: 'VIP Celebrity',
      position: new THREE.Vector3(this.chatVipGuest.x, 1.75, this.chatVipGuest.z),
      radius: 2.8,
      meetLine:
        'Lady Vance: "Darling, I\'m Lady Vance. Ducked in here from the paparazzi for champagne — and I adore your look tonight!"',
      flirtLines: [
        'Lady Vance: "Cheers, gorgeous! The tabloids outside would lose their minds if they caught us leaving together."',
        'Lady Vance: "Bring me a cocktail or press [V] to dance with me under the violet lights — let\'s give them a headline."',
        'Lady Vance: "Forget the champagne booths, darling — you\'re the brightest star in this club ♥"',
      ],
      romanceLine:
        'Lady Vance: "Oh darling, it\'s official — wait until the paparazzi see our red-carpet headline tonight! ♥♥"',
    });

    this.registerSocialInteractable({
      id: 'npc-sasha-host',
      npc: this.sashaHostess,
      name: 'Sasha',
      roleTag: 'VIP Host',
      position: new THREE.Vector3(this.sashaHostess.x, 1.5, this.sashaHostess.z),
      radius: 2.9,
      meetLine:
        'Sasha: "Hey! I\'m Sasha, Velvet Pulse\'s host. Check out the Arcade Lounge west, Ruby Room east, or Sky Lounge upstairs!"',
      flirtLines: [
        'Sasha: "I see hundreds of guests every night, and somehow I keep losing track of my tablet when you walk by."',
        'Sasha: "If you grab me a cocktail from Rico, I might just ditch the guestlist and hit the floor with you!"',
        'Sasha: "You\'ve got main-character energy tonight — stay close, okay? ♥"',
      ],
      romanceLine:
        'Sasha: "Guestlist closed — my whole night is reserved for you now ♥♥ Let\'s dance [V] or grab a photo booth snap!"',
    });

    this.registerSocialInteractable({
      id: 'npc-aria-ruby',
      npc: this.ariaRuby,
      name: 'Aria',
      roleTag: 'Ruby Room Dancer',
      position: new THREE.Vector3(this.ariaRuby.x, 1.45, this.ariaRuby.z),
      radius: 2.8,
      meetLine:
        'Aria: "Hey stranger — I\'m Aria! You actually found The Ruby Room! Drop a vinyl scratch on Vex\'s decks or dance with me!"',
      flirtLines: [
        'Aria: "Red lasers, deep Berlin sub-bass, and you right in front of me — this vault just got way hotter."',
        'Aria: "Hit [V] to partner-dance on this crimson floor with me, or share a cocktail if you brought one!"',
        'Aria: "Something about this room makes time stop when I\'m looking at you ♥"',
      ],
      romanceLine:
        'Aria: "Crimson sparks everywhere! You and me own The Ruby Room tonight ♥♥ Press [V] to dance with me!"',
    });

    this.registerSocialInteractable({
      id: 'npc-julian-arcade',
      npc: this.julianArcade,
      name: 'Julian',
      roleTag: 'Arcade Charmer',
      position: new THREE.Vector3(this.julianArcade.x, 1.45, this.julianArcade.z),
      radius: 2.8,
      meetLine:
        'Julian: "Hey! I\'m Julian — reigning champ on Neon Beat. Love your style! Try the arcade cabs or the photo booth over there."',
      flirtLines: [
        'Julian: "Forget my high score — let\'s grab a candlelit velvet booth right over there and talk over cocktails."',
        'Julian: "You\'re way more distracting than Synth Runner. Want to snap a Photo Booth Polaroid together?"',
        'Julian: "Player 2 has definitely entered the game... stay with me a while ♥"',
      ],
      romanceLine:
        'Julian: "High score smashed — sparks are officially flying ♥♥ Grab our Photo Booth Polaroid anytime!"',
    });

    this.registerSocialInteractable({
      id: 'npc-zara-sky',
      npc: this.zaraSkyMuse,
      name: 'Zara',
      roleTag: 'Sky Lounge Muse',
      position: new THREE.Vector3(this.zaraSkyMuse.x, MEZZ_Y + 1.45, this.zaraSkyMuse.z),
      radius: 2.8,
      meetLine:
        'Zara: "Hi! I\'m Zara. Best view in the whole club right here on Level 2 — try the DMX light console beside me!"',
      flirtLines: [
        'Zara: "Watching the lasers sweep across the floor with you up here feels like a movie scene."',
        'Zara: "Chloe\'s pouring Dom Rosé at the Sky Bar — share a flute with me over the balcony rail!"',
        'Zara: "Switch the lights to Velvet Chill and slow-dance with me up here ♥"',
      ],
      romanceLine:
        'Zara: "Sky Lounge romance unlocked ♥♥ Look out over Velvet Pulse — tonight belongs to us!"',
    });

    // 15. Friendly Restrooms Attendant: Devon
    const devonLines = [
      'Devon: "Welcome to the powder room! Fresh towels, mints, cold water at the sinks, and the jet hand dryer\'s roaring."',
      'Devon: "Tip from experience: if the cocktails hit too fast, splash cold water at the mirror to clear your head!"',
      'Devon: "All three stalls got a full marble renovation tonight — stalls 1 and 2 are wide open!"',
      'Devon: "Looking crisp! Head out and check out the Neon Arcade right next door."',
    ];
    this.interactables.push({
      id: 'npc-restroom-attendant',
      label: 'Chat with Devon (Attendant)',
      position: new THREE.Vector3(-15.5, 1.45, -8.3),
      radius: 2.7,
      onInteract: (ctx) => {
        this.restroomAttendant.chatReactTimer = 2.8;
        ctx.showToast(this.nextLine('npc-restroom-attendant', devonLines), 4800);
      },
    });

    // 16. Vestibule Coatroom Attendant: Elena (Coat Check)
    const elenaLines = [
      'Elena: "Welcome in! Tap the coat counter right here to check your jacket and grab a claim ticket."',
      'Elena: "Checking your coat keeps you lighter on the dance floor — plus it shows up in the paparazzi caption!"',
      'Elena: "Don\'t lose your claim ticket! I keep every jacket safe and sound behind the brass rail."',
      'Elena: "Heading upstairs to the Sky Lounge? The view from Level 2 over DJ Nova is breathtaking tonight."',
    ];
    this.interactables.push({
      id: 'npc-elena-coatcheck',
      label: 'Chat with Elena (Coat Check)',
      position: new THREE.Vector3(-2.5, 1.45, 8.1),
      radius: 2.8,
      onInteract: (ctx) => {
        this.elenaCoatCheck.chatReactTimer = 3.0;
        ctx.showToast(this.nextLine('npc-elena-coatcheck', elenaLines), 4800);
      },
    });

    // 17. Level 2 Sky Lounge Bartender: Chloe
    const chloeLines = [
      'Chloe: "Welcome up to the Sky Lounge! Order a Dom Rosé Flute or Gold Leaf Spritz right at my marble bar."',
      'Chloe: "Try the DMX Lighting Console on the center south balcony — Cyber Strobe and Rave Overdrive are unreal!"',
      'Chloe: "Best panoramic view of Marco\'s breakdancing and DJ Nova\'s lasers right from this railing."',
      'Chloe: "Careful though — Sky Lounge champagne still counts toward your 10-drink limit with security!"',
    ];
    this.interactables.push({
      id: 'npc-sky-bartender',
      label: 'Chat with Chloe (Sky Bar)',
      position: new THREE.Vector3(11.9, MEZZ_Y + 1.4, -3.0),
      radius: 2.9,
      onInteract: (ctx) => {
        this.chloeSkyBartender.chatReactTimer = 3.0;
        ctx.showToast(this.nextLine('npc-sky-bartender', chloeLines), 4800);
      },
    });
  }

  private registerSocialInteractable(cfg: {
    id: string;
    npc: NPCEntity;
    name: string;
    roleTag: string;
    position: THREE.Vector3;
    radius: number;
    meetLine: string;
    flirtLines: readonly string[];
    romanceLine: string;
  }): void {
    this.interactables.push({
      id: cfg.id,
      label: `Meet ${cfg.name} (${cfg.roleTag})`,
      getLabel: () => {
        const aff = cfg.npc.affinity;
        if (aff === 0) return `Meet ${cfg.name} (${cfg.roleTag})`;
        if (aff === 1) return `Flirt & Chat with ${cfg.name}`;
        if (aff === 2) return `Share Drink / Flirt with ${cfg.name} ♥`;
        return `Romance & Vibe with ${cfg.name} ♥♥`;
      },
      position: cfg.position,
      radius: cfg.radius,
      onInteract: (ctx) => {
        const npc = cfg.npc;
        npc.chatReactTimer = 3.6;

        if (npc.affinity === 0) {
          npc.affinity = 1;
          ctx.showToast(cfg.meetLine, 5000);
          return;
        }

        // Check if player is carrying a cocktail to share/gift!
        const giftedDrink = ctx.consumeDrinkForGift();
        if (giftedDrink) {
          npc.affinity = Math.min(4, npc.affinity + 2);
          npc.hasDrink = true;
          npc.rig.setDrinkVisible(true);
          ctx.playSfx('romance');
          this.spawnHeartBurst(npc.x, npc.floorY, npc.z, 10);
          if (npc.affinity >= 3) {
            ctx.setRomancePartner(cfg.name);
            ctx.showToast(
              `You shared your ${giftedDrink} with ${cfg.name} — sparks are flying! ♥♥`,
              5200
            );
          } else {
            ctx.showToast(
              `You shared your ${giftedDrink} with ${cfg.name} — instant chemistry! ♥`,
              4800
            );
          }
          return;
        }

        const prevAff = npc.affinity;
        npc.affinity = Math.min(4, npc.affinity + 1);
        if (npc.affinity >= 3) {
          ctx.setRomancePartner(cfg.name);
          ctx.playSfx('romance');
          this.spawnHeartBurst(npc.x, npc.floorY, npc.z, 9);
          if (prevAff < 3) {
            ctx.showToast(cfg.romanceLine, 5200);
            return;
          }
        }
        ctx.showToast(this.nextLine(cfg.id, cfg.flirtLines), 4800);
      },
    });
  }

  triggerBartenderServe(): void {
    if (this.bartenders.length === 0) return;

    const targetZ = clamp(
      Math.abs(this.latestPlayerPos.x - -8.8) < 4.5 ? this.latestPlayerPos.z : -0.8,
      -3.2,
      2.2
    );
    let chosen = this.bartenders[0];
    let bestDist = Math.abs(chosen.z - targetZ);
    for (let i = 1; i < this.bartenders.length; i++) {
      const d = Math.abs(this.bartenders[i].z - targetZ);
      if (d < bestDist) {
        bestDist = d;
        chosen = this.bartenders[i];
      }
    }

    const clampedZ = clamp(targetZ, chosen.minZBound, chosen.maxZBound);
    chosen.rig.setShakerVisible(false);
    chosen.rig.setDrinkVisible(true);
    chosen.hasDrink = true;
    chosen.waypoints = [{ x: -10.25, z: clampedZ, floorY: FLOOR_Y }];
    chosen.action = 'walking';
    chosen.nextAction = 'bartender-serve';
    chosen.homeYaw = Math.PI / 2;
    chosen.stateTimer = 3.6;
  }

  triggerPaparazziFlash(): void {
    this.paparazziBurstTimer = 1.25;
    for (let i = 0; i < this.paparazzi.length; i++) {
      this.paparazzi[i].flashPulse = 1.0;
    }
  }

  triggerHypeReaction(): void {
    this.hypeBurstTimer = 4.4;
    this.djTrackReactTimer = Math.max(this.djTrackReactTimer, 4.0);
  }

  triggerCoatCheckAction(): void {
    if (!this.elenaCoatCheck) return;
    this.elenaCoatCheck.action = 'coatcheck-hang';
    this.elenaCoatCheck.stateTimer = 2.6;
  }

  consumeBrawlEvent(): BrawlEvent | null {
    return this.brawlEvents.shift() ?? null;
  }

  startPartnerDance(playerPos: THREE.Vector3): string | null {
    // Release any previous partner cleanly
    if (this.activePartnerNpc) {
      this.activePartnerNpc.partnerDanceActive = false;
      this.activePartnerNpc = null;
    }

    const playerFootY = Math.max(0, playerPos.y - 1.68);
    let best: NPCEntity | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (Math.abs(n.floorY - playerFootY) > 1.1) continue;
      if (
        n.role === 'bouncer-entrance' ||
        n.role === 'bouncer-vip' ||
        n.role === 'bouncer-patrol' ||
        n.role === 'dj' ||
        n.role === 'ruby-dj' ||
        n.role === 'bartender' ||
        n.role === 'sky-bartender' ||
        n.role === 'coatcheck' ||
        n.role === 'restroom-attendant' ||
        n.role === 'paparazzi' ||
        n.role === 'pedestrian' ||
        n.action === 'bar-seated' ||
        n.action === 'vip-seated' ||
        n.action === 'backstage-seated' ||
        n.action === 'brawl-fight' ||
        n.action === 'walking'
      ) {
        continue;
      }

      const dx = n.x - playerPos.x;
      const dz = n.z - playerPos.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist > 3.4) continue;

      // Prefer named romanceable characters when within range
      const score = dist - (n.isRomanceable ? 0.9 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }

    if (!best) return null;

    best.partnerDanceActive = true;
    best.affinity = Math.min(4, best.affinity + 1);
    this.activePartnerNpc = best;
    if (best.isRomanceable) {
      this.spawnHeartBurst(best.x, best.floorY, best.z, 6);
    }
    return best.socialName;
  }

  triggerBrawl(): boolean {
    if (this.activeBrawl) return false;

    // Select 2 unlocked main-floor dancers (not Marco or brawl-exempt)
    const candidates: NPCEntity[] = [];
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (
        n.role === 'dancer' &&
        n.action === 'dancing' &&
        !n.lockedToSpot &&
        !n.partnerDanceActive &&
        n.spotIndex >= 0
      ) {
        candidates.push(n);
        if (candidates.length >= 2) break;
      }
    }
    if (candidates.length < 2) return false;

    const instigator = candidates[0];
    const target = candidates[1];

    // Free instigator's dance spot (they will get tossed out onto the street!)
    if (instigator.spotIndex >= 0) {
      this.danceSpots[instigator.spotIndex].occupiedBy = null;
      instigator.spotIndex = -1;
    }

    const targetHomeX = target.homeX;
    const targetHomeZ = target.homeZ;
    const targetHomeYaw = target.homeYaw;

    // Clear confrontation clearing on the front-center dance floor (0.0..1.1, z = 0.35)
    const centerX = 0.55;
    const centerZ = 0.35;
    instigator.x = centerX - 0.55;
    instigator.z = centerZ;
    instigator.floorY = DANCE_FLOOR_Y;
    instigator.targetFloorY = DANCE_FLOOR_Y;
    instigator.yaw = Math.PI * 0.5;
    instigator.targetYaw = Math.PI * 0.5;
    instigator.action = 'brawl-fight';
    instigator.hasDrink = false;
    instigator.rig.setDrinkVisible(false);
    instigator.canYield = false;

    target.x = centerX + 0.55;
    target.z = centerZ;
    target.floorY = DANCE_FLOOR_Y;
    target.targetFloorY = DANCE_FLOOR_Y;
    target.yaw = -Math.PI * 0.5;
    target.targetYaw = -Math.PI * 0.5;
    target.action = 'brawl-fight';
    target.canYield = false;

    // Dispatch Security Patrol Bouncer sprinting toward the commotion!
    this.patrolBouncer.waypoints = [{ x: centerX, z: centerZ + 0.95, floorY: DANCE_FLOOR_Y }];
    this.patrolBouncer.action = 'walking';
    this.patrolBouncer.nextAction = 'bouncer-breakup';
    this.patrolBouncer.homeYaw = Math.PI;

    this.activeBrawl = {
      phase: 'confrontation',
      timer: 3.4,
      instigator,
      target,
      centerX,
      centerZ,
      targetHomeX,
      targetHomeZ,
      targetHomeYaw,
      ejectedEventSent: false,
    };

    this.brawlEvents.push({
      type: 'start',
      message: 'Commotion on the floor — two clubbers are brawling!',
    });
    return true;
  }

  private updateBrawl(dt: number): void {
    if (!this.activeBrawl) {
      this.brawlTimer -= dt;
      if (this.brawlTimer <= 0) {
        this.brawlTimer = 62.0 + Math.random() * 14.0;
        this.triggerBrawl();
      }
      return;
    }

    const b = this.activeBrawl;
    b.timer -= dt;

    if (b.phase === 'confrontation') {
      // Transition to breakup once Patrol Bouncer arrives OR confrontation timer expires
      const pDist = Math.hypot(this.patrolBouncer.x - b.centerX, this.patrolBouncer.z - (b.centerZ + 0.95));
      if (b.timer <= 0 || (pDist < 0.7 && b.timer < 2.2)) {
        b.phase = 'breakup';
        b.timer = 1.6;
        this.patrolBouncer.waypoints = [];
        this.patrolBouncer.action = 'bouncer-breakup';
        this.patrolBouncer.targetYaw = Math.atan2(
          b.instigator.x - this.patrolBouncer.x,
          b.instigator.z - this.patrolBouncer.z
        );
        this.brawlEvents.push({
          type: 'whistle',
          message: 'Security: "Break it up! You—out the front door, NOW!"',
        });

        // Target backs off and returns safely to their dance spot
        b.target.canYield = true;
        b.target.homeX = b.targetHomeX;
        b.target.homeZ = b.targetHomeZ;
        b.target.homeYaw = b.targetHomeYaw;
        b.target.waypoints = [{ x: b.targetHomeX, z: b.targetHomeZ, floorY: DANCE_FLOOR_Y }];
        b.target.action = 'walking';
        b.target.nextAction = 'dancing';
      }
    } else if (b.phase === 'breakup') {
      if (b.timer <= 0) {
        b.phase = 'escort';
        b.timer = 22.0;

        // Instigator escorted out through vestibule & exterior doors onto the street!
        const backSlot = QUEUE_SLOTS[QUEUE_SLOTS.length - 1];
        b.instigator.role = 'queue';
        b.instigator.zone = 'street';
        b.instigator.queueSlot = QUEUE_SLOTS.length - 1;
        b.instigator.walkSpeed = 1.85;
        b.instigator.homeX = backSlot.x;
        b.instigator.homeZ = backSlot.z;
        b.instigator.homeYaw = backSlot.yaw;
        b.instigator.homeFloorY = SIDEWALK_Y;
        b.instigator.waypoints = [
          { x: 0.0, z: 3.8, floorY: FLOOR_Y },
          { x: 0.0, z: 5.5, floorY: FLOOR_Y, doorId: 'vestibule' },
          { x: 0.0, z: 8.2, floorY: FLOOR_Y },
          { x: 0.0, z: 9.6, floorY: FLOOR_Y, doorId: 'exterior' },
          { x: -0.5, z: 13.6, floorY: SIDEWALK_Y },
          { x: -12.0, z: 13.8, floorY: SIDEWALK_Y },
          { x: -7.8, z: 13.7, floorY: SIDEWALK_Y },
          { x: -7.8, z: 12.15, floorY: SIDEWALK_Y },
          { x: backSlot.x, z: backSlot.z, floorY: SIDEWALK_Y },
        ];
        b.instigator.action = 'walking';
        b.instigator.nextAction = 'queue-wait';

        // Security Patrol Bouncer marches right behind them out to the exterior doorway, then returns to post!
        this.patrolBouncer.waypoints = [
          { x: 0.0, z: 3.2, floorY: FLOOR_Y },
          { x: 0.0, z: 5.4, floorY: FLOOR_Y, doorId: 'vestibule' },
          { x: 0.0, z: 8.0, floorY: FLOOR_Y },
          { x: 0.0, z: 9.6, floorY: FLOOR_Y, doorId: 'exterior' },
          { x: 0.0, z: 11.4, floorY: SIDEWALK_Y },
          { x: 0.0, z: 9.5, floorY: FLOOR_Y, doorId: 'exterior' },
          { x: 0.0, z: 6.2, floorY: FLOOR_Y, doorId: 'vestibule' },
          { x: -3.2, z: 2.8, floorY: FLOOR_Y },
        ];
        this.patrolBouncer.action = 'walking';
        this.patrolBouncer.nextAction = 'bouncer-idle';
        this.patrolBouncer.homeYaw = Math.PI - 0.25;
      }
    } else if (b.phase === 'escort') {
      if (!b.ejectedEventSent && b.instigator.z > 12.2) {
        b.ejectedEventSent = true;
        this.brawlEvents.push({
          type: 'ejected',
          message: 'Security tossed the troublemaker out onto the street.',
        });
      }
      if ((b.ejectedEventSent && this.patrolBouncer.action === 'bouncer-idle') || b.timer <= 0) {
        b.instigator.walkSpeed = 1.45;
        this.activeBrawl = null;
        this.brawlTimer = 60.0 + Math.random() * 15.0;
      }
    }
  }

  startBouncerRemoval(playerPos: THREE.Vector3, playerYaw: number): void {
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const bx = playerPos.x + fwdX * 1.55;
    const bz = playerPos.z + fwdZ * 1.55;
    const by = Math.max(0, playerPos.y - 1.68);
    const facePlayerYaw = Math.atan2(playerPos.x - bx, playerPos.z - bz);

    this.escortBouncerRig.root.position.set(bx, by, bz);
    this.escortBouncerRig.root.rotation.y = facePlayerYaw;
    this.escortBouncerRig.root.visible = true;
    this.escortActive = true;
    this.escortElapsed = 0;

    // Immediately pose sternly on frame 0 so there is zero neutral-pose flash
    this.stepEscortBouncer(0.5);
  }

  endBouncerRemoval(): void {
    this.escortActive = false;
    this.escortBouncerRig.root.visible = false;

    const extDoor = this.doorMap.get('exterior');
    if (extDoor) {
      extDoor.locked = false;
      extDoor.pulseOpenForNPC(3.0);
    }
    this.entranceBouncer.action = 'bouncer-wave';
    this.entranceBouncer.stateTimer = 2.4;
  }

  private stepEscortBouncer(dt: number): void {
    this.escortElapsed += dt;
    const t = this.escortElapsed;
    resetPose(this.escortBouncerRig.baseHipY);

    // Broad imposing stance facing player
    _pose.hipY = this.escortBouncerRig.baseHipY;
    _pose.lHipZ = 0.09;
    _pose.rHipZ = -0.09;
    _pose.torsoX = 0.09;
    _pose.torsoY = -0.14 + Math.sin(t * 5.2) * 0.08;

    // Stern head-shake ("You're cut off, time to go")
    _pose.headX = 0.07;
    _pose.headY = Math.sin(t * 7.2) * 0.34;

    // Left arm raised forward in a firm STOP / cut-off palm
    _pose.lShoulderX = -1.35;
    _pose.lShoulderZ = 0.14;
    _pose.lElbowX = -0.35;

    // Right arm pointing decisively toward the exit!
    const pointWave = Math.sin(t * 5.2);
    _pose.rShoulderX = -1.25;
    _pose.rShoulderY = -0.25;
    _pose.rShoulderZ = -0.82 - pointWave * 0.22;
    _pose.rElbowX = -0.22 - Math.max(0, -pointWave) * 0.35;

    applyDampedPose(this.escortBouncerRig, dt, 16);
  }

  private buildClimbToMezzWaypoints(
    fromX: number,
    spot: MezzanineSpot
  ): Waypoint[] {
    const useWest = spot.stairSide === 'west' || (spot.stairSide !== 'east' && fromX < 0);
    if (useWest) {
      return [
        { x: -4.4, z: 4.8, floorY: FLOOR_Y },
        { x: -5.2, z: 4.8, floorY: FLOOR_Y },
        { x: -11.2, z: 4.8, floorY: MEZZ_Y },
        { x: -12.2, z: 4.8, floorY: MEZZ_Y },
        { x: -12.2, z: 2.65, floorY: MEZZ_Y },
        ...(spot.z < 1.8 ? [{ x: -10.3, z: 2.55, floorY: MEZZ_Y }] : []),
        { x: spot.x, z: spot.z, floorY: MEZZ_Y },
      ];
    }
    return [
      { x: 4.4, z: 4.8, floorY: FLOOR_Y },
      { x: 5.2, z: 4.8, floorY: FLOOR_Y },
      { x: 11.2, z: 4.8, floorY: MEZZ_Y },
      { x: 12.2, z: 4.8, floorY: MEZZ_Y },
      { x: 12.2, z: 2.65, floorY: MEZZ_Y },
      ...(spot.z < 1.8 ? [{ x: 10.2, z: 2.55, floorY: MEZZ_Y }] : []),
      { x: spot.x, z: spot.z, floorY: MEZZ_Y },
    ];
  }

  private buildDescendFromMezzWaypoints(
    spot: MezzanineSpot,
    destX: number,
    destZ: number,
    destFloorY: number
  ): Waypoint[] {
    if (spot.stairSide === 'west') {
      return [
        ...(spot.z < 1.8 ? [{ x: -10.3, z: 2.55, floorY: MEZZ_Y }] : []),
        { x: -12.2, z: 2.65, floorY: MEZZ_Y },
        { x: -12.2, z: 4.8, floorY: MEZZ_Y },
        { x: -11.2, z: 4.8, floorY: MEZZ_Y },
        { x: -5.2, z: 4.8, floorY: FLOOR_Y },
        { x: -4.2, z: 3.4, floorY: FLOOR_Y },
        { x: destX, z: destZ, floorY: destFloorY },
      ];
    }
    return [
      ...(spot.z < 1.8 ? [{ x: 10.2, z: 2.55, floorY: MEZZ_Y }] : []),
      { x: 12.2, z: 2.65, floorY: MEZZ_Y },
      { x: 12.2, z: 4.8, floorY: MEZZ_Y },
      { x: 11.2, z: 4.8, floorY: MEZZ_Y },
      { x: 5.2, z: 4.8, floorY: FLOOR_Y },
      { x: 4.2, z: 3.4, floorY: FLOOR_Y },
      { x: destX, z: destZ, floorY: destFloorY },
    ];
  }

  private triggerQueueAdmission(): void {
    const frontGuest = this.npcs.find(
      (n) => n.role === 'queue' && n.queueSlot === 0 && n.action === 'queue-wait'
    );
    if (!frontGuest) return;

    const freeDanceIdx = this.danceSpots.findIndex((s) => s.occupiedBy === null);
    const freeMezzIdx = this.mezzanineSpots.findIndex((s) => s.occupiedBy === null);
    if (freeDanceIdx === -1 && freeMezzIdx === -1) return;

    if (this.entranceBouncer.action === 'bouncer-idle') {
      this.entranceBouncer.action = 'bouncer-wave';
      this.entranceBouncer.stateTimer = 2.4;
    }

    if (this.paparazzi[0]) {
      this.paparazzi[0].flashPulse = Math.max(this.paparazzi[0].flashPulse, 0.85);
    }

    // Queue -> Vestibule Coatroom pause (triggers Elena!) -> Dance Floor OR Level 2 Mezzanine!
    const goMezz = freeMezzIdx !== -1 && (freeDanceIdx === -1 || Math.random() < 0.35);

    frontGuest.queueSlot = -1;
    frontGuest.hasPhone = false;
    frontGuest.rig.setPhoneVisible(false);
    frontGuest.canYield = true;

    let postCoatWaypoints: Waypoint[];
    let postCoatAction: NPCAction;

    if (goMezz) {
      const mSpot = this.mezzanineSpots[freeMezzIdx];
      mSpot.occupiedBy = frontGuest.id;
      frontGuest.role = 'mezzanine-guest';
      frontGuest.spotIndex = -1;
      frontGuest.mezzSpotIndex = freeMezzIdx;
      frontGuest.homeX = mSpot.x;
      frontGuest.homeZ = mSpot.z;
      frontGuest.homeYaw = mSpot.yaw;
      frontGuest.homeFloorY = MEZZ_Y;
      frontGuest.zone = 'mezzanine';
      postCoatWaypoints = [
        { x: 0.0, z: 6.7, floorY: FLOOR_Y, doorId: 'vestibule' },
        { x: 0.0, z: 4.8, floorY: FLOOR_Y },
        ...this.buildClimbToMezzWaypoints(0, mSpot),
      ];
      postCoatAction = 'mezzanine-chill';
    } else {
      const targetSpot = this.danceSpots[freeDanceIdx];
      targetSpot.occupiedBy = frontGuest.id;
      frontGuest.role = 'dancer';
      frontGuest.spotIndex = freeDanceIdx;
      frontGuest.mezzSpotIndex = -1;
      frontGuest.homeX = targetSpot.x;
      frontGuest.homeZ = targetSpot.z;
      frontGuest.homeYaw = targetSpot.yaw;
      frontGuest.homeFloorY = DANCE_FLOOR_Y;
      frontGuest.danceStyle = targetSpot.style;
      frontGuest.zone = 'dancefloor';
      postCoatWaypoints = [
        { x: 0.0, z: 6.7, floorY: FLOOR_Y, doorId: 'vestibule' },
        { x: 0.0, z: 4.3, floorY: FLOOR_Y },
        { x: targetSpot.x * 0.55, z: 2.2, floorY: FLOOR_Y },
        { x: targetSpot.x, z: targetSpot.z, floorY: DANCE_FLOOR_Y },
      ];
      postCoatAction = 'dancing';
    }

    // First leg: walk through exterior door and pause briefly at Vestibule Coatroom (-1.55, 8.1)!
    frontGuest.waypoints = [
      { x: -1.15, z: 12.15, floorY: SIDEWALK_Y },
      { x: 0.0, z: 11.1, floorY: SIDEWALK_Y, doorId: 'exterior' },
      { x: -0.6, z: 8.6, floorY: FLOOR_Y },
      { x: -1.55, z: 8.1, floorY: FLOOR_Y },
    ];
    frontGuest.action = 'walking';
    frontGuest.nextAction = 'coatcheck-pause';
    frontGuest.stateTimer = 2.0;
    frontGuest.pauseTriggerCoatCheck = true;
    frontGuest.postPauseWaypoints = postCoatWaypoints;
    frontGuest.postPauseAction = postCoatAction;
    frontGuest.postPauseYaw = frontGuest.homeYaw;
    frontGuest.postPauseFloorY = frontGuest.homeFloorY;

    for (const n of this.npcs) {
      if (n.role === 'queue' && n.queueSlot > 0) {
        n.queueSlot -= 1;
        const slot = QUEUE_SLOTS[n.queueSlot];
        n.homeX = slot.x;
        n.homeZ = slot.z;
        n.homeYaw = slot.yaw;
        n.waypoints = [{ x: slot.x, z: slot.z, floorY: SIDEWALK_Y }];
        n.action = 'walking';
        n.nextAction = 'queue-wait';
      }
    }

    const exiting = this.npcs.find(
      (n) =>
        n.role === 'dancer' &&
        n.action === 'dancing' &&
        !n.lockedToSpot &&
        n.spotIndex >= 0 &&
        n.id !== frontGuest.id &&
        n.z > -3.5
    );
    if (exiting) {
      this.danceSpots[exiting.spotIndex].occupiedBy = null;
      exiting.spotIndex = -1;
      exiting.role = 'queue';
      exiting.zone = 'queue';
      exiting.canYield = false;
      exiting.queueSlot = QUEUE_SLOTS.length - 1;
      exiting.hasDrink = false;
      exiting.rig.setDrinkVisible(false);

      const backSlot = QUEUE_SLOTS[QUEUE_SLOTS.length - 1];
      exiting.homeX = backSlot.x;
      exiting.homeZ = backSlot.z;
      exiting.homeYaw = backSlot.yaw;
      exiting.homeFloorY = SIDEWALK_Y;
      exiting.waypoints = [
        { x: 0.0, z: 4.2, floorY: FLOOR_Y },
        { x: 0.0, z: 5.5, floorY: FLOOR_Y, doorId: 'vestibule' },
        { x: 0.0, z: 8.2, floorY: FLOOR_Y },
        { x: 0.0, z: 9.5, floorY: FLOOR_Y, doorId: 'exterior' },
        { x: -0.6, z: 13.75, floorY: SIDEWALK_Y },
        { x: -7.75, z: 13.75, floorY: SIDEWALK_Y },
        { x: -7.75, z: 12.15, floorY: SIDEWALK_Y },
        { x: backSlot.x, z: backSlot.z, floorY: SIDEWALK_Y },
      ];
      exiting.action = 'walking';
      exiting.nextAction = 'queue-wait';
    }
  }

  private triggerMultiAreaActivity(elapsed: number): void {
    // Rotate cleanly across all 6 multi-area & multi-level club trips (Mezzanine, Restrooms, Backstage, Arcade, Ruby Room)!
    const phase = Math.floor(elapsed / 11) % 6;

    if (phase === 4) {
      // 5. Main Floor -> Neon Arcade & Chill Lounge (opens 'arcade' door, chills/plays, returns!)
      const dancer = this.npcs.find(
        (n) =>
          n.role === 'dancer' &&
          n.action === 'dancing' &&
          !n.lockedToSpot &&
          !n.partnerDanceActive &&
          n.spotIndex >= 0 &&
          n.x < 0
      );
      if (dancer) {
        const returnX = dancer.homeX;
        const returnZ = dancer.homeZ;
        dancer.zone = 'arcade';
        dancer.waypoints = [
          { x: -6.2, z: 3.4, floorY: FLOOR_Y },
          { x: -12.6, z: 4.5, floorY: FLOOR_Y },
          { x: -14.0, z: 4.6, floorY: FLOOR_Y, doorId: 'arcade' },
          { x: -16.4, z: 4.0, floorY: FLOOR_Y },
          { x: -16.8, z: -2.2, floorY: FLOOR_Y },
        ];
        dancer.action = 'walking';
        dancer.nextAction = 'errand-pause';
        dancer.stateTimer = 3.5;
        dancer.pauseTriggerCoatCheck = false;
        dancer.postPauseYaw = Math.PI - 0.15;
        dancer.postPauseFloorY = DANCE_FLOOR_Y;
        dancer.postPauseAction = 'dancing';
        dancer.postPauseWaypoints = [
          { x: -16.2, z: 4.2, floorY: FLOOR_Y },
          { x: -14.0, z: 4.6, floorY: FLOOR_Y, doorId: 'arcade' },
          { x: -12.2, z: 4.4, floorY: FLOOR_Y },
          { x: -5.4, z: 2.5, floorY: FLOOR_Y },
          { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
        ];
        return;
      }
    }

    if (phase === 5) {
      // 6. Main Floor -> The Ruby Room Underground Vault (opens 'ruby' door, grooves, returns!)
      const dancer = this.npcs.find(
        (n) =>
          n.role === 'dancer' &&
          n.action === 'dancing' &&
          !n.lockedToSpot &&
          !n.partnerDanceActive &&
          n.spotIndex >= 0 &&
          n.x > 0
      );
      if (dancer) {
        const returnX = dancer.homeX;
        const returnZ = dancer.homeZ;
        dancer.zone = 'ruby';
        dancer.waypoints = [
          { x: 6.2, z: 3.4, floorY: FLOOR_Y },
          { x: 12.6, z: 4.5, floorY: FLOOR_Y },
          { x: 14.0, z: 4.6, floorY: FLOOR_Y, doorId: 'ruby' },
          { x: 16.4, z: 3.8, floorY: FLOOR_Y },
          { x: 19.6, z: 0.4, floorY: DANCE_FLOOR_Y },
        ];
        dancer.action = 'walking';
        dancer.nextAction = 'errand-pause';
        dancer.stateTimer = 3.5;
        dancer.pauseTriggerCoatCheck = false;
        dancer.postPauseYaw = Math.PI + 0.15;
        dancer.postPauseFloorY = DANCE_FLOOR_Y;
        dancer.postPauseAction = 'dancing';
        dancer.postPauseWaypoints = [
          { x: 16.2, z: 4.2, floorY: FLOOR_Y },
          { x: 14.0, z: 4.6, floorY: FLOOR_Y, doorId: 'ruby' },
          { x: 12.2, z: 4.4, floorY: FLOOR_Y },
          { x: 5.4, z: 2.5, floorY: FLOOR_Y },
          { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
        ];
        return;
      }
    }

    if (phase === 0) {
      // 1. Dance Floor -> Climb Grand Staircase -> Level 2 Mezzanine Sky Lounge!
      const freeMezzIdx = this.mezzanineSpots.findIndex((s) => s.occupiedBy === null);
      const dancer = this.npcs.find(
        (n) =>
          n.role === 'dancer' &&
          n.action === 'dancing' &&
          !n.lockedToSpot &&
          n.spotIndex >= 0
      );
      if (freeMezzIdx !== -1 && dancer) {
        this.danceSpots[dancer.spotIndex].occupiedBy = null;
        const mSpot = this.mezzanineSpots[freeMezzIdx];
        mSpot.occupiedBy = dancer.id;
        dancer.role = 'mezzanine-guest';
        dancer.spotIndex = -1;
        dancer.mezzSpotIndex = freeMezzIdx;
        dancer.homeX = mSpot.x;
        dancer.homeZ = mSpot.z;
        dancer.homeYaw = mSpot.yaw;
        dancer.homeFloorY = MEZZ_Y;
        dancer.zone = 'mezzanine';
        dancer.waypoints = [
          { x: clamp(dancer.x, -4.4, 4.4), z: 2.4, floorY: FLOOR_Y },
          ...this.buildClimbToMezzWaypoints(dancer.x, mSpot),
        ];
        dancer.action = 'walking';
        dancer.nextAction = 'mezzanine-chill';
        return;
      }
    }

    if (phase === 1) {
      // 2. Level 2 Mezzanine -> Descend Grand Staircase -> Dance Floor!
      const freeDanceIdx = this.danceSpots.findIndex((s) => s.occupiedBy === null);
      const mezzGuest = this.npcs.find(
        (n) =>
          n.role === 'mezzanine-guest' &&
          n.action === 'mezzanine-chill' &&
          n.mezzSpotIndex >= 0
      );
      if (freeDanceIdx !== -1 && mezzGuest) {
        const oldSpot = this.mezzanineSpots[mezzGuest.mezzSpotIndex];
        oldSpot.occupiedBy = null;
        const dSpot = this.danceSpots[freeDanceIdx];
        dSpot.occupiedBy = mezzGuest.id;
        mezzGuest.role = 'dancer';
        mezzGuest.mezzSpotIndex = -1;
        mezzGuest.spotIndex = freeDanceIdx;
        mezzGuest.homeX = dSpot.x;
        mezzGuest.homeZ = dSpot.z;
        mezzGuest.homeYaw = dSpot.yaw;
        mezzGuest.homeFloorY = DANCE_FLOOR_Y;
        mezzGuest.danceStyle = mezzGuest.hasDrink ? 'chillNod' : dSpot.style;
        mezzGuest.zone = 'dancefloor';
        mezzGuest.waypoints = this.buildDescendFromMezzWaypoints(
          oldSpot,
          dSpot.x,
          dSpot.z,
          DANCE_FLOOR_Y
        );
        mezzGuest.action = 'walking';
        mezzGuest.nextAction = 'dancing';
        return;
      }
    }

    if (phase === 2) {
      // 3. Main Floor -> Neon Restrooms (opens 'restrooms' door, freshens up at sink, returns!)
      const dancer = this.npcs.find(
        (n) =>
          n.role === 'dancer' &&
          n.action === 'dancing' &&
          !n.lockedToSpot &&
          n.spotIndex >= 0 &&
          n.x < 0
      );
      if (dancer) {
        const returnX = dancer.homeX;
        const returnZ = dancer.homeZ;
        dancer.zone = 'restrooms';
        dancer.waypoints = [
          { x: -6.4, z: -6.2, floorY: FLOOR_Y },
          { x: -9.5, z: -9.8, floorY: FLOOR_Y },
          { x: -12.6, z: -10.5, floorY: FLOOR_Y },
          { x: -14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'restrooms' },
          { x: -16.0, z: -10.5, floorY: FLOOR_Y },
          { x: -18.3, z: -8.3, floorY: FLOOR_Y },
        ];
        dancer.action = 'walking';
        dancer.nextAction = 'errand-pause';
        dancer.stateTimer = 3.2;
        dancer.pauseTriggerCoatCheck = false;
        dancer.postPauseYaw = returnX < 0 ? Math.PI - 0.15 : Math.PI + 0.15;
        dancer.postPauseFloorY = DANCE_FLOOR_Y;
        dancer.postPauseAction = 'dancing';
        dancer.postPauseWaypoints = [
          { x: -16.0, z: -10.5, floorY: FLOOR_Y },
          { x: -14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'restrooms' },
          { x: -12.4, z: -10.5, floorY: FLOOR_Y },
          { x: -6.4, z: -6.2, floorY: FLOOR_Y },
          { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
        ];
        return;
      }
    }

    // 4. Main Floor -> Backstage Green Room visit (opens 'backstage' door, nods to Kairo, returns!)
    const dancer = this.npcs.find(
      (n) =>
        n.role === 'dancer' &&
        n.action === 'dancing' &&
        !n.lockedToSpot &&
        n.spotIndex >= 0 &&
        n.x > 0
    );
    if (dancer) {
      const returnX = dancer.homeX;
      const returnZ = dancer.homeZ;
      dancer.zone = 'backstage';
      dancer.waypoints = [
        { x: 6.4, z: -6.2, floorY: FLOOR_Y },
        { x: 10.5, z: -9.8, floorY: FLOOR_Y },
        { x: 12.6, z: -10.5, floorY: FLOOR_Y },
        { x: 14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'backstage' },
        { x: 16.5, z: -10.8, floorY: FLOOR_Y },
        { x: 17.1, z: -11.6, floorY: FLOOR_Y },
      ];
      dancer.action = 'walking';
      dancer.nextAction = 'errand-pause';
      dancer.stateTimer = 3.2;
      dancer.pauseTriggerCoatCheck = false;
      dancer.postPauseYaw = Math.PI + 0.15;
      dancer.postPauseFloorY = DANCE_FLOOR_Y;
      dancer.postPauseAction = 'dancing';
      dancer.postPauseWaypoints = [
        { x: 16.2, z: -10.5, floorY: FLOOR_Y },
        { x: 14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'backstage' },
        { x: 12.4, z: -10.5, floorY: FLOOR_Y },
        { x: 6.4, z: -6.2, floorY: FLOOR_Y },
        { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
      ];
    }
  }

  private triggerDanceBarSwap(): void {
    const openBarIdx = this.barStandSpots.findIndex((s) => s.occupiedBy === null);
    const openDanceIdx = this.danceSpots.findIndex((s) => s.occupiedBy === null);

    if (openBarIdx !== -1) {
      const dancer = this.npcs.find(
        (n) =>
          n.role === 'dancer' &&
          n.action === 'dancing' &&
          !n.lockedToSpot &&
          n.spotIndex >= 0 &&
          !n.hasDrink
      );
      if (dancer) {
        this.danceSpots[dancer.spotIndex].occupiedBy = null;
        const barSpot = this.barStandSpots[openBarIdx];
        barSpot.occupiedBy = dancer.id;
        dancer.role = 'bar-patron';
        dancer.spotIndex = openBarIdx;
        dancer.homeX = barSpot.x;
        dancer.homeZ = barSpot.z;
        dancer.homeYaw = barSpot.yaw;
        dancer.homeFloorY = FLOOR_Y;
        dancer.waypoints = [
          { x: -5.2, z: clamp(dancer.z, -4.5, 1.5), floorY: FLOOR_Y },
          { x: -6.2, z: barSpot.z, floorY: FLOOR_Y },
          { x: barSpot.x, z: barSpot.z, floorY: FLOOR_Y },
        ];
        dancer.action = 'walking';
        dancer.nextAction = 'bar-stand';
      }
    }

    if (openDanceIdx !== -1) {
      const barPatron = this.npcs.find(
        (n) => n.role === 'bar-patron' && n.action === 'bar-stand' && n.spotIndex >= 0
      );
      if (barPatron) {
        this.barStandSpots[barPatron.spotIndex].occupiedBy = null;
        const danceSpot = this.danceSpots[openDanceIdx];
        danceSpot.occupiedBy = barPatron.id;
        barPatron.role = 'dancer';
        barPatron.spotIndex = openDanceIdx;
        barPatron.homeX = danceSpot.x;
        barPatron.homeZ = danceSpot.z;
        barPatron.homeYaw = danceSpot.yaw;
        barPatron.homeFloorY = DANCE_FLOOR_Y;
        barPatron.danceStyle = barPatron.hasDrink ? 'chillNod' : danceSpot.style;
        barPatron.waypoints = [
          { x: -5.8, z: barPatron.z, floorY: FLOOR_Y },
          { x: -5.0, z: clamp(danceSpot.z, -6.4, 1.5), floorY: DANCE_FLOOR_Y },
          { x: danceSpot.x, z: danceSpot.z, floorY: DANCE_FLOOR_Y },
        ];
        barPatron.action = 'walking';
        barPatron.nextAction = 'dancing';
      }
    }
  }

  update(
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3,
    intoxication = 0,
    playerDancing = false
  ): void {
    this.latestPlayerPos.copy(playerPos);
    this.currentIntoxication = intoxication;
    this.playerDancingNow = playerDancing;

    // Release active partner dance automatically if player stopped dancing or walked away
    if (this.activePartnerNpc) {
      const dist = Math.hypot(
        this.activePartnerNpc.x - playerPos.x,
        this.activePartnerNpc.z - playerPos.z
      );
      if (!playerDancing || dist > 4.4) {
        this.activePartnerNpc.partnerDanceActive = false;
        this.activePartnerNpc = null;
      }
    }

    this.updateHeartPool(dt, elapsed);
    this.updateBrawl(dt);

    if (this.escortActive) {
      this.stepEscortBouncer(dt);
    }

    if (this.lastTrackIndex !== -1 && audio.trackIndex !== this.lastTrackIndex) {
      this.djTrackReactTimer = 2.6;
    }
    this.lastTrackIndex = audio.trackIndex;
    if (this.djTrackReactTimer > 0) {
      this.djTrackReactTimer = Math.max(0, this.djTrackReactTimer - dt);
    }

    // DJ enthusiastically salutes when player walks up onto the DJ stage!
    const playerOnStage =
      playerPos.y > 2.25 && Math.abs(playerPos.x) < 5.5 && playerPos.z < -9.4;
    if (playerOnStage && !this.playerWasOnStage) {
      this.djTrackReactTimer = Math.max(this.djTrackReactTimer, 2.4);
    }
    this.playerWasOnStage = playerOnStage;

    if (this.hypeBurstTimer > 0) {
      this.hypeBurstTimer = Math.max(0, this.hypeBurstTimer - dt);
    }

    // Multi-burst camera flashes when triggerPaparazziFlash() is active
    if (this.paparazziBurstTimer > 0) {
      const prev = this.paparazziBurstTimer;
      this.paparazziBurstTimer = Math.max(0, this.paparazziBurstTimer - dt);
      // Fire crisp staggered flashes at 0.9s, 0.55s, and 0.25s remaining
      if (
        (prev >= 0.92 && this.paparazziBurstTimer < 0.92) ||
        (prev >= 0.56 && this.paparazziBurstTimer < 0.56) ||
        (prev >= 0.22 && this.paparazziBurstTimer < 0.22)
      ) {
        for (let i = 0; i < this.paparazzi.length; i++) {
          this.paparazzi[i].flashPulse = 1.0;
        }
      }
    }

    if (this.djNpc.rig.headphoneLedMat) {
      this.djNpc.rig.headphoneLedMat.emissiveIntensity =
        1.4 + audio.bass * 1.4 + (audio.isDrop || this.hypeBurstTimer > 0 ? 0.9 : 0);
    }

    this.queueAdmitTimer -= dt;
    if (this.queueAdmitTimer <= 0) {
      this.queueAdmitTimer = 19.0 + (elapsed % 6.0);
      this.triggerQueueAdmission();
    }

    this.swapTimer -= dt;
    if (this.swapTimer <= 0) {
      this.swapTimer = 22.0 + ((elapsed * 1.7) % 8.0);
      this.triggerDanceBarSwap();
    }

    this.activityBrainTimer -= dt;
    if (this.activityBrainTimer <= 0) {
      this.activityBrainTimer = 14.0 + ((elapsed * 1.3) % 6.0);
      this.triggerMultiAreaActivity(elapsed);
    }

    for (let i = 0; i < this.npcs.length; i++) {
      this.updateNPC(this.npcs[i], dt, audio, elapsed, playerPos);
    }

    // V4 Non-Collision Physics Pipeline (zero per-frame allocations!)
    this.applyPlayerYieldAndSeparation(dt, playerPos);
    this.resolvePairwiseSeparation(2);
    this.resolveWorldObstacles();
    this.resolvePairwiseSeparation(1);
    this.syncTransformsAndCircles();
  }

  private isEntityFixed(n: NPCEntity): boolean {
    return n.fixed && n.action !== 'walking';
  }

  private applyPlayerYieldAndSeparation(dt: number, playerPos: THREE.Vector3): void {
    const playerFootY = Math.max(0, playerPos.y - 1.68);
    const maxYieldDist = 0.35;

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const sameFloor = Math.abs(n.floorY - playerFootY) < 1.15;

      if (n.action === 'walking' || n.action === 'pedestrian-walk') {
        if (!sameFloor) continue;
        const dx = n.x - playerPos.x;
        const dz = n.z - playerPos.z;
        const distSq = dx * dx + dz * dz;
        const minDist = PLAYER_RADIUS + n.radius + 0.04;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          n.x = playerPos.x + nx * minDist;
          n.z = playerPos.z + nz * minDist;
        }
        continue;
      }

      if (!n.canYield) continue;

      let yielded = false;
      if (sameFloor) {
        const dx = n.x - playerPos.x;
        const dz = n.z - playerPos.z;
        const distSq = dx * dx + dz * dz;
        const triggerDist = PLAYER_RADIUS + n.radius + 0.06;
        if (distSq < triggerDist * triggerDist) {
          const dist = Math.sqrt(distSq);
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          const push = Math.min(triggerDist - dist, 1.4 * dt);
          n.x += nx * push;
          n.z += nz * push;
          yielded = true;
        }
      }

      // Clamp displacement within maxYieldDist of home spot, or smoothly return home
      const hx = n.x - n.homeX;
      const hz = n.z - n.homeZ;
      const hDistSq = hx * hx + hz * hz;
      if (yielded) {
        if (hDistSq > maxYieldDist * maxYieldDist) {
          const hDist = Math.sqrt(hDistSq);
          n.x = n.homeX + (hx / hDist) * maxYieldDist;
          n.z = n.homeZ + (hz / hDist) * maxYieldDist;
        }
      } else if (hDistSq > 1e-5) {
        const hDist = Math.sqrt(hDistSq);
        const step = Math.min(hDist, 0.55 * dt);
        n.x -= (hx / hDist) * step;
        n.z -= (hz / hDist) * step;
      }
    }
  }

  private resolvePairwiseSeparation(iterations: number): void {
    const count = this.npcs.length;
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < count; i++) {
        const a = this.npcs[i];
        const aFixed = this.isEntityFixed(a);
        for (let j = i + 1; j < count; j++) {
          const b = this.npcs[j];
          if (Math.abs(a.floorY - b.floorY) >= 1.1) continue;
          const bFixed = this.isEntityFixed(b);
          if (aFixed && bFixed) continue;

          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const minDist = a.radius + b.radius + 0.015;
          const distSq = dx * dx + dz * dz;
          if (distSq >= minDist * minDist) continue;

          let nx: number;
          let nz: number;
          let dist: number;
          if (distSq > 1e-8) {
            dist = Math.sqrt(distSq);
            nx = dx / dist;
            nz = dz / dist;
          } else {
            dist = 0;
            const angle = (i * 1.7 + j * 2.3) % (Math.PI * 2);
            nx = Math.cos(angle);
            nz = Math.sin(angle);
          }

          const overlap = minDist - dist;
          if (aFixed) {
            b.x += nx * overlap;
            b.z += nz * overlap;
          } else if (bFixed) {
            a.x -= nx * overlap;
            a.z -= nz * overlap;
          } else if (a.action === 'walking' && b.action !== 'walking') {
            a.x -= nx * overlap * 0.78;
            a.z -= nz * overlap * 0.78;
            b.x += nx * overlap * 0.22;
            b.z += nz * overlap * 0.22;
          } else if (b.action === 'walking' && a.action !== 'walking') {
            b.x += nx * overlap * 0.78;
            b.z += nz * overlap * 0.78;
            a.x -= nx * overlap * 0.22;
            a.z -= nz * overlap * 0.22;
          } else {
            const half = overlap * 0.5;
            a.x -= nx * half;
            a.z -= nz * half;
            b.x += nx * half;
            b.z += nz * half;
          }
        }
      }
    }
  }

  private isOnMezzStairRamp(n: NPCEntity): boolean {
    if (n.z < 3.6 || n.z > 6.0) return false;
    const ax = Math.abs(n.x);
    return ax >= 5.0 && ax <= 11.4 && (n.action === 'walking' || n.floorY > 0.2);
  }

  private resolveWorldObstacles(): void {
    const colliders = this.worldColliders;
    const cLen = colliders.length;
    if (cLen === 0) return;

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      // Skip fixed seated/stationed NPCs & patrons currently climbing the narrow Mezzanine stair ramp
      if (this.isEntityFixed(n) || this.isOnMezzStairRamp(n)) continue;

      const npcMinY = n.floorY + 0.1;
      const npcMaxY = n.floorY + 1.7;
      const r = n.radius;
      const rSq = r * r;

      for (let k = 0; k < cLen; k++) {
        const box = colliders[k];
        if (box.active === false) continue;

        const bMinY = box.minY ?? -1.0;
        const bMaxY = box.maxY ?? 10.0;
        if (bMaxY <= npcMinY || bMinY >= npcMaxY) continue;

        const cx = clamp(n.x, box.minX, box.maxX);
        const cz = clamp(n.z, box.minZ, box.maxZ);
        const dx = n.x - cx;
        const dz = n.z - cz;
        const distSq = dx * dx + dz * dz;

        if (distSq >= rSq) continue;

        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = r - dist;
          n.x += (dx / dist) * push;
          n.z += (dz / dist) * push;
        } else {
          // Center inside AABB: push out along nearest edge
          const penLeft = n.x - box.minX;
          const penRight = box.maxX - n.x;
          const penFront = n.z - box.minZ;
          const penBack = box.maxZ - n.z;
          const minPen = Math.min(penLeft, penRight, penFront, penBack);
          if (minPen === penLeft) n.x = box.minX - r;
          else if (minPen === penRight) n.x = box.maxX + r;
          else if (minPen === penFront) n.z = box.minZ - r;
          else n.z = box.maxZ + r;
        }
      }
    }
  }

  private syncTransformsAndCircles(): void {
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      n.rig.root.position.set(n.x, n.floorY, n.z);
      const circle = this.collisionCircles[i];
      circle.x = n.x;
      circle.y = n.floorY;
      circle.z = n.z;
      circle.radius = n.radius;
      circle.active = n.rig.root.visible;
    }
  }

  private syncCollisionCircles(): void {
    this.syncTransformsAndCircles();
  }

  private updateNPC(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    resetPose(npc.rig.baseHipY);

    if (npc.chatReactTimer > 0) {
      npc.chatReactTimer = Math.max(0, npc.chatReactTimer - dt);
    }

    if (npc.partnerDanceActive) {
      this.stepPartnerDance(npc, audio, elapsed, playerPos);
    } else {
      switch (npc.action) {
        case 'walking':
          this.stepWalking(npc, dt, playerPos);
          break;
        case 'coatcheck-pause':
        case 'errand-pause':
          this.stepPauseState(npc, dt, elapsed);
          break;
        case 'pedestrian-walk':
        case 'pedestrian-admire':
          this.stepPedestrian(npc, dt, elapsed, playerPos);
          break;
        case 'coatcheck-idle':
        case 'coatcheck-hang':
          this.stepCoatCheckElena(npc, dt, elapsed, playerPos);
          break;
        case 'sky-bartender-work':
          this.stepSkyBartender(npc, audio, elapsed, playerPos);
          break;
        case 'mezzanine-chill':
          this.stepMezzanineGuest(npc, dt, audio, elapsed);
          break;
        case 'bouncer-idle':
        case 'bouncer-wave':
          this.stepBouncer(npc, dt, audio, elapsed, playerPos);
          break;
        case 'bouncer-breakup':
          this.stepBouncerBreakup(npc, elapsed);
          break;
        case 'brawl-fight':
          this.stepBrawlFight(npc, elapsed);
          break;
        case 'arcade-play':
          this.stepArcadePlay(npc, elapsed);
          break;
        case 'dj-perform':
          this.stepDJ(npc, audio, elapsed);
          break;
        case 'bartender-patrol':
        case 'bartender-wipe':
        case 'bartender-shake':
        case 'bartender-flair':
        case 'bartender-pour':
        case 'bartender-serve':
          this.stepBartender(npc, dt, audio, elapsed);
          break;
        case 'paparazzi-shoot':
          this.stepPaparazzi(npc, dt, elapsed, playerPos);
          break;
        case 'hostess-greet':
          this.stepHostess(npc, audio, elapsed, playerPos);
          break;
        case 'backstage-seated':
          this.stepBackstageArtist(npc, dt, audio, elapsed, playerPos);
          break;
        case 'tech-inspect':
          this.stepStageTech(npc, elapsed, playerPos);
          break;
        case 'restroom-mirror':
          this.stepRestroomGuest(npc, audio, elapsed, playerPos);
          break;
        case 'queue-wait':
          this.stepQueueWait(npc, dt, elapsed);
          break;
        case 'dancing':
          this.stepDancing(npc, dt, audio, elapsed, playerPos);
          break;
        case 'bar-stand':
        case 'bar-seated':
          this.stepBarPatron(npc, dt, audio, elapsed);
          break;
        case 'vip-seated':
        case 'vip-stand':
          this.stepVIPGuest(npc, dt, audio, elapsed, playerPos);
          break;
      }
    }

    npc.floorY = damp(npc.floorY, npc.targetFloorY, 8, dt);
    npc.yaw = dampAngle(npc.yaw, npc.targetYaw, 7.5, dt);
    npc.rig.root.position.set(npc.x, npc.floorY, npc.z);
    npc.rig.root.rotation.y = npc.yaw;

    const jointSpeed = npc.action === 'bartender-shake' ? 20 : npc.action === 'dancing' ? 14 : 10;
    applyDampedPose(npc.rig, dt, jointSpeed);
  }

  private stepPartnerDance(
    npc: NPCEntity,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const beatAngle = audio.beatPhase * Math.PI * 2;
    const barAngle = audio.barPhase * Math.PI * 2;
    const kick = Math.pow(Math.max(0, 1 - audio.beatPhase * 1.4), 2);

    // Face player directly for synced face-to-face Partner Dance!
    npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
    _pose.hipY = npc.rig.baseHipY - kick * 0.075;
    _pose.hipRotY = Math.sin(barAngle) * 0.24;
    _pose.hipRotZ = Math.sin(beatAngle * 0.5) * 0.1;
    _pose.lHipX = -kick * 0.22;
    _pose.lKneeX = kick * 0.44;
    _pose.rHipX = -kick * 0.22;
    _pose.rKneeX = kick * 0.44;

    _pose.torsoY = -Math.sin(barAngle) * 0.22;
    _pose.torsoZ = -Math.sin(beatAngle * 0.5) * 0.1;
    _pose.headX = Math.sin(beatAngle) * 0.14;
    _pose.headZ = Math.cos(barAngle) * 0.12;

    // Enthusiastic rhythmic partner-dance arm waves!
    _pose.lShoulderX = -1.05 + Math.sin(beatAngle) * 0.42;
    _pose.lShoulderZ = 0.38 + Math.cos(barAngle) * 0.18;
    _pose.lElbowX = -0.95 + Math.cos(beatAngle) * 0.25;
    _pose.rShoulderX = -1.05 - Math.sin(beatAngle) * 0.42;
    _pose.rShoulderZ = -0.38 - Math.cos(barAngle) * 0.18;
    _pose.rElbowX = -0.95 - Math.cos(beatAngle) * 0.25;

    // Occasional sparkle burst during romantic partner dancing!
    if (npc.isRomanceable && Math.sin(elapsed * 2.2) > 0.96) {
      this.spawnHeartBurst(npc.x, npc.floorY, npc.z, 2);
    }
  }

  private stepBrawlFight(npc: NPCEntity, elapsed: number): void {
    const t = elapsed + npc.phaseOffset;
    const jab = Math.sin(t * 9.5);
    const shove = Math.max(0, Math.sin(t * 5.0));

    _pose.hipY = npc.rig.baseHipY - 0.08;
    _pose.lHipZ = 0.12;
    _pose.rHipZ = -0.12;
    _pose.lHipX = -0.22;
    _pose.lKneeX = 0.36;
    _pose.rHipX = 0.14;
    _pose.rKneeX = 0.22;

    _pose.torsoX = 0.18 + shove * 0.14;
    _pose.torsoY = jab * 0.28;
    _pose.headX = 0.08;
    _pose.headY = -jab * 0.18;

    // Aggressive raised fists & shoving arms!
    _pose.lShoulderX = -1.25 - Math.max(0, jab) * 0.45;
    _pose.lShoulderZ = 0.28;
    _pose.lElbowX = -1.45 + Math.max(0, jab) * 0.75;
    _pose.rShoulderX = -1.25 - Math.max(0, -jab) * 0.45;
    _pose.rShoulderZ = -0.28;
    _pose.rElbowX = -1.45 + Math.max(0, -jab) * 0.75;
  }

  private stepBouncerBreakup(npc: NPCEntity, elapsed: number): void {
    const wave = Math.sin(elapsed * 6.5);
    _pose.hipY = npc.rig.baseHipY;
    _pose.lHipZ = 0.1;
    _pose.rHipZ = -0.1;
    _pose.torsoX = 0.1;
    _pose.headY = Math.sin(elapsed * 7.5) * 0.32;
    // Left arm firm stop palm, right arm pointing sternly toward the exit!
    _pose.lShoulderX = -1.35;
    _pose.lShoulderZ = 0.22;
    _pose.lElbowX = -0.35;
    _pose.rShoulderX = -1.32;
    _pose.rShoulderZ = -0.78 - wave * 0.22;
    _pose.rElbowX = -0.25;
  }

  private stepArcadePlay(npc: NPCEntity, elapsed: number): void {
    const t = elapsed + npc.phaseOffset;
    _pose.hipY = npc.rig.baseHipY - 0.03;
    _pose.torsoX = 0.12;
    _pose.headX = -0.05 + Math.sin(t * 2.4) * 0.06;
    // Left hand working joystick, right hand mashing arcade buttons!
    _pose.lShoulderX = -0.82 + Math.sin(t * 6.5) * 0.08;
    _pose.lShoulderY = Math.cos(t * 5.2) * 0.14;
    _pose.lElbowX = -1.05;
    _pose.rShoulderX = -0.8 + Math.sin(t * 14.0) * 0.06;
    _pose.rElbowX = -1.08 - Math.abs(Math.sin(t * 14.0)) * 0.14;
  }

  private stepPauseState(npc: NPCEntity, dt: number, elapsed: number): void {
    const t = elapsed + npc.phaseOffset;
    if (npc.action === 'coatcheck-pause') {
      npc.targetYaw = -Math.PI * 0.5; // face Elena at coatroom counter (-X)
      if (npc.pauseTriggerCoatCheck) {
        npc.pauseTriggerCoatCheck = false;
        this.triggerCoatCheckAction();
      }
      _pose.hipY = npc.rig.baseHipY;
      _pose.rShoulderX = -0.68;
      _pose.rElbowX = -0.9;
      _pose.lShoulderX = -0.58;
      _pose.lElbowX = -0.85;
      _pose.headX = Math.sin(t * 3.0) * 0.08;
    } else {
      // Restrooms sink check or Backstage nod to Kairo
      npc.targetYaw = npc.zone === 'restrooms' ? 0 : Math.PI * 0.5;
      _pose.hipY = npc.rig.baseHipY + Math.sin(t * 2.0) * 0.008;
      _pose.headY = Math.sin(t * 1.6) * 0.28;
      _pose.rShoulderX = -0.95;
      _pose.rElbowX = -1.45 + Math.sin(t * 3.5) * 0.14;
    }

    npc.stateTimer -= dt;
    if (npc.stateTimer <= 0) {
      npc.waypoints = npc.postPauseWaypoints;
      npc.postPauseWaypoints = [];
      npc.action = 'walking';
      npc.nextAction = npc.postPauseAction;
      npc.homeYaw = npc.postPauseYaw;
      npc.homeFloorY = npc.postPauseFloorY;
    }
  }

  private stepPedestrian(
    npc: NPCEntity,
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    npc.stateTimer -= dt;

    if (npc.action === 'pedestrian-admire') {
      // Pause briefly to glance up at the glowing VELVET PULSE marquee!
      npc.targetYaw = Math.PI; // face -Z toward club facade
      _pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.4) * 0.006;
      _pose.headX = -0.22 + Math.sin(t * 1.2) * 0.05;
      _pose.headY = Math.sin(t * 0.9) * 0.25;
      if (npc.hasPhone) {
        _pose.lShoulderX = -0.58;
        _pose.lElbowX = -1.2;
      }
      if (npc.stateTimer <= 0) {
        npc.action = 'pedestrian-walk';
        npc.stateTimer = 9.0 + Math.abs(Math.sin(t * 2.1)) * 6.0;
      }
      return;
    }

    // Occasional brief admire pause when passing in front of the glowing marquee on near sidewalk
    if (npc.stateTimer <= 0 && npc.pedLaneZ < 20 && Math.abs(npc.x) < 4.2) {
      npc.action = 'pedestrian-admire';
      npc.stateTimer = 2.4 + Math.abs(Math.cos(t)) * 1.4;
      return;
    }

    // Stroll smoothly east <-> west along assigned sidewalk lane with look-ahead avoidance
    let vx = npc.pedDir * npc.walkSpeed;
    let vz = (npc.pedLaneZ - npc.z) * 1.4;

    const dirX = npc.pedDir;
    const lookAhead = 1.35;
    const lookAheadSq = lookAhead * lookAhead;

    for (let i = 0; i < this.npcs.length; i++) {
      const other = this.npcs[i];
      if (other === npc || Math.abs(other.floorY - npc.floorY) >= 1.1) continue;
      const ox = other.x - npc.x;
      const oz = other.z - npc.z;
      const dSq = ox * ox + oz * oz;
      if (dSq < 1e-6 || dSq >= lookAheadSq) continue;
      if (ox * dirX < -0.1) continue;
      if (Math.abs(oz) < npc.radius + other.radius + 0.24) {
        const d = Math.sqrt(dSq);
        const urg = (lookAhead - d) / lookAhead;
        const sideZ = oz >= 0 ? -1 : 1;
        vz += sideZ * urg * 1.25;
      }
    }

    // Steer gently around player on sidewalk
    const playerFootY = Math.max(0, playerPos.y - 1.68);
    if (Math.abs(playerFootY - npc.floorY) < 1.1) {
      const px = playerPos.x - npc.x;
      const pz = playerPos.z - npc.z;
      const pSq = px * px + pz * pz;
      if (pSq > 1e-6 && pSq < 1.45 * 1.45 && px * dirX > -0.15) {
        const pD = Math.sqrt(pSq);
        if (Math.abs(pz) < npc.radius + PLAYER_RADIUS + 0.25) {
          const urg = (1.45 - pD) / 1.45;
          const sideZ = pz >= 0 ? -1 : 1;
          vz += sideZ * urg * 1.5;
        }
      }
    }

    const speedMag = Math.sqrt(vx * vx + vz * vz);
    const capped = Math.min(speedMag, npc.walkSpeed * 1.12);
    if (speedMag > 0.01) {
      npc.x += (vx / speedMag) * capped * dt;
      npc.z += (vz / speedMag) * capped * dt;
      npc.targetYaw = Math.atan2(vx, vz);
    }

    // Keep strictly on assigned sidewalk strip & reverse smoothly at block ends
    if (npc.pedLaneZ < 20) {
      npc.z = clamp(npc.z, 14.85, 15.65);
    } else {
      npc.z = clamp(npc.z, 26.2, 27.7);
    }
    if (npc.x >= npc.pedMaxX) {
      npc.x = npc.pedMaxX;
      npc.pedDir = -1;
    } else if (npc.x <= npc.pedMinX) {
      npc.x = npc.pedMinX;
      npc.pedDir = 1;
    }

    // Natural pedestrian walking gait
    npc.walkCycle += capped * dt * 4.3;
    const stride = Math.sin(npc.walkCycle);
    const liftL = Math.max(0, Math.cos(npc.walkCycle));
    const liftR = Math.max(0, -Math.cos(npc.walkCycle));
    _pose.hipY = npc.rig.baseHipY + Math.abs(Math.cos(npc.walkCycle)) * 0.022 - 0.01;
    _pose.hipRotY = stride * 0.07;
    _pose.torsoY = -stride * 0.07;
    _pose.lHipX = -stride * 0.44;
    _pose.lKneeX = 0.07 + liftL * 0.52;
    _pose.rHipX = stride * 0.44;
    _pose.rKneeX = 0.07 + liftR * 0.52;

    if (npc.hasPhone) {
      _pose.lShoulderX = -0.56;
      _pose.lElbowX = -1.2;
      _pose.headX = 0.24;
    } else {
      _pose.lShoulderX = stride * 0.34;
      _pose.lElbowX = -0.22;
    }
    _pose.rShoulderX = -stride * 0.34;
    _pose.rElbowX = -0.22;
  }

  private stepCoatCheckElena(
    npc: NPCEntity,
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    _pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.4) * 0.007;

    if (npc.action === 'coatcheck-hang') {
      npc.stateTimer -= dt;
      // Brief graceful 3/4 reach toward the side coat rack (keeping face visible!), then turn back & nod warmly
      if (npc.stateTimer > 1.7) {
        npc.targetYaw = Math.PI * 0.14;
        const reach = Math.sin(elapsed * 4.8) * 0.1;
        _pose.lShoulderX = -0.95 + reach;
        _pose.lElbowX = -0.65;
        _pose.rShoulderX = -1.05 - reach;
        _pose.rElbowX = -0.58;
        _pose.headX = -0.06;
        _pose.headY = 0.25;
      } else {
        npc.targetYaw = Math.PI * 0.5;
        _pose.headX = Math.sin(elapsed * 4.5) * 0.1;
        _pose.headY = 0;
        _pose.rShoulderX = -0.72;
        _pose.rElbowX = -0.68;
        _pose.lShoulderX = -0.45;
        _pose.lElbowX = -0.85;
      }
      if (npc.stateTimer <= 0) {
        npc.action = 'coatcheck-idle';
      }
      return;
    }

    npc.targetYaw = npc.homeYaw;
    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 4.5 && playerPos.z > 5.8 && playerPos.z < 10.2) {
      let rel = Math.atan2(dx, dz) - npc.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      _pose.headY = clamp(rel, -0.75, 0.75);
    } else {
      _pose.headY = Math.sin(t * 0.65) * 0.3;
    }

    if (npc.chatReactTimer > 0) {
      _pose.rShoulderX = -0.82 + Math.sin(elapsed * 4.6) * 0.16;
      _pose.rElbowX = -0.85;
      _pose.lShoulderX = -0.45;
      _pose.lElbowX = -0.9;
    } else {
      _pose.lShoulderX = -0.42;
      _pose.lElbowX = -0.95;
      _pose.rShoulderX = -0.42;
      _pose.rElbowX = -0.95;
    }
  }

  private stepSkyBartender(
    npc: NPCEntity,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    const beatAngle = audio.beatPhase * Math.PI * 2;
    _pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.015;
    _pose.headX = Math.sin(beatAngle) * 0.09;

    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 5.0 && playerPos.y > 3.5) {
      let rel = Math.atan2(dx, dz) - npc.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      _pose.headY = clamp(rel, -0.7, 0.7);
    } else {
      _pose.headY = Math.sin(t * 0.55) * 0.28;
    }

    if (this.hypeBurstTimer > 0 || npc.chatReactTimer > 0) {
      // Raise golden champagne flute in welcome toast!
      _pose.rShoulderX = -1.35 + Math.sin(beatAngle) * 0.14;
      _pose.rElbowX = -0.65;
      _pose.lShoulderX = -0.62 + Math.sin(t * 4.0) * 0.18;
      _pose.lElbowX = -0.92;
    } else {
      // Pouring / presenting champagne & wiping marble counter
      _pose.rShoulderX = -0.65 + Math.sin(t * 1.4) * 0.14;
      _pose.rElbowX = -1.15;
      _pose.lShoulderX = -0.72 + Math.cos(t * 2.6) * 0.16;
      _pose.lShoulderY = Math.sin(t * 2.6) * 0.25;
      _pose.lElbowX = -0.82;
    }
  }

  private stepMezzanineGuest(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number
  ): void {
    const t = elapsed + npc.phaseOffset;
    const beatAngle = audio.beatPhase * Math.PI * 2;
    const barAngle = audio.barPhase * Math.PI * 2;
    npc.sipTimer -= dt;
    if (npc.sipTimer < -1.5) {
      npc.sipTimer = 5.2 + Math.abs(Math.sin(t * 1.2)) * 4.8;
    }

    const cheering = audio.isDrop || this.hypeBurstTimer > 0;
    const sipping = !cheering && npc.hasDrink && npc.sipTimer < 0;

    _pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.022;
    _pose.hipRotZ = Math.sin(barAngle + npc.phaseOffset) * 0.06;
    _pose.torsoX = cheering ? 0.06 : 0.1; // leaning lightly over glass balcony rail!
    _pose.headX = (cheering ? -0.04 : 0.12) + Math.sin(beatAngle) * 0.12;
    _pose.headY = Math.sin(t * 0.55) * 0.26;

    if (cheering) {
      // Raise champagne glass high over the glass balcony railing cheering down at the crowd!
      const pump = Math.sin(beatAngle) * 0.22;
      _pose.rShoulderX = -2.15 + pump;
      _pose.rShoulderZ = -0.24;
      _pose.rElbowX = -0.45;
      _pose.lShoulderX = -2.05 - pump;
      _pose.lShoulderZ = 0.28;
      _pose.lElbowX = -0.5;
      return;
    }

    // Left arm resting casually toward glass railing or gesturing
    _pose.lShoulderX = -0.48 + Math.sin(barAngle) * 0.14;
    _pose.lShoulderZ = 0.16;
    _pose.lElbowX = -0.95;

    if (sipping) {
      _pose.rShoulderX = -0.96;
      _pose.rShoulderY = 0.22;
      _pose.rElbowX = -1.66;
      _pose.headX = -0.08;
    } else {
      _pose.rShoulderX = -0.52 + Math.sin(beatAngle) * 0.06;
      _pose.rShoulderZ = -0.14;
      _pose.rElbowX = -1.18;
    }
  }

  private stepHostess(
    npc: NPCEntity,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    const beatAngle = audio.beatPhase * Math.PI * 2;
    _pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.015;
    _pose.hipRotZ = Math.sin(t * 1.0) * 0.045;
    _pose.torsoZ = -Math.sin(t * 1.0) * 0.03;

    // Left hand holds glowing VIP guestlist tablet gracefully at chest height
    _pose.lShoulderX = -0.62;
    _pose.lShoulderY = -0.26;
    _pose.lShoulderZ = 0.16;
    _pose.lElbowX = -1.24;

    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);

    if (npc.chatReactTimer > 0 || (dist < 5.5 && playerPos.z < 6.5)) {
      npc.targetYaw = Math.atan2(dx, dz);
      _pose.headX = Math.sin(beatAngle) * 0.08;
      // Warm welcoming wave / gesture with right hand
      const wave = Math.sin(elapsed * 4.5);
      _pose.rShoulderX = -0.88 + wave * 0.16;
      _pose.rShoulderZ = -0.28;
      _pose.rElbowX = -0.82 + Math.cos(elapsed * 4.5) * 0.22;
    } else {
      npc.targetYaw = npc.homeYaw;
      _pose.headY = Math.sin(t * 0.7) * 0.35;
      _pose.headX = 0.08 + Math.sin(beatAngle) * 0.08;
      _pose.rShoulderX = -0.42;
      _pose.rShoulderY = 0.25;
      _pose.rElbowX = -1.12 + Math.sin(t * 3.0) * 0.08;
    }
  }

  private stepPaparazzi(
    npc: NPCEntity,
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;

    // Track player smoothly whenever player is outside on the street/red carpet!
    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const trackingPlayer = playerPos.z > 9.6 && dist < 11.5;

    if (trackingPlayer) {
      npc.targetYaw = Math.atan2(dx, dz);
    } else {
      npc.targetYaw = npc.homeYaw + Math.sin(t * 0.55) * 0.28;
    }

    // Occasional ambient flash at entering guests or passing street activity
    npc.ambientFlashTimer -= dt;
    if (npc.ambientFlashTimer <= 0) {
      npc.ambientFlashTimer = 6.0 + Math.abs(Math.sin(t * 1.9)) * 5.0;
      if (playerPos.z > 9.5) {
        npc.flashPulse = Math.max(npc.flashPulse, 0.72);
      }
    }

    // Decay flash emissive + real PointLight intensity rapidly (crisp xenon strobe!)
    if (npc.flashPulse > 0) {
      npc.flashPulse = Math.max(0, npc.flashPulse - dt * 5.5);
    }
    const flashCurve = npc.flashPulse * npc.flashPulse;
    if (npc.rig.cameraFlashMat) {
      npc.rig.cameraFlashMat.emissiveIntensity = 0.12 + flashCurve * 16.0;
    }
    if (npc.rig.cameraFlashLight) {
      npc.rig.cameraFlashLight.intensity = flashCurve * 20.0;
    }

    // Dynamic paparazzi crouch / lean framing shots
    const shootingHard = this.paparazziBurstTimer > 0 || (trackingPlayer && dist < 5.5);
    const crouch = shootingHard
      ? 0.24 + Math.sin(t * 3.8) * 0.05
      : 0.1 + Math.sin(t * 1.1) * 0.08;

    _pose.hipY = npc.rig.baseHipY - crouch * 0.24;
    _pose.lHipX = -crouch * 0.75;
    _pose.lKneeX = crouch * 1.4;
    _pose.rHipX = -crouch * 0.65;
    _pose.rKneeX = crouch * 1.25;
    _pose.lHipZ = 0.09;
    _pose.rHipZ = -0.09;

    _pose.torsoX = 0.16 + crouch * 0.18;
    _pose.torsoZ = Math.sin(t * 1.5) * 0.09;
    _pose.headX = -0.06;
    _pose.headZ = -0.1 + Math.sin(t * 1.5) * 0.08;

    // Right hand holds DSLR up to eye/viewfinder level, left hand supports telephoto lens!
    const aimLift = shootingHard ? -1.16 : -0.96 + Math.sin(t * 1.4) * 0.1;
    _pose.rShoulderX = aimLift;
    _pose.rShoulderY = 0.24;
    _pose.rShoulderZ = -0.22;
    _pose.rElbowX = -1.52;

    _pose.lShoulderX = aimLift + 0.08;
    _pose.lShoulderY = -0.38;
    _pose.lShoulderZ = 0.2;
    _pose.lElbowX = -1.48;
  }

  private stepBackstageArtist(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    const beatAngle = audio.beatPhase * Math.PI * 2;
    npc.sipTimer -= dt;
    if (npc.sipTimer < -1.5) {
      npc.sipTimer = 5.5 + Math.abs(Math.sin(t)) * 5.0;
    }
    const sipping = npc.sipTimer < 0 && npc.chatReactTimer <= 0;

    // Relaxed seated posture on the Green Room plush sofa (y = 0, cushion ~0.44m)
    _pose.hipY = 0.5;
    _pose.lHipX = -1.46;
    _pose.lKneeX = 1.48;
    _pose.rHipX = -1.4;
    _pose.rKneeX = 1.42;
    _pose.lHipZ = 0.1;
    _pose.rHipZ = -0.1;
    _pose.torsoX = -0.08;

    // Look toward player when player is in the Green Room
    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 6.0 && playerPos.x > 14.0) {
      let rel = Math.atan2(dx, dz) - npc.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      _pose.headY = clamp(rel, -0.75, 0.75);
    } else {
      _pose.headY = Math.sin(t * 0.6) * 0.25;
    }
    _pose.headX = Math.sin(beatAngle) * 0.12;

    if (npc.chatReactTimer > 0) {
      // Friendly expressive wave/gesture while chatting backstage
      _pose.lShoulderX = -0.9 + Math.sin(elapsed * 5.2) * 0.22;
      _pose.lShoulderZ = 0.34;
      _pose.lElbowX = -1.05 + Math.cos(elapsed * 5.2) * 0.25;
      _pose.rShoulderX = -0.58;
      _pose.rElbowX = -1.2;
    } else {
      _pose.lShoulderX = -0.35;
      _pose.lShoulderZ = 0.22;
      _pose.lElbowX = -0.78;
      if (sipping) {
        _pose.rShoulderX = -0.96;
        _pose.rShoulderY = 0.24;
        _pose.rElbowX = -1.66;
        _pose.headX = -0.1;
      } else {
        _pose.rShoulderX = -0.46;
        _pose.rShoulderZ = -0.14;
        _pose.rElbowX = -1.18;
      }
    }
  }

  private stepStageTech(npc: NPCEntity, elapsed: number, playerPos: THREE.Vector3): void {
    const t = elapsed + npc.phaseOffset;
    _pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.3) * 0.006;
    _pose.lHipZ = 0.05;
    _pose.rHipZ = -0.05;

    // Left hand holds clipboard up at chest height
    _pose.lShoulderX = -0.62;
    _pose.lShoulderY = -0.22;
    _pose.lShoulderZ = 0.14;
    _pose.lElbowX = -1.18;

    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);

    if (npc.chatReactTimer > 0 || (dist < 4.5 && playerPos.x > 14.0)) {
      npc.targetYaw = Math.atan2(dx, dz);
      _pose.headX = Math.sin(elapsed * 3.8) * 0.08;
      _pose.rShoulderX = -0.72 + Math.sin(elapsed * 4.4) * 0.18;
      _pose.rShoulderZ = -0.24;
      _pose.rElbowX = -0.95 + Math.cos(elapsed * 4.4) * 0.2;
    } else {
      npc.targetYaw = npc.homeYaw;
      _pose.headX = 0.28 + Math.sin(t * 1.1) * 0.06;
      _pose.headY = 0.16;
      // Right hand ticking off items on clipboard
      _pose.rShoulderX = -0.56 + Math.sin(t * 3.2) * 0.07;
      _pose.rShoulderY = 0.34;
      _pose.rElbowX = -1.25 + Math.cos(t * 4.5) * 0.1;
    }
  }

  private stepRestroomGuest(
    npc: NPCEntity,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    const beatAngle = audio.beatPhase * Math.PI * 2;
    _pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.015;
    _pose.hipRotZ = Math.sin(t * 1.1) * 0.06;

    if (npc.chatReactTimer > 0) {
      // Turns around from mirror to chat warmly with player
      npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
      _pose.headX = Math.sin(elapsed * 3.5) * 0.08;
      _pose.rShoulderX = -0.75 + Math.sin(elapsed * 4.5) * 0.2;
      _pose.rShoulderZ = -0.24;
      _pose.rElbowX = -1.0 + Math.cos(elapsed * 4.5) * 0.22;
      _pose.lShoulderX = -0.28;
      _pose.lElbowX = -0.65;
    } else {
      // Facing neon vanity mirror checking hair & adjusting sunglasses!
      npc.targetYaw = npc.homeYaw;
      _pose.headY = Math.sin(t * 0.9) * 0.32;
      _pose.headZ = Math.cos(t * 0.9) * 0.09;

      const adjustingHair = Math.sin(t * 0.65) > 0;
      if (adjustingHair) {
        _pose.rShoulderX = -1.35;
        _pose.rShoulderZ = -0.42;
        _pose.rElbowX = -1.78 + Math.sin(t * 3.4) * 0.12;
        _pose.lShoulderX = -0.4;
        _pose.lElbowX = -0.9;
      } else {
        // Adjusting sunglasses with left hand, hip cocked
        _pose.lShoulderX = -1.18;
        _pose.lShoulderZ = 0.28;
        _pose.lElbowX = -1.72;
        _pose.rShoulderX = -0.24;
        _pose.rShoulderZ = -0.26;
        _pose.rElbowX = -0.95;
      }
    }
  }

  private stepWalking(npc: NPCEntity, dt: number, playerPos: THREE.Vector3): void {
    if (npc.waypoints.length === 0) {
      npc.action = npc.nextAction;
      npc.targetYaw = npc.homeYaw;
      npc.targetFloorY = npc.homeFloorY;
      if (npc.action === 'bar-stand') {
        npc.hasDrink = true;
        npc.rig.setDrinkVisible(true);
      } else if (npc.action === 'queue-wait' && (npc.queueSlot === 1 || npc.queueSlot === 3)) {
        npc.hasPhone = true;
        npc.rig.setPhoneVisible(true);
      }
      return;
    }

    const wp = npc.waypoints[0];
    const dx = wp.x - npc.x;
    const dz = wp.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);

    // Trigger door auto-open earlier (2.45m) so doors swing clear before reaching the door collider!
    let waitingForDoor = false;
    if (wp.doorId && dist < 2.45) {
      const door = this.doorMap.get(wp.doorId);
      if (door && !door.locked) {
        door.pulseOpenForNPC(3.4);
        if (door.openness < 0.55 && dist < 1.25) {
          waitingForDoor = true;
        }
      }
    }

    if (dist < 0.16) {
      npc.waypoints.shift();
      return;
    }

    if (waitingForDoor) {
      npc.targetYaw = Math.atan2(dx, dz);
      npc.stuckAccum = 0;
      npc.stuckCheckTimer = 1.2;
      npc.lastCheckX = npc.x;
      npc.lastCheckZ = npc.z;
      _pose.hipY = npc.rig.baseHipY;
      return;
    }

    // Active Stuck Detector & Evasive Sidestep Recovery (prevents walking deadlocks!)
    npc.stuckCheckTimer -= dt;
    if (npc.stuckCheckTimer <= 0) {
      const moved = Math.hypot(npc.x - npc.lastCheckX, npc.z - npc.lastCheckZ);
      npc.lastCheckX = npc.x;
      npc.lastCheckZ = npc.z;
      npc.stuckCheckTimer = 1.2;

      if (moved < 0.14) {
        npc.stuckAccum += 1.2;
        if (npc.stuckAccum >= 3.2) {
          // Gracefully skip blocked intermediate waypoint (or settle if near final destination)
          npc.stuckAccum = 0;
          npc.evadeTimer = 0;
          if (npc.waypoints.length > 1) {
            npc.waypoints.shift();
          } else {
            npc.waypoints = [];
            npc.action = npc.nextAction;
          }
          return;
        }
        // Engage 1.4s perpendicular evasive sidestep!
        const sign = npc.stuckAccum > 1.5 ? -1 : 1;
        npc.evadeTimer = 1.4;
        npc.evadeDirX = -(dz / dist) * sign;
        npc.evadeDirZ = (dx / dist) * sign;
      } else {
        npc.stuckAccum = 0;
      }
    }

    const dirX = dx / dist;
    const dirZ = dz / dist;
    // Walker's consistent right-hand unit vector in Y-up Three.js: F x U = (-dirZ, +dirX)
    const rightX = -dirZ;
    const rightZ = dirX;
    let vx = dirX * npc.walkSpeed;
    let vz = dirZ * npc.walkSpeed;

    if (npc.evadeTimer > 0) {
      npc.evadeTimer = Math.max(0, npc.evadeTimer - dt);
      vx += npc.evadeDirX * npc.walkSpeed * 0.95;
      vz += npc.evadeDirZ * npc.walkSpeed * 0.95;
      if (dist < 0.45) {
        npc.waypoints.shift();
        npc.evadeTimer = 0;
        return;
      }
    }

    // Look-ahead right-hand tangential steering around nearby NPCs & player (zero allocations!)
    const lookAhead = 1.3;
    const lookAheadSq = lookAhead * lookAhead;
    let steerX = 0;
    let steerZ = 0;

    for (let i = 0; i < this.npcs.length; i++) {
      const other = this.npcs[i];
      if (other === npc) continue;
      if (Math.abs(other.floorY - npc.floorY) >= 1.2) continue;

      const ox = other.x - npc.x;
      const oz = other.z - npc.z;
      const oDistSq = ox * ox + oz * oz;
      if (oDistSq < 1e-6 || oDistSq >= lookAheadSq) continue;

      const fwdProj = ox * dirX + oz * dirZ;
      if (fwdProj < -0.15) continue;

      const oDist = Math.sqrt(oDistSq);
      const rightProj = ox * rightX + oz * rightZ;
      const clearance = npc.radius + other.radius + 0.26;
      if (Math.abs(rightProj) < clearance) {
        const urgency = (lookAhead - oDist) / lookAhead;
        // Consistent right-hand passing rule (bias right unless obstacle is already far right!)
        const side = rightProj > 0.22 ? -1 : 1;
        steerX += rightX * side * urgency * 1.55 - (ox / oDist) * urgency * 0.5;
        steerZ += rightZ * side * urgency * 1.55 - (oz / oDist) * urgency * 0.5;
      }
    }

    // Look-ahead tangential avoidance around player (on same elevation)
    const playerFootY = Math.max(0, playerPos.y - 1.68);
    if (Math.abs(playerFootY - npc.floorY) < 1.2 && npc.role !== 'bartender') {
      const px = playerPos.x - npc.x;
      const pz = playerPos.z - npc.z;
      const pDistSq = px * px + pz * pz;
      const pLookAhead = 1.45;
      if (pDistSq > 1e-6 && pDistSq < pLookAhead * pLookAhead) {
        const pDist = Math.sqrt(pDistSq);
        const fwdProj = px * dirX + pz * dirZ;
        const rightProj = px * rightX + pz * rightZ;
        const clearance = npc.radius + PLAYER_RADIUS + 0.3;
        if (fwdProj > -0.2 && Math.abs(rightProj) < clearance) {
          const urgency = (pLookAhead - pDist) / pLookAhead;
          const side = rightProj > 0.18 ? -1 : 1;
          steerX += rightX * side * urgency * 1.95 - (px / pDist) * urgency * 0.85;
          steerZ += rightZ * side * urgency * 1.95 - (pz / pDist) * urgency * 0.85;
        }
      }
    }

    vx += steerX;
    vz += steerZ;

    const speedMag = Math.sqrt(vx * vx + vz * vz);
    const cappedSpeed = Math.min(speedMag, npc.walkSpeed * 1.15);
    const stepDist = Math.min(dist, cappedSpeed * dt);
    if (speedMag > 0.01) {
      npc.x += (vx / speedMag) * stepDist;
      npc.z += (vz / speedMag) * stepDist;
      npc.targetYaw = Math.atan2(vx, vz);
    }
    npc.targetFloorY = wp.floorY;

    // Continuous step-by-step elevation interpolation while climbing/descending Level 2 Grand Stairs!
    if (npc.z >= 3.6 && npc.z <= 6.0 && Math.abs(npc.x) >= 5.15 && Math.abs(npc.x) <= 11.25) {
      if (wp.floorY > 1.5 || npc.floorY > 0.25) {
        const stairT = clamp((Math.abs(npc.x) - 5.2) / 6.0, 0, 1);
        const stairY = stairT * MEZZ_Y;
        npc.floorY = stairY;
        npc.targetFloorY = stairY;
      }
    }

    npc.walkCycle += speedMag * dt * 4.4;
    const stride = Math.sin(npc.walkCycle);
    const liftL = Math.max(0, Math.cos(npc.walkCycle));
    const liftR = Math.max(0, -Math.cos(npc.walkCycle));

    _pose.hipY = npc.rig.baseHipY + Math.abs(Math.cos(npc.walkCycle)) * 0.025 - 0.012;
    _pose.hipRotY = stride * 0.08;
    _pose.torsoX = 0.05;
    _pose.torsoY = -stride * 0.08;

    _pose.lHipX = -stride * 0.48;
    _pose.lKneeX = 0.08 + liftL * 0.58;
    _pose.rHipX = stride * 0.48;
    _pose.rKneeX = 0.08 + liftR * 0.58;

    _pose.lShoulderX = stride * 0.38;
    _pose.lElbowX = -0.22 - Math.max(0, -stride) * 0.2;

    if (npc.hasDrink) {
      _pose.rShoulderX = -0.42;
      _pose.rShoulderZ = -0.1;
      _pose.rElbowX = -1.05;
    } else {
      _pose.rShoulderX = -stride * 0.38;
      _pose.rElbowX = -0.22 - Math.max(0, stride) * 0.2;
    }
  }

  private stepBouncer(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    const isEntrance = npc.role === 'bouncer-entrance';
    const beatPulse = Math.sin(audio.beatPhase * Math.PI * 2);

    _pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.4) * 0.008;
    _pose.hipRotZ = Math.sin(t * 0.7) * 0.02;
    _pose.torsoZ = -Math.sin(t * 0.7) * 0.015;
    _pose.lHipZ = 0.06;
    _pose.rHipZ = -0.06;

    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const vigilant = this.currentIntoxication >= 0.55;
    const trackRange = vigilant ? (isEntrance ? 11.5 : 9.5) : isEntrance ? 7.5 : 5.5;

    if (dist < trackRange) {
      const worldAngle = Math.atan2(dx, dz);
      let relAngle = worldAngle - npc.yaw;
      while (relAngle > Math.PI) relAngle -= Math.PI * 2;
      while (relAngle < -Math.PI) relAngle += Math.PI * 2;
      _pose.headY = clamp(relAngle, -0.88, 0.88);
      _pose.headX = clamp((npc.floorY + 1.65 - playerPos.y) * 0.15, -0.2, 0.2) + (vigilant ? 0.06 : 0);
      if (vigilant) {
        _pose.torsoY = clamp(relAngle * 0.35, -0.32, 0.32);
      }
    } else {
      _pose.headY = Math.sin(t * 0.55) * 0.42;
      _pose.headX = isEntrance ? 0.02 : beatPulse * 0.04;
    }

    if (npc.action === 'bouncer-wave') {
      npc.stateTimer -= dt;
      const wavePhase = Math.sin(elapsed * 5.2);
      _pose.headX += Math.sin(elapsed * 4.5) * 0.12 + 0.05;
      _pose.torsoY = isEntrance ? -0.18 : 0.18;

      _pose.lShoulderX = -0.15;
      _pose.lShoulderZ = 0.14;
      _pose.lElbowX = -0.35;

      _pose.rShoulderX = -0.95 + wavePhase * 0.15;
      _pose.rShoulderY = isEntrance ? 0.45 + wavePhase * 0.25 : -0.35 + wavePhase * 0.2;
      _pose.rShoulderZ = -0.28;
      _pose.rElbowX = -0.65 + wavePhase * 0.25;

      if (npc.stateTimer <= 0) {
        npc.action = 'bouncer-idle';
      }
    } else {
      _pose.lShoulderX = -0.58;
      _pose.lShoulderY = -0.45;
      _pose.lShoulderZ = -0.14;
      _pose.lElbowX = -1.42;

      _pose.rShoulderX = -0.62;
      _pose.rShoulderY = 0.48;
      _pose.rShoulderZ = 0.14;
      _pose.rElbowX = -1.48;
    }
  }

  private stepDJ(npc: NPCEntity, audio: AudioReactiveState, elapsed: number): void {
    const beatAngle = audio.beatPhase * Math.PI * 2;
    const barAngle = audio.barPhase * Math.PI * 2;
    const kick = Math.pow(Math.max(0, 1 - audio.beatPhase * 1.4), 2);
    const hype = audio.isDrop || this.djTrackReactTimer > 0 || this.hypeBurstTimer > 0;

    _pose.hipY = npc.rig.baseHipY - kick * (0.045 + audio.bass * 0.035);
    _pose.lHipX = -kick * 0.14;
    _pose.lKneeX = kick * 0.28;
    _pose.rHipX = -kick * 0.14;
    _pose.rKneeX = kick * 0.28;
    _pose.lHipZ = 0.07;
    _pose.rHipZ = -0.07;

    _pose.torsoX = hype ? 0.05 : 0.16 + kick * 0.05;
    _pose.torsoY = Math.sin(barAngle) * 0.18;
    _pose.torsoZ = Math.sin(beatAngle * 0.5) * 0.07;

    _pose.headX = (hype ? -0.1 : 0.12) + Math.sin(beatAngle) * 0.18;
    _pose.headY = Math.sin(barAngle * 0.5) * 0.28;
    _pose.headZ = Math.cos(beatAngle * 0.5) * 0.1;

    if (hype) {
      const pump = Math.sin(beatAngle) * 0.24;
      _pose.lShoulderX = -2.65 + pump;
      _pose.lShoulderZ = 0.32;
      _pose.lElbowX = -0.35 + Math.max(0, pump) * 0.4;

      if (Math.sin(barAngle * 0.5) > -0.2 || this.djTrackReactTimer > 0 || this.hypeBurstTimer > 0) {
        _pose.rShoulderX = -2.62 - pump;
        _pose.rShoulderZ = -0.32;
        _pose.rElbowX = -0.38;
      } else {
        _pose.rShoulderX = -0.78;
        _pose.rShoulderY = 0.18;
        _pose.rElbowX = -0.95 + Math.sin(elapsed * 8) * 0.1;
      }
    } else {
      const cueing = Math.sin(elapsed * 0.45) > 0.55;
      if (cueing) {
        _pose.lShoulderX = -1.25;
        _pose.lShoulderY = -0.3;
        _pose.lShoulderZ = 0.45;
        _pose.lElbowX = -1.85;
      } else {
        _pose.lShoulderX = -0.78 + Math.sin(elapsed * 3.2) * 0.12;
        _pose.lShoulderY = -0.12 + Math.cos(elapsed * 2.4) * 0.18;
        _pose.lShoulderZ = 0.12;
        _pose.lElbowX = -0.85 + Math.sin(elapsed * 6.4) * 0.1;
      }

      _pose.rShoulderX = -0.82 + Math.cos(elapsed * 4.1) * 0.1;
      _pose.rShoulderY = 0.22 + Math.sin(elapsed * 3.0) * 0.16;
      _pose.rShoulderZ = -0.1;
      _pose.rElbowX = -0.92 + Math.sin(elapsed * 7.2) * 0.12;
    }
  }

  private stepBartender(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number
  ): void {
    const t = elapsed + npc.phaseOffset;
    npc.stateTimer -= dt;

    const nod = Math.sin(audio.beatPhase * Math.PI * 2) * 0.05;
    _pose.headX = 0.08 + nod;

    if (npc.chatReactTimer > 0 && npc.action !== 'bartender-serve') {
      npc.targetYaw = Math.PI / 2;
      _pose.torsoX = 0.1;
      _pose.headX = Math.sin(elapsed * 4.2) * 0.1;
      _pose.lShoulderX = -0.85 + Math.sin(elapsed * 5.0) * 0.18;
      _pose.lShoulderZ = 0.25;
      _pose.lElbowX = -0.8;
      _pose.rShoulderX = -0.5;
      _pose.rElbowX = -0.9;
      return;
    }

    if (npc.action === 'bartender-serve') {
      npc.targetYaw = Math.PI / 2;
      _pose.torsoX = 0.16;
      _pose.headX = 0.02 + Math.sin(t * 4) * 0.08;
      _pose.rShoulderX = -1.12;
      _pose.rShoulderZ = -0.08;
      _pose.rElbowX = -0.45;
      _pose.lShoulderX = -0.35;
      _pose.lElbowX = -0.65;

      if (npc.stateTimer <= 0) {
        npc.rig.setDrinkVisible(false);
        npc.hasDrink = false;
        npc.action = 'bartender-patrol';
        npc.stateTimer = 2.0;
      }
      return;
    }

    // Reset Rico's shaker prop transform whenever not actively tossing it!
    if (npc.rig.shakerGroup && npc.action !== 'bartender-flair') {
      npc.rig.shakerGroup.position.set(0, -0.27, 0.035);
      npc.rig.shakerGroup.rotation.set(Math.PI * 0.32, 0, 0);
    }

    if (npc.action === 'bartender-flair') {
      // Signature Rico Flair Bartending: tossing & spinning chrome cocktail shaker in mid-air!
      npc.rig.setShakerVisible(true);
      npc.rig.setDrinkVisible(false);

      const cycle = (t * 0.75) % 1.0;
      const inAir = cycle > 0.22 && cycle < 0.82;
      const airU = inAir ? (cycle - 0.22) / 0.6 : 0; // 0..1 parabolic flight
      const arcHeight = inAir ? 4 * airU * (1 - airU) * 0.58 : 0;

      if (npc.rig.shakerGroup) {
        npc.rig.shakerGroup.position.set(0, -0.27 + arcHeight, 0.035 + arcHeight * 0.16);
        npc.rig.shakerGroup.rotation.set(Math.PI * 0.32 + airU * Math.PI * 4.0, 0, airU * Math.PI * 1.2);
      }

      _pose.torsoX = inAir ? -0.06 : 0.1;
      _pose.headX = inAir ? -0.28 * Math.sin(airU * Math.PI) : 0.08;
      _pose.rShoulderX = inAir ? -1.42 : -0.78;
      _pose.rShoulderZ = -0.24;
      _pose.rElbowX = inAir ? -0.62 : -1.25;
      _pose.lShoulderX = -0.62 + Math.sin(t * 4.5) * 0.18;
      _pose.lShoulderZ = 0.24;
      _pose.lElbowX = -1.05;
    } else if (npc.action === 'bartender-shake') {
      npc.rig.setShakerVisible(true);
      npc.rig.setDrinkVisible(false);
      const shake = Math.sin(t * 17.5);
      _pose.torsoX = 0.06;
      _pose.torsoY = -0.12 + shake * 0.05;
      _pose.headY = 0.1;

      _pose.rShoulderX = -1.25 + shake * 0.26;
      _pose.rShoulderY = 0.32;
      _pose.rShoulderZ = -0.22;
      _pose.rElbowX = -1.45 - shake * 0.22;

      _pose.lShoulderX = -1.2 + shake * 0.26;
      _pose.lShoulderY = -0.42;
      _pose.lShoulderZ = 0.2;
      _pose.lElbowX = -1.4 - shake * 0.22;
    } else if (npc.action === 'bartender-wipe') {
      npc.rig.setShakerVisible(false);
      npc.rig.setDrinkVisible(false);
      _pose.torsoX = 0.18;
      _pose.rShoulderX = -0.82 + Math.sin(t * 4.2) * 0.14;
      _pose.rShoulderY = Math.cos(t * 4.2) * 0.34;
      _pose.rElbowX = -0.68;
      _pose.lShoulderX = -0.52;
      _pose.lElbowX = -0.8;
    } else if (npc.action === 'bartender-pour') {
      npc.rig.setShakerVisible(true);
      npc.rig.setDrinkVisible(false);
      _pose.torsoX = 0.12;
      _pose.rShoulderX = -1.05;
      _pose.rShoulderZ = -0.35;
      _pose.rElbowX = -1.1;
      _pose.lShoulderX = -0.65;
      _pose.lElbowX = -1.0;
    }

    if (npc.stateTimer <= 0) {
      npc.rig.setShakerVisible(false);
      if (npc.rig.shakerGroup) {
        npc.rig.shakerGroup.position.set(0, -0.27, 0.035);
        npc.rig.shakerGroup.rotation.set(Math.PI * 0.32, 0, 0);
      }
      const span = npc.maxZBound - npc.minZBound;
      const nextZ = npc.minZBound + (Math.sin(t * 3.7) * 0.5 + 0.5) * span;
      const tasks: NPCAction[] =
        npc.id === 'bartender-1'
          ? ['bartender-flair', 'bartender-shake', 'bartender-pour', 'bartender-wipe']
          : ['bartender-shake', 'bartender-wipe', 'bartender-pour'];
      const nextTask = tasks[Math.floor(Math.abs(Math.sin(t * 5.3) * tasks.length)) % tasks.length];

      npc.homeZ = nextZ;
      npc.homeYaw = Math.PI / 2;
      npc.waypoints = [{ x: -10.8, z: nextZ, floorY: FLOOR_Y }];
      npc.action = 'walking';
      npc.nextAction = nextTask;
      npc.stateTimer = 3.2 + Math.abs(Math.cos(t)) * 2.8;
    }
  }

  private stepQueueWait(npc: NPCEntity, dt: number, elapsed: number): void {
    const t = elapsed + npc.phaseOffset;
    npc.gestureTimer -= dt;
    if (npc.gestureTimer <= 0) {
      npc.gestureTimer = 3.0 + Math.abs(Math.sin(t * 2.1)) * 3.5;
    }

    _pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.6) * 0.008;
    _pose.hipRotZ = Math.sin(t * 0.8) * 0.03;
    _pose.torsoZ = -Math.sin(t * 0.8) * 0.025;

    if (npc.hasPhone) {
      npc.rig.setPhoneVisible(true);
      _pose.headX = 0.34 + Math.sin(t * 1.4) * 0.04;
      _pose.headY = 0.14;
      _pose.lShoulderX = -0.58;
      _pose.lShoulderY = -0.22;
      _pose.lElbowX = -1.25;
      _pose.rShoulderX = -0.45;
      _pose.rShoulderY = 0.28;
      _pose.rElbowX = -1.15 + Math.sin(t * 4.5) * 0.08;
    } else {
      const chatting = Math.sin(t * 0.65) > 0;
      _pose.headY = chatting ? -0.35 + Math.sin(t * 2.3) * 0.12 : 0.18 + Math.sin(t * 0.9) * 0.15;
      _pose.headX = Math.sin(t * 2.8) * 0.08;

      if (chatting) {
        _pose.rShoulderX = -0.52 + Math.sin(t * 3.4) * 0.14;
        _pose.rShoulderZ = -0.18;
        _pose.rElbowX = -1.05 + Math.cos(t * 3.4) * 0.2;
      } else {
        _pose.rShoulderX = -0.12;
        _pose.rElbowX = -0.32;
      }
      _pose.lShoulderX = -0.14;
      _pose.lElbowX = -0.28;
    }
  }

  private stepDancing(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const phase = (audio.beatPhase + npc.phaseOffset) % 1;
    const barPhase = (audio.barPhase + npc.phaseOffset * 0.25) % 1;
    const beatAngle = phase * Math.PI * 2;
    const barAngle = barPhase * Math.PI * 2;
    const kick = Math.pow(Math.max(0, 1 - phase * 1.5), 2);

    // Friendly wave & turn toward player when chatted with!
    if (npc.chatReactTimer > 0) {
      npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
      _pose.hipY = npc.rig.baseHipY - kick * 0.04;
      _pose.headX = Math.sin(beatAngle) * 0.14;
      _pose.lShoulderX = -2.2 + Math.sin(elapsed * 7.5) * 0.24;
      _pose.lShoulderZ = 0.42;
      _pose.lElbowX = -0.55;
      _pose.rShoulderX = -0.5;
      _pose.rElbowX = -1.1;
      return;
    }
    // When player is solo/partner dancing nearby, nearby dancers turn slightly and cheer!
    if (this.playerDancingNow && Math.hypot(playerPos.x - npc.x, playerPos.z - npc.z) < 3.4) {
      npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
    } else {
      npc.targetYaw = npc.homeYaw;
    }

    // CO2 Cryo Cannon HYPE BURST — entire crowd jumps & throws both hands skyward!
    if (this.hypeBurstTimer > 0) {
      const jump = Math.max(0, Math.sin(beatAngle * 2.0));
      const crouch = kick * 0.35;
      _pose.hipY = npc.rig.baseHipY - crouch * 0.2 + jump * 0.095;
      _pose.lHipX = -crouch * 0.6;
      _pose.lKneeX = crouch * 1.15;
      _pose.rHipX = -crouch * 0.6;
      _pose.rKneeX = crouch * 1.15;
      _pose.torsoX = -0.06;
      _pose.torsoZ = Math.sin(barAngle * 2.0) * 0.12;
      _pose.headX = -0.14 + Math.sin(beatAngle) * 0.2;

      const pump = Math.sin(beatAngle * 2.0) * 0.28;
      _pose.lShoulderX = -2.75 + pump;
      _pose.lShoulderZ = 0.34;
      _pose.lElbowX = -0.32;
      _pose.rShoulderX = -2.75 - pump;
      _pose.rShoulderZ = -0.34;
      _pose.rElbowX = -0.32;
      return;
    }

    const e = npc.energyScale * (0.7 + audio.energy * 0.55) * (audio.isDrop ? 1.25 : 1.0);

    if (npc.hasDrink) {
      npc.sipTimer -= dt;
      if (npc.sipTimer < -1.4) {
        npc.sipTimer = 6.0 + Math.abs(Math.sin(elapsed + npc.phaseOffset)) * 5.0;
      }
    }

    switch (npc.danceStyle) {
      case 'deepGroove': {
        const kneeBend = (0.14 + kick * 0.28) * e;
        _pose.hipY = npc.rig.baseHipY - kneeBend * 0.22;
        _pose.hipRotY = Math.sin(barAngle) * 0.22;
        _pose.hipRotZ = Math.sin(beatAngle * 0.5) * 0.07;

        _pose.lHipX = -kneeBend * 0.65;
        _pose.lKneeX = kneeBend * 1.25;
        _pose.rHipX = -kneeBend * 0.65;
        _pose.rKneeX = kneeBend * 1.25;

        _pose.torsoX = 0.06 + kick * 0.06;
        _pose.torsoY = -Math.sin(barAngle) * 0.26;
        _pose.torsoZ = Math.cos(beatAngle * 0.5) * 0.1;

        _pose.headX = Math.sin(beatAngle) * 0.14;
        _pose.headY = Math.sin(barAngle) * 0.16;

        _pose.lShoulderX = -0.58 + Math.sin(beatAngle) * 0.25 * e;
        _pose.lShoulderZ = 0.22 + Math.cos(barAngle) * 0.14;
        _pose.lElbowX = -1.25 + Math.cos(beatAngle) * 0.28;

        _pose.rShoulderX = -0.58 - Math.sin(beatAngle) * 0.25 * e;
        _pose.rShoulderZ = -0.22 - Math.cos(barAngle) * 0.14;
        _pose.rElbowX = -1.25 - Math.cos(beatAngle) * 0.28;
        break;
      }

      case 'clubBounce': {
        const bounce = kick * 0.36 * e;
        _pose.hipY = npc.rig.baseHipY - bounce * 0.24 + Math.max(0, Math.sin(beatAngle)) * 0.025;
        _pose.lHipX = -bounce * 0.7;
        _pose.lKneeX = bounce * 1.35;
        _pose.rHipX = -bounce * 0.7;
        _pose.rKneeX = bounce * 1.35;
        _pose.lHipZ = 0.08;
        _pose.rHipZ = -0.08;

        _pose.torsoX = 0.08 + kick * 0.09;
        _pose.torsoY = Math.sin(barAngle * 2) * 0.18;
        _pose.headX = 0.05 + Math.sin(beatAngle) * 0.22;

        const pump = Math.sin(beatAngle) * 0.36 * e;
        _pose.lShoulderX = -0.92 + pump;
        _pose.lShoulderZ = 0.34;
        _pose.lElbowX = -1.45 - pump * 0.3;

        _pose.rShoulderX = -0.92 + pump;
        _pose.rShoulderZ = -0.34;
        _pose.rElbowX = -1.45 - pump * 0.3;
        break;
      }

      case 'smoothSway': {
        const sway = Math.sin(barAngle);
        _pose.hipY = npc.rig.baseHipY - Math.abs(sway) * 0.035;
        _pose.hipRotZ = sway * 0.12;
        _pose.hipRotY = Math.cos(barAngle) * 0.26;

        _pose.lHipX = -Math.max(0, sway) * 0.22;
        _pose.lKneeX = Math.max(0, sway) * 0.38;
        _pose.rHipX = -Math.max(0, -sway) * 0.22;
        _pose.rKneeX = Math.max(0, -sway) * 0.38;

        _pose.torsoZ = -sway * 0.14;
        _pose.torsoY = -Math.cos(barAngle) * 0.22;
        _pose.headZ = sway * 0.16;
        _pose.headX = Math.sin(beatAngle) * 0.1;

        _pose.lShoulderX = -0.75 + Math.sin(barAngle + 0.6) * 0.55;
        _pose.lShoulderZ = 0.42 + Math.cos(barAngle) * 0.25;
        _pose.lElbowX = -0.85 + Math.sin(beatAngle) * 0.35;

        _pose.rShoulderX = -0.75 - Math.sin(barAngle + 0.6) * 0.55;
        _pose.rShoulderZ = -0.42 - Math.cos(barAngle) * 0.25;
        _pose.rElbowX = -0.85 - Math.sin(beatAngle) * 0.35;
        break;
      }

      case 'handsUpHype': {
        const dropBoost = audio.isDrop
          ? 1.0
          : 0.45 + 0.55 * (Math.sin(elapsed * 0.5 + npc.phaseOffset * 8) * 0.5 + 0.5);
        const bounce = kick * 0.34 * e;
        _pose.hipY =
          npc.rig.baseHipY - bounce * 0.22 + (audio.isDrop ? Math.max(0, Math.sin(beatAngle)) * 0.04 : 0);

        _pose.lHipX = -bounce * 0.65;
        _pose.lKneeX = bounce * 1.3;
        _pose.rHipX = -bounce * 0.65;
        _pose.rKneeX = bounce * 1.3;

        _pose.torsoX = -0.04 + kick * 0.06;
        _pose.torsoZ = Math.sin(barAngle) * 0.1;
        _pose.headX = -0.08 + Math.sin(beatAngle) * 0.18;

        const armLift = -1.1 - dropBoost * 1.55;
        const clap = Math.sin(beatAngle) * 0.22;
        _pose.lShoulderX = armLift + clap;
        _pose.lShoulderZ = 0.38 - (audio.isDrop ? Math.max(0, Math.cos(beatAngle)) * 0.2 : 0);
        _pose.lElbowX = -0.45 - (1 - dropBoost) * 0.7;

        _pose.rShoulderX = armLift + clap;
        _pose.rShoulderZ = -0.38 + (audio.isDrop ? Math.max(0, Math.cos(beatAngle)) * 0.2 : 0);
        _pose.rElbowX = -0.45 - (1 - dropBoost) * 0.7;
        break;
      }

      case 'breakdance': {
        // Signature Marco Shuffle / Spin / B-Boy Freeze Routine!
        // 4-part athletic cycle driven cleanly by barPhase (0..1)
        if (barPhase < 0.52) {
          // Fast athletic shuffle footwork + punchy cross-arm swings
          const foot = Math.sin(beatAngle * 2.0);
          const hop = Math.abs(Math.cos(beatAngle * 2.0));
          _pose.hipY = npc.rig.baseHipY - 0.08 + hop * 0.065;
          _pose.hipRotY = foot * 0.45;
          _pose.torsoX = 0.14;
          _pose.torsoY = -foot * 0.35;
          _pose.headX = Math.sin(beatAngle) * 0.16;

          _pose.lHipX = -0.28 - Math.max(0, foot) * 0.52;
          _pose.lKneeX = 0.42 + Math.max(0, foot) * 0.72;
          _pose.rHipX = -0.28 - Math.max(0, -foot) * 0.52;
          _pose.rKneeX = 0.42 + Math.max(0, -foot) * 0.72;
          _pose.lHipZ = 0.14;
          _pose.rHipZ = -0.14;

          _pose.lShoulderX = -0.85 + foot * 0.55;
          _pose.lShoulderZ = 0.48;
          _pose.lElbowX = -1.25;
          _pose.rShoulderX = -0.85 - foot * 0.55;
          _pose.rShoulderZ = -0.48;
          _pose.rElbowX = -1.25;
        } else if (barPhase < 0.76) {
          // Crisp 360-degree upright spin!
          const spinU = (barPhase - 0.52) / 0.24;
          npc.targetYaw = npc.homeYaw + spinU * Math.PI * 2.0;
          _pose.hipY = npc.rig.baseHipY - 0.06;
          _pose.lHipX = -0.25;
          _pose.lKneeX = 0.45;
          _pose.rHipX = -0.65;
          _pose.rKneeX = 1.15;
          _pose.torsoX = 0.1;
          _pose.lShoulderX = -1.1;
          _pose.lShoulderZ = 0.85;
          _pose.lElbowX = -0.5;
          _pose.rShoulderX = -1.1;
          _pose.rShoulderZ = -0.85;
          _pose.rElbowX = -0.5;
        } else {
          // Dramatic low B-Boy Freeze Pose!
          _pose.hipY = npc.rig.baseHipY - 0.28;
          _pose.hipRotY = 0.45;
          _pose.torsoX = 0.24;
          _pose.torsoZ = -0.28;
          _pose.headZ = 0.26;
          _pose.headY = -0.35;

          _pose.lHipX = -0.95;
          _pose.lKneeX = 1.45;
          _pose.lHipZ = 0.25;
          _pose.rHipX = -0.55;
          _pose.rKneeX = 0.65;
          _pose.rHipZ = -0.28;

          // Left hand planted low, right arm pointed skyward in freeze!
          _pose.lShoulderX = -0.65;
          _pose.lShoulderZ = 0.45;
          _pose.lElbowX = -0.25;
          _pose.rShoulderX = -2.45;
          _pose.rShoulderZ = -0.42;
          _pose.rElbowX = -0.28;
        }
        break;
      }

      case 'chillNod': {
        const bob = kick * 0.16;
        _pose.hipY = npc.rig.baseHipY - bob * 0.16;
        _pose.hipRotZ = Math.sin(barAngle) * 0.05;
        _pose.lHipX = -bob * 0.45;
        _pose.lKneeX = bob * 0.85;
        _pose.rHipX = -bob * 0.45;
        _pose.rKneeX = bob * 0.85;

        _pose.torsoY = Math.sin(barAngle) * 0.14;
        _pose.headX = Math.sin(beatAngle) * 0.15;
        _pose.headY = Math.sin(barAngle * 0.5) * 0.14;

        _pose.lShoulderX = -0.38 + Math.sin(beatAngle) * 0.18;
        _pose.lShoulderZ = 0.18;
        _pose.lElbowX = -0.88 + Math.cos(beatAngle) * 0.2;

        const sipping = npc.hasDrink && npc.sipTimer < 0;
        if (sipping) {
          _pose.rShoulderX = -0.95;
          _pose.rShoulderY = 0.24;
          _pose.rElbowX = -1.65;
          _pose.headX = -0.1;
        } else {
          _pose.rShoulderX = -0.45 + Math.sin(beatAngle) * 0.05;
          _pose.rShoulderZ = -0.14;
          _pose.rElbowX = -1.15;
        }
        break;
      }
    }
  }

  private stepBarPatron(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number
  ): void {
    const t = elapsed + npc.phaseOffset;
    const beatAngle = audio.beatPhase * Math.PI * 2;
    npc.sipTimer -= dt;
    if (npc.sipTimer < -1.5) {
      npc.sipTimer = 5.0 + Math.abs(Math.sin(t * 1.3)) * 5.0;
    }
    const sipping = npc.hasDrink && npc.sipTimer < 0 && this.hypeBurstTimer <= 0;
    const chatting = !sipping && Math.sin(t * 0.55) > 0.25;

    if (npc.action === 'bar-seated') {
      _pose.hipY = 0.85;
      _pose.lHipX = -1.12;
      _pose.lKneeX = 1.24;
      _pose.rHipX = -1.18;
      _pose.rKneeX = 1.32;
      _pose.lHipZ = 0.06;
      _pose.rHipZ = -0.06;
      _pose.torsoX = 0.12;
    } else {
      _pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.014;
      _pose.hipRotZ = Math.sin(t * 0.8) * 0.04;
      _pose.torsoX = 0.08;
    }

    _pose.headX = Math.sin(beatAngle) * 0.08;
    _pose.headY = chatting ? Math.sin(t * 1.2) * 0.42 : Math.sin(t * 0.4) * 0.18;

    if (this.hypeBurstTimer > 0) {
      // Raise drink in celebration during CO2 hype burst!
      _pose.rShoulderX = -1.75 + Math.sin(beatAngle) * 0.2;
      _pose.rElbowX = -0.5;
      _pose.lShoulderX = -1.6;
      _pose.lElbowX = -0.5;
      return;
    }

    if (chatting) {
      _pose.lShoulderX = -0.58 + Math.sin(t * 3.5) * 0.16;
      _pose.lShoulderZ = 0.22;
      _pose.lElbowX = -1.05 + Math.cos(t * 3.5) * 0.22;
    } else {
      _pose.lShoulderX = -0.52;
      _pose.lShoulderZ = 0.12;
      _pose.lElbowX = -0.92;
    }

    if (sipping) {
      _pose.rShoulderX = -0.98;
      _pose.rShoulderY = 0.22;
      _pose.rElbowX = -1.68;
      _pose.headX = -0.08;
    } else {
      _pose.rShoulderX = -0.5;
      _pose.rShoulderZ = -0.12;
      _pose.rElbowX = -1.18;
    }
  }

  private stepVIPGuest(
    npc: NPCEntity,
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void {
    const t = elapsed + npc.phaseOffset;
    const beatAngle = audio.beatPhase * Math.PI * 2;
    npc.sipTimer -= dt;
    if (npc.sipTimer < -1.5) {
      npc.sipTimer = 5.5 + Math.abs(Math.cos(t * 1.1)) * 5.0;
    }
    const sipping = npc.hasDrink && npc.sipTimer < 0 && npc.chatReactTimer <= 0 && this.hypeBurstTimer <= 0;
    const talking = !sipping && Math.sin(t * 0.7) > 0;

    if (npc.action === 'vip-seated') {
      _pose.hipY = 0.5;
      _pose.lHipX = -1.46;
      _pose.lKneeX = 1.48;
      _pose.rHipX = -1.42;
      _pose.rKneeX = 1.44;
      _pose.lHipZ = 0.08;
      _pose.rHipZ = -0.08;
      _pose.torsoX = -0.08;
    } else {
      _pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.018;
      _pose.hipRotZ = Math.sin(audio.barPhase * Math.PI * 2 + npc.phaseOffset) * 0.05;
      _pose.torsoY = Math.sin(t * 0.9) * 0.12;
      npc.targetYaw =
        npc.chatReactTimer > 0
          ? Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z)
          : npc.homeYaw;
    }

    _pose.headX = Math.sin(beatAngle) * 0.1;
    _pose.headY = talking ? Math.sin(t * 1.8) * 0.25 : Math.sin(t * 0.5) * 0.3;

    if (npc.chatReactTimer > 0 || this.hypeBurstTimer > 0) {
      // Raise cocktail in a friendly cheers toast!
      _pose.rShoulderX = -1.25;
      _pose.rShoulderZ = -0.16;
      _pose.rElbowX = -0.78;
      _pose.lShoulderX = -0.52 + Math.sin(elapsed * 4.0) * 0.15;
      _pose.lElbowX = -0.92;
      return;
    }

    if (talking) {
      _pose.lShoulderX = -0.58 + Math.sin(t * 3.1) * 0.18;
      _pose.lShoulderZ = 0.25;
      _pose.lElbowX = -1.05 + Math.cos(t * 3.1) * 0.24;
    } else {
      _pose.lShoulderX = npc.action === 'vip-seated' ? -0.3 : -0.22;
      _pose.lShoulderZ = 0.16;
      _pose.lElbowX = -0.72;
    }

    if (sipping) {
      _pose.rShoulderX = -0.96;
      _pose.rShoulderY = 0.24;
      _pose.rElbowX = -1.66;
      _pose.headX = -0.1;
    } else {
      _pose.rShoulderX = -0.46;
      _pose.rShoulderZ = -0.14;
      _pose.rElbowX = -1.16;
    }
  }
}
