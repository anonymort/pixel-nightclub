import * as THREE from 'three';
import type {
  AABB,
  AudioReactiveState,
  CircleCollider,
  DoorController,
  Interactable,
  NPCCollisionAudit,
} from '../types';
import { disposeAvatarCache, disposeAvatarRig } from './avatarBuilder';
import { CombatVfxSystem, PlayerCombatController } from './combat';
import {
  BrawlDirector,
  ContactShadowSystem,
  EscortBouncerController,
  HeartParticlePool,
  PartnerDanceController,
} from './events';
import {
  NPCSpatialNavigation,
  buildClimbToMezzWaypoints,
  buildDescendFromMezzWaypoints,
} from './navigation';
import {
  applyDampedPose,
  resetPose,
  scratchPose,
  stepArcadePlay,
  stepBackstageArtist,
  stepBarPatron,
  stepBartender,
  stepBouncer,
  stepBouncerBreakup,
  stepBrawlFight,
  stepCoatCheckAttendant,
  stepDJ,
  stepDancing,
  stepHostess,
  stepKoDazed,
  stepMezzanineGuest,
  stepPaparazzi,
  stepPartnerDance,
  stepPauseState,
  stepPedestrian,
  stepPlayerArgue,
  stepPlayerBrawl,
  stepQueueWait,
  stepRestroomGuest,
  stepSkyBartender,
  stepStageTech,
  stepVIPGuest,
  type PoseStepContext,
} from './poseController';
import { registerNPCInteractables, spawnNPCRoster } from './roster';
import { SpotRegistry } from './spots';
import {
  DANCE_FLOOR_Y,
  FLOOR_Y,
  MEZZ_Y,
  SIDEWALK_Y,
  clamp,
  damp,
  dampAngle,
  startNpcWalk,
  type BrawlEvent,
  type DynamicInteractableBinding,
  type IncomingNpcSwing,
  type NPCAction,
  type NPCEntity,
  type NPCReactionState,
  type NamedNPCs,
  type ProvokeResult,
  type PunchHitResult,
  type Waypoint,
} from './types';

export type { BrawlEvent, IncomingNpcSwing, ProvokeResult, PunchHitResult };

export class NPCManager {
  readonly interactables: Interactable[];
  readonly spots = new SpotRegistry();

  private readonly group: THREE.Group;
  private readonly npcs: NPCEntity[];
  private readonly collisionCircles: CircleCollider[];
  private readonly named: NamedNPCs;
  private readonly dynamicBindings: DynamicInteractableBinding[];
  private readonly doorMap = new Map<DoorController['id'], DoorController>();
  private readonly navigation: NPCSpatialNavigation;

  private readonly heartPool: HeartParticlePool;
  private readonly combatVfx: CombatVfxSystem;
  private readonly playerCombat = new PlayerCombatController();
  private readonly contactShadows: ContactShadowSystem;
  private readonly brawlDirector = new BrawlDirector();
  private readonly partnerDance = new PartnerDanceController();
  private readonly escortBouncer: EscortBouncerController;

  private readonly reactions: NPCReactionState = {
    hypeBurstTimer: 0,
    djTrackReactTimer: 0,
    paparazziBurstTimer: 0,
    bottleServiceTimer: 0,
    rubyScratchTimer: 0,
    dropJumpTimer: 0,
    currentIntoxication: 0,
    playerDancingNow: false,
  };

  private queueAdmitTimer = 11.0;
  private swapTimer = 15.0;
  private activityBrainTimer = 8.5;
  private activityPhase = 0;
  private lastTrackIndex = -1;
  private playerWasOnStage = false;
  private frameCounter = 0;

  private readonly latestPlayerPos = new THREE.Vector3(0, 1.68, 14.8);
  private readonly poseCtx: PoseStepContext;

