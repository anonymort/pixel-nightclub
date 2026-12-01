import type { DanceStyle } from './types';

export type SpotKind = 'dance' | 'bar' | 'mezzanine' | 'queue';

export interface MezzanineSpot {
  x: number;
  z: number;
  yaw: number;
  stairSide: 'west' | 'east';
  occupiedBy: string | null;
}

export interface DanceSpot {
  x: number;
  z: number;
  yaw: number;
  style: DanceStyle;
  occupiedBy: string | null;
}

export interface BarStandSpot {
  x: number;
  z: number;
  yaw: number;
  occupiedBy: string | null;
}

export interface QueueSlot {
  x: number;
  z: number;
  yaw: number;
  occupiedBy: string | null;
}

export const QUEUE_SLOTS: ReadonlyArray<{ x: number; z: number; yaw: number }> = [
  { x: -2.15, z: 12.15, yaw: Math.PI * 0.44 },
  { x: -3.05, z: 12.22, yaw: Math.PI * 0.48 },
  { x: -3.95, z: 12.12, yaw: Math.PI * 0.52 },
  { x: -4.85, z: 12.25, yaw: Math.PI * 0.46 },
  { x: -5.75, z: 12.15, yaw: Math.PI * 0.5 },
];

export function createQueueSlots(): QueueSlot[] {
  return QUEUE_SLOTS.map((s) => ({ ...s, occupiedBy: null }));
}

export function createMezzanineSpots(): MezzanineSpot[] {
  // All spots cleanly clear of DMX console (0, 2.25), stairwells (±4.8..±11.2, z=3.8..5.9),
  // West sofas (-12.6, z=-4.5..-0.5), and East Sky Bar (x=11.7..13.8, z=-4.5..-1.5)
  return [
    { x: -2.6, z: 2.55, yaw: Math.PI, stairSide: 'west', occupiedBy: null },
    { x: 2.8, z: 2.55, yaw: Math.PI, stairSide: 'east', occupiedBy: null },
    { x: -10.2, z: -2.6, yaw: Math.PI * 0.45, stairSide: 'west', occupiedBy: null },
    { x: -10.1, z: 0.3, yaw: Math.PI * 0.72, stairSide: 'west', occupiedBy: null },
    { x: 10.3, z: -3.2, yaw: Math.PI * 0.5, stairSide: 'east', occupiedBy: null },
    // 3 open spare spots for patrons climbing the grand stairs from Level 1!
    { x: 9.8, z: -0.9, yaw: -Math.PI * 0.5, stairSide: 'east', occupiedBy: null },
    { x: -4.4, z: 2.65, yaw: Math.PI, stairSide: 'west', occupiedBy: null },
    { x: -10.2, z: -5.2, yaw: Math.PI * 0.45, stairSide: 'west', occupiedBy: null },
  ];
}

export function createDanceSpots(): DanceSpot[] {
  // All spots kept cleanly clear of front-corner DJ stage stairs (x = ±3.5..±5.5, z = -9.5..-7.7)
  const raw: Array<[number, number, number, DanceStyle]> = [
    [-2.4, -6.7, Math.PI - 0.18, 'handsUpHype'],
    [-0.9, -7.0, Math.PI + 0.05, 'clubBounce'],
    [0.7, -6.9, Math.PI - 0.08, 'handsUpHype'],
    [2.3, -6.6, Math.PI + 0.22, 'deepGroove'],
    [-3.7, -5.2, Math.PI - 0.32, 'smoothSway'],
    [-1.8, -5.1, Math.PI - 0.12, 'clubBounce'],
    [0.0, -5.3, Math.PI, 'deepGroove'],
    [1.7, -5.0, Math.PI + 0.14, 'smoothSway'],
    [3.6, -5.2, Math.PI + 0.35, 'clubBounce'],
    [-4.1, -3.2, Math.PI - 0.38, 'chillNod'],
    [-2.3, -3.4, Math.PI * 0.65, 'smoothSway'],
    [-1.25, -3.1, -Math.PI * 0.35, 'deepGroove'],
    [0.6, -3.4, Math.PI + 0.08, 'handsUpHype'],
    [2.4, -3.1, Math.PI + 0.22, 'clubBounce'],
    [4.1, -3.3, Math.PI + 0.42, 'chillNod'],
    [-3.4, -1.1, Math.PI - 0.28, 'deepGroove'],
    [-1.5, -1.2, Math.PI - 0.1, 'smoothSway'],
    [1.4, -1.1, Math.PI + 0.15, 'clubBounce'],
    [3.3, -1.3, Math.PI + 0.3, 'handsUpHype'],
    [-2.8, 0.7, Math.PI - 0.2, 'chillNod'],
    [2.6, 0.6, Math.PI + 0.22, 'deepGroove'],
    [-0.3, -1.6, Math.PI, 'smoothSway'],
  ];
  return raw.map(([x, z, yaw, style]) => ({ x, z, yaw, style, occupiedBy: null }));
}

