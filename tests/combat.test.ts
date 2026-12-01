import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PlayerController } from '../src/engine/player';
import { createIntoxicationPass } from '../src/engine/intoxicationPass';
import { PLAYER_EYE_HEIGHT } from '../src/config/layout';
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
    bass: 0.1,
    mid: 0.1,
    high: 0.1,
    energy: 0.2,
    beatPhase: 0,
    barPhase: 0,
    isBeat: false,
    isDrop: false,
    section: 'groove',
    buildupProgress: 0,
    dropTriggered: false,
    fftBands: new Float32Array(32),
    acousticZone: 'exterior',
  };
}

describe('PlayerController & IntoxicationPass — zero-gore combat, guard & KO daze invariants', () => {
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
    const onBlockChange = vi.fn();
    const onThrowPunch = vi.fn();
    const player = new PlayerController(camera, mockDom as unknown as HTMLElement, {
      onInteract: vi.fn(),
      onSipDrink: vi.fn(),
      onPointerLockChange: vi.fn(),
      onBlockChange,
      onThrowPunch,
    });
    player.setEnabled(true);
    return { camera, player, onBlockChange, onThrowPunch };
  }

  it('enforces punch swing cooldown (0.38s) and resets cleanly across update ticks', () => {
    const { player } = createPlayer();
    const audio = makeAudioState();

    expect(player.triggerPunchSwing(false)).toBe(true);
    // Immediate repeat must be blocked by cooldown
    expect(player.triggerPunchSwing(false)).toBe(false);

    // Advance 0.45s -> cooldown expires
    for (let i = 0; i < 9; i++) {
      player.update(0.05, [], [], audio, i * 0.05);
    }
    expect(player.triggerPunchSwing(false)).toBe(true);
  });

  it('toggles guard/block via Space during active combat and clears when combat ends', () => {
    const { player, onBlockChange } = createPlayer();

    // Outside combat, Space should not activate blocking
    mockWin.dispatch('keydown', { code: 'Space', preventDefault: vi.fn() });
    expect(player.isBlocking()).toBe(false);

    // Inside combat, Space activates blocking
    player.setCombatActive(true);
    mockWin.dispatch('keydown', { code: 'Space', preventDefault: vi.fn() });
    expect(player.isBlocking()).toBe(true);
    expect(onBlockChange).toHaveBeenCalledWith(true);

    // Releasing Space drops guard
    mockWin.dispatch('keyup', { code: 'Space' });
    expect(player.isBlocking()).toBe(false);

    // Forced blocking helper works and clears on combat end
    player.setForcedBlocking(true);
    expect(player.isBlocking()).toBe(true);
    player.setCombatActive(false);
    expect(player.isBlocking()).toBe(false);
  });

  it('slumps camera smoothly to sidewalk height (~0.68m) on Player KO and recovers on Shake It Off', () => {
    const { camera, player } = createPlayer();
    const audio = makeAudioState();
    player.teleport(0, PLAYER_EYE_HEIGHT, 14.8, 0, 0);

    // Trigger KO slump
    player.setKoDazeState(1.0, true);
    for (let i = 0; i < 40; i++) {
      player.update(0.05, [], [], audio, i * 0.05);
    }
    expect(camera.position.y).toBeLessThan(0.85);
    expect(camera.position.y).toBeGreaterThan(0.55);

    // Recover (Shake It Off)
    player.setKoDazeState(0.0, false);
    for (let i = 40; i < 100; i++) {
      player.update(0.05, [], [], audio, i * 0.05);
    }
    expect(camera.position.y).toBeCloseTo(PLAYER_EYE_HEIGHT, 1);
  });

  it('updates IntoxicationPass uKoDaze uniform cleanly', () => {
    const ctrl = createIntoxicationPass();
    ctrl.update(1.0, 0, 0, 0, false, 0, 0);
    expect(ctrl.pass.uniforms.uKoDaze.value).toBe(0);
    ctrl.update(2.0, 0, 0, 0, false, 0, 0.85);
    expect(ctrl.pass.uniforms.uKoDaze.value).toBeCloseTo(0.85, 3);
    ctrl.update(3.0, 0, 0, 0, false, 0, 1.0);
    expect(ctrl.pass.uniforms.uKoDaze.value).toBe(1);
    ctrl.dispose();
  });
});
