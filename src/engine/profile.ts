/**
 * Versioned player profile (MAT-825): lifetime progress that survives a page reload.
 *
 * Per-night state (tonight's Bucket List stamps, items picked up, drinks) still resets
 * on Play Again, as before. The profile is the lifetime layer above it: nights played,
 * endings seen, every stamp and zone ever earned, costumes worn, the secret bonus
 * track and the arcade high score. It also reserves an `achievements` record for
 * MAT-835.
 *
 * Design rules, shared with `settings.ts`:
 * - Pure reducers + an injected storage, so everything here is unit-testable.
 * - Every load is sanitised; corrupt or foreign data falls back to a fresh profile.
 * - Every storage call is wrapped in try/catch; the game runs normally without storage.
 * - Schema is versioned with explicit migrations. Settings live in their own key and
 *   are never touched by a progress reset.
 */
import type { AcousticZone, CostumeId, MilestoneId } from '../types';
import { ENDING_IDS, type EndingId, type GameEventBus, type NightEndSummary } from './events';
import type { SettingsStorage } from './settings';

export const PROFILE_STORAGE_KEY = 'velvet-pulse-profile';
/** Pre-profile key that held only the arcade high score; migrated on first load. */
export const LEGACY_ARCADE_STORAGE_KEY = 'velvet-pulse-arcade-hi';
export const PROFILE_VERSION = 1;

const MILESTONE_IDS: readonly MilestoneId[] = [
  'coat-check',
  'vip-access',
  'partner-dance',
  'romance',
  'dmx-console',
  'ruby-scratch',
  'ramen',
  'vinyl-secret',
  'arcade-play',
  'all-zones',
];
const ZONE_IDS: readonly AcousticZone[] = [
  'exterior',
  'vestibule',
  'interior',
  'backrooms',
  'mezzanine',
  'arcade',
  'ruby',
];
const COSTUME_IDS: readonly CostumeId[] = [
  'midnight-tux',
  'cyber-rave',
  'velvet-glamour',
  'street-icon',
  'after-hours-gold',
];
const COLLECTIBLE_IDS = ['glowstick', 'vip-pass', 'backstage-pass', 'shades'] as const;
export type CollectibleId = (typeof COLLECTIBLE_IDS)[number];

export interface PlayerProfile {
  version: typeof PROFILE_VERSION;
  /** ISO date the profile was first created. */
  createdAt: string;
  nightsStarted: number;
  nightsFinished: number;
  /** In-game minutes played across all finished nights. */
  totalNightMinutes: number;
  endings: Record<EndingId, number>;
  milestonesEver: MilestoneId[];
  bestStampsInNight: number;
  zonesEver: AcousticZone[];
  costumesWorn: CostumeId[];
  lastCostume: CostumeId | null;
  collectiblesFound: CollectibleId[];
  bonusTrackUnlocked: boolean;
  arcadeHighScore: number;
  dancesStarted: number;
  partnerDances: number;
  /** Reserved for achievements (MAT-835): achievement id -> ISO unlock time. */
  achievements: Record<string, string>;
}

export function createEmptyProfile(now: Date = new Date()): PlayerProfile {
  const endings = {} as Record<EndingId, number>;
  for (const id of ENDING_IDS) endings[id] = 0;
  return {
    version: PROFILE_VERSION,
    createdAt: now.toISOString(),
    nightsStarted: 0,
    nightsFinished: 0,
    totalNightMinutes: 0,
    endings,
    milestonesEver: [],
    bestStampsInNight: 0,
    zonesEver: [],
    costumesWorn: [],
    lastCostume: null,
    collectiblesFound: [],
    bonusTrackUnlocked: false,
    arcadeHighScore: 0,
    dancesStarted: 0,
    partnerDances: 0,
    achievements: {},
  };
}

// ---------------------------------------------------------------------------
// Sanitising & migration
// ---------------------------------------------------------------------------

const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

const pickList = <T extends string>(v: unknown, allowed: readonly T[]): T[] => {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const item of v) {
    if (typeof item === 'string' && (allowed as readonly string[]).includes(item)) {
      if (!out.includes(item as T)) out.push(item as T);
    }
  }
  return out;
};

const isIsoDate = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

/**
 * Turn any parsed value into a valid current-version profile. Unknown keys are
 * dropped and invalid fields reset, so a hand-edited or partly corrupt save
 * degrades gracefully instead of crashing the game. Returns null when the value
 * is not a profile at all, or comes from a newer version this build cannot read.
 */
