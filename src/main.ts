import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { createTextureLibrary } from './engine/textures';
import { AdaptiveResolution, MobileFramePacer, renderRatioLimit } from './engine/renderPerformance';
import { PlayerController } from './engine/player';
import { ClubUI } from './engine/ui';
import { getBrowserStorage, loadSettings, saveSettings } from './engine/settings';
import { createEventBus, ENDING_IDS, type EndingId } from './engine/events';
import { ProfileStore, countEndingsSeen, type PlayerProfile } from './engine/profile';
import {
  CLOSING_MINUTES,
  LIGHTS_UP_SECONDS,
  advanceNightClock,
  formatNightClock,
} from './engine/nightClock';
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
  PlayerCombatState,
  PlayerLoadout,
  SfxId,
} from './types';

// Forward-compatible extended interfaces while parallel peer modules converge
interface ExtendedAudioEngine {
  setSpeakerPositions?: (positions: THREE.Vector3[]) => void;
  unlockBonusTrack?: () => boolean;
  setClosingDuck?: (level: number) => void;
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
    rubyDoorOpen?: number,
    koDazeLevel?: number
  ) => ReturnType<ClubAudioEngine['update']>;
  dispose?: () => void;
}

interface ProvokeResult {
  id?: string;
  npcId?: string;
  name?: string;
  npcName?: string;
  stage: 'disagreement' | 'brawl';
  line?: string;
  message?: string;
}

interface PunchHitResult {
  hit?: boolean;
  id?: string;
  npcId?: string;
  name?: string;
  npcName?: string;
  damage?: number;
  line?: string;
}

interface IncomingNpcSwing {
  attackerId: string;
  attackerName: string;
  damage: number;
}

