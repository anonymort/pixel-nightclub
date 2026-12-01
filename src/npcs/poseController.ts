import * as THREE from 'three';
import { PLAYER_RADIUS } from '../config/layout';
import type { AudioReactiveState } from '../types';
import type { AvatarRig } from './avatarBuilder';
import type { NPCSpatialNavigation } from './navigation';
import {
  FLOOR_Y,
  clamp,
  startNpcWalk,
  type NPCAction,
  type NPCEntity,
  type NPCReactionState,
  type PoseTarget,
} from './types';

// Reusable module-level scratch pose (ZERO per-frame allocations)
export const scratchPose: PoseTarget = {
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

export function resetPose(baseHipY: number, pose: PoseTarget = scratchPose): void {
  pose.hipY = baseHipY;
  pose.hipRotY = 0;
  pose.hipRotZ = 0;
  pose.torsoX = 0;
  pose.torsoY = 0;
  pose.torsoZ = 0;
  pose.headX = 0;
  pose.headY = 0;
  pose.headZ = 0;
  pose.lShoulderX = 0;
  pose.lShoulderY = 0;
  pose.lShoulderZ = 0.08;
  pose.lElbowX = -0.15;
  pose.rShoulderX = 0;
  pose.rShoulderY = 0;
  pose.rShoulderZ = -0.08;
  pose.rElbowX = -0.15;
  pose.lHipX = 0;
  pose.lHipZ = 0.02;
  pose.lKneeX = 0;
  pose.rHipX = 0;
  pose.rHipZ = -0.02;
  pose.rKneeX = 0;
}

/**
 * Optimized damped pose interpolation: computes `alpha = 1 - Math.exp(-lambda * dt)`
 * ONCE per NPC instead of 23 redundant `Math.exp()` calls (~1,587 exp/frame saved).
 */
export function applyDampedPose(
  rig: AvatarRig,
  dt: number,
  lambda = 11,
  pose: PoseTarget = scratchPose
): void {
  const alpha = 1 - Math.exp(-lambda * dt);

  rig.hips.position.y += (pose.hipY - rig.hips.position.y) * alpha;
  rig.hips.rotation.y += (pose.hipRotY - rig.hips.rotation.y) * alpha;
  rig.hips.rotation.z += (pose.hipRotZ - rig.hips.rotation.z) * alpha;

  rig.torso.rotation.x += (pose.torsoX - rig.torso.rotation.x) * alpha;
  rig.torso.rotation.y += (pose.torsoY - rig.torso.rotation.y) * alpha;
  rig.torso.rotation.z += (pose.torsoZ - rig.torso.rotation.z) * alpha;

  rig.head.rotation.x += (pose.headX - rig.head.rotation.x) * alpha;
  rig.head.rotation.y += (pose.headY - rig.head.rotation.y) * alpha;
  rig.head.rotation.z += (pose.headZ - rig.head.rotation.z) * alpha;

  rig.leftShoulder.rotation.x += (pose.lShoulderX - rig.leftShoulder.rotation.x) * alpha;
  rig.leftShoulder.rotation.y += (pose.lShoulderY - rig.leftShoulder.rotation.y) * alpha;
  rig.leftShoulder.rotation.z += (pose.lShoulderZ - rig.leftShoulder.rotation.z) * alpha;
  rig.leftElbow.rotation.x += (pose.lElbowX - rig.leftElbow.rotation.x) * alpha;

  rig.rightShoulder.rotation.x += (pose.rShoulderX - rig.rightShoulder.rotation.x) * alpha;
  rig.rightShoulder.rotation.y += (pose.rShoulderY - rig.rightShoulder.rotation.y) * alpha;
  rig.rightShoulder.rotation.z += (pose.rShoulderZ - rig.rightShoulder.rotation.z) * alpha;
  rig.rightElbow.rotation.x += (pose.rElbowX - rig.rightElbow.rotation.x) * alpha;

  rig.leftHip.rotation.x += (pose.lHipX - rig.leftHip.rotation.x) * alpha;
  rig.leftHip.rotation.z += (pose.lHipZ - rig.leftHip.rotation.z) * alpha;
  rig.leftKnee.rotation.x += (pose.lKneeX - rig.leftKnee.rotation.x) * alpha;

  rig.rightHip.rotation.x += (pose.rHipX - rig.rightHip.rotation.x) * alpha;
  rig.rightHip.rotation.z += (pose.rHipZ - rig.rightHip.rotation.z) * alpha;
  rig.rightKnee.rotation.x += (pose.rKneeX - rig.rightKnee.rotation.x) * alpha;
}

export interface PoseStepContext {
  dt: number;
  audio: AudioReactiveState;
  elapsed: number;
  playerPos: THREE.Vector3;
  reactions: NPCReactionState;
  npcs: readonly NPCEntity[];
  navigation: NPCSpatialNavigation;
  spawnHeartBurst: (x: number, y: number, z: number, count?: number) => void;
  triggerCoatCheckAction: () => void;
}

export function stepPartnerDance(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, playerPos, spawnHeartBurst } = ctx;
  const pose = scratchPose;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  const barAngle = audio.barPhase * Math.PI * 2;
  const kick = Math.pow(Math.max(0, 1 - audio.beatPhase * 1.4), 2);

  npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
  pose.hipY = npc.rig.baseHipY - kick * 0.075;
  pose.hipRotY = Math.sin(barAngle) * 0.24;
  pose.hipRotZ = Math.sin(beatAngle * 0.5) * 0.1;
  pose.lHipX = -kick * 0.22;
  pose.lKneeX = kick * 0.44;
  pose.rHipX = -kick * 0.22;
  pose.rKneeX = kick * 0.44;

  pose.torsoY = -Math.sin(barAngle) * 0.22;
  pose.torsoZ = -Math.sin(beatAngle * 0.5) * 0.1;
  pose.headX = Math.sin(beatAngle) * 0.14;
  pose.headZ = Math.cos(barAngle) * 0.12;

  pose.lShoulderX = -1.05 + Math.sin(beatAngle) * 0.42;
  pose.lShoulderZ = 0.38 + Math.cos(barAngle) * 0.18;
  pose.lElbowX = -0.95 + Math.cos(beatAngle) * 0.25;
  pose.rShoulderX = -1.05 - Math.sin(beatAngle) * 0.42;
  pose.rShoulderZ = -0.38 - Math.cos(barAngle) * 0.18;
  pose.rElbowX = -0.95 - Math.cos(beatAngle) * 0.25;

  // Deterministic heart pulse timer (fixes per-frame Math.sin > 0.96 particle pool spam)
  if (npc.isRomanceable) {
    npc.heartPulseTimer -= dt;
    if (npc.heartPulseTimer <= 0) {
      npc.heartPulseTimer = 1.65;
      spawnHeartBurst(npc.x, npc.floorY, npc.z, 3);
    }
  }
}

export function stepBrawlFight(npc: NPCEntity, elapsed: number): void {
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const jab = Math.sin(t * 9.5);
  const shove = Math.max(0, Math.sin(t * 5.0));

  pose.hipY = npc.rig.baseHipY - 0.08;
  pose.lHipZ = 0.12;
  pose.rHipZ = -0.12;
  pose.lHipX = -0.22;
  pose.lKneeX = 0.36;
  pose.rHipX = 0.14;
  pose.rKneeX = 0.22;

  pose.torsoX = 0.18 + shove * 0.14;
  pose.torsoY = jab * 0.28;
  pose.headX = 0.08;
  pose.headY = -jab * 0.18;

  pose.lShoulderX = -1.25 - Math.max(0, jab) * 0.45;
  pose.lShoulderZ = 0.28;
  pose.lElbowX = -1.45 + Math.max(0, jab) * 0.75;
  pose.rShoulderX = -1.25 - Math.max(0, -jab) * 0.45;
  pose.rShoulderZ = -0.28;
  pose.rElbowX = -1.45 + Math.max(0, -jab) * 0.75;
}

export function stepPlayerArgue(
  npc: NPCEntity,
  elapsed: number,
  playerPos: THREE.Vector3
): void {
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);

  const jabPoint = Math.sin(t * 6.4);
  pose.hipY = npc.rig.baseHipY - 0.025;
  pose.lHipZ = 0.08;
  pose.rHipZ = -0.08;
  pose.torsoX = 0.12 + Math.max(0, jabPoint) * 0.06;
  pose.torsoY = -0.16 + jabPoint * 0.12;
  pose.headX = 0.04;
  pose.headY = Math.sin(t * 7.8) * 0.26;

  // Right arm pointing sharply at player, left arm gesturing exasperatedly
  pose.rShoulderX = -1.32 + jabPoint * 0.16;
  pose.rShoulderZ = -0.16;
  pose.rElbowX = -0.35 - Math.max(0, -jabPoint) * 0.35;

  pose.lShoulderX = -0.78 + Math.cos(t * 5.2) * 0.2;
  pose.lShoulderZ = 0.42;
  pose.lElbowX = -0.92;
}

