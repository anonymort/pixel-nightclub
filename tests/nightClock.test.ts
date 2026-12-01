import { describe, expect, it } from 'vitest';
import {
  CLOSING_MINUTES,
  LAST_CALL_MINUTES,
  NIGHT_MINUTES_PER_SECOND,
  advanceNightClock,
  formatNightClock,
} from '../src/engine/nightClock';

describe('night clock', () => {
  it('formats the key times of the night', () => {
    expect(formatNightClock(0)).toEqual({ label: '11:00 PM', phase: 'DOORS' });
    expect(formatNightClock(60)).toEqual({ label: '12:00 AM', phase: 'WARMING UP' });
    expect(formatNightClock(150).phase).toBe('LATE NIGHT');
    expect(formatNightClock(LAST_CALL_MINUTES)).toEqual({ label: '3:00 AM', phase: 'LAST CALL' });
    expect(formatNightClock(CLOSING_MINUTES)).toEqual({ label: '3:30 AM', phase: 'CLOSING TIME' });
  });

  it('clamps out-of-range minutes', () => {
    expect(formatNightClock(-20).label).toBe('11:00 PM');
    expect(formatNightClock(9999).label).toBe('3:30 AM');
  });

  it('runs a full night in 12.5 real minutes', () => {
    expect(CLOSING_MINUTES / NIGHT_MINUTES_PER_SECOND).toBeCloseTo(750, 5);
  });

  it('reports last call exactly once when crossing 3:00 AM', () => {
    const before = advanceNightClock(LAST_CALL_MINUTES - 0.1, 0.1);
    expect(before.crossedLastCall).toBe(false);
    const crossing = advanceNightClock(LAST_CALL_MINUTES - 0.1, 1);
    expect(crossing.crossedLastCall).toBe(true);
    const after = advanceNightClock(crossing.minutes, 1);
    expect(after.crossedLastCall).toBe(false);
  });

  it('reaches closing once and then holds at 3:30 AM', () => {
    const closing = advanceNightClock(CLOSING_MINUTES - 0.2, 5);
    expect(closing.minutes).toBe(CLOSING_MINUTES);
    expect(closing.reachedClosing).toBe(true);
    const held = advanceNightClock(closing.minutes, 5);
    expect(held.minutes).toBe(CLOSING_MINUTES);
    expect(held.reachedClosing).toBe(false);
  });

  it('ignores negative time steps', () => {
    expect(advanceNightClock(100, -3).minutes).toBe(100);
  });
});
