import { describe, expect, it } from 'vitest';
import { createEventBus, type NightEndSummary } from '../src/engine/events';
import {
  LEGACY_ARCADE_STORAGE_KEY,
  PROFILE_STORAGE_KEY,
  PROFILE_VERSION,
  ProfileStore,
  countEndingsSeen,
  createEmptyProfile,
  importProfileJson,
  loadProfile,
  recordArcadeScore,
  recordNightEnd,
  sanitizeProfile,
} from '../src/engine/profile';
import { SETTINGS_STORAGE_KEY, type SettingsStorage } from '../src/engine/settings';

class MemoryStorage implements SettingsStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

class ThrowingStorage implements SettingsStorage {
  getItem(): string | null {
    throw new Error('SecurityError');
  }
  setItem(): void {
    throw new Error('QuotaExceededError');
  }
}

const NOW = new Date('2026-12-01T21:00:00Z');

const summary = (overrides: Partial<NightEndSummary> = {}): NightEndSummary => ({
  ending: 'cab',
  nightMinutes: 120.4,
  milestones: ['coat-check', 'ramen'],
  visitedZones: ['exterior', 'vestibule', 'interior'],
  drinksConsumed: 2,
  costume: 'cyber-rave',
  ...overrides,
});

describe('profile loading and migration', () => {
  it('starts fresh when nothing is stored', () => {
    const result = loadProfile(new MemoryStorage(), NOW);
    expect(result.source).toBe('fresh');
    expect(result.profile).toEqual(createEmptyProfile(NOW));
  });

  it('carries the legacy arcade high score into a new profile', () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_ARCADE_STORAGE_KEY, '4321');
    const store = new ProfileStore(storage, () => NOW);
    expect(store.loadSource).toBe('migrated-legacy');
    expect(store.get().arcadeHighScore).toBe(4321);
    // Persisted immediately, so the migration runs once.
    expect(JSON.parse(storage.getItem(PROFILE_STORAGE_KEY)!).arcadeHighScore).toBe(4321);
    expect(new ProfileStore(storage, () => NOW).loadSource).toBe('saved');
  });

  it('falls back to a fresh profile on corrupt JSON', () => {
    const storage = new MemoryStorage();
    storage.setItem(PROFILE_STORAGE_KEY, '{not json');
    expect(loadProfile(storage, NOW).source).toBe('fresh');
  });

  it('refuses a save from an unknown or newer version', () => {
    expect(sanitizeProfile({ version: 99, nightsStarted: 5 }, NOW)).toBeNull();
    expect(sanitizeProfile({ nightsStarted: 5 }, NOW)).toBeNull();
  });

  it('drops invalid fields and unknown ids instead of crashing', () => {
    const p = sanitizeProfile(
      {
        version: PROFILE_VERSION,
        nightsStarted: -4,
        nightsFinished: 'lots',
        milestonesEver: ['coat-check', 'coat-check', 'fly-to-moon', 7],
        zonesEver: ['ruby', 'narnia'],
        lastCostume: 'banana-suit',
        endings: { cab: 2, 'closing-time': 1.9, unknown: 4 },
        achievements: { 'good-id': '2026-11-30T00:00:00Z', 'BAD ID': '2026-11-30', x: 'not a date' },
        extra: 'ignored',
      },
      NOW
    )!;
    expect(p.nightsStarted).toBe(0);
    expect(p.nightsFinished).toBe(0);
    expect(p.milestonesEver).toEqual(['coat-check']);
    expect(p.zonesEver).toEqual(['ruby']);
    expect(p.lastCostume).toBeNull();
    expect(p.endings).toEqual({ cab: 2, 'closing-time': 1, kickout: 0, 'player-ko': 0 });
    expect(p.achievements).toEqual({ 'good-id': '2026-11-30T00:00:00Z' });
    expect('extra' in p).toBe(false);
  });

  it('survives storage that throws', () => {
    const store = new ProfileStore(new ThrowingStorage(), () => NOW);
    expect(store.loadSource).toBe('unavailable');
    expect(() => store.update((p) => recordArcadeScore(p, 10))).not.toThrow();
    expect(store.get().arcadeHighScore).toBe(10);
  });

  it('works with no storage at all', () => {
    const store = new ProfileStore(null, () => NOW);
    expect(store.loadSource).toBe('unavailable');
  });
});