export function stepPlayerBrawl(
  npc: NPCEntity,
  elapsed: number,
  playerPos: THREE.Vector3
): void {
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);

  // 1. Staggered hit reaction (zero-gore recoil)
  if (npc.hitReactTimer > 0) {
    const recoil = Math.min(1, npc.hitReactTimer / 0.32);
    pose.hipY = npc.rig.baseHipY - 0.05 * recoil;
    pose.lHipZ = 0.14;
    pose.rHipZ = -0.14;
    pose.torsoX = -0.26 * recoil;
    pose.torsoY = 0.24 * recoil;
    pose.headX = -0.32 * recoil;
    pose.headZ = 0.22 * recoil;
    pose.lShoulderX = -0.75;
    pose.lShoulderZ = 0.65 * recoil + 0.25;
    pose.lElbowX = -0.85;
    pose.rShoulderX = -0.65;
    pose.rShoulderZ = -0.65 * recoil - 0.25;
    pose.rElbowX = -0.85;
    return;
  }

  // 2. Visible 0.45s telegraphed wind-up pullback (clear cue to hold [Space]!)
  if (npc.combatWindupTimer > 0) {
    const windU = 1 - clamp(npc.combatWindupTimer / 0.45, 0, 1);
    pose.hipY = npc.rig.baseHipY - 0.1;
    pose.lHipZ = 0.14;
    pose.rHipZ = -0.14;
    pose.lHipX = -0.28;
    pose.lKneeX = 0.44;
    pose.rHipX = 0.18;
    pose.rKneeX = 0.28;

    pose.torsoX = 0.14;
    pose.torsoY = -0.58 * (0.5 + 0.5 * windU);
    pose.headY = 0.34;

    // Left guard fist up, right arm coiled far back for heavy haymaker telegraph!
    pose.lShoulderX = -1.25;
    pose.lShoulderZ = 0.18;
    pose.lElbowX = -1.45;

    pose.rShoulderX = -0.95 + 0.35 * windU;
    pose.rShoulderY = -0.55;
    pose.rShoulderZ = -0.92;
    pose.rElbowX = -1.35;
    return;
  }

  // 3. Punch snap follow-through!
  if (npc.combatSwingFollowTimer > 0) {
    pose.hipY = npc.rig.baseHipY - 0.08;
    pose.lHipZ = 0.14;
    pose.rHipZ = -0.14;
    pose.torsoX = 0.24;
    pose.torsoY = 0.52;
    pose.headY = -0.22;

    pose.lShoulderX = -0.95;
    pose.lShoulderZ = 0.35;
    pose.lElbowX = -1.55;

    pose.rShoulderX = -1.62;
    pose.rShoulderY = 0.25;
    pose.rShoulderZ = -0.12;
    pose.rElbowX = -0.14;
    return;
  }

  // 4. Active bobbing boxer guard stance
  const bob = Math.sin(t * 7.2);
  const weave = Math.cos(t * 3.6);
  pose.hipY = npc.rig.baseHipY - 0.09 + Math.abs(bob) * 0.025;
  pose.lHipZ = 0.12;
  pose.rHipZ = -0.12;
  pose.lHipX = -0.26;
  pose.lKneeX = 0.42;
  pose.rHipX = 0.14;
  pose.rKneeX = 0.26;

  pose.torsoX = 0.16;
  pose.torsoY = -0.18 + weave * 0.14;
  pose.torsoZ = weave * 0.08;
  pose.headX = 0.06;
  pose.headY = -weave * 0.1;

  pose.lShoulderX = -1.28 + bob * 0.08;
  pose.lShoulderY = -0.22;
  pose.lShoulderZ = 0.22;
  pose.lElbowX = -1.62;

  pose.rShoulderX = -1.22 - bob * 0.08;
  pose.rShoulderY = 0.26;
  pose.rShoulderZ = -0.22;
  pose.rElbowX = -1.66;
}

export function stepKoDazed(npc: NPCEntity, elapsed: number): void {
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;

  // Zero-gore comic slumped sitting pose under orbiting golden 3D stars!
  pose.hipY = 0.42;
  pose.hipRotY = 0;
  pose.hipRotZ = Math.sin(t * 1.8) * 0.06;

  // Legs stretched & splayed forward on the sidewalk
  pose.lHipX = -1.48;
  pose.lHipZ = 0.24;
  pose.lKneeX = 0.36;
  pose.rHipX = -1.42;
  pose.rHipZ = -0.24;
  pose.rKneeX = 0.42;

  // Torso slumped slightly backward, dizzy swaying head
  pose.torsoX = -0.24 + Math.sin(t * 2.1) * 0.05;
  pose.torsoZ = Math.cos(t * 1.9) * 0.08;
  pose.headX = 0.26 + Math.sin(t * 3.1) * 0.14;
  pose.headY = Math.cos(t * 2.6) * 0.36;
  pose.headZ = Math.sin(t * 2.6) * 0.24;

  // Hands propped loosely down on the pavement for balance
  pose.lShoulderX = 0.24;
  pose.lShoulderZ = 0.44;
  pose.lElbowX = -0.28;
  pose.rShoulderX = 0.22;
  pose.rShoulderZ = -0.44;
  pose.rElbowX = -0.32;
}

export function stepBouncerBreakup(npc: NPCEntity, elapsed: number): void {
  const pose = scratchPose;
  const wave = Math.sin(elapsed * 6.5);
  pose.hipY = npc.rig.baseHipY;
  pose.lHipZ = 0.1;
  pose.rHipZ = -0.1;
  pose.torsoX = 0.1;
  pose.headY = Math.sin(elapsed * 7.5) * 0.32;
  pose.lShoulderX = -1.35;
  pose.lShoulderZ = 0.22;
  pose.lElbowX = -0.35;
  pose.rShoulderX = -1.32;
  pose.rShoulderZ = -0.78 - wave * 0.22;
  pose.rElbowX = -0.25;
}

export function stepArcadePlay(npc: NPCEntity, elapsed: number): void {
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  pose.hipY = npc.rig.baseHipY - 0.03;
  pose.torsoX = 0.12;
  pose.headX = -0.05 + Math.sin(t * 2.4) * 0.06;
  pose.lShoulderX = -0.82 + Math.sin(t * 6.5) * 0.08;
  pose.lShoulderY = Math.cos(t * 5.2) * 0.14;
  pose.lElbowX = -1.05;
  pose.rShoulderX = -0.8 + Math.sin(t * 14.0) * 0.06;
  pose.rElbowX = -1.08 - Math.abs(Math.sin(t * 14.0)) * 0.14;
}

export function stepPauseState(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, elapsed, triggerCoatCheckAction } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;

  if (npc.action === 'coatcheck-pause') {
    npc.targetYaw = -Math.PI * 0.5;
    if (npc.pauseTriggerCoatCheck) {
      npc.pauseTriggerCoatCheck = false;
      triggerCoatCheckAction();
    }
    pose.hipY = npc.rig.baseHipY;
    pose.rShoulderX = -0.68;
    pose.rElbowX = -0.9;
    pose.lShoulderX = -0.58;
    pose.lElbowX = -0.85;
    pose.headX = Math.sin(t * 3.0) * 0.08;
  } else {
    npc.targetYaw = npc.zone === 'restrooms' ? 0 : Math.PI * 0.5;
    pose.hipY = npc.rig.baseHipY + Math.sin(t * 2.0) * 0.008;
    pose.headY = Math.sin(t * 1.6) * 0.28;
    pose.rShoulderX = -0.95;
    pose.rElbowX = -1.45 + Math.sin(t * 3.5) * 0.14;
  }

  npc.stateTimer -= dt;
  if (npc.stateTimer <= 0) {
    const nextWaypoints = npc.postPauseWaypoints;
    npc.postPauseWaypoints = [];
    npc.homeYaw = npc.postPauseYaw;
    npc.homeFloorY = npc.postPauseFloorY;
    npc.zone = npc.postPauseZone;
    startNpcWalk(npc, nextWaypoints, npc.postPauseAction);
  }
}

