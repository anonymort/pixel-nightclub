import * as THREE from 'three';
import { touchLookDelta } from './touchInput';
import {
  LAYOUT,
  MEZZANINE_Y,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_SPAWN,
  WORLD_BOUNDS,
  isOnDanceFloor,
  isOnMezzanineDeck,
} from '../config/layout';
import type {
  AABB,
  AudioReactiveState,
  CircleCollider,
  CostumeId,
  HeldDrinkState,
  Interactable,
  InteractionContext,
  IntoxicationStage,
  IntoxicationState,
  PlayerLoadout,
} from '../types';

export interface PlayerCallbacks {
  onInteract: (item: Interactable) => void;
  onSipDrink: (drinkName: string, sipsRemaining: number, finished: boolean) => void;
  onPointerLockChange: (locked: boolean) => void;
  onIntoxicationChange?: (
    state: IntoxicationState,
    newlyReachedStage: IntoxicationStage | null,
    soberingUp?: boolean
  ) => void;
  onMaxIntoxication?: () => void;
  onToggleDance?: () => void;
  onDanceAutoStopped?: () => void;
  onProvoke?: () => void;
  onThrowPunch?: () => void;
  onBlockChange?: (blocking: boolean) => void;
  onHardBumpNpc?: (npcId: string) => void;
}

const COSTUME_SLEEVE_COLORS: Record<CostumeId, { sleeve: number; cuff: number }> = {
  'midnight-tux': { sleeve: 0x181529, cuff: 0xe8c04d },
  'cyber-rave': { sleeve: 0x131d3a, cuff: 0x00e5ff },
  'velvet-glamour': { sleeve: 0x7c1034, cuff: 0xdca94a },
  'street-icon': { sleeve: 0x0f513e, cuff: 0xf1eadf },
  'after-hours-gold': { sleeve: 0xc8a156, cuff: 0xf7f1e5 },
};

export const COSTUME_ORDER: readonly CostumeId[] = [
  'midnight-tux',
  'cyber-rave',
  'velvet-glamour',
  'street-icon',
  'after-hours-gold',
];

const STAGE_ORDER: Record<IntoxicationStage, number> = {
  sober: 0,
  'warmed-up': 1,
  euphoric: 2,
  tipsy: 3,
  sloshed: 4,
  blackout: 5,
};

export function computeIntoxicationStage(drinksConsumed: number): IntoxicationStage {
  if (drinksConsumed < 1) return 'sober';
  if (drinksConsumed < 3) return 'warmed-up';
  if (drinksConsumed < 5) return 'euphoric';
  if (drinksConsumed < 7) return 'tipsy';
  if (drinksConsumed < 9) return 'sloshed';
  return 'blackout';
}

/**
 * Scales intoxication level smoothly from 0 (< 3 drinks) to 1 (10 drinks),
 * avoiding the dead-zone at 3.0 where the euphoric stage begins.
 */
export function computeIntoxicationLevel(drinksConsumed: number): number {
  if (drinksConsumed < 2.995) return 0;
  const raw = 0.05 + ((drinksConsumed - 3) / 7) * 0.95;
  return THREE.MathUtils.clamp(raw, 0.05, 1);
}

const MAX_POINTER_DELTA = 80;

export class PlayerController {
  readonly camera: THREE.PerspectiveCamera;
  readonly position = new THREE.Vector3(PLAYER_SPAWN.x, 0, PLAYER_SPAWN.z);

  yaw = 0; // 0 = facing -Z (club entrance)
  pitch = 0;

  private footY = 0;
  private velocity = new THREE.Vector3();
  private keys = new Set<string>();
  private enabled = false;
  private controlLocked = false;
  private pointerLocked = false;
  private isDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Controls & comfort preferences
  private mouseSensitivity = 1.0;
  private invertY = false;
  private comfortMode = false;

  // Optional mobile/touch joystick input
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private touchBlocking = false;
  private touchSensitivity = 1.0;

  private bobPhase = 0;
  private bobAmount = 0;
  private grooveSway = 0;
  private readonly baseFov = 68;

  // Progressive intoxication state (0..10 drinks; +1/3 per sip; dynamically wears off over time)
  private drinksConsumed = 0;
  private isBeingRemoved = false;
  private highestAnnouncedStageRank = 0;
  private timeSinceLastSip = 0;
  private soberingUp = false;
  private lastNotifiedDrinks = 0;
  private lastNotifiedSobering = false;

  // Held first-person cocktail glass viewmodel (right hand)
  private drinkGroup: THREE.Group;
  private drinkLiquidMesh: THREE.Mesh;
  private drinkLiquidMat: THREE.MeshStandardMaterial;
  private drinkIce1: THREE.Mesh;
  private drinkIce2: THREE.Mesh;
  private drink: HeldDrinkState | null = null;
  private sipTimer = 0;
  private readonly sipDuration = 0.95;
  private pendingClearDrink = false;

  // Held off-hand glowstick viewmodel (left hand)
  private glowstickGroup: THREE.Group;
  private glowstickMat: THREE.MeshStandardMaterial;

  // First-person costumed sleeve/glove combat forearms (zero gore!)
  private combatArmsGroup: THREE.Group;
  private leftFistGroup: THREE.Group;
  private rightFistGroup: THREE.Group;
  private sleeveMat: THREE.MeshStandardMaterial;
  private cuffMat: THREE.MeshStandardMaterial;
  private combatActive = false;
  private spaceBlocking = false;
  private forcedBlocking = false;
  private blockBlend = 0;
  private punchTimer = 0;
  private punchCooldown = 0;
  private punchHand: 0 | 1 = 1; // alternates 0 (left jab) / 1 (right hook)
  private readonly punchDuration = 0.34;
  private readonly punchCooldownDuration = 0.38;
  private impactPitch = 0;
  private impactRoll = 0;
  private koDazeLevel = 0;
  private isKnockedOut = false;
  private koEyeDrop = 0;
  private lastHardBumpTime = -10;
  private lastKnownSpeed = 0;
  private lastElapsed = 0;

  // Player carried accessories / loadout
  private hasVipPass = false;
  private hasBackstagePass = false;
  private hasGlowstick = false;
  private glowstickColor = 0x00ffaa;
  private hasShades = false;
  private coatChecked = false;
  private coatTicketNumber: number | null = null;
  private coatCheckCount = 0;
  private costume: CostumeId = 'midnight-tux';
  private romancePartner: string | null = null;
  private isDancing = false;
  private danceOrigin = new THREE.Vector3();

  private focusedInteractable: Interactable | null = null;
  private readonly forwardScratch = new THREE.Vector3();
  private readonly rightScratch = new THREE.Vector3();
  private readonly moveScratch = new THREE.Vector3();
  private readonly toTargetScratch = new THREE.Vector3();
  private readonly eulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly domElement: HTMLElement;
  private readonly callbacks: PlayerCallbacks;
  private readonly cleanupFns: Array<() => void> = [];

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    callbacks: PlayerCallbacks
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.callbacks = callbacks;

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.comfortMode = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // Build first-person cocktail glass viewmodel attached to right side of camera
    const { group, liquidMesh, liquidMat, ice1, ice2 } = this.createDrinkViewmodel();
    this.drinkGroup = group;
    this.drinkLiquidMesh = liquidMesh;
    this.drinkLiquidMat = liquidMat;
    this.drinkIce1 = ice1;
    this.drinkIce2 = ice2;
    this.drinkGroup.visible = false;
    this.camera.add(this.drinkGroup);

    // Build left off-hand neon glowstick viewmodel
    const gs = this.createGlowstickViewmodel();
    this.glowstickGroup = gs.group;
    this.glowstickMat = gs.mat;
    this.glowstickGroup.visible = false;
    this.camera.add(this.glowstickGroup);