  constructor(scene: THREE.Scene, doors: DoorController[], worldColliders: readonly AABB[] = []) {
    for (let i = 0; i < doors.length; i++) {
      this.doorMap.set(doors[i].id, doors[i]);
    }

    this.group = new THREE.Group();
    this.group.name = 'NPC_Crowd_System';
    scene.add(this.group);

    this.navigation = new NPCSpatialNavigation(worldColliders);
    this.heartPool = new HeartParticlePool(this.group);
    this.combatVfx = new CombatVfxSystem(this.group);
    this.escortBouncer = new EscortBouncerController(this.group);

    const roster = spawnNPCRoster(this.group, this.spots);
    this.npcs = roster.npcs;
    this.collisionCircles = roster.collisionCircles;
    this.named = roster.named;

    this.contactShadows = new ContactShadowSystem(this.group, this.npcs.length + 1);

    const registered = registerNPCInteractables({
      named: this.named,
      doorMap: this.doorMap,
      reactions: this.reactions,
      spawnHeartBurst: (x, y, z, count) => this.heartPool.spawnBurst(x, y, z, count),
      triggerPaparazziFlash: () => this.triggerPaparazziFlash(),
    });
    this.interactables = registered.interactables;
    this.dynamicBindings = registered.dynamicBindings;

    this.poseCtx = {
      dt: 0.016,
      audio: null as unknown as AudioReactiveState,
      elapsed: 0,
      playerPos: this.latestPlayerPos,
      reactions: this.reactions,
      npcs: this.npcs,
      navigation: this.navigation,
      spawnHeartBurst: (x, y, z, count) => this.heartPool.spawnBurst(x, y, z, count),
      triggerCoatCheckAction: () => this.triggerCoatCheckAction(),
    };

    // Guarantee zero initial overlaps & populate initial collision circles + shadows
    this.navigation.resolvePairwiseSeparation(this.npcs, 3);
    this.syncTransformsAndCircles();
    this.contactShadows.update(this.npcs, this.escortBouncer.rig);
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

  triggerBartenderServe(isSkyBar?: boolean): void {
    const serveSky = isSkyBar ?? this.latestPlayerPos.y > 2.5;
    if (serveSky) {
      const chloe = this.named.chloeSkyBartender;
      chloe.action = 'sky-bartender-serve';
      chloe.stateTimer = 3.2;
      chloe.rig.setDrinkVisible(true);
      return;
    }

    const bartenders = this.named.bartenders;
    if (bartenders.length === 0) return;

    const targetZ = clamp(
      Math.abs(this.latestPlayerPos.x - -8.8) < 4.5 ? this.latestPlayerPos.z : -1.2,
      -3.5,
      0.85
    );
    let chosen = bartenders[0];
    let bestDist = Math.abs(chosen.z - targetZ);
    for (let i = 1; i < bartenders.length; i++) {
      const d = Math.abs(bartenders[i].z - targetZ);
      if (d < bestDist) {
        bestDist = d;
        chosen = bartenders[i];
      }
    }

    const clampedZ = clamp(targetZ, chosen.minZBound, chosen.maxZBound);
    chosen.rig.setShakerVisible(false);
    chosen.rig.setDrinkVisible(true);
    chosen.hasDrink = true;
    chosen.homeYaw = Math.PI / 2;
    chosen.stateTimer = 3.6;
    startNpcWalk(chosen, [{ x: -10.25, z: clampedZ, floorY: FLOOR_Y }], 'bartender-serve');
  }

  triggerPaparazziFlash(): void {
    this.reactions.paparazziBurstTimer = 1.25;
    for (let i = 0; i < this.named.paparazzi.length; i++) {
      this.named.paparazzi[i].flashPulse = 1.0;
    }
  }

  triggerHypeReaction(): void {
    this.reactions.hypeBurstTimer = 4.4;
    this.reactions.djTrackReactTimer = Math.max(this.reactions.djTrackReactTimer, 4.0);
  }

  triggerBottleServiceReaction(): void {
    this.reactions.bottleServiceTimer = 5.0;
  }

  triggerRubyScratchReaction(): void {
    this.reactions.rubyScratchTimer = 3.8;
  }

  triggerCoatCheckAction(): void {
    const elena = this.named.elenaCoatCheck;
    elena.action = 'coatcheck-hang';
    elena.stateTimer = 2.6;
  }

  startBouncerRemoval(playerPos: THREE.Vector3, playerYaw: number): void {
    this.escortBouncer.start(playerPos, playerYaw, this.navigation);
  }

  endBouncerRemoval(): void {
    this.escortBouncer.end(this.doorMap, this.named.entranceBouncer);
  }

  triggerBrawl(): boolean {
    return this.brawlDirector.trigger(this.npcs, this.named.patrolBouncer, this.spots);
  }

  consumeBrawlEvent(): BrawlEvent | null {
    return this.brawlDirector.consumeEvent();
  }

  startPartnerDance(playerPos: THREE.Vector3): string | null {
    return this.partnerDance.start(playerPos, this.npcs, (x, y, z, count) =>
      this.heartPool.spawnBurst(x, y, z, count)
    );
  }

  provokeNearestNPC(playerPos: THREE.Vector3): ProvokeResult | null {
    return this.playerCombat.provokeNearestNPC(playerPos, this.npcs);
  }

  landPlayerPunch(
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3
  ): PunchHitResult {
    return this.playerCombat.landPlayerPunch(
      playerPos,
      playerForward,
      this.npcs,
      this.navigation,
      this.combatVfx
    );
  }

  consumeIncomingNpcSwing(): IncomingNpcSwing | null {
    return this.playerCombat.consumeIncomingNpcSwing();
  }

  alertIndoorSecurity(playerPos: THREE.Vector3): void {
    this.playerCombat.alertIndoorSecurity(playerPos, this.named.patrolBouncer);
  }

  isSecurityNearBrawl(playerPos: THREE.Vector3): boolean {
    return this.playerCombat.isSecurityNearBrawl(playerPos, this.named.patrolBouncer);
  }

  ejectBrawlToStreet(npcId?: string | null): { npcId: string; npcName: string } | null {
    return this.playerCombat.ejectBrawlToStreet(
      npcId,
      this.npcs,
      this.named.patrolBouncer,
      this.spots
    );
  }

  knockoutNPC(npcId: string): boolean {
    return this.playerCombat.knockoutNPC(npcId, this.npcs, this.combatVfx);
  }

  cancelPlayerCombat(): void {
    this.playerCombat.cancelPlayerCombat(
      this.npcs,
      this.named.patrolBouncer,
      this.combatVfx
    );
  }

  getActiveCombatOpponent(): {
    npcId: string;
    npcName: string;
    stage: 'disagreement' | 'brawl' | 'ko-dazed';
    distance: number;
    isIndoor: boolean;
  } | null {
    return this.playerCombat.getActiveCombatOpponent(this.latestPlayerPos);
  }

  // ===========================================================================
  // AUTONOMOUS SCHEDULERS (strictly guard !lockedToSpot && !partnerDanceActive)
  // ===========================================================================
  private triggerQueueAdmission(): void {
    const frontGuest = this.npcs.find(
      (n) =>
        n.role === 'queue' &&
        n.queueSlot === 0 &&
        n.action === 'queue-wait' &&
        !n.lockedToSpot &&
        !n.partnerDanceActive
    );
    if (!frontGuest) return;

    const freeDanceIdx = this.spots.findFreeSpot('dance');
    const freeMezzIdx = this.spots.findFreeSpot('mezzanine');
    if (freeDanceIdx === -1 && freeMezzIdx === -1) return;

    if (this.named.entranceBouncer.action === 'bouncer-idle') {
      this.named.entranceBouncer.action = 'bouncer-wave';
      this.named.entranceBouncer.stateTimer = 2.4;
    }

    if (this.named.paparazzi[0]) {
      this.named.paparazzi[0].flashPulse = Math.max(this.named.paparazzi[0].flashPulse, 0.85);
    }

    const goMezz = freeMezzIdx !== -1 && (freeDanceIdx === -1 || Math.random() < 0.35);

    frontGuest.queueSlot = -1;
    frontGuest.hasPhone = false;
    frontGuest.rig.setPhoneVisible(false);
    frontGuest.canYield = true;

    let postCoatWaypoints: Waypoint[];
    let postCoatAction: NPCAction;

    if (goMezz) {
      const claimedIdx = this.spots.claimSpot('mezzanine', frontGuest.id, freeMezzIdx);
      if (claimedIdx === -1) return;
      const mSpot = this.spots.mezzanineSpots[claimedIdx];
      frontGuest.role = 'mezzanine-guest';
      frontGuest.spotIndex = -1;
      frontGuest.mezzSpotIndex = claimedIdx;
      frontGuest.homeX = mSpot.x;
      frontGuest.homeZ = mSpot.z;
      frontGuest.homeYaw = mSpot.yaw;
      frontGuest.homeFloorY = MEZZ_Y;
      frontGuest.zone = 'mezzanine';
      frontGuest.postPauseZone = 'mezzanine';
      postCoatWaypoints = [
        { x: 0.0, z: 6.7, floorY: FLOOR_Y, doorId: 'vestibule' },
        { x: 0.0, z: 4.8, floorY: FLOOR_Y },
        ...buildClimbToMezzWaypoints(0, mSpot),
      ];
      postCoatAction = 'mezzanine-chill';
    } else {
      const claimedIdx = this.spots.claimSpot('dance', frontGuest.id, freeDanceIdx);
      if (claimedIdx === -1) return;
      const targetSpot = this.spots.danceSpots[claimedIdx];
      frontGuest.role = 'dancer';
      frontGuest.spotIndex = claimedIdx;
      frontGuest.mezzSpotIndex = -1;
      frontGuest.homeX = targetSpot.x;
      frontGuest.homeZ = targetSpot.z;
      frontGuest.homeYaw = targetSpot.yaw;
      frontGuest.homeFloorY = DANCE_FLOOR_Y;
      frontGuest.danceStyle = targetSpot.style;
      frontGuest.zone = 'dancefloor';
      frontGuest.postPauseZone = 'dancefloor';
      postCoatWaypoints = [
        { x: 0.0, z: 6.7, floorY: FLOOR_Y, doorId: 'vestibule' },
        { x: 0.0, z: 4.3, floorY: FLOOR_Y },
        { x: targetSpot.x * 0.55, z: 2.2, floorY: FLOOR_Y },
        { x: targetSpot.x, z: targetSpot.z, floorY: DANCE_FLOOR_Y },
      ];
      postCoatAction = 'dancing';
    }

    frontGuest.stateTimer = 2.0;
    frontGuest.pauseTriggerCoatCheck = true;
    frontGuest.postPauseWaypoints = postCoatWaypoints;
    frontGuest.postPauseAction = postCoatAction;
    frontGuest.postPauseYaw = frontGuest.homeYaw;
    frontGuest.postPauseFloorY = frontGuest.homeFloorY;
    startNpcWalk(
      frontGuest,
      [
        { x: -1.15, z: 12.15, floorY: SIDEWALK_Y },
        { x: 0.0, z: 11.1, floorY: SIDEWALK_Y, doorId: 'exterior' },
        { x: -0.6, z: 8.6, floorY: FLOOR_Y },
        { x: -1.55, z: 8.1, floorY: FLOOR_Y },
      ],
      'coatcheck-pause'
    );

    // Atomically shift remaining queue occupants forward
    const shifted = this.spots.advanceQueue();
    for (let i = 0; i < shifted.length; i++) {
      const { npcId, newSlot } = shifted[i];
      const n = this.npcs.find((cand) => cand.id === npcId);
      if (!n) continue;
      n.queueSlot = newSlot;
      const slot = this.spots.queueSlots[newSlot];
      n.homeX = slot.x;
      n.homeZ = slot.z;
      n.homeYaw = slot.yaw;
      startNpcWalk(n, [{ x: slot.x, z: slot.z, floorY: SIDEWALK_Y }], 'queue-wait');
    }

    // Rotate an unlocked, non-partner-dancing floor dancer out to the newly vacated back queue slot
    const freeBackSlot = this.spots.findFreeSpotFromBack('queue');
    if (freeBackSlot === -1) return;

    const exiting = this.npcs.find(
      (n) =>
        n.role === 'dancer' &&
        n.action === 'dancing' &&
        !n.lockedToSpot &&
        !n.partnerDanceActive &&
        n.spotIndex >= 0 &&
        n.id !== frontGuest.id &&
        n.z > -3.5
    );
    if (exiting && this.spots.claimSpot('queue', exiting.id, freeBackSlot) !== -1) {
      exiting.spotIndex = -1;
      exiting.role = 'queue';
      exiting.zone = 'queue';
      exiting.canYield = false;
      exiting.queueSlot = freeBackSlot;
      exiting.hasDrink = false;
      exiting.rig.setDrinkVisible(false);

      const backSlot = this.spots.queueSlots[freeBackSlot];
      exiting.homeX = backSlot.x;
      exiting.homeZ = backSlot.z;
      exiting.homeYaw = backSlot.yaw;
      exiting.homeFloorY = SIDEWALK_Y;
      startNpcWalk(
        exiting,
        [
          { x: 0.0, z: 4.2, floorY: FLOOR_Y },
          { x: 0.0, z: 5.5, floorY: FLOOR_Y, doorId: 'vestibule' },
          { x: 0.0, z: 8.2, floorY: FLOOR_Y },
          { x: 0.0, z: 9.5, floorY: FLOOR_Y, doorId: 'exterior' },
          { x: -0.6, z: 13.75, floorY: SIDEWALK_Y },
          { x: -7.75, z: 13.75, floorY: SIDEWALK_Y },
          { x: -7.75, z: 12.15, floorY: SIDEWALK_Y },
          { x: backSlot.x, z: backSlot.z, floorY: SIDEWALK_Y },
        ],
        'queue-wait'
      );
    }
  }

  private triggerMultiAreaActivity(): void {
    // Deterministic 6-phase rotation (replaces Math.floor(elapsed / 11) % 6 drift)
    const phase = this.activityPhase;
    this.activityPhase = (this.activityPhase + 1) % 6;

    if (phase === 0) {
      // 1. Dance Floor -> Climb Grand Staircase -> Level 2 Mezzanine Sky Lounge
      const freeMezzIdx = this.spots.findFreeSpot('mezzanine');
      const dancer = this.npcs.find(
        (n) =>
          n.role === 'dancer' &&
          n.action === 'dancing' &&
          !n.lockedToSpot &&
          !n.partnerDanceActive &&
          n.spotIndex >= 0
      );
      if (freeMezzIdx !== -1 && dancer && this.spots.claimSpot('mezzanine', dancer.id, freeMezzIdx) !== -1) {
        const mSpot = this.spots.mezzanineSpots[freeMezzIdx];
        dancer.role = 'mezzanine-guest';
        dancer.spotIndex = -1;
        dancer.mezzSpotIndex = freeMezzIdx;
        dancer.homeX = mSpot.x;
        dancer.homeZ = mSpot.z;
        dancer.homeYaw = mSpot.yaw;
        dancer.homeFloorY = MEZZ_Y;
        dancer.zone = 'mezzanine';
        startNpcWalk(
          dancer,
          [
            { x: clamp(dancer.x, -4.4, 4.4), z: 2.4, floorY: FLOOR_Y },
            ...buildClimbToMezzWaypoints(dancer.x, mSpot),
          ],
          'mezzanine-chill'
        );
        return;
      }
    }

    if (phase === 1) {
      // 2. Level 2 Mezzanine -> Descend Grand Staircase -> Dance Floor (NEVER Zara / locked / partner-dancing!)
      const freeDanceIdx = this.spots.findFreeSpot('dance');
      const mezzGuest = this.npcs.find(
        (n) =>
          n.role === 'mezzanine-guest' &&
          n.action === 'mezzanine-chill' &&
          !n.lockedToSpot &&
          !n.partnerDanceActive &&
          n.mezzSpotIndex >= 0
      );
      if (freeDanceIdx !== -1 && mezzGuest) {
        const oldSpot = this.spots.mezzanineSpots[mezzGuest.mezzSpotIndex];
        if (this.spots.claimSpot('dance', mezzGuest.id, freeDanceIdx) !== -1) {
          const dSpot = this.spots.danceSpots[freeDanceIdx];
          mezzGuest.role = 'dancer';
          mezzGuest.mezzSpotIndex = -1;
          mezzGuest.spotIndex = freeDanceIdx;
          mezzGuest.homeX = dSpot.x;
          mezzGuest.homeZ = dSpot.z;
          mezzGuest.homeYaw = dSpot.yaw;
          mezzGuest.homeFloorY = DANCE_FLOOR_Y;
          mezzGuest.danceStyle = mezzGuest.hasDrink ? 'chillNod' : dSpot.style;
          mezzGuest.zone = 'dancefloor';
          startNpcWalk(
            mezzGuest,
            buildDescendFromMezzWaypoints(oldSpot, dSpot.x, dSpot.z, DANCE_FLOOR_Y),
            'dancing'
          );
          return;
        }
      }
    }

    if (phase === 2) {
      // 3. Main Floor -> Neon Restrooms (freshens up at sink, returns with restored zone & homeYaw!)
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
        const returnYaw = dancer.homeYaw;
        dancer.postPauseZone = dancer.zone;
        dancer.zone = 'restrooms';
        dancer.stateTimer = 3.2;
        dancer.pauseTriggerCoatCheck = false;
        dancer.postPauseYaw = returnYaw;
        dancer.postPauseFloorY = DANCE_FLOOR_Y;
        dancer.postPauseAction = 'dancing';
        dancer.postPauseWaypoints = [
          { x: -16.0, z: -10.5, floorY: FLOOR_Y },
          { x: -14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'restrooms' },
          { x: -12.4, z: -10.5, floorY: FLOOR_Y },
          { x: -6.4, z: -6.2, floorY: FLOOR_Y },
          { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
        ];
        startNpcWalk(
          dancer,
          [
            { x: -6.4, z: -6.2, floorY: FLOOR_Y },
            { x: -9.5, z: -9.8, floorY: FLOOR_Y },
            { x: -12.6, z: -10.5, floorY: FLOOR_Y },
            { x: -14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'restrooms' },
            { x: -16.0, z: -10.5, floorY: FLOOR_Y },
            { x: -18.3, z: -8.3, floorY: FLOOR_Y },
          ],
          'errand-pause'
        );
        return;
      }
    }

    if (phase === 3) {
      // 4. Main Floor -> Backstage Green Room visit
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
        const returnYaw = dancer.homeYaw;
        dancer.postPauseZone = dancer.zone;
        dancer.zone = 'backstage';
        dancer.stateTimer = 3.2;
        dancer.pauseTriggerCoatCheck = false;
        dancer.postPauseYaw = returnYaw;
        dancer.postPauseFloorY = DANCE_FLOOR_Y;
        dancer.postPauseAction = 'dancing';
        dancer.postPauseWaypoints = [
          { x: 16.2, z: -10.5, floorY: FLOOR_Y },
          { x: 14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'backstage' },
          { x: 12.4, z: -10.5, floorY: FLOOR_Y },
          { x: 6.4, z: -6.2, floorY: FLOOR_Y },
          { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
        ];
        startNpcWalk(
          dancer,
          [
            { x: 6.4, z: -6.2, floorY: FLOOR_Y },
            { x: 10.5, z: -9.8, floorY: FLOOR_Y },
            { x: 12.6, z: -10.5, floorY: FLOOR_Y },
            { x: 14.0, z: -10.5, floorY: FLOOR_Y, doorId: 'backstage' },
            { x: 16.5, z: -10.8, floorY: FLOOR_Y },
            { x: 17.1, z: -11.6, floorY: FLOOR_Y },
          ],
          'errand-pause'
        );
        return;
      }
    }

    if (phase === 4) {
      // 5. Main Floor -> Neon Arcade & Chill Lounge via unobstructed z = 2.70 corridor!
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
        const returnYaw = dancer.homeYaw;
        dancer.postPauseZone = dancer.zone;
        dancer.zone = 'arcade';
        dancer.stateTimer = 3.5;
        dancer.pauseTriggerCoatCheck = false;
        dancer.postPauseYaw = returnYaw;
        dancer.postPauseFloorY = DANCE_FLOOR_Y;
        dancer.postPauseAction = 'dancing';
        dancer.postPauseWaypoints = [
          { x: -16.2, z: 2.7, floorY: FLOOR_Y },
          { x: -14.0, z: 2.7, floorY: FLOOR_Y, doorId: 'arcade' },
          { x: -11.5, z: 2.7, floorY: FLOOR_Y },
          { x: -5.4, z: 2.5, floorY: FLOOR_Y },
          { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
        ];
        startNpcWalk(
          dancer,
          [
            { x: -6.2, z: 2.7, floorY: FLOOR_Y },
            { x: -11.5, z: 2.7, floorY: FLOOR_Y },
            { x: -14.0, z: 2.7, floorY: FLOOR_Y, doorId: 'arcade' },
            { x: -16.4, z: 2.7, floorY: FLOOR_Y },
            { x: -16.8, z: -2.2, floorY: FLOOR_Y },
          ],
          'errand-pause'
        );
        return;
      }
    }

    // 6. Main Floor -> The Ruby Room Underground Vault via unobstructed z = 2.70 corridor!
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
      const returnYaw = dancer.homeYaw;
      dancer.postPauseZone = dancer.zone;
      dancer.zone = 'ruby';
      dancer.stateTimer = 3.5;
      dancer.pauseTriggerCoatCheck = false;
      dancer.postPauseYaw = returnYaw;
      dancer.postPauseFloorY = DANCE_FLOOR_Y;
      dancer.postPauseAction = 'dancing';
      dancer.postPauseWaypoints = [
        { x: 16.2, z: 2.7, floorY: FLOOR_Y },
        { x: 14.0, z: 2.7, floorY: FLOOR_Y, doorId: 'ruby' },
        { x: 11.5, z: 2.7, floorY: FLOOR_Y },
        { x: 5.4, z: 2.5, floorY: FLOOR_Y },
        { x: returnX, z: returnZ, floorY: DANCE_FLOOR_Y },
      ];
      startNpcWalk(
        dancer,
        [
          { x: 6.2, z: 2.7, floorY: FLOOR_Y },
          { x: 11.5, z: 2.7, floorY: FLOOR_Y },
          { x: 14.0, z: 2.7, floorY: FLOOR_Y, doorId: 'ruby' },
          { x: 16.4, z: 2.7, floorY: FLOOR_Y },
          { x: 19.6, z: 0.4, floorY: DANCE_FLOOR_Y },
        ],
        'errand-pause'
      );
    }
  }

