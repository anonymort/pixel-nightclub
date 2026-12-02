import { describe, expect, it } from 'vitest';
import {
  STICK_DEAD_ZONE,
  findOwnedTouch,
  moveFloatingStick,
  startFloatingStick,
  visualStickCentre,
  followOrigin,
  readStick,
  touchLookDelta,
} from '../src/engine/touchInput';

describe('touchInput.ts — floating joystick', () => {
  it('ignores small thumb movements inside the dead zone', () => {
    const r = readStick(3, -4, 60); // 5px of 60px radius
    expect(r.magnitude).toBe(0);
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
    expect(r.sprint).toBe(false);
    // The knob still follows the thumb so the player sees the stick respond
    expect(r.knobX).toBe(3);
    expect(r.knobY).toBe(-4);
  });

  it('ramps smoothly from zero just outside the dead zone', () => {
    const justOut = readStick(0, -(60 * STICK_DEAD_ZONE + 0.5), 60);
    expect(justOut.magnitude).toBeGreaterThan(0);
    expect(justOut.magnitude).toBeLessThan(0.05);
  });

  it('maps screen up to forward and right to strafe right', () => {
    const up = readStick(0, -60, 60);
    expect(up.y).toBeCloseTo(1, 5);
    expect(up.x).toBeCloseTo(0, 5);
    const right = readStick(60, 0, 60);
    expect(right.x).toBeCloseTo(1, 5);
  });

  it('clamps the knob to the rim and sprints when pushed to the edge', () => {
    const r = readStick(0, 200, 60);
    expect(r.knobY).toBeCloseTo(60, 5);
    expect(r.magnitude).toBeCloseTo(1, 5);
    expect(r.y).toBeCloseTo(-1, 5);
    expect(r.sprint).toBe(true);
    expect(readStick(0, -30, 60).sprint).toBe(false);
  });

  it('never exceeds unit length on diagonals', () => {
    const r = readStick(100, -100, 60);
    expect(Math.hypot(r.x, r.y)).toBeLessThanOrEqual(1.000001);
  });

  it('copes with a zero radius', () => {
    expect(() => readStick(5, 5, 0)).not.toThrow();
  });
});

describe('touchInput.ts — origin follow', () => {
  it('leaves the origin alone inside the radius', () => {
    expect(followOrigin(100, 100, 130, 100, 60)).toEqual({ x: 100, y: 100 });
  });

  it('drags the origin so the thumb sits on the rim', () => {
    const o = followOrigin(100, 100, 200, 100, 60);
    expect(o.x).toBeCloseTo(140, 5);
    expect(o.y).toBeCloseTo(100, 5);
  });
});

describe('touchInput.ts — drag to look', () => {
  it('turns left on a leftward drag and scales with sensitivity', () => {
    const slow = touchLookDelta(-10, 0, 1, false);
    const fast = touchLookDelta(-10, 0, 2, false);
    expect(slow.yaw).toBeGreaterThan(0);
    expect(fast.yaw).toBeCloseTo(slow.yaw * 2, 8);
  });

  it('respects Invert-Y', () => {
    const normal = touchLookDelta(0, 10, 1, false);
    const inverted = touchLookDelta(0, 10, 1, true);
    expect(normal.pitch).toBeLessThan(0);
    expect(inverted.pitch).toBeCloseTo(-normal.pitch, 8);
  });

  it('clamps large jumps between frames', () => {
    expect(touchLookDelta(500, 0, 1, false).yaw).toBeCloseTo(touchLookDelta(80, 0, 1, false).yaw, 8);
  });
});

describe('floating joystick — edge touchdown regression (MAT-858)', () => {
  const radius = 60;
  const zones = [
    { left: 0, right: 176, top: 64, bottom: 800 },
    { left: 224, right: 400, top: 64, bottom: 800 },
    { left: 0, right: 366, top: 56, bottom: 384 },
    { left: 466, right: 832, top: 56, bottom: 384 },
  ];

  for (const zone of zones) {
    const midX = (zone.left + zone.right) / 2;
    const midY = (zone.top + zone.bottom) / 2;
    const contacts = [
      [zone.left + 1, midY], [zone.right - 1, midY],
      [midX, zone.top + 1], [midX, zone.bottom - 1],
      [zone.left + 1, zone.top + 1], [zone.right - 1, zone.top + 1],
      [zone.left + 1, zone.bottom - 1], [zone.right - 1, zone.bottom - 1],
    ];
    it.each(contacts)('stays neutral at (%i, %i) including repeated stationary events', (x, y) => {
      const origin = startFloatingStick(x, y);
      const centre = visualStickCentre(origin, zone, radius);
      expect(centre.x).toBeGreaterThanOrEqual(zone.left + radius);
      expect(centre.x).toBeLessThanOrEqual(zone.right - radius);
      expect(centre.y).toBeGreaterThanOrEqual(zone.top + radius);
      expect(centre.y).toBeLessThanOrEqual(zone.bottom - radius);
      const initial = moveFloatingStick(origin, x, y, radius);
      expect(initial.reading).toMatchObject({ x: 0, y: 0, magnitude: 0, sprint: false, knobX: 0, knobY: 0 });
      expect(moveFloatingStick(initial.origin, x, y, radius).reading).toEqual(initial.reading);
      expect(moveFloatingStick(initial.origin, x + 3, y + 4, radius).reading.magnitude).toBe(0);
    });
  }

  it('walks, sprints and responds to reversal after an intentional drag from the edge', () => {
    const origin = startFloatingStick(1, 100);
    const walk = moveFloatingStick(origin, 31, 100, radius);
    expect(walk.reading.x).toBeGreaterThan(0);
    expect(walk.reading.sprint).toBe(false);
    const sprint = moveFloatingStick(walk.origin, 121, 100, radius);
    expect(sprint.reading.x).toBeCloseTo(1);
    expect(sprint.reading.sprint).toBe(true);
    const reverse = moveFloatingStick(sprint.origin, 41, 100, radius);
    expect(reverse.reading.x).toBeLessThan(0);
    expect(reverse.reading.sprint).toBe(false);
  });

  it('centres the ring in a zone narrower than its diameter without changing logical input', () => {
    const origin = startFloatingStick(2, 2);
    expect(visualStickCentre(origin, { left: 0, right: 80, top: 0, bottom: 40 }, radius))
      .toEqual({ x: 40, y: 20 });
    expect(moveFloatingStick(origin, 2, 2, radius).reading.magnitude).toBe(0);
  });
});

describe('touch ownership (move and look cancellation routing)', () => {
  const move = { identifier: 1, clientX: 10, clientY: 20 };
  const look = { identifier: 2, clientX: 300, clientY: 100 };
  const other = { identifier: 3, clientX: 180, clientY: 90 };

  it('finds each owner independently in simultaneous changes', () => {
    expect(findOwnedTouch([look, move], 1)).toBe(move);
    expect(findOwnedTouch([move, look], 2)).toBe(look);
  });

  it('ignores unrelated fingers and only matches the cancelled or released owner', () => {
    expect(findOwnedTouch([other], 1)).toBeNull();
    expect(findOwnedTouch([other], 2)).toBeNull();
    expect(findOwnedTouch([move], 1)).toBe(move);
    expect(findOwnedTouch([move], 2)).toBeNull();
    expect(findOwnedTouch([look], 1)).toBeNull();
    expect(findOwnedTouch([look], 2)).toBe(look);
    expect(findOwnedTouch([move, look], null)).toBeNull();
  });
});