export function stepPedestrian(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, elapsed, playerPos, npcs, navigation } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  npc.stateTimer -= dt;

  if (npc.action === 'pedestrian-admire') {
    npc.targetYaw = Math.PI;
    pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.4) * 0.006;
    pose.headX = -0.22 + Math.sin(t * 1.2) * 0.05;
    pose.headY = Math.sin(t * 0.9) * 0.25;
    if (npc.hasPhone) {
      pose.lShoulderX = -0.58;
      pose.lElbowX = -1.2;
    }
    if (npc.stateTimer <= 0) {
      npc.action = 'pedestrian-walk';
      npc.stateTimer = 9.0 + Math.abs(Math.sin(t * 2.1)) * 6.0;
    }
    return;
  }

  if (npc.stateTimer <= 0 && npc.pedLaneZ < 20 && Math.abs(npc.x) < 4.2) {
    npc.action = 'pedestrian-admire';
    npc.stateTimer = 2.4 + Math.abs(Math.cos(t)) * 1.4;
    return;
  }

  let vx = npc.pedDir * npc.walkSpeed;
  let vz = (npc.pedLaneZ - npc.z) * 1.4;

  const dirX = npc.pedDir;
  const lookAhead = 1.35;
  const lookAheadSq = lookAhead * lookAhead;

  navigation.forEachNearbyNpc(npc.x, npc.z, npcs, (other) => {
    if (other === npc || Math.abs(other.floorY - npc.floorY) >= 1.1) return;
    const ox = other.x - npc.x;
    const oz = other.z - npc.z;
    const dSq = ox * ox + oz * oz;
    if (dSq < 1e-6 || dSq >= lookAheadSq) return;
    if (ox * dirX < -0.1) return;
    if (Math.abs(oz) < npc.radius + other.radius + 0.24) {
      const d = Math.sqrt(dSq);
      const urg = (lookAhead - d) / lookAhead;
      const sideZ = oz >= 0 ? -1 : 1;
      vz += sideZ * urg * 1.25;
    }
  });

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

  npc.walkCycle += capped * dt * 4.3;
  const stride = Math.sin(npc.walkCycle);
  const liftL = Math.max(0, Math.cos(npc.walkCycle));
  const liftR = Math.max(0, -Math.cos(npc.walkCycle));
  pose.hipY = npc.rig.baseHipY + Math.abs(Math.cos(npc.walkCycle)) * 0.022 - 0.01;
  pose.hipRotY = stride * 0.07;
  pose.torsoY = -stride * 0.07;
  pose.lHipX = -stride * 0.44;
  pose.lKneeX = 0.07 + liftL * 0.52;
  pose.rHipX = stride * 0.44;
  pose.rKneeX = 0.07 + liftR * 0.52;

  if (npc.hasPhone) {
    pose.lShoulderX = -0.56;
    pose.lElbowX = -1.2;
    pose.headX = 0.24;
  } else {
    pose.lShoulderX = stride * 0.34;
    pose.lElbowX = -0.22;
  }
  pose.rShoulderX = -stride * 0.34;
  pose.rElbowX = -0.22;
}

export function stepCoatCheckAttendant(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, elapsed, playerPos } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.4) * 0.007;

  if (npc.action === 'coatcheck-hang') {
    npc.stateTimer -= dt;
    if (npc.stateTimer > 1.7) {
      npc.targetYaw = Math.PI * 0.14;
      const reach = Math.sin(elapsed * 4.8) * 0.1;
      pose.lShoulderX = -0.95 + reach;
      pose.lElbowX = -0.65;
      pose.rShoulderX = -1.05 - reach;
      pose.rElbowX = -0.58;
      pose.headX = -0.06;
      pose.headY = 0.25;
    } else {
      npc.targetYaw = Math.PI * 0.5;
      pose.headX = Math.sin(elapsed * 4.5) * 0.1;
      pose.headY = 0;
      pose.rShoulderX = -0.72;
      pose.rElbowX = -0.68;
      pose.lShoulderX = -0.45;
      pose.lElbowX = -0.85;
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
  const playerFootY = Math.max(0, playerPos.y - 1.68);
  const sameFloor = Math.abs(playerFootY - npc.floorY) < 1.15;

  // Separate room-specific tracking bounds for Elena (Vestibule) vs Devon (Restrooms)!
  const inRoomBounds =
    npc.role === 'restroom-attendant'
      ? playerPos.x < -13.8 && playerPos.z < -6.8
      : playerPos.z > 5.8 && playerPos.z < 10.2 && Math.abs(playerPos.x) < 4.5;

  if (dist < 4.5 && sameFloor && inRoomBounds) {
    let rel = Math.atan2(dx, dz) - npc.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    pose.headY = clamp(rel, -0.75, 0.75);
  } else {
    pose.headY = Math.sin(t * 0.65) * 0.3;
  }

  if (npc.chatReactTimer > 0) {
    pose.rShoulderX = -0.82 + Math.sin(elapsed * 4.6) * 0.16;
    pose.rElbowX = -0.85;
    pose.lShoulderX = -0.45;
    pose.lElbowX = -0.9;
  } else {
    pose.lShoulderX = -0.42;
    pose.lElbowX = -0.95;
    pose.rShoulderX = -0.42;
    pose.rElbowX = -0.95;
  }
}

export function stepSkyBartender(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed, playerPos, reactions } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.015;
  pose.headX = Math.sin(beatAngle) * 0.09;

  const dx = playerPos.x - npc.x;
  const dz = playerPos.z - npc.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  if (dist < 5.0 && playerPos.y > 3.5) {
    let rel = Math.atan2(dx, dz) - npc.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    pose.headY = clamp(rel, -0.7, 0.7);
  } else {
    pose.headY = Math.sin(t * 0.55) * 0.28;
  }

  // Dedicated Sky Bar drink serving animation for Chloe on Level 2
  if (npc.action === 'sky-bartender-serve') {
    npc.stateTimer -= dt;
    pose.torsoX = 0.15;
    pose.headX = 0.02 + Math.sin(t * 4.2) * 0.08;
    pose.rShoulderX = -1.24 + Math.sin(t * 3.0) * 0.08;
    pose.rShoulderZ = -0.1;
    pose.rElbowX = -0.48;
    pose.lShoulderX = -0.42;
    pose.lElbowX = -0.78;
    if (npc.stateTimer <= 0) {
      npc.action = 'sky-bartender-work';
    }
    return;
  }

  if (reactions.hypeBurstTimer > 0 || reactions.dropJumpTimer > 0 || npc.chatReactTimer > 0) {
    pose.rShoulderX = -1.35 + Math.sin(beatAngle) * 0.14;
    pose.rElbowX = -0.65;
    pose.lShoulderX = -0.62 + Math.sin(t * 4.0) * 0.18;
    pose.lElbowX = -0.92;
  } else {
    pose.rShoulderX = -0.65 + Math.sin(t * 1.4) * 0.14;
    pose.rElbowX = -1.15;
    pose.lShoulderX = -0.72 + Math.cos(t * 2.6) * 0.16;
    pose.lShoulderY = Math.sin(t * 2.6) * 0.25;
    pose.lElbowX = -0.82;
  }
}

export function stepMezzanineGuest(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed, reactions } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  const barAngle = audio.barPhase * Math.PI * 2;
  npc.sipTimer -= dt;
  if (npc.sipTimer < -1.5) {
    npc.sipTimer = 5.2 + Math.abs(Math.sin(t * 1.2)) * 4.8;
  }

  const dropJump = reactions.dropJumpTimer > 0;
  const buildup = audio.section === 'buildup';
  const cheering = audio.isDrop || reactions.hypeBurstTimer > 0 || dropJump;
  const sipping = !cheering && !buildup && npc.hasDrink && npc.sipTimer < 0;

  const jumpOffset = dropJump ? Math.sin(Math.min(1, reactions.dropJumpTimer / 0.85) * Math.PI) * 0.08 : 0;
  pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.022 + jumpOffset;
  pose.hipRotZ = Math.sin(barAngle + npc.phaseOffset) * 0.06;
  pose.torsoX = cheering ? 0.06 : 0.1;
  pose.headX = (cheering ? -0.04 : 0.12) + Math.sin(beatAngle) * 0.12;
  pose.headY = Math.sin(t * 0.55) * 0.26;

  if (cheering) {
    const pump = Math.sin(beatAngle) * 0.22;
    pose.rShoulderX = -2.15 + pump;
    pose.rShoulderZ = -0.24;
    pose.rElbowX = -0.45;
    pose.lShoulderX = -2.05 - pump;
    pose.lShoulderZ = 0.28;
    pose.lElbowX = -0.5;
    return;
  }

  if (buildup) {
    const lift = -0.9 - audio.buildupProgress * 1.4;
    const clap = Math.sin(beatAngle * 2.0) * 0.18;
    pose.lShoulderX = lift + clap;
    pose.lShoulderZ = 0.24;
    pose.lElbowX = -0.65;
    pose.rShoulderX = lift - clap;
    pose.rShoulderZ = -0.24;
    pose.rElbowX = -0.65;
    return;
  }

  pose.lShoulderX = -0.48 + Math.sin(barAngle) * 0.14;
  pose.lShoulderZ = 0.16;
  pose.lElbowX = -0.95;

  if (sipping) {
    pose.rShoulderX = -0.96;
    pose.rShoulderY = 0.22;
    pose.rElbowX = -1.66;
    pose.headX = -0.08;
  } else {
    pose.rShoulderX = -0.52 + Math.sin(beatAngle) * 0.06;
    pose.rShoulderZ = -0.14;
    pose.rElbowX = -1.18;
  }
}

