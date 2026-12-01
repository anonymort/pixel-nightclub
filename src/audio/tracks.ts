export type TrackStyle = 'deephouse' | 'techno' | 'synthwave' | 'ukgarage' | 'dnb';

export interface TrackSpec {
  name: string;
  shortTitle: string;
  bpm: number;
  style: TrackStyle;
  swing: number; // fraction of a 16th-note step applied to odd 16ths
  keyLabel: string;
  unlockable?: boolean;
}

export const TRACKS: readonly TrackSpec[] = [
  {
    name: 'Velvet Pulse — Deep House',
    shortTitle: 'VELVET PULSE',
    bpm: 124,
    style: 'deephouse',
    swing: 0.14,
    keyLabel: '8A Fm',
  },
  {
    name: 'Subzero — Berlin Techno',
    shortTitle: 'SUBZERO',
    bpm: 132,
    style: 'techno',
    swing: 0.0,
    keyLabel: '7A Dm',
  },
  {
    name: 'Neon Mirage — Synthwave Club',
    shortTitle: 'NEON MIRAGE',
    bpm: 118,
    style: 'synthwave',
    swing: 0.04,
    keyLabel: '8A Am',
  },
  {
    name: 'Midnight Two-Step — UK Garage',
    shortTitle: 'MIDNIGHT 2-STEP',
    bpm: 130,
    style: 'ukgarage',
    swing: 0.22,
    keyLabel: '5A Cm',
  },
  {
    name: 'Velvet After-Hours — Liquid DnB',
    shortTitle: 'AFTER-HOURS DNB',
    bpm: 172,
    style: 'dnb',
    swing: 0.02,
    keyLabel: '9A Em',
    unlockable: true,
  },
];

export const TOTAL_BARS = 16;
export const STEPS_PER_BAR = 16;
export const TOTAL_STEPS = TOTAL_BARS * STEPS_PER_BAR; // 256
export const DROP_START_BAR = 8; // Bars 8..15 are full-energy drop
export const INITIAL_STEP = DROP_START_BAR * STEPS_PER_BAR; // Start immediately in the drop
export const FFT_BAND_COUNT = 32;

export const SCHEDULER_INTERVAL_MS = 25;
export const SCHEDULE_AHEAD_SEC = 0.12;

// ---- Musical Pattern Data (MIDI notes) ----

// Track 0: Deep House in F minor
export const DH_CHORDS: readonly (readonly number[])[] = [
  [53, 56, 60, 63, 67], // Fm9
  [49, 53, 56, 60, 63], // Dbmaj7
  [46, 53, 56, 60, 61], // Bbm9
  [48, 53, 55, 58, 63], // C7sus4/Cm7
];
// 2-bar (32-step) bassline in F minor (-1 = rest)
export const DH_BASS: readonly number[] = [
  29, -1, -1, 29, -1, -1, 32, -1, -1, 34, -1, 36, -1, -1, 32, -1,
  37, -1, -1, 37, -1, -1, 34, -1, -1, 36, -1, 39, -1, 36, 34, -1,
];
// 1-bar shimmer arpeggio notes for drop bars
export const DH_ARP: readonly number[] = [
  65, -1, 68, -1, 72, 75, -1, 72, 77, -1, 75, -1, 72, -1, 68, 70,
];

// Track 1: Berlin Techno in D minor / Phrygian
export const TECHNO_ACID_NOTES: readonly number[] = [
  38, 38, 41, 38, 39, 38, 33, 36,
  38, 41, 43, 38, 34, 33, 36, 38,
];
export const TECHNO_ACID_ACCENTS: readonly boolean[] = [
  true, false, false, true, false, false, true, false,
  true, false, true, false, false, true, false, false,
];
export const TECHNO_STAB_CHORD: readonly number[] = [50, 51, 57, 60]; // Dm(b9) warehouse dub chord

