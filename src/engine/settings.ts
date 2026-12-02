/**
 * Persistent player settings (volume, mute, mouse sensitivity, Invert-Y,
 * Comfort Mode, bloom quality and touch-control preferences), saved to localStorage so they survive a
 * page reload.
 *
 * Pure and DOM-free apart from the injected storage, so it is unit-testable.
 * Every stored field is optional: anything missing or invalid falls back to the
 * game's own default (e.g. Comfort Mode still follows `prefers-reduced-motion`
 * until the player has chosen explicitly).
 */

export const SETTINGS_STORAGE_KEY = 'velvet-pulse-settings-v1';

export const SENSITIVITY_MIN = 0.3;
export const SENSITIVITY_MAX = 2.2;
/** Touch look sensitivity uses the same range as the mouse slider. */
export const TOUCH_SENSITIVITY_MIN = 0.3;
export const TOUCH_SENSITIVITY_MAX = 2.2;

export interface PlayerSettings {
  volume: number;
  muted: boolean;
  mouseSensitivity: number;
  invertY: boolean;
  comfortMode: boolean;
  highQuality: boolean;
  /** Independent opt-in to bloom on phones; desktop preferences do not override it. */
  mobileHighQuality?: boolean;
  /** Drag-to-look speed for the on-screen touch controls, separate from the mouse. */
  touchSensitivity: number;
  /** Mirror the touch layout: joystick on the right, look and buttons on the left. */
  touchLeftHanded: boolean;
}

/** Minimal subset of the Web Storage API, so tests can pass an in-memory fake. */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Validate an arbitrary parsed value into a partial settings object.
 * Unknown keys are dropped, wrong types are ignored and numbers are clamped.
 */
export function sanitizeSettings(raw: unknown): Partial<PlayerSettings> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<PlayerSettings> = {};

  if (isFiniteNumber(src.volume)) out.volume = clamp(src.volume, 0, 1);
  if (isFiniteNumber(src.mouseSensitivity)) {
    out.mouseSensitivity = clamp(src.mouseSensitivity, SENSITIVITY_MIN, SENSITIVITY_MAX);
  }
  if (isFiniteNumber(src.touchSensitivity)) {
    out.touchSensitivity = clamp(src.touchSensitivity, TOUCH_SENSITIVITY_MIN, TOUCH_SENSITIVITY_MAX);
  }
  if (typeof src.touchLeftHanded === 'boolean') out.touchLeftHanded = src.touchLeftHanded;
  if (typeof src.muted === 'boolean') out.muted = src.muted;
  if (typeof src.invertY === 'boolean') out.invertY = src.invertY;
  if (typeof src.comfortMode === 'boolean') out.comfortMode = src.comfortMode;
  if (typeof src.highQuality === 'boolean') out.highQuality = src.highQuality;
  if (typeof src.mobileHighQuality === 'boolean') out.mobileHighQuality = src.mobileHighQuality;

  return out;
}

/** Read saved settings. Returns `{}` when nothing is stored or storage is unavailable/corrupt. */
export function loadSettings(storage: SettingsStorage | null | undefined): Partial<PlayerSettings> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * Merge `patch` into whatever is already stored and write it back.
 * Only the fields the player has actually changed are persisted, so untouched
 * settings keep following their dynamic defaults. Returns false if storage failed
 * (private browsing, quota), which callers can safely ignore.
 */
export function saveSettings(
  storage: SettingsStorage | null | undefined,
  patch: Partial<PlayerSettings>
): boolean {
  if (!storage) return false;
  try {
    const merged = { ...loadSettings(storage), ...sanitizeSettings(patch) };
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
    return true;
  } catch {
    return false;
  }
}

/** Resolve `window.localStorage` defensively (it throws in some sandboxed/private contexts). */
export function getBrowserStorage(): SettingsStorage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}
