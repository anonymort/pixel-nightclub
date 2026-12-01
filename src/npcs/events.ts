import * as THREE from 'three';
import { isOnMezzanineDeck } from '../config/layout';
import type { DoorController } from '../types';
import { buildAvatar, disposeAvatarRig, type AvatarRig } from './avatarBuilder';
import type { NPCSpatialNavigation } from './navigation';
import { applyDampedPose, resetPose, scratchPose } from './poseController';
import type { SpotRegistry } from './spots';
import {
  DANCE_FLOOR_Y,
  FLOOR_Y,
  SIDEWALK_Y,
  startNpcWalk,
  type BrawlEvent,
  type NPCEntity,
} from './types';

// =============================================================================
// 1. INSTANCED HEART PARTICLE POOL (24 particles -> 1 single draw call!)
// =============================================================================
interface HeartSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  phase: number;
}

const HEART_COUNT = 24;
const _dummy = new THREE.Object3D();

export class HeartParticlePool {
  private readonly instanced: THREE.InstancedMesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly slots: HeartSlot[] = [];
  private activeCount = 0;

  constructor(parent: THREE.Group) {
    this.geometry = new THREE.OctahedronGeometry(0.055, 0);
    this.material = new THREE.MeshStandardMaterial({
      color: 0xff69b4,
      emissive: 0xff2a9d,
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.2,
    });
    this.instanced = new THREE.InstancedMesh(this.geometry, this.material, HEART_COUNT);
    this.instanced.frustumCulled = false;
    this.instanced.visible = false;

    _dummy.position.set(0, -100, 0);
    _dummy.scale.setScalar(0);
    _dummy.updateMatrix();

    for (let i = 0; i < HEART_COUNT; i++) {
      this.instanced.setMatrixAt(i, _dummy.matrix);
      this.slots.push({
        active: false,
        age: 0,
        maxAge: 2.0,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0.7,
        vz: 0,
        rotY: 0,
        phase: i * 0.7,
      });
    }
    this.instanced.instanceMatrix.needsUpdate = true;
    parent.add(this.instanced);
  }

  spawnBurst(x: number, y: number, z: number, count = 8): void {
    let spawned = 0;
    for (let i = 0; i < HEART_COUNT && spawned < count; i++) {
      const p = this.slots[i];
      if (p.active) continue;
      const angle = (spawned / count) * Math.PI * 2 + (x + z) * 0.3;
      p.active = true;
      p.age = 0;
      p.maxAge = 1.8 + (spawned % 3) * 0.35;
      p.vx = Math.cos(angle) * (0.22 + (spawned % 2) * 0.12);
      p.vy = 0.65 + (spawned % 3) * 0.16;
      p.vz = Math.sin(angle) * (0.22 + (spawned % 2) * 0.12);
      p.x = x + Math.cos(angle) * 0.25;
      p.y = y + 1.35;
      p.z = z + Math.sin(angle) * 0.25;
      p.rotY = angle;
      this.activeCount++;
      spawned++;
    }
    if (this.activeCount > 0) {
      this.instanced.visible = true;
    }
  }

  update(dt: number, elapsed: number): void {
    if (this.activeCount === 0) return;

    let anyActive = false;
    for (let i = 0; i < HEART_COUNT; i++) {
      const p = this.slots[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.activeCount = Math.max(0, this.activeCount - 1);
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.instanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      anyActive = true;
      const u = p.age / p.maxAge;
      p.x += (p.vx + Math.sin(elapsed * 4.5 + p.phase) * 0.12) * dt;
      p.y += p.vy * (1 - u * 0.45) * dt;
      p.z += (p.vz + Math.cos(elapsed * 4.5 + p.phase) * 0.12) * dt;
      p.rotY += dt * 3.5;

      const s = u < 0.2 ? u / 0.2 : Math.max(0.01, 1 - (u - 0.2) / 0.8);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, p.rotY, 0);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      this.instanced.setMatrixAt(i, _dummy.matrix);
    }

    this.instanced.instanceMatrix.needsUpdate = true;
    if (!anyActive) {
      this.activeCount = 0;
      this.instanced.visible = false;
    }
  }