export function sanitizeProfile(raw: unknown, now: Date = new Date()): PlayerProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = migrateProfile(raw as Record<string, unknown>);
  if (!src) return null;

  const base = createEmptyProfile(now);
  const endingsSrc =
    src.endings && typeof src.endings === 'object' && !Array.isArray(src.endings)
      ? (src.endings as Record<string, unknown>)
      : {};
  for (const id of ENDING_IDS) base.endings[id] = count(endingsSrc[id]);

  const achievements: Record<string, string> = {};
  if (src.achievements && typeof src.achievements === 'object' && !Array.isArray(src.achievements)) {
    for (const [key, value] of Object.entries(src.achievements as Record<string, unknown>)) {
      if (/^[a-z0-9-]{1,48}$/.test(key) && isIsoDate(value)) achievements[key] = value;
    }
  }

  const lastCostume =
    typeof src.lastCostume === 'string' && (COSTUME_IDS as readonly string[]).includes(src.lastCostume)
      ? (src.lastCostume as CostumeId)
      : null;

  return {
    ...base,
    createdAt: isIsoDate(src.createdAt) ? src.createdAt : base.createdAt,
    nightsStarted: count(src.nightsStarted),
    nightsFinished: count(src.nightsFinished),
    totalNightMinutes: count(src.totalNightMinutes),
    milestonesEver: pickList(src.milestonesEver, MILESTONE_IDS),
    bestStampsInNight: Math.min(MILESTONE_IDS.length, count(src.bestStampsInNight)),
    zonesEver: pickList(src.zonesEver, ZONE_IDS),
    costumesWorn: pickList(src.costumesWorn, COSTUME_IDS),
    lastCostume,
    collectiblesFound: pickList(src.collectiblesFound, COLLECTIBLE_IDS),
    bonusTrackUnlocked: src.bonusTrackUnlocked === true,
    arcadeHighScore: count(src.arcadeHighScore),
    dancesStarted: count(src.dancesStarted),
    partnerDances: count(src.partnerDances),
    achievements,
  };
}

/**
 * Bring an older saved shape up to the current version. Version 1 is the first
 * schema, so this only rejects unknown/newer versions for now; future versions add
 * a step here (e.g. `if (version === 1) { ...; version = 2; }`).
 */
