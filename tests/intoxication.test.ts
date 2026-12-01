import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PlayerController } from '../src/engine/player';
import type { AudioReactiveState } from '../src/types';

type ListenerMap = Map<string, Set<(...args: unknown[]) => void>>;

function createMockEventTarget() {
  const listeners: ListenerMap = new Map();
  return {
    addEventListener(type: string, fn: (...args: unknown[]) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (...args: unknown[]) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type: string, event: Record<string, unknown>) {
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
    },
  };
}

function makeAudioState(): AudioReactiveState {
  return {
    started: true,
    muted: false,
    volume: 0.7,
    trackIndex: 0,
    trackName: 'Test Track',
    bpm: 124,
    bass: 0.2,
    mid: 0.2,
    high: 0.2,
    energy: 0.3,
    beatPhase: 0.25,
    barPhase: 0.1,
    isBeat: false,
    isDrop: false,
    section: 'groove',
    buildupProgress: 0,
    dropTriggered: false,
    fftBands: new Float32Array(32),
    acousticZone: 'interior',
  };
}

describe('PlayerController — intoxication math, sobering, pause freeze & held glass perf', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  let mockWin: ReturnType<typeof createMockEventTarget>;
  let mockDoc: ReturnType<typeof createMockEventTarget> & { pointerLockElement: unknown };
  let mockDom: ReturnType<typeof createMockEventTarget> & {
    requestPointerLock: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockWin = createMockEventTarget();
    mockDoc = Object.assign(createMockEventTarget(), { pointerLockElement: null });
    mockDom = Object.assign(createMockEventTarget(), {
      requestPointerLock: vi.fn(),
    });

    (globalThis as unknown as { window: unknown }).window = mockWin;
    (globalThis as unknown as { document: unknown }).document = mockDoc;
  });

  afterEach(() => {
    (globalThis as unknown as { window: unknown }).window = originalWindow;
    (globalThis as unknown as { document: unknown }).document = originalDocument;
  });

  function createPlayer() {
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 120);
    const onMaxIntoxication = vi.fn();
    const player = new PlayerController(camera, mockDom as unknown as HTMLElement, {
      onInteract: vi.fn(),
      onSipDrink: vi.fn(),
      onPointerLockChange: vi.fn(),
      onMaxIntoxication,
    });
    return { camera, player, onMaxIntoxication };
  }

  it('starts sober with level 0 and drinksConsumed 0', () => {
    const { player } = createPlayer();
    const state = player.getIntoxication();
    expect(state.drinksConsumed).toBe(0);
    expect(state.level).toBe(0);
    expect(state.stage).toBe('sober');
    expect(state.isBeingRemoved).toBe(false);
  });

  it('has a non-zero intoxication level at drink 3.0 (no euphoric dead-zone)', () => {
    const { player } = createPlayer();
    const atThree = player.setDrinksConsumed(3.0, false);
    expect(atThree.stage).toBe('euphoric');
    expect(atThree.level).toBeGreaterThan(0);

    const atFive = player.setDrinksConsumed(5.0, false);
    expect(atFive.stage).toBe('tipsy');
    expect(atFive.level).toBeGreaterThan(atThree.level);

    const atSeven = player.setDrinksConsumed(7.0, false);
    expect(atSeven.stage).toBe('sloshed');
    expect(atSeven.level).toBeGreaterThan(atFive.level);

    const atTen = player.setDrinksConsumed(10.0, true);
    expect(atTen.stage).toBe('blackout');
    expect(atTen.level).toBeCloseTo(1, 3);
  });

  it('soberUp() lowers drinks without resetting timeSinceLastSip so natural sobering continues', () => {
    const { player } = createPlayer();
    player.setEnabled(true);
    player.setDrinksConsumed(6.0, true);
    player.setTimeSinceSip(10.0);

    // Trigger natural sobering tick so we know sobering has started
    const audio = makeAudioState();
    player.update(0.1, [], [], audio, 10.1);
    expect(player.isSoberingUp()).toBe(true);

    // Calling soberUp (e.g., drinking water / eating ramen) should subtract drinks
    // WITHOUT resetting timeSinceLastSip back to 0!
    const afterWater = player.soberUp(1.5);
    expect(afterWater.drinksConsumed).toBeLessThan(4.6);

    // On the very next frame, natural sobering should STILL continue immediately
    const beforeTick = player.getIntoxication().drinksConsumed;
    player.update(0.5, [], [], audio, 10.6);
    const afterTick = player.getIntoxication().drinksConsumed;
    expect(afterTick).toBeLessThan(beforeTick);
  });

  it('freezes movement and look when disabled (Pause Menu active)', () => {
    const { player } = createPlayer();
    player.teleport(0, 1.68, 0, 0, 0);
    player.setEnabled(false);

    mockWin.dispatch('keydown', { code: 'KeyW' });
    mockWin.dispatch('keydown', { code: 'ArrowLeft' });

    const audio = makeAudioState();
    for (let i = 0; i < 20; i++) {
      player.update(0.05, [], [], audio, i * 0.05);
    }

    expect(player.position.x).toBeCloseTo(0, 4);
    expect(player.position.z).toBeCloseTo(0, 4);
    expect(player.yaw).toBeCloseTo(0, 4);
  });

  it('builds the held cocktail glass without MeshPhysicalMaterial transmission double-pass', () => {
    const { camera, player } = createPlayer();
    player.giveDrink('Velvet Negroni', 0xff2a9d);

    let foundGlassMesh = false;
    let hasTransmission = false;
    camera.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat && 'transparent' in mat && mat.transparent) {
            foundGlassMesh = true;
          }
          if (mat && 'transmission' in mat && Number((mat as THREE.MeshPhysicalMaterial).transmission) > 0) {
            hasTransmission = true;
          }
        }
      }
    });

    expect(foundGlassMesh).toBe(true);
    expect(hasTransmission).toBe(false);
  });
});
