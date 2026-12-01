import * as THREE from 'three';
import type {
  AABB,
  AudioReactiveState,
  DoorController,
  Interactable,
  TextureLibrary,
} from '../types';
import { createSharedWorldResources } from './sharedMaterials';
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
  dispose: () => void;
}

export function buildWorld(
  scene: THREE.Scene,
  textures: TextureLibrary
): WorldBuildResult {
  const shared = createSharedWorldResources(textures);

  const exterior = buildExterior(scene, textures, shared);
  const interior = buildInterior(scene, textures, shared);
  const bar = buildBar(scene, textures, shared);
  const doorsResult = buildDoors(scene, textures, shared);
  const backrooms = buildBackrooms(scene, textures, shared);
  const mezzanine = buildMezzanine(scene, textures, shared);
  const clubRooms = buildClubRooms(scene, textures, shared);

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

  const worldRoots: THREE.Group[] = [
    exterior.group,
    interior.group,
    bar.group,
    doorsResult.group,
    backrooms.group,
    mezzanine.group,
    clubRooms.group,
  ];

  // Track last culling booleans so we only mutate Three.js scene/light flags on transitions
  let lastExtVisible: boolean | null = null;
  let lastExtShadows: boolean | null = null;
  let lastGreenRoomVisible: boolean | null = null;
  let lastRestroomsVisible: boolean | null = null;
  let lastArcadeVisible: boolean | null = null;
  let lastRubyVisible: boolean | null = null;
  let lastVestLightVisible: boolean | null = null;
  let lastMainLightsVisible: boolean | null = null;

  const updateZoneCulling = (playerPos: THREE.Vector3): void => {
    const px = playerPos.x;
    const pz = playerPos.z;

    const extOpen = doorsResult.getDoorOpenness('exterior');
    const vestOpen = doorsResult.getDoorOpenness('vestibule');
    const backstageOpen = doorsResult.getDoorOpenness('backstage');
    const restroomsOpen = doorsResult.getDoorOpenness('restrooms');
    const arcadeOpen = doorsResult.getDoorOpenness('arcade');
    const rubyOpen = doorsResult.getDoorOpenness('ruby');

    const inExterior = pz >= 9.6;
    const inVestibule = pz >= 5.6 && pz <= 10.4 && Math.abs(px) <= 4.4;
    const inGreenRoom = px >= 13.6 && pz <= -7.0;
    const inRestrooms = px <= -13.6 && pz <= -6.9;
    const inArcade = px <= -13.6 && pz > -6.9;
    const inRuby = px >= 13.6 && pz > -6.9;
    const inMainOrMezz = px >= -14.4 && px <= 14.4 && pz < 6.4;

    const extVisible = inExterior || (inVestibule && extOpen > 0.001);
    // Only update outdoor spotlight shadow map when the player is actually outdoors
    const extShadows = inExterior;

    const greenRoomVisible = inGreenRoom || (inMainOrMezz && backstageOpen > 0.001);
    const restroomsVisible = inRestrooms || (inMainOrMezz && restroomsOpen > 0.001);
    const arcadeVisible = inArcade || (inMainOrMezz && arcadeOpen > 0.001);
    const rubyVisible = inRuby || (inMainOrMezz && rubyOpen > 0.001);

    const vestLightVisible =
      inVestibule || (inExterior && extOpen > 0.001) || (inMainOrMezz && vestOpen > 0.001);
    const mainLightsVisible =
      inMainOrMezz ||
      (inVestibule && vestOpen > 0.001) ||
      (inGreenRoom && backstageOpen > 0.001) ||
      (inRestrooms && restroomsOpen > 0.001) ||
      (inArcade && arcadeOpen > 0.001) ||
      (inRuby && rubyOpen > 0.001);

    if (extVisible !== lastExtVisible || extShadows !== lastExtShadows) {
      lastExtVisible = extVisible;
      lastExtShadows = extShadows;
      exterior.setActive(extVisible, extShadows);
    }
    if (greenRoomVisible !== lastGreenRoomVisible) {
      lastGreenRoomVisible = greenRoomVisible;
      backrooms.setGreenRoomActive(greenRoomVisible);
    }
    if (restroomsVisible !== lastRestroomsVisible) {
      lastRestroomsVisible = restroomsVisible;
      backrooms.setRestroomsActive(restroomsVisible);
    }
    if (arcadeVisible !== lastArcadeVisible) {
      lastArcadeVisible = arcadeVisible;
      clubRooms.setArcadeActive(arcadeVisible);
    }
    if (rubyVisible !== lastRubyVisible) {
      lastRubyVisible = rubyVisible;
      clubRooms.setRubyActive(rubyVisible);
    }
    if (vestLightVisible !== lastVestLightVisible) {
      lastVestLightVisible = vestLightVisible;
      interior.setVestibuleLightActive(vestLightVisible);
    }
    if (mainLightsVisible !== lastMainLightsVisible) {
      lastMainLightsVisible = mainLightsVisible;
      interior.setMainLightsActive(mainLightsVisible);
      bar.setLightActive(mainLightsVisible);
      mezzanine.setLightsActive(mainLightsVisible);
    }
  };

  const update = (
    dt: number,
    audio: AudioReactiveState,
    elapsed: number,
    playerPos: THREE.Vector3
  ): void => {
    doorsResult.update(dt);
    updateZoneCulling(playerPos);

    exterior.update(dt, audio, elapsed, playerPos);
    interior.update(dt, audio, elapsed);
    bar.update(dt, audio, elapsed);
    backrooms.update(dt, audio, elapsed);
    mezzanine.update(dt, audio, elapsed);
    clubRooms.update(dt, audio, elapsed);
  };

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const root of worldRoots) {
      shared.disposeTree(root);
      root.parent?.remove(root);
    }
    shared.dispose();
  };

  return {
    colliders,
    doors: doorsResult.doors,
    interactables,
    getDoorOpenness: doorsResult.getDoorOpenness,
    setCoatChecked: interior.setCoatChecked,
    consumeCarHornEvent: exterior.consumeCarHornEvent,
    update,
    dispose,
  };
}