function migrateProfile(src: Record<string, unknown>): Record<string, unknown> | null {
  const version = src.version;
  if (version === PROFILE_VERSION) return src;
  return null;
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

export type ProfileLoadSource = 'saved' | 'migrated-legacy' | 'fresh' | 'unavailable';

export interface ProfileLoadResult {
  profile: PlayerProfile;
  source: ProfileLoadSource;
}

function readLegacyArcadeScore(storage: SettingsStorage): number {
  try {
    const raw = storage.getItem(LEGACY_ARCADE_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

/**
 * Load the profile. With no saved profile, a fresh one is created and the legacy
 * arcade high score (if any) is carried into it, so no player loses their score.
 */
export function loadProfile(
  storage: SettingsStorage | null | undefined,
  now: Date = new Date()
): ProfileLoadResult {
  if (!storage) return { profile: createEmptyProfile(now), source: 'unavailable' };
  let raw: string | null = null;
  try {
    raw = storage.getItem(PROFILE_STORAGE_KEY);
  } catch {
    return { profile: createEmptyProfile(now), source: 'unavailable' };
  }
  if (raw) {
    try {
      const parsed = sanitizeProfile(JSON.parse(raw), now);
      if (parsed) return { profile: parsed, source: 'saved' };
    } catch {
      // fall through to a fresh profile
    }
  }
  const fresh = createEmptyProfile(now);
  const legacyArcade = readLegacyArcadeScore(storage);
  if (legacyArcade > 0) {
    fresh.arcadeHighScore = legacyArcade;
    return { profile: fresh, source: 'migrated-legacy' };
  }
  return { profile: fresh, source: 'fresh' };
}

export function saveProfile(
  storage: SettingsStorage | null | undefined,
  profile: PlayerProfile
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

/** Serialise for the "Export save" download. */
export function exportProfileJson(profile: PlayerProfile): string {
  return JSON.stringify({ app: 'velvet-pulse', ...profile }, null, 2);
}

/** Parse an imported save file. Returns null if it is not a usable profile. */
export function importProfileJson(text: string, now: Date = new Date()): PlayerProfile | null {
  if (typeof text !== 'string' || text.length > 200_000) return null;
  try {
    return sanitizeProfile(JSON.parse(text), now);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Pure reducers (each returns a new profile)
// ---------------------------------------------------------------------------

const addUnique = <T>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? (list as T[]) : [...list, item];

export function recordNightStart(p: PlayerProfile, costume: CostumeId): PlayerProfile {
  return {
    ...p,
    nightsStarted: p.nightsStarted + 1,
    costumesWorn: addUnique(p.costumesWorn, costume),
    lastCostume: costume,
  };
}

export function recordNightEnd(p: PlayerProfile, summary: NightEndSummary): PlayerProfile {
  let milestonesEver = p.milestonesEver;
  for (const id of summary.milestones) milestonesEver = addUnique(milestonesEver, id);
  let zonesEver = p.zonesEver;
  for (const zone of summary.visitedZones) zonesEver = addUnique(zonesEver, zone);
  return {
    ...p,
    nightsFinished: p.nightsFinished + 1,
    totalNightMinutes: p.totalNightMinutes + Math.max(0, Math.round(summary.nightMinutes)),
    endings: { ...p.endings, [summary.ending]: (p.endings[summary.ending] ?? 0) + 1 },
    milestonesEver,
    zonesEver,
    bestStampsInNight: Math.max(p.bestStampsInNight, summary.milestones.length),
    costumesWorn: addUnique(p.costumesWorn, summary.costume),
  };
}

export function recordMilestone(p: PlayerProfile, id: MilestoneId): PlayerProfile {
  const milestonesEver = addUnique(p.milestonesEver, id);
  return milestonesEver === p.milestonesEver ? p : { ...p, milestonesEver };
}

export function recordZone(p: PlayerProfile, zone: AcousticZone): PlayerProfile {
  const zonesEver = addUnique(p.zonesEver, zone);
  return zonesEver === p.zonesEver ? p : { ...p, zonesEver };
}

export function recordCostume(p: PlayerProfile, costume: CostumeId): PlayerProfile {
  return { ...p, costumesWorn: addUnique(p.costumesWorn, costume), lastCostume: costume };
}

export function recordCollectible(p: PlayerProfile, item: CollectibleId): PlayerProfile {
  const collectiblesFound = addUnique(p.collectiblesFound, item);
  return collectiblesFound === p.collectiblesFound ? p : { ...p, collectiblesFound };
}

export function recordBonusTrack(p: PlayerProfile): PlayerProfile {
  return p.bonusTrackUnlocked ? p : { ...p, bonusTrackUnlocked: true };
}

export function recordArcadeScore(p: PlayerProfile, score: number): PlayerProfile {
  const s = count(score);
  return s > p.arcadeHighScore ? { ...p, arcadeHighScore: s } : p;
}

export function recordDance(p: PlayerProfile, partner: string | null): PlayerProfile {
  return {
    ...p,
    dancesStarted: p.dancesStarted + 1,
    partnerDances: p.partnerDances + (partner ? 1 : 0),
  };
}

export function countEndingsSeen(p: PlayerProfile): number {
  return ENDING_IDS.filter((id) => p.endings[id] > 0).length;
}

// ---------------------------------------------------------------------------
// Store: holds the live profile, persists every change, listens to game events
// ---------------------------------------------------------------------------

export class ProfileStore {
  private profile: PlayerProfile;
  readonly loadSource: ProfileLoadSource;
  private readonly changeListeners = new Set<(profile: PlayerProfile) => void>();

  constructor(
    private readonly storage: SettingsStorage | null | undefined,
    private readonly now: () => Date = () => new Date()
  ) {
    const loaded = loadProfile(storage, now());
    this.profile = loaded.profile;
    this.loadSource = loaded.source;
    // Persist a migrated profile straight away so the migration only runs once.
    if (loaded.source === 'migrated-legacy') saveProfile(storage, this.profile);
  }

  get(): PlayerProfile {
    return this.profile;
  }

  /** Apply a reducer; saves and notifies only when something actually changed. */
  update(reducer: (p: PlayerProfile) => PlayerProfile): PlayerProfile {
    const next = reducer(this.profile);
    if (next !== this.profile) {
      this.profile = next;
      saveProfile(this.storage, next);
      for (const listener of this.changeListeners) listener(next);
    }
    return this.profile;
  }

  onChange(listener: (profile: PlayerProfile) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  /** True wipe of progress. Settings (a separate key) are untouched. */
  reset(): PlayerProfile {
    return this.update(() => createEmptyProfile(this.now()));
  }

  exportJson(): string {
    return exportProfileJson(this.profile);
  }

  /** Replace the profile with an imported one. Returns false if the file was unusable. */
  importJson(text: string): boolean {
    const imported = importProfileJson(text, this.now());
    if (!imported) return false;
    this.update(() => imported);
    return true;
  }

  /** Wire lifetime tracking to the game event bus. Returns an unsubscribe function. */
  attach(bus: GameEventBus): () => void {
    const offs = [
      bus.on('night:start', ({ costume }) => this.update((p) => recordNightStart(p, costume))),
      bus.on('night:end', (summary) => this.update((p) => recordNightEnd(p, summary))),
      bus.on('milestone:unlocked', ({ id }) => this.update((p) => recordMilestone(p, id))),
      bus.on('zone:entered', ({ zone }) => this.update((p) => recordZone(p, zone))),
      bus.on('costume:changed', ({ costume }) => this.update((p) => recordCostume(p, costume))),
      bus.on('collectible:found', ({ item }) => this.update((p) => recordCollectible(p, item))),
      bus.on('bonus-track:unlocked', () => this.update(recordBonusTrack)),
      bus.on('arcade:finished', ({ score }) => this.update((p) => recordArcadeScore(p, score))),
      bus.on('dance:started', ({ partner }) => this.update((p) => recordDance(p, partner))),
    ];
    return () => offs.forEach((off) => off());
  }
}