describe('profile reducers', () => {
  it('records a finished night into lifetime totals', () => {
    let p = createEmptyProfile(NOW);
    p = recordNightEnd(p, summary());
    p = recordNightEnd(p, summary({ ending: 'closing-time', milestones: ['vip-access'], nightMinutes: 270 }));
    expect(p.nightsFinished).toBe(2);
    expect(p.totalNightMinutes).toBe(120 + 270);
    expect(p.endings.cab).toBe(1);
    expect(p.endings['closing-time']).toBe(1);
    expect(countEndingsSeen(p)).toBe(2);
    expect(p.milestonesEver).toEqual(['coat-check', 'ramen', 'vip-access']);
    expect(p.bestStampsInNight).toBe(2);
    expect(p.costumesWorn).toEqual(['cyber-rave']);
  });

  it('only raises the arcade high score', () => {
    let p = recordArcadeScore(createEmptyProfile(NOW), 500);
    p = recordArcadeScore(p, 200);
    expect(p.arcadeHighScore).toBe(500);
  });
});

describe('ProfileStore with the event bus', () => {
  it('tracks a night from events and persists it across a reload', () => {
    const storage = new MemoryStorage();
    const bus = createEventBus();
    const store = new ProfileStore(storage, () => NOW);
    store.attach(bus);

    bus.emit('night:start', { costume: 'midnight-tux' });
    bus.emit('zone:entered', { zone: 'mezzanine', firstVisitTonight: true });
    bus.emit('milestone:unlocked', { id: 'dmx-console', total: 1 });
    bus.emit('dance:started', { partner: 'Aria' });
    bus.emit('dance:started', { partner: null });
    bus.emit('collectible:found', { item: 'shades' });
    bus.emit('bonus-track:unlocked', {});
    bus.emit('arcade:finished', { score: 900, highScore: 900 });
    bus.emit('costume:changed', { costume: 'street-icon' });
    bus.emit('night:end', summary({ ending: 'closing-time', milestones: ['dmx-console'] }));

    const reloaded = new ProfileStore(storage, () => NOW).get();
    expect(reloaded.nightsStarted).toBe(1);
    expect(reloaded.nightsFinished).toBe(1);
    expect(reloaded.zonesEver).toEqual(expect.arrayContaining(['mezzanine', 'exterior']));
    expect(reloaded.milestonesEver).toContain('dmx-console');
    expect(reloaded.dancesStarted).toBe(2);
    expect(reloaded.partnerDances).toBe(1);
    expect(reloaded.collectiblesFound).toEqual(['shades']);
    expect(reloaded.bonusTrackUnlocked).toBe(true);
    expect(reloaded.arcadeHighScore).toBe(900);
    expect(reloaded.lastCostume).toBe('street-icon');
    expect(reloaded.endings['closing-time']).toBe(1);
  });

  it('notifies change listeners only when something changed', () => {
    const store = new ProfileStore(new MemoryStorage(), () => NOW);
    let calls = 0;
    store.onChange(() => calls++);
    store.update((p) => recordArcadeScore(p, 100));
    store.update((p) => recordArcadeScore(p, 50));
    expect(calls).toBe(1);
  });

  it('reset wipes progress but leaves settings alone', () => {
    const storage = new MemoryStorage();
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ comfortMode: true }));
    const store = new ProfileStore(storage, () => NOW);
    store.update((p) => recordNightEnd(p, summary()));
    store.reset();
    expect(store.get()).toEqual(createEmptyProfile(NOW));
    expect(new ProfileStore(storage, () => NOW).get().nightsFinished).toBe(0);
    expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY)!)).toEqual({ comfortMode: true });
  });

  it('round-trips export and import, and rejects junk', () => {
    const source = new ProfileStore(new MemoryStorage(), () => NOW);
    source.update((p) => recordNightEnd(p, summary()));
    const json = source.exportJson();

    const target = new ProfileStore(new MemoryStorage(), () => NOW);
    expect(target.importJson(json)).toBe(true);
    expect(target.get()).toEqual(source.get());

    expect(target.importJson('{"hello":"world"}')).toBe(false);
    expect(target.importJson('not json')).toBe(false);
    expect(importProfileJson('x'.repeat(300_000))).toBeNull();
    expect(target.get()).toEqual(source.get());
  });
});
