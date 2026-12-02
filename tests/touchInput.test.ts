import { describe, expect, it } from 'vitest';
import {
  STICK_DEAD_ZONE,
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
