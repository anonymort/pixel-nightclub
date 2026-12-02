import { describe, expect, it } from 'vitest';
import {
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  SETTINGS_STORAGE_KEY,
  TOUCH_SENSITIVITY_MAX,
  TOUCH_SENSITIVITY_MIN,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  type SettingsStorage,
} from '../src/engine/settings';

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

describe('settings.ts — persistent player settings', () => {
  it('returns no overrides when nothing is stored or storage is missing', () => {
    expect(loadSettings(new MemoryStorage())).toEqual({});
    expect(loadSettings(null)).toEqual({});
    expect(loadSettings(undefined)).toEqual({});
  });

  it('round-trips every setting through storage', () => {
    const storage = new MemoryStorage();
    const all = {
      volume: 0.4,
      muted: true,
      mouseSensitivity: 1.6,
      invertY: true,
      comfortMode: true,
      highQuality: false,
      touchSensitivity: 1.4,
      touchLeftHanded: true,
    };
    expect(saveSettings(storage, all)).toBe(true);
    expect(loadSettings(storage)).toEqual(all);
  });

  it('merges partial saves so only changed fields are stored', () => {
    const storage = new MemoryStorage();
    saveSettings(storage, { volume: 0.5 });
    saveSettings(storage, { invertY: true });
    expect(loadSettings(storage)).toEqual({ volume: 0.5, invertY: true });
    // Comfort Mode untouched, so it keeps following prefers-reduced-motion
    expect('comfortMode' in loadSettings(storage)).toBe(false);
  });

  it('clamps out-of-range numbers', () => {
    expect(sanitizeSettings({ volume: 4, mouseSensitivity: 99 })).toEqual({
      volume: 1,
      mouseSensitivity: SENSITIVITY_MAX,
    });
    expect(sanitizeSettings({ volume: -1, mouseSensitivity: 0 })).toEqual({
      volume: 0,
      mouseSensitivity: SENSITIVITY_MIN,
    });
  });

  it('clamps touch sensitivity and validates the left-handed flag', () => {
    expect(sanitizeSettings({ touchSensitivity: 50, touchLeftHanded: true })).toEqual({
      touchSensitivity: TOUCH_SENSITIVITY_MAX,
      touchLeftHanded: true,
    });
    expect(sanitizeSettings({ touchSensitivity: -2, touchLeftHanded: 'yes' })).toEqual({
      touchSensitivity: TOUCH_SENSITIVITY_MIN,
    });
  });

  it('drops wrong types, NaN and unknown keys', () => {
    expect(
      sanitizeSettings({
        volume: '0.5',
        muted: 'yes',
        mouseSensitivity: Number.NaN,
        invertY: 1,
        comfortMode: null,
        highQuality: true,
        evil: '<script>',
      })
    ).toEqual({ highQuality: true });
    expect(sanitizeSettings(null)).toEqual({});
    expect(sanitizeSettings([1, 2])).toEqual({});
    expect(sanitizeSettings('string')).toEqual({});
  });

  it('ignores corrupt JSON instead of crashing', () => {
    const storage = new MemoryStorage();
    storage.setItem(SETTINGS_STORAGE_KEY, '{not json');
    expect(loadSettings(storage)).toEqual({});
    // And a subsequent save recovers cleanly
    expect(saveSettings(storage, { muted: true })).toBe(true);
    expect(loadSettings(storage)).toEqual({ muted: true });
  });

  it('survives storage that throws (private browsing / quota)', () => {
    const storage = new ThrowingStorage();
    expect(loadSettings(storage)).toEqual({});
    expect(saveSettings(storage, { volume: 0.3 })).toBe(false);
  });
});
