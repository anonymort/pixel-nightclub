import { describe, expect, it } from 'vitest';
import { AdaptiveResolution, MobileFramePacer, renderRatioLimit } from '../src/engine/renderPerformance';
import { sanitizeSettings } from '../src/engine/settings';

describe('mobile rendering budget', () => {
  it('limits a high-DPR phone and preserves desktop defaults', () => {
    expect(renderRatioLimit(true, false, 3.75)).toBe(0.95);
    expect(renderRatioLimit(true, true, 3.75)).toBe(1.15);
    expect(renderRatioLimit(false, true, 2)).toBe(1.75);
    expect(renderRatioLimit(false, false, 2)).toBe(1);
    expect(renderRatioLimit(true, false, 0.8)).toBe(0.8);
  });
  it('uses a safe native-ratio fallback', () => {
    expect(renderRatioLimit(true, false, NaN)).toBe(0.95);
  });
  it('stores mobile bloom independently of desktop bloom', () => {
    expect(sanitizeSettings({ highQuality: true, mobileHighQuality: false }))
      .toEqual({ highQuality: true, mobileHighQuality: false });
    expect(sanitizeSettings({ mobileHighQuality: 'true' })).toEqual({});
  });
});

describe('adaptive resolution', () => {
  const feed = (a: AdaptiveResolution, dt: number, frames: number) => {
    for (let i = 0; i < frames; i++) a.sample(dt);
  };
  it('does not change scale on one slow window', () => {
    const a = new AdaptiveResolution(0.95);
    feed(a, 0.04, 26);
    expect(a.ratio).toBe(0.95);
  });
  it('reduces scale for sustained slow frames and respects its floor', () => {
    const a = new AdaptiveResolution(0.95);
    feed(a, 0.04, 55);
    expect(a.ratio).toBe(0.85);
    feed(a, 0.04, 500);
    expect(a.ratio).toBe(0.6);
  });
  it('restores scale cautiously and never exceeds its ceiling', () => {
    const a = new AdaptiveResolution(0.95);
    feed(a, 0.04, 55);
    feed(a, 1 / 60, 180);
    expect(a.ratio).toBe(0.85);
    feed(a, 1 / 60, 250);
    expect(a.ratio).toBe(0.9);
    feed(a, 1 / 60, 600);
    expect(a.ratio).toBe(0.95);
  });
  it('does not interpret tab suspension as low FPS', () => {
    const a = new AdaptiveResolution(0.95);
    feed(a, 0.04, 26);
    a.sample(10);
    feed(a, 0.04, 26);
    expect(a.ratio).toBe(0.95);
  });
  it('resets sampling and respects a changed quality ceiling', () => {
    const a = new AdaptiveResolution(1.15);
    feed(a, 0.04, 55);
    a.reset(0.95);
    expect(a.ratio).toBe(0.95);
    feed(a, 0.04, 26);
    expect(a.ratio).toBe(0.95);
  });
});

describe('mobile frame pacing', () => {
  it('caps a 120 Hz callback stream near 60 updates per second', () => {
    const p = new MobileFramePacer();
    let count = 0;
    for (let i = 0; i < 120; i++) if (p.shouldRun(i * 1000 / 120)) count++;
    expect(count).toBe(60);
  });
  it('does not drop regular 60 Hz callbacks', () => {
    const p = new MobileFramePacer();
    for (let i = 0; i < 60; i++) expect(p.shouldRun(i * 1000 / 60)).toBe(true);
  });
  it('does not catch up with a burst after a long stall', () => {
    const p = new MobileFramePacer();
    expect(p.shouldRun(0)).toBe(true);
    expect(p.shouldRun(1000)).toBe(true);
    expect(p.shouldRun(1001)).toBe(false);
    p.reset();
    expect(p.shouldRun(1002)).toBe(true);
  });
});
