import * as THREE from 'three';
import { PLAYER_RADIUS } from '../config/layout';
import type { NPCSpatialNavigation } from './navigation';
import type { SpotRegistry } from './spots';
import {
  FLOOR_Y,
  SIDEWALK_Y,
  clamp,
  startNpcWalk,
  type IncomingNpcSwing,
  type NPCEntity,
  type ProvokeResult,
  type PunchHitResult,
} from './types';

// =============================================================================
// ZERO-GORE KINETIC ARCADE VFX + ORBITING GOLDEN 3D KO STARS
// =============================================================================
const SPARK_COUNT = 32;
const RING_COUNT = 4;
const MAX_KO_NPCS = 3;
const STARS_PER_KO = 5;
const TOTAL_KO_STARS = MAX_KO_NPCS * STARS_PER_KO;

interface SparkSlot {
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
  rotZ: number;
}

interface RingSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const _dummy = new THREE.Object3D();
const _colorGold = new THREE.Color(0xffd84d);
const _colorCyan = new THREE.Color(0x00f0ff);

function createFivePointStarGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  const outerR = 0.074;
  const innerR = 0.032;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

export class CombatVfxSystem {
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkMat: THREE.MeshStandardMaterial;
  private readonly sparks: SparkSlot[] = [];
  private activeSparks = 0;

  private readonly ringMesh: THREE.InstancedMesh;
  private readonly ringGeo: THREE.BufferGeometry;
  private readonly ringMat: THREE.MeshStandardMaterial;
  private readonly rings: RingSlot[] = [];
  private activeRings = 0;

  private readonly koStarMesh: THREE.InstancedMesh;
  private readonly koStarGeo: THREE.BufferGeometry;
  private readonly koStarMat: THREE.MeshStandardMaterial;

  constructor(parent: THREE.Group) {
    // 1. Golden & Cyan star impact sparks (1 draw call)
    this.sparkGeo = new THREE.OctahedronGeometry(0.048, 0);
    this.sparkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffd24a,
      emissiveIntensity: 2.0,
      roughness: 0.15,
      metalness: 0.3,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, SPARK_COUNT);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.visible = false;

    _dummy.position.set(0, -100, 0);
    _dummy.scale.setScalar(0);
    _dummy.updateMatrix();

    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      this.sparkMesh.setColorAt(i, i % 2 === 0 ? _colorGold : _colorCyan);
      this.sparks.push({
        active: false,
        age: 0,
        maxAge: 0.55,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: 0,
        rotZ: 0,
      });
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    parent.add(this.sparkMesh);

    // 2. Expanding kinetic arcade shockwave rings (1 draw call)
    this.ringGeo = new THREE.TorusGeometry(0.24, 0.02, 8, 24);
    this.ringMat = new THREE.MeshStandardMaterial({
      color: 0x80f8ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      transparent: true,
      opacity: 0.9,
    });
    this.ringMesh = new THREE.InstancedMesh(this.ringGeo, this.ringMat, RING_COUNT);
    this.ringMesh.frustumCulled = false;
    this.ringMesh.visible = false;