    // Build first-person costumed sleeve/glove combat forearms (hidden when idle)
    const arms = this.createCombatArmsViewmodel();
    this.combatArmsGroup = arms.root;
    this.leftFistGroup = arms.leftArm;
    this.rightFistGroup = arms.rightArm;
    this.sleeveMat = arms.sleeveMat;
    this.cuffMat = arms.cuffMat;
    this.combatArmsGroup.visible = false;
    this.camera.add(this.combatArmsGroup);

    this.syncCameraTransform(0, 0, 0);
    this.bindEvents();
  }

  private createDrinkViewmodel(): {
    group: THREE.Group;
    liquidMesh: THREE.Mesh;
    liquidMat: THREE.MeshStandardMaterial;
    ice1: THREE.Mesh;
    ice2: THREE.Mesh;
  } {
    const group = new THREE.Group();
    // Scaled and seated well inside PLAYER_RADIUS (0.38m) so it never clips into walls
    group.position.set(0.2, -0.18, -0.31);
    group.rotation.set(0.08, -0.18, 0.06);
    group.scale.setScalar(0.74);

    // Performance-friendly Fresnel-styled glass (no MeshPhysicalMaterial transmission double-render!)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xdff4ff,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.14,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.036, 0.115, 20, 1, true),
      glassMat
    );
    group.add(glass);

    // Crisp rim highlight ring for realistic cocktail-glass edge catch
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.044, 0.0022, 8, 22),
      new THREE.MeshStandardMaterial({
        color: 0xf0f9ff,
        emissive: 0xbae6fd,
        emissiveIntensity: 0.32,
        roughness: 0.1,
        metalness: 0.4,
        transparent: true,
        opacity: 0.72,
      })
    );
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.057;
    group.add(rim);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.035, 0.018, 20),
      new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        roughness: 0.15,
        metalness: 0.15,
        transparent: true,
        opacity: 0.65,
      })
    );
    base.position.y = -0.05;
    group.add(base);

    const liquidMat = new THREE.MeshStandardMaterial({
      color: 0xff2a9d,
      emissive: 0xff2a9d,
      emissiveIntensity: 0.38,
      roughness: 0.15,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86,
    });
    const liquidMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.033, 0.078, 18),
      liquidMat
    );
    liquidMesh.position.y = -0.006;
    group.add(liquidMesh);

    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xe6f7ff,
      roughness: 0.12,
      metalness: 0.08,
      transparent: true,
      opacity: 0.62,
    });
    const iceGeo = new THREE.BoxGeometry(0.02, 0.02, 0.02);
    const ice1 = new THREE.Mesh(iceGeo, iceMat);
    ice1.position.set(-0.01, 0.014, 0.006);
    ice1.rotation.set(0.3, 0.5, 0.2);
    group.add(ice1);

    const ice2 = new THREE.Mesh(iceGeo, iceMat);
    ice2.position.set(0.012, 0.018, -0.008);
    ice2.rotation.set(-0.4, 0.2, 0.6);
    group.add(ice2);

    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0028, 0.0028, 0.145, 8),
      new THREE.MeshStandardMaterial({
        color: 0x00e5ff,
        emissive: 0x00e5ff,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    straw.position.set(0.016, 0.024, -0.005);
    straw.rotation.z = -0.22;
    group.add(straw);

    const garnish = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.005, 12),
      new THREE.MeshStandardMaterial({
        color: 0xffa62b,
        emissive: 0xff6b00,
        emissiveIntensity: 0.25,
        roughness: 0.5,
      })
    );
    garnish.position.set(-0.036, 0.056, 0.006);
    garnish.rotation.set(0.3, 0.2, 1.15);
    group.add(garnish);

    return { group, liquidMesh, liquidMat, ice1, ice2 };
  }

  private createGlowstickViewmodel(): {
    group: THREE.Group;
    mat: THREE.MeshStandardMaterial;
  } {
    const group = new THREE.Group();
    group.position.set(-0.21, -0.17, -0.3);
    group.rotation.set(0.22, 0.22, -0.28);
    group.scale.setScalar(0.74);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x00ffaa,
      emissive: 0x00ffaa,
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.05,
    });
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.18, 12), mat);
    tube.position.y = 0.03;
    group.add(tube);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.032, 12),
      new THREE.MeshStandardMaterial({ color: 0x161420, roughness: 0.5, metalness: 0.3 })
    );
    cap.position.y = -0.072;
    group.add(cap);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.01, 10, 8), mat);
    tip.position.y = 0.12;
    group.add(tip);

    return { group, mat };
  }

  private createCombatArmsViewmodel(): {
    root: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    sleeveMat: THREE.MeshStandardMaterial;
    cuffMat: THREE.MeshStandardMaterial;
  } {
    const root = new THREE.Group();
    const palette = COSTUME_SLEEVE_COLORS[this.costume];
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: palette.sleeve,
      roughness: 0.42,
      metalness: 0.22,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: palette.cuff,
      emissive: palette.cuff,
      emissiveIntensity: 0.28,
      roughness: 0.25,
      metalness: 0.5,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x16141f,
      roughness: 0.36,
      metalness: 0.25,
    });
    const knuckleAccentMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });

    const buildArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      // Tailored jacket forearm sleeve
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.24, 14), sleeveMat);
      sleeve.rotation.x = Math.PI * 0.5;
      sleeve.position.set(0, 0, 0.06);
      arm.add(sleeve);

      // Decorative cuff trim
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.022, 14), cuffMat);
      cuff.rotation.x = Math.PI * 0.5;
      cuff.position.set(0, 0, -0.052);
      arm.add(cuff);

      // Stylized leather nightlife glove fist (zero gore!)
      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.068, 0.082), gloveMat);
      fist.position.set(0, 0.004, -0.105);
      arm.add(fist);

      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.032, 0.052), gloveMat);
      thumb.position.set(-side * 0.038, 0.018, -0.092);
      thumb.rotation.z = side * 0.35;
      arm.add(thumb);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.012, 0.016), knuckleAccentMat);
      strip.position.set(0, 0.028, -0.142);
      arm.add(strip);

      return arm;
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    leftArm.position.set(-0.22, -0.32, -0.22);
    rightArm.position.set(0.22, -0.32, -0.22);
    root.add(leftArm, rightArm);

    return { root, leftArm, rightArm, sleeveMat, cuffMat };
  }

  private syncCostumeSleeves(): void {
    const palette = COSTUME_SLEEVE_COLORS[this.costume];
    this.sleeveMat.color.setHex(palette.sleeve);
    this.cuffMat.color.setHex(palette.cuff);
    this.cuffMat.emissive.setHex(palette.cuff);
  }

  private canControl(): boolean {
    return this.enabled && !this.controlLocked;
  }

  private bindEvents(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!this.canControl()) return;
      const code = e.code;
      this.keys.add(code);

      if (code === 'KeyE' && !e.repeat) {
        this.triggerFocusedInteract();
      } else if (code === 'KeyF' && !e.repeat) {
        this.sipDrink();
      } else if (code === 'KeyV' && !e.repeat) {
        this.callbacks.onToggleDance?.();
      } else if (code === 'KeyX' && !e.repeat) {
        this.callbacks.onProvoke?.();
      } else if (code === 'KeyC' && !e.repeat) {
        this.callbacks.onThrowPunch?.();
      } else if (code === 'Space' && this.combatActive) {
        e.preventDefault();
        if (!this.spaceBlocking) {
          this.spaceBlocking = true;
          this.callbacks.onBlockChange?.(this.isBlocking());
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.spaceBlocking) {
        this.spaceBlocking = false;
        this.callbacks.onBlockChange?.(this.isBlocking());
      }
    };

    const onBlur = () => {
      this.keys.clear();
      this.isDragging = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchSprint = false;
      if (this.spaceBlocking) {
        this.spaceBlocking = false;
        this.callbacks.onBlockChange?.(this.isBlocking());
      }
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
      this.callbacks.onPointerLockChange(this.pointerLocked);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!this.canControl()) return;
      const intox = this.getIntoxication().level;
      // Progressive mouse sluggishness above tipsy/sloshed (reduced in Comfort Mode)
      const sluggish =
        !this.comfortMode && intox > 0.55 ? 1 - (intox - 0.55) * 0.42 : 1;
      const sensitivity = 0.0021 * this.mouseSensitivity * sluggish;
      const ySign = this.invertY ? -1 : 1;

      if (this.pointerLocked) {
        // Clamp pointer-lock engagement spikes so camera never whips 180 degrees
        const mx = THREE.MathUtils.clamp(e.movementX, -MAX_POINTER_DELTA, MAX_POINTER_DELTA);
        const my = THREE.MathUtils.clamp(e.movementY, -MAX_POINTER_DELTA, MAX_POINTER_DELTA);
        this.yaw -= mx * sensitivity;
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - my * sensitivity * ySign,
          -1.42,
          1.42
        );
      } else if (this.isDragging) {
        const dx = THREE.MathUtils.clamp(
          e.clientX - this.lastDragX,
          -MAX_POINTER_DELTA,
          MAX_POINTER_DELTA
        );
        const dy = THREE.MathUtils.clamp(
          e.clientY - this.lastDragY,
          -MAX_POINTER_DELTA,
          MAX_POINTER_DELTA
        );
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.yaw -= dx * sensitivity * 1.35;
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - dy * sensitivity * 1.35 * ySign,
          -1.42,
          1.42
        );
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!this.canControl() || e.button !== 0) return;
      this.isDragging = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      if (!this.pointerLocked) {
        this.requestPointerLock();
      }
    };

    const onMouseUp = () => {
      this.isDragging = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousemove', onMouseMove);
    this.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    this.cleanupFns.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('blur', onBlur),
      () => document.removeEventListener('pointerlockchange', onPointerLockChange),
      () => window.removeEventListener('mousemove', onMouseMove),
      () => this.domElement.removeEventListener('mousedown', onMouseDown),
      () => window.removeEventListener('mouseup', onMouseUp)
    );
  }

  setMouseSensitivity(value: number): void {
    this.mouseSensitivity = THREE.MathUtils.clamp(value, 0.3, 2.2);
  }

  getMouseSensitivity(): number {
    return this.mouseSensitivity;
  }

  setInvertY(invert: boolean): void {
    this.invertY = invert;
  }

  getInvertY(): boolean {
    return this.invertY;
  }

  setComfortMode(enabled: boolean): void {
    this.comfortMode = enabled;
  }

  getComfortMode(): boolean {
    return this.comfortMode;
  }

  setTouchMove(x: number, y: number, sprint = false): void {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
    this.touchSprint = sprint;
  }

  setTouchSensitivity(value: number): void {
    this.touchSensitivity = THREE.MathUtils.clamp(value, 0.3, 2.2);
  }

  getTouchSensitivity(): number {
    return this.touchSensitivity;
  }

  applyTouchLook(dx: number, dy: number): void {
    if (!this.canControl()) return;
    const intox = this.getIntoxication().level;
    // Same progressive sluggishness as the mouse (off in Comfort Mode)
    const sluggish = !this.comfortMode && intox > 0.55 ? 1 - (intox - 0.55) * 0.42 : 1;
    const d = touchLookDelta(dx, dy, this.touchSensitivity, this.invertY, sluggish, MAX_POINTER_DELTA);
    this.yaw += d.yaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + d.pitch, -1.42, 1.42);
  }

  /** Hold-to-guard from the on-screen Guard button (mirrors holding Space). */
  setTouchBlocking(blocking: boolean): void {
    if (this.touchBlocking === blocking) return;
    this.touchBlocking = blocking;
    this.callbacks.onBlockChange?.(this.isBlocking());
  }

  getFootElevation(): number {
    return this.footY;
  }

  setCombatActive(active: boolean): void {
    this.combatActive = active;
    if (!active && (this.spaceBlocking || this.forcedBlocking || this.touchBlocking)) {
      this.spaceBlocking = false;
      this.touchBlocking = false;
      this.forcedBlocking = false;
      this.callbacks.onBlockChange?.(false);
    }
  }

  setForcedBlocking(blocking: boolean): boolean {
    this.forcedBlocking = blocking;
    this.callbacks.onBlockChange?.(this.isBlocking());
    return this.isBlocking();
  }

  isBlocking(): boolean {
    return this.forcedBlocking || (this.combatActive && (this.spaceBlocking || this.touchBlocking));
  }

  triggerPunchSwing(allowImmediate = false): boolean {
    if (!allowImmediate && this.punchCooldown > 0) return false;
    this.punchCooldown = this.punchCooldownDuration;
    this.punchTimer = this.punchDuration;
    this.punchHand = this.punchHand === 1 ? 0 : 1;
    this.triggerImpactJolt(0.55);
    return true;
  }

  triggerImpactJolt(strength = 1.0): void {
    if (this.comfortMode) return;
    this.impactPitch = Math.min(0.16, this.impactPitch + 0.065 * strength);
    const dir = this.punchHand === 1 ? -1 : 1;
    this.impactRoll = THREE.MathUtils.clamp(
      this.impactRoll + dir * 0.085 * strength,
      -0.22,
      0.22
    );
  }

  setKoDazeState(dazeLevel: number, knockedOut: boolean): void {
    this.koDazeLevel = THREE.MathUtils.clamp(dazeLevel, 0, 1);
    this.isKnockedOut = knockedOut;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.isDragging = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchSprint = false;
    }
  }

  setControlLocked(locked: boolean): void {
    this.controlLocked = locked;
    if (locked) {
      this.keys.clear();
      this.isDragging = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchSprint = false;
      this.velocity.set(0, 0, 0);
    }
  }

  setIsBeingRemoved(removing: boolean): void {
    this.isBeingRemoved = removing;
    this.callbacks.onIntoxicationChange?.(this.getIntoxication(), null);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestPointerLock(): void {
    try {
      const promise = this.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          // Graceful fallback when pointer lock is unavailable
        });
      }
    } catch {
      // Ignore pointer lock rejection
    }
  }

  teleport(x: number, y: number, z: number, yaw?: number, pitch?: number): void {
    this.position.set(x, 0, z);
    const desiredFootY = y > 0.05 ? Math.max(0, y - PLAYER_EYE_HEIGHT) : 0;
    this.footY = y > 0.05 ? desiredFootY : this.computeTargetFloorY(x, z, desiredFootY);
    this.position.y = this.footY;
    this.velocity.set(0, 0, 0);
    if (typeof yaw === 'number' && Number.isFinite(yaw)) {
      this.yaw = yaw;
    }
    if (typeof pitch === 'number' && Number.isFinite(pitch)) {
      this.pitch = THREE.MathUtils.clamp(pitch, -1.42, 1.42);
    }
    this.syncCameraTransform(0, 0, 0);
  }

  resetForNewNight(): void {
    this.isBeingRemoved = false;
    this.controlLocked = false;
    this.drinksConsumed = 0;
    this.highestAnnouncedStageRank = 0;
    this.timeSinceLastSip = 0;
    this.soberingUp = false;
    this.lastNotifiedDrinks = 0;
    this.lastNotifiedSobering = false;
    this.clearHeldDrink();
    this.hasVipPass = false;
    this.hasBackstagePass = false;
    this.hasGlowstick = false;
    this.glowstickGroup.visible = false;
    this.hasShades = false;
    this.coatChecked = false;
    this.coatTicketNumber = null;
    this.coatCheckCount = 0;
    this.romancePartner = null;
    this.isDancing = false;
    this.combatActive = false;
    this.spaceBlocking = false;
    this.forcedBlocking = false;
    this.touchBlocking = false;
    this.blockBlend = 0;
    this.punchTimer = 0;
    this.punchCooldown = 0;
    this.impactPitch = 0;
    this.impactRoll = 0;
    this.koDazeLevel = 0;
    this.isKnockedOut = false;
    this.koEyeDrop = 0;
    this.combatArmsGroup.visible = false;
    this.keys.clear();
    this.isDragging = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.teleport(PLAYER_SPAWN.x, PLAYER_SPAWN.y, PLAYER_SPAWN.z, 0, 0);
    this.callbacks.onIntoxicationChange?.(this.getIntoxication(), null, false);
  }

  steerLookToward(targetYaw: number, targetPitch: number, dt: number): void {
    const t = 1 - Math.exp(-5.5 * dt);
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * t;
    this.pitch += (THREE.MathUtils.clamp(targetPitch, -1.42, 1.42) - this.pitch) * t;
  }

  // ---------- INTOXICATION STATE ----------
  getIntoxication(): IntoxicationState {
    const level = computeIntoxicationLevel(this.drinksConsumed);
    return {
      drinksConsumed: Number(this.drinksConsumed.toFixed(2)),
      level: Number(level.toFixed(3)),
      stage: computeIntoxicationStage(this.drinksConsumed),
      isBeingRemoved: this.isBeingRemoved,
    };
  }

  setDrinksConsumed(count: number, silent = false): IntoxicationState {
    const clamped = THREE.MathUtils.clamp(count, 0, 10);
    this.drinksConsumed = clamped >= 9.995 ? 10 : clamped;
    this.timeSinceLastSip = 0;
    this.soberingUp = false;
    this.lastNotifiedDrinks = this.drinksConsumed;
    this.lastNotifiedSobering = false;

    const state = this.getIntoxication();
    const rank = STAGE_ORDER[state.stage];
    let newlyReached: IntoxicationStage | null = null;

    if (silent) {
      this.highestAnnouncedStageRank = rank;
    } else if (rank > this.highestAnnouncedStageRank) {
      this.highestAnnouncedStageRank = rank;
      newlyReached = state.stage;
    } else if (rank < this.highestAnnouncedStageRank) {
      this.highestAnnouncedStageRank = rank;
    }

    this.callbacks.onIntoxicationChange?.(state, newlyReached, false);

    if (!silent && this.drinksConsumed >= 10 && !this.isBeingRemoved) {
      this.callbacks.onMaxIntoxication?.();
    }
    return state;
  }

  isSoberingUp(): boolean {
    return this.soberingUp;
  }

  setTimeSinceSip(seconds: number): void {
    this.timeSinceLastSip = Math.max(0, seconds);
  }

  getTimeSinceSip(): number {
    return this.timeSinceLastSip;
  }

  simulateSobering(seconds: number): IntoxicationState {
    if (this.drinksConsumed <= 0 || this.isBeingRemoved) return this.getIntoxication();
    this.timeSinceLastSip = Math.max(this.timeSinceLastSip, 6.5);
    const rate = this.isDancing ? 0.045 : 0.028;
    this.drinksConsumed = Math.max(0, this.drinksConsumed - rate * Math.max(0, seconds));
    this.soberingUp = this.drinksConsumed > 0;
    const state = this.getIntoxication();
    this.highestAnnouncedStageRank = Math.min(
      this.highestAnnouncedStageRank,
      STAGE_ORDER[state.stage]
    );
    this.lastNotifiedDrinks = this.drinksConsumed;
    this.lastNotifiedSobering = this.soberingUp;
    this.callbacks.onIntoxicationChange?.(state, null, this.soberingUp);
    return state;
  }

  soberUp(drinksAmount: number): IntoxicationState {
    const prevTimeSinceSip = this.timeSinceLastSip;
    this.drinksConsumed = Math.max(0, this.drinksConsumed - Math.max(0, drinksAmount));
    // Preserve natural sobering timer instead of resetting it to 0
    this.timeSinceLastSip = prevTimeSinceSip;
    this.soberingUp = this.drinksConsumed > 0 && this.timeSinceLastSip > 6.0;
    const state = this.getIntoxication();
    this.highestAnnouncedStageRank = Math.min(
      this.highestAnnouncedStageRank,
      STAGE_ORDER[state.stage]
    );
    this.lastNotifiedDrinks = this.drinksConsumed;
    this.lastNotifiedSobering = this.soberingUp;
    this.callbacks.onIntoxicationChange?.(state, null, this.soberingUp);
    return state;
  }

  // ---------- DRINKS & LOADOUT ----------
  giveDrink(drinkName: string, colorHex: number): void {
    this.drink = {
      name: drinkName,
      colorHex,
      sipsRemaining: 3,
      maxSips: 3,
    };
    this.pendingClearDrink = false;
    this.drinkLiquidMat.color.setHex(colorHex);
    this.drinkLiquidMat.emissive.setHex(colorHex);
    this.updateDrinkLiquidLevel(1);
    this.drinkGroup.visible = true;
    this.sipTimer = 0;
  }

  clearHeldDrink(): void {
    this.drink = null;
    this.pendingClearDrink = false;
    this.drinkGroup.visible = false;
    this.sipTimer = 0;
  }

  private updateDrinkLiquidLevel(fraction: number): void {
    const f = THREE.MathUtils.clamp(fraction, 0.06, 1);
    const fullH = 0.078;
    const baseTopY = -0.042;
    this.drinkLiquidMesh.visible = fraction > 0.01;
    this.drinkLiquidMesh.scale.y = f;
    this.drinkLiquidMesh.position.y = baseTopY + fullH * f * 0.5;

    const surfaceY = baseTopY + fullH * f;
    this.drinkIce1.position.y = Math.max(baseTopY + 0.01, surfaceY - 0.012);
    this.drinkIce2.position.y = Math.max(baseTopY + 0.012, surfaceY - 0.009);
  }

  giveAccessory(
    item: 'glowstick' | 'vip-pass' | 'backstage-pass' | 'shades',
    colorHex?: number
  ): void {
    if (item === 'glowstick') {
      this.hasGlowstick = true;
      if (typeof colorHex === 'number') {
        this.glowstickColor = colorHex;
      }
      this.glowstickMat.color.setHex(this.glowstickColor);
      this.glowstickMat.emissive.setHex(this.glowstickColor);
      this.glowstickGroup.visible = true;
    } else if (item === 'vip-pass') {
      this.hasVipPass = true;
    } else if (item === 'backstage-pass') {
      this.hasBackstagePass = true;
    } else if (item === 'shades') {
      this.hasShades = true;
    }
  }

  getHeldDrink(): HeldDrinkState | null {
    if (!this.drink || this.pendingClearDrink) return null;
    return { ...this.drink };
  }

  toggleCoatCheck(): { checked: boolean; ticketNumber: number | null } {
    this.coatChecked = !this.coatChecked;
    if (this.coatChecked) {
      this.coatTicketNumber =
        this.coatCheckCount === 0 ? 42 : 12 + Math.floor(Math.random() * 78);
      this.coatCheckCount++;
    } else {
      this.coatTicketNumber = null;
    }
    return {
      checked: this.coatChecked,
      ticketNumber: this.coatTicketNumber,
    };
  }

  setCostume(costume: CostumeId): void {
    this.costume = costume;
    this.syncCostumeSleeves();
  }

  cycleCostume(): CostumeId {
    const idx = COSTUME_ORDER.indexOf(this.costume);
    const next = COSTUME_ORDER[(idx + 1) % COSTUME_ORDER.length];
    this.costume = next;
    this.syncCostumeSleeves();
    return next;
  }

  setRomancePartner(name: string | null): void {
    this.romancePartner = name;
  }

  consumeDrinkForGift(): string | null {
    if (!this.drink || this.pendingClearDrink || this.drink.sipsRemaining <= 0) {
      return null;
    }
    const name = this.drink.name;
    this.clearHeldDrink();
    return name;
  }

  setDancing(active: boolean): void {
    this.isDancing = active;
    if (active) {
      this.danceOrigin.copy(this.position);
    }
  }

  getLoadout(): PlayerLoadout {
    return {
      drink: this.getHeldDrink(),
      hasVipPass: this.hasVipPass,
      hasBackstagePass: this.hasBackstagePass,
      hasGlowstick: this.hasGlowstick,
      glowstickColor: this.glowstickColor,
      hasShades: this.hasShades,
      coatChecked: this.coatChecked,
      coatTicketNumber: this.coatTicketNumber,
      costume: this.costume,
      romancePartner: this.romancePartner,
      isDancing: this.isDancing,
    };
  }

  sipDrink(allowImmediate = false): boolean {
    if (!this.drink || this.pendingClearDrink || this.isBeingRemoved) return false;
    if (!allowImmediate && this.sipTimer > 0) return false;

    const drinkName = this.drink.name;
    this.drink.sipsRemaining = Math.max(0, this.drink.sipsRemaining - 1);
    const remaining = this.drink.sipsRemaining;
    const finished = remaining === 0;

    if (finished) {
      this.pendingClearDrink = true;
      this.updateDrinkLiquidLevel(0);
    } else {
      this.updateDrinkLiquidLevel(remaining / this.drink.maxSips);
    }

    this.sipTimer = allowImmediate && finished ? 0.05 : this.sipDuration;
    this.callbacks.onSipDrink(drinkName, remaining, finished);

    if (allowImmediate && finished) {
      this.drink = null;
      this.pendingClearDrink = false;
      this.drinkGroup.visible = false;
      this.sipTimer = 0;
    }

    // Add +1/3 drink per sip (30 sips = 10.0 full drinks)
    this.setDrinksConsumed(this.drinksConsumed + 1 / 3, false);
    return true;
  }

  getFocusedInteractable(): Interactable | null {
    return this.focusedInteractable;
  }

  triggerFocusedInteract(): boolean {
    if (!this.focusedInteractable || this.controlLocked) return false;
    this.callbacks.onInteract(this.focusedInteractable);
    return true;
  }

  getForward(target: THREE.Vector3): THREE.Vector3 {
    this.eulerScratch.set(this.pitch, this.yaw, 0, 'YXZ');
    target.set(0, 0, -1).applyEuler(this.eulerScratch).normalize();
    return target;
  }

  private computeTargetFloorY(x: number, z: number, currentFootY: number): number {
    const m = LAYOUT.mezzanine;

    // 1. West Mezzanine Grand Staircase (x = -5.2 at y = 0 -> x = -11.2 at y = 3.2, z = 3.8..5.8)
    if (
      x >= m.westStairs.minX &&
      x <= m.westStairs.maxX &&
      z >= m.westStairs.minZ &&
      z <= m.westStairs.maxZ
    ) {
      const t = THREE.MathUtils.clamp(
        (m.westStairs.maxX - x) / (m.westStairs.maxX - m.westStairs.minX),
        0,
        1
      );
      const stairY = t * MEZZANINE_Y;
      if (Math.abs(currentFootY - stairY) <= 0.95) {
        return stairY;
      }
    }

    // 2. East Mezzanine Grand Staircase (x = +5.2 at y = 0 -> x = +11.2 at y = 3.2, z = 3.8..5.8)
    if (
      x >= m.eastStairs.minX &&
      x <= m.eastStairs.maxX &&
      z >= m.eastStairs.minZ &&
      z <= m.eastStairs.maxZ
    ) {
      const t = THREE.MathUtils.clamp(
        (x - m.eastStairs.minX) / (m.eastStairs.maxX - m.eastStairs.minX),
        0,
        1
      );
      const stairY = t * MEZZANINE_Y;
      if (Math.abs(currentFootY - stairY) <= 0.95) {
        return stairY;
      }
    }

    // 3. Level 2 Mezzanine Walkable Deck (only when player is already elevated >= 2.2m)
    if (currentFootY >= 2.2 && isOnMezzanineDeck(x, z)) {
      return MEZZANINE_Y;
    }

    // 4. Ground-level & stage/VIP elevations
    if (
      x >= LAYOUT.djStage.minX &&
      x <= LAYOUT.djStage.maxX &&
      z >= LAYOUT.djStage.minZ &&
      z <= LAYOUT.djStage.maxZ
    ) {
      return LAYOUT.djStage.elevation;
    }

    const onLeftStairs =
      x >= LAYOUT.djStairsLeft.minX - 0.15 &&
      x <= LAYOUT.djStairsLeft.maxX + 0.1 &&
      z >= LAYOUT.djStairsLeft.minZ &&
      z <= LAYOUT.djStairsLeft.maxZ;
    const onRightStairs =
      x >= LAYOUT.djStairsRight.minX - 0.1 &&
      x <= LAYOUT.djStairsRight.maxX + 0.15 &&
      z >= LAYOUT.djStairsRight.minZ &&
      z <= LAYOUT.djStairsRight.maxZ;

    if (onLeftStairs || onRightStairs) {
      const t = THREE.MathUtils.clamp(
        (LAYOUT.djStairsLeft.maxZ - z) / (LAYOUT.djStairsLeft.maxZ - LAYOUT.djStairsLeft.minZ),
        0,
        1
      );
      return t * LAYOUT.djStage.elevation;
    }

    if (x >= 7.0 && x < LAYOUT.vip.minX && z >= -0.5 && z <= 1.5) {
      const t = THREE.MathUtils.clamp((x - 7.0) / (LAYOUT.vip.minX - 7.0), 0, 1);
      return t * LAYOUT.vip.elevation;
    }

    if (
      x >= LAYOUT.vip.minX &&
      x <= LAYOUT.vip.maxX &&
      z >= LAYOUT.vip.minZ &&
      z <= LAYOUT.vip.maxZ
    ) {
      return LAYOUT.vip.elevation;
    }

    if (isOnDanceFloor(x, z)) {
      return 0.02;
    }

    if (z >= LAYOUT.street.sidewalkMinZ && z <= LAYOUT.street.sidewalkMaxZ) {
      return 0.01;
    }

    if (z >= LAYOUT.street.oppositeSidewalkMinZ) {
      return 0.02;
    }

    return 0;
  }

  private guardDjStagePerimeter(prevX: number, prevZ: number): void {
    // Ground-level players cannot step directly up the 1.1m DJ stage walls or side flanks;
    // they must ascend the front-left or front-right stage stairs first.
    if (this.footY >= 0.78) return;

    const r = PLAYER_RADIUS;
    const st = LAYOUT.djStage;
    const minX = st.minX - r;
    const maxX = st.maxX + r;
    const minZ = st.minZ - r;
    const maxZ = st.maxZ + r;

    if (
      this.position.x <= minX ||
      this.position.x >= maxX ||
      this.position.z <= minZ ||
      this.position.z >= maxZ
    ) {
      return;
    }

    // Allow legitimate entry only through the top of the two front stair mouths
    const inLeftStairMouth =
      this.position.x >= LAYOUT.djStairsLeft.minX - 0.1 &&
      this.position.x <= LAYOUT.djStairsLeft.maxX + 0.1;
    const inRightStairMouth =
      this.position.x >= LAYOUT.djStairsRight.minX - 0.1 &&
      this.position.x <= LAYOUT.djStairsRight.maxX + 0.1;
    if ((inLeftStairMouth || inRightStairMouth) && this.position.z >= st.maxZ - 0.25) {
      return;
    }

    // Push out along the edge crossed from the previous frame (or shortest axis fallback)
    if (prevZ >= maxZ - 0.04) {
      this.position.z = maxZ;
      if (this.velocity.z < 0) this.velocity.z = 0;
    } else if (prevX <= minX + 0.04) {
      this.position.x = minX;
      if (this.velocity.x > 0) this.velocity.x = 0;
    } else if (prevX >= maxX - 0.04) {
      this.position.x = maxX;
      if (this.velocity.x < 0) this.velocity.x = 0;
    } else if (prevZ <= minZ + 0.04) {
      this.position.z = minZ;
      if (this.velocity.z > 0) this.velocity.z = 0;
    } else {
      const penLeft = Math.abs(this.position.x - minX);
      const penRight = Math.abs(maxX - this.position.x);
      const penFront = Math.abs(maxZ - this.position.z);
      const penBack = Math.abs(this.position.z - minZ);
      const minPen = Math.min(penLeft, penRight, penFront, penBack);
      if (minPen === penFront) this.position.z = maxZ;
      else if (minPen === penLeft) this.position.x = minX;
      else if (minPen === penRight) this.position.x = maxX;
      else this.position.z = minZ;
    }
  }

  private resolveCollisions(
    colliders: AABB[],
    dynamicColliders?: readonly CircleCollider[]
  ): void {
    const r = PLAYER_RADIUS;
    const playerBottom = this.footY;
    const playerTop = this.footY + 1.82;

    // 3 interleaved solver passes: Circle-vs-Circle (Player vs NPC) -> AABB walls/furniture -> world clamp
    for (let pass = 0; pass < 3; pass++) {
      // 1. Dynamic Circle-vs-Circle (Player vs active NPCs on matching floor elevation)
      if (dynamicColliders && dynamicColliders.length > 0) {
        for (let i = 0; i < dynamicColliders.length; i++) {
          const c = dynamicColliders[i];
          if (!c.active) continue;
          if (Math.abs(playerBottom - c.y) >= 1.25) continue;

          const dx = this.position.x - c.x;
          const dz = this.position.z - c.z;
          const minDist = r + c.radius;
          const distSq = dx * dx + dz * dz;

          if (distSq < minDist * minDist) {
            let nx: number;
            let nz: number;
            let dist: number;
            if (distSq > 1e-8) {
              dist = Math.sqrt(distSq);
              nx = dx / dist;
              nz = dz / dist;
            } else {
              dist = 0;
              nx = 1;
              nz = 0;
            }

            const push = minDist - dist;
            this.position.x += nx * push;
            this.position.z += nz * push;

            const vn = this.velocity.x * nx + this.velocity.z * nz;
            if (vn < 0) {
              this.velocity.x -= nx * vn;
              this.velocity.z -= nz * vn;
              // Detect hard sprinting/drunk shoulder bumps to prompt "[X] Argue"
              if (
                pass === 0 &&
                !this.combatActive &&
                this.lastElapsed - this.lastHardBumpTime > 4.0 &&
                (this.lastKnownSpeed > 4.2 ||
                  (this.lastKnownSpeed > 2.2 && this.getIntoxication().level > 0.15))
              ) {
                this.lastHardBumpTime = this.lastElapsed;
                this.callbacks.onHardBumpNpc?.(c.id);
              }
            }
          }
        }
      }

      // 2. Static AABB walls, doors, bar, stage, Level 2 railings, and furniture
      for (let i = 0; i < colliders.length; i++) {
        const box = colliders[i];
        if (box.active === false) continue;

        const minY = box.minY ?? -1;
        const maxY = box.maxY ?? 10;
        if (playerBottom + 0.35 >= maxY || playerTop <= minY) continue;

        const closestX = THREE.MathUtils.clamp(this.position.x, box.minX, box.maxX);
        const closestZ = THREE.MathUtils.clamp(this.position.z, box.minZ, box.maxZ);

        const dx = this.position.x - closestX;
        const dz = this.position.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < r * r) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const nz = dz / dist;
            const push = r - dist;
            this.position.x += nx * push;
            this.position.z += nz * push;
            const vn = this.velocity.x * nx + this.velocity.z * nz;
            if (vn < 0) {
              this.velocity.x -= nx * vn;
              this.velocity.z -= nz * vn;
            }
          } else {
            const penLeft = Math.abs(this.position.x - box.minX);
            const penRight = Math.abs(box.maxX - this.position.x);
            const penBack = Math.abs(this.position.z - box.minZ);
            const penFront = Math.abs(box.maxZ - this.position.z);
            const minPen = Math.min(penLeft, penRight, penBack, penFront);
            if (minPen === penLeft) this.position.x = box.minX - r;
            else if (minPen === penRight) this.position.x = box.maxX + r;
            else if (minPen === penBack) this.position.z = box.minZ - r;
            else this.position.z = box.maxZ + r;
          }
        }
      }

      // 3. Hard world bounds safety clamp
      this.position.x = THREE.MathUtils.clamp(this.position.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      this.position.z = THREE.MathUtils.clamp(this.position.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    }
  }

  private updateInteractableFocus(interactables: Interactable[]): void {
    if (this.controlLocked || !this.enabled) {
      this.focusedInteractable = null;
      return;
    }

    const camPos = this.camera.position;
    this.getForward(this.forwardScratch);

    let best: Interactable | null = null;
    let bestScore = -Infinity;

    for (let i = 0; i < interactables.length; i++) {
      const item = interactables[i];
      this.toTargetScratch.subVectors(item.position, camPos);
      const dist = this.toTargetScratch.length();
      if (dist > item.radius) continue;

      this.toTargetScratch.divideScalar(Math.max(dist, 0.001));
      const dot = this.forwardScratch.dot(this.toTargetScratch);
      if (dot < 0.55 && dist > 1.15) continue;

      const score = dot * 2.2 - dist * 0.45;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    this.focusedInteractable = best;
  }

  private syncCameraTransform(bobY: number, pitchOffset: number, swayRoll: number): void {
    this.camera.position.set(
      this.position.x,
      this.footY + PLAYER_EYE_HEIGHT + this.koEyeDrop + bobY,
      this.position.z
    );
    const effectivePitch = THREE.MathUtils.clamp(this.pitch + pitchOffset, -1.45, 1.45);
    this.eulerScratch.set(effectivePitch, this.yaw, swayRoll, 'YXZ');
    this.camera.quaternion.setFromEuler(this.eulerScratch);
  }

  update(
    dt: number,
    colliders: AABB[],
    interactables: Interactable[],
    audio: AudioReactiveState,
    elapsed: number,
    dynamicColliders?: readonly CircleCollider[]
  ): void {
    if (dt <= 0) {
      this.updateInteractableFocus(interactables);
      return;
    }

    // Dynamic alcohol metabolism — wears off gradually once > 6s since last sip
    if (!this.isBeingRemoved && !this.controlLocked) {
      this.timeSinceLastSip += dt;
      if (this.timeSinceLastSip > 6.0 && this.drinksConsumed > 0) {
        const decayRate = this.isDancing ? 0.045 : 0.028;
        this.drinksConsumed = Math.max(0, this.drinksConsumed - decayRate * dt);
        this.soberingUp = this.drinksConsumed > 0;
        const st = this.getIntoxication();
        this.highestAnnouncedStageRank = Math.min(
          this.highestAnnouncedStageRank,
          STAGE_ORDER[st.stage]
        );
        if (
          Math.abs(this.lastNotifiedDrinks - this.drinksConsumed) >= 0.03 ||
          this.drinksConsumed === 0 ||
          this.lastNotifiedSobering !== this.soberingUp
        ) {
          this.lastNotifiedDrinks = this.drinksConsumed;
          this.lastNotifiedSobering = this.soberingUp;
          this.callbacks.onIntoxicationChange?.(st, null, this.soberingUp);
        }
      } else if (this.soberingUp) {
        this.soberingUp = false;
        this.lastNotifiedSobering = false;
        this.callbacks.onIntoxicationChange?.(this.getIntoxication(), null, false);
      }
    }

    // Auto-stop dancing if player walks far away from dance spot or exits outside
    if (this.isDancing) {
      const distFromDance = Math.hypot(
        this.position.x - this.danceOrigin.x,
        this.position.z - this.danceOrigin.z
      );
      if (distFromDance > 4.5 || this.position.z > 9.5) {
        this.isDancing = false;
        this.callbacks.onDanceAutoStopped?.();
      }
    }

    const intox = this.getIntoxication().level;
    const activeControl = this.canControl();

    // Horizontal movement input (keyboard + optional touch joystick)
    this.moveScratch.set(0, 0, 0);
    let hasMoveInput = false;
    if (activeControl) {
      const keyFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      const keyStrafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const fwd = THREE.MathUtils.clamp(keyFwd + this.touchMoveY, -1, 1);
      const strafe = THREE.MathUtils.clamp(keyStrafe + this.touchMoveX, -1, 1);

      if (Math.abs(fwd) > 0.04 || Math.abs(strafe) > 0.04) {
        hasMoveInput = true;
        this.forwardScratch.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this.rightScratch.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        this.moveScratch
          .addScaledVector(this.forwardScratch, fwd)
          .addScaledVector(this.rightScratch, strafe);
        if (this.moveScratch.lengthSq() > 1) {
          this.moveScratch.normalize();
        }
      }
    }

    // Arrow-key smooth fallback look (respecting Invert-Y and Comfort Mode)
    if (activeControl) {
      const sluggish =
        !this.comfortMode && intox > 0.55 ? 1 - (intox - 0.55) * 0.35 : 1;
      const lookSpeed = 1.9 * this.mouseSensitivity * sluggish;
      const ySign = this.invertY ? -1 : 1;
      if (this.keys.has('ArrowLeft')) this.yaw += lookSpeed * dt;
      if (this.keys.has('ArrowRight')) this.yaw -= lookSpeed * dt;
      if (this.keys.has('ArrowUp')) {
        this.pitch = THREE.MathUtils.clamp(this.pitch + lookSpeed * 0.7 * ySign * dt, -1.42, 1.42);
      }
      if (this.keys.has('ArrowDown')) {
        this.pitch = THREE.MathUtils.clamp(this.pitch - lookSpeed * 0.7 * ySign * dt, -1.42, 1.42);
      }

      // Subtle yaw drift ONLY while actively walking and sloshed (never while standing still to interact!)
      if (hasMoveInput && !this.comfortMode && intox > 0.55) {
        const yawDriftFactor = (intox - 0.55) / 0.45;
        this.yaw += Math.sin(elapsed * 1.15) * 0.14 * yawDriftFactor * dt;
      }
    }

    const sprinting =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || (activeControl && this.touchSprint);
    const sprintPenalty = intox > 0.65 ? ((intox - 0.65) / 0.35) * 1.95 : 0;
    const walkPenalty = intox * 0.55;
    const coatBoost = this.coatChecked ? 1.06 : 1.0;
    const maxSpeed =
      (sprinting ? Math.max(3.4, 5.6 - sprintPenalty) : 3.45 - walkPenalty) * coatBoost;

    // Progressive floaty inertia (slower accel/decel damping from 13.5 down to 3.4)
    const accel = this.comfortMode
      ? 13.5
      : THREE.MathUtils.lerp(13.5, 3.4, Math.pow(intox, 1.15));

    let targetVx = this.moveScratch.x * maxSpeed;
    let targetVz = this.moveScratch.z * maxSpeed;

    // Progressive lateral stumble ONLY when actively moving (zero involuntary drift while standing still!)
    if (activeControl && hasMoveInput && !this.comfortMode && intox > 0.04) {
      this.rightScratch.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const stumbleWave = Math.sin(elapsed * 1.9) + 0.6 * Math.sin(elapsed * 3.3);
      const stumbleMag = intox * intox * 1.38;
      targetVx += this.rightScratch.x * stumbleWave * stumbleMag;
      targetVz += this.rightScratch.z * stumbleWave * stumbleMag;
    }

    const smooth = 1 - Math.exp(-accel * dt);
    this.velocity.x += (targetVx - this.velocity.x) * smooth;
    this.velocity.z += (targetVz - this.velocity.z) * smooth;

    const prevX = this.position.x;
    const prevZ = this.position.z;

    if (!this.controlLocked) {
      this.position.x += this.velocity.x * dt;
      this.position.z += this.velocity.z * dt;

      this.guardDjStagePerimeter(prevX, prevZ);
      this.resolveCollisions(colliders, dynamicColliders);
      this.guardDjStagePerimeter(prevX, prevZ);
    }

    // Smooth multi-level elevation step-up
    const targetFloor = this.computeTargetFloorY(this.position.x, this.position.z, this.footY);
    this.footY += (targetFloor - this.footY) * (1 - Math.exp(-15 * dt));
    this.position.y = this.footY;

    // Head-bob + dance-floor groove + progressive drunken dutch roll & KO slump
    this.lastElapsed = elapsed;
    const actualSpeed =
      Math.hypot(this.position.x - prevX, this.position.z - prevZ) / Math.max(dt, 0.001);
    this.lastKnownSpeed = actualSpeed;
    const speedRatio = THREE.MathUtils.clamp(actualSpeed / 3.45, 0, 1.45);
    this.bobAmount += (speedRatio - this.bobAmount) * (1 - Math.exp(-10 * dt));
    this.bobPhase += dt * (6.8 + speedRatio * 3.2) * (speedRatio > 0.08 ? 1 : 0);

    // Damped punch cooldown, impact jolt, and KO sidewalk slump (1.68m -> 0.68m)
    if (this.punchCooldown > 0) {
      this.punchCooldown = Math.max(0, this.punchCooldown - dt);
    }
    if (this.punchTimer > 0) {
      this.punchTimer = Math.max(0, this.punchTimer - dt);
    }
    const joltDamp = Math.exp(-11 * dt);
    this.impactPitch *= joltDamp;
    this.impactRoll *= joltDamp;

    const targetKoDrop = this.isKnockedOut ? -1.0 : 0; // drops eye height from 1.68m -> 0.68m
    this.koEyeDrop += (targetKoDrop - this.koEyeDrop) * (1 - Math.exp(-(this.isKnockedOut ? 3.2 : 4.2) * dt));

    const onRubyFloor =
      this.footY < 1.0 &&
      this.position.x >= 15.8 &&
      this.position.x <= 23.2 &&
      this.position.z >= -4.4 &&
      this.position.z <= 2.0;
    const onFloor =
      (this.footY < 1.5 && isOnDanceFloor(this.position.x, this.position.z)) || onRubyFloor;
    const targetGroove = this.isDancing
      ? 1.5 + audio.bass * 0.9
      : onFloor
        ? 0.55 + audio.bass * 0.65
        : 0;
    this.grooveSway += (targetGroove - this.grooveSway) * (1 - Math.exp(-5.0 * dt));

    const motionMult = this.comfortMode ? 0 : 1;
    const effectiveDizzy = Math.max(intox, this.koDazeLevel);
    const walkBobY = Math.sin(this.bobPhase * 2) * 0.028 * this.bobAmount * (this.comfortMode ? 0.3 : 1);
    const beatBounceY =
      (this.isDancing
        ? Math.abs(Math.sin(audio.beatPhase * Math.PI)) * (0.048 + audio.bass * 0.026)
        : Math.sin(audio.beatPhase * Math.PI * 2) * 0.014 * this.grooveSway) * motionMult;
    const dancePitchNod =
      (this.isDancing ? Math.sin(audio.beatPhase * Math.PI * 2) * 0.022 : 0) * motionMult;

    const drunkRoll =
      (Math.sin(elapsed * 1.45) * 0.65 + Math.sin(elapsed * 2.75) * 0.35) *
      (effectiveDizzy * 0.14 + this.koDazeLevel * 0.12) *
      motionMult;
    const drunkPitchBob =
      (Math.cos(elapsed * 1.8) * 0.65 + Math.sin(elapsed * 3.1) * 0.35) *
      (effectiveDizzy * effectiveDizzy * 0.045) *
      motionMult;
    const koSlumpTiltPitch = this.isKnockedOut ? 0.18 * Math.min(1, Math.abs(this.koEyeDrop)) : 0;
    const koSlumpRoll = this.isKnockedOut ? 0.24 * Math.min(1, Math.abs(this.koEyeDrop)) : 0;
    const drunkBobY = Math.sin(elapsed * 2.2) * (effectiveDizzy * 0.025) * motionMult;

    const danceRoll =
      (this.isDancing
        ? Math.sin(audio.barPhase * Math.PI * 2) * 0.036
        : Math.sin(audio.barPhase * Math.PI * 2) * 0.011 * this.grooveSway) * motionMult;

    const swayRoll =
      Math.cos(this.bobPhase) * 0.006 * this.bobAmount * motionMult +
      danceRoll +
      drunkRoll +
      koSlumpRoll +
      this.impactRoll;

    // Smooth FOV breathing lerp (prevents sudden FOV snap when sobering)
    const targetFov =
      !this.comfortMode && effectiveDizzy > 0.02
        ? this.baseFov +
          (Math.sin(elapsed * 1.1) * 4.8 + audio.bass * 1.4) * effectiveDizzy +
          this.koDazeLevel * 3.2
        : this.baseFov;
    const nextFov = this.camera.fov + (targetFov - this.camera.fov) * (1 - Math.exp(-8 * dt));
    if (Math.abs(nextFov - this.camera.fov) > 0.008) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.syncCameraTransform(
      walkBobY + beatBounceY + drunkBobY,
      drunkPitchBob + dancePitchNod + koSlumpTiltPitch + this.impactPitch,
      swayRoll
    );

    // Animate 1st-person costumed sleeve/glove combat forearms (punch hook + raised guard)
    const blockingNow = this.isBlocking();
    const targetBlock = blockingNow ? 1 : 0;
    this.blockBlend += (targetBlock - this.blockBlend) * (1 - Math.exp(-16 * dt));
    const punchActive = this.punchTimer > 0;
    const showCombatArms =
      !this.isKnockedOut && (punchActive || this.blockBlend > 0.03 || this.combatActive);
    this.combatArmsGroup.visible = showCombatArms;
    if (showCombatArms) {
      const idleGuardBob = Math.sin(elapsed * 5.2) * 0.008;
      const stanceRaise = this.combatActive ? 0.08 : 0;
      const guardRaiseY = this.blockBlend * 0.14;
      const guardInX = this.blockBlend * 0.065;
      const guardZ = -0.22 - this.blockBlend * 0.04;

      let leftPunchExt = 0;
      let rightPunchExt = 0;
      if (punchActive) {
        const p = 1 - this.punchTimer / this.punchDuration;
        // Fast snap forward (0 -> 0.38) then smooth retraction
        const arc = p < 0.38 ? Math.sin((p / 0.38) * Math.PI * 0.5) : Math.cos(((p - 0.38) / 0.62) * Math.PI * 0.5);
        if (this.punchHand === 0) leftPunchExt = arc;
        else rightPunchExt = arc;
      }

      this.leftFistGroup.position.set(
        -0.21 + guardInX + leftPunchExt * 0.14,
        -0.31 + stanceRaise + guardRaiseY + idleGuardBob + leftPunchExt * 0.13,
        guardZ - leftPunchExt * 0.19
      );
      this.leftFistGroup.rotation.set(
        0.18 + this.blockBlend * 0.58 - leftPunchExt * 0.25,
        0.22 - this.blockBlend * 0.35 - leftPunchExt * 0.38,
        -0.15 - this.blockBlend * 0.45 - leftPunchExt * 0.3
      );

      this.rightFistGroup.position.set(
        0.21 - guardInX - rightPunchExt * 0.14,
        -0.31 + stanceRaise + guardRaiseY - idleGuardBob + rightPunchExt * 0.13,
        guardZ - rightPunchExt * 0.19
      );
      this.rightFistGroup.rotation.set(
        0.18 + this.blockBlend * 0.58 - rightPunchExt * 0.25,
        -0.22 + this.blockBlend * 0.35 + rightPunchExt * 0.38,
        0.15 + this.blockBlend * 0.45 + rightPunchExt * 0.3
      );
    }

    // Animate first-person held cocktail glass (right hand)
    if (this.drinkGroup.visible) {
      const idleSwayX =
        Math.sin(elapsed * 2.1) * 0.0045 + Math.cos(this.bobPhase) * 0.009 * this.bobAmount;
      const idleSwayY =
        Math.cos(elapsed * 1.7) * 0.0038 + Math.sin(this.bobPhase * 2) * 0.0075 * this.bobAmount;

      let sipRaise = 0;
      let sipTilt = 0;
      if (this.sipTimer > 0) {
        this.sipTimer = Math.max(0, this.sipTimer - dt);
        const progress = 1 - this.sipTimer / this.sipDuration;
        const arc = Math.sin(progress * Math.PI);
        sipRaise = arc;
        sipTilt = Math.pow(arc, 1.3);

        if (this.sipTimer === 0 && this.pendingClearDrink) {
          this.drink = null;
          this.pendingClearDrink = false;
          this.drinkGroup.visible = false;
        }
      }

      this.drinkGroup.position.set(
        0.2 + idleSwayX - sipRaise * 0.09,
        -0.18 + idleSwayY + sipRaise * 0.095,
        -0.31 + sipRaise * 0.055
      );
      this.drinkGroup.rotation.set(
        0.08 + sipTilt * 0.48,
        -0.18 + sipRaise * 0.14,
        0.06 + sipTilt * 0.24
      );
      this.drinkLiquidMat.emissiveIntensity = 0.35 + audio.bass * 0.28;
    }

    // Animate off-hand neon glowstick (left hand) swaying to the beat
    if (this.glowstickGroup.visible) {
      const beatWave = Math.sin(audio.beatPhase * Math.PI * 2);
      const barWave = Math.sin(audio.barPhase * Math.PI * 2);
      const energyBoost = this.isDancing ? 2.15 : onFloor ? 1.45 : 0.7;
      this.glowstickGroup.position.set(
        -0.21 +
          barWave * 0.016 * energyBoost -
          Math.cos(this.bobPhase) * 0.008 * this.bobAmount,
        -0.17 +
          Math.abs(beatWave) * 0.018 * energyBoost +
          Math.sin(this.bobPhase * 2) * 0.008 * this.bobAmount,
        -0.3
      );
      this.glowstickGroup.rotation.set(
        0.2 + beatWave * 0.14 * energyBoost,
        0.22,
        -0.28 + barWave * 0.22 * energyBoost
      );
      this.glowstickMat.emissiveIntensity = 0.7 + audio.bass * 0.65 + (audio.isDrop ? 0.35 : 0);
    }

    this.updateInteractableFocus(interactables);
  }

  dispose(): void {
    for (const fn of this.cleanupFns) {
      fn();
    }
    this.cleanupFns.length = 0;

    const disposeGroup = (group: THREE.Group): void => {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            for (const m of obj.material) m.dispose();
          } else {
            obj.material?.dispose();
          }
        }
      });
    };

    disposeGroup(this.drinkGroup);
    disposeGroup(this.glowstickGroup);
    disposeGroup(this.combatArmsGroup);
    this.camera.remove(this.drinkGroup);
    this.camera.remove(this.glowstickGroup);
    this.camera.remove(this.combatArmsGroup);
  }
}

export type { InteractionContext };
