import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { createTextureLibrary } from './engine/textures';
import { PlayerController } from './engine/player';
import { ClubUI } from './engine/ui';
import { PaparazziStudio, type PaparazziSnapshot } from './engine/paparazzi';
import { createIntoxicationPass } from './engine/intoxicationPass';
import { PLAYER_RADIUS, PLAYER_SPAWN } from './config/layout';
import { buildWorld } from './world';
import { buildClubSystems } from './club';
import { ClubAudioEngine } from './audio/clubAudio';
import { buildNPCSystem } from './npcs';
import type {
  AcousticZone,
  CostumeId,
  DoorController,
  HeldDrinkState,
  InteractionContext,
  IntoxicationStage,
  IntoxicationState,
  LightingProgram,
  MilestoneId,
  NPCCollisionAudit,
  NightStats,
  PlayerLoadout,
  SfxId,
} from './types';

// Forward-compatible extended interfaces while parallel peer modules converge
interface ExtendedAudioEngine {
  setSpeakerPositions?: (positions: THREE.Vector3[]) => void;
  unlockBonusTrack?: () => boolean;
  triggerBuildupDrop?: () => void;
  nudgeTempo?: () => number;
  triggerCuePad?: (padIndex: number) => void;
  playSfx: (sfx: SfxId) => void;
  update: (
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    exteriorDoorOpen: number,
    vestibuleDoorOpen: number,
    backstageDoorOpen?: number,
    restroomsDoorOpen?: number,
    intoxication?: number,
    arcadeDoorOpen?: number,
    rubyDoorOpen?: number
  ) => ReturnType<ClubAudioEngine['update']>;
  dispose?: () => void;
}

interface ExtendedNPCSystem {
  triggerBartenderServe: (isSkyBar?: boolean) => void;
  triggerBottleServiceReaction?: () => void;
  triggerRubyScratchReaction?: () => void;
  dispose?: () => void;
}

interface DisposableModule {
  dispose?: () => void;
}

declare global {
  interface Window {
    __enterClub?: () => void;
    __teleport?: (x: number, y: number, z: number, yaw?: number, pitch?: number) => void;
    __clubDebug?: {
      enter: () => void;
      teleport: (x: number, y: number, z: number, yaw?: number, pitch?: number) => void;
      interact: (id?: string) => boolean;
      sip: (allowImmediate?: boolean) => boolean;
      cycleTrack: () => string;
      setDoorOpen: (id: DoorController['id'], open: boolean) => boolean;
      giveAccessory: (
        item: 'glowstick' | 'vip-pass' | 'backstage-pass' | 'shades',
        colorHex?: number
      ) => void;
      triggerHypeBurst: () => void;
      triggerPaparazzi: (headline?: string) => PaparazziSnapshot;
      triggerPhotoBooth: () => PaparazziSnapshot;
      dismissPaparazzi: () => void;
      toggleCoatCheck: () => { checked: boolean; ticketNumber: number | null };
      cycleLightingProgram: () => { id: LightingProgram; label: string };
      setCostume: (costume: CostumeId) => void;
      cycleCostume: () => CostumeId;
      toggleDance: () => boolean;
      toggleMap: () => boolean;
      toggleShadesVisor: () => boolean;
      setPauseVisible: (visible: boolean) => void;
      openArcadeRhythm: (cabinetName?: string) => void;
      callCabEnding: () => void;
      markMilestone: (id: MilestoneId) => void;
      getNightStats: () => NightStats;
      triggerBrawl: () => boolean;
      setDrinks: (count: number) => IntoxicationState;
      setTimeSinceSip: (seconds: number) => void;
      simulateSobering: (seconds: number) => IntoxicationState;
      getIntoxication: () => IntoxicationState;
      getLoadout: () => PlayerLoadout;
      getCollisionAudit: () => NPCCollisionAudit & {
        playerPos: { x: number; y: number; z: number };
        nearestNpc: {
          id: string;
          dist: number;
          minAllowed: number;
          penetrating: boolean;
        } | null;
      };
      getState: () => {
        entered: boolean;
        paused: boolean;
        hasEnteredClub: boolean;
        paparazziOpen: boolean;
        mapOpen: boolean;
        arcadeOpen: boolean;
        gameEnded: boolean;
        shadesVisorActive: boolean;
        comfortMode: boolean;
        position: { x: number; y: number; z: number };
        yaw: number;
        pitch: number;
        vipAccess: boolean;
        heldDrink: HeldDrinkState | null;
        loadout: PlayerLoadout;
        intoxication: IntoxicationState;
        soberingUp: boolean;
        lightingProgram: { id: LightingProgram; label: string };
        nightStats: NightStats;
        focusedInteractable: string | null;
        doors: Array<{ id: string; isOpen: boolean; openness: number; locked: boolean }>;
        audio: ReturnType<ClubAudioEngine['update']>;
        npcCount: number;
        fps: number;
        bloomEnabled: boolean;
      };
    };
  }
}

const STAGE_TOASTS: Partial<Record<IntoxicationStage, string>> = {
  euphoric: 'Feeling a warm euphoric glow — the music hits different now...',
  tipsy: 'Getting tipsy — the floor feels a bit wavy...',
  sloshed: "Vision's doubling — hard to walk straight!",
  blackout: 'Way over the limit — the bouncers are eyeing you!',
};