export function createBarStandSpots(): BarStandSpot[] {
  // All bar standing spots fit cleanly inside z <= 1.20, keeping the z = 1.25..4.05 Arcade corridor unobstructed
  return [
    { x: -7.05, z: -4.45, yaw: -Math.PI * 0.5, occupiedBy: null },
    { x: -7.05, z: -2.85, yaw: -Math.PI * 0.48, occupiedBy: null },
    { x: -7.05, z: -1.1, yaw: -Math.PI * 0.52, occupiedBy: null },
    { x: -7.05, z: 0.85, yaw: -Math.PI * 0.5, occupiedBy: null },
  ];
}

interface OccupiableSpot {
  occupiedBy: string | null;
}

/**
 * Atomic spot registry guaranteeing two structural invariants:
 * 1) No slot can ever be occupied by more than one NPC at a time.
 * 2) No NPC can ever simultaneously own two spots across any pool.
 */
export class SpotRegistry {
  readonly danceSpots: DanceSpot[];
  readonly barStandSpots: BarStandSpot[];
  readonly mezzanineSpots: MezzanineSpot[];
  readonly queueSlots: QueueSlot[];

  private readonly ownerToSpot = new Map<string, { kind: SpotKind; index: number }>();

  constructor() {
    this.danceSpots = createDanceSpots();
    this.barStandSpots = createBarStandSpots();
    this.mezzanineSpots = createMezzanineSpots();
    this.queueSlots = createQueueSlots();
  }

  private getPool(kind: SpotKind): OccupiableSpot[] {
    switch (kind) {
      case 'dance':
        return this.danceSpots;
      case 'bar':
        return this.barStandSpots;
      case 'mezzanine':
        return this.mezzanineSpots;
      case 'queue':
        return this.queueSlots;
    }
  }

