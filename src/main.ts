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
import { PLAYER_RADIUS } from './config/layout';
import { buildWorld } from './world';
import { buildClubSystems } from './club';
import { ClubAudioEngine } from './audio/clubAudio';
import { buildNPCSystem } from './npcs';
import type {
  CostumeId,
  DoorController,
  HeldDrinkState,
  InteractionContext,
  IntoxicationStage,
  IntoxicationState,
  LightingProgram,
  NPCCollisionAudit,
  PlayerLoadout,
} from './types';

declare global {
  interface Window {
    __enterClub: () => void;
    __teleport: (x: number, y: number, z: number, yaw?: number, pitch?: number) => void;
    __clubDebug: {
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
      dismissPaparazzi: () => void;
      toggleCoatCheck: () => { checked: boolean; ticketNumber: number | null };
      cycleLightingProgram: () => { id: LightingProgram; label: string };
      setCostume: (costume: CostumeId) => void;
      toggleDance: () => boolean;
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
        hasEnteredClub: boolean;
        paparazziOpen: boolean;
        gameEnded: boolean;
        position: { x: number; y: number; z: number };
        yaw: number;
        pitch: number;
        vipAccess: boolean;
        heldDrink: HeldDrinkState | null;
        loadout: PlayerLoadout;
        intoxication: IntoxicationState;
        soberingUp: boolean;
        lightingProgram: { id: LightingProgram; label: string };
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

function bootstrap(): void {
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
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

  // EffectComposer pipeline: Render -> Balanced Selective Bloom -> GPU Intoxication -> Output
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.34, // crisp subtle glow without whiteout glare
    0.32,
    0.90
  );
  const intoxicationPass = createIntoxicationPass();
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

  // Bouncer removal cinematic sequence & force game-over state
  let removalActive = false;
  let removalTimer = 0;
  let removalTeleported = false;
  let removalTargetYaw = 0;
  let removalBlink = 0;
  let gameEnded = false;
  let lastKickoutSnapshot: PaparazziSnapshot | null = null;

  // Build procedural textures & all simulation modules
  const textures = createTextureLibrary(renderer);
  const paparazziStudio = new PaparazziStudio(renderer, textures);
  const world = buildWorld(scene, textures);
  const club = buildClubSystems(scene, textures);
  const allColliders = [...world.colliders, ...club.colliders];
  const audio = new ClubAudioEngine();
  const npcs = buildNPCSystem(scene, world.doors, allColliders);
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

  const triggerPaparazziSequence = (
    headline?: string,
    isGameOver = false
  ): PaparazziSnapshot => {
    lastAutoPaparazziTime = elapsed;
    ui.triggerFlashEffect();
    audio.playCameraFlashSfx();
    npcs.triggerPaparazziFlash();

    const snapshot = paparazziStudio.capture(player.getLoadout(), headline);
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

  const toggleCoatCheckHelper = (): { checked: boolean; ticketNumber: number | null } => {
    const res = player.toggleCoatCheck();
    world.setCoatChecked(res.checked);
    npcs.triggerCoatCheckAction();
    audio.playCoatCheckSfx();
    ui.setLoadoutPills(player.getLoadout());
    return res;
  };

  const cycleLightingProgramHelper = (): { id: LightingProgram; label: string } => {
    const prog = club.cycleLightingProgram();
    audio.playLightingSwitchSfx();
    ui.showToast(`Lighting Program: ${prog.label}`, 3600);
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
    } else {
      ui.showToast('Grooving solo to the beat! Press [V] to stop.', 3400);
    }
    return true;
  };

  const setCostumeHelper = (costume: CostumeId): void => {
    player.setCostume(costume);
    ui.setSelectedCostume(costume);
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
      npcs.triggerBartenderServe();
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
      ui.setIntoxicationHUD(nextState);
    },
    getIntoxication: () => player.getIntoxication(),
    toggleCoatCheck: toggleCoatCheckHelper,
    cycleLightingProgram: cycleLightingProgramHelper,
    playSfx: (sfx) => audio.playSfx(sfx),
    setRomancePartner: (name: string) => {
      player.setRomancePartner(name);
      ui.setLoadoutPills(player.getLoadout());
    },
    consumeDrinkForGift: () => {
      const gifted = player.consumeDrinkForGift();
      if (gifted) {
        ui.setLoadoutPills(player.getLoadout());
      }
      return gifted;
    },
    toggleDance: toggleDanceHelper,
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
        if (gameEnded || removalActive) {
          document.exitPointerLock?.();
          return;
        }
        wasPointerLocked = true;
        ui.setPauseVisible(false);
      } else if (
        wasPointerLocked &&
        ui.isEntered() &&
        !ui.isPaparazziOpen() &&
        !removalActive &&
        !gameEnded
      ) {
        ui.setPauseVisible(true);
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
      ui.showToast('Welcome to VELVET PULSE — Approach the bouncer or entrance doors.', 4500);
    }
    ui.setPauseVisible(false);
    player.setEnabled(true);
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
    renderer.setPixelRatio(highQuality ? Math.min(window.devicePixelRatio || 1, 1.75) : 1);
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
      player.setEnabled(true);
      player.requestPointerLock();
    },
    onToggleMute: () => audio.toggleMute(),
    onVolumeChange: (v) => audio.setVolume(v),
    onCycleTrack: () => audio.cycleTrack(),
    onToggleQuality: () => toggleQuality(),
    onSelectCostume: (costume) => setCostumeHelper(costume),
    onDismissPaparazzi: (wasGameOver) => {
      if (wasGameOver) {
        gameEnded = true;
        player.setControlLocked(true);
        player.setEnabled(false);
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        if (lastKickoutSnapshot) {
          ui.showGameOver(lastKickoutSnapshot, player.getLoadout());
        }
        return;
      }
      if (ui.isEntered() && !removalActive && !gameEnded) {
        player.setEnabled(true);
      }
    },
  });

  // Global hotkeys
  window.addEventListener('keydown', (e) => {
    if (!ui.isEntered() || e.repeat || gameEnded) return;

    if (e.code === 'Escape' && ui.isPaparazziOpen()) {
      ui.hidePaparazziModal();
      return;
    }

    if (ui.isPaparazziOpen() || removalActive) return;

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
    } else if (e.code === 'Escape' && !player.isPointerLocked()) {
      ui.setPauseVisible(!ui.isPauseVisible());
    }
  });

  // Resize handler
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.setSize(w, h);
  });

  // Debug & Automation Hooks
  let currentFps = 60;
  let latestAudioState = audio.state;

  const teleportHelper = (x: number, y: number, z: number, yaw?: number, pitch?: number) => {
    player.teleport(x, y, z, yaw, pitch);
    if (z < 5.2) {
      hasEnteredClub = true;
    }
  };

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
    dismissPaparazzi: () => ui.hidePaparazziModal(),
    toggleCoatCheck: toggleCoatCheckHelper,
    cycleLightingProgram: cycleLightingProgramHelper,
    setCostume: setCostumeHelper,
    toggleDance: toggleDanceHelper,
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
      hasEnteredClub,
      paparazziOpen: ui.isPaparazziOpen(),
      gameEnded,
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

  // Main Animation Loop (clamped dt <= 0.05s)
  const forwardVec = new THREE.Vector3();
  const exteriorFogColor = new THREE.Color(0x060612);
  const interiorFogColor = new THREE.Color(0x0a0514);
  const backroomsFogColor = new THREE.Color(0x0c0812);
  let lastTime = performance.now();

  const tick = (now: number): void => {
    requestAnimationFrame(tick);

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    elapsed += dt;
    if (rawDt > 0.0001) {
      currentFps += (1 / rawDt - currentFps) * 0.08;
    }

    // Subtle cinematic breathing on landing screen before entering
    if (!ui.isEntered()) {
      camera.position.set(
        Math.sin(elapsed * 0.28) * 0.45,
        1.78 + Math.sin(elapsed * 0.55) * 0.05,
        21.6 + Math.cos(elapsed * 0.22) * 0.25
      );
      camera.lookAt(0, 2.35, 10.0);
    }

    // Advance Bouncer Removal Sequence if active
    if (removalActive) {
      removalTimer += dt;
      if (!removalTeleported) {
        // Steer view smoothly straight at the imposing Escort Bouncer
        player.steerLookToward(removalTargetYaw, 0.04, dt);

        // Close heavy blackout eyelids from t = 1.0s -> 2.35s
        if (removalTimer > 1.0) {
          const closeT = THREE.MathUtils.clamp((removalTimer - 1.0) / 1.35, 0, 1);
          removalBlink = closeT * closeT * (3 - 2 * closeT);
        }

        // At peak blackout (t >= 2.35s), escort player outside onto red carpet (keep 10/10 drunk & locked!)
        if (removalTimer >= 2.35) {
          removalTeleported = true;
          removalBlink = 1.0;
          const extDoor = world.doors.find((d) => d.id === 'exterior');
          extDoor?.pulseOpenForNPC(3.5);
          player.teleport(0, 1.68, 19.2, 0, 0.02);
          npcs.endBouncerRemoval();
          lastAutoPaparazziTime = elapsed;
        }
      } else {
        // Fade eyelids back open outside (t = 2.35s -> 3.85s) so street shows behind Polaroid
        const openT = THREE.MathUtils.clamp((removalTimer - 2.35) / 1.5, 0, 1);
        removalBlink = 1 - openT * openT * (3 - 2 * openT);

        if (removalTimer >= 3.85) {
          removalActive = false;
          removalBlink = 0;
          // Keep controls permanently locked — Polaroid "End Night" transitions straight to Game Over!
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

    // Update spatial club audio & beat analyzer (with intoxication modulation!)
    const extOpen = world.getDoorOpenness('exterior');
    const vestOpen = world.getDoorOpenness('vestibule');
    const backstageOpen = world.getDoorOpenness('backstage');
    const restroomsOpen = world.getDoorOpenness('restrooms');
    latestAudioState = audio.update(
      dt,
      camera.position,
      forwardVec,
      extOpen,
      vestOpen,
      backstageOpen,
      restroomsOpen,
      intoxState.level
    );

    // Update player movement, collisions (static AABBs + live NPC circles), interactables, drink & glowstick
    if (ui.isEntered()) {
      player.update(
        dt,
        allColliders,
        allInteractables,
        latestAudioState,
        elapsed,
        npcs.getCollisionCircles()
      );

      const focused = player.getFocusedInteractable();
      const label =
        !ui.isPaparazziOpen() && !removalActive && !gameEnded && focused
          ? focused.getLabel
            ? focused.getLabel()
            : focused.label
          : null;
      ui.setInteractPrompt(label);

      if (camera.position.z < 5.2) {
        hasEnteredClub = true;
      }

      // Automatic Paparazzi flash & Polaroid snapshot when exiting onto red carpet/sidewalk.
      // Immediately clears hasEnteredClub = false so walking into the road and back toward the
      // entrance NEVER fires a duplicate exit photo until the player actually re-enters (< 5.2)!
      if (
        hasEnteredClub &&
        !removalActive &&
        !gameEnded &&
        camera.position.z > 11.6 &&
        camera.position.z < 17.5 &&
        Math.abs(camera.position.x) < 5.5 &&
        elapsed - lastAutoPaparazziTime > 25 &&
        !ui.isPaparazziOpen()
      ) {
        hasEnteredClub = false;
        triggerPaparazziSequence();
      }
    }

    // Update world, club lighting, and NPCs (with intoxication awareness!)
    world.update(dt, latestAudioState, elapsed, camera.position);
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

    club.update(dt, latestAudioState, elapsed);
    npcs.update(
      dt,
      latestAudioState,
      elapsed,
      camera.position,
      intoxState.level,
      player.getLoadout().isDancing
    );

    const brawlEvent = npcs.consumeBrawlEvent();
    if (brawlEvent) {
      if (brawlEvent.type === 'whistle') {
        audio.playSfx('whistle');
      }
      ui.showToast(brawlEvent.message, 4600);
    }

    // Smooth atmospheric fog adaptation across all club zones (softened for readable contrast)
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
              : zone === 'backrooms'
                ? 0.01
                : 0.01;
    const targetFogColor =
      zone === 'interior' || zone === 'mezzanine' || zone === 'ruby'
        ? interiorFogColor
        : zone === 'backrooms' || zone === 'arcade'
          ? backroomsFogColor
          : exteriorFogColor;
    fog.density += (targetFogDensity - fog.density) * (1 - Math.exp(-3.5 * dt));
    fog.color.lerp(targetFogColor, 1 - Math.exp(-3.5 * dt));

    // Periodic heavy woozy eyelid blink dips at sloshed/blackout (or cinematic removal curtain)
    let blink = removalBlink;
    if (!removalActive && !gameEnded && !ui.isPaparazziOpen() && intoxState.level > 0.7) {
      const heavyStrength = (intoxState.level - 0.7) / 0.3;
      const cycle = elapsed % 5.8;
      if (cycle < 1.15) {
        const wave = Math.sin((cycle / 1.15) * Math.PI);
        blink = Math.max(blink, Math.pow(wave, 1.8) * (0.28 + heavyStrength * 0.34));
      }
    }

    intoxicationPass.update(elapsed, intoxState.level, latestAudioState.bass, blink);

    // Update live HUD
    ui.updateAudioHUD(latestAudioState);

    // Render: use EffectComposer whenever bloom OR intoxication shader/blink is active
    const needsPost = highQuality || intoxState.level >= 0.005 || blink >= 0.005;
    bloomPass.enabled = highQuality;
    if (needsPost) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  };

  requestAnimationFrame(tick);
}

bootstrap();
