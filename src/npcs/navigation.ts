import * as THREE from 'three';
import { PLAYER_RADIUS } from '../config/layout';
import type { AABB, DoorController } from '../types';
import {
  FLOOR_Y,
  MEZZ_Y,
  clamp,
  isEntityFixed,
  type NPCEntity,
  type PoseTarget,
  type Waypoint,
} from './types';
import type { MezzanineSpot } from './spots';

// 2m x 2m spatial grid covering [-26..26] x [-18..30] (26 x 24 = 624 cells)
const GRID_MIN_X = -26;
const GRID_MIN_Z = -18;
const CELL_SIZE = 2.0;
const GRID_COLS = 26;
const GRID_ROWS = 24;
const GRID_CELLS = GRID_COLS * GRID_ROWS;

function toCellX(x: number): number {
  const cx = Math.floor((x - GRID_MIN_X) / CELL_SIZE);
  return cx < 0 ? 0 : cx >= GRID_COLS ? GRID_COLS - 1 : cx;
}

function toCellZ(z: number): number {
  const cz = Math.floor((z - GRID_MIN_Z) / CELL_SIZE);
  return cz < 0 ? 0 : cz >= GRID_ROWS ? GRID_ROWS - 1 : cz;
}

/**
 * Zero-allocation 2m x 2m spatial hash for NPC broad-phase separation, steering,
 * and static world AABB broad-phase obstacle checks.
 */
export class NPCSpatialNavigation {
  private readonly cellHead = new Int32Array(GRID_CELLS);
  private nextNpc = new Int32Array(128);
  private readonly colliderBuckets: AABB[][];
  private readonly worldColliders: readonly AABB[];

