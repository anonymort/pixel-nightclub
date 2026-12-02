/**
 * Pure maths for the on-screen touch controls (floating joystick and drag-to-look).
 *
 * Kept DOM-free so it can be unit tested. The UI layer measures thumb positions in
 * CSS pixels and passes them in; the player controller consumes the results.
 */

export interface StickReading {
  /** Strafe, -1 (left) .. 1 (right). */
  x: number;
  /** Forward, -1 (back) .. 1 (forward). Screen "up" is forward. */
  y: number;
  /** 0 .. 1 after the dead zone has been removed. */
  magnitude: number;
  /** True when the thumb is pushed out to the rim of the stick. */
  sprint: boolean;
  /** Knob offset from the stick centre in pixels, clamped to the stick radius. */
  knobX: number;
  knobY: number;
}

/** Fraction of the stick radius ignored around the centre, to stop thumb-rest drift. */
export const STICK_DEAD_ZONE = 0.16;
/** Fraction of the stick radius past which the player breaks into a sprint. */
export const STICK_SPRINT_THRESHOLD = 0.9;

/**
 * Convert a thumb offset (pixels from the stick's origin, screen axes) into movement.
 *
 * - Radial dead zone, then rescaled so output still reaches 1 at the rim (no dead band
 *   "jump" when leaving the centre).
 * - A gentle response curve (power 1.35) gives finer control at walking pace.
 * - Pushing to the rim sets `sprint`.
 */
export function readStick(
  dx: number,
  dy: number,
  radius: number,
  deadZone = STICK_DEAD_ZONE,
  sprintThreshold = STICK_SPRINT_THRESHOLD
): StickReading {
  const safeRadius = radius > 0 ? radius : 1;
  const dist = Math.hypot(dx, dy);
  const clampedDist = Math.min(dist, safeRadius);
  const scale = dist > 0 ? clampedDist / dist : 0;
  const knobX = dx * scale;
  const knobY = dy * scale;

  const raw = clampedDist / safeRadius; // 0..1
  if (raw <= deadZone || dist === 0) {
    return { x: 0, y: 0, magnitude: 0, sprint: false, knobX, knobY };
  }

  const live = (raw - deadZone) / (1 - deadZone);
  const magnitude = Math.min(1, Math.pow(live, 1.35));
  const ux = dx / dist;
  const uy = dy / dist;
  return {
    x: ux * magnitude,
    y: -uy * magnitude,
    magnitude,
    sprint: raw >= sprintThreshold,
    knobX,
    knobY,
  };
}

/**
 * If the thumb drags further than `radius` from the floating stick's origin, pull the
 * origin along behind it so that reversing direction responds immediately instead of
 * having to travel back across the whole overshoot.
 */
export function followOrigin(
  originX: number,
  originY: number,
  thumbX: number,
  thumbY: number,
  radius: number
): { x: number; y: number } {
  const dx = thumbX - originX;
  const dy = thumbY - originY;
  const dist = Math.hypot(dx, dy);
  if (dist <= radius || dist === 0) return { x: originX, y: originY };
  const excess = dist - radius;
  return { x: originX + (dx / dist) * excess, y: originY + (dy / dist) * excess };
}

export interface StickBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface StickPoint {
  x: number;
  y: number;
}

/** Clamp presentation only; a narrow zone uses its midpoint. */
export function visualStickCentre(origin: StickPoint, bounds: StickBounds, radius: number): StickPoint {
  const clamp = (value: number, low: number, high: number) =>
    high - low < 2 * radius
      ? (low + high) / 2
      : Math.min(Math.max(value, low + radius), high - radius);
  return {
    x: clamp(origin.x, bounds.left, bounds.right),
    y: clamp(origin.y, bounds.top, bounds.bottom),
  };
}

/** The gesture begins at the actual contact, never the displaced visual centre. */
export function startFloatingStick(x: number, y: number): StickPoint {
  return { x, y };
}

export function moveFloatingStick(origin: StickPoint, x: number, y: number, radius: number) {
  const next = followOrigin(origin.x, origin.y, x, y, radius);
  return { origin: next, reading: readStick(x - next.x, y - next.y, radius) };
}

/** Only the owner may move or end a gesture. */
export function findOwnedTouch<T extends { identifier: number }>(
  list: ArrayLike<T>, id: number | null
): T | null {
  if (id === null) return null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

/** Base radians of camera turn per CSS pixel of drag at 1.0× touch sensitivity. */
export const TOUCH_LOOK_BASE = 0.0052;

/**
 * Turn a drag delta (CSS pixels) into yaw/pitch deltas in radians.
 * Positive yaw turns left, matching the mouse handler's convention.
 */
export function touchLookDelta(
  dx: number,
  dy: number,
  sensitivity: number,
  invertY: boolean,
  sluggish = 1,
  maxDelta = 80
): { yaw: number; pitch: number } {
  const clamp = (v: number) => Math.max(-maxDelta, Math.min(maxDelta, v));
  const k = TOUCH_LOOK_BASE * sensitivity * sluggish;
  const ySign = invertY ? -1 : 1;
  return {
    yaw: -clamp(dx) * k,
    // Pitch slightly slower than yaw: vertical over-shoot is more disorienting.
    pitch: -clamp(dy) * k * 0.8 * ySign,
  };
}
