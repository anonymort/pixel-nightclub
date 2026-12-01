import { MEZZANINE_Y } from '../config/layout';
import type { DoorController, Interactable } from '../types';
import type { AvatarRig } from './avatarBuilder';

export const SIDEWALK_Y = 0.005;
export const FLOOR_Y = 0.0;
export const DANCE_FLOOR_Y = 0.02;
export const STAGE_Y = 1.1;
export const VIP_Y = 0.35;
export const MEZZ_Y = MEZZANINE_Y; // 3.2

export interface BrawlEvent {
  type: 'start' | 'whistle' | 'ejected';
  message: string;
}

export interface ProvokeResult {
  npcId: string;
  npcName: string;
  stage: 'disagreement' | 'brawl';
  line: string;
  isIndoor: boolean;
}

export interface PunchHitResult {
  hit: boolean;
  npcId: string | null;
  npcName: string | null;
  damage: number;
  escalatedToBrawl: boolean;
  isIndoor: boolean;
}

export interface IncomingNpcSwing {
  attackerId: string;
  attackerName: string;
  damage: number;
}

export type DanceStyle =
  | 'deepGroove'
  | 'clubBounce'
  | 'smoothSway'
  | 'handsUpHype'
  | 'chillNod'
  | 'breakdance';

export type NPCRole =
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

export type NPCAction =
  | 'bouncer-idle'
  | 'bouncer-wave'
  | 'bouncer-breakup'
  | 'brawl-fight'
  | 'player-argue'
  | 'player-brawl'
  | 'ko-dazed'
  | 'dj-perform'
  | 'bartender-patrol'
  | 'bartender-wipe'
  | 'bartender-shake'
  | 'bartender-flair'
  | 'bartender-pour'
  | 'bartender-serve'
  | 'sky-bartender-work'
  | 'sky-bartender-serve'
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

export type NPCZone =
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

export interface Waypoint {
  x: number;
  z: number;
  floorY: number;
  doorId?: DoorController['id'];
}