export function stepHostess(npc: NPCEntity, ctx: PoseStepContext): void {
  const { audio, elapsed, playerPos } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.015;
  pose.hipRotZ = Math.sin(t * 1.0) * 0.045;
  pose.torsoZ = -Math.sin(t * 1.0) * 0.03;

  pose.lShoulderX = -0.62;
  pose.lShoulderY = -0.26;
  pose.lShoulderZ = 0.16;
  pose.lElbowX = -1.24;

  const dx = playerPos.x - npc.x;
  const dz = playerPos.z - npc.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const playerFootY = Math.max(0, playerPos.y - 1.68);
  const sameFloor = Math.abs(playerFootY - npc.floorY) < 1.2;

  if (npc.chatReactTimer > 0 || (sameFloor && dist < 5.5 && playerPos.z < 6.5)) {
    npc.targetYaw = Math.atan2(dx, dz);
    pose.headX = Math.sin(beatAngle) * 0.08;
    const wave = Math.sin(elapsed * 4.5);
    pose.rShoulderX = -0.88 + wave * 0.16;
    pose.rShoulderZ = -0.28;
    pose.rElbowX = -0.82 + Math.cos(elapsed * 4.5) * 0.22;
  } else {
    npc.targetYaw = npc.homeYaw;
    pose.headY = Math.sin(t * 0.7) * 0.35;
    pose.headX = 0.08 + Math.sin(beatAngle) * 0.08;
    pose.rShoulderX = -0.42;
    pose.rShoulderY = 0.25;
    pose.rElbowX = -1.12 + Math.sin(t * 3.0) * 0.08;
  }
}

export function stepPaparazzi(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, elapsed, playerPos, reactions } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;

  const dx = playerPos.x - npc.x;
  const dz = playerPos.z - npc.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const playerFootY = Math.max(0, playerPos.y - 1.68);
  const trackingPlayer = playerFootY < 1.5 && playerPos.z > 9.6 && dist < 11.5;

  if (trackingPlayer) {
    npc.targetYaw = Math.atan2(dx, dz);
  } else {
    npc.targetYaw = npc.homeYaw + Math.sin(t * 0.55) * 0.28;
  }

  npc.ambientFlashTimer -= dt;
  if (npc.ambientFlashTimer <= 0) {
    npc.ambientFlashTimer = 6.0 + Math.abs(Math.sin(t * 1.9)) * 5.0;
    if (playerPos.z > 9.5) {
      npc.flashPulse = Math.max(npc.flashPulse, 0.72);
    }
  }

  if (npc.flashPulse > 0) {
    npc.flashPulse = Math.max(0, npc.flashPulse - dt * 5.5);
  }
  const flashCurve = npc.flashPulse * npc.flashPulse;
  if (npc.rig.cameraFlashMat) {
    // Crisp high-bloom emissive xenon burst (no scene-wide PointLight overhead!)
    npc.rig.cameraFlashMat.emissiveIntensity = 0.15 + flashCurve * 24.0;
  }

  const shootingHard = reactions.paparazziBurstTimer > 0 || (trackingPlayer && dist < 5.5);
  const crouch = shootingHard
    ? 0.24 + Math.sin(t * 3.8) * 0.05
    : 0.1 + Math.sin(t * 1.1) * 0.08;

  pose.hipY = npc.rig.baseHipY - crouch * 0.24;
  pose.lHipX = -crouch * 0.75;
  pose.lKneeX = crouch * 1.4;
  pose.rHipX = -crouch * 0.65;
  pose.rKneeX = crouch * 1.25;
  pose.lHipZ = 0.09;
  pose.rHipZ = -0.09;

  pose.torsoX = 0.16 + crouch * 0.18;
  pose.torsoZ = Math.sin(t * 1.5) * 0.09;
  pose.headX = -0.06;
  pose.headZ = -0.1 + Math.sin(t * 1.5) * 0.08;

  const aimLift = shootingHard ? -1.16 : -0.96 + Math.sin(t * 1.4) * 0.1;
  pose.rShoulderX = aimLift;
  pose.rShoulderY = 0.24;
  pose.rShoulderZ = -0.22;
  pose.rElbowX = -1.52;

  pose.lShoulderX = aimLift + 0.08;
  pose.lShoulderY = -0.38;
  pose.lShoulderZ = 0.2;
  pose.lElbowX = -1.48;
}

export function stepBackstageArtist(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed, playerPos } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  npc.sipTimer -= dt;
  if (npc.sipTimer < -1.5) {
    npc.sipTimer = 5.5 + Math.abs(Math.sin(t)) * 5.0;
  }
  const sipping = npc.sipTimer < 0 && npc.chatReactTimer <= 0;

  pose.hipY = 0.5;
  pose.lHipX = -1.46;
  pose.lKneeX = 1.48;
  pose.rHipX = -1.4;
  pose.rKneeX = 1.42;
  pose.lHipZ = 0.1;
  pose.rHipZ = -0.1;
  pose.torsoX = -0.08;

  const dx = playerPos.x - npc.x;
  const dz = playerPos.z - npc.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const playerFootY = Math.max(0, playerPos.y - 1.68);
  if (dist < 6.0 && playerPos.x > 14.0 && Math.abs(playerFootY - npc.floorY) < 1.2) {
    let rel = Math.atan2(dx, dz) - npc.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    pose.headY = clamp(rel, -0.75, 0.75);
  } else {
    pose.headY = Math.sin(t * 0.6) * 0.25;
  }
  pose.headX = Math.sin(beatAngle) * 0.12;

  if (npc.chatReactTimer > 0) {
    pose.lShoulderX = -0.9 + Math.sin(elapsed * 5.2) * 0.22;
    pose.lShoulderZ = 0.34;
    pose.lElbowX = -1.05 + Math.cos(elapsed * 5.2) * 0.25;
    pose.rShoulderX = -0.58;
    pose.rElbowX = -1.2;
  } else {
    pose.lShoulderX = -0.35;
    pose.lShoulderZ = 0.22;
    pose.lElbowX = -0.78;
    if (sipping) {
      pose.rShoulderX = -0.96;
      pose.rShoulderY = 0.24;
      pose.rElbowX = -1.66;
      pose.headX = -0.1;
    } else {
      pose.rShoulderX = -0.46;
      pose.rShoulderZ = -0.14;
      pose.rElbowX = -1.18;
    }
  }
}

export function stepStageTech(npc: NPCEntity, ctx: PoseStepContext): void {
  const { elapsed, playerPos } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.3) * 0.006;
  pose.lHipZ = 0.05;
  pose.rHipZ = -0.05;

  pose.lShoulderX = -0.62;
  pose.lShoulderY = -0.22;
  pose.lShoulderZ = 0.14;
  pose.lElbowX = -1.18;

  const dx = playerPos.x - npc.x;
  const dz = playerPos.z - npc.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const playerFootY = Math.max(0, playerPos.y - 1.68);

  if (
    npc.chatReactTimer > 0 ||
    (dist < 4.5 && playerPos.x > 14.0 && Math.abs(playerFootY - npc.floorY) < 1.2)
  ) {
    npc.targetYaw = Math.atan2(dx, dz);
    pose.headX = Math.sin(elapsed * 3.8) * 0.08;
    pose.rShoulderX = -0.72 + Math.sin(elapsed * 4.4) * 0.18;
    pose.rShoulderZ = -0.24;
    pose.rElbowX = -0.95 + Math.cos(elapsed * 4.4) * 0.2;
  } else {
    npc.targetYaw = npc.homeYaw;
    pose.headX = 0.28 + Math.sin(t * 1.1) * 0.06;
    pose.headY = 0.16;
    pose.rShoulderX = -0.56 + Math.sin(t * 3.2) * 0.07;
    pose.rShoulderY = 0.34;
    pose.rElbowX = -1.25 + Math.cos(t * 4.5) * 0.1;
  }
}

export function stepRestroomGuest(npc: NPCEntity, ctx: PoseStepContext): void {
  const { audio, elapsed, playerPos } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.015;
  pose.hipRotZ = Math.sin(t * 1.1) * 0.06;

  if (npc.chatReactTimer > 0) {
    npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
    pose.headX = Math.sin(elapsed * 3.5) * 0.08;
    pose.rShoulderX = -0.75 + Math.sin(elapsed * 4.5) * 0.2;
    pose.rShoulderZ = -0.24;
    pose.rElbowX = -1.0 + Math.cos(elapsed * 4.5) * 0.22;
    pose.lShoulderX = -0.28;
    pose.lElbowX = -0.65;
  } else {
    npc.targetYaw = npc.homeYaw;
    pose.headY = Math.sin(t * 0.9) * 0.32;
    pose.headZ = Math.cos(t * 0.9) * 0.09;

    const adjustingHair = Math.sin(t * 0.65) > 0;
    if (adjustingHair) {
      pose.rShoulderX = -1.35;
      pose.rShoulderZ = -0.42;
      pose.rElbowX = -1.78 + Math.sin(t * 3.4) * 0.12;
      pose.lShoulderX = -0.4;
      pose.lElbowX = -0.9;
    } else {
      pose.lShoulderX = -1.18;
      pose.lShoulderZ = 0.28;
      pose.lElbowX = -1.72;
      pose.rShoulderX = -0.24;
      pose.rShoulderZ = -0.26;
      pose.rElbowX = -0.95;
    }
  }
}