  dispose(): void {
    this.instanced.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

// =============================================================================
// 2. INSTANCED CONTACT SHADOWS (69 NPCs + Escort -> 1 single draw call!)
// =============================================================================
function createSoftShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class ContactShadowSystem {
  private readonly instanced: THREE.InstancedMesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly texture: THREE.CanvasTexture | null;
  private readonly capacity: number;

  constructor(parent: THREE.Group, capacity: number) {
    this.capacity = capacity;
    this.geometry = new THREE.CircleGeometry(0.42, 16);
    this.geometry.rotateX(-Math.PI / 2);
    this.texture = createSoftShadowTexture();
    this.material = new THREE.MeshBasicMaterial({
      color: 0x000000,
      ...(this.texture ? { map: this.texture } : {}),
      transparent: true,
      opacity: this.texture ? 1.0 : 0.38,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.instanced = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    this.instanced.frustumCulled = false;
    this.instanced.renderOrder = 1;
    parent.add(this.instanced);
  }

  update(npcs: readonly NPCEntity[], escortRig?: AvatarRig | null): void {
    const count = Math.min(npcs.length, this.capacity);
    _dummy.rotation.set(0, 0, 0);

    for (let i = 0; i < count; i++) {
      const n = npcs[i];
      if (!n.rig.root.visible) {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
      } else {
        const s = (n.radius / 0.3) * 0.96;
        _dummy.position.set(n.x, n.floorY + 0.008, n.z);
        _dummy.scale.set(s, 1, s);
      }
      _dummy.updateMatrix();
      this.instanced.setMatrixAt(i, _dummy.matrix);
    }

    // Optional final instance for the Escort Bouncer when active
    if (this.capacity > count) {
      if (escortRig && escortRig.root.visible) {
        const p = escortRig.root.position;
        _dummy.position.set(p.x, p.y + 0.008, p.z);
        _dummy.scale.set(1.12, 1, 1.12);
      } else {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
      }
      _dummy.updateMatrix();
      this.instanced.setMatrixAt(count, _dummy.matrix);
    }

    this.instanced.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.instanced.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture?.dispose();
  }
}

// =============================================================================
// 3. BRAWL DIRECTOR (atomic SpotRegistry + clean off-street escort, zero overflow!)
// =============================================================================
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

export class BrawlDirector {
  private activeBrawl: ActiveBrawl | null = null;
  private brawlTimer = 58.0;
  private readonly brawlEvents: BrawlEvent[] = [];

  consumeEvent(): BrawlEvent | null {
    return this.brawlEvents.shift() ?? null;
  }

  trigger(
    npcs: readonly NPCEntity[],
    patrolBouncer: NPCEntity,
    spots: SpotRegistry
  ): boolean {
    if (this.activeBrawl || patrolBouncer.action !== 'bouncer-idle') return false;

    const candidates: NPCEntity[] = [];
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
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

    // Atomically release instigator's dance spot
    spots.releaseAllFor(instigator.id);
    instigator.spotIndex = -1;

    const targetHomeX = target.homeX;
    const targetHomeZ = target.homeZ;
    const targetHomeYaw = target.homeYaw;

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

    patrolBouncer.homeYaw = Math.PI;
    startNpcWalk(
      patrolBouncer,
      [{ x: centerX, z: centerZ + 0.95, floorY: DANCE_FLOOR_Y }],
      'bouncer-breakup'
    );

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

  update(
    dt: number,
    npcs: readonly NPCEntity[],
    patrolBouncer: NPCEntity,
    spots: SpotRegistry
  ): void {
    if (!this.activeBrawl) {
      this.brawlTimer -= dt;
      if (this.brawlTimer <= 0) {
        this.brawlTimer = 62.0 + Math.random() * 14.0;
        this.trigger(npcs, patrolBouncer, spots);
      }
      return;
    }

    const b = this.activeBrawl;
    b.timer -= dt;

    if (b.phase === 'confrontation') {
      const pDist = Math.hypot(
        patrolBouncer.x - b.centerX,
        patrolBouncer.z - (b.centerZ + 0.95)
      );
      if (b.timer <= 0 || (pDist < 0.7 && b.timer < 2.2)) {
        b.phase = 'breakup';
        b.timer = 1.6;
        patrolBouncer.waypoints = [];
        patrolBouncer.action = 'bouncer-breakup';
        patrolBouncer.targetYaw = Math.atan2(
          b.instigator.x - patrolBouncer.x,
          b.instigator.z - patrolBouncer.z
        );
        this.brawlEvents.push({
          type: 'whistle',
          message: 'Security: "Break it up! You—out the front door, NOW!"',
        });

        // Target returns safely to their dance spot
        b.target.canYield = true;
        b.target.homeX = b.targetHomeX;
        b.target.homeZ = b.targetHomeZ;
        b.target.homeYaw = b.targetHomeYaw;
        startNpcWalk(
          b.target,
          [{ x: b.targetHomeX, z: b.targetHomeZ, floorY: DANCE_FLOOR_Y }],
          'dancing'
        );
      }
    } else if (b.phase === 'breakup') {
      if (b.timer <= 0) {
        b.phase = 'escort';
        b.timer = 22.0;

        // Atomically check if a queue slot is genuinely free (never double-assign back slot!)
        const freeQueueIdx = spots.findFreeSpotFromBack('queue');
        b.instigator.walkSpeed = 1.85;
        b.instigator.homeFloorY = SIDEWALK_Y;
        b.instigator.zone = 'street';

        if (freeQueueIdx !== -1 && spots.claimSpot('queue', b.instigator.id, freeQueueIdx) !== -1) {
          const slot = spots.queueSlots[freeQueueIdx];
          b.instigator.role = 'queue';
          b.instigator.zone = 'queue';
          b.instigator.queueSlot = freeQueueIdx;
          b.instigator.homeX = slot.x;
          b.instigator.homeZ = slot.z;
          b.instigator.homeYaw = slot.yaw;
          startNpcWalk(
            b.instigator,
            [
              { x: 0.0, z: 3.8, floorY: FLOOR_Y },
              { x: 0.0, z: 5.5, floorY: FLOOR_Y, doorId: 'vestibule' },
              { x: 0.0, z: 8.2, floorY: FLOOR_Y },
              { x: 0.0, z: 9.6, floorY: FLOOR_Y, doorId: 'exterior' },
              { x: -0.6, z: 13.7, floorY: SIDEWALK_Y },
              { x: -7.5, z: 13.7, floorY: SIDEWALK_Y },
              { x: -7.5, z: 12.15, floorY: SIDEWALK_Y },
              { x: slot.x, z: slot.z, floorY: SIDEWALK_Y },
            ],
            'queue-wait'
          );
        } else {
          // Queue is full: walk the ejected fighter cleanly off-street onto the sidewalk
          // as a cooled-off pedestrian so the exterior queue NEVER overflows or double-stacks!
          b.instigator.role = 'pedestrian';
          b.instigator.queueSlot = -1;
          b.instigator.pedDir = -1;
          b.instigator.pedLaneZ = 15.26;
          b.instigator.pedMinX = -16.5;
          b.instigator.pedMaxX = 16.5;
          b.instigator.homeX = -14.5;
          b.instigator.homeZ = 15.26;
          b.instigator.homeYaw = -Math.PI * 0.5;
          b.instigator.stateTimer = 10.0;
          startNpcWalk(
            b.instigator,
            [
              { x: 0.0, z: 3.8, floorY: FLOOR_Y },
              { x: 0.0, z: 5.5, floorY: FLOOR_Y, doorId: 'vestibule' },
              { x: 0.0, z: 8.2, floorY: FLOOR_Y },
              { x: 0.0, z: 9.6, floorY: FLOOR_Y, doorId: 'exterior' },
              { x: -1.0, z: 13.8, floorY: SIDEWALK_Y },
              { x: -9.5, z: 15.1, floorY: SIDEWALK_Y },
              { x: -14.5, z: 15.26, floorY: SIDEWALK_Y },
            ],
            'pedestrian-walk'
          );
        }

        // Patrol bouncer escorts them to the exterior doorway, then returns to main-floor post
        patrolBouncer.homeYaw = Math.PI - 0.25;
        startNpcWalk(
          patrolBouncer,
          [
            { x: 0.0, z: 3.2, floorY: FLOOR_Y },
            { x: 0.0, z: 5.4, floorY: FLOOR_Y, doorId: 'vestibule' },
            { x: 0.0, z: 8.0, floorY: FLOOR_Y },
            { x: 0.0, z: 9.6, floorY: FLOOR_Y, doorId: 'exterior' },
            { x: 0.0, z: 11.4, floorY: SIDEWALK_Y },
            { x: 0.0, z: 9.5, floorY: FLOOR_Y, doorId: 'exterior' },
            { x: 0.0, z: 6.2, floorY: FLOOR_Y, doorId: 'vestibule' },
            { x: -3.2, z: 2.8, floorY: FLOOR_Y },
          ],
          'bouncer-idle'
        );
      }
    } else if (b.phase === 'escort') {
      if (!b.ejectedEventSent && b.instigator.z > 12.2) {
        b.ejectedEventSent = true;
        this.brawlEvents.push({
          type: 'ejected',
          message: 'Security tossed the troublemaker out onto the street.',
        });
      }
      if ((b.ejectedEventSent && patrolBouncer.action === 'bouncer-idle') || b.timer <= 0) {
        b.instigator.walkSpeed = b.instigator.role === 'pedestrian' ? 1.28 : 1.45;
        this.activeBrawl = null;
        this.brawlTimer = 60.0 + Math.random() * 15.0;
      }
    }
  }
}

// =============================================================================
// 4. PARTNER DANCE CONTROLLER (cooldown on [V] affinity + strict role exclusions)
// =============================================================================
export class PartnerDanceController {
  private activePartner: NPCEntity | null = null;

  start(
    playerPos: THREE.Vector3,
    npcs: readonly NPCEntity[],
    spawnHeartBurst: (x: number, y: number, z: number, count?: number) => void
  ): string | null {
    if (this.activePartner) {
      this.activePartner.partnerDanceActive = false;
      this.activePartner = null;
    }

    const playerFootY = Math.max(0, playerPos.y - 1.68);
    let best: NPCEntity | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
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
        n.role === 'queue' ||
        n.role === 'stage-tech' ||
        n.role === 'restroom-guest' ||
        n.action === 'arcade-play' ||
        n.action === 'bar-seated' ||
        n.action === 'vip-seated' ||
        n.action === 'backstage-seated' ||
        n.action === 'brawl-fight' ||
        n.action === 'player-argue' ||
        n.action === 'player-brawl' ||
        n.action === 'ko-dazed' ||
        n.action === 'walking'
      ) {
        continue;
      }

      const dx = n.x - playerPos.x;
      const dz = n.z - playerPos.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist > 3.4) continue;

      const score = dist - (n.isRomanceable ? 0.9 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }

    if (!best) return null;

    best.partnerDanceActive = true;
    best.heartPulseTimer = 0.75;
    // Prevent spamming [V] to farm affinity infinitely (20s cooldown per NPC)
    if (best.partnerAffinityCooldown <= 0) {
      best.affinity = Math.min(4, best.affinity + 1);
      best.partnerAffinityCooldown = 20.0;
    }
    this.activePartner = best;
    if (best.isRomanceable) {
      spawnHeartBurst(best.x, best.floorY, best.z, 6);
    }
    return best.socialName;
  }

  update(dt: number, npcs: readonly NPCEntity[], playerPos: THREE.Vector3, playerDancing: boolean): void {
    for (let i = 0; i < npcs.length; i++) {
      if (npcs[i].partnerAffinityCooldown > 0) {
        npcs[i].partnerAffinityCooldown = Math.max(0, npcs[i].partnerAffinityCooldown - dt);
      }
    }

    if (this.activePartner) {
      const playerFootY = Math.max(0, playerPos.y - 1.68);
      const dist = Math.hypot(
        this.activePartner.x - playerPos.x,
        this.activePartner.z - playerPos.z
      );
      if (
        !playerDancing ||
        dist > 4.4 ||
        Math.abs(this.activePartner.floorY - playerFootY) > 1.2
      ) {
        this.activePartner.partnerDanceActive = false;
        this.activePartner = null;
      }
    }
  }
}

// =============================================================================
// 5. ESCORT BOUNCER CONTROLLER (validated spawn vs worldColliders & mezzanine deck)
// =============================================================================
export class EscortBouncerController {
  readonly rig: AvatarRig;
  private active = false;
  private elapsed = 0;

  constructor(parent: THREE.Group) {
    this.rig = buildAvatar({
      seed: 1099,
      outfit: 'bouncer',
      heightScale: 1.1,
      buildScale: 1.2,
      hairStyle: 'buzz',
      hasSunglasses: true,
      hasBeard: true,
    });
    this.rig.root.visible = false;
    parent.add(this.rig.root);
  }

  start(
    playerPos: THREE.Vector3,
    playerYaw: number,
    navigation: NPCSpatialNavigation
  ): void {
    const by = Math.max(0, playerPos.y - 1.68);
    const onMezz = by > 2.2;
    const radius = 0.38;

    const distances = [1.55, 1.2, 0.95];
    const angleOffsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, Math.PI];

    let chosenX = playerPos.x - Math.sin(playerYaw) * 1.1;
    let chosenZ = playerPos.z - Math.cos(playerYaw) * 1.1;
    let found = false;

    for (let di = 0; di < distances.length && !found; di++) {
      const dist = distances[di];
      for (let ai = 0; ai < angleOffsets.length; ai++) {
        const yaw = playerYaw + angleOffsets[ai];
        const candX = playerPos.x - Math.sin(yaw) * dist;
        const candZ = playerPos.z - Math.cos(yaw) * dist;
        if (onMezz && !isOnMezzanineDeck(candX, candZ)) continue;
        if (!navigation.isPositionClearOfObstacles(candX, candZ, by, radius)) continue;
        chosenX = candX;
        chosenZ = candZ;
        found = true;
        break;
      }
    }

    const facePlayerYaw = Math.atan2(playerPos.x - chosenX, playerPos.z - chosenZ);
    this.rig.root.position.set(chosenX, by, chosenZ);
    this.rig.root.rotation.y = facePlayerYaw;
    this.rig.root.visible = true;
    this.active = true;
    this.elapsed = 0;

    this.step(0.5);
  }

  end(
    doorMap: ReadonlyMap<DoorController['id'], DoorController>,
    entranceBouncer: NPCEntity
  ): void {
    this.active = false;
    this.rig.root.visible = false;

    const extDoor = doorMap.get('exterior');
    if (extDoor) {
      extDoor.locked = false;
      extDoor.pulseOpenForNPC(3.0);
    }
    entranceBouncer.action = 'bouncer-wave';
    entranceBouncer.stateTimer = 2.4;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.step(dt);
  }

  private step(dt: number): void {
    this.elapsed += dt;
    const t = this.elapsed;
    const pose = scratchPose;
    resetPose(this.rig.baseHipY, pose);

    pose.hipY = this.rig.baseHipY;
    pose.lHipZ = 0.09;
    pose.rHipZ = -0.09;
    pose.torsoX = 0.09;
    pose.torsoY = -0.14 + Math.sin(t * 5.2) * 0.08;

    pose.headX = 0.07;
    pose.headY = Math.sin(t * 7.2) * 0.34;

    pose.lShoulderX = -1.35;
    pose.lShoulderZ = 0.14;
    pose.lElbowX = -0.35;

    const pointWave = Math.sin(t * 5.2);
    pose.rShoulderX = -1.25;
    pose.rShoulderY = -0.25;
    pose.rShoulderZ = -0.82 - pointWave * 0.22;
    pose.rElbowX = -0.22 - Math.max(0, -pointWave) * 0.35;

    applyDampedPose(this.rig, dt, 16, pose);
  }

  dispose(): void {
    this.rig.root.removeFromParent();
    disposeAvatarRig(this.rig);
  }
}