  private triggerDanceBarSwap(): void {
    const openBarIdx = this.spots.findFreeSpot('bar');
    const openDanceIdx = this.spots.findFreeSpot('dance');

    if (openBarIdx !== -1) {
      const dancer = this.npcs.find(
        (n) =>
          n.role === 'dancer' &&
          n.action === 'dancing' &&
          !n.lockedToSpot &&
          !n.partnerDanceActive &&
          n.spotIndex >= 0 &&
          !n.hasDrink
      );
      if (dancer && this.spots.claimSpot('bar', dancer.id, openBarIdx) !== -1) {
        const barSpot = this.spots.barStandSpots[openBarIdx];
        dancer.role = 'bar-patron';
        dancer.zone = 'bar';
        dancer.spotIndex = openBarIdx;
        dancer.homeX = barSpot.x;
        dancer.homeZ = barSpot.z;
        dancer.homeYaw = barSpot.yaw;
        dancer.homeFloorY = FLOOR_Y;
        startNpcWalk(
          dancer,
          [
            { x: -5.2, z: clamp(dancer.z, -4.6, 0.9), floorY: FLOOR_Y },
            { x: -6.2, z: barSpot.z, floorY: FLOOR_Y },
            { x: barSpot.x, z: barSpot.z, floorY: FLOOR_Y },
          ],
          'bar-stand'
        );
      }
    }

    if (openDanceIdx !== -1) {
      const barPatron = this.npcs.find(
        (n) =>
          n.role === 'bar-patron' &&
          n.action === 'bar-stand' &&
          !n.lockedToSpot &&
          !n.partnerDanceActive &&
          n.spotIndex >= 0
      );
      if (barPatron && this.spots.claimSpot('dance', barPatron.id, openDanceIdx) !== -1) {
        const danceSpot = this.spots.danceSpots[openDanceIdx];
        barPatron.role = 'dancer';
        barPatron.zone = 'dancefloor';
        barPatron.spotIndex = openDanceIdx;
        barPatron.homeX = danceSpot.x;
        barPatron.homeZ = danceSpot.z;
        barPatron.homeYaw = danceSpot.yaw;
        barPatron.homeFloorY = DANCE_FLOOR_Y;
        barPatron.danceStyle = barPatron.hasDrink ? 'chillNod' : danceSpot.style;
        startNpcWalk(
          barPatron,
          [
            { x: -5.8, z: barPatron.z, floorY: FLOOR_Y },
            { x: -5.0, z: clamp(danceSpot.z, -6.4, 1.5), floorY: DANCE_FLOOR_Y },
            { x: danceSpot.x, z: danceSpot.z, floorY: DANCE_FLOOR_Y },
          ],
          'dancing'
        );
      }
    }
  }