    for (let i = 0; i < RING_COUNT; i++) {
      this.ringMesh.setMatrixAt(i, _dummy.matrix);
      this.rings.push({
        active: false,
        age: 0,
        maxAge: 0.34,
        x: 0,
        y: -100,
        z: 0,
        yaw: 0,
      });
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    parent.add(this.ringMesh);

    // 3. Orbiting 5-pointed golden 3D stars above KO'd NPCs (1 draw call)
    this.koStarGeo = createFivePointStarGeometry();
    this.koStarMat = new THREE.MeshStandardMaterial({
      color: 0xffe46b,
      emissive: 0xffb800,
      emissiveIntensity: 2.1,
      roughness: 0.16,
      metalness: 0.65,
    });
    this.koStarMesh = new THREE.InstancedMesh(this.koStarGeo, this.koStarMat, TOTAL_KO_STARS);
    this.koStarMesh.frustumCulled = false;
    this.koStarMesh.visible = false;

    for (let i = 0; i < TOTAL_KO_STARS; i++) {
      this.koStarMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.koStarMesh.instanceMatrix.needsUpdate = true;
    parent.add(this.koStarMesh);
  }

  spawnImpact(
    x: number,
    y: number,
    z: number,
    normalX: number,
    normalZ: number,
    isKo = false
  ): void {
    const sparkCount = isKo ? 16 : 10;
    let spawned = 0;
    for (let i = 0; i < SPARK_COUNT && spawned < sparkCount; i++) {
      const s = this.sparks[i];
      if (s.active) continue;
      const angle = (spawned / sparkCount) * Math.PI * 2 + (x + z) * 0.7;
      const speed = (isKo ? 1.9 : 1.35) + (spawned % 3) * 0.42;
      s.active = true;
      s.age = 0;
      s.maxAge = isKo ? 0.8 : 0.5;
      s.x = x;
      s.y = y;
      s.z = z;
      s.vx = Math.cos(angle) * speed + normalX * 0.45;
      s.vy = 0.65 + (spawned % 4) * 0.35;
      s.vz = Math.sin(angle) * speed + normalZ * 0.45;
      s.rotY = angle;
      s.rotZ = angle * 0.5;
      this.activeSparks++;
      spawned++;
    }
    if (this.activeSparks > 0) this.sparkMesh.visible = true;

    for (let i = 0; i < RING_COUNT; i++) {
      const r = this.rings[i];
      if (r.active) continue;
      r.active = true;
      r.age = 0;
      r.maxAge = isKo ? 0.5 : 0.32;
      r.x = x;
      r.y = y;
      r.z = z;
      r.yaw = Math.atan2(normalX, normalZ);
      this.activeRings++;
      this.ringMesh.visible = true;
      break;
    }
  }

  update(dt: number, elapsed: number, npcs: readonly NPCEntity[]): void {
    // 1. Update kinetic impact sparks
    if (this.activeSparks > 0) {
      let anySpark = false;
      for (let i = 0; i < SPARK_COUNT; i++) {
        const s = this.sparks[i];
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.maxAge) {
          s.active = false;
          this.activeSparks = Math.max(0, this.activeSparks - 1);
          _dummy.position.set(0, -100, 0);
          _dummy.scale.setScalar(0);
          _dummy.updateMatrix();
          this.sparkMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        anySpark = true;
        const u = s.age / s.maxAge;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.vy -= 2.8 * dt;
        s.rotY += dt * 9.5;
        s.rotZ += dt * 7.2;

        const scale = Math.max(0.01, (1 - u) * 1.25);
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(0, s.rotY, s.rotZ);
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (!anySpark) {
        this.activeSparks = 0;
        this.sparkMesh.visible = false;
      }
    }

    // 2. Update kinetic shockwave rings
    if (this.activeRings > 0) {
      let anyRing = false;
      for (let i = 0; i < RING_COUNT; i++) {
        const r = this.rings[i];
        if (!r.active) continue;
        r.age += dt;
        if (r.age >= r.maxAge) {
          r.active = false;
          this.activeRings = Math.max(0, this.activeRings - 1);
          _dummy.position.set(0, -100, 0);
          _dummy.scale.setScalar(0);
          _dummy.updateMatrix();
          this.ringMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        anyRing = true;
        const u = r.age / r.maxAge;
        const radiusScale = 0.35 + u * 2.0;
        const thickness = Math.max(0.05, 1 - u);
        _dummy.position.set(r.x, r.y, r.z);
        _dummy.rotation.set(0, r.yaw, u * 1.4);
        _dummy.scale.set(radiusScale, radiusScale, thickness);
        _dummy.updateMatrix();
        this.ringMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.ringMesh.instanceMatrix.needsUpdate = true;
      if (!anyRing) {
        this.activeRings = 0;
        this.ringMesh.visible = false;
      }
    }

    // 3. Update orbiting golden 3D KO stars above every 'ko-dazed' NPC
    let starSlot = 0;
    for (let i = 0; i < npcs.length && starSlot < TOTAL_KO_STARS; i++) {
      const n = npcs[i];
      if (n.action !== 'ko-dazed') continue;
      const haloY = n.floorY + 1.38;
      for (let s = 0; s < STARS_PER_KO && starSlot < TOTAL_KO_STARS; s++) {
        const angle = elapsed * 3.4 + (s / STARS_PER_KO) * Math.PI * 2;
        const orbitR = 0.27;
        const sx = n.x + Math.cos(angle) * orbitR;
        const sz = n.z + Math.sin(angle) * orbitR;
        const sy = haloY + Math.sin(elapsed * 5.2 + s * 1.25) * 0.045;
        const pulse = 0.92 + Math.sin(elapsed * 7.0 + s) * 0.16;

        _dummy.position.set(sx, sy, sz);
        _dummy.rotation.set(0.25, -angle + Math.PI * 0.5, elapsed * 2.5 + s);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        this.koStarMesh.setMatrixAt(starSlot, _dummy.matrix);
        starSlot++;
      }
    }

    if (starSlot > 0) {
      // Hide remaining unused star instances
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      for (let k = starSlot; k < TOTAL_KO_STARS; k++) {
        this.koStarMesh.setMatrixAt(k, _dummy.matrix);
      }
      this.koStarMesh.visible = true;
      this.koStarMesh.instanceMatrix.needsUpdate = true;
    } else if (this.koStarMesh.visible) {
      this.koStarMesh.visible = false;
    }
  }

  clear(): void {
    this.activeSparks = 0;
    this.activeRings = 0;
    this.sparkMesh.visible = false;
    this.ringMesh.visible = false;
    this.koStarMesh.visible = false;
    for (let i = 0; i < SPARK_COUNT; i++) this.sparks[i].active = false;
    for (let i = 0; i < RING_COUNT; i++) this.rings[i].active = false;
  }

  dispose(): void {
    this.sparkMesh.removeFromParent();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.ringMesh.removeFromParent();
    this.ringGeo.dispose();
    this.ringMat.dispose();
    this.koStarMesh.removeFromParent();
    this.koStarGeo.dispose();
    this.koStarMat.dispose();
  }
}

// =============================================================================
// PLAYER DISAGREEMENT -> BRAWL -> KO AI CONTROLLER
// =============================================================================
const ARGUE_LINES = [
  'Hey! Watch the shoulders — you nearly spilled my drink!',
  'Seriously? Whole club to walk through and you step right into me?',
  'Back off — I am not in the mood tonight!',
  'Easy there! You trying to start something right here?',
] as const;

const ESCALATE_LINES = [
  "Alright, you asked for it — put 'em up!",
  "That's it — let's settle this right now!",
  "Oh, it's ON now! Guard up!",
] as const;

const BRAWL_TAUNT_LINES = [
  'Keep your hands up!',
  "Don't blink — next one's coming!",
  'You really want to keep going?!',
] as const;

export class PlayerCombatController {
  private activeOpponent: NPCEntity | null = null;
  private readonly incomingSwings: IncomingNpcSwing[] = [];
  private indoorSecurityAlerted = false;
  private lineCounter = 0;

  private isCombatEligible(n: NPCEntity): boolean {
    if (n.lockedToSpot) return false;
    if (
      n.role !== 'dancer' &&
      n.role !== 'bar-patron' &&
      n.role !== 'vip-guest' &&
      n.role !== 'mezzanine-guest' &&
      n.role !== 'arcade-guest' &&
      n.role !== 'ruby-dancer' &&
      n.role !== 'queue' &&
      n.role !== 'pedestrian'
    ) {
      return false;
    }
    if (
      n.action === 'bar-seated' ||
      n.action === 'vip-seated' ||
      n.action === 'backstage-seated' ||
      n.action === 'brawl-fight' ||
      n.action === 'ko-dazed'
    ) {
      return false;
    }
    return true;
  }

  private savePreCombatState(n: NPCEntity): void {
    if (n.preCombatSaved) return;
    n.preCombatSaved = true;
    n.preCombatRole = n.role;
    n.preCombatAction = n.action === 'walking' ? n.nextAction : n.action;
    n.preCombatHomeX = n.homeX;
    n.preCombatHomeZ = n.homeZ;
    n.preCombatHomeYaw = n.homeYaw;
    n.preCombatHomeFloorY = n.homeFloorY;
    n.preCombatZone = n.zone;
    n.preCombatCanYield = n.canYield;
  }

  private restorePeacefulState(n: NPCEntity): void {
    n.hitReactTimer = 0;
    n.combatWindupTimer = 0;
    n.combatSwingFollowTimer = 0;
    n.combatCooldownTimer = 1.0;
    n.koTimer = 0;
    n.fixed = false;

    if (n.z >= 10.0 && (!n.preCombatSaved || n.preCombatHomeZ < 10.0)) {
      // Ejected or outdoor NPC walks off cleanly as a sidewalk pedestrian (never overlaps queue!)
      n.role = 'pedestrian';
      n.zone = 'street';
      n.queueSlot = -1;
      n.spotIndex = -1;
      n.mezzSpotIndex = -1;
      n.canYield = false;
      n.pedDir = n.x >= 0 ? 1 : -1;
      n.pedLaneZ = 15.26;
      n.pedMinX = -16.5;
      n.pedMaxX = 16.5;
      n.walkSpeed = 1.26;
      n.action = 'pedestrian-walk';
      n.nextAction = 'pedestrian-walk';
      n.stateTimer = 8.0;
      n.preCombatSaved = false;
      return;
    }

    if (n.preCombatSaved) {
      n.role = n.preCombatRole;
      n.homeX = n.preCombatHomeX;
      n.homeZ = n.preCombatHomeZ;
      n.homeYaw = n.preCombatHomeYaw;
      n.homeFloorY = n.preCombatHomeFloorY;
      n.zone = n.preCombatZone;
      n.canYield = n.preCombatCanYield;
      const distHome = Math.hypot(n.x - n.homeX, n.z - n.homeZ);
      if (distHome > 0.35 && n.role !== 'pedestrian') {
        startNpcWalk(
          n,
          [{ x: n.homeX, z: n.homeZ, floorY: n.homeFloorY }],
          n.preCombatAction
        );
      } else {
        n.action = n.preCombatAction;
        n.nextAction = n.preCombatAction;
        n.targetYaw = n.homeYaw;
      }
      n.preCombatSaved = false;
    } else {
      n.action = n.role === 'pedestrian' ? 'pedestrian-walk' : 'dancing';
      n.nextAction = n.action;
    }
  }

  private nextLine(pool: readonly string[]): string {
    const line = pool[this.lineCounter % pool.length];
    this.lineCounter++;
    return `"${line}"`;
  }

  provokeNearestNPC(
    playerPos: THREE.Vector3,
    npcs: readonly NPCEntity[]
  ): ProvokeResult | null {
    const playerFootY = Math.max(0, playerPos.y - 1.68);

    // If we already have an opponent arguing or brawling nearby, escalate/taunt them directly
    if (this.activeOpponent) {
      const opp = this.activeOpponent;
      const d = Math.hypot(opp.x - playerPos.x, opp.z - playerPos.z);
      if (
        Math.abs(opp.floorY - playerFootY) < 1.25 &&
        d < 3.8 &&
        (opp.action === 'player-argue' || opp.action === 'player-brawl')
      ) {
        if (opp.action === 'player-argue') {
          opp.action = 'player-brawl';
          opp.waypoints = [];
          opp.canYield = false;
          opp.hasDrink = false;
          opp.rig.setDrinkVisible(false);
          opp.hasPhone = false;
          opp.rig.setPhoneVisible(false);
          opp.combatCooldownTimer = 0.85;
          opp.combatWindupTimer = 0;
          opp.combatSwingFollowTimer = 0;
          return {
            npcId: opp.id,
            npcName: opp.socialName,
            stage: 'brawl',
            line: this.nextLine(ESCALATE_LINES),
            isIndoor: opp.z < 10.0,
          };
        }
        return {
          npcId: opp.id,
          npcName: opp.socialName,
          stage: 'brawl',
          line: this.nextLine(BRAWL_TAUNT_LINES),
          isIndoor: opp.z < 10.0,
        };
      }
    }

    // Find nearest eligible NPC within 2.8m on the same floor
    let best: NPCEntity | null = null;
    let bestDist = 2.85;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!this.isCombatEligible(n)) continue;
      if (Math.abs(n.floorY - playerFootY) > 1.15) continue;
      const dist = Math.hypot(n.x - playerPos.x, n.z - playerPos.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = n;
      }
    }

    if (!best) return null;

    // Cool off any previous arguing opponent cleanly
    if (this.activeOpponent && this.activeOpponent !== best && this.activeOpponent.action === 'player-argue') {
      this.restorePeacefulState(this.activeOpponent);
    }

    this.savePreCombatState(best);
    best.partnerDanceActive = false;
    best.waypoints = [];
    best.action = 'player-argue';
    best.stateTimer = 25.0;
    best.canYield = false;
    best.targetYaw = Math.atan2(playerPos.x - best.x, playerPos.z - best.z);
    this.activeOpponent = best;

    return {
      npcId: best.id,
      npcName: best.socialName,
      stage: 'disagreement',
      line: this.nextLine(ARGUE_LINES),
      isIndoor: best.z < 10.0,
    };
  }

  landPlayerPunch(
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    npcs: readonly NPCEntity[],
    navigation: NPCSpatialNavigation,
    vfx: CombatVfxSystem
  ): PunchHitResult {
    const playerFootY = Math.max(0, playerPos.y - 1.68);
    const fLen = Math.hypot(playerForward.x, playerForward.z);
    const fx = fLen > 1e-4 ? playerForward.x / fLen : 0;
    const fz = fLen > 1e-4 ? playerForward.z / fLen : -1;

    let hitNpc: NPCEntity | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!this.isCombatEligible(n)) continue;
      if (Math.abs(n.floorY - playerFootY) > 1.25) continue;

      const dx = n.x - playerPos.x;
      const dz = n.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.2) continue;

      const dot = dist > 1e-4 ? (dx / dist) * fx + (dz / dist) * fz : 1;
      const minDot = dist < 1.05 ? -0.1 : 0.25;
      if (dot < minDot) continue;

      const isCurrentTarget = n === this.activeOpponent;
      const score = dist - (isCurrentTarget ? 0.8 : 0) - dot * 0.35;
      if (score < bestScore) {
        bestScore = score;
        hitNpc = n;
      }
    }

