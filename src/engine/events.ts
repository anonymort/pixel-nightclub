/**
 * Typed game event bus (MAT-832).
 *
 * One place for progress tracking, stats and (later) achievements and nightly
 * objectives to listen to what the player does, instead of each feature being
 * wired by hand into `main.ts`. Dependency-free and DOM-free so it can be unit
 * tested. A throwing listener is isolated: its error is reported to the console
 * and never breaks the game loop or other listeners.
 */
import type { AcousticZone, CostumeId, MilestoneId } from '../types';

/** Every way a night can finish. Kept in sync with the profile's endings record. */
export type EndingId = 'cab' | 'closing-time' | 'kickout' | 'player-ko';

/**
 * A security ejection is not an ending (the player can re-enter after the
 * lockout), so it is not listed here.
 */
export const ENDING_IDS: readonly EndingId[] = ['cab', 'closing-time', 'kickout', 'player-ko'];

export interface NightEndSummary {
  ending: EndingId;
  /** Minutes since 11:00 PM when the night ended (0..270). */
  nightMinutes: number;
  milestones: MilestoneId[];
  visitedZones: AcousticZone[];
  drinksConsumed: number;
  costume: CostumeId;
}

/** Event name -> payload. Add new events here; emit/on are typed from this map. */
export interface GameEvents {
  'night:start': { costume: CostumeId };
  'night:last-call': { nightMinutes: number };
  'night:end': NightEndSummary;
  'milestone:unlocked': { id: MilestoneId; total: number };
  'zone:entered': { zone: AcousticZone; firstVisitTonight: boolean };
  'drink:received': { name: string };
  'drink:sobered': { amount: number };
  'dance:started': { partner: string | null };
  'costume:changed': { costume: CostumeId };
  'bonus-track:unlocked': Record<string, never>;
  'arcade:finished': { score: number; highScore: number };
  'collectible:found': { item: 'glowstick' | 'vip-pass' | 'backstage-pass' | 'shades' };
}

export type GameEventName = keyof GameEvents;
export type GameEventListener<K extends GameEventName> = (payload: GameEvents[K]) => void;

export interface GameEventBus {
  on<K extends GameEventName>(name: K, listener: GameEventListener<K>): () => void;
  off<K extends GameEventName>(name: K, listener: GameEventListener<K>): void;
  emit<K extends GameEventName>(name: K, payload: GameEvents[K]): void;
  /** Number of listeners for an event (mainly for tests). */
  listenerCount(name: GameEventName): number;
}

export function createEventBus(
  onListenerError: (name: GameEventName, error: unknown) => void = (name, error) => {
    console.error(`[events] listener for "${name}" threw`, error);
  }
): GameEventBus {
  const listeners = new Map<GameEventName, Set<GameEventListener<GameEventName>>>();

  const off = <K extends GameEventName>(name: K, listener: GameEventListener<K>): void => {
    listeners.get(name)?.delete(listener as unknown as GameEventListener<GameEventName>);
  };

  return {
    on(name, listener) {
      let set = listeners.get(name);
      if (!set) {
        set = new Set();
        listeners.set(name, set);
      }
      set.add(listener as unknown as GameEventListener<GameEventName>);
      return () => off(name, listener);
    },
    off,
    emit(name, payload) {
      const set = listeners.get(name);
      if (!set || set.size === 0) return;
      // Copy so listeners can unsubscribe themselves while being called.
      for (const listener of Array.from(set)) {
        try {
          listener(payload as GameEvents[GameEventName]);
        } catch (error) {
          onListenerError(name, error);
        }
      }
    },
    listenerCount(name) {
      return listeners.get(name)?.size ?? 0;
    },
  };
}
