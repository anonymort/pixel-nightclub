import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PlayerController } from '../src/engine/player';
import {
  LAYOUT,
  MEZZANINE_Y,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  WORLD_BOUNDS,
} from '../src/config/layout';
import type { AABB, AudioReactiveState, CircleCollider } from '../src/types';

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
    bass: 0,
    mid: 0,
    high: 0,
    energy: 0,
    beatPhase: 0,
    barPhase: 0,
    isBeat: false,
    isDrop: false,
    section: 'groove',
    buildupProgress: 0,
    dropTriggered: false,
    fftBands: new Float32Array(32),
    acousticZone: 'interior',
  };
}

describe('PlayerController — multi-level AABB, stair underside, DJ flank & circle collisions', () => {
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
    const player = new PlayerController(camera, mockDom as unknown as HTMLElement, {
      onInteract: vi.fn(),
      onSipDrink: vi.fn(),
      onPointerLockChange: vi.fn(),
    });
    player.setEnabled(true);
    return { camera, player };
  }

  function walkForward(
    player: PlayerController,
    steps: number,
    colliders: AABB[],
    dynamicColliders?: CircleCollider[]
  ) {
    const audio = makeAudioState();
    mockWin.dispatch('keydown', { code: 'KeyW' });
    for (let i = 0; i < steps; i++) {
      player.update(0.05, colliders, [], audio, i * 0.05, dynamicColliders);
    }
    mockWin.dispatch('keyup', { code: 'KeyW' });
  }

  it('blocks Level 2 player from falling south behind DMX console into Vestibule while allowing Level 1 doorway passage', () => {
    const southHeaderUpper: AABB = {
      id: 'club-south-header-upper',
      minX: -1.25,
      maxX: 1.25,
      minZ: 5.76,
      maxZ: 6.24,
      minY: 2.8,
      maxY: 6.8,
    };

    // Level 2: walking south (+Z, yaw = Math.PI) toward z = 6.0 must be blocked before minZ - PLAYER_RADIUS
    const { player: p2 } = createPlayer();
    p2.teleport(0, MEZZANINE_Y + PLAYER_EYE_HEIGHT, 4.6, Math.PI, 0);
    walkForward(p2, 40, [southHeaderUpper]);
    expect(p2.position.z).toBeLessThanOrEqual(southHeaderUpper.minZ - PLAYER_RADIUS + 0.05);
    expect(p2.position.y).toBeCloseTo(MEZZANINE_Y, 1);

    // Level 1: walking south (+Z) through open vestibule doorway must NOT be blocked by upper header (minY = 2.8)
    const { player: p1 } = createPlayer();
    p1.teleport(0, PLAYER_EYE_HEIGHT, 4.6, Math.PI, 0);
    walkForward(p1, 40, [southHeaderUpper]);
    expect(p1.position.z).toBeGreaterThan(6.5);
  });

  it('blocks ground-floor players from walking under Grand Staircases without blocking Level 2', () => {
    const stairUnderside: AABB = {
      id: 'mezz-west-stair-underside',
      minX: -11.2,
      maxX: -5.2,
      minZ: 3.8,
      maxZ: 5.8,
      minY: 0,
      maxY: 2.5,
    };

    const { player } = createPlayer();
    // Approach from north (z = 2.8) heading south (+Z, yaw = Math.PI)
    player.teleport(-8.0, PLAYER_EYE_HEIGHT, 2.8, Math.PI, 0);
    walkForward(player, 40, [stairUnderside]);
    expect(player.position.z).toBeLessThanOrEqual(stairUnderside.minZ - PLAYER_RADIUS + 0.05);
    expect(player.position.y).toBeLessThan(0.5);
  });

  it('blocks DJ stage side flank bypass from ground floor (must use front stairs)', () => {
    const { player } = createPlayer();
    // Ground floor to the east of DJ stage (x = 6.5, z = -12.5), walking west (-X, yaw = Math.PI/2)
    player.teleport(6.5, PLAYER_EYE_HEIGHT, -12.5, Math.PI / 2, 0);
    walkForward(player, 40, []);
    // Should be held outside the east flank (x >= LAYOUT.djStage.maxX + PLAYER_RADIUS) and stay at ground level
    expect(player.position.x).toBeGreaterThanOrEqual(LAYOUT.djStage.maxX + PLAYER_RADIUS - 0.1);
    expect(player.position.y).toBeLessThan(0.5);
  });

  it('separates player from same-floor NPC circles while ignoring other-floor NPCs', () => {
    const sameFloorNpc: CircleCollider = {
      id: 'npc-floor1',
      x: 0,
      y: 0,
      z: -2.0,
      radius: 0.34,
      active: true,
    };
    const upstairsNpc: CircleCollider = {
      id: 'npc-floor2',
      x: 0,
      y: MEZZANINE_Y,
      z: -2.0,
      radius: 0.34,
      active: true,
    };

    // Same-floor NPC blocks/separates player
    const { player: p1 } = createPlayer();
    p1.teleport(0, PLAYER_EYE_HEIGHT, -1.9, 0, 0);
    p1.update(0.05, [], [], makeAudioState(), 0.05, [sameFloorNpc]);
    const dist1 = Math.hypot(p1.position.x - sameFloorNpc.x, p1.position.z - sameFloorNpc.z);
    expect(dist1).toBeGreaterThanOrEqual(PLAYER_RADIUS + sameFloorNpc.radius - 0.02);

    // Upstairs NPC does NOT push ground-floor player
    const { player: p2 } = createPlayer();
    p2.teleport(0, PLAYER_EYE_HEIGHT, -2.0, 0, 0);
    p2.update(0.05, [], [], makeAudioState(), 0.05, [upstairsNpc]);
    expect(p2.position.x).toBeCloseTo(0, 3);
    expect(p2.position.z).toBeCloseTo(-2.0, 3);
  });

  it('clamps player safely within WORLD_BOUNDS', () => {
    const { player } = createPlayer();
    player.teleport(WORLD_BOUNDS.maxX - 0.1, PLAYER_EYE_HEIGHT, 0, -Math.PI / 2, 0);
    walkForward(player, 30, []);
    expect(player.position.x).toBeLessThanOrEqual(WORLD_BOUNDS.maxX + 0.001);
    expect(player.position.x).toBeGreaterThanOrEqual(WORLD_BOUNDS.minX - 0.001);
    expect(player.position.z).toBeLessThanOrEqual(WORLD_BOUNDS.maxZ + 0.001);
    expect(player.position.z).toBeGreaterThanOrEqual(WORLD_BOUNDS.minZ - 0.001);
  });
});