  // ===========================================================================
  // MAIN SIMULATION TICK
  // ===========================================================================
  update(
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3,
    intoxication = 0,
    playerDancing = false
  ): void {
    this.frameCounter++;
    this.latestPlayerPos.copy(playerPos);
    this.reactions.currentIntoxication = intoxication;
    this.reactions.playerDancingNow = playerDancing;

    if (audio.dropTriggered) {
      this.reactions.dropJumpTimer = 0.85;
    }

    this.partnerDance.update(dt, this.npcs, playerPos, playerDancing);
    this.heartPool.update(dt, elapsed);
    this.playerCombat.update(dt, this.npcs, playerPos, this.navigation);
    this.combatVfx.update(dt, elapsed, this.npcs);
    this.brawlDirector.update(dt, this.npcs, this.named.patrolBouncer, this.spots);
    this.escortBouncer.update(dt);

    if (this.lastTrackIndex !== -1 && audio.trackIndex !== this.lastTrackIndex) {
      this.reactions.djTrackReactTimer = 2.6;
    }
    this.lastTrackIndex = audio.trackIndex;

    if (this.reactions.djTrackReactTimer > 0) {
      this.reactions.djTrackReactTimer = Math.max(0, this.reactions.djTrackReactTimer - dt);
    }
    if (this.reactions.hypeBurstTimer > 0) {
      this.reactions.hypeBurstTimer = Math.max(0, this.reactions.hypeBurstTimer - dt);
    }
    if (this.reactions.bottleServiceTimer > 0) {
      this.reactions.bottleServiceTimer = Math.max(0, this.reactions.bottleServiceTimer - dt);
    }
    if (this.reactions.rubyScratchTimer > 0) {
      this.reactions.rubyScratchTimer = Math.max(0, this.reactions.rubyScratchTimer - dt);
    }
    if (this.reactions.dropJumpTimer > 0) {
      this.reactions.dropJumpTimer = Math.max(0, this.reactions.dropJumpTimer - dt);
    }

    const playerOnStage =
      playerPos.y > 2.25 && Math.abs(playerPos.x) < 5.5 && playerPos.z < -9.4;
    if (playerOnStage && !this.playerWasOnStage) {
      this.reactions.djTrackReactTimer = Math.max(this.reactions.djTrackReactTimer, 2.4);
    }
    this.playerWasOnStage = playerOnStage;

    // Multi-burst paparazzi camera flashes
    if (this.reactions.paparazziBurstTimer > 0) {
      const prev = this.reactions.paparazziBurstTimer;
      this.reactions.paparazziBurstTimer = Math.max(0, this.reactions.paparazziBurstTimer - dt);
      if (
        (prev >= 0.92 && this.reactions.paparazziBurstTimer < 0.92) ||
        (prev >= 0.56 && this.reactions.paparazziBurstTimer < 0.56) ||
        (prev >= 0.22 && this.reactions.paparazziBurstTimer < 0.22)
      ) {
        for (let i = 0; i < this.named.paparazzi.length; i++) {
          this.named.paparazzi[i].flashPulse = 1.0;
        }
      }
    }

    // Animate BOTH DJ Nova and Vex (Ruby Room DJ) headphone LEDs on the beat!
    if (this.named.djNpc.rig.headphoneLedMat) {
      this.named.djNpc.rig.headphoneLedMat.emissiveIntensity =
        1.4 +
        audio.bass * 1.4 +
        (audio.isDrop || this.reactions.hypeBurstTimer > 0 ? 0.9 : 0);
    }
    if (this.named.rubyDjNpc.rig.headphoneLedMat) {
      this.named.rubyDjNpc.rig.headphoneLedMat.emissiveIntensity =
        1.35 +
        audio.bass * 1.45 +
        (audio.isBeat ? 0.55 : 0) +
        (this.reactions.rubyScratchTimer > 0 ? 1.1 : 0);
    }

    // Autonomous crowd schedulers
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
      this.triggerMultiAreaActivity();
    }

