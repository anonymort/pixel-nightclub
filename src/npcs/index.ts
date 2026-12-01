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
  triggerBartenderServe: () => void;
  triggerPaparazziFlash: () => void;
  triggerHypeReaction: () => void;
  triggerCoatCheckAction: () => void;
  startBouncerRemoval: (playerPos: THREE.Vector3, playerYaw: number) => void;
  endBouncerRemoval: () => void;
  triggerBrawl: () => boolean;
  startPartnerDance: (playerPos: THREE.Vector3) => string | null;
  consumeBrawlEvent: () => BrawlEvent | null;
  getCollisionCircles: () => readonly CircleCollider[];
  getCollisionAudit: () => NPCCollisionAudit;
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
    triggerBartenderServe: () => {
      manager.triggerBartenderServe();
    },
    triggerPaparazziFlash: () => {
      manager.triggerPaparazziFlash();
    },
    triggerHypeReaction: () => {
      manager.triggerHypeReaction();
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
  };
}