export interface PoseTarget {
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

export interface NPCEntity {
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
  zone: NPCZone;
  pedDir: 1 | -1;
  pedLaneZ: number;
  pedMinX: number;
  pedMaxX: number;
  postPauseWaypoints: Waypoint[];
  postPauseAction: NPCAction;
  postPauseYaw: number;
  postPauseFloorY: number;
  postPauseZone: NPCZone;
  pauseTriggerCoatCheck: boolean;
  socialName: string;
  affinity: number; // 0..4
  isRomanceable: boolean;
  partnerDanceActive: boolean;
  partnerAffinityCooldown: number;
  heartPulseTimer: number;
  stuckCheckTimer: number;
  lastCheckX: number;
  lastCheckZ: number;
  stuckAccum: number;
  evadeTimer: number;
  evadeDirX: number;
  evadeDirZ: number;
  lodAccumDt: number;
  // Wave 2 Player Combat & Crowd Reaction state (zero-gore)
  hitReactTimer: number;
  combatWindupTimer: number;
  combatSwingFollowTimer: number;
  combatCooldownTimer: number;
  koTimer: number;
  crowdReactTimer: number;
  crowdReactX: number;
  crowdReactZ: number;
  preCombatSaved: boolean;
  preCombatRole: NPCRole;
  preCombatAction: NPCAction;
  preCombatHomeX: number;
  preCombatHomeZ: number;
  preCombatHomeYaw: number;
  preCombatHomeFloorY: number;
  preCombatZone: NPCZone;
  preCombatCanYield: boolean;
}

export interface DynamicInteractableBinding {
  interactable: Interactable;
  npc: NPCEntity;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export interface NPCReactionState {
  hypeBurstTimer: number;
  djTrackReactTimer: number;
  paparazziBurstTimer: number;
  bottleServiceTimer: number;
  rubyScratchTimer: number;
  dropJumpTimer: number;
  currentIntoxication: number;
  playerDancingNow: boolean;
}

export interface NamedNPCs {
  entranceBouncer: NPCEntity;
  vipBouncer: NPCEntity;
  patrolBouncer: NPCEntity;
  djNpc: NPCEntity;
  rubyDjNpc: NPCEntity;
  bartenders: NPCEntity[];
  paparazzi: NPCEntity[];
  elenaCoatCheck: NPCEntity;
  chloeSkyBartender: NPCEntity;
  sashaHostess: NPCEntity;
  backstageArtist: NPCEntity;
  stageTech: NPCEntity;
  restroomGuest: NPCEntity;
  restroomAttendant: NPCEntity;
  chatDancer: NPCEntity;
  chatVipGuest: NPCEntity;
  zaraSkyMuse: NPCEntity;
  julianArcade: NPCEntity;
  ariaRuby: NPCEntity;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export function isEntityFixed(n: NPCEntity): boolean {
  return n.fixed && n.action !== 'walking';
}

export function resetNpcWalkTracking(n: NPCEntity): void {
  n.stuckCheckTimer = 1.2;
  n.lastCheckX = n.x;
  n.lastCheckZ = n.z;
  n.stuckAccum = 0;
  n.evadeTimer = 0;
  n.evadeDirX = 0;
  n.evadeDirZ = 0;
}

export function startNpcWalk(
  n: NPCEntity,
  waypoints: Waypoint[],
  nextAction: NPCAction
): void {
  n.waypoints = waypoints;
  n.action = 'walking';
  n.nextAction = nextAction;
  resetNpcWalkTracking(n);
}

export function createBaseEntity(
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
    | 'zone'
    | 'pedDir'
    | 'pedLaneZ'
    | 'pedMinX'
    | 'pedMaxX'
    | 'postPauseWaypoints'
    | 'postPauseAction'
    | 'postPauseYaw'
    | 'postPauseFloorY'
    | 'postPauseZone'
    | 'pauseTriggerCoatCheck'
    | 'socialName'
    | 'affinity'
    | 'isRomanceable'
    | 'partnerDanceActive'
    | 'partnerAffinityCooldown'
    | 'heartPulseTimer'
    | 'stuckCheckTimer'
    | 'lastCheckX'
    | 'lastCheckZ'
    | 'stuckAccum'
    | 'evadeTimer'
    | 'evadeDirX'
    | 'evadeDirZ'
    | 'lodAccumDt'
    | 'hitReactTimer'
    | 'combatWindupTimer'
    | 'combatSwingFollowTimer'
    | 'combatCooldownTimer'
    | 'koTimer'
    | 'crowdReactTimer'
    | 'crowdReactX'
    | 'crowdReactZ'
    | 'preCombatSaved'
    | 'preCombatRole'
    | 'preCombatAction'
    | 'preCombatHomeX'
    | 'preCombatHomeZ'
    | 'preCombatHomeYaw'
    | 'preCombatHomeFloorY'
    | 'preCombatZone'
    | 'preCombatCanYield'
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

  const resolvedZone = partial.zone ?? defaultZone;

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
    zone: resolvedZone,
    pedDir: 1,
    pedLaneZ: 15.22,
    pedMinX: -16.5,
    pedMaxX: 16.5,
    postPauseWaypoints: [],
    postPauseAction: partial.action,
    postPauseYaw: partial.homeYaw,
    postPauseFloorY: partial.homeFloorY,
    postPauseZone: resolvedZone,
    pauseTriggerCoatCheck: false,
    socialName: partial.socialName ?? 'Club Regular',
    affinity: 0,
    isRomanceable: partial.isRomanceable ?? false,
    partnerDanceActive: false,
    partnerAffinityCooldown: 0,
    heartPulseTimer: 0.6,
    stuckCheckTimer: 1.2,
    lastCheckX: partial.x,
    lastCheckZ: partial.z,
    stuckAccum: 0,
    evadeTimer: 0,
    evadeDirX: 0,
    evadeDirZ: 0,
    lodAccumDt: 0,
    hitReactTimer: 0,
    combatWindupTimer: 0,
    combatSwingFollowTimer: 0,
    combatCooldownTimer: 1.0,
    koTimer: 0,
    crowdReactTimer: 0,
    crowdReactX: 0,
    crowdReactZ: 0,
    preCombatSaved: false,
    preCombatRole: partial.role,
    preCombatAction: partial.action,
    preCombatHomeX: partial.homeX,
    preCombatHomeZ: partial.homeZ,
    preCombatHomeYaw: partial.homeYaw,
    preCombatHomeFloorY: partial.homeFloorY,
    preCombatZone: resolvedZone,
    preCombatCanYield: partial.canYield ?? defaultCanYield,
    ...partial,
  };
}
