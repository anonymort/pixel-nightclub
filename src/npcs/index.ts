import * as THREE from 'three';
import type {
  AABB,
  AudioReactiveState,
  CircleCollider,
  DoorController,
  Interactable,
  NPCCollisionAudit,
} from '../types';
import { NPCManager, type BrawlEvent } from './npcManager';

export type { BrawlEvent };
export { SpotRegistry, QUEUE_SLOTS, type SpotKind } from './spots';
export { disposeAvatarCache, disposeAvatarRig } from './avatarBuilder';

export interface NPCSystemResult {
  interactables: Interactable[];
  npcCount: number;
  update: (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3,
    intoxication?: number,
    playerDancing?: boolean
  ) => void;
  triggerBartenderServe: (isSkyBar?: boolean) => void;
  triggerPaparazziFlash: () => void;
  triggerHypeReaction: () => void;
  triggerBottleServiceReaction: () => void;
  triggerRubyScratchReaction: () => void;
  triggerCoatCheckAction: () => void;
  startBouncerRemoval: (playerPos: THREE.Vector3, playerYaw: number) => void;
  endBouncerRemoval: () => void;
  triggerBrawl: () => boolean;
  startPartnerDance: (playerPos: THREE.Vector3) => string | null;
  consumeBrawlEvent: () => BrawlEvent | null;
  getCollisionCircles: () => readonly CircleCollider[];
  getCollisionAudit: () => NPCCollisionAudit;
  dispose: () => void;
}

export function buildNPCSystem(
  scene: THREE.Scene,
  doors: DoorController[],
  worldColliders: AABB[] = []
): NPCSystemResult {
  const manager = new NPCManager(scene, doors, worldColliders);

  return {
    interactables: manager.interactables,
    npcCount: manager.npcCount,
    update: (dt, audio, elapsed, playerPos, intoxication = 0, playerDancing = false) => {
      manager.update(dt, audio, elapsed, playerPos, intoxication, playerDancing);
    },
    triggerBartenderServe: (isSkyBar?: boolean) => {
      manager.triggerBartenderServe(isSkyBar);
    },
    triggerPaparazziFlash: () => {
      manager.triggerPaparazziFlash();
    },
    triggerHypeReaction: () => {
      manager.triggerHypeReaction();
    },
    triggerBottleServiceReaction: () => {
      manager.triggerBottleServiceReaction();
    },
    triggerRubyScratchReaction: () => {
      manager.triggerRubyScratchReaction();
    },
    triggerCoatCheckAction: () => {
      manager.triggerCoatCheckAction();
    },
    startBouncerRemoval: (playerPos, playerYaw) => {
      manager.startBouncerRemoval(playerPos, playerYaw);
    },
    endBouncerRemoval: () => {
      manager.endBouncerRemoval();
    },
    triggerBrawl: () => manager.triggerBrawl(),
    startPartnerDance: (playerPos) => manager.startPartnerDance(playerPos),
    consumeBrawlEvent: () => manager.consumeBrawlEvent(),
    getCollisionCircles: () => manager.getCollisionCircles(),
    getCollisionAudit: () => manager.getCollisionAudit(),
    dispose: () => {
      manager.dispose();
    },
  };
}
