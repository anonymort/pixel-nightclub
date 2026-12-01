import { describe, expect, it } from 'vitest';
import {
  LAYOUT,
  MEZZANINE_Y,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_SPAWN,
  WORLD_BOUNDS,
  getAcousticZone,
  isOnDanceFloor,
  isOnMezzanineDeck,
} from '../src/config/layout';

describe('layout.ts — spatial geometry & acoustic zones', () => {
  it('spawns the player safely on the front sidewalk, out of active traffic', () => {
    expect(PLAYER_SPAWN.y).toBeCloseTo(PLAYER_EYE_HEIGHT, 3);
    expect(PLAYER_SPAWN.z).toBeGreaterThanOrEqual(LAYOUT.street.sidewalkMinZ + PLAYER_RADIUS);
    expect(PLAYER_SPAWN.z).toBeLessThan(LAYOUT.street.asphaltMinZ - PLAYER_RADIUS);
    expect(PLAYER_SPAWN.x).toBeGreaterThanOrEqual(WORLD_BOUNDS.minX);
    expect(PLAYER_SPAWN.x).toBeLessThanOrEqual(WORLD_BOUNDS.maxX);
    expect(getAcousticZone(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 0)).toBe('exterior');
  });

  it('classifies all 7 acoustic zones accurately', () => {
    // 1. Exterior (sidewalk, street, opposite sidewalk)
    expect(getAcousticZone(0, 14.8, 0)).toBe('exterior');
    expect(getAcousticZone(0, 21.0, 0)).toBe('exterior');
    expect(getAcousticZone(-8.5, 27.0, 0)).toBe('exterior');

    // 2. Vestibule
    expect(getAcousticZone(0, 8.0, 0)).toBe('vestibule');
    expect(getAcousticZone(-3.5, 6.5, 0)).toBe('vestibule');

    // 3. Main interior (ground floor)
    expect(getAcousticZone(0, -3.0, 0)).toBe('interior');
    expect(getAcousticZone(-10.0, 0.0, 0)).toBe('interior');
    expect(getAcousticZone(10.0, -2.0, 0.35)).toBe('interior');
    expect(getAcousticZone(0, -12.5, LAYOUT.djStage.elevation)).toBe('interior');

    // 4. Mezzanine (Level 2)
    expect(getAcousticZone(0, 3.2, MEZZANINE_Y)).toBe('mezzanine');
    expect(getAcousticZone(11.0, -2.0, MEZZANINE_Y)).toBe('mezzanine');
    expect(getAcousticZone(-11.0, -2.0, MEZZANINE_Y)).toBe('mezzanine');

    // 5. Neon Arcade (west side, south of restrooms wall)
    expect(getAcousticZone(-18.5, 0.0, 0)).toBe('arcade');
    expect(getAcousticZone(-15.0, 4.5, 0)).toBe('arcade');

    // 6. The Ruby Room (east side, south of backstage wall)
    expect(getAcousticZone(18.5, 0.0, 0)).toBe('ruby');
    expect(getAcousticZone(15.0, 4.5, 0)).toBe('ruby');

    // 7. Backrooms (Restrooms NW and Backstage NE)
    expect(getAcousticZone(-17.5, -10.5, 0)).toBe('backrooms');
    expect(getAcousticZone(18.0, -12.0, 0)).toBe('backrooms');
  });

  it('defines mezzanine walkable deck accurately while cutting out stair wells and center void', () => {
    // Valid Level 2 decks
    expect(isOnMezzanineDeck(0, 3.5)).toBe(true); // south overlook center (DMX console)
    expect(isOnMezzanineDeck(-11.0, -3.0)).toBe(true); // west gallery
    expect(isOnMezzanineDeck(11.0, -3.0)).toBe(true); // east sky lounge deck

    // Stair cutouts must NOT register as flat mezzanine deck
    expect(isOnMezzanineDeck(-8.0, 4.8)).toBe(false);
    expect(isOnMezzanineDeck(8.0, 4.8)).toBe(false);

    // Center void overlooking dance floor must NOT be walkable deck
    expect(isOnMezzanineDeck(0, -3.0)).toBe(false);
    expect(isOnMezzanineDeck(0, -10.0)).toBe(false);

    // Outside club walls
    expect(isOnMezzanineDeck(-18.0, 0)).toBe(false);
    expect(isOnMezzanineDeck(18.0, 0)).toBe(false);
  });

  it('matches dance floor bounds cleanly', () => {
    expect(isOnDanceFloor(0, -3)).toBe(true);
    expect(isOnDanceFloor(LAYOUT.danceFloor.minX, LAYOUT.danceFloor.minZ)).toBe(true);
    expect(isOnDanceFloor(LAYOUT.danceFloor.maxX, LAYOUT.danceFloor.maxZ)).toBe(true);
    expect(isOnDanceFloor(0, -12)).toBe(false); // DJ stage
    expect(isOnDanceFloor(-10, -2)).toBe(false); // bar
    expect(isOnDanceFloor(10, -2)).toBe(false); // VIP
  });

  it('maintains non-overlapping room boundaries and an unobstructed 2.8m side-room corridor', () => {
    expect(LAYOUT.restrooms.maxZ).toBeLessThan(LAYOUT.arcade.minZ);
    expect(LAYOUT.backstage.maxZ).toBeLessThan(LAYOUT.ruby.minZ);

    // Expanded side rooms (±25.0) fit inside expanded WORLD_BOUNDS (±25.4)
    expect(LAYOUT.arcade.minX).toBe(-25.0);
    expect(LAYOUT.ruby.maxX).toBe(25.0);
    expect(WORLD_BOUNDS.minX).toBeLessThanOrEqual(-25.4);
    expect(WORLD_BOUNDS.maxX).toBeGreaterThanOrEqual(25.4);

    // Arcade & Ruby doors centered at z = 2.70, opening z = 1.85..3.55 (width 1.70m)
    expect(LAYOUT.arcadeDoor.center.z).toBeCloseTo(2.7, 3);
    expect(LAYOUT.rubyDoor.center.z).toBeCloseTo(2.7, 3);
    expect(LAYOUT.arcadeDoor.minZ).toBeGreaterThan(LAYOUT.bar.maxZ);
    expect(LAYOUT.rubyDoor.minZ).toBeGreaterThan(LAYOUT.vip.maxZ);

    // Unobstructed >= 2.80m east-west corridor between Bar/VIP (maxZ=1.25) and Grand Stairs (minZ=4.10)
    expect(LAYOUT.mezzanine.westStairs.minZ - LAYOUT.bar.maxZ).toBeGreaterThanOrEqual(2.8);
    expect(LAYOUT.mezzanine.eastStairs.minZ - LAYOUT.vip.maxZ).toBeGreaterThanOrEqual(2.8);

    // Zero overlap between side-room door openings (maxZ=3.55) and stair cutouts (minZ=4.05)
    expect(LAYOUT.arcadeDoor.maxZ).toBeLessThan(LAYOUT.mezzanine.westCutout.minZ);
    expect(LAYOUT.rubyDoor.maxZ).toBeLessThan(LAYOUT.mezzanine.eastCutout.minZ);
  });

  it('classifies expanded Arcade & Ruby outer foyers correctly in getAcousticZone', () => {
    expect(getAcousticZone(-24.2, 2.7, 0)).toBe('arcade');
    expect(getAcousticZone(24.2, 2.7, 0)).toBe('ruby');
  });

  it('keeps all club rooms inside WORLD_BOUNDS', () => {
    const rooms = [
      LAYOUT.club,
      LAYOUT.vestibule,
      LAYOUT.backstage,
      LAYOUT.restrooms,
      LAYOUT.arcade,
      LAYOUT.ruby,
    ];
    for (const room of rooms) {
      expect(room.minX).toBeGreaterThanOrEqual(WORLD_BOUNDS.minX);
      expect(room.maxX).toBeLessThanOrEqual(WORLD_BOUNDS.maxX);
      expect(room.minZ).toBeGreaterThanOrEqual(WORLD_BOUNDS.minZ);
      expect(room.maxZ).toBeLessThanOrEqual(WORLD_BOUNDS.maxZ);
    }
  });
});
