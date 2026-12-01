/**
 * Night clock (11:00 PM doors -> 3:30 AM closing). Pure, so it is unit-testable.
 *
 * Minutes are counted from 11:00 PM. At 0.36 game minutes per real second a full
 * night lasts 750 s (12.5 minutes) of unpaused play.
 */

export const NIGHT_MINUTES_PER_SECOND = 0.36;
/** 3:00 AM: the bar calls last orders. */
export const LAST_CALL_MINUTES = 240;
/** 3:30 AM: house lights up, the night ends (MAT-833). */
export const CLOSING_MINUTES = 270;
/** Real seconds the lights-up sequence runs before the Closing Time recap opens. */
export const LIGHTS_UP_SECONDS = 4.5;

export interface NightClockLabel {
  label: string;
  phase: string;
}

export function formatNightClock(minutesFromElevenPm: number): NightClockLabel {
  const clamped = Math.max(0, Math.min(CLOSING_MINUTES, Math.floor(minutesFromElevenPm)));
  const totalMinutes = 23 * 60 + clamped;
  const hour24 = Math.floor(totalMinutes / 60) % 24;
  const min = totalMinutes % 60;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;
  const label = `${hour12}:${String(min).padStart(2, '0')} ${ampm}`;

  let phase = 'DOORS';
  if (clamped >= CLOSING_MINUTES) phase = 'CLOSING TIME';
  else if (clamped >= LAST_CALL_MINUTES) phase = 'LAST CALL';
  else if (clamped >= 210) phase = 'AFTER HOURS';
  else if (clamped >= 150) phase = 'LATE NIGHT';
  else if (clamped >= 90) phase = 'PEAK HOUR';
  else if (clamped >= 30) phase = 'WARMING UP';
  return { label, phase };
}

export interface ClockStep {
  minutes: number;
  /** True only on the step that crosses 3:00 AM. */
  crossedLastCall: boolean;
  /** True only on the step that reaches 3:30 AM. */
  reachedClosing: boolean;
}

/** Advance the clock by `dtSeconds` of unpaused play, reporting thresholds crossed. */
export function advanceNightClock(previousMinutes: number, dtSeconds: number): ClockStep {
  const prev = Math.max(0, Math.min(CLOSING_MINUTES, previousMinutes));
  const minutes = Math.min(CLOSING_MINUTES, prev + Math.max(0, dtSeconds) * NIGHT_MINUTES_PER_SECOND);
  return {
    minutes,
    crossedLastCall: prev < LAST_CALL_MINUTES && minutes >= LAST_CALL_MINUTES,
    reachedClosing: prev < CLOSING_MINUTES && minutes >= CLOSING_MINUTES,
  };
}