    if (!hitNpc) {
      return {
        hit: false,
        npcId: null,
        npcName: null,
        damage: 0,
        escalatedToBrawl: false,
        isIndoor: playerPos.z < 10.0,
      };
    }

    const wasAlreadyBrawling = hitNpc.action === 'player-brawl';

    // Release any previous peaceful arguer if player punched someone else
    if (
      this.activeOpponent &&
      this.activeOpponent !== hitNpc &&
      this.activeOpponent.action === 'player-argue'
    ) {
      this.restorePeacefulState(this.activeOpponent);
    }

    this.savePreCombatState(hitNpc);
    hitNpc.partnerDanceActive = false;
    hitNpc.waypoints = [];
    hitNpc.action = 'player-brawl';
    hitNpc.canYield = false;
    hitNpc.hasDrink = false;
    hitNpc.rig.setDrinkVisible(false);
    hitNpc.hasPhone = false;
    hitNpc.rig.setPhoneVisible(false);
    hitNpc.hitReactTimer = 0.42;
    if (hitNpc.combatWindupTimer > 0) {
      // Counter-punching during telegraph resets their windup cleanly!
      hitNpc.combatWindupTimer = 0;
      hitNpc.combatCooldownTimer = 0.85;
    } else if (!wasAlreadyBrawling) {
      hitNpc.combatCooldownTimer = 0.95;
    }
    this.activeOpponent = hitNpc;