export function stepBouncer(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed, playerPos, reactions } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const isEntrance = npc.role === 'bouncer-entrance';
  const beatPulse = Math.sin(audio.beatPhase * Math.PI * 2);

  pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.4) * 0.008;
  pose.hipRotZ = Math.sin(t * 0.7) * 0.02;
  pose.torsoZ = -Math.sin(t * 0.7) * 0.015;
  pose.lHipZ = 0.06;
  pose.rHipZ = -0.06;

  const dx = playerPos.x - npc.x;
  const dz = playerPos.z - npc.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const playerFootY = Math.max(0, playerPos.y - 1.68);
  const sameFloor = Math.abs(playerFootY - npc.floorY) < 1.35;
  const vigilant = reactions.currentIntoxication >= 0.55;
  const trackRange = vigilant ? (isEntrance ? 11.5 : 9.5) : isEntrance ? 7.5 : 5.5;

  if (sameFloor && dist < trackRange) {
    const worldAngle = Math.atan2(dx, dz);
    let relAngle = worldAngle - npc.yaw;
    while (relAngle > Math.PI) relAngle -= Math.PI * 2;
    while (relAngle < -Math.PI) relAngle += Math.PI * 2;
    pose.headY = clamp(relAngle, -0.88, 0.88);
    pose.headX = clamp((npc.floorY + 1.65 - playerPos.y) * 0.15, -0.2, 0.2) + (vigilant ? 0.06 : 0);
    if (vigilant) {
      pose.torsoY = clamp(relAngle * 0.35, -0.32, 0.32);
    }
  } else {
    pose.headY = Math.sin(t * 0.55) * 0.42;
    pose.headX = isEntrance ? 0.02 : beatPulse * 0.04;
  }

  if (npc.action === 'bouncer-wave') {
    npc.stateTimer -= dt;
    const wavePhase = Math.sin(elapsed * 5.2);
    pose.headX += Math.sin(elapsed * 4.5) * 0.12 + 0.05;
    pose.torsoY = isEntrance ? -0.18 : 0.18;

    pose.lShoulderX = -0.15;
    pose.lShoulderZ = 0.14;
    pose.lElbowX = -0.35;

    pose.rShoulderX = -0.95 + wavePhase * 0.15;
    pose.rShoulderY = isEntrance ? 0.45 + wavePhase * 0.25 : -0.35 + wavePhase * 0.2;
    pose.rShoulderZ = -0.28;
    pose.rElbowX = -0.65 + wavePhase * 0.25;

    if (npc.stateTimer <= 0) {
      npc.action = 'bouncer-idle';
    }
  } else {
    pose.lShoulderX = -0.58;
    pose.lShoulderY = -0.45;
    pose.lShoulderZ = -0.14;
    pose.lElbowX = -1.42;

    pose.rShoulderX = -0.62;
    pose.rShoulderY = 0.48;
    pose.rShoulderZ = 0.14;
    pose.rElbowX = -1.48;
  }
}

export function stepDJ(npc: NPCEntity, ctx: PoseStepContext): void {
  const { audio, elapsed, reactions } = ctx;
  const pose = scratchPose;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  const barAngle = audio.barPhase * Math.PI * 2;
  const kick = Math.pow(Math.max(0, 1 - audio.beatPhase * 1.4), 2);
  const isRubyDj = npc.role === 'ruby-dj';
  const rubyScratchHype = isRubyDj && reactions.rubyScratchTimer > 0;
  const hype =
    audio.isDrop ||
    reactions.djTrackReactTimer > 0 ||
    reactions.hypeBurstTimer > 0 ||
    reactions.dropJumpTimer > 0 ||
    rubyScratchHype ||
    npc.chatReactTimer > 0;

  pose.hipY = npc.rig.baseHipY - kick * (0.045 + audio.bass * 0.035);
  pose.lHipX = -kick * 0.14;
  pose.lKneeX = kick * 0.28;
  pose.rHipX = -kick * 0.14;
  pose.rKneeX = kick * 0.28;
  pose.lHipZ = 0.07;
  pose.rHipZ = -0.07;

  pose.torsoX = hype ? 0.05 : 0.16 + kick * 0.05;
  pose.torsoY = Math.sin(barAngle) * 0.18;
  pose.torsoZ = Math.sin(beatAngle * 0.5) * 0.07;

  pose.headX = (hype ? -0.1 : 0.12) + Math.sin(beatAngle) * 0.18;
  pose.headY = Math.sin(barAngle * 0.5) * 0.28;
  pose.headZ = Math.cos(beatAngle * 0.5) * 0.1;

  if (hype) {
    const pump = Math.sin(beatAngle) * 0.24;
    pose.lShoulderX = -2.65 + pump;
    pose.lShoulderZ = 0.32;
    pose.lElbowX = -0.35 + Math.max(0, pump) * 0.4;

    if (
      Math.sin(barAngle * 0.5) > -0.2 ||
      reactions.djTrackReactTimer > 0 ||
      reactions.hypeBurstTimer > 0 ||
      rubyScratchHype
    ) {
      pose.rShoulderX = -2.62 - pump;
      pose.rShoulderZ = -0.32;
      pose.rElbowX = -0.38;
    } else {
      pose.rShoulderX = -0.78;
      pose.rShoulderY = 0.18;
      pose.rElbowX = -0.95 + Math.sin(elapsed * 8) * 0.1;
    }
  } else if (audio.section === 'buildup') {
    // One hand cranking filter knob, other hand hyping crowd upward on buildup!
    const lift = -1.4 - audio.buildupProgress * 1.1;
    pose.lShoulderX = lift + Math.sin(beatAngle * 2.0) * 0.2;
    pose.lShoulderZ = 0.32;
    pose.lElbowX = -0.45;
    pose.rShoulderX = -0.82;
    pose.rShoulderY = 0.22 + Math.sin(elapsed * 6.0) * 0.14;
    pose.rElbowX = -0.92;
  } else {
    const cueing = Math.sin(elapsed * 0.45) > 0.55;
    if (cueing) {
      pose.lShoulderX = -1.25;
      pose.lShoulderY = -0.3;
      pose.lShoulderZ = 0.45;
      pose.lElbowX = -1.85;
    } else {
      pose.lShoulderX = -0.78 + Math.sin(elapsed * 3.2) * 0.12;
      pose.lShoulderY = -0.12 + Math.cos(elapsed * 2.4) * 0.18;
      pose.lShoulderZ = 0.12;
      pose.lElbowX = -0.85 + Math.sin(elapsed * 6.4) * 0.1;
    }

    pose.rShoulderX = -0.82 + Math.cos(elapsed * 4.1) * 0.1;
    pose.rShoulderY = 0.22 + Math.sin(elapsed * 3.0) * 0.16;
    pose.rShoulderZ = -0.1;
    pose.rElbowX = -0.92 + Math.sin(elapsed * 7.2) * 0.12;
  }
}