    // Precompute spatial grid once so stepWalking & stepPedestrian get O(1) neighbor steering
    this.navigation.rebuildNpcGrid(this.npcs);

    // Determine closed side rooms for zone LOD throttling
    const backstageClosed =
      (this.doorMap.get('backstage')?.openness ?? 1) < 0.05 &&
      !(playerPos.x > 13.8 && playerPos.z < -6.8);
    const restroomsClosed =
      (this.doorMap.get('restrooms')?.openness ?? 1) < 0.05 &&
      !(playerPos.x < -13.8 && playerPos.z < -6.8);
    const arcadeClosed =
      (this.doorMap.get('arcade')?.openness ?? 1) < 0.05 &&
      !(playerPos.x < -13.8 && playerPos.z >= -7.0);
    const rubyClosed =
      (this.doorMap.get('ruby')?.openness ?? 1) < 0.05 &&
      !(playerPos.x > 13.8 && playerPos.z >= -7.0);

    this.poseCtx.audio = audio;
    this.poseCtx.elapsed = elapsed;
    this.poseCtx.playerPos = playerPos;

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const isMoving =
        npc.action === 'walking' ||
        npc.action === 'pedestrian-walk' ||
        npc.action === 'player-argue' ||
        npc.action === 'player-brawl' ||
        npc.action === 'ko-dazed';