const MILESTONE_LABELS: Record<MilestoneId, string> = {
  'coat-check': 'Checked Coat at Vestibule',
  'vip-access': 'Unlocked VIP Lounge',
  'partner-dance': 'Danced with a Partner',
  romance: 'Sparked a Club Romance',
  'dmx-console': 'Took Over Balcony DMX Console',
  'ruby-scratch': 'Scratched Vinyl in The Ruby Room',
  ramen: 'Grabbed Midnight Ramen',
  'vinyl-secret': 'Unlocked Hidden Vinyl Track',
  'arcade-play': 'Played Neon Arcade Rhythm',
  'all-zones': 'Explored All 7 Club Zones',
};

const COSTUME_NAMES: Record<CostumeId, string> = {
  'midnight-tux': 'Midnight Tux',
  'cyber-rave': 'Cyber Rave',
  'velvet-glamour': 'Velvet Glamour',
  'street-icon': 'Street Icon',
  'after-hours-gold': 'After-Hours Gold',
};

function formatNightClock(minutesFromElevenPm: number): { label: string; phase: string } {
  const clamped = Math.max(0, Math.min(270, Math.floor(minutesFromElevenPm))); // 11:00 PM -> 3:30 AM
  const totalMinutes = 23 * 60 + clamped;
  const hour24 = Math.floor(totalMinutes / 60) % 24;
  const min = totalMinutes % 60;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;
  const label = `${hour12}:${String(min).padStart(2, '0')} ${ampm}`;

  let phase = 'DOORS';
  if (clamped >= 210) phase = 'AFTER HOURS'; // 2:30 AM+
  else if (clamped >= 150) phase = 'LATE NIGHT'; // 1:30 AM+
  else if (clamped >= 90) phase = 'PEAK HOUR'; // 12:30 AM+
  else if (clamped >= 30) phase = 'WARMING UP'; // 11:30 PM+
  return { label, phase };
}