interface ExtendedNPCSystem {
  triggerBartenderServe: (isSkyBar?: boolean) => void;
  triggerBottleServiceReaction?: () => void;
  triggerRubyScratchReaction?: () => void;
  provokeNearestNPC?: (playerPos: THREE.Vector3) => ProvokeResult | null;
  landPlayerPunch?: (
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3
  ) => PunchHitResult | null;
  consumeIncomingNpcSwing?: () => IncomingNpcSwing | null;
  alertIndoorSecurity?: (playerPos: THREE.Vector3) => void;
  ejectBrawlToStreet?: (npcId?: string | null) => void;
  knockoutNPC?: (npcId: string) => void;
  cancelPlayerCombat?: () => void;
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
      setNightMinutes: (minutes: number) => void;
      getProfile: () => PlayerProfile;
      triggerBrawl: () => boolean;
      provokeNearest: () => PlayerCombatState;
      throwPunch: (allowImmediate?: boolean) => { swung: boolean; hit: boolean; combat: PlayerCombatState };
      setBlocking: (blocking: boolean) => boolean;
      getCombatState: () => PlayerCombatState;
      shakeOffKo: () => void;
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
        koModalOpen: boolean;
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
        combat: PlayerCombatState;
        soberingUp: boolean;
        lightingProgram: { id: LightingProgram; label: string };
        nightStats: NightStats;
        focusedInteractable: string | null;
        doors: Array<{ id: string; isOpen: boolean; openness: number; locked: boolean }>;
        audio: ReturnType<ClubAudioEngine['update']>;
        npcCount: number;
        fps: number;
        bloomEnabled: boolean;
        renderPixelRatio: number;
        mobileRendering: boolean;
        drawCalls: number;
        triangles: number;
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

function bootstrap(): void {
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;

  // Coarse-primary-pointer devices use a sustained mobile GPU budget. No UA sniffing.
  const mobileRendering = window.matchMedia('(pointer: coarse)').matches;
  document.documentElement.classList.toggle('vp-mobile-render', mobileRendering);
  const settingsStorage = getBrowserStorage();
  const savedSettings = loadSettings(settingsStorage);
  let highQuality = mobileRendering
    ? savedSettings.mobileHighQuality ?? false
    : savedSettings.highQuality ?? true;
  const ratioLimit = () => renderRatioLimit(mobileRendering, highQuality, window.devicePixelRatio || 1);
  const adaptiveResolution = new AdaptiveResolution(ratioLimit());
  const mobilePacer = new MobileFramePacer();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobileRendering,
    powerPreference: 'high-performance',
  });
  const initialPixelRatio = adaptiveResolution.ratio;
  renderer.setPixelRatio(initialPixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !mobileRendering;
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
      samples: mobileRendering ? 0 : 4,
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

  const sizeMobileBloom = (): void => {
    if (!mobileRendering) return;
    bloomPass.setSize(
      Math.max(1, Math.floor(window.innerWidth * adaptiveResolution.ratio * 0.5)),
      Math.max(1, Math.floor(window.innerHeight * adaptiveResolution.ratio * 0.5))
    );
  };
  sizeMobileBloom();
  bloomPass.enabled = highQuality;
  const applyRenderRatio = (ratio: number): void => {
    if (renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
    sizeMobileBloom();
  };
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

  // Game event bus (MAT-832) + lifetime player profile (MAT-825)
  const gameEvents = createEventBus();
  const profileStore = new ProfileStore(getBrowserStorage());
  profileStore.attach(gameEvents);
  let nightStarted = false;
  let nightEndRecorded = false;

  // Closing time house-lights sequence (MAT-833)
  let closingActive = false;
  let closingTimer = 0;
  let lastCallAnnounced = false;

  // Bouncer removal cinematic sequence (10/10 drinks -> permanent Game Over)
  let removalActive = false;
  let removalTimer = 0;
  let removalTeleported = false;
  let removalTargetYaw = 0;
  let removalBlink = 0;
  let gameEnded = false;
  let lastKickoutSnapshot: PaparazziSnapshot | null = null;

  // Zero-Gore Disagreement -> Brawl -> Indoor Security Eject / Outdoor KO State Machine
  const combat: PlayerCombatState = {
    active: false,
    stage: 'none',
    opponentId: null,
    opponentName: null,
    playerComposure: 100,
    opponentComposure: 100,
    indoorPunchesThrown: 0,
    isBlocking: false,
    koDazeLevel: 0,
  };
  let brawlEjectActive = false;
  let brawlEjectTimer = 0;
  let brawlEjectTeleported = false;
  let brawlEjectTargetYaw = 0;
  let brawlEjectBlink = 0;
  let brawlEjectOpponentId: string | null = null;
  let brawlLockoutTimer = 0;

  let playerKoActive = false;
  let playerKoTimer = 0;
  let playerKoModalShown = false;
  let playerKoBlink = 0;
  let playerKoRecovering = false;
  let opponentKoPaparazziTimer = -1;

  // Build procedural textures & all simulation modules
  const textures = createTextureLibrary(renderer, mobileRendering ? 2 : 8);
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

  const cloneCombatState = (): PlayerCombatState => ({
    active: combat.active,
    stage: combat.stage,
    opponentId: combat.opponentId,
    opponentName: combat.opponentName,
    playerComposure: Number(combat.playerComposure.toFixed(1)),
    opponentComposure: Number(combat.opponentComposure.toFixed(1)),
    indoorPunchesThrown: combat.indoorPunchesThrown,
    isBlocking: combat.isBlocking,
    koDazeLevel: Number(combat.koDazeLevel.toFixed(3)),
  });

  const syncCombatUI = (): void => {
    if (!ui) return;
    ui.updateCombatHUD(combat, camera.position.z < 10.0);
  };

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
    gameEvents.emit('milestone:unlocked', { id, total: milestones.size });
    syncNightStatsUI();
    ui.pulseStampBadge();
    ui.showToast(`Stamp Unlocked (${milestones.size}/10): ${MILESTONE_LABELS[id]}`, 3800);
  };

  const describeProfile = (p: PlayerProfile): string => {
    if (p.nightsFinished === 0 && p.nightsStarted <= 1) return 'First night here. Your record starts tonight.';
    const endings = countEndingsSeen(p);
    const parts = [
      `${p.nightsFinished} night${p.nightsFinished === 1 ? '' : 's'} completed`,
      `${p.milestonesEver.length}/10 stamps ever`,
      `${p.zonesEver.length}/7 zones`,
      `${endings}/${ENDING_IDS.length} endings`,
    ];
    if (p.arcadeHighScore > 0) parts.push(`arcade best ${p.arcadeHighScore}`);
    return `${parts.join(' · ')}.`;
  };

  const syncProfileUI = (): void => {
    if (!ui) return;
    ui.setProgressSummary(describeProfile(profileStore.get()));
  };

  const startNightRecord = (): void => {
    nightStarted = true;
    nightEndRecorded = false;
    gameEvents.emit('night:start', { costume: player.getLoadout().costume });
  };

  /**
   * Record how tonight ended (once per night) and return a short career line for
   * the recap card, e.g. "Night 4 · 2/4 endings seen".
   */
  const endNightRecord = (ending: EndingId): string | undefined => {
    if (!nightStarted || nightEndRecorded) return undefined;
    nightEndRecorded = true;
    gameEvents.emit('night:end', {
      ending,
      nightMinutes,
      milestones: Array.from(milestones),
      visitedZones: Array.from(visitedZones),
      drinksConsumed: player.getIntoxication().drinksConsumed,
      costume: player.getLoadout().costume,
    });
    const p = profileStore.get();
    const firstTime = p.endings[ending] === 1;
    return `Night ${p.nightsFinished} · ${countEndingsSeen(p)}/${ENDING_IDS.length} endings seen${
      firstTime ? ' · New ending!' : ''
    }`;
  };

  const syncPlayerEnabledForModals = (): void => {
    const blocked =
      closingActive ||
      !ui.isEntered() ||
      ui.isAnyModalOpen() ||
      removalActive ||
      brawlEjectActive ||
      playerKoActive ||
      gameEnded;
    player.setEnabled(!blocked);
  };

  const setPauseState = (visible: boolean): void => {
    if (!ui.isEntered() || gameEnded || closingActive || removalActive || brawlEjectActive || playerKoActive) return;
    ui.setPauseVisible(visible);
    if (visible && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    syncPlayerEnabledForModals();
  };

  const toggleMapHelper = (): boolean => {
    if (
      !ui.isEntered() ||
      gameEnded ||
      removalActive ||
      brawlEjectActive ||
      playerKoActive ||
      ui.isPaparazziOpen() ||
      ui.isArcadeOpen()
    ) {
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
    gameEvents.emit('collectible:found', { item });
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
    if (removalActive || brawlEjectActive || playerKoActive || gameEnded) return false;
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
    gameEvents.emit('dance:started', { partner: partner ?? null });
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
    gameEvents.emit('costume:changed', { costume });
  };

  const cycleCostumeHelper = (): CostumeId => {
    const next = player.cycleCostume();
    ui.setSelectedCostume(next);
    gameEvents.emit('costume:changed', { costume: next });
    audio.playUiSfx();
    ui.showToast(`Wardrobe Swap: ${COSTUME_NAMES[next]}!`, 3400);
    return next;
  };

  const openArcadeRhythmHelper = (cabinetName: string): void => {
    if (removalActive || brawlEjectActive || playerKoActive || gameEnded) return;
    player.setEnabled(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    ui.openArcadeModal(cabinetName);
    markMilestoneHelper('arcade-play');
  };

  const callCabEndingHelper = (): void => {
    if (removalActive || brawlEjectActive || playerKoActive || gameEnded || closingActive) return;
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
    const careerNote = endNightRecord('cab');
    ui.showNightRecap(snapshot, player.getLoadout(), getNightStats(), careerNote);
    syncProfileUI();
  };

  // ---------- WAVE 2: DISAGREEMENT -> BRAWL -> SECURITY EJECT / OUTDOOR KO ----------
  const startBrawlSecurityRemovalSequence = (): void => {
    if (brawlEjectActive || removalActive || gameEnded) return;
    brawlEjectActive = true;
    brawlEjectTimer = 0;
    brawlEjectTeleported = false;
    brawlEjectTargetYaw = player.yaw;
    brawlEjectBlink = 0;
    brawlEjectOpponentId = combat.opponentId;

    combat.active = false;
    combat.stage = 'security-eject';
    combat.isBlocking = false;
    player.setCombatActive(false);
    syncCombatUI();

    if (ui.isPaparazziOpen()) ui.hidePaparazziModal();
    if (ui.isMapOpen()) ui.setMapOpen(false);
    if (ui.isArcadeOpen()) ui.closeArcadeModal();
    ui.setPauseVisible(false);

    player.setControlLocked(true);
    player.setEnabled(false);
    ui.setInteractPrompt(null);

    audioExt.playSfx('whistle');
    audio.playBouncerEscortSfx();
    npcs.startBouncerRemoval(camera.position, player.yaw);
    ui.showToast(
      'Bouncer: Enough brawling inside! Take it to the pavement!',
      4800
    );
  };

  const startPlayerKoSequence = (attackerName: string | null): void => {
    if (playerKoActive || removalActive || gameEnded) return;
    playerKoActive = true;
    playerKoTimer = 0;
    playerKoModalShown = false;
    playerKoBlink = 0;
    playerKoRecovering = false;

    combat.active = false;
    combat.stage = 'ko-player';
    combat.playerComposure = 0;
    combat.isBlocking = false;
    combat.opponentName = attackerName ?? combat.opponentName;
    combat.koDazeLevel = Math.max(combat.koDazeLevel, 0.45);
    player.setCombatActive(false);
    player.setControlLocked(true);
    player.setEnabled(false);
    player.clearHeldDrink();
    player.setKoDazeState(combat.koDazeLevel, true);
    ui.setLoadoutPills(player.getLoadout());
    ui.setInteractPrompt(null);
    syncCombatUI();

    audioExt.playSfx('ko-bell');
    ui.showToast(
      'KNOCKED OUT! Seeing neon stars on the Velvet Pulse pavement...',
      4800
    );
  };

  const shakeOffKoHelper = (): void => {
    ui.hideKoModal();
    playerKoActive = false;
    playerKoModalShown = false;
    playerKoBlink = 0;
    playerKoRecovering = true;

    combat.active = false;
    combat.stage = 'none';
    combat.opponentId = null;
    combat.opponentName = null;
    combat.playerComposure = 100;
    combat.opponentComposure = 100;
    combat.indoorPunchesThrown = 0;
    combat.isBlocking = false;
    // Keep koDazeLevel high initially so it fades smoothly over ~8s as player shakes it off
    combat.koDazeLevel = Math.max(combat.koDazeLevel, 0.85);

    npcsExt.cancelPlayerCombat?.();
    player.setKoDazeState(combat.koDazeLevel, false);
    player.setControlLocked(false);
    syncPlayerEnabledForModals();
    syncCombatUI();
    ui.showToast('You shake off the neon stars and get back on your feet...', 3600);
  };

  const provokeNearestHelper = (): PlayerCombatState => {
    if (removalActive || brawlEjectActive || playerKoActive || gameEnded) {
      return cloneCombatState();
    }
    const res = npcsExt.provokeNearestNPC?.(camera.position) ?? null;
    if (!res) {
      ui.showToast('No one close enough to argue with — step closer to a clubber!', 3200);
      return cloneCombatState();
    }
    const oppId = res.npcId ?? res.id ?? null;
    const oppName = res.npcName ?? res.name ?? 'Clubber';
    const isNewOpponent = combat.opponentId !== oppId || !combat.active;

    combat.active = true;
    combat.stage = res.stage;
    combat.opponentId = oppId;
    combat.opponentName = oppName;
    if (isNewOpponent) {
      combat.playerComposure = 100;
      combat.opponentComposure = 100;
      combat.indoorPunchesThrown = 0;
    }

    audioExt.playSfx('argue');
    player.setCombatActive(res.stage === 'brawl');
    syncCombatUI();

    const line = res.line ?? res.message ?? "Watch where you're going!";
    ui.showToast(`${oppName}: ${line}`, 4200);
    if (res.stage === 'disagreement') {
      ui.showToast('Heated argument! Press [X] to escalate or [C] to throw a punch.', 3600);
    } else {
      ui.showToast('Brawl on! [C] Punch · Hold [SPACE] to Guard!', 3800);
    }
    return cloneCombatState();
  };

  const throwPunchHelper = (
    allowImmediate = false
  ): { swung: boolean; hit: boolean; combat: PlayerCombatState } => {
    if (removalActive || brawlEjectActive || playerKoActive || gameEnded) {
      return { swung: false, hit: false, combat: cloneCombatState() };
    }
    if (!player.triggerPunchSwing(allowImmediate)) {
      return { swung: false, hit: false, combat: cloneCombatState() };
    }

    audioExt.playSfx('punch');
    player.getForward(forwardVec);
    const res = npcsExt.landPlayerPunch?.(camera.position, forwardVec) ?? null;
    const connected = Boolean(res && (res.hit ?? true));

    if (!connected || !res) {
      return { swung: true, hit: false, combat: cloneCombatState() };
    }

    const oppId = res.npcId ?? res.id ?? combat.opponentId;
    const oppName = res.npcName ?? res.name ?? combat.opponentName ?? 'Clubber';
    const isNewOpp = combat.opponentId !== oppId || combat.stage === 'none' || combat.stage === 'ko-opponent';

    combat.active = true;
    combat.stage = 'brawl';
    combat.opponentId = oppId;
    combat.opponentName = oppName;
    if (isNewOpp) {
      combat.playerComposure = 100;
      combat.opponentComposure = 100;
    }

    const dmg = res.damage ?? 26;
    combat.opponentComposure = Math.max(0, combat.opponentComposure - dmg);
    player.setCombatActive(true);
    player.triggerImpactJolt(0.75);

    const isIndoors = camera.position.z < 10.0;
    if (isIndoors) {
      combat.indoorPunchesThrown += 1;
      syncCombatUI();
      if (combat.indoorPunchesThrown === 1) {
        audioExt.playSfx('whistle');
        npcsExt.alertIndoorSecurity?.(camera.position);
        ui.showToast(
          "Security Whistle! No fighting inside — keep swinging and you're getting tossed out!",
          4200
        );
      } else if (combat.indoorPunchesThrown === 2) {
        npcsExt.alertIndoorSecurity?.(camera.position);
        ui.showToast(
          'Security is sprinting over! One more punch inside and you are out!',
          3800
        );
      } else if (combat.indoorPunchesThrown >= 3) {
        startBrawlSecurityRemovalSequence();
      }
      return { swung: true, hit: true, combat: cloneCombatState() };
    }

    // Outdoor street brawl continues cleanly until KO!
    if (combat.opponentComposure <= 0) {
      combat.stage = 'ko-opponent';
      combat.active = false;
      combat.isBlocking = false;
      player.setCombatActive(false);
      audioExt.playSfx('ko-bell');
      if (oppId) {
        npcsExt.knockoutNPC?.(oppId);
      }
      ui.showToast(`KNOCKOUT! ${oppName} is seeing neon stars on the pavement!`, 4800);
      // Schedule paparazzi snap only if fighting right on the red carpet so sidewalk stars stay clear
      if (
        Math.abs(camera.position.x) < 3.5 &&
        camera.position.z >= 10.5 &&
        camera.position.z <= 14.0
      ) {
        opponentKoPaparazziTimer = 1.8;
      }
    }
    syncCombatUI();
    return { swung: true, hit: true, combat: cloneCombatState() };
  };

  // ---------- CLOSING TIME (MAT-833) ----------
  const startClosingTime = (): void => {
    if (closingActive || gameEnded || removalActive || brawlEjectActive || playerKoActive) return;
    closingActive = true;
    closingTimer = 0;
    if (player.getLoadout().isDancing) {
      player.setDancing(false);
      ui.setDancingIndicator(false);
    }
    player.setControlLocked(true);
    player.setEnabled(false);
    ui.setInteractPrompt(null);
    if (ui.isMapOpen()) ui.setMapOpen(false);
    audioExt.setClosingDuck?.(0.15);
    ui.showToast('3:30 AM: house lights up. Thank you and goodnight from Velvet Pulse!', 4400);
  };

  const updateClosingTime = (dt: number): void => {
    if (!closingActive || gameEnded) return;
    closingTimer += dt;
    const t = Math.min(1, closingTimer / LIGHTS_UP_SECONDS);
    ui.setLightsUp(t);
    renderer.toneMappingExposure = 1.15 + t * 0.9;
    if (closingTimer >= LIGHTS_UP_SECONDS) {
      gameEnded = true;
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      const snapshot = getPaparazziStudio().capture(
        player.getLoadout(),
        'CLOSED DOWN VELVET PULSE!'
      );
      const careerNote = endNightRecord('closing-time');
      ui.showClosingTimeRecap(snapshot, player.getLoadout(), getNightStats(), careerNote);
      syncProfileUI();
    }
  };

  const resetForNewNight = (): void => {
    // Leaving a KO via Play Again ends the night as a knockout.
    if (playerKoModalShown) endNightRecord('player-ko');

    closingActive = false;
    closingTimer = 0;
    lastCallAnnounced = false;
    ui.setLightsUp(0);
    audioExt.setClosingDuck?.(1);
    renderer.toneMappingExposure = 1.15;

    gameEnded = false;
    removalActive = false;
    removalTimer = 0;
    removalTeleported = false;
    removalBlink = 0;
    lastKickoutSnapshot = null;

    brawlEjectActive = false;
    brawlEjectTimer = 0;
    brawlEjectTeleported = false;
    brawlEjectBlink = 0;
    brawlEjectOpponentId = null;
    brawlLockoutTimer = 0;

    playerKoActive = false;
    playerKoTimer = 0;
    playerKoModalShown = false;
    playerKoBlink = 0;
    playerKoRecovering = false;
    opponentKoPaparazziTimer = -1;

    combat.active = false;
    combat.stage = 'none';
    combat.opponentId = null;
    combat.opponentName = null;
    combat.playerComposure = 100;
    combat.opponentComposure = 100;
    combat.indoorPunchesThrown = 0;
    combat.isBlocking = false;
    combat.koDazeLevel = 0;

    hasEnteredClub = false;
    vipAccess = false;
    shadesVisorActive = false;
    nightMinutes = 0;
    milestones.clear();
    visitedZones.clear();
    visitedZones.add('exterior');

    const extDoor = world.doors.find((d) => d.id === 'exterior');
    if (extDoor) {
      extDoor.locked = false;
    }
    const vipDoor = world.doors.find((d) => d.id === 'vip');
    if (vipDoor) {
      vipDoor.locked = true;
      vipDoor.setOpen(false);
    }
    world.setCoatChecked(false);
    npcs.endBouncerRemoval();
    npcsExt.cancelPlayerCombat?.();
    player.resetForNewNight();

    ui.hideKoModal();
    ui.setShadesVisorActive(false);
    ui.setDancingIndicator(false);
    ui.setLoadoutPills(player.getLoadout());
    ui.setIntoxicationHUD(player.getIntoxication(), false);
    syncCombatUI();
    const clock = formatNightClock(0);
    ui.updateNightClock(clock.label, clock.phase);
    syncNightStatsUI();
    ui.setPauseVisible(false);
    player.setEnabled(true);
    ui.showToast('Fresh night at VELVET PULSE — doors open at 11:00 PM!', 4200);
    startNightRecord();
    syncProfileUI();
  };

  const startBouncerRemovalSequence = (): void => {
    if (removalActive) return;
    removalActive = true;
    removalTimer = 0;
    removalTeleported = false;
    removalTargetYaw = player.yaw;
    removalBlink = 0;

    combat.active = false;
    combat.stage = 'none';
    combat.isBlocking = false;
    player.setCombatActive(false);
    npcsExt.cancelPlayerCombat?.();
    syncCombatUI();

    if (ui.isPaparazziOpen()) ui.hidePaparazziModal();
    if (ui.isMapOpen()) ui.setMapOpen(false);
    if (ui.isArcadeOpen()) ui.closeArcadeModal();
    if (ui.isKoModalOpen()) ui.hideKoModal();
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
      gameEvents.emit('drink:received', { name: drinkName });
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
      gameEvents.emit('drink:sobered', { amount: drinksAmount });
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
        gameEvents.emit('bonus-track:unlocked', {});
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
        if (gameEnded || removalActive || brawlEjectActive || playerKoActive || ui.isAnyModalOpen()) {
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
        !brawlEjectActive &&
        !playerKoActive &&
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
    onProvoke: () => {
      provokeNearestHelper();
    },
    onThrowPunch: () => {
      throwPunchHelper(false);
    },
    onBlockChange: (blocking) => {
      combat.isBlocking = blocking;
      syncCombatUI();
    },
    onHardBumpNpc: () => {
      ui.showToast('Shoulder bump! Press [X] to start an argument.', 3200);
    },
  });

  const enterClub = (requestLock = true): void => {
    if (!ui.isEntered()) {
      ui.hideLanding();
      player.teleport(PLAYER_SPAWN.x, PLAYER_SPAWN.y, PLAYER_SPAWN.z, 0, 0);
      if (!nightStarted) startNightRecord();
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

  const applyQuality = (high: boolean): void => {
    highQuality = high;
    bloomPass.enabled = highQuality;
    adaptiveResolution.reset(ratioLimit());
    applyRenderRatio(adaptiveResolution.ratio);
    ui.setQualityState(highQuality);
  };

  const toggleQuality = (): boolean => {
    applyQuality(!highQuality);
    saveSettings(settingsStorage, mobileRendering ? { mobileHighQuality: highQuality } : { highQuality });
    ui.showToast(
      highQuality ? 'Graphics: High (Neon Bloom On)' : 'Graphics: Performance (Bloom Off)',
      3200
    );
    return highQuality;
  };

  let touchLeftHanded = false;

  ui = new ClubUI(hudRoot, {
    onEnter: () => enterClub(true),
    onResume: () => {
      setPauseState(false);
      player.requestPointerLock();
    },
    onToggleMute: () => {
      const muted = audio.toggleMute();
      saveSettings(settingsStorage, { muted });
      return muted;
    },
    onVolumeChange: (v) => {
      audio.setVolume(v);
      saveSettings(settingsStorage, { volume: audio.state.volume });
    },
    onSensitivityChange: (s) => {
      player.setMouseSensitivity(s);
      saveSettings(settingsStorage, { mouseSensitivity: player.getMouseSensitivity() });
    },
    onToggleInvertY: () => {
      const next = !player.getInvertY();
      player.setInvertY(next);
      saveSettings(settingsStorage, { invertY: next });
      return next;
    },
    onToggleComfortMode: () => {
      const next = !player.getComfortMode();
      player.setComfortMode(next);
      saveSettings(settingsStorage, { comfortMode: next });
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
    onArcadeRoundComplete: (finalScore, highScore) => {
      gameEvents.emit('arcade:finished', { score: finalScore, highScore });
    },
    onExportProgress: () => {
      const stamp = new Date().toISOString().slice(0, 10);
      ui.downloadTextFile(`velvet-pulse-save-${stamp}.json`, profileStore.exportJson());
      ui.showToast('Save exported.', 2600);
    },
    onImportProgress: (text) => {
      if (profileStore.importJson(text)) {
        applyProfileToGame();
        ui.showToast('Save imported. Welcome back to Velvet Pulse.', 3400);
      } else {
        ui.showToast('That file is not a Velvet Pulse save. Nothing was changed.', 3800);
      }
    },
    onResetProgress: () => {
      profileStore.reset();
      ui.setArcadeHighScore(0);
      syncProfileUI();
      ui.showToast('Progress reset. Settings kept.', 3200);
    },
    onPlayAgain: () => resetForNewNight(),
    onShakeOffKo: () => shakeOffKoHelper(),
    onTouchMove: (x, y, sprint) => player.setTouchMove(x, y, sprint),
    onTouchLook: (dx, dy) => player.applyTouchLook(dx, dy),
    onTouchGuard: (holding) => player.setTouchBlocking(holding),
    onTouchProvoke: () => {
      provokeNearestHelper();
    },
    onTouchSensitivityChange: (s) => {
      player.setTouchSensitivity(s);
      saveSettings(settingsStorage, { touchSensitivity: player.getTouchSensitivity() });
    },
    onToggleTouchLeftHanded: () => {
      touchLeftHanded = !touchLeftHanded;
      saveSettings(settingsStorage, { touchLeftHanded });
      return touchLeftHanded;
    },
    onTouchInteract: () => player.triggerFocusedInteract(),
    onTouchSip: () => player.sipDrink(),
    onTouchDance: () => toggleDanceHelper(),
    onTouchPunch: () => {
      throwPunchHelper(false);
    },
    onTouchPause: () => setPauseState(!ui.isPauseVisible()),
    onDismissPaparazzi: (wasGameOver) => {
      if (wasGameOver) {
        gameEnded = true;
        player.setControlLocked(true);
        player.setEnabled(false);
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        const careerNote = endNightRecord('kickout');
        syncProfileUI();
        if (lastKickoutSnapshot) {
          ui.showGameOver(lastKickoutSnapshot, player.getLoadout(), getNightStats(), careerNote);
        }
        return;
      }
      syncPlayerEnabledForModals();
    },
  });

  // Restore saved settings. Anything never changed keeps its default, so Comfort Mode
  // still follows prefers-reduced-motion until the player picks explicitly.
  if (savedSettings.volume !== undefined) audio.setVolume(savedSettings.volume);
  if (savedSettings.muted !== undefined) audio.setMuted(savedSettings.muted);
  if (savedSettings.mouseSensitivity !== undefined) {
    player.setMouseSensitivity(savedSettings.mouseSensitivity);
  }
  if (savedSettings.invertY !== undefined) player.setInvertY(savedSettings.invertY);
  if (savedSettings.comfortMode !== undefined) player.setComfortMode(savedSettings.comfortMode);
  if (savedSettings.touchSensitivity !== undefined) {
    player.setTouchSensitivity(savedSettings.touchSensitivity);
  }
  if (savedSettings.touchLeftHanded !== undefined) touchLeftHanded = savedSettings.touchLeftHanded;

  // Restore lifetime progress (MAT-825): arcade best, unlocked bonus track, last outfit.
  // Tonight's stamps and items still start fresh, as before.
  function applyProfileToGame(): void {
    const profile = profileStore.get();
    ui.setArcadeHighScore(profile.arcadeHighScore);
    if (profile.bonusTrackUnlocked) audioExt.unlockBonusTrack?.();
    syncProfileUI();
  }
  applyProfileToGame();
  const savedCostume = profileStore.get().lastCostume;
  if (savedCostume && !ui.isEntered()) {
    player.setCostume(savedCostume);
    ui.setSelectedCostume(savedCostume);
  }

  // Sync pause-menu controls to the live state (saved or default)
  ui.setVolumeValue(audio.state.volume);
  ui.setSensitivityValue(player.getMouseSensitivity());
  ui.setInvertYState(player.getInvertY());
  ui.setMutedState(audio.state.muted);
  ui.setQualityState(highQuality);
  ui.setComfortModeState(player.getComfortMode());
  ui.setTouchSensitivityValue(player.getTouchSensitivity());
  ui.setTouchLeftHanded(touchLeftHanded);

  // Global hotkeys (strictly ignoring OS meta/ctrl/alt shortcuts!)
  const onGlobalKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!ui.isEntered() || e.repeat || gameEnded) return;

    if (ui.isArcadeOpen()) {
      if (e.code === 'Escape') {
        ui.closeArcadeModal();
      } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        e.preventDefault();
        ui.handleArcadeHit();
      }
      return;
    }

    if (ui.isKoModalOpen()) {
      if (e.code === 'Escape') {
        shakeOffKoHelper();
      }
      return;
    }

    if (e.code === 'Escape' && ui.isPaparazziOpen()) {
      ui.hidePaparazziModal();
      return;
    }

    if (e.code === 'Tab' && !ui.isPaparazziOpen() && !removalActive && !brawlEjectActive && !playerKoActive) {
      e.preventDefault();
      toggleMapHelper();
      return;
    }

    if (e.code === 'Escape' && ui.isMapOpen()) {
      toggleMapHelper();
      return;
    }

    if (ui.isPaparazziOpen() || ui.isMapOpen() || removalActive || brawlEjectActive || playerKoActive) {
      return;
    }

    const tag = (e.target as HTMLElement | null)?.tagName;
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && e.code !== 'Escape') {
      return;
    }

    if (e.code === 'KeyM') {
      const muted = audio.toggleMute();
      saveSettings(settingsStorage, { muted });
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
    if (mobileRendering) sizeMobileBloom();
    else bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    intoxicationPass.setAspect(w / Math.max(1, h));
  };
  window.addEventListener('resize', onResize);

  // Debug & Automation Hooks (gated behind DEV or ?debug=1)
  let currentFps = 60;
  let latestAudioState = audio.state;
  const forwardVec = new THREE.Vector3();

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
      setNightMinutes: (minutes: number) => {
        nightMinutes = Math.max(0, Math.min(CLOSING_MINUTES, minutes));
      },
      getProfile: () => profileStore.get(),
      triggerBrawl: () => npcs.triggerBrawl(),
      provokeNearest: provokeNearestHelper,
      throwPunch: (allowImmediate = false) => throwPunchHelper(allowImmediate),
      setBlocking: (blocking: boolean) => {
        const next = player.setForcedBlocking(blocking);
        combat.isBlocking = next;
        syncCombatUI();
        return next;
      },
      getCombatState: cloneCombatState,
      shakeOffKo: shakeOffKoHelper,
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
        koModalOpen: ui.isKoModalOpen(),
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
        combat: cloneCombatState(),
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
        renderPixelRatio: renderer.getPixelRatio(),
        mobileRendering,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      }),
    };
  }

  // Main Animation Loop (clamped dt <= 0.05s, frozen to 0 while paused!)
  const exteriorFogColor = new THREE.Color(0x060612);
  const interiorFogColor = new THREE.Color(0x0a0514);
  const backroomsFogColor = new THREE.Color(0x0c0812);
  let lastTime = performance.now();
  let animFrameId = 0;
  let nextAudioHudUpdate = 0;

  const tick = (now: number): void => {
    animFrameId = requestAnimationFrame(tick);
    if (mobileRendering) {
      if (document.hidden) {
        lastTime = now;
        mobilePacer.reset();
        adaptiveResolution.clearSamples();
        return;
      }
      if (!mobilePacer.shouldRun(now)) return;
    }

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const frameDt = Math.min(Math.max(rawDt, 0.001), 0.05);
    if (rawDt > 0.0001) {
      currentFps += (1 / rawDt - currentFps) * 0.08;
    }

    const isPaused = ui.isPauseVisible() || ui.isMapOpen();
    const isModalFreeze =
      isPaused ||
      ui.isArcadeOpen() ||
      ui.isPaparazziOpen() ||
      ui.isKoModalOpen() ||
      gameEnded;
    const simDt = isModalFreeze ? 0 : frameDt;
    if (mobileRendering) {
      if (ui.isEntered() && !isModalFreeze) {
        const ratio = adaptiveResolution.sample(rawDt);
        if (ratio !== undefined) applyRenderRatio(ratio);
      } else {
        adaptiveResolution.clearSamples();
      }
    }

    elapsed += simDt;
    updateClosingTime(frameDt);

    // Advance Night Progression Clock (11:00 PM -> 3:30 AM) while actively playing
    if (
      ui.isEntered() &&
      simDt > 0 &&
      !removalActive &&
      !brawlEjectActive &&
      !playerKoActive &&
      !closingActive
    ) {
      const step = advanceNightClock(nightMinutes, simDt);
      nightMinutes = step.minutes;
      const clock = formatNightClock(nightMinutes);
      ui.updateNightClock(clock.label, clock.phase);
      const peakWeight = 1 - Math.abs(nightMinutes - CLOSING_MINUTES / 2) / (CLOSING_MINUTES / 2);
      renderer.toneMappingExposure = 1.15 + peakWeight * 0.07;
      if (step.crossedLastCall && !lastCallAnnounced) {
        lastCallAnnounced = true;
        audioExt.playSfx('bell');
        ui.showToast('3:00 AM: LAST CALL at the bar! House lights up at 3:30 AM.', 5200);
        gameEvents.emit('night:last-call', { nightMinutes });
      }
      if (step.reachedClosing) {
        startClosingTime();
      }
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

    // Exterior club re-entry lockout countdown after indoor brawl ejection
    if (brawlLockoutTimer > 0 && simDt > 0) {
      brawlLockoutTimer = Math.max(0, brawlLockoutTimer - simDt);
      if (brawlLockoutTimer === 0) {
        const extDoor = world.doors.find((d) => d.id === 'exterior');
        if (extDoor) extDoor.locked = false;
        ui.showToast("Bouncer: Alright, you've cooled off — Velvet Pulse doors are open again.", 3800);
      }
    }

    // Delayed red-carpet paparazzi snap after Opponent KO
    if (opponentKoPaparazziTimer > 0 && simDt > 0) {
      opponentKoPaparazziTimer -= simDt;
      if (opponentKoPaparazziTimer <= 0 && !ui.isAnyModalOpen()) {
        opponentKoPaparazziTimer = -1;
        triggerPaparazziSequence('STREET KNOCKOUT OUTSIDE VELVET PULSE!', false);
      }
    }

    // Advance 10/10 Drink Bouncer Removal Sequence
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
            'Security escorted you out to the curb — your night at Velvet Pulse is over!',
            5200
          );
          triggerPaparazziSequence('ESCORTED OUT OF VELVET PULSE AFTER 10 DRINKS!', true);
        }
      }
    }

    // Advance Indoor Brawl Security Ejection Sequence (non-fatal: leaves player free on street!)
    if (brawlEjectActive && simDt > 0) {
      brawlEjectTimer += simDt;
      if (!brawlEjectTeleported) {
        player.steerLookToward(brawlEjectTargetYaw, 0.03, simDt);
        if (brawlEjectTimer > 0.7) {
          const closeT = THREE.MathUtils.clamp((brawlEjectTimer - 0.7) / 1.05, 0, 1);
          brawlEjectBlink = closeT * closeT * (3 - 2 * closeT);
        }
        if (brawlEjectTimer >= 1.75) {
          brawlEjectTeleported = true;
          brawlEjectBlink = 1.0;
          const extDoor = world.doors.find((d) => d.id === 'exterior');
          if (extDoor) {
            extDoor.setOpen(false);
            extDoor.locked = true;
          }
          brawlLockoutTimer = 20.0;
          hasEnteredClub = false;
          player.teleport(0, 1.68, 14.8, 0, 0.02);
          npcs.endBouncerRemoval();
          npcsExt.ejectBrawlToStreet?.(brawlEjectOpponentId);
          lastAutoPaparazziTime = elapsed;
        }
      } else {
        const openT = THREE.MathUtils.clamp((brawlEjectTimer - 1.75) / 1.05, 0, 1);
        brawlEjectBlink = 1 - openT * openT * (3 - 2 * openT);
        if (brawlEjectTimer >= 2.8) {
          brawlEjectActive = false;
          brawlEjectBlink = 0;
          combat.indoorPunchesThrown = 0;
          combat.stage = 'none';
          combat.active = false;
          combat.opponentId = null;
          combat.opponentName = null;
          player.setControlLocked(false);
          syncCombatUI();
          ui.showToast(
            'Tossed onto the sidewalk! Club doors locked for 20s — settle it on the street if you dare.',
            4800
          );
          triggerPaparazziSequence('THROWN OUT BY SECURITY FOR BRAWLING!', false);
        }
      }
    }

    // Advance Outdoor Player KO Sequence (severe-inebriation-style dizzy slump -> KO Recap Modal)
    if (playerKoActive && simDt > 0) {
      playerKoTimer += simDt;
      combat.koDazeLevel = THREE.MathUtils.clamp(0.45 + playerKoTimer * 0.55, 0, 1);
      player.setKoDazeState(combat.koDazeLevel, true);

      // Heavy fluttering eyelids during the 3.8s sidewalk KO slump
      const flutter = 0.5 + 0.5 * Math.sin(playerKoTimer * 3.1);
      playerKoBlink = THREE.MathUtils.clamp(
        0.25 + (playerKoTimer / 3.8) * 0.55 + flutter * 0.16,
        0,
        0.92
      );

      if (playerKoTimer >= 3.8 && !playerKoModalShown) {
        playerKoModalShown = true;
        combat.koDazeLevel = 1.0;
        playerKoBlink = 0.28;
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        const snapshot = getPaparazziStudio().capture(
          player.getLoadout(),
          'OUT COLD ON THE VELVET PULSE PAVEMENT!'
        );
        ui.showKoModal(snapshot, combat.opponentName);
      }
    } else if (playerKoRecovering && simDt > 0) {
      // Smoothly fade KO daze from 1 -> 0 over 8s after clicking "Shake It Off"
      combat.koDazeLevel = Math.max(0, combat.koDazeLevel - simDt / 8.0);
      player.setKoDazeState(combat.koDazeLevel, false);
      if (combat.koDazeLevel <= 0.001) {
        combat.koDazeLevel = 0;
        playerKoRecovering = false;
      }
    } else if (!playerKoActive && combat.koDazeLevel > 0 && simDt > 0) {
      // Decay momentary hit-stagger daze smoothly while still standing
      combat.koDazeLevel = Math.max(0, combat.koDazeLevel - simDt * 0.45);
      player.setKoDazeState(combat.koDazeLevel, false);
    }

    // Active combat loop: process incoming NPC swings, indoor bouncer arrival, and peaceful cool-off
    if (
      ui.isEntered() &&
      simDt > 0 &&
      combat.active &&
      !removalActive &&
      !brawlEjectActive &&
      !playerKoActive
    ) {
      // Check peaceful disagreement cool-off if player walks > 6.5m away from opponent
      if (combat.stage === 'disagreement' && combat.opponentId) {
        const circles = npcs.getCollisionCircles();
        const opp = circles.find((c) => c.id === combat.opponentId);
        if (opp) {
          const dist = Math.hypot(camera.position.x - opp.x, camera.position.z - opp.z);
          if (dist > 6.5) {
            combat.active = false;
            combat.stage = 'none';
            combat.opponentId = null;
            combat.opponentName = null;
            player.setCombatActive(false);
            npcsExt.cancelPlayerCombat?.();
            syncCombatUI();
            ui.showToast('You walked away — the argument cooled off.', 3200);
          }
        }
      }

      // Check indoor bouncer arrival after >= 2 indoor punches
      if (combat.stage === 'brawl' && combat.indoorPunchesThrown >= 2 && camera.position.z < 10.0) {
        const circles = npcs.getCollisionCircles();
        const patrol = circles.find((c) => c.id.includes('patrol') && c.active);
        if (patrol) {
          const dist = Math.hypot(camera.position.x - patrol.x, camera.position.z - patrol.z);
          if (dist < 2.25 && Math.abs(player.getFootElevation() - patrol.y) < 1.2) {
            startBrawlSecurityRemovalSequence();
          }
        }
      }

      // Consume incoming telegraphed NPC swings
      const swing = npcsExt.consumeIncomingNpcSwing?.() ?? null;
      if (swing && combat.active && combat.stage === 'brawl') {
        const blocked = combat.isBlocking;
        const dmg = blocked ? Math.round(swing.damage * 0.3) : swing.damage;
        combat.playerComposure = Math.max(0, combat.playerComposure - dmg);
        if (blocked) {
          audioExt.playSfx('block');
          player.triggerImpactJolt(0.32);
          ui.showToast(`Blocked ${swing.attackerName}'s punch! (-${dmg} composure)`, 2400);
        } else {
          audioExt.playSfx('hit-stagger');
          player.triggerImpactJolt(1.0);
          combat.koDazeLevel = Math.max(combat.koDazeLevel, 0.28);
          player.setKoDazeState(combat.koDazeLevel, false);
        }
        syncCombatUI();

        if (combat.playerComposure <= 0) {
          if (camera.position.z < 10.0) {
            startBrawlSecurityRemovalSequence();
          } else {
            startPlayerKoSequence(swing.attackerName);
          }
        }
      }
    }

    const intoxState = player.getIntoxication();
    player.getForward(forwardVec);

    // Update spatial club audio & beat analyzer (including Arcade/Ruby doors + KO concussed muffle!)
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
      rubyOpen,
      combat.koDazeLevel
    );

    if (ui.isArcadeOpen()) {
      ui.updateArcadeRhythm(frameDt, latestAudioState);
    }

    // Track visited zones & auto-award all-zones milestone
    if (ui.isEntered() && !visitedZones.has(latestAudioState.acousticZone)) {
      visitedZones.add(latestAudioState.acousticZone);
      gameEvents.emit('zone:entered', { zone: latestAudioState.acousticZone, firstVisitTonight: true });
      syncNightStatsUI();
      if (visitedZones.size >= 7) {
        markMilestoneHelper('all-zones');
      }
    }

    // Update player movement, collisions, interactables, drink, glowstick & combat arms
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
        !ui.isAnyModalOpen() && !removalActive && !brawlEjectActive && !playerKoActive && !gameEnded && focused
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
        !brawlEjectActive &&
        !playerKoActive &&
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

    // Periodic heavy woozy eyelid blink dips at sloshed/blackout or KO/removal curtains
    let blink = Math.max(removalBlink, brawlEjectBlink, playerKoBlink);
    if (
      !removalActive &&
      !brawlEjectActive &&
      !playerKoActive &&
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
      visorStrength,
      combat.koDazeLevel
    );

    // Visual audio meters need not cause DOM layout work at the simulation rate on phones.
    if (!mobileRendering || now >= nextAudioHudUpdate) {
      ui.updateAudioHUD(latestAudioState);
      nextAudioHudUpdate = now + 100;
    }

    // Render: use EffectComposer whenever bloom, intoxication, blink, visor, or KO daze is active
    const needsIntoxication =
      intoxState.level >= 0.005 ||
      blink >= 0.005 ||
      visorStrength >= 0.005 ||
      combat.koDazeLevel >= 0.005;
    const needsPost = highQuality || needsIntoxication;
    // Skip the full-screen copy when no intoxication/visor/KO effect is active.
    intoxicationPass.pass.enabled = needsIntoxication;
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
