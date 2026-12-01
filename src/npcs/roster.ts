import * as THREE from 'three';
import type { CircleCollider, DoorController, Interactable } from '../types';
import { buildAvatar, type OutfitStyle } from './avatarBuilder';
import type { SpotRegistry } from './spots';
import {
  DANCE_FLOOR_Y,
  FLOOR_Y,
  MEZZ_Y,
  SIDEWALK_Y,
  STAGE_Y,
  VIP_Y,
  createBaseEntity,
  type DanceStyle,
  type DynamicInteractableBinding,
  type NPCAction,
  type NPCEntity,
  type NPCReactionState,
  type NamedNPCs,
} from './types';

export interface SpawnRosterResult {
  npcs: NPCEntity[];
  collisionCircles: CircleCollider[];
  named: NamedNPCs;
}

export function spawnNPCRoster(parent: THREE.Group, spots: SpotRegistry): SpawnRosterResult {
  const npcs: NPCEntity[] = [];
  const collisionCircles: CircleCollider[] = [];

  const addNPC = (entity: NPCEntity): void => {
    entity.rig.root.position.set(entity.x, entity.floorY, entity.z);
    entity.rig.root.rotation.y = entity.yaw;
    parent.add(entity.rig.root);
    npcs.push(entity);
    collisionCircles.push({
      id: entity.id,
      x: entity.x,
      y: entity.floorY,
      z: entity.z,
      radius: entity.radius,
      active: true,
    });
  };

  // ===========================================================================
  // 1. BOUNCERS (Entrance, VIP, Security Patrol)
  // ===========================================================================
  const entranceBouncer = createBaseEntity({
    id: 'bouncer-entrance',
    role: 'bouncer-entrance',
    action: 'bouncer-idle',
    nextAction: 'bouncer-idle',
    rig: buildAvatar({
      seed: 1001,
      outfit: 'bouncer',
      heightScale: 1.07,
      buildScale: 1.16,
      hairStyle: 'buzz',
      hasSunglasses: true,
      hasBeard: true,
    }),
    x: 1.55,
    z: 11.1,
    floorY: SIDEWALK_Y,
    targetFloorY: SIDEWALK_Y,
    yaw: 0.14,
    targetYaw: 0.14,
    homeX: 1.55,
    homeZ: 11.1,
    homeYaw: 0.14,
    homeFloorY: SIDEWALK_Y,
    walkSpeed: 1.3,
    phaseOffset: 0,
    energyScale: 0.4,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    queueSlot: -1,
    spotIndex: -1,
  });
  addNPC(entranceBouncer);

  const vipBouncer = createBaseEntity({
    id: 'bouncer-vip',
    role: 'bouncer-vip',
    action: 'bouncer-idle',
    nextAction: 'bouncer-idle',
    rig: buildAvatar({
      seed: 1002,
      outfit: 'bouncer',
      heightScale: 1.06,
      buildScale: 1.15,
      hairStyle: 'shortFade',
      hasSunglasses: true,
      hasBeard: false,
    }),
    x: 6.9,
    z: 0.85,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: -Math.PI * 0.36,
    targetYaw: -Math.PI * 0.36,
    homeX: 6.9,
    homeZ: 0.85,
    homeYaw: -Math.PI * 0.36,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.3,
    phaseOffset: 0.4,
    energyScale: 0.5,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    queueSlot: -1,
    spotIndex: -1,
  });
  addNPC(vipBouncer);

  const patrolBouncer = createBaseEntity({
    id: 'bouncer-patrol',
    role: 'bouncer-patrol',
    action: 'bouncer-idle',
    nextAction: 'bouncer-idle',
    rig: buildAvatar({
      seed: 1003,
      outfit: 'bouncer',
      heightScale: 1.07,
      buildScale: 1.17,
      hairStyle: 'buzz',
      hasSunglasses: true,
      hasBeard: true,
    }),
    x: -3.2,
    z: 2.8,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: Math.PI - 0.25,
    targetYaw: Math.PI - 0.25,
    homeX: -3.2,
    homeZ: 2.8,
    homeYaw: Math.PI - 0.25,
    homeFloorY: FLOOR_Y,
    walkSpeed: 2.55,
    phaseOffset: 1.3,
    energyScale: 0.4,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    queueSlot: -1,
    spotIndex: -1,
    zone: 'dancefloor',
  });
  addNPC(patrolBouncer);

  // ===========================================================================
  // 2. RESIDENT DJ NOVA (Main Stage)
  // ===========================================================================
  const djNpc = createBaseEntity({
    id: 'resident-dj',
    role: 'dj',
    action: 'dj-perform',
    nextAction: 'dj-perform',
    rig: buildAvatar({
      seed: 2001,
      outfit: 'djNova',
      heightScale: 1.02,
      buildScale: 1.02,
      hairStyle: 'texturedCrop',
      hasHeadphones: true,
      hasSunglasses: false,
      hasWristband: true,
      wristbandColor: 0x00f0ff,
      hasBeard: false,
    }),
    x: 0,
    z: -12.3,
    floorY: STAGE_Y,
    targetFloorY: STAGE_Y,
    yaw: 0,
    targetYaw: 0,
    homeX: 0,
    homeZ: -12.3,
    homeYaw: 0,
    homeFloorY: STAGE_Y,
    walkSpeed: 1.2,
    phaseOffset: 0,
    energyScale: 1.2,
    danceStyle: 'handsUpHype',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    queueSlot: -1,
    spotIndex: -1,
  });
  addNPC(djNpc);

  // ===========================================================================
  // 3. MAIN BAR BARTENDERS (Rico + Maya)
  // ===========================================================================
  const bartenders: NPCEntity[] = [];
  const bartenderSpecs = [
    {
      id: 'bartender-1',
      seed: 3001,
      outfit: 'flairBartender' as OutfitStyle,
      z: -2.2,
      minZ: -3.5,
      maxZ: -0.75,
      drinkColor: 0xff2a6d,
      socialName: 'Rico',
    },
    {
      id: 'bartender-2',
      seed: 3002,
      outfit: 'bartender' as OutfitStyle,
      z: 0.15,
      minZ: -0.55,
      maxZ: 0.85,
      drinkColor: 0x00e5ff,
      socialName: 'Maya',
    },
  ];
  for (let i = 0; i < bartenderSpecs.length; i++) {
    const cfg = bartenderSpecs[i];
    const rig = buildAvatar({
      seed: cfg.seed,
      outfit: cfg.outfit,
      heightScale: 0.99 + i * 0.03,
      hairStyle: i === 0 ? 'shortFade' : 'texturedCrop',
      hasBeard: i === 0,
      includeShakerProp: true,
      includeDrinkProp: true,
      drinkColor: cfg.drinkColor,
      drinkType: i === 0 ? 'martini' : 'highball',
    });
    rig.setShakerVisible(false);
    rig.setDrinkVisible(false);

    const npc = createBaseEntity({
      id: cfg.id,
      role: 'bartender',
      action: i === 0 ? 'bartender-flair' : 'bartender-wipe',
      nextAction: 'bartender-patrol',
      rig,
      x: -10.8,
      z: cfg.z,
      floorY: FLOOR_Y,
      targetFloorY: FLOOR_Y,
      yaw: Math.PI / 2,
      targetYaw: Math.PI / 2,
      homeX: -10.8,
      homeZ: cfg.z,
      homeYaw: Math.PI / 2,
      homeFloorY: FLOOR_Y,
      walkSpeed: 1.35,
      phaseOffset: i * 1.1,
      energyScale: 0.7,
      danceStyle: 'chillNod',
      stateTimer: 3.5 + i * 2.2,
      sipTimer: 0,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
      minZBound: cfg.minZ,
      maxZBound: cfg.maxZ,
      socialName: cfg.socialName,
    });
    bartenders.push(npc);
    addNPC(npc);
  }

  // ===========================================================================
  // 4. PAPARAZZI (2 flanking red carpet)
  // ===========================================================================
  const paparazzi: NPCEntity[] = [];
  const papSpecs = [
    { id: 'paparazzi-1', seed: 8101, x: 2.6, z: 13.8, yaw: Math.atan2(-2.6, 12.2 - 13.8), ambientTimer: 4.5 },
    { id: 'paparazzi-2', seed: 8102, x: -1.9, z: 14.4, yaw: Math.atan2(1.9, 12.2 - 14.4), ambientTimer: 7.2 },
  ];
  for (let i = 0; i < papSpecs.length; i++) {
    const s = papSpecs[i];
    const npc = createBaseEntity({
      id: s.id,
      role: 'paparazzi',
      action: 'paparazzi-shoot',
      nextAction: 'paparazzi-shoot',
      rig: buildAvatar({
        seed: s.seed,
        outfit: 'paparazzi',
        heightScale: 0.99 + i * 0.03,
        hairStyle: i === 0 ? 'texturedCrop' : 'shortFade',
        hasLanyard: true,
        lanyardColor: i === 0 ? 0xff2a9d : 0x00f0ff,
        hasBeard: i === 0,
        includeCameraProp: true,
      }),
      x: s.x,
      z: s.z,
      floorY: SIDEWALK_Y,
      targetFloorY: SIDEWALK_Y,
      yaw: s.yaw,
      targetYaw: s.yaw,
      homeX: s.x,
      homeZ: s.z,
      homeYaw: s.yaw,
      homeFloorY: SIDEWALK_Y,
      walkSpeed: 1.2,
      phaseOffset: i * 1.7,
      energyScale: 0.8,
      danceStyle: 'chillNod',
      stateTimer: 0,
      sipTimer: 0,
      ambientFlashTimer: s.ambientTimer,
      hasDrink: false,
      hasPhone: false,
      queueSlot: -1,
      spotIndex: -1,
    });
    paparazzi.push(npc);
    addNPC(npc);
  }

  // ===========================================================================
  // 5. STREET PEDESTRIANS (6)
  // ===========================================================================
  const pedSpecs: ReadonlyArray<{
    id: string;
    seed: number;
    x: number;
    z: number;
    dir: 1 | -1;
    minX: number;
    maxX: number;
    speed: number;
    hasPhone: boolean;
    hasTote: boolean;
  }> = [
    { id: 'ped-near-1', seed: 8201, x: -11.5, z: 15.22, dir: 1, minX: -16.5, maxX: 16.5, speed: 1.25, hasPhone: false, hasTote: true },
    { id: 'ped-near-2', seed: 8202, x: 7.2, z: 15.32, dir: -1, minX: -16.5, maxX: 16.5, speed: 1.18, hasPhone: true, hasTote: false },
    { id: 'ped-near-3', seed: 8203, x: -4.2, z: 15.18, dir: 1, minX: -16.5, maxX: 16.5, speed: 1.32, hasPhone: false, hasTote: false },
    { id: 'ped-far-1', seed: 8204, x: -10.5, z: 27.0, dir: 1, minX: -17.0, maxX: 17.0, speed: 1.28, hasPhone: false, hasTote: true },
    { id: 'ped-far-2', seed: 8205, x: 2.2, z: 27.25, dir: -1, minX: -17.0, maxX: 17.0, speed: 1.2, hasPhone: true, hasTote: false },
    { id: 'ped-far-3', seed: 8206, x: 12.8, z: 26.9, dir: -1, minX: -17.0, maxX: 17.0, speed: 1.35, hasPhone: false, hasTote: false },
  ];
  const pedNames = ['Rocco', 'Tessa', 'Dante', 'Niko', 'Mila', 'Zane'];
  for (let i = 0; i < pedSpecs.length; i++) {
    const s = pedSpecs[i];
    const rig = buildAvatar({
      seed: s.seed,
      outfit: 'pedestrian',
      hasSunglasses: false,
      includePhoneProp: s.hasPhone,
      includeToteProp: s.hasTote,
    });
    rig.setPhoneVisible(s.hasPhone);
    const yaw = s.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    addNPC(
      createBaseEntity({
        id: s.id,
        role: 'pedestrian',
        action: 'pedestrian-walk',
        nextAction: 'pedestrian-walk',
        rig,
        x: s.x,
        z: s.z,
        floorY: SIDEWALK_Y,
        targetFloorY: SIDEWALK_Y,
        yaw,
        targetYaw: yaw,
        homeX: s.x,
        homeZ: s.z,
        homeYaw: yaw,
        homeFloorY: SIDEWALK_Y,
        walkSpeed: s.speed,
        phaseOffset: i * 1.15,
        energyScale: 0.6,
        danceStyle: 'chillNod',
        stateTimer: 4 + i * 2.1,
        sipTimer: 0,
        hasDrink: false,
        hasPhone: s.hasPhone,
        queueSlot: -1,
        spotIndex: -1,
        zone: 'street',
        pedDir: s.dir,
        pedLaneZ: s.z,
        pedMinX: s.minX,
        pedMaxX: s.maxX,
        socialName: pedNames[i % pedNames.length],
      })
    );
  }

  // ===========================================================================
  // 6. VESTIBULE COAT CHECK (Elena)
  // ===========================================================================
  const elenaCoatCheck = createBaseEntity({
    id: 'npc-elena-coatcheck',
    role: 'coatcheck',
    action: 'coatcheck-idle',
    nextAction: 'coatcheck-idle',
    rig: buildAvatar({
      seed: 8401,
      outfit: 'coatcheck',
      heightScale: 0.97,
      hairStyle: 'highBun',
      hasLipstick: true,
      hasSunglasses: false,
    }),
    x: -2.95,
    z: 8.1,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: Math.PI * 0.5,
    targetYaw: Math.PI * 0.5,
    homeX: -2.95,
    homeZ: 8.1,
    homeYaw: Math.PI * 0.5,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.2,
    phaseOffset: 0.6,
    energyScale: 0.5,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    lockedToSpot: true,
    queueSlot: -1,
    spotIndex: -1,
    zone: 'vestibule',
    socialName: 'Elena',
  });
  addNPC(elenaCoatCheck);

  // ===========================================================================
  // 7. LEVEL 2 MEZZANINE (Chloe + Zara + 4 Guests)
  // ===========================================================================
  const chloeRig = buildAvatar({
    seed: 8501,
    outfit: 'skyBartender',
    heightScale: 0.98,
    hairStyle: 'bob',
    hasLipstick: true,
    hasSunglasses: false,
    includeDrinkProp: true,
    drinkColor: 0xffe89e,
    drinkType: 'martini',
  });
  chloeRig.setDrinkVisible(true);
  const chloeSkyBartender = createBaseEntity({
    id: 'npc-sky-bartender',
    role: 'sky-bartender',
    action: 'sky-bartender-work',
    nextAction: 'sky-bartender-work',
    rig: chloeRig,
    x: 12.6,
    z: -3.0,
    floorY: MEZZ_Y,
    targetFloorY: MEZZ_Y,
    yaw: -Math.PI * 0.5,
    targetYaw: -Math.PI * 0.5,
    homeX: 12.6,
    homeZ: -3.0,
    homeYaw: -Math.PI * 0.5,
    homeFloorY: MEZZ_Y,
    walkSpeed: 1.2,
    phaseOffset: 0.8,
    energyScale: 0.7,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: true,
    hasPhone: false,
    lockedToSpot: true,
    queueSlot: -1,
    spotIndex: -1,
    zone: 'mezzanine',
    socialName: 'Chloe',
  });
  addNPC(chloeSkyBartender);

  const mezzOutfits: OutfitStyle[] = ['dress', 'suit', 'jacket', 'dress', 'smartCasual'];
  const mezzDrinkColors = [0xffe89e, 0xff2a9d, 0x00e5ff, 0xffe89e, 0xc84bff];
  let zaraSkyMuse!: NPCEntity;
  for (let i = 0; i < 5; i++) {
    const isZara = i === 0;
    const id = isZara ? 'npc-zara-sky' : `mezz-guest-${i}`;
    spots.claimSpot('mezzanine', id, i);
    const spot = spots.mezzanineSpots[i];

    const rig = buildAvatar({
      seed: 8550 + i * 29,
      outfit: isZara ? 'dress' : mezzOutfits[i],
      hairStyle: isZara ? 'longWaves' : undefined,
      hasLipstick: isZara ? true : undefined,
      hasSunglasses: false,
      includeDrinkProp: true,
      drinkColor: mezzDrinkColors[i],
      drinkType: i % 2 === 0 ? 'martini' : 'highball',
    });
    rig.setDrinkVisible(true);

    const npc = createBaseEntity({
      id,
      role: 'mezzanine-guest',
      action: 'mezzanine-chill',
      nextAction: 'mezzanine-chill',
      rig,
      x: spot.x,
      z: spot.z,
      floorY: MEZZ_Y,
      targetFloorY: MEZZ_Y,
      yaw: spot.yaw,
      targetYaw: spot.yaw,
      homeX: spot.x,
      homeZ: spot.z,
      homeYaw: spot.yaw,
      homeFloorY: MEZZ_Y,
      walkSpeed: 1.38 + (i % 3) * 0.05,
      phaseOffset: i * 0.73,
      energyScale: 0.82,
      danceStyle: i % 2 === 0 ? 'smoothSway' : 'deepGroove',
      stateTimer: 4 + i * 2,
      sipTimer: 3.2 + i * 2.1,
      hasDrink: true,
      hasPhone: false,
      lockedToSpot: isZara,
      queueSlot: -1,
      spotIndex: -1,
      mezzSpotIndex: i,
      zone: 'mezzanine',
      socialName: isZara ? 'Zara' : 'Sky Lounge Guest',
      isRomanceable: isZara,
    });
    if (isZara) zaraSkyMuse = npc;
    addNPC(npc);
  }

  // ===========================================================================
  // 8. SASHA (VIP Host — includes hidden drink prop for drink gifting!)
  // ===========================================================================
  const sashaRig = buildAvatar({
    seed: 8601,
    outfit: 'hostess',
    heightScale: 0.98,
    hairStyle: 'longWaves',
    hasLipstick: true,
    hasSunglasses: false,
    includeTabletProp: true,
    includeDrinkProp: true,
    drinkColor: 0xff2a9d,
    drinkType: 'martini',
  });
  sashaRig.setDrinkVisible(false);

  const sashaHostess = createBaseEntity({
    id: 'npc-sasha-host',
    role: 'hostess',
    action: 'hostess-greet',
    nextAction: 'hostess-greet',
    rig: sashaRig,
    x: 2.35,
    z: 3.65,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: -0.68,
    targetYaw: -0.68,
    homeX: 2.35,
    homeZ: 3.65,
    homeYaw: -0.68,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.2,
    phaseOffset: 0.9,
    energyScale: 0.75,
    danceStyle: 'smoothSway',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    lockedToSpot: true,
    queueSlot: -1,
    spotIndex: -1,
    socialName: 'Sasha',
    isRomanceable: true,
  });
  addNPC(sashaHostess);

  // ===========================================================================
  // 9. BACKSTAGE & RESTROOMS (Kairo, Stage Tech, Restroom Clubber, Devon)
  // ===========================================================================
  const artistRig = buildAvatar({
    seed: 9001,
    outfit: 'producer',
    heightScale: 1.01,
    hairStyle: 'texturedCrop',
    hasSunglasses: false,
    hasNeckHeadphones: true,
    hasBeard: true,
    hasWristband: true,
    wristbandColor: 0x38ff9c,
    includeDrinkProp: true,
    drinkColor: 0xffd166,
    drinkType: 'martini',
  });
  artistRig.setDrinkVisible(true);
  const backstageArtist = createBaseEntity({
    id: 'npc-backstage-artist',
    role: 'backstage-artist',
    action: 'backstage-seated',
    nextAction: 'backstage-seated',
    rig: artistRig,
    x: 20.55,
    z: -12.0,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: -Math.PI * 0.5,
    targetYaw: -Math.PI * 0.5,
    homeX: 20.55,
    homeZ: -12.0,
    homeYaw: -Math.PI * 0.5,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.2,
    phaseOffset: 0.3,
    energyScale: 0.8,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 4.5,
    hasDrink: true,
    hasPhone: false,
    queueSlot: -1,
    spotIndex: -1,
    socialName: 'Kairo',
  });
  addNPC(backstageArtist);

  const stageTech = createBaseEntity({
    id: 'npc-stage-tech',
    role: 'stage-tech',
    action: 'tech-inspect',
    nextAction: 'tech-inspect',
    rig: buildAvatar({
      seed: 9002,
      outfit: 'tech',
      heightScale: 1.03,
      hairStyle: 'shortFade',
      hasLanyard: true,
      lanyardColor: 0x00f0ff,
      hasBeard: true,
      includeClipboardProp: true,
    }),
    x: 16.0,
    z: -14.2,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: 0.55,
    targetYaw: 0.55,
    homeX: 16.0,
    homeZ: -14.2,
    homeYaw: 0.55,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.2,
    phaseOffset: 1.2,
    energyScale: 0.5,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    queueSlot: -1,
    spotIndex: -1,
  });
  addNPC(stageTech);

  const restroomGuest = createBaseEntity({
    id: 'npc-restroom-guest',
    role: 'restroom-guest',
    action: 'restroom-mirror',
    nextAction: 'restroom-mirror',
    rig: buildAvatar({
      seed: 9003,
      outfit: 'dress',
      heightScale: 0.97,
      hairStyle: 'longWaves',
      hasSunglasses: false,
      hasLipstick: true,
      hasWristband: true,
      wristbandColor: 0xc84bff,
    }),
    x: -16.8,
    z: -8.2,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: 0.0,
    targetYaw: 0.0,
    homeX: -16.8,
    homeZ: -8.2,
    homeYaw: 0.0,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.2,
    phaseOffset: 2.1,
    energyScale: 0.7,
    danceStyle: 'smoothSway',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    queueSlot: -1,
    spotIndex: -1,
  });
  addNPC(restroomGuest);

  const restroomAttendant = createBaseEntity({
    id: 'npc-restroom-attendant',
    role: 'restroom-attendant',
    action: 'coatcheck-idle',
    nextAction: 'coatcheck-idle',
    rig: buildAvatar({
      seed: 9004,
      outfit: 'coatcheck',
      heightScale: 1.0,
      hairStyle: 'shortFade',
      hasSunglasses: false,
      hasBeard: false,
    }),
    x: -15.5,
    z: -8.3,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: Math.PI * 0.78,
    targetYaw: Math.PI * 0.78,
    homeX: -15.5,
    homeZ: -8.3,
    homeYaw: Math.PI * 0.78,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.2,
    phaseOffset: 1.4,
    energyScale: 0.45,
    danceStyle: 'chillNod',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    lockedToSpot: true,
    queueSlot: -1,
    spotIndex: -1,
    zone: 'restrooms',
    socialName: 'Devon',
  });
  addNPC(restroomAttendant);

  // ===========================================================================
  // 10. NEON ARCADE & THE RUBY ROOM
  // ===========================================================================
  const julianRig = buildAvatar({
    seed: 9201,
    outfit: 'jacket',
    heightScale: 1.02,
    hairStyle: 'texturedCrop',
    hasSunglasses: false,
    hasWristband: true,
    wristbandColor: 0x00f0ff,
    includeDrinkProp: true,
    drinkColor: 0x00e5ff,
  });
  julianRig.setDrinkVisible(true);
  const julianArcade = createBaseEntity({
    id: 'npc-julian-arcade',
    role: 'arcade-guest',
    action: 'vip-stand',
    nextAction: 'vip-stand',
    rig: julianRig,
    x: -17.8,
    z: -4.5,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: 0.65,
    targetYaw: 0.65,
    homeX: -17.8,
    homeZ: -4.5,
    homeYaw: 0.65,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.3,
    phaseOffset: 0.4,
    energyScale: 0.82,
    danceStyle: 'deepGroove',
    stateTimer: 0,
    sipTimer: 4.5,
    hasDrink: true,
    hasPhone: false,
    lockedToSpot: true,
    queueSlot: -1,
    spotIndex: -1,
    zone: 'arcade',
    socialName: 'Julian',
    isRomanceable: true,
  });
  addNPC(julianArcade);

  const arcadeGuests: ReadonlyArray<{
    id: string;
    seed: number;
    x: number;
    z: number;
    yaw: number;
    action: NPCAction;
    outfit: OutfitStyle;
    hasDrink: boolean;
  }> = [
    { id: 'arcade-gamer-1', seed: 9202, x: -19.5, z: -5.1, yaw: Math.PI, action: 'arcade-play', outfit: 'smartCasual', hasDrink: false },
    { id: 'arcade-lounge-1', seed: 9203, x: -19.5, z: 1.0, yaw: -Math.PI * 0.45, action: 'vip-stand', outfit: 'dress', hasDrink: true },
  ];
  for (let i = 0; i < arcadeGuests.length; i++) {
    const g = arcadeGuests[i];
    const rig = buildAvatar({
      seed: g.seed,
      outfit: g.outfit,
      hasSunglasses: false,
      includeDrinkProp: g.hasDrink,
      drinkColor: 0xc84bff,
    });
    rig.setDrinkVisible(g.hasDrink);
    addNPC(
      createBaseEntity({
        id: g.id,
        role: 'arcade-guest',
        action: g.action,
        nextAction: g.action,
        rig,
        x: g.x,
        z: g.z,
        floorY: FLOOR_Y,
        targetFloorY: FLOOR_Y,
        yaw: g.yaw,
        targetYaw: g.yaw,
        homeX: g.x,
        homeZ: g.z,
        homeYaw: g.yaw,
        homeFloorY: FLOOR_Y,
        walkSpeed: 1.3,
        phaseOffset: 1.1 + i * 0.9,
        energyScale: 0.78,
        danceStyle: 'chillNod',
        stateTimer: 0,
        sipTimer: 4.0 + i * 2.0,
        hasDrink: g.hasDrink,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
        zone: 'arcade',
      })
    );
  }

  const ariaRig = buildAvatar({
    seed: 9301,
    outfit: 'hostess',
    heightScale: 0.98,
    hairStyle: 'bob',
    hasLipstick: true,
    hasSunglasses: false,
    hasWristband: true,
    wristbandColor: 0xff2a6d,
    includeDrinkProp: true,
    drinkColor: 0xff2a6d,
    drinkType: 'martini',
  });
  ariaRig.setDrinkVisible(false);
  const ariaRuby = createBaseEntity({
    id: 'npc-aria-ruby',
    role: 'ruby-dancer',
    action: 'dancing',
    nextAction: 'dancing',
    rig: ariaRig,
    x: 18.5,
    z: -1.0,
    floorY: DANCE_FLOOR_Y,
    targetFloorY: DANCE_FLOOR_Y,
    yaw: Math.PI,
    targetYaw: Math.PI,
    homeX: 18.5,
    homeZ: -1.0,
    homeYaw: Math.PI,
    homeFloorY: DANCE_FLOOR_Y,
    walkSpeed: 1.35,
    phaseOffset: 0.15,
    energyScale: 1.12,
    danceStyle: 'smoothSway',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    lockedToSpot: true,
    queueSlot: -1,
    spotIndex: -1,
    zone: 'ruby',
    socialName: 'Aria',
    isRomanceable: true,
  });
  addNPC(ariaRuby);

  const rubyDjNpc = createBaseEntity({
    id: 'npc-ruby-dj',
    role: 'ruby-dj',
    action: 'dj-perform',
    nextAction: 'dj-perform',
    rig: buildAvatar({
      seed: 9302,
      outfit: 'dj',
      heightScale: 1.01,
      hairStyle: 'shortFade',
      hasHeadphones: true,
      hasSunglasses: false,
      hasBeard: true,
    }),
    x: 18.5,
    z: -5.15,
    floorY: FLOOR_Y,
    targetFloorY: FLOOR_Y,
    yaw: 0,
    targetYaw: 0,
    homeX: 18.5,
    homeZ: -5.15,
    homeYaw: 0,
    homeFloorY: FLOOR_Y,
    walkSpeed: 1.2,
    phaseOffset: 0.5,
    energyScale: 1.1,
    danceStyle: 'handsUpHype',
    stateTimer: 0,
    sipTimer: 0,
    hasDrink: false,
    hasPhone: false,
    lockedToSpot: true,
    queueSlot: -1,
    spotIndex: -1,
    zone: 'ruby',
    socialName: 'Vex',
  });
  addNPC(rubyDjNpc);

  const rubyCrowd: ReadonlyArray<{
    id: string;
    seed: number;
    x: number;
    z: number;
    yaw: number;
    style: DanceStyle;
    outfit: OutfitStyle;
  }> = [
    { id: 'ruby-dancer-1', seed: 9311, x: 16.9, z: -2.4, yaw: Math.PI - 0.25, style: 'clubBounce', outfit: 'jacket' },
    { id: 'ruby-dancer-2', seed: 9312, x: 20.1, z: -2.2, yaw: Math.PI + 0.25, style: 'deepGroove', outfit: 'dress' },
    { id: 'ruby-dancer-3', seed: 9313, x: 17.3, z: 0.65, yaw: Math.PI - 0.15, style: 'handsUpHype', outfit: 'smartCasual' },
  ];
  for (let i = 0; i < rubyCrowd.length; i++) {
    const r = rubyCrowd[i];
    addNPC(
      createBaseEntity({
        id: r.id,
        role: 'ruby-dancer',
        action: 'dancing',
        nextAction: 'dancing',
        rig: buildAvatar({
          seed: r.seed,
          outfit: r.outfit,
          hasSunglasses: false,
          hasWristband: true,
          wristbandColor: 0xff2a6d,
        }),
        x: r.x,
        z: r.z,
        floorY: DANCE_FLOOR_Y,
        targetFloorY: DANCE_FLOOR_Y,
        yaw: r.yaw,
        targetYaw: r.yaw,
        homeX: r.x,
        homeZ: r.z,
        homeYaw: r.yaw,
        homeFloorY: DANCE_FLOOR_Y,
        walkSpeed: 1.35,
        phaseOffset: 0.2 + i * 0.31,
        energyScale: 1.05,
        danceStyle: r.style,
        stateTimer: 0,
        sipTimer: 0,
        hasDrink: false,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
        zone: 'ruby',
      })
    );
  }

  // ===========================================================================
  // 11. EXTERIOR QUEUE GUESTS (5)
  // ===========================================================================
  const queueOutfits: OutfitStyle[] = ['jacket', 'dress', 'smartCasual', 'jacket', 'dress'];
  const queueStyles: DanceStyle[] = ['deepGroove', 'smoothSway', 'clubBounce', 'chillNod', 'handsUpHype'];
  const queueNames = ['Jax', 'Cleo', 'Vince', 'Rhea', 'Cruz'];
  for (let i = 0; i < spots.queueSlots.length; i++) {
    const id = `queue-guest-${i}`;
    spots.claimSpot('queue', id, i);
    const slot = spots.queueSlots[i];
    const hasPhone = i === 1 || i === 3;
    const rig = buildAvatar({
      seed: 4001 + i * 17,
      outfit: queueOutfits[i],
      includePhoneProp: true,
      includeDrinkProp: true,
    });
    rig.setPhoneVisible(hasPhone);
    rig.setDrinkVisible(false);

    addNPC(
      createBaseEntity({
        id,
        role: 'queue',
        action: 'queue-wait',
        nextAction: 'queue-wait',
        rig,
        x: slot.x,
        z: slot.z,
        floorY: SIDEWALK_Y,
        targetFloorY: SIDEWALK_Y,
        yaw: slot.yaw,
        targetYaw: slot.yaw,
        homeX: slot.x,
        homeZ: slot.z,
        homeYaw: slot.yaw,
        homeFloorY: SIDEWALK_Y,
        walkSpeed: 1.45 + (i % 3) * 0.08,
        phaseOffset: i * 0.63,
        energyScale: 0.85 + (i % 3) * 0.12,
        danceStyle: queueStyles[i],
        stateTimer: 2 + i * 1.4,
        sipTimer: 0,
        hasDrink: false,
        hasPhone,
        queueSlot: i,
        spotIndex: -1,
        socialName: queueNames[i % queueNames.length],
      })
    );
  }

  // ===========================================================================
  // 12. DANCE FLOOR CROWD (19 — includes Marco with hidden drink prop!)
  // ===========================================================================
  const danceOutfits: OutfitStyle[] = ['jacket', 'dress', 'smartCasual', 'dress', 'jacket', 'suit'];
  const dancerNames = [
    'Bram', 'Sloane', 'Jett', 'Kira', 'Lex', 'Soren', 'Nina', 'Troy', 'Jade',
    'Remy', 'Tess', 'Cole', 'Vega', 'Milo', 'Lina', 'Axel', 'Gigi', 'Marco', 'Kane',
  ];
  let chatDancer!: NPCEntity;
  for (let i = 0; i < 19; i++) {
    const isMarco = i === 17;
    const id = isMarco ? 'npc-marco-breakdancer' : `dancer-${i}`;
    spots.claimSpot('dance', id, i);
    const spot = spots.danceSpots[i];
    const hasDrink = !isMarco && spot.style === 'chillNod';

    const rig = buildAvatar(
      isMarco
        ? {
            seed: 5517,
            outfit: 'tracksuit',
            heightScale: 1.01,
            hairStyle: 'shortFade',
            hasHeadband: true,
            hasSunglasses: false,
            hasWristband: true,
            wristbandColor: 0x00f0ff,
            includeDrinkProp: true,
            drinkColor: 0x00e5ff,
            drinkType: 'highball',
            includePhoneProp: false,
          }
        : {
            seed: 5001 + i * 31,
            outfit: danceOutfits[i % danceOutfits.length],
            includeDrinkProp: true,
            includePhoneProp: true,
          }
    );
    rig.setDrinkVisible(hasDrink);
    rig.setPhoneVisible(false);

    const npc = createBaseEntity({
      id,
      role: 'dancer',
      action: 'dancing',
      nextAction: 'dancing',
      rig,
      x: spot.x,
      z: spot.z,
      floorY: DANCE_FLOOR_Y,
      targetFloorY: DANCE_FLOOR_Y,
      yaw: spot.yaw,
      targetYaw: spot.yaw,
      homeX: spot.x,
      homeZ: spot.z,
      homeYaw: spot.yaw,
      homeFloorY: DANCE_FLOOR_Y,
      walkSpeed: 1.4 + (i % 4) * 0.07,
      phaseOffset: ((i * 37) % 100) * 0.0014,
      energyScale: isMarco ? 1.22 : 0.85 + (i % 5) * 0.1,
      danceStyle: isMarco ? 'breakdance' : spot.style,
      stateTimer: 4 + (i % 6) * 2.5,
      sipTimer: 3 + (i % 5) * 2.2,
      hasDrink,
      hasPhone: false,
      lockedToSpot: isMarco,
      queueSlot: -1,
      spotIndex: i,
      socialName: isMarco ? 'Marco' : dancerNames[i % dancerNames.length],
      isRomanceable: isMarco,
    });
    if (isMarco) chatDancer = npc;
    addNPC(npc);
  }

  // ===========================================================================
  // 13. BAR PATRONS (3 seated + 2 standing, all cleanly inside z <= 1.20)
  // ===========================================================================
  const barSeatedSpecs: ReadonlyArray<{ z: number; outfit: OutfitStyle; drinkColor: number }> = [
    { z: -4.2, outfit: 'jacket', drinkColor: 0xffa62b },
    { z: -2.45, outfit: 'dress', drinkColor: 0xff2a6d },
    { z: 0.25, outfit: 'smartCasual', drinkColor: 0x00e5ff },
  ];
  for (let i = 0; i < barSeatedSpecs.length; i++) {
    const cfg = barSeatedSpecs[i];
    const rig = buildAvatar({
      seed: 6001 + i * 29,
      outfit: cfg.outfit,
      includeDrinkProp: true,
      drinkColor: cfg.drinkColor,
    });
    rig.setDrinkVisible(true);
    addNPC(
      createBaseEntity({
        id: `bar-seated-${i}`,
        role: 'bar-patron',
        action: 'bar-seated',
        nextAction: 'bar-seated',
        rig,
        x: -7.9,
        z: cfg.z,
        floorY: FLOOR_Y,
        targetFloorY: FLOOR_Y,
        yaw: -Math.PI * 0.5,
        targetYaw: -Math.PI * 0.5,
        homeX: -7.9,
        homeZ: cfg.z,
        homeYaw: -Math.PI * 0.5,
        homeFloorY: FLOOR_Y,
        walkSpeed: 1.35,
        phaseOffset: i * 0.45,
        energyScale: 0.65,
        danceStyle: 'chillNod',
        stateTimer: 4 + i * 2,
        sipTimer: 2.5 + i * 3.1,
        hasDrink: true,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
      })
    );
  }

  const standingSlots = [0, 2];
  const standOutfits: OutfitStyle[] = ['smartCasual', 'dress'];
  for (let i = 0; i < standingSlots.length; i++) {
    const slotIdx = standingSlots[i];
    const id = `bar-stand-${i}`;
    spots.claimSpot('bar', id, slotIdx);
    const spot = spots.barStandSpots[slotIdx];
    const rig = buildAvatar({
      seed: 6101 + i * 41,
      outfit: standOutfits[i],
      includeDrinkProp: true,
      includePhoneProp: true,
    });
    rig.setDrinkVisible(true);
    rig.setPhoneVisible(false);
    addNPC(
      createBaseEntity({
        id,
        role: 'bar-patron',
        action: 'bar-stand',
        nextAction: 'bar-stand',
        rig,
        x: spot.x,
        z: spot.z,
        floorY: FLOOR_Y,
        targetFloorY: FLOOR_Y,
        yaw: spot.yaw,
        targetYaw: spot.yaw,
        homeX: spot.x,
        homeZ: spot.z,
        homeYaw: spot.yaw,
        homeFloorY: FLOOR_Y,
        walkSpeed: 1.4,
        phaseOffset: i * 0.8,
        energyScale: 0.85,
        danceStyle: i === 0 ? 'deepGroove' : 'smoothSway',
        stateTimer: 5 + i * 3,
        sipTimer: 3.5 + i * 2.5,
        hasDrink: true,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: slotIdx,
      })
    );
  }

  // ===========================================================================
  // 14. VIP GUESTS (3 seated at booths -4.6/-2.1/+0.15 + 3 standing inside z <= 1.20)
  // ===========================================================================
  const seatedVIP: ReadonlyArray<{ x: number; z: number; yaw: number; outfit: OutfitStyle; drinkColor: number }> = [
    { x: 12.78, z: -4.6, yaw: -Math.PI * 0.52, outfit: 'suit', drinkColor: 0xffa62b },
    { x: 12.78, z: -2.1, yaw: -Math.PI * 0.48, outfit: 'dress', drinkColor: 0xc84bff },
    { x: 12.78, z: 0.15, yaw: -Math.PI * 0.54, outfit: 'suit', drinkColor: 0x00e5ff },
  ];
  for (let i = 0; i < seatedVIP.length; i++) {
    const cfg = seatedVIP[i];
    const rig = buildAvatar({
      seed: 7001 + i * 23,
      outfit: cfg.outfit,
      includeDrinkProp: true,
      drinkColor: cfg.drinkColor,
      drinkType: 'martini',
    });
    rig.setDrinkVisible(true);
    addNPC(
      createBaseEntity({
        id: `vip-seated-${i}`,
        role: 'vip-guest',
        action: 'vip-seated',
        nextAction: 'vip-seated',
        rig,
        x: cfg.x,
        z: cfg.z,
        floorY: VIP_Y,
        targetFloorY: VIP_Y,
        yaw: cfg.yaw,
        targetYaw: cfg.yaw,
        homeX: cfg.x,
        homeZ: cfg.z,
        homeYaw: cfg.yaw,
        homeFloorY: VIP_Y,
        walkSpeed: 1.3,
        phaseOffset: i * 0.55,
        energyScale: 0.72,
        danceStyle: 'chillNod',
        stateTimer: 4 + i * 2,
        sipTimer: 3 + i * 2.8,
        hasDrink: true,
        hasPhone: false,
        queueSlot: -1,
        spotIndex: -1,
      })
    );
  }

  const standVIP: ReadonlyArray<{ x: number; z: number; yaw: number; outfit: OutfitStyle; drinkColor: number }> = [
    { x: 9.45, z: -3.3, yaw: 0.72, outfit: 'celebrity', drinkColor: 0xffe89e },
    { x: 10.15, z: -2.2, yaw: -2.42, outfit: 'suit', drinkColor: 0xffa62b },
    { x: 9.55, z: 0.45, yaw: 1.12, outfit: 'jacket', drinkColor: 0x2ef28a },
  ];
  let chatVipGuest!: NPCEntity;
  for (let i = 0; i < standVIP.length; i++) {
    const cfg = standVIP[i];
    const isLadyVance = i === 0;
    const rig = buildAvatar({
      seed: 7101 + i * 37,
      outfit: cfg.outfit,
      heightScale: isLadyVance ? 0.99 : undefined,
      hairStyle: isLadyVance ? 'highBun' : undefined,
      hasSunglasses: false,
      hasLipstick: isLadyVance ? true : undefined,
      includeDrinkProp: true,
      drinkColor: cfg.drinkColor,
      drinkType: isLadyVance ? 'martini' : 'highball',
    });
    rig.setDrinkVisible(true);
    const npc = createBaseEntity({
      id: `vip-stand-${i}`,
      role: 'vip-guest',
      action: 'vip-stand',
      nextAction: 'vip-stand',
      rig,
      x: cfg.x,
      z: cfg.z,
      floorY: VIP_Y,
      targetFloorY: VIP_Y,
      yaw: cfg.yaw,
      targetYaw: cfg.yaw,
      homeX: cfg.x,
      homeZ: cfg.z,
      homeYaw: cfg.yaw,
      homeFloorY: VIP_Y,
      walkSpeed: 1.3,
      phaseOffset: i * 0.71,
      energyScale: 0.8,
      danceStyle: 'chillNod',
      stateTimer: 4 + i * 1.9,
      sipTimer: 2.5 + i * 3.0,
      hasDrink: true,
      hasPhone: false,
      lockedToSpot: isLadyVance,
      queueSlot: -1,
      spotIndex: -1,
      socialName: isLadyVance ? 'Lady Vance' : 'VIP Guest',
      isRomanceable: isLadyVance,
    });
    if (isLadyVance) chatVipGuest = npc;
    addNPC(npc);
  }

  return {
    npcs,
    collisionCircles,
    named: {
      entranceBouncer,
      vipBouncer,
      patrolBouncer,
      djNpc,
      rubyDjNpc,
      bartenders,
      paparazzi,
      elenaCoatCheck,
      chloeSkyBartender,
      sashaHostess,
      backstageArtist,
      stageTech,
      restroomGuest,
      restroomAttendant,
      chatDancer,
      chatVipGuest,
      zaraSkyMuse,
      julianArcade,
      ariaRuby,
    },
  };
}