export function stepBartender(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  npc.stateTimer -= dt;

  const nod = Math.sin(audio.beatPhase * Math.PI * 2) * 0.05;
  pose.headX = 0.08 + nod;

  if (npc.chatReactTimer > 0 && npc.action !== 'bartender-serve') {
    npc.targetYaw = Math.PI / 2;
    pose.torsoX = 0.1;
    pose.headX = Math.sin(elapsed * 4.2) * 0.1;
    pose.lShoulderX = -0.85 + Math.sin(elapsed * 5.0) * 0.18;
    pose.lShoulderZ = 0.25;
    pose.lElbowX = -0.8;
    pose.rShoulderX = -0.5;
    pose.rElbowX = -0.9;
    return;
  }

  if (npc.action === 'bartender-serve') {
    npc.targetYaw = Math.PI / 2;
    pose.torsoX = 0.16;
    pose.headX = 0.02 + Math.sin(t * 4) * 0.08;
    pose.rShoulderX = -1.12;
    pose.rShoulderZ = -0.08;
    pose.rElbowX = -0.45;
    pose.lShoulderX = -0.35;
    pose.lElbowX = -0.65;

    if (npc.stateTimer <= 0) {
      npc.rig.setDrinkVisible(false);
      npc.hasDrink = false;
      npc.action = 'bartender-patrol';
      npc.stateTimer = 2.0;
    }
    return;
  }

  if (npc.rig.shakerGroup && npc.action !== 'bartender-flair') {
    npc.rig.shakerGroup.position.set(0, -0.27, 0.035);
    npc.rig.shakerGroup.rotation.set(Math.PI * 0.32, 0, 0);
  }

  if (npc.action === 'bartender-flair') {
    npc.rig.setShakerVisible(true);
    npc.rig.setDrinkVisible(false);

    const cycle = (t * 0.75) % 1.0;
    const inAir = cycle > 0.22 && cycle < 0.82;
    const airU = inAir ? (cycle - 0.22) / 0.6 : 0;
    const arcHeight = inAir ? 4 * airU * (1 - airU) * 0.58 : 0;

    if (npc.rig.shakerGroup) {
      npc.rig.shakerGroup.position.set(0, -0.27 + arcHeight, 0.035 + arcHeight * 0.16);
      npc.rig.shakerGroup.rotation.set(Math.PI * 0.32 + airU * Math.PI * 4.0, 0, airU * Math.PI * 1.2);
    }

    pose.torsoX = inAir ? -0.06 : 0.1;
    pose.headX = inAir ? -0.28 * Math.sin(airU * Math.PI) : 0.08;
    pose.rShoulderX = inAir ? -1.42 : -0.78;
    pose.rShoulderZ = -0.24;
    pose.rElbowX = inAir ? -0.62 : -1.25;
    pose.lShoulderX = -0.62 + Math.sin(t * 4.5) * 0.18;
    pose.lShoulderZ = 0.24;
    pose.lElbowX = -1.05;
  } else if (npc.action === 'bartender-shake') {
    npc.rig.setShakerVisible(true);
    npc.rig.setDrinkVisible(false);
    const shake = Math.sin(t * 17.5);
    pose.torsoX = 0.06;
    pose.torsoY = -0.12 + shake * 0.05;
    pose.headY = 0.1;

    pose.rShoulderX = -1.25 + shake * 0.26;
    pose.rShoulderY = 0.32;
    pose.rShoulderZ = -0.22;
    pose.rElbowX = -1.45 - shake * 0.22;

    pose.lShoulderX = -1.2 + shake * 0.26;
    pose.lShoulderY = -0.42;
    pose.lShoulderZ = 0.2;
    pose.lElbowX = -1.4 - shake * 0.22;
  } else if (npc.action === 'bartender-wipe') {
    npc.rig.setShakerVisible(false);
    npc.rig.setDrinkVisible(false);
    pose.torsoX = 0.18;
    pose.rShoulderX = -0.82 + Math.sin(t * 4.2) * 0.14;
    pose.rShoulderY = Math.cos(t * 4.2) * 0.34;
    pose.rElbowX = -0.68;
    pose.lShoulderX = -0.52;
    pose.lElbowX = -0.8;
  } else if (npc.action === 'bartender-pour') {
    npc.rig.setShakerVisible(true);
    npc.rig.setDrinkVisible(false);
    pose.torsoX = 0.12;
    pose.rShoulderX = -1.05;
    pose.rShoulderZ = -0.35;
    pose.rElbowX = -1.1;
    pose.lShoulderX = -0.65;
    pose.lElbowX = -1.0;
  } else {
    // Handle 'bartender-patrol' cleanly so bartenders never freeze in neutral A-pose after serving!
    npc.rig.setShakerVisible(false);
    npc.rig.setDrinkVisible(false);
    npc.targetYaw = Math.PI / 2;
    pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.8) * 0.008;
    pose.torsoX = 0.08;
    pose.headY = Math.sin(t * 1.1) * 0.32;
    pose.lShoulderX = -0.45 + Math.sin(t * 1.6) * 0.06;
    pose.lShoulderZ = 0.14;
    pose.lElbowX = -0.88;
    pose.rShoulderX = -0.45 - Math.sin(t * 1.6) * 0.06;
    pose.rShoulderZ = -0.14;
    pose.rElbowX = -0.88;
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
    npc.stateTimer = 3.2 + Math.abs(Math.cos(t)) * 2.8;
    startNpcWalk(npc, [{ x: -10.8, z: nextZ, floorY: FLOOR_Y }], nextTask);
  }
}

export function stepQueueWait(npc: NPCEntity, elapsed: number): void {
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;

  if (npc.crowdReactTimer > 0) {
    npc.targetYaw = Math.atan2(npc.crowdReactX - npc.x, npc.crowdReactZ - npc.z);
    const gasp = Math.sin(elapsed * 7.5 + npc.phaseOffset);
    pose.hipY = npc.rig.baseHipY - 0.03;
    pose.headX = -0.06;
    pose.lShoulderX = -2.1 + gasp * 0.2;
    pose.lShoulderZ = 0.36;
    pose.lElbowX = -0.65;
    pose.rShoulderX = -2.05 - gasp * 0.2;
    pose.rShoulderZ = -0.36;
    pose.rElbowX = -0.65;
    return;
  }

  pose.hipY = npc.rig.baseHipY + Math.sin(t * 1.6) * 0.008;
  pose.hipRotZ = Math.sin(t * 0.8) * 0.03;
  pose.torsoZ = -Math.sin(t * 0.8) * 0.025;

  if (npc.hasPhone) {
    npc.rig.setPhoneVisible(true);
    pose.headX = 0.34 + Math.sin(t * 1.4) * 0.04;
    pose.headY = 0.14;
    pose.lShoulderX = -0.58;
    pose.lShoulderY = -0.22;
    pose.lElbowX = -1.25;
    pose.rShoulderX = -0.45;
    pose.rShoulderY = 0.28;
    pose.rElbowX = -1.15 + Math.sin(t * 4.5) * 0.08;
  } else {
    const chatting = Math.sin(t * 0.65) > 0;
    pose.headY = chatting ? -0.35 + Math.sin(t * 2.3) * 0.12 : 0.18 + Math.sin(t * 0.9) * 0.15;
    pose.headX = Math.sin(t * 2.8) * 0.08;

    if (chatting) {
      pose.rShoulderX = -0.52 + Math.sin(t * 3.4) * 0.14;
      pose.rShoulderZ = -0.18;
      pose.rElbowX = -1.05 + Math.cos(t * 3.4) * 0.2;
    } else {
      pose.rShoulderX = -0.12;
      pose.rElbowX = -0.32;
    }
    pose.lShoulderX = -0.14;
    pose.lElbowX = -0.28;
  }
}