// Track 2: Synthwave in A minor (Am -> F -> C -> G, 2 bars each)
export const SW_BASS_ROOTS: readonly number[] = [33, 29, 36, 31]; // A1, F1, C2, G1
export const SW_PADS: readonly (readonly number[])[] = [
  [57, 60, 64, 67], // Am7
  [53, 57, 60, 64], // Fmaj7
  [48, 55, 60, 64], // Cmaj7
  [55, 59, 62, 67], // G6
];
export const SW_ARPS: readonly (readonly number[])[] = [
  [57, 60, 64, 69, 64, 60, 67, 64], // Am7 shimmer
  [53, 57, 60, 65, 60, 57, 64, 60], // Fmaj7 shimmer
  [60, 64, 67, 72, 67, 64, 71, 67], // Cmaj7 shimmer
  [55, 59, 62, 67, 62, 59, 64, 62], // G6 shimmer
];

// Track 3: UK Garage / 2-Step in C minor (Cm9 -> Abmaj7 -> Fm9 -> Gm7)
export const UKG_CHORDS: readonly (readonly number[])[] = [
  [48, 55, 58, 62, 63], // Cm9
  [44, 51, 55, 58, 60], // Abmaj9
  [41, 48, 51, 55, 56], // Fm9
  [43, 50, 53, 57, 58], // Gm9
];
// 2-bar syncopated UKG sub/organ bassline (-1 = rest)
export const UKG_BASS: readonly number[] = [
  36, -1, -1, 36, -1, -1, 39, -1, -1, -1, 43, -1, -1, 41, -1, 39,
  32, -1, -1, 32, -1, -1, 34, -1, -1, -1, 36, -1, -1, 39, 34, -1,
];
// Syncopated garage chop melody
export const UKG_CHOPS: readonly number[] = [
  72, -1, -1, 75, -1, -1, 74, -1, -1, 72, -1, 70, -1, -1, 67, -1,
];

// Track 4: Velvet After-Hours — Liquid Drum & Bass in E minor (172 BPM)
export const DNB_PADS: readonly (readonly number[])[] = [
  [52, 59, 62, 66, 67], // Em9
  [48, 55, 59, 62, 64], // Cmaj9
  [45, 52, 55, 59, 60], // Am9
  [47, 54, 57, 61, 62], // Bm7/9
];
// 2-bar rolling Reese/Sub bassline in E minor (-1 = rest)
export const DNB_BASS: readonly number[] = [
  28, -1, -1, -1, -1, -1, 31, -1, -1, -1, 33, -1, -1, -1, 35, -1,
  36, -1, -1, -1, -1, -1, 33, -1, -1, -1, 31, -1, 35, -1, 33, -1,
];
// Liquid piano/pluck motif
export const DNB_PLUCK: readonly number[] = [
  76, -1, 74, -1, 71, -1, -1, 74, 79, -1, 76, -1, 74, -1, 71, 67,
];

// Ruby Room localized minimal-techno vault pattern (C# minor / dark minimal)
export const RUBY_SUB_NOTES: readonly number[] = [
  37, -1, 37, -1, -1, 37, -1, 40,
  37, -1, -1, 39, -1, 37, -1, 35,
];
export const RUBY_STAB_CHORD: readonly number[] = [49, 52, 56, 59]; // C#m7 dark minimal

// ---- Math & Audio Buffer Helpers ----

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function expLerp(a: number, b: number, t: number): number {
  return a * Math.pow(b / a, clamp01(t));
}

/**
 * Registers an `onended` cleanup callback that disconnects every node in a
 * finished transient voice chain so Web Audio GC reclaims them immediately.
 */
export function disconnectOnEnd(
  source: AudioScheduledSourceNode,
  nodes: readonly AudioNode[]
): void {
  source.onended = () => {
    source.onended = null;
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch {
        // Already disconnected
      }
    }
  };
}

export function createNoiseBuffer(
  ctx: AudioContext,
  durationSec: number,
  color: 'white' | 'pink' | 'brown'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    if (color === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } else if (color === 'pink') {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    } else {
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.1;
      }
    }

    // Crossfade edges for seamless looping
    const fadeSamples = Math.min(2048, Math.floor(length * 0.05));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const endIdx = length - fadeSamples + i;
      data[endIdx] = data[endIdx] * (1 - t) + data[i] * t;
    }
  }

  return buffer;
}

export function createClubReverbIR(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.75);
      const raw = (Math.random() * 2 - 1) * env;
      const damp = 0.25 + 0.55 * (1 - t);
      lpState = lpState + damp * (raw - lpState);
      data[i] = lpState * 0.72;
    }
  }

  return buffer;
}

export function createSoftClipCurve(samples: number, drive: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}