function bootstrap(): void {
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  const initialPixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(initialPixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05040c);
  const fog = new THREE.FogExp2(0x060510, 0.012);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(
    68,
    window.innerWidth / window.innerHeight,
    0.08,
    140
  );
  scene.add(camera);

  // MSAA HalfFloat render target for crisp edges under EffectComposer + half-res bloom
  const msaaTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(window.innerWidth * initialPixelRatio)),
    Math.max(1, Math.floor(window.innerHeight * initialPixelRatio)),
    {
      type: THREE.HalfFloatType,
      samples: 4,
    }
  );
  const composer = new EffectComposer(renderer, msaaTarget);
  composer.setPixelRatio(initialPixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);

  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(
      Math.max(1, Math.floor(window.innerWidth * 0.5)),
      Math.max(1, Math.floor(window.innerHeight * 0.5))
    ),
    0.34,
    0.32,
    0.9
  );
  const intoxicationPass = createIntoxicationPass();
  intoxicationPass.setAspect(window.innerWidth / Math.max(1, window.innerHeight));
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(intoxicationPass.pass);
  composer.addPass(outputPass);

  let highQuality = true;
  let vipAccess = false;
  let wasPointerLocked = false;
  let hasEnteredClub = false;
  let lastAutoPaparazziTime = -999;
  let elapsed = 0;
  let nightMinutes = 0; // 0 = 11:00 PM, 270 = 3:30 AM
  let shadesVisorActive = false;

  // Bucket List milestones & visited zones
  const milestones = new Set<MilestoneId>();
  const visitedZones = new Set<AcousticZone>(['exterior']);

  // Bouncer removal cinematic sequence & end-of-night state
  let removalActive = false;
  let removalTimer = 0;
  let removalTeleported = false;
  let removalTargetYaw = 0;
  let removalBlink = 0;
  let gameEnded = false;
  let lastKickoutSnapshot: PaparazziSnapshot | null = null;

  // Build procedural textures & all simulation modules
  const textures = createTextureLibrary(renderer);
  let paparazziStudio: PaparazziStudio | null = null;
  const getPaparazziStudio = (): PaparazziStudio => {
    if (!paparazziStudio) {
      paparazziStudio = new PaparazziStudio(renderer, textures);
    }
    return paparazziStudio;
  };

  const world = buildWorld(scene, textures);
  const club = buildClubSystems(scene, textures);
  const allColliders = [...world.colliders, ...club.colliders];
  const audio = new ClubAudioEngine();
  const audioExt = audio as unknown as ExtendedAudioEngine;
  audioExt.setSpeakerPositions?.(club.speakerPositions);

  const npcs = buildNPCSystem(scene, world.doors, allColliders);
  const npcsExt = npcs as unknown as ExtendedNPCSystem;
  const allInteractables = [
    ...world.interactables,
    ...club.interactables,
    ...npcs.interactables,
  ];

  // Track door open/close state transitions for realistic SFX
  const doorLastOpen = new Map<DoorController['id'], boolean>();
  for (const d of world.doors) {
    doorLastOpen.set(d.id, d.isOpen);
  }

  let ui!: ClubUI;
  let player!: PlayerController;

  const getNightStats = (): NightStats => {
    const clock = formatNightClock(nightMinutes);
    return {
      milestones: Array.from(milestones),
      visitedZones: Array.from(visitedZones),
      drinksConsumed: player ? player.getIntoxication().drinksConsumed : 0,
      arcadeHighScore: ui ? ui.getArcadeHighScore() : 0,
      nightTimeLabel: clock.label,
    };
  };

  const syncNightStatsUI = (): void => {
    if (!ui) return;
    ui.updateNightStats(getNightStats());
  };

  const markMilestoneHelper = (id: MilestoneId): void => {
    if (milestones.has(id)) return;
    milestones.add(id);
    syncNightStatsUI();
    ui.pulseStampBadge();
    ui.showToast(`Stamp Unlocked (${milestones.size}/10): ${MILESTONE_LABELS[id]}`, 3800);
  };

  const syncPlayerEnabledForModals = (): void => {
    const blocked =
      !ui.isEntered() ||
      ui.isAnyModalOpen() ||
      removalActive ||
      gameEnded;
    player.setEnabled(!blocked);
  };

  const setPauseState = (visible: boolean): void => {
    if (!ui.isEntered() || gameEnded || removalActive) return;
    ui.setPauseVisible(visible);
    if (visible && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    syncPlayerEnabledForModals();
  };

  const toggleMapHelper = (): boolean => {
    if (!ui.isEntered() || gameEnded || removalActive || ui.isPaparazziOpen() || ui.isArcadeOpen()) {
      return false;
    }
    const next = !ui.isMapOpen();
    ui.setMapOpen(next);
    if (next) {
      ui.updateMapPlayer(camera.position.x, camera.position.z, player.getFootElevation());
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
    syncPlayerEnabledForModals();
    return next;
  };

  const triggerPaparazziSequence = (
    headline?: string,
    isGameOver = false
  ): PaparazziSnapshot => {
    lastAutoPaparazziTime = elapsed;
    ui.triggerFlashEffect();
    audio.playCameraFlashSfx();
    npcs.triggerPaparazziFlash();

    const snapshot = getPaparazziStudio().capture(player.getLoadout(), headline);
    if (isGameOver) {
      lastKickoutSnapshot = snapshot;
    }
    player.setEnabled(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    ui.showPaparazziModal(snapshot, { isGameOver });
    return snapshot;
  };

  const triggerPhotoBoothSequence = (): PaparazziSnapshot => {
    ui.triggerFlashEffect();
    audio.playCameraFlashSfx();
    const snapshot = getPaparazziStudio().capturePhotoBoothStrip(player.getLoadout());
    player.setEnabled(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    ui.showPaparazziModal(snapshot, { isGameOver: false });
    return snapshot;
  };

  const triggerHypeBurstSequence = (): void => {
    club.triggerHypeBurst();
    npcs.triggerHypeReaction();
    audio.playHypeCannonSfx();
  };

  const giveAccessoryHelper = (
    item: 'glowstick' | 'vip-pass' | 'backstage-pass' | 'shades',
    colorHex?: number
  ): void => {
    player.giveAccessory(item, colorHex);
    audio.playUiSfx();
    ui.setLoadoutPills(player.getLoadout());
  };

  const toggleShadesVisorHelper = (): boolean => {
    if (!player.getLoadout().hasShades) {
      ui.showToast('Pick up the Club Shades in the Backstage Green Room first!', 3400);
      return false;
    }
    shadesVisorActive = !shadesVisorActive;
    ui.setShadesVisorActive(shadesVisorActive);
    audio.playUiSfx();
    ui.showToast(
      shadesVisorActive ? 'Club Shades Neon Visor: ON' : 'Club Shades Neon Visor: OFF',
      2800
    );
    return shadesVisorActive;
  };

  const toggleCoatCheckHelper = (): { checked: boolean; ticketNumber: number | null } => {
    const res = player.toggleCoatCheck();
    world.setCoatChecked(res.checked);
    npcs.triggerCoatCheckAction();
    audio.playCoatCheckSfx();
    ui.setLoadoutPills(player.getLoadout());
    if (res.checked) {
      markMilestoneHelper('coat-check');
    }
    return res;
  };

  const cycleLightingProgramHelper = (): { id: LightingProgram; label: string } => {
    const prog = club.cycleLightingProgram();
    audio.playLightingSwitchSfx();
    ui.showToast(`Lighting Program: ${prog.label}`, 3600);
    markMilestoneHelper('dmx-console');
    return prog;
  };

  const toggleDanceHelper = (): boolean => {
    if (removalActive || gameEnded) return false;
    const currentlyDancing = player.getLoadout().isDancing;
    if (currentlyDancing) {
      player.setDancing(false);
      ui.setDancingIndicator(false);
      ui.showToast('Stopped dancing.', 2800);
      return false;
    }
    if (camera.position.z > 9.5) {
      ui.showToast('Step inside the club to hit the dance floor!', 3200);
      return false;
    }
    const partner = npcs.startPartnerDance(camera.position);
    player.setDancing(true);
    ui.setDancingIndicator(true, partner);
    audio.playUiSfx();
    if (partner) {
      ui.showToast(`Dancing with ${partner} on the floor!`, 3800);
      markMilestoneHelper('partner-dance');
    } else {
      ui.showToast('Grooving solo to the beat! Press [V] to stop.', 3400);
    }
    return true;
  };

  const setCostumeHelper = (costume: CostumeId): void => {
    player.setCostume(costume);
    ui.setSelectedCostume(costume);
  };

  const cycleCostumeHelper = (): CostumeId => {
    const next = player.cycleCostume();
    ui.setSelectedCostume(next);
    audio.playUiSfx();
    ui.showToast(`Wardrobe Swap: ${COSTUME_NAMES[next]}!`, 3400);
    return next;
  };

  const openArcadeRhythmHelper = (cabinetName: string): void => {
    if (removalActive || gameEnded) return;
    player.setEnabled(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    ui.openArcadeModal(cabinetName);
    markMilestoneHelper('arcade-play');
  };

  const callCabEndingHelper = (): void => {
    if (removalActive || gameEnded) return;
    gameEnded = true;
    audioExt.playSfx('cab');
    player.setControlLocked(true);
    player.setEnabled(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    const snapshot = getPaparazziStudio().capture(
      player.getLoadout(),
      'LEFT VELVET PULSE IN STYLE!'
    );
    ui.showNightRecap(snapshot, player.getLoadout(), getNightStats());
  };

  const resetForNewNight = (): void => {
    gameEnded = false;
    removalActive = false;
    removalTimer = 0;
    removalTeleported = false;
    removalBlink = 0;
    lastKickoutSnapshot = null;
    hasEnteredClub = false;
    vipAccess = false;
    shadesVisorActive = false;
    nightMinutes = 0;
    milestones.clear();
    visitedZones.clear();
    visitedZones.add('exterior');

    const vipDoor = world.doors.find((d) => d.id === 'vip');
    if (vipDoor) {
      vipDoor.locked = true;
      vipDoor.setOpen(false);
    }
    world.setCoatChecked(false);
    npcs.endBouncerRemoval();
    player.resetForNewNight();

    ui.setShadesVisorActive(false);
    ui.setDancingIndicator(false);
    ui.setLoadoutPills(player.getLoadout());
    ui.setIntoxicationHUD(player.getIntoxication(), false);
    const clock = formatNightClock(0);
    ui.updateNightClock(clock.label, clock.phase);
    syncNightStatsUI();
    ui.setPauseVisible(false);
    player.setEnabled(true);
    ui.showToast('Fresh night at VELVET PULSE — doors open at 11:00 PM!', 4200);
  };

  const startBouncerRemovalSequence = (): void => {
    if (removalActive) return;
    removalActive = true;
    removalTimer = 0;
    removalTeleported = false;
    removalTargetYaw = player.yaw;
    removalBlink = 0;

    if (ui.isPaparazziOpen()) {
      ui.hidePaparazziModal();
    }
    if (ui.isMapOpen()) {
      ui.setMapOpen(false);
    }
    if (ui.isArcadeOpen()) {
      ui.closeArcadeModal();
    }
    ui.setPauseVisible(false);

    player.setIsBeingRemoved(true);
    player.setControlLocked(true);
    player.clearHeldDrink();
    ui.setLoadoutPills(player.getLoadout());
    ui.setInteractPrompt(null);

    audio.playBouncerEscortSfx();
    npcs.startBouncerRemoval(camera.position, player.yaw);
    ui.showToast(
      "Bouncer: That's 10 drinks — you're cut off. Come on, time for some fresh air.",
      5200
    );
  };

  const interactionCtx: InteractionContext = {
    showToast: (text: string, duration?: number) => ui.showToast(text, duration),
    giveDrink: (drinkName: string, colorHex: number) => {
      player.giveDrink(drinkName, colorHex);
      npcsExt.triggerBartenderServe(camera.position.y > 2.5);
      audio.playDrinkSfx();
      ui.setLoadoutPills(player.getLoadout());
    },
    cycleTrack: () => {
      const next = audio.cycleTrack();
      audio.playUiSfx();
      return next;
    },
    setVipAccess: (granted: boolean) => {
      vipAccess = granted;
      const vipDoor = world.doors.find((d) => d.id === 'vip');
      if (vipDoor) {
        vipDoor.locked = !granted;
        if (granted) vipDoor.setOpen(true);
      }
      if (granted) {
        markMilestoneHelper('vip-access');
      }
    },
    hasVipAccess: () => vipAccess,
    giveAccessory: giveAccessoryHelper,
    triggerHypeBurst: triggerHypeBurstSequence,
    triggerPaparazzi: (headline?: string) => {
      triggerPaparazziSequence(headline);
    },
    soberUp: (drinksAmount: number) => {
      const nextState = player.soberUp(drinksAmount);
      audio.playUiSfx();
      ui.setIntoxicationHUD(nextState, player.isSoberingUp());
    },
    getIntoxication: () => player.getIntoxication(),
    toggleCoatCheck: toggleCoatCheckHelper,
    cycleLightingProgram: cycleLightingProgramHelper,
    playSfx: (sfx) => {
      audioExt.playSfx(sfx);
      if (sfx === 'scratch') {
        npcsExt.triggerRubyScratchReaction?.();
      }
    },
    setRomancePartner: (name: string) => {
      player.setRomancePartner(name);
      ui.setLoadoutPills(player.getLoadout());
      if (name) {
        markMilestoneHelper('romance');
      }
    },
    consumeDrinkForGift: () => {
      const gifted = player.consumeDrinkForGift();
      if (gifted) {
        ui.setLoadoutPills(player.getLoadout());
      }
      return gifted;
    },
    toggleDance: toggleDanceHelper,
    cycleCostume: cycleCostumeHelper,
    triggerPhotoBooth: () => {
      triggerPhotoBoothSequence();
    },
    openArcadeRhythm: openArcadeRhythmHelper,
    callCabEnding: callCabEndingHelper,
    unlockBonusTrack: () => {
      const unlocked = audioExt.unlockBonusTrack ? audioExt.unlockBonusTrack() : true;
      if (unlocked) {
        markMilestoneHelper('vinyl-secret');
      }
      return unlocked;
    },
    toggleShadesVisor: toggleShadesVisorHelper,
    triggerBottleService: () => {
      audioExt.playSfx('sparkler');
      npcsExt.triggerBottleServiceReaction?.();
      ui.showToast('VIP Bottle Service arrives — sparklers blazing across the lounge!', 4200);
    },
    triggerDjBuildup: () => {
      audioExt.triggerBuildupDrop?.();
      club.triggerHypeBurst();
      npcs.triggerHypeReaction();
      ui.showToast('DJ Booth: Triggering filter riser & beat drop!', 3600);
    },
    nudgeDjTempo: () => {
      const bpm = audioExt.nudgeTempo ? audioExt.nudgeTempo() : audio.state.bpm;
      audio.playUiSfx();
      ui.showToast(`DJ Booth: Tempo nudged to ${bpm} BPM`, 3000);
      return bpm;
    },
    triggerDjCuePad: (padIndex: number) => {
      audioExt.triggerCuePad?.(padIndex);
      audioExt.playSfx('cue');
    },
    markMilestone: markMilestoneHelper,
    getPlayerElevation: () => player.getFootElevation(),
  };

  player = new PlayerController(camera, canvas, {
    onInteract: (item) => {
      item.onInteract(interactionCtx);
    },
    onSipDrink: (drinkName, sipsRemaining, finished) => {
      audio.playDrinkSfx();
      ui.setLoadoutPills(player.getLoadout());
      if (finished) {
        ui.showToast(
          `Finished your ${drinkName} — head back to the bar for another!`,
          4200
        );
      } else {
        const sipText = sipsRemaining === 1 ? '1 sip left' : `${sipsRemaining} sips left`;
        ui.showToast(`Sipping ${drinkName}... (${sipText})`, 3200);
      }
    },
    onPointerLockChange: (locked) => {
      if (locked) {
        if (gameEnded || removalActive || ui.isAnyModalOpen()) {
          document.exitPointerLock?.();
          return;
        }
        wasPointerLocked = true;
        setPauseState(false);
      } else if (
        wasPointerLocked &&
        ui.isEntered() &&
        !ui.isAnyModalOpen() &&
        !removalActive &&
        !gameEnded
      ) {
        setPauseState(true);
      }
    },
    onIntoxicationChange: (state, newlyReachedStage, soberingUp) => {
      ui.setIntoxicationHUD(state, Boolean(soberingUp));
      if (newlyReachedStage && STAGE_TOASTS[newlyReachedStage]) {
        ui.showToast(STAGE_TOASTS[newlyReachedStage]!, 4400);
      }
    },
    onMaxIntoxication: () => {
      startBouncerRemovalSequence();
    },
    onToggleDance: () => {
      toggleDanceHelper();
    },
    onDanceAutoStopped: () => {
      ui.setDancingIndicator(false);
    },
  });

  const enterClub = (requestLock = true): void => {
    if (!ui.isEntered()) {
      ui.hideLanding();
      player.teleport(PLAYER_SPAWN.x, PLAYER_SPAWN.y, PLAYER_SPAWN.z, 0, 0);
      ui.showToast('Welcome to VELVET PULSE — Approach the bouncer or entrance doors.', 4500);
    }
    setPauseState(false);
    audio.start().catch(() => {
      // AudioContext may remain suspended in headless mode without gesture
    });
    if (requestLock) {
      player.requestPointerLock();
    }
  };

  const toggleQuality = (): boolean => {
    highQuality = !highQuality;
    bloomPass.enabled = highQuality;
    const pr = highQuality ? Math.min(window.devicePixelRatio || 1, 1.75) : 1;
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
    ui.setQualityState(highQuality);
    ui.showToast(
      highQuality ? 'Graphics: High (Neon Bloom On)' : 'Graphics: Performance (Bloom Off)',
      3200
    );
    return highQuality;
  };

  ui = new ClubUI(hudRoot, {
    onEnter: () => enterClub(true),
    onResume: () => {
      setPauseState(false);
      player.requestPointerLock();
    },
    onToggleMute: () => audio.toggleMute(),
    onVolumeChange: (v) => audio.setVolume(v),
    onSensitivityChange: (s) => player.setMouseSensitivity(s),
    onToggleInvertY: () => {
      const next = !player.getInvertY();
      player.setInvertY(next);
      return next;
    },
    onToggleComfortMode: () => {
      const next = !player.getComfortMode();
      player.setComfortMode(next);
      ui.showToast(
        next ? 'Comfort Mode: ON (Reduced motion & sway)' : 'Comfort Mode: OFF',
        3000
      );
      return next;
    },
    onCycleTrack: () => audio.cycleTrack(),
    onToggleQuality: () => toggleQuality(),
    onSelectCostume: (costume) => setCostumeHelper(costume),
    onCycleCostume: () => cycleCostumeHelper(),
    onToggleMap: () => {
      toggleMapHelper();
    },
    onCloseArcade: (finalScore, highScore) => {
      if (finalScore > 0) {
        ui.showToast(`Neon Arcade Score: ${finalScore} PTS (Best: ${highScore})`, 3600);
      }
      syncNightStatsUI();
      syncPlayerEnabledForModals();
    },
    onArcadeHitSfx: () => audioExt.playSfx('arcade'),
    onPlayAgain: () => resetForNewNight(),
    onTouchMove: (x, y) => player.setTouchMove(x, y),
    onTouchLook: (dx, dy) => player.applyTouchLook(dx, dy),
    onTouchInteract: () => player.triggerFocusedInteract(),
    onTouchSip: () => player.sipDrink(),
    onTouchDance: () => toggleDanceHelper(),
    onTouchPause: () => setPauseState(!ui.isPauseVisible()),
    onDismissPaparazzi: (wasGameOver) => {
      if (wasGameOver) {
        gameEnded = true;
        player.setControlLocked(true);
        player.setEnabled(false);
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        if (lastKickoutSnapshot) {
          ui.showGameOver(lastKickoutSnapshot, player.getLoadout(), getNightStats());
        }
        return;
      }
      syncPlayerEnabledForModals();
    },
  });

  // Sync initial comfort mode (respecting prefers-reduced-motion)
  ui.setComfortModeState(player.getComfortMode());

  // Global hotkeys (strictly ignoring OS meta/ctrl/alt shortcuts!)
  const onGlobalKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!ui.isEntered() || e.repeat || gameEnded) return;

    // Handle Arcade rhythm mini-game keys first
    if (ui.isArcadeOpen()) {
      if (e.code === 'Escape') {
        ui.closeArcadeModal();
      } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        e.preventDefault();
        ui.handleArcadeHit();
      }
      return;
    }

    if (e.code === 'Escape' && ui.isPaparazziOpen()) {
      ui.hidePaparazziModal();
      return;
    }

    if (e.code === 'Tab' && !ui.isPaparazziOpen() && !removalActive) {
      e.preventDefault();
      toggleMapHelper();
      return;
    }

    if (e.code === 'Escape' && ui.isMapOpen()) {
      toggleMapHelper();
      return;
    }

    if (ui.isPaparazziOpen() || ui.isMapOpen() || removalActive) return;

    // Don't hijack letter keys while focused on sliders/inputs except Escape
    const tag = (e.target as HTMLElement | null)?.tagName;
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && e.code !== 'Escape') {
      return;
    }

    if (e.code === 'KeyM') {
      const muted = audio.toggleMute();
      ui.setMutedState(muted);
      ui.showToast(muted ? 'Audio Muted' : 'Audio Unmuted', 3200);
    } else if (e.code === 'KeyT') {
      const next = audio.cycleTrack();
      audio.playUiSfx();
      ui.showToast(`DJ Track: ${next}`, 3500);
    } else if (e.code === 'KeyQ') {
      toggleQuality();
    } else if (e.code === 'KeyB') {
      ui.toggleStampDrawer();
    } else if (e.code === 'KeyG' && player.getLoadout().hasShades) {
      toggleShadesVisorHelper();
    } else if (e.code === 'Escape' && !player.isPointerLocked()) {
      setPauseState(!ui.isPauseVisible());
    }
  };
  window.addEventListener('keydown', onGlobalKeyDown);

  // Resize handler
  const onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    intoxicationPass.setAspect(w / Math.max(1, h));
  };
  window.addEventListener('resize', onResize);

  // Debug & Automation Hooks (gated behind DEV or ?debug=1)
  let currentFps = 60;
  let latestAudioState = audio.state;

  const teleportHelper = (x: number, y: number, z: number, yaw?: number, pitch?: number) => {
    player.teleport(x, y, z, yaw, pitch);
    if (z < 5.2) {
      hasEnteredClub = true;
    }
  };

  const debugEnabled =
    import.meta.env.DEV ||
    (typeof window !== 'undefined' && window.location.search.includes('debug'));

  if (debugEnabled) {
    window.__enterClub = () => enterClub(false);
    window.__teleport = teleportHelper;
    window.__clubDebug = {
      enter: () => enterClub(false),
      teleport: teleportHelper,
      interact: (id?: string) => {
        if (id) {
          const target = allInteractables.find((item) => item.id === id);
          if (!target) return false;
          target.onInteract(interactionCtx);
          return true;
        }
        return player.triggerFocusedInteract();
      },
      sip: (allowImmediate = false) => player.sipDrink(allowImmediate),
      cycleTrack: () => {
        const next = audio.cycleTrack();
        ui.showToast(`DJ Track: ${next}`, 3500);
        return next;
      },
      setDoorOpen: (id, open) => {
        const door = world.doors.find((d) => d.id === id);
        if (!door) return false;
        if (open) door.locked = false;
        door.setOpen(open);
        return true;
      },
      giveAccessory: giveAccessoryHelper,
      triggerHypeBurst: triggerHypeBurstSequence,
      triggerPaparazzi: (headline?: string) => triggerPaparazziSequence(headline),
      triggerPhotoBooth: () => triggerPhotoBoothSequence(),
      dismissPaparazzi: () => ui.hidePaparazziModal(),
      toggleCoatCheck: toggleCoatCheckHelper,
      cycleLightingProgram: cycleLightingProgramHelper,
      setCostume: setCostumeHelper,
      cycleCostume: cycleCostumeHelper,
      toggleDance: toggleDanceHelper,
      toggleMap: toggleMapHelper,
      toggleShadesVisor: toggleShadesVisorHelper,
      setPauseVisible: setPauseState,
      openArcadeRhythm: (cabinetName = 'NEON DRIFT') => openArcadeRhythmHelper(cabinetName),
      callCabEnding: callCabEndingHelper,
      markMilestone: markMilestoneHelper,
      getNightStats,
      triggerBrawl: () => npcs.triggerBrawl(),
      setDrinks: (count: number) => player.setDrinksConsumed(count, false),
      setTimeSinceSip: (seconds: number) => player.setTimeSinceSip(seconds),
      simulateSobering: (seconds: number) => player.simulateSobering(seconds),
      getIntoxication: () => player.getIntoxication(),
      getLoadout: () => player.getLoadout(),
      getCollisionAudit: () => {
        const npcAudit = npcs.getCollisionAudit();
        const circles = npcs.getCollisionCircles();
        const px = player.position.x;
        const py = player.position.y;
        const pz = player.position.z;
        let nearestId = '';
        let nearestDist = Infinity;
        let nearestMinAllowed = 0;

        for (let i = 0; i < circles.length; i++) {
          const c = circles[i];
          if (!c.active || Math.abs(py - c.y) >= 1.25) continue;
          const d = Math.hypot(px - c.x, pz - c.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearestId = c.id;
            nearestMinAllowed = PLAYER_RADIUS + c.radius;
          }
        }

        return {
          ...npcAudit,
          playerPos: {
            x: Number(px.toFixed(3)),
            y: Number(py.toFixed(3)),
            z: Number(pz.toFixed(3)),
          },
          nearestNpc: nearestId
            ? {
                id: nearestId,
                dist: Number(nearestDist.toFixed(3)),
                minAllowed: Number(nearestMinAllowed.toFixed(3)),
                penetrating: nearestDist < nearestMinAllowed - 0.03,
              }
            : null,
        };
      },
      getState: () => ({
        entered: ui.isEntered(),
        paused: ui.isPauseVisible(),
        hasEnteredClub,
        paparazziOpen: ui.isPaparazziOpen(),
        mapOpen: ui.isMapOpen(),
        arcadeOpen: ui.isArcadeOpen(),
        gameEnded,
        shadesVisorActive,
        comfortMode: player.getComfortMode(),
        position: {
          x: Number(camera.position.x.toFixed(3)),
          y: Number(camera.position.y.toFixed(3)),
          z: Number(camera.position.z.toFixed(3)),
        },
        yaw: Number(player.yaw.toFixed(3)),
        pitch: Number(player.pitch.toFixed(3)),
        vipAccess,
        heldDrink: player.getHeldDrink(),
        loadout: player.getLoadout(),
        intoxication: player.getIntoxication(),
        soberingUp: player.isSoberingUp(),
        lightingProgram: club.getLightingProgram(),
        nightStats: getNightStats(),
        focusedInteractable: player.getFocusedInteractable()?.id ?? null,
        doors: world.doors.map((d) => ({
          id: d.id,
          isOpen: d.isOpen,
          openness: Number(d.openness.toFixed(2)),
          locked: d.locked,
        })),
        audio: latestAudioState,
        npcCount: npcs.npcCount,
        fps: Math.round(currentFps),
        bloomEnabled: highQuality,
      }),
    };
  }

  // Main Animation Loop (clamped dt <= 0.05s, frozen to 0 while paused!)
  const forwardVec = new THREE.Vector3();
  const exteriorFogColor = new THREE.Color(0x060612);
  const interiorFogColor = new THREE.Color(0x0a0514);
  const backroomsFogColor = new THREE.Color(0x0c0812);
  let lastTime = performance.now();
  let animFrameId = 0;

  const tick = (now: number): void => {
    animFrameId = requestAnimationFrame(tick);

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const frameDt = Math.min(Math.max(rawDt, 0.001), 0.05);
    if (rawDt > 0.0001) {
      currentFps += (1 / rawDt - currentFps) * 0.08;
    }

    const isPaused = ui.isPauseVisible() || ui.isMapOpen();
    const isModalFreeze = isPaused || ui.isArcadeOpen() || ui.isPaparazziOpen() || gameEnded;
    const simDt = isModalFreeze ? 0 : frameDt;

    elapsed += simDt;

    // Advance Night Progression Clock (11:00 PM -> 3:30 AM) while actively playing
    if (ui.isEntered() && simDt > 0 && !removalActive) {
      nightMinutes = Math.min(270, nightMinutes + simDt * 0.36);
      const clock = formatNightClock(nightMinutes);
      ui.updateNightClock(clock.label, clock.phase);
      // Subtle atmospheric mood shift across the night (peak hour slightly brighter, after-hours deeper)
      const peakWeight = 1 - Math.abs(nightMinutes - 135) / 135;
      renderer.toneMappingExposure = 1.15 + peakWeight * 0.07;
    }

    // Subtle cinematic breathing on landing screen before entering
    if (!ui.isEntered()) {
      camera.position.set(
        Math.sin(elapsed * 0.28) * 0.45,
        1.78 + Math.sin(elapsed * 0.55) * 0.05,
        17.2 + Math.cos(elapsed * 0.22) * 0.25
      );
      camera.lookAt(0, 2.35, 10.0);
    }

    // Advance Bouncer Removal Sequence if active
    if (removalActive && simDt > 0) {
      removalTimer += simDt;
      if (!removalTeleported) {
        player.steerLookToward(removalTargetYaw, 0.04, simDt);

        if (removalTimer > 1.0) {
          const closeT = THREE.MathUtils.clamp((removalTimer - 1.0) / 1.35, 0, 1);
          removalBlink = closeT * closeT * (3 - 2 * closeT);
        }

        if (removalTimer >= 2.35) {
          removalTeleported = true;
          removalBlink = 1.0;
          const extDoor = world.doors.find((d) => d.id === 'exterior');
          extDoor?.pulseOpenForNPC(3.5);
          player.teleport(0, 1.68, 14.8, 0, 0.02);
          npcs.endBouncerRemoval();
          lastAutoPaparazziTime = elapsed;
        }
      } else {
        const openT = THREE.MathUtils.clamp((removalTimer - 2.35) / 1.5, 0, 1);
        removalBlink = 1 - openT * openT * (3 - 2 * openT);

        if (removalTimer >= 3.85) {
          removalActive = false;
          removalBlink = 0;
          player.setControlLocked(true);
          player.setEnabled(false);
          ui.showToast(
            "Security escorted you out to the curb — your night at Velvet Pulse is over!",
            5200
          );
          triggerPaparazziSequence('ESCORTED OUT OF VELVET PULSE AFTER 10 DRINKS!', true);
        }
      }
    }

    const intoxState = player.getIntoxication();
    player.getForward(forwardVec);

    // Update spatial club audio & beat analyzer (including Arcade & Ruby doors!)
    const extOpen = world.getDoorOpenness('exterior');
    const vestOpen = world.getDoorOpenness('vestibule');
    const backstageOpen = world.getDoorOpenness('backstage');
    const restroomsOpen = world.getDoorOpenness('restrooms');
    const arcadeOpen = world.getDoorOpenness('arcade');
    const rubyOpen = world.getDoorOpenness('ruby');
    const audioDt = isPaused ? 0 : frameDt;
    latestAudioState = audioExt.update(
      audioDt,
      camera.position,
      forwardVec,
      extOpen,
      vestOpen,
      backstageOpen,
      restroomsOpen,
      intoxState.level,
      arcadeOpen,
      rubyOpen
    );

    if (ui.isArcadeOpen()) {
      ui.updateArcadeRhythm(frameDt, latestAudioState);
    }

    // Track visited zones & auto-award all-zones milestone
    if (ui.isEntered() && !visitedZones.has(latestAudioState.acousticZone)) {
      visitedZones.add(latestAudioState.acousticZone);
      syncNightStatsUI();
      if (visitedZones.size >= 7) {
        markMilestoneHelper('all-zones');
      }
    }

    // Update player movement, collisions, interactables, drink & glowstick (frozen when paused)
    if (ui.isEntered()) {
      player.update(
        simDt,
        allColliders,
        allInteractables,
        latestAudioState,
        elapsed,
        npcs.getCollisionCircles()
      );

      const focused = player.getFocusedInteractable();
      const label =
        !ui.isAnyModalOpen() && !removalActive && !gameEnded && focused
          ? focused.getLabel
            ? focused.getLabel()
            : focused.label
          : null;
      ui.setInteractPrompt(label);

      if (camera.position.z < 5.2) {
        hasEnteredClub = true;
      }

      if (
        hasEnteredClub &&
        !removalActive &&
        !gameEnded &&
        !isModalFreeze &&
        camera.position.z > 11.6 &&
        camera.position.z < 17.5 &&
        Math.abs(camera.position.x) < 5.5 &&
        elapsed - lastAutoPaparazziTime > 25
      ) {
        hasEnteredClub = false;
        triggerPaparazziSequence();
      }
    }

    // Update world, club lighting, and NPCs (frozen when simDt === 0)
    if (simDt > 0) {
      world.update(simDt, latestAudioState, elapsed, camera.position);
      if (world.consumeCarHornEvent()) {
        audio.playCarHornSfx();
      }

      for (const d of world.doors) {
        const prev = doorLastOpen.get(d.id);
        if (prev !== undefined && prev !== d.isOpen) {
          doorLastOpen.set(d.id, d.isOpen);
          if (camera.position.distanceTo(d.position) < 12) {
            audio.playDoorSfx(d.isOpen);
          }
        }
      }

      club.update(simDt, latestAudioState, elapsed);
      npcs.update(
        simDt,
        latestAudioState,
        elapsed,
        camera.position,
        intoxState.level,
        player.getLoadout().isDancing
      );

      const brawlEvent = npcs.consumeBrawlEvent();
      if (brawlEvent) {
        if (brawlEvent.type === 'whistle') {
          audioExt.playSfx('whistle');
        }
        ui.showToast(brawlEvent.message, 4600);
      }

      // Smooth atmospheric fog adaptation across all club zones
      const zone = latestAudioState.acousticZone;
      const targetFogDensity =
        zone === 'interior'
          ? 0.015
          : zone === 'ruby'
            ? 0.016
            : zone === 'mezzanine'
              ? 0.013
              : zone === 'arcade'
                ? 0.011
                : 0.01;
      const targetFogColor =
        zone === 'interior' || zone === 'mezzanine' || zone === 'ruby'
          ? interiorFogColor
          : zone === 'backrooms' || zone === 'arcade'
            ? backroomsFogColor
            : exteriorFogColor;
      fog.density += (targetFogDensity - fog.density) * (1 - Math.exp(-3.5 * simDt));
      fog.color.lerp(targetFogColor, 1 - Math.exp(-3.5 * simDt));
    }

    // Periodic heavy woozy eyelid blink dips at sloshed/blackout (suppressed in Comfort Mode)
    let blink = removalBlink;
    if (
      !removalActive &&
      !gameEnded &&
      !ui.isAnyModalOpen() &&
      !player.getComfortMode() &&
      intoxState.level > 0.7
    ) {
      const heavyStrength = (intoxState.level - 0.7) / 0.3;
      const cycle = elapsed % 5.8;
      if (cycle < 1.15) {
        const wave = Math.sin((cycle / 1.15) * Math.PI);
        blink = Math.max(blink, Math.pow(wave, 1.8) * (0.28 + heavyStrength * 0.34));
      }
    }

    const visorStrength = shadesVisorActive ? 1 : 0;
    intoxicationPass.update(
      elapsed,
      intoxState.level,
      latestAudioState.bass,
      blink,
      player.getComfortMode(),
      visorStrength
    );

    // Update live HUD
    ui.updateAudioHUD(latestAudioState);

    // Render: use EffectComposer whenever bloom, intoxication shader, blink, or shades visor is active
    const needsPost =
      highQuality || intoxState.level >= 0.005 || blink >= 0.005 || visorStrength >= 0.005;
    bloomPass.enabled = highQuality;
    if (needsPost) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  };

  // Full cleanup lifecycle on unload
  const disposeAll = (): void => {
    cancelAnimationFrame(animFrameId);
    window.removeEventListener('keydown', onGlobalKeyDown);
    window.removeEventListener('resize', onResize);
    player.dispose();
    ui.dispose();
    paparazziStudio?.dispose();
    intoxicationPass.dispose();
    audioExt.dispose?.();
    (world as DisposableModule).dispose?.();
    (club as DisposableModule).dispose?.();
    npcsExt.dispose?.();
    textures.dispose?.();
    msaaTarget.dispose();
    composer.dispose();
    renderer.dispose();
  };
  window.addEventListener('beforeunload', disposeAll, { once: true });

  animFrameId = requestAnimationFrame(tick);
}

bootstrap();
