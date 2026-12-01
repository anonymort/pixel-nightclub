import * as THREE from 'three';
import type {
  AABB,
  AudioReactiveState,
  DoorController,
  Interactable,
  TextureLibrary,
} from '../types';
import { buildExterior } from './exterior';
import { buildInterior } from './interior';
import { buildBar } from './bar';
import { buildDoors } from './doors';
import { buildBackrooms } from './backrooms';
import { buildMezzanine } from './mezzanine';
import { buildClubRooms } from './clubRooms';

export interface WorldBuildResult {
  colliders: AABB[];
  doors: DoorController[];
  interactables: Interactable[];
  getDoorOpenness: (id: DoorController['id']) => number;
  setCoatChecked: (checked: boolean) => void;
  consumeCarHornEvent: () => boolean;
  update: (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ) => void;
}

export function buildWorld(
  scene: THREE.Scene,
  textures: TextureLibrary
): WorldBuildResult {
  const exterior = buildExterior(scene, textures);
  const interior = buildInterior(scene, textures);
  const bar = buildBar(scene, textures);
  const doorsResult = buildDoors(scene, textures);
  const backrooms = buildBackrooms(scene, textures);
  const mezzanine = buildMezzanine(scene, textures);
  const clubRooms = buildClubRooms(scene, textures);

  const colliders: AABB[] = [
    ...exterior.colliders,
    ...interior.colliders,
    ...bar.colliders,
    ...doorsResult.colliders,
    ...backrooms.colliders,
    ...mezzanine.colliders,
    ...clubRooms.colliders,
  ];

  const interactables: Interactable[] = [
    ...exterior.interactables,
    ...interior.interactables,
    ...bar.interactables,
    ...doorsResult.interactables,
    ...backrooms.interactables,
    ...mezzanine.interactables,
    ...clubRooms.interactables,
  ];

  const update = (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void => {
    exterior.update(dt, audio, elapsed, playerPos);
    interior.update(dt, audio, elapsed);
    bar.update(dt, audio, elapsed);
    doorsResult.update(dt);
    backrooms.update(dt, audio, elapsed);
    mezzanine.update(dt, audio, elapsed);
    clubRooms.update(dt, audio, elapsed);
  };

  return {
    colliders,
    doors: doorsResult.doors,
    interactables,
    getDoorOpenness: doorsResult.getDoorOpenness,
    setCoatChecked: interior.setCoatChecked,
    consumeCarHornEvent: exterior.consumeCarHornEvent,
    update,
  };
}