  findFreeSpot(kind: SpotKind): number {
    const pool = this.getPool(kind);
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].occupiedBy === null) return i;
    }
    return -1;
  }

  findFreeSpotFromBack(kind: SpotKind): number {
    const pool = this.getPool(kind);
    for (let i = pool.length - 1; i >= 0; i--) {
      if (pool[i].occupiedBy === null) return i;
    }
    return -1;
  }

  getOwner(kind: SpotKind, index: number): string | null {
    const pool = this.getPool(kind);
    if (index < 0 || index >= pool.length) return null;
    return pool[index].occupiedBy;
  }

  getNpcSpot(npcId: string): { kind: SpotKind; index: number } | null {
    return this.ownerToSpot.get(npcId) ?? null;
  }

  /**
   * Atomically claims a spot for `npcId`, automatically releasing any previous
   * spot held by `npcId` ONLY if the new claim succeeds.
   * Returns the claimed index, or -1 if no matching free spot exists.
   */
  claimSpot(kind: SpotKind, npcId: string, preferredIndex?: number): number {
    const pool = this.getPool(kind);
    let targetIdx = -1;

    if (preferredIndex !== undefined) {
      if (preferredIndex < 0 || preferredIndex >= pool.length) return -1;
      const occupant = pool[preferredIndex].occupiedBy;
      if (occupant !== null && occupant !== npcId) return -1;
      targetIdx = preferredIndex;
    } else {
      targetIdx = this.findFreeSpot(kind);
      if (targetIdx === -1) return -1;
    }

    // Release any prior spot owned by npcId (if different)
    const prev = this.ownerToSpot.get(npcId);
    if (prev && (prev.kind !== kind || prev.index !== targetIdx)) {
      const prevPool = this.getPool(prev.kind);
      if (prevPool[prev.index]?.occupiedBy === npcId) {
        prevPool[prev.index].occupiedBy = null;
      }
    }

    pool[targetIdx].occupiedBy = npcId;
    this.ownerToSpot.set(npcId, { kind, index: targetIdx });
    return targetIdx;
  }

  /**
   * Releases the specific spot if owned by `npcId` (or unconditionally if `npcId` is omitted).
   */
  releaseSpot(kind: SpotKind, index: number, npcId?: string): boolean {
    const pool = this.getPool(kind);
    if (index < 0 || index >= pool.length) return false;
    const current = pool[index].occupiedBy;
    if (current === null) return false;
    if (npcId !== undefined && current !== npcId) return false;

    pool[index].occupiedBy = null;
    const mapped = this.ownerToSpot.get(current);
    if (mapped && mapped.kind === kind && mapped.index === index) {
      this.ownerToSpot.delete(current);
    }
    return true;
  }

  /**
   * Releases whatever spot `npcId` currently holds across all pools.
   */
  releaseAllFor(npcId: string): void {
    const mapped = this.ownerToSpot.get(npcId);
    if (!mapped) return;
    const pool = this.getPool(mapped.kind);
    if (pool[mapped.index]?.occupiedBy === npcId) {
      pool[mapped.index].occupiedBy = null;
    }
    this.ownerToSpot.delete(npcId);
  }

  /**
   * Shifts all queue occupants forward by 1 slot (1->0, 2->1, ...) after slot 0 vacates.
   * Returns a list of `{ npcId, newSlot }` updates for the caller to animate.
   */
  advanceQueue(): Array<{ npcId: string; newSlot: number }> {
    const shifted: Array<{ npcId: string; newSlot: number }> = [];
    for (let i = 1; i < this.queueSlots.length; i++) {
      const occupant = this.queueSlots[i].occupiedBy;
      if (!occupant) continue;
      if (this.queueSlots[i - 1].occupiedBy !== null) continue;
      this.queueSlots[i].occupiedBy = null;
      this.queueSlots[i - 1].occupiedBy = occupant;
      this.ownerToSpot.set(occupant, { kind: 'queue', index: i - 1 });
      shifted.push({ npcId: occupant, newSlot: i - 1 });
    }
    return shifted;
  }

  /**
   * Self-consistency check for unit tests and runtime audits.
   */
  auditInvariants(): {
    ok: boolean;
    duplicateOwners: string[];
    mismatchedEntries: string[];
  } {
    const seenOwners = new Map<string, string>();
    const duplicateOwners: string[] = [];
    const mismatchedEntries: string[] = [];

    const checkPool = (kind: SpotKind, pool: OccupiableSpot[]): void => {
      for (let i = 0; i < pool.length; i++) {
        const owner = pool[i].occupiedBy;
        if (!owner) continue;
        const loc = `${kind}[${i}]`;
        if (seenOwners.has(owner)) {
          duplicateOwners.push(`${owner} in ${seenOwners.get(owner)} and ${loc}`);
        } else {
          seenOwners.set(owner, loc);
        }
        const mapped = this.ownerToSpot.get(owner);
        if (!mapped || mapped.kind !== kind || mapped.index !== i) {
          mismatchedEntries.push(`${owner} at ${loc} not synced with ownerToSpot`);
        }
      }
    };

    checkPool('dance', this.danceSpots);
    checkPool('bar', this.barStandSpots);
    checkPool('mezzanine', this.mezzanineSpots);
    checkPool('queue', this.queueSlots);

    for (const [owner, mapped] of this.ownerToSpot) {
      const pool = this.getPool(mapped.kind);
      if (pool[mapped.index]?.occupiedBy !== owner) {
        mismatchedEntries.push(`ownerToSpot[${owner}] points to unowned ${mapped.kind}[${mapped.index}]`);
      }
    }

    return {
      ok: duplicateOwners.length === 0 && mismatchedEntries.length === 0,
      duplicateOwners,
      mismatchedEntries,
    };
  }
}