      // Distance & closed-room LOD throttling for stationary NPC skeleton posing
      // (collision circles & transforms stay updated every frame!)
      if (!isMoving && !npc.partnerDanceActive) {
        const inClosedRoom =
          (npc.zone === 'backstage' && backstageClosed) ||
          (npc.zone === 'restrooms' && restroomsClosed) ||
          (npc.zone === 'arcade' && arcadeClosed) ||
          (npc.zone === 'ruby' && rubyClosed);

        const dx = npc.x - playerPos.x;
        const dz = npc.z - playerPos.z;
        const farAway = dx * dx + dz * dz > 22 * 22;

        const stride = inClosedRoom ? 6 : farAway ? 3 : 1;
        if (stride > 1 && (this.frameCounter + i) % stride !== 0) {
          npc.lodAccumDt += dt;
          continue;
        }
      }

      const effDt = Math.min(0.15, dt + npc.lodAccumDt);
      npc.lodAccumDt = 0;
      this.poseCtx.dt = effDt;
      this.updateNPC(npc, effDt);
    }

    // Spatial-hash non-collision physics pipeline (zero per-frame allocations!)
    this.navigation.applyPlayerYieldAndSeparation(this.npcs, dt, playerPos);
    this.navigation.resolvePairwiseSeparation(this.npcs, 2);
    this.navigation.resolveWorldObstacles(this.npcs);
    this.navigation.resolvePairwiseSeparation(this.npcs, 1);

    // Sync world transforms, collision circles, contact shadows & dynamic interactables
    this.syncTransformsAndCircles();
    this.contactShadows.update(this.npcs, this.escortBouncer.rig);
    this.syncDynamicInteractables();
  }

  private updateNPC(npc: NPCEntity, dt: number): void {
    resetPose(npc.rig.baseHipY, scratchPose);

    if (npc.chatReactTimer > 0) {
      npc.chatReactTimer = Math.max(0, npc.chatReactTimer - dt);
    }

    if (npc.partnerDanceActive) {
      stepPartnerDance(npc, this.poseCtx);
    } else {
      switch (npc.action) {
        case 'walking':
          this.navigation.stepWalking(
            npc,
            dt,
            this.poseCtx.playerPos,
            this.npcs,
            this.doorMap,
            scratchPose
          );
          break;
        case 'coatcheck-pause':
        case 'errand-pause':
          stepPauseState(npc, this.poseCtx);
          break;
        case 'pedestrian-walk':
        case 'pedestrian-admire':
          stepPedestrian(npc, this.poseCtx);
          break;
        case 'coatcheck-idle':
        case 'coatcheck-hang':
          stepCoatCheckAttendant(npc, this.poseCtx);
          break;
        case 'sky-bartender-work':
        case 'sky-bartender-serve':
          stepSkyBartender(npc, this.poseCtx);
          break;
        case 'mezzanine-chill':
          stepMezzanineGuest(npc, this.poseCtx);
          break;
        case 'bouncer-idle':
        case 'bouncer-wave':
          stepBouncer(npc, this.poseCtx);
          break;
        case 'bouncer-breakup':
          stepBouncerBreakup(npc, this.poseCtx.elapsed);
          break;
        case 'brawl-fight':
          stepBrawlFight(npc, this.poseCtx.elapsed);
          break;
        case 'player-argue':
          stepPlayerArgue(npc, this.poseCtx.elapsed, this.poseCtx.playerPos);
          break;
        case 'player-brawl':
          stepPlayerBrawl(npc, this.poseCtx.elapsed, this.poseCtx.playerPos);
          break;
        case 'ko-dazed':
          stepKoDazed(npc, this.poseCtx.elapsed);
          break;
        case 'arcade-play':
          stepArcadePlay(npc, this.poseCtx.elapsed);
          break;
        case 'dj-perform':
          stepDJ(npc, this.poseCtx);
          break;
        case 'bartender-patrol':
        case 'bartender-wipe':
        case 'bartender-shake':
        case 'bartender-flair':
        case 'bartender-pour':
        case 'bartender-serve':
          stepBartender(npc, this.poseCtx);
          break;
        case 'paparazzi-shoot':
          stepPaparazzi(npc, this.poseCtx);
          break;
        case 'hostess-greet':
          stepHostess(npc, this.poseCtx);
          break;
        case 'backstage-seated':
          stepBackstageArtist(npc, this.poseCtx);
          break;
        case 'tech-inspect':
          stepStageTech(npc, this.poseCtx);
          break;
        case 'restroom-mirror':
          stepRestroomGuest(npc, this.poseCtx);
          break;
        case 'queue-wait':
          stepQueueWait(npc, this.poseCtx.elapsed);
          break;
        case 'dancing':
          stepDancing(npc, this.poseCtx);
          break;
        case 'bar-stand':
        case 'bar-seated':
          stepBarPatron(npc, this.poseCtx);
          break;
        case 'vip-seated':
        case 'vip-stand':
          stepVIPGuest(npc, this.poseCtx);
          break;
        case 'partner-dance':
          stepPartnerDance(npc, this.poseCtx);
          break;
      }
    }

    npc.floorY = damp(npc.floorY, npc.targetFloorY, 8, dt);
    npc.yaw = dampAngle(npc.yaw, npc.targetYaw, 7.5, dt);
    npc.rig.root.rotation.y = npc.yaw;

    const jointSpeed =
      npc.action === 'bartender-shake' || npc.action === 'player-brawl'
        ? 18
        : npc.action === 'dancing'
          ? 14
          : 10;
    applyDampedPose(npc.rig, dt, jointSpeed, scratchPose);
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

  private syncDynamicInteractables(): void {
    for (let i = 0; i < this.dynamicBindings.length; i++) {
      const b = this.dynamicBindings[i];
      b.interactable.position.set(
        b.npc.x + b.offsetX,
        b.npc.floorY + b.offsetY,
        b.npc.z + b.offsetZ
      );
    }
  }

  dispose(): void {
    for (let i = 0; i < this.npcs.length; i++) {
      this.npcs[i].rig.root.removeFromParent();
      disposeAvatarRig(this.npcs[i].rig);
    }
    this.escortBouncer.dispose();
    this.heartPool.dispose();
    this.combatVfx.dispose();
    this.contactShadows.dispose();
    this.group.removeFromParent();
    disposeAvatarCache();
  }
}