export interface RegisterInteractablesDeps {
  named: NamedNPCs;
  doorMap: ReadonlyMap<DoorController['id'], DoorController>;
  reactions: NPCReactionState;
  spawnHeartBurst: (x: number, y: number, z: number, count?: number) => void;
  triggerPaparazziFlash: () => void;
}

export function registerNPCInteractables(deps: RegisterInteractablesDeps): {
  interactables: Interactable[];
  dynamicBindings: DynamicInteractableBinding[];
} {
  const { named, doorMap, reactions, spawnHeartBurst, triggerPaparazziFlash } = deps;
  const interactables: Interactable[] = [];
  const dynamicBindings: DynamicInteractableBinding[] = [];
  const dialogueIdx = new Map<string, number>();

  const nextLine = (key: string, lines: readonly string[]): string => {
    const idx = dialogueIdx.get(key) ?? 0;
    dialogueIdx.set(key, (idx + 1) % lines.length);
    return lines[idx % lines.length];
  };

  const registerSocial = (cfg: {
    id: string;
    npc: NPCEntity;
    name: string;
    roleTag: string;
    position: THREE.Vector3;
    radius: number;
    meetLine: string;
    flirtLines: readonly string[];
    romanceLine: string;
  }): void => {
    interactables.push({
      id: cfg.id,
      label: `Meet ${cfg.name} (${cfg.roleTag})`,
      getLabel: () => {
        const aff = cfg.npc.affinity;
        if (aff === 0) return `Meet ${cfg.name} (${cfg.roleTag})`;
        if (aff === 1) return `Flirt & Chat with ${cfg.name}`;
        if (aff === 2) return `Share Drink / Flirt with ${cfg.name} ♥`;
        return `Romance & Vibe with ${cfg.name} ♥♥`;
      },
      position: cfg.position,
      radius: cfg.radius,
      onInteract: (ctx) => {
        const npc = cfg.npc;
        npc.chatReactTimer = 3.6;

        if (npc.affinity === 0) {
          npc.affinity = 1;
          ctx.showToast(cfg.meetLine, 5000);
          return;
        }

        const giftedDrink = ctx.consumeDrinkForGift();
        if (giftedDrink) {
          npc.affinity = Math.min(4, npc.affinity + 2);
          npc.hasDrink = true;
          npc.rig.setDrinkVisible(true);
          ctx.playSfx('romance');
          spawnHeartBurst(npc.x, npc.floorY, npc.z, 10);
          if (npc.affinity >= 3) {
            ctx.setRomancePartner(cfg.name);
            ctx.markMilestone('romance');
            ctx.showToast(
              `You shared your ${giftedDrink} with ${cfg.name} — sparks are flying! ♥♥`,
              5200
            );
          } else {
            ctx.showToast(
              `You shared your ${giftedDrink} with ${cfg.name} — instant chemistry! ♥`,
              4800
            );
          }
          return;
        }

        const prevAff = npc.affinity;
        npc.affinity = Math.min(4, npc.affinity + 1);
        if (npc.affinity >= 3) {
          ctx.setRomancePartner(cfg.name);
          ctx.markMilestone('romance');
          ctx.playSfx('romance');
          spawnHeartBurst(npc.x, npc.floorY, npc.z, 9);
          if (prevAff < 3) {
            ctx.showToast(cfg.romanceLine, 5200);
            return;
          }
        }
        ctx.showToast(nextLine(cfg.id, cfg.flirtLines), 4800);
      },
    });
  };

  // 1. Entrance Bouncer
  const entranceRepeatLines = [
    'Bouncer: "Door\'s unlocked — head straight inside and feel that bass."',
    'Bouncer: "Sasha is right inside the foyer with tonight\'s club tips — say hi."',
    'Bouncer: "Watch out for the paparazzi on your way out — they love a red-carpet shot."',
    'Bouncer: "Backstage and Restrooms are both open off the side walls tonight."',
  ];
  const entranceDrunkLines = [
    'Bouncer: "Easy on the cocktails — keep it together or I\'m walking you out."',
    'Bouncer: "Whoa, steady on your feet there. Splash cold water in the restrooms before another round."',
    'Bouncer: "Security\'s watching your tab tonight — one too many and it\'s straight to the curb."',
  ];
  let entranceGreeted = false;

  interactables.push({
    id: 'bouncer-entrance',
    label: 'Talk to Entrance Bouncer',
    position: new THREE.Vector3(1.55, 1.5, 11.1),
    radius: 2.9,
    onInteract: (ctx) => {
      named.entranceBouncer.action = 'bouncer-wave';
      named.entranceBouncer.stateTimer = 2.8;

      const extDoor = doorMap.get('exterior');
      if (extDoor) {
        extDoor.locked = false;
        if (!extDoor.isOpen) extDoor.setOpen(true);
      }

      if (reactions.currentIntoxication >= 0.55) {
        ctx.showToast(nextLine('bouncer-entrance-drunk', entranceDrunkLines), 4900);
      } else if (!entranceGreeted) {
        entranceGreeted = true;
        ctx.showToast(
          'Bouncer: "You\'re on the list tonight. Welcome to Velvet Pulse!"',
          4800
        );
      } else {
        ctx.showToast(nextLine('bouncer-entrance', entranceRepeatLines), 4600);
      }
    },
  });

  // 2. VIP Bouncer
  const vipRepeatLines = [
    'VIP Bouncer: "You\'re already rocking the VIP pass — Lady Vance is holding court in the booths."',
    'VIP Bouncer: "Best view of DJ Nova\'s lighting rig is right up here on the east terrace."',
    'VIP Bouncer: "Need an encore? Take the corner stairs straight onto the DJ stage."',
    'VIP Bouncer: "Keep that lanyard visible when you step outside — paparazzi eat it up."',
  ];
  const vipDrunkLines = [
    'VIP Bouncer: "Easy on the drinks up here — keep it classy or I\'m walking you out."',
    'VIP Bouncer: "You\'re swaying pretty hard — hit the restroom mirror for cold water before ordering again."',
    'VIP Bouncer: "Security\'s got an eye on you tonight. Pace those sips or it\'s lights out!"',
  ];

  interactables.push({
    id: 'bouncer-vip',
    label: 'Request VIP Access',
    getLabel: () => 'Speak to VIP Bouncer',
    position: new THREE.Vector3(6.9, 1.5, 0.85),
    radius: 2.9,
    onInteract: (ctx) => {
      named.vipBouncer.action = 'bouncer-wave';
      named.vipBouncer.stateTimer = 2.8;

      const already = ctx.hasVipAccess();
      ctx.setVipAccess(true);
      ctx.markMilestone('vip-access');

      const vipDoor = doorMap.get('vip');
      if (vipDoor) {
        vipDoor.locked = false;
        if (!vipDoor.isOpen) vipDoor.setOpen(true);
      }

      if (!already) {
        ctx.giveAccessory('vip-pass');
        ctx.showToast(
          'VIP Bouncer: "VIP Lounge access granted — here\'s your VIP Pass lanyard. Welcome upstairs!"',
          5000
        );
      } else if (reactions.currentIntoxication >= 0.55) {
        ctx.showToast(nextLine('bouncer-vip-drunk', vipDrunkLines), 4900);
      } else {
        ctx.showToast(nextLine('bouncer-vip', vipRepeatLines), 4600);
      }
    },
  });

  // 3. Floor Security Patrol Bouncer (dynamically synced position!)
  const patrolLines = [
    'Floor Security: "Keeping the dance floor smooth tonight — if anyone starts a scuffle, I handle it fast."',
    'Floor Security: "Grand staircases on both flanks lead up to the Level 2 Sky Lounge and DMX console."',
    'Floor Security: "Arcade Lounge is through the west door, Ruby Room underground vault is east."',
    'Floor Security: "Pace your drinks — ten rounds and my escort team walks you to the curb."',
  ];
  const patrolDrunkLines = [
    'Floor Security: "Hey, watch your step — grab some Midnight Ramen across the street or cold water in the restrooms."',
    'Floor Security: "I\'m keeping an eye on you. Keep it steady or we\'re calling it a night."',
  ];
  const patrolInteractable: Interactable = {
    id: 'bouncer-patrol',
    label: 'Chat with Floor Security',
    position: new THREE.Vector3(named.patrolBouncer.x, 1.5, named.patrolBouncer.z),
    radius: 2.8,
    onInteract: (ctx) => {
      if (named.patrolBouncer.action === 'bouncer-idle') {
        named.patrolBouncer.action = 'bouncer-wave';
        named.patrolBouncer.stateTimer = 2.4;
      }
      const lines = reactions.currentIntoxication >= 0.55 ? patrolDrunkLines : patrolLines;
      const key = reactions.currentIntoxication >= 0.55 ? 'bouncer-patrol-drunk' : 'bouncer-patrol';
      ctx.showToast(nextLine(key, lines), 4700);
    },
  };
  interactables.push(patrolInteractable);
  dynamicBindings.push({
    interactable: patrolInteractable,
    npc: named.patrolBouncer,
    offsetX: 0,
    offsetY: 1.5,
    offsetZ: 0,
  });

  // 4. Paparazzi Pose
  interactables.push({
    id: 'paparazzi-pose',
    label: 'Pose for Paparazzi',
    position: new THREE.Vector3(2.6, 1.5, 13.8),
    radius: 3.3,
    onInteract: (ctx) => {
      triggerPaparazziFlash();
      ctx.triggerPaparazzi('RED CARPET EXCLUSIVE AT VELVET PULSE!');
    },
  });

  // 5. Kairo (Backstage Producer)
  const kairoLines = [
    'Kairo: "Yo, welcome to the Green Room! Grab the Artist Pass off the rider table."',
    'Kairo: "Just finished mastering DJ Nova\'s midnight drop — try the neon shades over at the vanity!"',
    'Kairo: "Walk up the front-corner stairs onto the main stage and fire the CO2 Cryo Cannon — pure madness."',
    'Kairo: "Hear that muffled sub-bass through the concrete wall? Best creative pocket in the city."',
    'Kairo: "Step outside holding a drink and your pass — the paparazzi will turn it into a front-page cover."',
  ];
  interactables.push({
    id: 'npc-backstage-artist',
    label: 'Chat with Kairo (Producer)',
    position: new THREE.Vector3(20.55, 1.35, -12.0),
    radius: 3.1,
    onInteract: (ctx) => {
      named.backstageArtist.chatReactTimer = 3.2;
      ctx.showToast(nextLine('npc-backstage-artist', kairoLines), 5000);
    },
  });

  // 6. Stage Tech
  const stageTechLines = [
    'Stage Tech: "All 8 moving-head DMX fixtures are dialed in at 60Hz — zero lag tonight."',
    'Stage Tech: "Cryo CO2 tanks on DJ Nova\'s stage are pressurized and ready for your drop cue."',
    'Stage Tech: "Just finished gaff-taping the XLR snakes so nobody trips walking backstage."',
    'Stage Tech: "We moved the twin subwoofer stacks wide so you can stroll right up the corner stage stairs!"',
  ];
  interactables.push({
    id: 'npc-stage-tech',
    label: 'Chat with Stage Tech',
    position: new THREE.Vector3(16.0, 1.5, -14.2),
    radius: 2.9,
    onInteract: (ctx) => {
      named.stageTech.chatReactTimer = 3.0;
      ctx.showToast(nextLine('npc-stage-tech', stageTechLines), 4800);
    },
  });

  // 7. Restroom Clubber
  const restroomLines = [
    'Clubber: "Okay, the lighting in this powder room is literally elite — instant confidence boost."',
    'Clubber: "Pro tip: if the cocktails hit too hard, splash cold water at the mirror to sober right up!"',
    'Clubber: "The acoustic drop when you shut that heavy door is wild... alright, back to the bass."',
    'Clubber: "Grab Kairo\'s shades from the Green Room — you\'ll look iconic in the paparazzi photos."',
  ];
  interactables.push({
    id: 'npc-restroom-guest',
    label: 'Chat with Clubber',
    position: new THREE.Vector3(-16.8, 1.5, -8.2),
    radius: 2.9,
    onInteract: (ctx) => {
      named.restroomGuest.chatReactTimer = 3.0;
      ctx.showToast(nextLine('npc-restroom-guest', restroomLines), 4800);
    },
  });

  // 8. DJ Nova
  const djNovaLines = [
    'DJ Nova: "Welcome up to the booth! Hit the CO2 Cryo Cannon next to me and watch Marco & the floor erupt!"',
    'DJ Nova: "Tap [T] or my front console anytime if you want me to flip to Berlin Techno or Synthwave."',
    'DJ Nova: "Look out over that LED dance floor from up here — best view in Velvet Pulse!"',
    'DJ Nova: "Kairo cooked this bassline backstage just for tonight — throw your glowstick up!"',
  ];
  interactables.push({
    id: 'npc-dj-chat',
    label: 'Chat with DJ Nova',
    position: new THREE.Vector3(0, 2.35, -12.3),
    radius: 2.9,
    onInteract: (ctx) => {
      reactions.djTrackReactTimer = 3.0;
      ctx.showToast(nextLine('npc-dj-chat', djNovaLines), 4800);
    },
  });

  // 9. Vex (Ruby Room Vinyl DJ)
  const vexLines = [
    'Vex: "Welcome to The Ruby Room — strictly vinyl, dark minimal techno, and crimson strobes down here."',
    'Vex: "Drop a scratch right on my dual turntables and watch Aria and the vault crowd lose it!"',
    'Vex: "Heard there\'s a rare white-label crate at the Vinyl Records shop across the street..."',
    'Vex: "No bottle-service flash in here — just pure sub-bass pressure off the brick walls."',
  ];
  interactables.push({
    id: 'npc-ruby-dj',
    label: 'Chat with Vex (Ruby Room DJ)',
    position: new THREE.Vector3(18.5, 1.45, -4.45),
    radius: 2.9,
    onInteract: (ctx) => {
      named.rubyDjNpc.chatReactTimer = 3.0;
      reactions.rubyScratchTimer = Math.max(reactions.rubyScratchTimer, 2.4);
      ctx.showToast(nextLine('npc-ruby-dj', vexLines), 4800);
    },
  });

  // 10. Rico (Bartender #1 — dynamically synced to live coordinates!)
  const ricoLines = [
    'Rico: "Watch the tin spin! Every signature cocktail is good for three crisp sips — press [F] to toast!"',
    'Rico: "Grab a glowing neon stick from the bucket at the south corner of the bar before dancing!"',
    'Rico: "Pace yourself tonight — ten drinks and security will personally escort you out front!"',
    'Rico: "Neon Negroni and Electric Mojito are flying off the rail tonight!"',
  ];
  const ricoDrunkLines = [
    'Rico: "Whoa, easy superstar! You\'re getting pretty woozy — splash cold water in the restrooms!"',
    'Rico: "Careful! The bouncers are already eyeing your balance — pace those cocktails or it\'s taxi time!"',
    'Rico: "I love the enthusiasm, but a few more sips and security\'s cutting you off for the night!"',
  ];
  const ricoNpc = named.bartenders[0];
  const ricoInteractable: Interactable = {
    id: 'npc-bartender-chat',
    label: 'Chat with Rico (Flair Bartender)',
    position: new THREE.Vector3(ricoNpc.x + 1.4, 1.4, ricoNpc.z),
    radius: 2.7,
    onInteract: (ctx) => {
      ricoNpc.chatReactTimer = 2.8;
      const lines = reactions.currentIntoxication >= 0.55 ? ricoDrunkLines : ricoLines;
      const key = reactions.currentIntoxication >= 0.55 ? 'npc-rico-drunk' : 'npc-bartender-chat';
      ctx.showToast(nextLine(key, lines), 4800);
    },
  };
  interactables.push(ricoInteractable);
  dynamicBindings.push({
    interactable: ricoInteractable,
    npc: ricoNpc,
    offsetX: 1.4,
    offsetY: 1.4,
    offsetZ: 0,
  });

  // 11. Maya (Bartender #2 — dynamically synced to live coordinates!)
  const mayaLines = [
    'Maya: "Running the south end of the rail tonight — try an Electric Mojito or ask for sparkling water to pace yourself!"',
    'Maya: "Tip: carry a fresh cocktail over to Marco, Sasha, or Lady Vance and gift it to spark instant chemistry."',
    'Maya: "Chloe\'s pouring champagne upstairs in the Level 2 Sky Lounge if you want a balcony view."',
    'Maya: "Need to sober up fast? Sparkling water here, cold sinks in the restrooms, or Midnight Ramen outside."',
  ];
  const mayaNpc = named.bartenders[1];
  if (mayaNpc) {
    const mayaInteractable: Interactable = {
      id: 'npc-bartender-2-chat',
      label: 'Chat with Maya (Bartender)',
      position: new THREE.Vector3(mayaNpc.x + 1.4, 1.4, mayaNpc.z),
      radius: 2.7,
      onInteract: (ctx) => {
        mayaNpc.chatReactTimer = 2.8;
        ctx.showToast(nextLine('npc-bartender-2-chat', mayaLines), 4800);
      },
    };
    interactables.push(mayaInteractable);
    dynamicBindings.push({
      interactable: mayaInteractable,
      npc: mayaNpc,
      offsetX: 1.4,
      offsetY: 1.4,
      offsetZ: 0,
    });
  }

  // 12–17. 6 Romanceable Social Characters
  registerSocial({
    id: 'npc-dancer-chat',
    npc: named.chatDancer,
    name: 'Marco',
    roleTag: 'Breakdancer',
    position: new THREE.Vector3(named.chatDancer.x, 1.45, named.chatDancer.z),
    radius: 2.7,
    meetLine:
      'Marco: "Hey, I\'m Marco! Love that outfit — catch my spin-to-freeze on the fourth beat, then hit [V] to dance with me!"',
    flirtLines: [
      'Marco: "You\'ve got rhythm — stay right on these LED tiles and press [V] to partner-dance with me!"',
      'Marco: "Fresh sneakers, neon lights, and the best company on the dance floor. Vibe check is off the charts!"',
      'Marco: "Hold the circle down with me all night — nobody else moves like you in Velvet Pulse ♥"',
    ],
    romanceLine:
      'Marco: "Sparks are flying on the dance floor! You\'re officially my Velvet Pulse partner tonight ♥♥ (Press [V] to dance together!)"',
  });

  registerSocial({
    id: 'npc-vip-chat',
    npc: named.chatVipGuest,
    name: 'Lady Vance',
    roleTag: 'VIP Celebrity',
    position: new THREE.Vector3(named.chatVipGuest.x, 1.75, named.chatVipGuest.z),
    radius: 2.8,
    meetLine:
      'Lady Vance: "Darling, I\'m Lady Vance. Ducked in here from the paparazzi for champagne — and I adore your look tonight!"',
    flirtLines: [
      'Lady Vance: "Cheers, gorgeous! The tabloids outside would lose their minds if they caught us leaving together."',
      'Lady Vance: "Bring me a cocktail or press [V] to dance with me under the violet lights — let\'s give them a headline."',
      'Lady Vance: "Forget the champagne booths, darling — you\'re the brightest star in this club ♥"',
    ],
    romanceLine:
      'Lady Vance: "Oh darling, it\'s official — wait until the paparazzi see our red-carpet headline tonight! ♥♥"',
  });

  registerSocial({
    id: 'npc-sasha-host',
    npc: named.sashaHostess,
    name: 'Sasha',
    roleTag: 'VIP Host',
    position: new THREE.Vector3(named.sashaHostess.x, 1.5, named.sashaHostess.z),
    radius: 2.9,
    meetLine:
      'Sasha: "Hey! I\'m Sasha, Velvet Pulse\'s host. Check out the Arcade Lounge west, Ruby Room east, or Sky Lounge upstairs!"',
    flirtLines: [
      'Sasha: "I see hundreds of guests every night, and somehow I keep losing track of my tablet when you walk by."',
      'Sasha: "If you grab me a cocktail from Rico, I might just ditch the guestlist and hit the floor with you!"',
      'Sasha: "You\'ve got main-character energy tonight — stay close, okay? ♥"',
    ],
    romanceLine:
      'Sasha: "Guestlist closed — my whole night is reserved for you now ♥♥ Let\'s dance [V] or grab a photo booth snap!"',
  });

  registerSocial({
    id: 'npc-aria-ruby',
    npc: named.ariaRuby,
    name: 'Aria',
    roleTag: 'Ruby Room Dancer',
    position: new THREE.Vector3(named.ariaRuby.x, 1.45, named.ariaRuby.z),
    radius: 2.8,
    meetLine:
      'Aria: "Hey stranger — I\'m Aria! You actually found The Ruby Room! Drop a vinyl scratch on Vex\'s decks or dance with me!"',
    flirtLines: [
      'Aria: "Red lasers, deep Berlin sub-bass, and you right in front of me — this vault just got way hotter."',
      'Aria: "Hit [V] to partner-dance on this crimson floor with me, or share a cocktail if you brought one!"',
      'Aria: "Something about this room makes time stop when I\'m looking at you ♥"',
    ],
    romanceLine:
      'Aria: "Crimson sparks everywhere! You and me own The Ruby Room tonight ♥♥ Press [V] to dance with me!"',
  });

  registerSocial({
    id: 'npc-julian-arcade',
    npc: named.julianArcade,
    name: 'Julian',
    roleTag: 'Arcade Charmer',
    position: new THREE.Vector3(named.julianArcade.x, 1.45, named.julianArcade.z),
    radius: 2.8,
    meetLine:
      'Julian: "Hey! I\'m Julian — reigning champ on Neon Beat. Love your style! Try the arcade cabs or the photo booth over there."',
    flirtLines: [
      'Julian: "Forget my high score — let\'s grab a candlelit velvet booth right over there and talk over cocktails."',
      'Julian: "You\'re way more distracting than Synth Runner. Want to snap a Photo Booth Polaroid together?"',
      'Julian: "Player 2 has definitely entered the game... stay with me a while ♥"',
    ],
    romanceLine:
      'Julian: "High score smashed — sparks are officially flying ♥♥ Grab our Photo Booth Polaroid anytime!"',
  });

  registerSocial({
    id: 'npc-zara-sky',
    npc: named.zaraSkyMuse,
    name: 'Zara',
    roleTag: 'Sky Lounge Muse',
    position: new THREE.Vector3(named.zaraSkyMuse.x, MEZZ_Y + 1.45, named.zaraSkyMuse.z),
    radius: 2.8,
    meetLine:
      'Zara: "Hi! I\'m Zara. Best view in the whole club right here on Level 2 — try the DMX light console beside me!"',
    flirtLines: [
      'Zara: "Watching the lasers sweep across the floor with you up here feels like a movie scene."',
      'Zara: "Chloe\'s pouring Dom Rosé at the Sky Bar — share a flute with me over the balcony rail!"',
      'Zara: "Switch the lights to Velvet Chill and slow-dance with me up here ♥"',
    ],
    romanceLine:
      'Zara: "Sky Lounge romance unlocked ♥♥ Look out over Velvet Pulse — tonight belongs to us!"',
  });

  // 18. Devon (Restroom Attendant)
  const devonLines = [
    'Devon: "Welcome to the powder room! Fresh towels, mints, cold water at the sinks, and the jet hand dryer\'s roaring."',
    'Devon: "Tip from experience: if the cocktails hit too fast, splash cold water at the mirror to clear your head!"',
    'Devon: "All three stalls got a full marble renovation tonight — stalls 1 and 2 are wide open!"',
    'Devon: "Looking crisp! Head out and check out the Neon Arcade right next door."',
  ];
  interactables.push({
    id: 'npc-restroom-attendant',
    label: 'Chat with Devon (Attendant)',
    position: new THREE.Vector3(-15.5, 1.45, -8.3),
    radius: 2.7,
    onInteract: (ctx) => {
      named.restroomAttendant.chatReactTimer = 2.8;
      ctx.showToast(nextLine('npc-restroom-attendant', devonLines), 4800);
    },
  });

  // 19. Elena (Coat Check)
  const elenaLines = [
    'Elena: "Welcome in! Tap the coat counter right here to check your jacket and grab a claim ticket."',
    'Elena: "Checking your coat keeps you lighter on the dance floor — plus it shows up in the paparazzi caption!"',
    'Elena: "Don\'t lose your claim ticket! I keep every jacket safe and sound behind the brass rail."',
    'Elena: "Heading upstairs to the Sky Lounge? The view from Level 2 over DJ Nova is breathtaking tonight."',
  ];
  interactables.push({
    id: 'npc-elena-coatcheck',
    label: 'Chat with Elena (Coat Check)',
    position: new THREE.Vector3(-2.5, 1.45, 8.1),
    radius: 2.8,
    onInteract: (ctx) => {
      named.elenaCoatCheck.chatReactTimer = 3.0;
      ctx.showToast(nextLine('npc-elena-coatcheck', elenaLines), 4800);
    },
  });

  // 20. Chloe (Sky Lounge Bartender)
  const chloeLines = [
    'Chloe: "Welcome up to the Sky Lounge! Order a Dom Rosé Flute or Gold Leaf Spritz right at my marble bar."',
    'Chloe: "Try the DMX Lighting Console on the center south balcony — Cyber Strobe and Rave Overdrive are unreal!"',
    'Chloe: "Best panoramic view of Marco\'s breakdancing and DJ Nova\'s lasers right from this railing."',
    'Chloe: "Careful though — Sky Lounge champagne still counts toward your 10-drink limit with security!"',
  ];
  interactables.push({
    id: 'npc-sky-bartender',
    label: 'Chat with Chloe (Sky Bar)',
    position: new THREE.Vector3(11.9, MEZZ_Y + 1.4, -3.0),
    radius: 2.9,
    onInteract: (ctx) => {
      named.chloeSkyBartender.chatReactTimer = 3.0;
      ctx.showToast(nextLine('npc-sky-bartender', chloeLines), 4800);
    },
  });

  return { interactables, dynamicBindings };
}