export function stepDancing(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed, playerPos, reactions } = ctx;
  const pose = scratchPose;
  const phase = (audio.beatPhase + npc.phaseOffset) % 1;
  const barPhase = (audio.barPhase + npc.phaseOffset * 0.25) % 1;
  const beatAngle = phase * Math.PI * 2;
  const barAngle = barPhase * Math.PI * 2;
  const kick = Math.pow(Math.max(0, 1 - phase * 1.5), 2);

  if (npc.chatReactTimer > 0) {
    npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
    pose.hipY = npc.rig.baseHipY - kick * 0.04;
    pose.headX = Math.sin(beatAngle) * 0.14;
    pose.lShoulderX = -2.2 + Math.sin(elapsed * 7.5) * 0.24;
    pose.lShoulderZ = 0.42;
    pose.lElbowX = -0.55;
    pose.rShoulderX = -0.5;
    pose.rElbowX = -1.1;
    return;
  }

  // Crowd reacts to nearby player brawl (turn toward commotion & cheer/gasp!)
  if (npc.crowdReactTimer > 0) {
    npc.targetYaw = Math.atan2(npc.crowdReactX - npc.x, npc.crowdReactZ - npc.z);
    const cheer = Math.sin(elapsed * 8.5 + npc.phaseOffset);
    pose.hipY = npc.rig.baseHipY - 0.04 + Math.max(0, cheer) * 0.04;
    pose.torsoX = -0.05;
    pose.headX = -0.08 + cheer * 0.12;
    pose.lShoulderX = -2.35 + cheer * 0.24;
    pose.lShoulderZ = 0.38;
    pose.lElbowX = -0.55;
    pose.rShoulderX = -2.35 - cheer * 0.24;
    pose.rShoulderZ = -0.38;
    pose.rElbowX = -0.55;
    return;
  }

  // Y-floor elevation check so Level-2 dancers don't turn Level-1 dancers underneath!
  const playerFootY = Math.max(0, playerPos.y - 1.68);
  const sameFloor = Math.abs(playerFootY - npc.floorY) < 1.15;
  if (
    reactions.playerDancingNow &&
    sameFloor &&
    Math.hypot(playerPos.x - npc.x, playerPos.z - npc.z) < 3.4
  ) {
    npc.targetYaw = Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z);
  } else {
    npc.targetYaw = npc.homeYaw;
  }

  // Ruby Room vinyl scratch reaction OR CO2 Cryo Cannon hype OR unified Drop jump!
  const rubyScratchReact = npc.zone === 'ruby' && reactions.rubyScratchTimer > 0;
  const dropJump = reactions.dropJumpTimer > 0;

  if (reactions.hypeBurstTimer > 0 || rubyScratchReact || dropJump) {
    const jump = dropJump
      ? Math.sin(Math.min(1, reactions.dropJumpTimer / 0.85) * Math.PI)
      : Math.max(0, Math.sin(beatAngle * 2.0));
    const crouch = kick * 0.35;
    pose.hipY = npc.rig.baseHipY - crouch * 0.2 + jump * 0.11;
    pose.lHipX = -crouch * 0.6;
    pose.lKneeX = crouch * 1.15;
    pose.rHipX = -crouch * 0.6;
    pose.rKneeX = crouch * 1.15;
    pose.torsoX = -0.06;
    pose.torsoZ = Math.sin(barAngle * 2.0) * 0.12;
    pose.headX = -0.14 + Math.sin(beatAngle) * 0.2;

    const pump = Math.sin(beatAngle * 2.0) * 0.28;
    pose.lShoulderX = -2.75 + pump;
    pose.lShoulderZ = 0.34;
    pose.lElbowX = -0.32;
    pose.rShoulderX = -2.75 - pump;
    pose.rShoulderZ = -0.34;
    pose.rElbowX = -0.32;
    return;
  }

  // Musical buildup: crowd progressively raises hands & claps in sync!
  if (audio.section === 'buildup' && npc.danceStyle !== 'breakdance') {
    const prog = clamp(audio.buildupProgress, 0, 1);
    const clapFreq = prog > 0.55 ? 2.0 : 1.0;
    const clapWave = Math.sin(beatAngle * clapFreq);
    const crouch = (1 - prog * 0.5) * kick * 0.2;
    pose.hipY = npc.rig.baseHipY - crouch * 0.18;
    pose.lHipX = -crouch * 0.5;
    pose.lKneeX = crouch * 0.95;
    pose.rHipX = -crouch * 0.5;
    pose.rKneeX = crouch * 0.95;
    pose.torsoX = -0.04 * prog;
    pose.headX = -0.12 * prog + Math.sin(beatAngle) * 0.14;

    const armLift = -1.25 - prog * 1.35;
    pose.lShoulderX = armLift + clapWave * 0.18;
    pose.lShoulderZ = 0.36 - Math.max(0, clapWave) * 0.24;
    pose.lElbowX = -0.65 + prog * 0.28;
    pose.rShoulderX = armLift + clapWave * 0.18;
    pose.rShoulderZ = -0.36 + Math.max(0, clapWave) * 0.24;
    pose.rElbowX = -0.65 + prog * 0.28;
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
      pose.hipY = npc.rig.baseHipY - kneeBend * 0.22;
      pose.hipRotY = Math.sin(barAngle) * 0.22;
      pose.hipRotZ = Math.sin(beatAngle * 0.5) * 0.07;

      pose.lHipX = -kneeBend * 0.65;
      pose.lKneeX = kneeBend * 1.25;
      pose.rHipX = -kneeBend * 0.65;
      pose.rKneeX = kneeBend * 1.25;

      pose.torsoX = 0.06 + kick * 0.06;
      pose.torsoY = -Math.sin(barAngle) * 0.26;
      pose.torsoZ = Math.cos(beatAngle * 0.5) * 0.1;

      pose.headX = Math.sin(beatAngle) * 0.14;
      pose.headY = Math.sin(barAngle) * 0.16;

      pose.lShoulderX = -0.58 + Math.sin(beatAngle) * 0.25 * e;
      pose.lShoulderZ = 0.22 + Math.cos(barAngle) * 0.14;
      pose.lElbowX = -1.25 + Math.cos(beatAngle) * 0.28;

      pose.rShoulderX = -0.58 - Math.sin(beatAngle) * 0.25 * e;
      pose.rShoulderZ = -0.22 - Math.cos(barAngle) * 0.14;
      pose.rElbowX = -1.25 - Math.cos(beatAngle) * 0.28;
      break;
    }

    case 'clubBounce': {
      const bounce = kick * 0.36 * e;
      pose.hipY = npc.rig.baseHipY - bounce * 0.24 + Math.max(0, Math.sin(beatAngle)) * 0.025;
      pose.lHipX = -bounce * 0.7;
      pose.lKneeX = bounce * 1.35;
      pose.rHipX = -bounce * 0.7;
      pose.rKneeX = bounce * 1.35;
      pose.lHipZ = 0.08;
      pose.rHipZ = -0.08;

      pose.torsoX = 0.08 + kick * 0.09;
      pose.torsoY = Math.sin(barAngle * 2) * 0.18;
      pose.headX = 0.05 + Math.sin(beatAngle) * 0.22;

      const pump = Math.sin(beatAngle) * 0.36 * e;
      pose.lShoulderX = -0.92 + pump;
      pose.lShoulderZ = 0.34;
      pose.lElbowX = -1.45 - pump * 0.3;

      pose.rShoulderX = -0.92 + pump;
      pose.rShoulderZ = -0.34;
      pose.rElbowX = -1.45 - pump * 0.3;
      break;
    }

    case 'smoothSway': {
      const sway = Math.sin(barAngle);
      pose.hipY = npc.rig.baseHipY - Math.abs(sway) * 0.035;
      pose.hipRotZ = sway * 0.12;
      pose.hipRotY = Math.cos(barAngle) * 0.26;

      pose.lHipX = -Math.max(0, sway) * 0.22;
      pose.lKneeX = Math.max(0, sway) * 0.38;
      pose.rHipX = -Math.max(0, -sway) * 0.22;
      pose.rKneeX = Math.max(0, -sway) * 0.38;

      pose.torsoZ = -sway * 0.14;
      pose.torsoY = -Math.cos(barAngle) * 0.22;
      pose.headZ = sway * 0.16;
      pose.headX = Math.sin(beatAngle) * 0.1;

      pose.lShoulderX = -0.75 + Math.sin(barAngle + 0.6) * 0.55;
      pose.lShoulderZ = 0.42 + Math.cos(barAngle) * 0.25;
      pose.lElbowX = -0.85 + Math.sin(beatAngle) * 0.35;

      pose.rShoulderX = -0.75 - Math.sin(barAngle + 0.6) * 0.55;
      pose.rShoulderZ = -0.42 - Math.cos(barAngle) * 0.25;
      pose.rElbowX = -0.85 - Math.sin(beatAngle) * 0.35;
      break;
    }

    case 'handsUpHype': {
      const dropBoost = audio.isDrop
        ? 1.0
        : 0.45 + 0.55 * (Math.sin(elapsed * 0.5 + npc.phaseOffset * 8) * 0.5 + 0.5);
      const bounce = kick * 0.34 * e;
      pose.hipY =
        npc.rig.baseHipY - bounce * 0.22 + (audio.isDrop ? Math.max(0, Math.sin(beatAngle)) * 0.04 : 0);

      pose.lHipX = -bounce * 0.65;
      pose.lKneeX = bounce * 1.3;
      pose.rHipX = -bounce * 0.65;
      pose.rKneeX = bounce * 1.3;

      pose.torsoX = -0.04 + kick * 0.06;
      pose.torsoZ = Math.sin(barAngle) * 0.1;
      pose.headX = -0.08 + Math.sin(beatAngle) * 0.18;

      const armLift = -1.1 - dropBoost * 1.55;
      const clap = Math.sin(beatAngle) * 0.22;
      pose.lShoulderX = armLift + clap;
      pose.lShoulderZ = 0.38 - (audio.isDrop ? Math.max(0, Math.cos(beatAngle)) * 0.2 : 0);
      pose.lElbowX = -0.45 - (1 - dropBoost) * 0.7;

      pose.rShoulderX = armLift + clap;
      pose.rShoulderZ = -0.38 + (audio.isDrop ? Math.max(0, Math.cos(beatAngle)) * 0.2 : 0);
      pose.rElbowX = -0.45 - (1 - dropBoost) * 0.7;
      break;
    }

    case 'breakdance': {
      if (barPhase < 0.52) {
        const foot = Math.sin(beatAngle * 2.0);
        const hop = Math.abs(Math.cos(beatAngle * 2.0));
        pose.hipY = npc.rig.baseHipY - 0.08 + hop * 0.065;
        pose.hipRotY = foot * 0.45;
        pose.torsoX = 0.14;
        pose.torsoY = -foot * 0.35;
        pose.headX = Math.sin(beatAngle) * 0.16;

        pose.lHipX = -0.28 - Math.max(0, foot) * 0.52;
        pose.lKneeX = 0.42 + Math.max(0, foot) * 0.72;
        pose.rHipX = -0.28 - Math.max(0, -foot) * 0.52;
        pose.rKneeX = 0.42 + Math.max(0, -foot) * 0.72;
        pose.lHipZ = 0.14;
        pose.rHipZ = -0.14;

        pose.lShoulderX = -0.85 + foot * 0.55;
        pose.lShoulderZ = 0.48;
        pose.lElbowX = -1.25;
        pose.rShoulderX = -0.85 - foot * 0.55;
        pose.rShoulderZ = -0.48;
        pose.rElbowX = -1.25;
      } else if (barPhase < 0.76) {
        const spinU = (barPhase - 0.52) / 0.24;
        npc.targetYaw = npc.homeYaw + spinU * Math.PI * 2.0;
        pose.hipY = npc.rig.baseHipY - 0.06;
        pose.lHipX = -0.25;
        pose.lKneeX = 0.45;
        pose.rHipX = -0.65;
        pose.rKneeX = 1.15;
        pose.torsoX = 0.1;
        pose.lShoulderX = -1.1;
        pose.lShoulderZ = 0.85;
        pose.lElbowX = -0.5;
        pose.rShoulderX = -1.1;
        pose.rShoulderZ = -0.85;
        pose.rElbowX = -0.5;
      } else {
        pose.hipY = npc.rig.baseHipY - 0.28;
        pose.hipRotY = 0.45;
        pose.torsoX = 0.24;
        pose.torsoZ = -0.28;
        pose.headZ = 0.26;
        pose.headY = -0.35;

        pose.lHipX = -0.95;
        pose.lKneeX = 1.45;
        pose.lHipZ = 0.25;
        pose.rHipX = -0.55;
        pose.rKneeX = 0.65;
        pose.rHipZ = -0.28;

        pose.lShoulderX = -0.65;
        pose.lShoulderZ = 0.45;
        pose.lElbowX = -0.25;
        pose.rShoulderX = -2.45;
        pose.rShoulderZ = -0.42;
        pose.rElbowX = -0.28;
      }
      break;
    }

    case 'chillNod': {
      const bob = kick * 0.16;
      pose.hipY = npc.rig.baseHipY - bob * 0.16;
      pose.hipRotZ = Math.sin(barAngle) * 0.05;
      pose.lHipX = -bob * 0.45;
      pose.lKneeX = bob * 0.85;
      pose.rHipX = -bob * 0.45;
      pose.rKneeX = bob * 0.85;

      pose.torsoY = Math.sin(barAngle) * 0.14;
      pose.headX = Math.sin(beatAngle) * 0.15;
      pose.headY = Math.sin(barAngle * 0.5) * 0.14;

      pose.lShoulderX = -0.38 + Math.sin(beatAngle) * 0.18;
      pose.lShoulderZ = 0.18;
      pose.lElbowX = -0.88 + Math.cos(beatAngle) * 0.2;

      const sipping = npc.hasDrink && npc.sipTimer < 0;
      if (sipping) {
        pose.rShoulderX = -0.95;
        pose.rShoulderY = 0.24;
        pose.rElbowX = -1.65;
        pose.headX = -0.1;
      } else {
        pose.rShoulderX = -0.45 + Math.sin(beatAngle) * 0.05;
        pose.rShoulderZ = -0.14;
        pose.rElbowX = -1.15;
      }
      break;
    }
  }
}