    // Knockback stagger away from player (validated against walls/colliders)
    const kx = hitNpc.x - playerPos.x;
    const kz = hitNpc.z - playerPos.z;
    const kDist = Math.hypot(kx, kz);
    const nx = kDist > 1e-4 ? kx / kDist : fx;
    const nz = kDist > 1e-4 ? kz / kDist : fz;
    const targetX = hitNpc.x + nx * 0.28;
    const targetZ = hitNpc.z + nz * 0.28;
    if (navigation.isPositionClearOfObstacles(targetX, targetZ, hitNpc.floorY, hitNpc.radius)) {
      hitNpc.x = targetX;
      hitNpc.z = targetZ;
    }

    // Zero-gore kinetic arcade shockwave ring + golden/cyan star sparks!
    vfx.spawnImpact(hitNpc.x - nx * 0.14, hitNpc.floorY + 1.32, hitNpc.z - nz * 0.14, -nx, -nz, false);

    // Nearby crowd turns and reacts with cheers/gasps!
    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (other === hitNpc || other.action === 'player-brawl' || other.action === 'ko-dazed') continue;
      if (Math.abs(other.floorY - hitNpc.floorY) > 1.15) continue;
      if (Math.hypot(other.x - hitNpc.x, other.z - hitNpc.z) < 5.8) {
        other.crowdReactTimer = 3.2;
        other.crowdReactX = hitNpc.x;
        other.crowdReactZ = hitNpc.z;
      }
    }

    return {
      hit: true,
      npcId: hitNpc.id,
      npcName: hitNpc.socialName,
      damage: 24,
      escalatedToBrawl: !wasAlreadyBrawling,
      isIndoor: hitNpc.z < 10.0,
    };
  }

  consumeIncomingNpcSwing(): IncomingNpcSwing | null {
    return this.incomingSwings.shift() ?? null;
  }

  alertIndoorSecurity(playerPos: THREE.Vector3, patrolBouncer: NPCEntity): void {
    const playerFootY = Math.max(0, playerPos.y - 1.68);
    if (playerPos.z >= 10.0) return;
    this.indoorSecurityAlerted = true;

    if (playerFootY < 1.2) {
      patrolBouncer.walkSpeed = 3.1;
      const destX = clamp(playerPos.x, -12.5, 12.5);
      const destZ = clamp(playerPos.z, -8.5, 5.2);
      patrolBouncer.homeYaw = Math.atan2(playerPos.x - destX, playerPos.z - destZ);
      startNpcWalk(
        patrolBouncer,
        [{ x: destX, z: destZ, floorY: FLOOR_Y }],
        'bouncer-breakup'
      );
    }
  }

  isSecurityNearBrawl(playerPos: THREE.Vector3, patrolBouncer: NPCEntity): boolean {
    if (!this.indoorSecurityAlerted || playerPos.z >= 10.0) return false;
    const playerFootY = Math.max(0, playerPos.y - 1.68);
    if (Math.abs(patrolBouncer.floorY - playerFootY) > 1.3) return false;
    return Math.hypot(patrolBouncer.x - playerPos.x, patrolBouncer.z - playerPos.z) < 2.15;
  }

  ejectBrawlToStreet(
    npcId: string | null | undefined,
    npcs: readonly NPCEntity[],
    patrolBouncer: NPCEntity,
    spots: SpotRegistry
  ): { npcId: string; npcName: string } | null {
    // Reset indoor patrol bouncer cleanly to main floor post
    this.indoorSecurityAlerted = false;
    this.incomingSwings.length = 0;
    patrolBouncer.waypoints = [];
    patrolBouncer.x = patrolBouncer.homeX;
    patrolBouncer.z = patrolBouncer.homeZ;
    patrolBouncer.floorY = patrolBouncer.homeFloorY;
    patrolBouncer.targetFloorY = patrolBouncer.homeFloorY;
    patrolBouncer.yaw = Math.PI - 0.25;
    patrolBouncer.targetYaw = Math.PI - 0.25;
    patrolBouncer.homeYaw = Math.PI - 0.25;
    patrolBouncer.walkSpeed = 2.55;
    patrolBouncer.action = 'bouncer-idle';
    patrolBouncer.nextAction = 'bouncer-idle';

    const opp =
      (npcId ? npcs.find((n) => n.id === npcId) : null) ?? this.activeOpponent;
    if (!opp) return null;

    spots.releaseAllFor(opp.id);
    opp.spotIndex = -1;
    opp.mezzSpotIndex = -1;
    opp.queueSlot = -1;
    opp.waypoints = [];
    opp.x = 1.5;
    opp.z = 15.0;
    opp.floorY = SIDEWALK_Y;
    opp.targetFloorY = SIDEWALK_Y;
    opp.yaw = -Math.PI * 0.5;
    opp.targetYaw = -Math.PI * 0.5;
    opp.zone = 'street';
    opp.action = 'player-brawl';
    opp.nextAction = 'player-brawl';
    opp.fixed = false;
    opp.canYield = false;
    opp.hitReactTimer = 0;
    opp.combatWindupTimer = 0;
    opp.combatSwingFollowTimer = 0;
    opp.combatCooldownTimer = 1.8;
    this.activeOpponent = opp;

    return { npcId: opp.id, npcName: opp.socialName };
  }

  knockoutNPC(
    npcId: string,
    npcs: readonly NPCEntity[],
    vfx: CombatVfxSystem
  ): boolean {
    const opp = npcs.find((n) => n.id === npcId) ?? this.activeOpponent;
    if (!opp) return false;

    opp.waypoints = [];
    opp.action = 'ko-dazed';
    opp.nextAction = 'ko-dazed';
    opp.koTimer = 18.0;
    opp.hitReactTimer = 0;
    opp.combatWindupTimer = 0;
    opp.combatSwingFollowTimer = 0;
    opp.canYield = false;
    opp.fixed = true;

    vfx.spawnImpact(opp.x, opp.floorY + 1.35, opp.z, 0, 1, true);

    if (this.activeOpponent === opp) {
      this.activeOpponent = null;
    }
    this.incomingSwings.length = 0;
    return true;
  }

  cancelPlayerCombat(
    npcs: readonly NPCEntity[],
    patrolBouncer: NPCEntity,
    vfx: CombatVfxSystem
  ): void {
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (
        n.action === 'player-argue' ||
        n.action === 'player-brawl' ||
        n.action === 'ko-dazed'
      ) {
        this.restorePeacefulState(n);
      }
      n.crowdReactTimer = 0;
    }

    if (this.indoorSecurityAlerted) {
      this.indoorSecurityAlerted = false;
      patrolBouncer.waypoints = [];
      patrolBouncer.x = patrolBouncer.homeX;
      patrolBouncer.z = patrolBouncer.homeZ;
      patrolBouncer.floorY = patrolBouncer.homeFloorY;
      patrolBouncer.targetFloorY = patrolBouncer.homeFloorY;
      patrolBouncer.walkSpeed = 2.55;
      patrolBouncer.action = 'bouncer-idle';
      patrolBouncer.nextAction = 'bouncer-idle';
    }

    this.activeOpponent = null;
    this.incomingSwings.length = 0;
    vfx.clear();
  }

  getActiveCombatOpponent(playerPos: THREE.Vector3): {
    npcId: string;
    npcName: string;
    stage: 'disagreement' | 'brawl' | 'ko-dazed';
    distance: number;
    isIndoor: boolean;
  } | null {
    const opp = this.activeOpponent;
    if (!opp) return null;
    if (
      opp.action !== 'player-argue' &&
      opp.action !== 'player-brawl' &&
      opp.action !== 'ko-dazed'
    ) {
      return null;
    }
    return {
      npcId: opp.id,
      npcName: opp.socialName,
      stage:
        opp.action === 'player-argue'
          ? 'disagreement'
          : opp.action === 'player-brawl'
            ? 'brawl'
            : 'ko-dazed',
      distance: Math.hypot(opp.x - playerPos.x, opp.z - playerPos.z),
      isIndoor: opp.z < 10.0,
    };
  }

  update(
    dt: number,
    npcs: readonly NPCEntity[],
    playerPos: THREE.Vector3,
    navigation: NPCSpatialNavigation
  ): void {
    const playerFootY = Math.max(0, playerPos.y - 1.68);

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (n.crowdReactTimer > 0) {
        n.crowdReactTimer = Math.max(0, n.crowdReactTimer - dt);
      }
      if (n.hitReactTimer > 0) {
        n.hitReactTimer = Math.max(0, n.hitReactTimer - dt);
      }

      if (n.action === 'ko-dazed') {
        n.koTimer -= dt;
        if (n.koTimer <= 0) {
          this.restorePeacefulState(n);
        }
        continue;
      }

      if (n.action === 'player-argue') {
        n.stateTimer -= dt;
        const dist = Math.hypot(n.x - playerPos.x, n.z - playerPos.z);
        if (dist > 6.5 || Math.abs(n.floorY - playerFootY) > 1.35 || n.stateTimer <= 0) {
          this.restorePeacefulState(n);
          if (this.activeOpponent === n) this.activeOpponent = null;
        }
        continue;
      }

      if (n.action === 'player-brawl') {
        const dx = playerPos.x - n.x;
        const dz = playerPos.z - n.z;
        const dist = Math.hypot(dx, dz);
        const sameFloor = Math.abs(n.floorY - playerFootY) < 1.35;

        // Disengage peacefully if player completely flees far away or leaves the zone
        if (dist > 14.0 || !sameFloor) {
          this.restorePeacefulState(n);
          if (this.activeOpponent === n) this.activeOpponent = null;
          continue;
        }

        n.targetYaw = Math.atan2(dx, dz);

        // Active fighter footwork: approach to ~1.3m, keep out of camera clipping (< 1.0m)
        if (n.hitReactTimer <= 0 && n.combatWindupTimer <= 0 && n.combatSwingFollowTimer <= 0) {
          const desiredDist = 1.3;
          const minPlayerClear = PLAYER_RADIUS + n.radius + 0.32;
          if (dist > desiredDist + 0.16) {
            const step = Math.min(dist - desiredDist, 2.15 * dt);
            const candX = n.x + (dx / dist) * step;
            let candZ = n.z + (dz / dist) * step;
            // Keep street brawlers safely on the sidewalk (out of moving street cars!)
            if (n.z >= 10.0) {
              candZ = clamp(candZ, 10.5, 15.7);
            } else {
              candZ = Math.min(candZ, 9.4);
            }
            if (navigation.isPositionClearOfObstacles(candX, candZ, n.floorY, n.radius)) {
              n.x = candX;
              n.z = candZ;
              n.walkCycle += step * 4.5;
            }
          } else if (dist < minPlayerClear && dist > 1e-4) {
            const back = Math.min(minPlayerClear - dist, 1.4 * dt);
            const candX = n.x - (dx / dist) * back;
            const candZ = n.z - (dz / dist) * back;
            if (navigation.isPositionClearOfObstacles(candX, candZ, n.floorY, n.radius)) {
              n.x = candX;
              n.z = candZ;
            }
          }
        }

        // Telegraphed 0.45s wind-up -> punch every ~1.35s
        if (n.combatSwingFollowTimer > 0) {
          n.combatSwingFollowTimer = Math.max(0, n.combatSwingFollowTimer - dt);
        } else if (n.combatWindupTimer > 0) {
          n.combatWindupTimer -= dt;
          if (n.combatWindupTimer <= 0) {
            n.combatWindupTimer = 0;
            n.combatSwingFollowTimer = 0.25;
            n.combatCooldownTimer = 1.35;
            if (dist < 2.35 && sameFloor) {
              this.incomingSwings.push({
                attackerId: n.id,
                attackerName: n.socialName,
                damage: 22,
              });
            }
          }
        } else if (n.hitReactTimer <= 0) {
          n.combatCooldownTimer -= dt;
          if (n.combatCooldownTimer <= 0 && dist < 2.25) {
            n.combatWindupTimer = 0.45;
          }
        }
      }
    }
  }
}
