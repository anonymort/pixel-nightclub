import * as THREE from 'three';
import type {
  AABB,
  AudioReactiveState,
  Interactable,
  LightingProgram,
  TextureLibrary,
} from '../types';
import { buildDjBooth } from './djBooth';
import { buildDanceFloor } from './danceFloor';
import { buildClubLighting } from './lighting';

export interface ClubSystemsResult {
  colliders: AABB[];
  interactables: Interactable[];
  speakerPositions: THREE.Vector3[];
  triggerHypeBurst: () => void;
  cycleLightingProgram: () => { id: LightingProgram; label: string };
  getLightingProgram: () => { id: LightingProgram; label: string };
  update: (dt: number, audio: AudioReactiveState, elapsed: number) => void;
  dispose: () => void;
}

export function buildClubSystems(
  scene: THREE.Scene,
  textures: TextureLibrary
): ClubSystemsResult {
  const djBooth = buildDjBooth(scene, textures);
  const danceFloor = buildDanceFloor(scene, textures);
  const lighting = buildClubLighting(scene, textures);

  const colliders: AABB[] = [...djBooth.colliders];
  const interactables: Interactable[] = [...djBooth.interactables];
  const speakerPositions: THREE.Vector3[] = [...djBooth.speakerPositions];

  function triggerHypeBurst(): void {
    djBooth.triggerHypeBurst();
  }

  function cycleLightingProgram(): { id: LightingProgram; label: string } {
    return lighting.cycleLightingProgram();
  }

  function getLightingProgram(): { id: LightingProgram; label: string } {
    return lighting.getLightingProgram();
  }

  function update(dt: number, audio: AudioReactiveState, elapsed: number): void {
    const activeProgram = lighting.getLightingProgram().id;
    djBooth.update(dt, audio, elapsed, activeProgram);
    const hypeFactor = djBooth.getHypeFactor();
    danceFloor.update(dt, audio, elapsed, hypeFactor, activeProgram);
    lighting.update(dt, audio, elapsed, hypeFactor);
  }

  function dispose(): void {
    djBooth.dispose();
    danceFloor.dispose();
    lighting.dispose();
  }

  return {
    colliders,
    interactables,
    speakerPositions,
    triggerHypeBurst,
    cycleLightingProgram,
    getLightingProgram,
    update,
    dispose,
  };
}