export function stepBarPatron(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed, reactions } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  npc.sipTimer -= dt;
  if (npc.sipTimer < -1.5) {
    npc.sipTimer = 5.0 + Math.abs(Math.sin(t * 1.3)) * 5.0;
  }
  const hype = reactions.hypeBurstTimer > 0 || reactions.dropJumpTimer > 0;
  const sipping = npc.hasDrink && npc.sipTimer < 0 && !hype;
  const chatting = !sipping && Math.sin(t * 0.55) > 0.25;

  if (npc.action === 'bar-seated') {
    pose.hipY = 0.85;
    pose.lHipX = -1.12;
    pose.lKneeX = 1.24;
    pose.rHipX = -1.18;
    pose.rKneeX = 1.32;
    pose.lHipZ = 0.06;
    pose.rHipZ = -0.06;
    pose.torsoX = 0.12;
  } else {
    pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.014;
    pose.hipRotZ = Math.sin(t * 0.8) * 0.04;
    pose.torsoX = 0.08;
  }

  pose.headX = Math.sin(beatAngle) * 0.08;
  pose.headY = chatting ? Math.sin(t * 1.2) * 0.42 : Math.sin(t * 0.4) * 0.18;

  if (hype) {
    pose.rShoulderX = -1.75 + Math.sin(beatAngle) * 0.2;
    pose.rElbowX = -0.5;
    pose.lShoulderX = -1.6;
    pose.lElbowX = -0.5;
    return;
  }

  if (chatting) {
    pose.lShoulderX = -0.58 + Math.sin(t * 3.5) * 0.16;
    pose.lShoulderZ = 0.22;
    pose.lElbowX = -1.05 + Math.cos(t * 3.5) * 0.22;
  } else {
    pose.lShoulderX = -0.52;
    pose.lShoulderZ = 0.12;
    pose.lElbowX = -0.92;
  }

  if (sipping) {
    pose.rShoulderX = -0.98;
    pose.rShoulderY = 0.22;
    pose.rElbowX = -1.68;
    pose.headX = -0.08;
  } else {
    pose.rShoulderX = -0.5;
    pose.rShoulderZ = -0.12;
    pose.rElbowX = -1.18;
  }
}

export function stepVIPGuest(npc: NPCEntity, ctx: PoseStepContext): void {
  const { dt, audio, elapsed, playerPos, reactions } = ctx;
  const pose = scratchPose;
  const t = elapsed + npc.phaseOffset;
  const beatAngle = audio.beatPhase * Math.PI * 2;
  npc.sipTimer -= dt;
  if (npc.sipTimer < -1.5) {
    npc.sipTimer = 5.5 + Math.abs(Math.cos(t * 1.1)) * 5.0;
  }

  const bottleCheer = npc.role === 'vip-guest' && reactions.bottleServiceTimer > 0;
  const cheering = npc.chatReactTimer > 0 || reactions.hypeBurstTimer > 0 || bottleCheer || reactions.dropJumpTimer > 0;
  const sipping = npc.hasDrink && npc.sipTimer < 0 && !cheering;
  const talking = !sipping && Math.sin(t * 0.7) > 0;

  if (npc.action === 'vip-seated') {
    pose.hipY = 0.5;
    pose.lHipX = -1.46;
    pose.lKneeX = 1.48;
    pose.rHipX = -1.42;
    pose.rKneeX = 1.44;
    pose.lHipZ = 0.08;
    pose.rHipZ = -0.08;
    pose.torsoX = -0.08;
  } else {
    pose.hipY = npc.rig.baseHipY - Math.max(0, Math.sin(beatAngle)) * 0.018;
    pose.hipRotZ = Math.sin(audio.barPhase * Math.PI * 2 + npc.phaseOffset) * 0.05;
    pose.torsoY = Math.sin(t * 0.9) * 0.12;
    npc.targetYaw =
      npc.chatReactTimer > 0
        ? Math.atan2(playerPos.x - npc.x, playerPos.z - npc.z)
        : npc.homeYaw;
  }

  pose.headX = Math.sin(beatAngle) * 0.1;
  pose.headY = talking ? Math.sin(t * 1.8) * 0.25 : Math.sin(t * 0.5) * 0.3;

  if (bottleCheer) {
    // VIP Bottle Service celebration: glasses raised high & swaying cheers!
    const pump = Math.sin(beatAngle * 2.0) * 0.22;
    pose.rShoulderX = -2.25 + pump;
    pose.rShoulderZ = -0.22;
    pose.rElbowX = -0.45;
    pose.lShoulderX = -2.1 - pump;
    pose.lShoulderZ = 0.26;
    pose.lElbowX = -0.5;
    pose.headX = -0.1 + Math.sin(beatAngle) * 0.14;
    return;
  }

  if (cheering) {
    pose.rShoulderX = -1.25;
    pose.rShoulderZ = -0.16;
    pose.rElbowX = -0.78;
    pose.lShoulderX = -0.52 + Math.sin(elapsed * 4.0) * 0.15;
    pose.lElbowX = -0.92;
    return;
  }

  if (talking) {
    pose.lShoulderX = -0.58 + Math.sin(t * 3.1) * 0.18;
    pose.lShoulderZ = 0.25;
    pose.lElbowX = -1.05 + Math.cos(t * 3.1) * 0.24;
  } else {
    pose.lShoulderX = npc.action === 'vip-seated' ? -0.3 : -0.22;
    pose.lShoulderZ = 0.16;
    pose.lElbowX = -0.72;
  }

  if (sipping) {
    pose.rShoulderX = -0.96;
    pose.rShoulderY = 0.24;
    pose.rElbowX = -1.66;
    pose.headX = -0.1;
  } else {
    pose.rShoulderX = -0.46;
    pose.rShoulderZ = -0.14;
    pose.rElbowX = -1.16;
  }
}