  constructor(worldColliders: readonly AABB[]) {
    this.worldColliders = worldColliders;
    this.colliderBuckets = Array.from({ length: GRID_CELLS }, () => []);

    // Pre-index all static/door AABBs into overlapped 2m x 2m cells (with 0.5m pad for NPC radii)
    const pad = 0.5;
    for (let k = 0; k < worldColliders.length; k++) {
      const box = worldColliders[k];
      const minCX = toCellX(box.minX - pad);
      const maxCX = toCellX(box.maxX + pad);
      const minCZ = toCellZ(box.minZ - pad);
      const maxCZ = toCellZ(box.maxZ + pad);
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const rowOffset = cz * GRID_COLS;
        for (let cx = minCX; cx <= maxCX; cx++) {
          this.colliderBuckets[rowOffset + cx].push(box);
        }
      }
    }
  }

  rebuildNpcGrid(npcs: readonly NPCEntity[]): void {
    const count = npcs.length;
    if (this.nextNpc.length < count) {
      this.nextNpc = new Int32Array(count + 32);
    }
    this.cellHead.fill(-1);
    for (let i = 0; i < count; i++) {
      const n = npcs[i];
      const idx = toCellZ(n.z) * GRID_COLS + toCellX(n.x);
      this.nextNpc[i] = this.cellHead[idx];
      this.cellHead[idx] = i;
    }
  }

  forEachNearbyNpc(
    x: number,
    z: number,
    npcs: readonly NPCEntity[],
    visitor: (other: NPCEntity, otherIndex: number) => void
  ): void {
    const cx = toCellX(x);
    const cz = toCellZ(z);
    const minX = cx > 0 ? cx - 1 : 0;
    const maxX = cx < GRID_COLS - 1 ? cx + 1 : GRID_COLS - 1;
    const minZ = cz > 0 ? cz - 1 : 0;
    const maxZ = cz < GRID_ROWS - 1 ? cz + 1 : GRID_ROWS - 1;

    for (let gz = minZ; gz <= maxZ; gz++) {
      const rowOffset = gz * GRID_COLS;
      for (let gx = minX; gx <= maxX; gx++) {
        let idx = this.cellHead[rowOffset + gx];
        while (idx !== -1) {
          visitor(npcs[idx], idx);
          idx = this.nextNpc[idx];
        }
      }
    }
  }

  /**
   * True ONLY when an NPC is genuinely elevated on the Grand Staircase ramp or
   * actively ascending/descending toward a mezzanine elevation waypoint.
   * Ground-floor walkers heading to Arcade or Ruby Room stay false so world
   * obstacle resolution always runs!
   */
  isOnMezzStairRamp(n: NPCEntity): boolean {
    if (n.z < 4.05 || n.z > 5.95) return false;
    const ax = Math.abs(n.x);
    if (ax < 5.0 || ax > 11.4) return false;
    if (n.floorY > 0.25 || n.targetFloorY > 0.25) return true;
    if (n.action === 'walking' && n.waypoints.length > 0 && n.waypoints[0].floorY > 1.5) {
      return true;
    }
    return false;
  }

  applyPlayerYieldAndSeparation(
    npcs: readonly NPCEntity[],
    dt: number,
    playerPos: THREE.Vector3
  ): void {
    const playerFootY = Math.max(0, playerPos.y - 1.68);
    const maxYieldDist = 0.35;

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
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

  resolvePairwiseSeparation(npcs: readonly NPCEntity[], iterations: number): void {
    const count = npcs.length;
    for (let iter = 0; iter < iterations; iter++) {
      this.rebuildNpcGrid(npcs);

      for (let i = 0; i < count; i++) {
        const a = npcs[i];
        const aFixed = isEntityFixed(a);
        const cx = toCellX(a.x);
        const cz = toCellZ(a.z);
        const minX = cx > 0 ? cx - 1 : 0;
        const maxX = cx < GRID_COLS - 1 ? cx + 1 : GRID_COLS - 1;
        const minZ = cz > 0 ? cz - 1 : 0;
        const maxZ = cz < GRID_ROWS - 1 ? cz + 1 : GRID_ROWS - 1;

        for (let gz = minZ; gz <= maxZ; gz++) {
          const rowOffset = gz * GRID_COLS;
          for (let gx = minX; gx <= maxX; gx++) {
            let j = this.cellHead[rowOffset + gx];
            while (j !== -1) {
              if (j > i) {
                const b = npcs[j];
                if (Math.abs(a.floorY - b.floorY) < 1.1) {
                  const bFixed = isEntityFixed(b);
                  if (!(aFixed && bFixed)) {
                    const dx = b.x - a.x;
                    const dz = b.z - a.z;
                    const minDist = a.radius + b.radius + 0.015;
                    const distSq = dx * dx + dz * dz;
                    if (distSq < minDist * minDist) {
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
              j = this.nextNpc[j];
            }
          }
        }
      }
    }
  }

  resolveWorldObstacles(npcs: readonly NPCEntity[]): void {
    if (this.worldColliders.length === 0) return;

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (isEntityFixed(n) || this.isOnMezzStairRamp(n)) continue;

      const bucket = this.colliderBuckets[toCellZ(n.z) * GRID_COLS + toCellX(n.x)];
      const bLen = bucket.length;
      if (bLen === 0) continue;

      const npcMinY = n.floorY + 0.1;
      const npcMaxY = n.floorY + 1.7;
      const r = n.radius;
      const rSq = r * r;

      for (let k = 0; k < bLen; k++) {
        const box = bucket[k];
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

  isPositionClearOfObstacles(x: number, z: number, floorY: number, radius: number): boolean {
    const bucket = this.colliderBuckets[toCellZ(z) * GRID_COLS + toCellX(x)];
    const minY = floorY + 0.1;
    const maxY = floorY + 1.7;
    const rSq = radius * radius;

    for (let k = 0; k < bucket.length; k++) {
      const box = bucket[k];
      if (box.active === false) continue;
      const bMinY = box.minY ?? -1.0;
      const bMaxY = box.maxY ?? 10.0;
      if (bMaxY <= minY || bMinY >= maxY) continue;
      const cx = clamp(x, box.minX, box.maxX);
      const cz = clamp(z, box.minZ, box.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < rSq) return false;
    }
    return true;
  }

  stepWalking(
    npc: NPCEntity,
    dt: number,
    playerPos: THREE.Vector3,
    npcs: readonly NPCEntity[],
    doorMap: ReadonlyMap<DoorController['id'], DoorController>,
    pose: PoseTarget
  ): void {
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

    // Trigger door auto-open earlier (2.45m) so doors swing clear before reaching collider
    let waitingForDoor = false;
    if (wp.doorId && dist < 2.45) {
      const door = doorMap.get(wp.doorId);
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
      pose.hipY = npc.rig.baseHipY;
      return;
    }

    // Active Stuck Detector & Evasive Sidestep Recovery (never skips doorId or elevation waypoints!)
    npc.stuckCheckTimer -= dt;
    if (npc.stuckCheckTimer <= 0) {
      const moved = Math.hypot(npc.x - npc.lastCheckX, npc.z - npc.lastCheckZ);
      npc.lastCheckX = npc.x;
      npc.lastCheckZ = npc.z;
      npc.stuckCheckTimer = 1.2;

      if (moved < 0.14) {
        npc.stuckAccum += 1.2;
        const isElevationWaypoint =
          Math.abs(wp.floorY - npc.floorY) > 0.35 ||
          (npc.waypoints.length > 1 && Math.abs(npc.waypoints[1].floorY - wp.floorY) > 0.35);
        const isProtectedWaypoint = Boolean(wp.doorId) || isElevationWaypoint;

        if (npc.stuckAccum >= 3.2) {
          npc.stuckAccum = 0;
          npc.evadeTimer = 0;

          if (isProtectedWaypoint) {
            if (wp.doorId) {
              const door = doorMap.get(wp.doorId);
              if (door && !door.locked) {
                door.pulseOpenForNPC(4.2);
              }
            }
            // Gently align toward doorway/stair centerline rather than skipping a critical waypoint
            npc.evadeTimer = 0.8;
            npc.evadeDirX = dx / dist;
            npc.evadeDirZ = dz / dist;
          } else if (npc.waypoints.length > 1) {
            npc.waypoints.shift();
            return;
          } else {
            npc.waypoints = [];
            npc.action = npc.nextAction;
            return;
          }
        } else {
          // Engage 1.4s perpendicular evasive sidestep
          const sign = npc.stuckAccum > 1.5 ? -1 : 1;
          npc.evadeTimer = 1.4;
          npc.evadeDirX = -(dz / dist) * sign;
          npc.evadeDirZ = (dx / dist) * sign;
        }
      } else {
        npc.stuckAccum = 0;
      }
    }

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const rightX = -dirZ;
    const rightZ = dirX;
    let vx = dirX * npc.walkSpeed;
    let vz = dirZ * npc.walkSpeed;

    if (npc.evadeTimer > 0) {
      npc.evadeTimer = Math.max(0, npc.evadeTimer - dt);
      vx += npc.evadeDirX * npc.walkSpeed * 0.95;
      vz += npc.evadeDirZ * npc.walkSpeed * 0.95;
      const isProtected = Boolean(wp.doorId) || Math.abs(wp.floorY - npc.floorY) > 0.35;
      if (!isProtected && dist < 0.45) {
        npc.waypoints.shift();
        npc.evadeTimer = 0;
        return;
      }
    }

    // Spatial-grid look-ahead tangential steering around nearby NPCs
    const lookAhead = 1.3;
    const lookAheadSq = lookAhead * lookAhead;
    let steerX = 0;
    let steerZ = 0;

    this.forEachNearbyNpc(npc.x, npc.z, npcs, (other) => {
      if (other === npc) return;
      if (Math.abs(other.floorY - npc.floorY) >= 1.2) return;

      const ox = other.x - npc.x;
      const oz = other.z - npc.z;
      const oDistSq = ox * ox + oz * oz;
      if (oDistSq < 1e-6 || oDistSq >= lookAheadSq) return;

      const fwdProj = ox * dirX + oz * dirZ;
      if (fwdProj < -0.15) return;

      const oDist = Math.sqrt(oDistSq);
      const rightProj = ox * rightX + oz * rightZ;
      const clearance = npc.radius + other.radius + 0.26;
      if (Math.abs(rightProj) < clearance) {
        const urgency = (lookAhead - oDist) / lookAhead;
        const side = rightProj > 0.22 ? -1 : 1;
        steerX += rightX * side * urgency * 1.55 - (ox / oDist) * urgency * 0.5;
        steerZ += rightZ * side * urgency * 1.55 - (oz / oDist) * urgency * 0.5;
      }
    });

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

    // Continuous elevation interpolation while climbing/descending Level 2 Grand Stairs (z = 4.10..5.82)
    if (npc.z >= 4.05 && npc.z <= 5.95 && Math.abs(npc.x) >= 5.15 && Math.abs(npc.x) <= 11.25) {
      if (wp.floorY > 1.5 || npc.floorY > 0.25) {
        const stairT = clamp((Math.abs(npc.x) - 5.2) / 6.0, 0, 1);
        const stairY = stairT * MEZZ_Y;
        npc.floorY = stairY;
        npc.targetFloorY = stairY;
      }
    }

    // Use cappedSpeed (not uncapped speedMag) so stride speed matches actual foot travel
    npc.walkCycle += cappedSpeed * dt * 4.4;
    const stride = Math.sin(npc.walkCycle);
    const liftL = Math.max(0, Math.cos(npc.walkCycle));
    const liftR = Math.max(0, -Math.cos(npc.walkCycle));

    pose.hipY = npc.rig.baseHipY + Math.abs(Math.cos(npc.walkCycle)) * 0.025 - 0.012;
    pose.hipRotY = stride * 0.08;
    pose.torsoX = 0.05;
    pose.torsoY = -stride * 0.08;

    pose.lHipX = -stride * 0.48;
    pose.lKneeX = 0.08 + liftL * 0.58;
    pose.rHipX = stride * 0.48;
    pose.rKneeX = 0.08 + liftR * 0.58;

    pose.lShoulderX = stride * 0.38;
    pose.lElbowX = -0.22 - Math.max(0, -stride) * 0.2;

    if (npc.hasDrink) {
      pose.rShoulderX = -0.42;
      pose.rShoulderZ = -0.1;
      pose.rElbowX = -1.05;
    } else {
      pose.rShoulderX = -stride * 0.38;
      pose.rElbowX = -0.22 - Math.max(0, stride) * 0.2;
    }
  }
}

export function buildClimbToMezzWaypoints(fromX: number, spot: MezzanineSpot): Waypoint[] {
  const useWest = spot.stairSide === 'west' || (spot.stairSide !== 'east' && fromX < 0);
  if (useWest) {
    return [
      { x: -4.4, z: 4.96, floorY: FLOOR_Y },
      { x: -5.2, z: 4.96, floorY: FLOOR_Y },
      { x: -11.2, z: 4.96, floorY: MEZZ_Y },
      { x: -12.2, z: 4.96, floorY: MEZZ_Y },
      { x: -12.2, z: 2.65, floorY: MEZZ_Y },
      ...(spot.z < 1.8 ? [{ x: -10.3, z: 2.55, floorY: MEZZ_Y }] : []),
      { x: spot.x, z: spot.z, floorY: MEZZ_Y },
    ];
  }
  return [
    { x: 4.4, z: 4.96, floorY: FLOOR_Y },
    { x: 5.2, z: 4.96, floorY: FLOOR_Y },
    { x: 11.2, z: 4.96, floorY: MEZZ_Y },
    { x: 12.2, z: 4.96, floorY: MEZZ_Y },
    { x: 12.2, z: 2.65, floorY: MEZZ_Y },
    ...(spot.z < 1.8 ? [{ x: 10.2, z: 2.55, floorY: MEZZ_Y }] : []),
    { x: spot.x, z: spot.z, floorY: MEZZ_Y },
  ];
}

export function buildDescendFromMezzWaypoints(
  spot: MezzanineSpot,
  destX: number,
  destZ: number,
  destFloorY: number
): Waypoint[] {
  if (spot.stairSide === 'west') {
    return [
      ...(spot.z < 1.8 ? [{ x: -10.3, z: 2.55, floorY: MEZZ_Y }] : []),
      { x: -12.2, z: 2.65, floorY: MEZZ_Y },
      { x: -12.2, z: 4.96, floorY: MEZZ_Y },
      { x: -11.2, z: 4.96, floorY: MEZZ_Y },
      { x: -5.2, z: 4.96, floorY: FLOOR_Y },
      { x: -4.2, z: 3.4, floorY: FLOOR_Y },
      { x: destX, z: destZ, floorY: destFloorY },
    ];
  }
  return [
    ...(spot.z < 1.8 ? [{ x: 10.2, z: 2.55, floorY: MEZZ_Y }] : []),
    { x: 12.2, z: 2.65, floorY: MEZZ_Y },
    { x: 12.2, z: 4.96, floorY: MEZZ_Y },
    { x: 11.2, z: 4.96, floorY: MEZZ_Y },
    { x: 5.2, z: 4.96, floorY: FLOOR_Y },
    { x: 4.2, z: 3.4, floorY: FLOOR_Y },
    { x: destX, z: destZ, floorY: destFloorY },
  ];
}
