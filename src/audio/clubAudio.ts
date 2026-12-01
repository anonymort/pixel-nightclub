import * as THREE from 'three';
import type { AudioReactiveState } from '../types';

interface TrackSpec {
  name: string;
  bpm: number;
  style: 'deephouse' | 'techno' | 'synthwave';
  swing: number; // fraction of a 16th-note step applied to odd 16ths
}

const TRACKS: readonly TrackSpec[] = [
  {
    name: 'Velvet Pulse — Deep House',
    bpm: 124,
    style: 'deephouse',
    swing: 0.14,
  },
  {
    name: 'Subzero — Berlin Techno',
    bpm: 132,
    style: 'techno',
    swing: 0.0,
  },
  {
    name: 'Neon Mirage — Synthwave Club',
    bpm: 118,
    style: 'synthwave',
    swing: 0.04,
  },
];

const TOTAL_BARS = 16;
const STEPS_PER_BAR = 16;
const TOTAL_STEPS = TOTAL_BARS * STEPS_PER_BAR; // 256
const DROP_START_BAR = 8; // Bars 8..15 are full-energy drop
const INITIAL_STEP = DROP_START_BAR * STEPS_PER_BAR; // Start immediately in the drop

const SCHEDULER_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.12;

// Spatial reference points matching src/config/layout.ts
const DJ_SPEAKER_X = 0;
const DJ_SPEAKER_Y = 2.0;
const DJ_SPEAKER_Z = -10.5;
const EXTERIOR_DOOR_X = 0;
const EXTERIOR_DOOR_Z = 10.0;
const VESTIBULE_DOOR_X = 0;
const VESTIBULE_DOOR_Z = 6.0;
const BACKSTAGE_DOOR_X = 14.0;
const BACKSTAGE_DOOR_Z = -10.5;
const RESTROOMS_DOOR_X = -14.0;
const RESTROOMS_DOOR_Z = -10.5;
const ARCADE_DOOR_X = -14.0;
const ARCADE_DOOR_Z = 4.6;
const RUBY_BOOTH_X = 18.5;
const RUBY_BOOTH_Z = -5.0;

// ---- Musical Pattern Data (MIDI notes) ----

// Track 0: Deep House in F minor
const DH_CHORDS: readonly (readonly number[])[] = [
  [53, 56, 60, 63, 67], // Fm9
  [49, 53, 56, 60, 63], // Dbmaj7
  [46, 53, 56, 60, 61], // Bbm9
  [48, 53, 55, 58, 63], // C7sus4/Cm7
];
// 2-bar (32-step) bassline in F minor (-1 = rest)
const DH_BASS: readonly number[] = [
  29, -1, -1, 29, -1, -1, 32, -1, -1, 34, -1, 36, -1, -1, 32, -1,
  37, -1, -1, 37, -1, -1, 34, -1, -1, 36, -1, 39, -1, 36, 34, -1,
];
// 1-bar shimmer arpeggio notes for drop bars
const DH_ARP: readonly number[] = [
  65, -1, 68, -1, 72, 75, -1, 72, 77, -1, 75, -1, 72, -1, 68, 70,
];

// Track 1: Berlin Techno in D minor / Phrygian
const TECHNO_ACID_NOTES: readonly number[] = [
  38, 38, 41, 38, 39, 38, 33, 36,
  38, 41, 43, 38, 34, 33, 36, 38,
];
const TECHNO_ACID_ACCENTS: readonly boolean[] = [
  true, false, false, true, false, false, true, false,
  true, false, true, false, false, true, false, false,
];
const TECHNO_STAB_CHORD: readonly number[] = [50, 51, 57, 60]; // Dm(b9) warehouse dub chord

// Track 2: Synthwave in A minor (Am -> F -> C -> G, 2 bars each)
const SW_BASS_ROOTS: readonly number[] = [33, 29, 36, 31]; // A1, F1, C2, G1
const SW_PADS: readonly (readonly number[])[] = [
  [57, 60, 64, 67], // Am7
  [53, 57, 60, 64], // Fmaj7
  [48, 55, 60, 64], // Cmaj7
  [55, 59, 62, 67], // G6
];
const SW_ARPS: readonly (readonly number[])[] = [
  [57, 60, 64, 69, 64, 60, 67, 64], // Am7 shimmer
  [53, 57, 60, 65, 60, 57, 64, 60], // Fmaj7 shimmer
  [60, 64, 67, 72, 67, 64, 71, 67], // Cmaj7 shimmer
  [55, 59, 62, 67, 62, 59, 64, 62], // G6 shimmer
];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function expLerp(a: number, b: number, t: number): number {
  return a * Math.pow(b / a, clamp01(t));
}

export class ClubAudioEngine {
  readonly state: AudioReactiveState;

  private ctx: AudioContext | null = null;
  private initPromise: Promise<void> | null = null;

  // Master & routing nodes
  private drumBus: GainNode | null = null;
  private sidechainBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  // Spatialization & muffling nodes
  private muffleFilter: BiquadFilterNode | null = null;
  private muffleBassShelf: BiquadFilterNode | null = null;
  private musicPanner: StereoPannerNode | null = null;
  private musicSpatialGain: GainNode | null = null;

  // Ambience & SFX nodes
  private crowdFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private streetGain: GainNode | null = null;
  private trafficGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private masterGain: GainNode | null = null;

  // Reusable audio buffers & waveshaper curves (allocated once)
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private softClipCurve: Float32Array<ArrayBuffer> | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));

  // Sequencer state
  private schedulerTimer: number | null = null;
  private currentStep: number = INITIAL_STEP;
  private nextStepTime: number = 0;

  // Fallback / continuous beat tracking
  private fallbackStepFloat: number = INITIAL_STEP;
  private lastReportedBeat: number = -1;
  private isLiveGraphReady: boolean = false;

  // Smoothed acoustic parameters (for clean transitions without allocation)
  private smoothedCutoff: number = 220;
  private smoothedBass: number = 0;
  private smoothedMid: number = 0;
  private smoothedHigh: number = 0;
  private smoothedEnergy: number = 0;
  private intoxPhase: number = 0;

  constructor() {
    const initialTrack = TRACKS[0];
    this.state = {
      started: false,
      muted: false,
      volume: 0.78,
      trackIndex: 0,
      trackName: initialTrack.name,
      bpm: initialTrack.bpm,
      bass: 0,
      mid: 0,
      high: 0,
      energy: 0,
      beatPhase: 0,
      barPhase: 0,
      isBeat: false,
      isDrop: true,
      acousticZone: 'exterior',
    };
  }

  async start(): Promise<void> {
    if (this.isLiveGraphReady && this.ctx) {
      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          // Ignore autoplay/headless restrictions
        }
      }
      this.state.started = true;
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.initAudioGraph();
    await this.initPromise;
  }

  private async initAudioGraph(): Promise<void> {
    if (typeof window === 'undefined') {
      this.state.started = true;
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      this.state.started = true;
      return;
    }

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      // 1. Pre-generate procedural noise buffers, reverb IR, and saturation curve
      this.whiteNoiseBuffer = this.createNoiseBuffer(ctx, 2.0, 'white');
      this.pinkNoiseBuffer = this.createNoiseBuffer(ctx, 4.5, 'pink');
      const brownNoiseBuffer = this.createNoiseBuffer(ctx, 5.0, 'brown');
      const reverbIR = this.createClubReverbIR(ctx, 1.75);
      this.softClipCurve = this.createSoftClipCurve(1024, 1.65);

      // 2. Master output chain
      const masterBus = ctx.createGain();
      masterBus.gain.value = 1.0;

      const masterLimiter = ctx.createDynamicsCompressor();
      masterLimiter.threshold.value = -2.0;
      masterLimiter.knee.value = 3.0;
      masterLimiter.ratio.value = 12.0;
      masterLimiter.attack.value = 0.002;
      masterLimiter.release.value = 0.06;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.state.muted ? 0 : this.state.volume;
      this.masterGain = masterGain;

      masterBus.connect(masterLimiter);
      masterLimiter.connect(masterGain);
      masterGain.connect(ctx.destination);

      // 3. SFX bus (crisp, unmuffled)
      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.85;
      sfxBus.connect(masterBus);
      this.sfxBus = sfxBus;

      // 4. Music mix busses -> compressor -> pre-muffle tap
      const musicSumBus = ctx.createGain();
      musicSumBus.gain.value = 0.92;

      const drumBus = ctx.createGain();
      drumBus.gain.value = 1.0;
      drumBus.connect(musicSumBus);
      this.drumBus = drumBus;

      const sidechainBus = ctx.createGain();
      sidechainBus.gain.value = 1.0;
      sidechainBus.connect(musicSumBus);
      this.sidechainBus = sidechainBus;

      // Club Reverb Send Bus
      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.34;
      const reverbConvolver = ctx.createConvolver();
      reverbConvolver.buffer = reverbIR;
      const reverbHp = ctx.createBiquadFilter();
      reverbHp.type = 'highpass';
      reverbHp.frequency.value = 210;
      const reverbLp = ctx.createBiquadFilter();
      reverbLp.type = 'lowpass';
      reverbLp.frequency.value = 5200;
      const reverbWet = ctx.createGain();
      reverbWet.gain.value = 0.62;

      reverbSend.connect(reverbHp);
      reverbHp.connect(reverbConvolver);
      reverbConvolver.connect(reverbLp);
      reverbLp.connect(reverbWet);
      reverbWet.connect(musicSumBus);
      this.reverbSend = reverbSend;

      // Dotted-eighth Stereo Delay Send Bus
      const delaySend = ctx.createGain();
      delaySend.gain.value = 0.28;
      const delayNode = ctx.createDelay(2.0);
      delayNode.delayTime.value = (60 / this.state.bpm) * 0.75;
      const delayHp = ctx.createBiquadFilter();
      delayHp.type = 'highpass';
      delayHp.frequency.value = 280;
      const delayLp = ctx.createBiquadFilter();
      delayLp.type = 'lowpass';
      delayLp.frequency.value = 2400;
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = 0.36;
      const delayWet = ctx.createGain();
      delayWet.gain.value = 0.45;

      delaySend.connect(delayNode);
      delayNode.connect(delayHp);
      delayHp.connect(delayLp);
      delayLp.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayLp.connect(delayWet);
      delayWet.connect(musicSumBus);
      this.delaySend = delaySend;
      this.delayNode = delayNode;
      this.delayFeedback = delayFeedback;

      // Music glue compressor + club sub warmth
      const musicComp = ctx.createDynamicsCompressor();
      musicComp.threshold.value = -13.0;
      musicComp.knee.value = 12.0;
      musicComp.ratio.value = 4.2;
      musicComp.attack.value = 0.004;
      musicComp.release.value = 0.13;

      const clubWarmth = ctx.createBiquadFilter();
      clubWarmth.type = 'lowshelf';
      clubWarmth.frequency.value = 88;
      clubWarmth.gain.value = 2.6;

      const preMuffleTap = ctx.createGain();
      preMuffleTap.gain.value = 1.0;

      musicSumBus.connect(musicComp);
      musicComp.connect(clubWarmth);
      clubWarmth.connect(preMuffleTap);

      // 5. Pre-muffling AnalyserNode (drives lights & NPCs at full clarity everywhere)
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.68;
      preMuffleTap.connect(analyser);
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      // 6. Spatial & Acoustic Muffling Chain
      const muffleFilter = ctx.createBiquadFilter();
      muffleFilter.type = 'lowpass';
      muffleFilter.frequency.value = 220;
      muffleFilter.Q.value = 1.05;
      this.muffleFilter = muffleFilter;

      const muffleBassShelf = ctx.createBiquadFilter();
      muffleBassShelf.type = 'lowshelf';
      muffleBassShelf.frequency.value = 95;
      muffleBassShelf.gain.value = 4.0;
      this.muffleBassShelf = muffleBassShelf;

      const musicPanner = ctx.createStereoPanner();
      musicPanner.pan.value = 0;
      this.musicPanner = musicPanner;

      const musicSpatialGain = ctx.createGain();
      musicSpatialGain.gain.value = 0.25;
      this.musicSpatialGain = musicSpatialGain;

      preMuffleTap.connect(muffleFilter);
      muffleFilter.connect(muffleBassShelf);
      muffleBassShelf.connect(musicPanner);
      musicPanner.connect(musicSpatialGain);
      musicSpatialGain.connect(masterBus);

      // 7. Continuous Procedural Ambience: Interior Crowd Murmur
      const crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = this.pinkNoiseBuffer;
      crowdSrc.loop = true;

      const crowdBand = ctx.createBiquadFilter();
      crowdBand.type = 'bandpass';
      crowdBand.frequency.value = 640;
      crowdBand.Q.value = 0.72;

      const crowdLp = ctx.createBiquadFilter();
      crowdLp.type = 'lowpass';
      crowdLp.frequency.value = 1850;
      this.crowdFilter = crowdLp;

      // Subtle slow LFO modulating crowd room resonance
      const crowdLfo = ctx.createOscillator();
      crowdLfo.type = 'sine';
      crowdLfo.frequency.value = 0.23;
      const crowdLfoDepth = ctx.createGain();
      crowdLfoDepth.gain.value = 110;
      crowdLfo.connect(crowdLfoDepth);
      crowdLfoDepth.connect(crowdBand.frequency);

      const crowdGain = ctx.createGain();
      crowdGain.gain.value = 0.01;
      this.crowdGain = crowdGain;

      crowdSrc.connect(crowdBand);
      crowdBand.connect(crowdLp);
      crowdLp.connect(crowdGain);
      crowdGain.connect(masterBus);

      crowdSrc.start();
      crowdLfo.start();

      // 8. Continuous Procedural Ambience: Exterior Night Urban Wind & City Hum
      const streetSrc = ctx.createBufferSource();
      streetSrc.buffer = brownNoiseBuffer;
      streetSrc.loop = true;

      const streetLp = ctx.createBiquadFilter();
      streetLp.type = 'lowpass';
      streetLp.frequency.value = 260;
      streetLp.Q.value = 0.9;

      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.11;
      const windLfoDepth = ctx.createGain();
      windLfoDepth.gain.value = 105;
      windLfo.connect(windLfoDepth);
      windLfoDepth.connect(streetLp.frequency);

      // Subtle distant urban hum harmonic
      const cityHum = ctx.createOscillator();
      cityHum.type = 'sine';
      cityHum.frequency.value = 58;
      const cityHumGain = ctx.createGain();
      cityHumGain.gain.value = 0.045;

      const streetGain = ctx.createGain();
      streetGain.gain.value = 0.22;
      this.streetGain = streetGain;

      streetSrc.connect(streetLp);
      streetLp.connect(streetGain);
      cityHum.connect(cityHumGain);
      cityHumGain.connect(streetGain);
      streetGain.connect(masterBus);

      streetSrc.start();
      windLfo.start();
      cityHum.start();

      // 8b. Distant Boulevard Wet-Asphalt Traffic Soundscape (gliding car swells on wet street)
      const trafficSrc = ctx.createBufferSource();
      trafficSrc.buffer = this.pinkNoiseBuffer;
      trafficSrc.loop = true;

      const trafficBodyBp = ctx.createBiquadFilter();
      trafficBodyBp.type = 'bandpass';
      trafficBodyBp.frequency.value = 310;
      trafficBodyBp.Q.value = 0.65;

      const trafficTireBp = ctx.createBiquadFilter();
      trafficTireBp.type = 'bandpass';
      trafficTireBp.frequency.value = 1120;
      trafficTireBp.Q.value = 0.85;

      const tireMixGain = ctx.createGain();
      tireMixGain.gain.value = 0.28;

      // Dual slow out-of-phase LFOs emulate passing cars gliding down the wet boulevard
      const carSwellLfoA = ctx.createOscillator();
      carSwellLfoA.type = 'sine';
      carSwellLfoA.frequency.value = 0.125;
      const carFilterModA = ctx.createGain();
      carFilterModA.gain.value = 135;
      carSwellLfoA.connect(carFilterModA);
      carFilterModA.connect(trafficBodyBp.frequency);

      const carSwellLfoB = ctx.createOscillator();
      carSwellLfoB.type = 'sine';
      carSwellLfoB.frequency.value = 0.078;
      const carTireModB = ctx.createGain();
      carTireModB.gain.value = 340;
      carSwellLfoB.connect(carTireModB);
      carTireModB.connect(trafficTireBp.frequency);

      const trafficSwellVca = ctx.createGain();
      trafficSwellVca.gain.value = 0.65;
      const carGainMod = ctx.createGain();
      carGainMod.gain.value = 0.32;
      carSwellLfoA.connect(carGainMod);
      carGainMod.connect(trafficSwellVca.gain);

      const trafficGain = ctx.createGain();
      trafficGain.gain.value = 0.16;
      this.trafficGain = trafficGain;

      trafficSrc.connect(trafficBodyBp);
      trafficSrc.connect(trafficTireBp);
      trafficBodyBp.connect(trafficSwellVca);
      trafficTireBp.connect(tireMixGain);
      tireMixGain.connect(trafficSwellVca);
      trafficSwellVca.connect(trafficGain);
      trafficGain.connect(masterBus);

      trafficSrc.start(0, 1.3);
      carSwellLfoA.start();
      carSwellLfoB.start();

      // 9. Start accurate lookahead sequencer synced seamlessly to fallback clock
      this.currentStep = Math.floor(this.fallbackStepFloat) % TOTAL_STEPS;
      this.nextStepTime = ctx.currentTime + 0.05;
      this.isLiveGraphReady = true;
      this.state.started = true;

      if (this.schedulerTimer !== null) {
        window.clearInterval(this.schedulerTimer);
      }
      this.schedulerTimer = window.setInterval(() => this.runScheduler(), SCHEDULER_INTERVAL_MS);
    } catch {
      // Headless or blocked Web Audio fallback: keep silent beat clock running smoothly
      this.state.started = true;
    }
  }

  private ensureResumed(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute(): boolean {
    this.ensureResumed();
    this.state.muted = !this.state.muted;
    this.applyMasterGain();
    return this.state.muted;
  }

  setVolume(v: number): void {
    this.ensureResumed();
    this.state.volume = clamp01(v);
    this.applyMasterGain();
  }

  cycleTrack(): string {
    this.ensureResumed();
    const nextIndex = (this.state.trackIndex + 1) % TRACKS.length;
    const track = TRACKS[nextIndex];
    this.state.trackIndex = nextIndex;
    this.state.trackName = track.name;
    this.state.bpm = track.bpm;

    // Jump straight into the energetic drop of the new track for immediate DJ payoff
    this.currentStep = INITIAL_STEP;
    this.fallbackStepFloat = INITIAL_STEP;
    this.state.isDrop = true;

    if (this.ctx && this.delayNode) {
      const now = this.ctx.currentTime;
      const dottedEighth = (60 / track.bpm) * 0.75;
      this.delayNode.delayTime.setTargetAtTime(dottedEighth, now, 0.08);
      if (this.delayFeedback) {
        this.delayFeedback.gain.setTargetAtTime(
          track.style === 'techno' ? 0.44 : track.style === 'synthwave' ? 0.38 : 0.32,
          now,
          0.08
        );
      }
      this.playTrackSwitchWhoosh();
    }

    return track.name;
  }

  // ---- Interactive SFX ----

  playDoorSfx(opening: boolean): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. Metallic acoustic latch click
    const latchOsc = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(opening ? 1950 : 1400, now);
    latchOsc.frequency.exponentialRampToValueAtTime(opening ? 680 : 420, now + 0.032);
    latchGain.gain.setValueAtTime(0.001, now);
    latchGain.gain.linearRampToValueAtTime(0.22, now + 0.003);
    latchGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.042);
    latchOsc.connect(latchGain);
    latchGain.connect(bus);
    latchOsc.start(now);
    latchOsc.stop(now + 0.048);

    // 2. Heavy wooden/acoustic door body thud
    const thudDelay = opening ? 0.015 : 0.045;
    const thudStart = now + thudDelay;
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(opening ? 112 : 98, thudStart);
    thudOsc.frequency.exponentialRampToValueAtTime(opening ? 48 : 34, thudStart + 0.14);
    thudGain.gain.setValueAtTime(0.001, thudStart);
    thudGain.gain.linearRampToValueAtTime(opening ? 0.34 : 0.56, thudStart + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.0008, thudStart + (opening ? 0.16 : 0.22));
    thudOsc.connect(thudGain);
    thudGain.connect(bus);
    thudOsc.start(thudStart);
    thudOsc.stop(thudStart + 0.24);

    // 3. Air seal / heavy swing whoosh
    if (this.whiteNoiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(opening ? 240 : 480, now);
      bp.frequency.exponentialRampToValueAtTime(opening ? 580 : 160, now + 0.17);
      bp.Q.value = 1.4;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(opening ? 0.14 : 0.18, now + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(bus);
      noise.start(now, Math.random() * 0.5, 0.21);
    }
  }

  playDrinkSfx(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. Crisp ice-cube glass clinks (3 staggered metallic-crystalline strikes)
    const clinkTimes = [0.0, 0.068, 0.148];
    const baseFreqs = [2780, 3490, 4220];

    for (let i = 0; i < clinkTimes.length; i++) {
      const t = now + clinkTimes[i];
      const jitter = 0.96 + Math.random() * 0.08;
      const f1 = baseFreqs[i] * jitter;
      const f2 = f1 * 1.37;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(f1, t);
      osc2.frequency.setValueAtTime(f2, t);

      const amp = i === 1 ? 0.14 : 0.11;
      gain.gain.setValueAtTime(0.0008, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.0025);
      gain.gain.exponentialRampToValueAtTime(0.0006, t + 0.075);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(bus);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 0.085);
      osc2.stop(t + 0.085);
    }

    // 2. Refreshing cocktail pour & effervescent fizz
    if (this.whiteNoiseBuffer) {
      const fizz = ctx.createBufferSource();
      fizz.buffer = this.whiteNoiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400, now + 0.04);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(4800, now + 0.04);
      bp.frequency.exponentialRampToValueAtTime(7600, now + 0.42);
      bp.Q.value = 0.9;

      const fizzGain = ctx.createGain();
      fizzGain.gain.setValueAtTime(0.0008, now + 0.04);
      fizzGain.gain.linearRampToValueAtTime(0.11, now + 0.11);
      fizzGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.46);

      fizz.connect(hp);
      hp.connect(bp);
      bp.connect(fizzGain);
      fizzGain.connect(bus);
      fizz.start(now + 0.04, Math.random() * 0.6, 0.45);
    }
  }

  playUiSfx(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(810, now + 0.055);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playCameraFlashSfx(): void {
    this.ensureResumed();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. Paparazzi multi-shutter DSLR mechanical click-clack burst (3 rapid exposures)
    const shotOffsets = [0.0, 0.135, 0.285];
    for (let i = 0; i < shotOffsets.length; i++) {
      const jitter = i === 0 ? 0 : (Math.random() - 0.5) * 0.018;
      const t = now + shotOffsets[i] + jitter;
      const amp = i === 0 ? 1.0 : i === 1 ? 0.82 : 0.72;

      // Mirror-up click + curtain-close clack (~22ms apart)
      const parts = [0.0, 0.022];
      for (let p = 0; p < parts.length; p++) {
        const pt = t + parts[p];
        const clickOsc = ctx.createOscillator();
        const clickGain = ctx.createGain();
        clickOsc.type = 'triangle';
        clickOsc.frequency.setValueAtTime(p === 0 ? 1780 : 1320, pt);
        clickOsc.frequency.exponentialRampToValueAtTime(p === 0 ? 580 : 410, pt + 0.016);

        clickGain.gain.setValueAtTime(0.0008, pt);
        clickGain.gain.linearRampToValueAtTime(0.2 * amp, pt + 0.0018);
        clickGain.gain.exponentialRampToValueAtTime(0.0008, pt + 0.019);

        clickOsc.connect(clickGain);
        clickGain.connect(bus);
        clickOsc.start(pt);
        clickOsc.stop(pt + 0.024);

        if (this.whiteNoiseBuffer) {
          const nSrc = ctx.createBufferSource();
          nSrc.buffer = this.whiteNoiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(p === 0 ? 3400 : 4900, pt);
          bp.Q.value = 2.1;

          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.0008, pt);
          nGain.gain.linearRampToValueAtTime(0.24 * amp, pt + 0.002);
          nGain.gain.exponentialRampToValueAtTime(0.0008, pt + 0.017);

          nSrc.connect(bp);
          bp.connect(nGain);
          nGain.connect(bus);
          nSrc.start(pt, Math.random() * 0.9, 0.022);
        }
      }
    }

    // 2. Classic xenon camera flash capacitor discharge pop
    const flashTime = now + 0.007;
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(210, flashTime);
    popOsc.frequency.exponentialRampToValueAtTime(64, flashTime + 0.038);
    popGain.gain.setValueAtTime(0.0008, flashTime);
    popGain.gain.linearRampToValueAtTime(0.22, flashTime + 0.003);
    popGain.gain.exponentialRampToValueAtTime(0.0008, flashTime + 0.045);
    popOsc.connect(popGain);
    popGain.connect(bus);
    popOsc.start(flashTime);
    popOsc.stop(flashTime + 0.052);

    if (this.whiteNoiseBuffer) {
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = this.whiteNoiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2600, flashTime);
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.0008, flashTime);
      snapGain.gain.linearRampToValueAtTime(0.28, flashTime + 0.002);
      snapGain.gain.exponentialRampToValueAtTime(0.0008, flashTime + 0.036);
      snapSrc.connect(hp);
      hp.connect(snapGain);
      snapGain.connect(bus);
      snapSrc.start(flashTime, Math.random() * 0.7, 0.045);
    }

    // 3. Faint iconic xenon flash capacitor recharge whine
    const whineStart = now + 0.16;
    const whineDur = 0.86;
    const whineOsc = ctx.createOscillator();
    const whineGain = ctx.createGain();
    whineOsc.type = 'sine';
    whineOsc.frequency.setValueAtTime(1850, whineStart);
    whineOsc.frequency.exponentialRampToValueAtTime(6400, whineStart + whineDur);

    whineGain.gain.setValueAtTime(0.0005, whineStart);
    whineGain.gain.linearRampToValueAtTime(0.03, whineStart + 0.14);
    whineGain.gain.setValueAtTime(0.025, whineStart + whineDur * 0.65);
    whineGain.gain.exponentialRampToValueAtTime(0.0005, whineStart + whineDur);

    whineOsc.connect(whineGain);
    whineGain.connect(bus);
    whineOsc.start(whineStart);
    whineOsc.stop(whineStart + whineDur + 0.03);
  }

  playHypeCannonSfx(): void {
    this.ensureResumed();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. High-pressure CO2 cryo jet hiss (swept bandpass + icy high-frequency sizzle)
    if (this.whiteNoiseBuffer) {
      const jetDur = 1.65;
      const jetSrc = ctx.createBufferSource();
      jetSrc.buffer = this.whiteNoiseBuffer;
      jetSrc.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.05;
      bp.frequency.setValueAtTime(1150, now);
      bp.frequency.exponentialRampToValueAtTime(3850, now + 0.16);
      bp.frequency.exponentialRampToValueAtTime(1550, now + jetDur);

      const jetGain = ctx.createGain();
      jetGain.gain.setValueAtTime(0.001, now);
      jetGain.gain.linearRampToValueAtTime(0.46, now + 0.028);
      jetGain.gain.setValueAtTime(0.36, now + 0.72);
      jetGain.gain.exponentialRampToValueAtTime(0.0008, now + jetDur);

      jetSrc.connect(bp);
      bp.connect(jetGain);
      jetGain.connect(bus);
      if (this.reverbSend) jetGain.connect(this.reverbSend);
      jetSrc.start(now, Math.random() * 0.5);
      jetSrc.stop(now + jetDur + 0.04);

      // Frozen high-frequency cryo valve sizzle
      const hissSrc = ctx.createBufferSource();
      hissSrc.buffer = this.whiteNoiseBuffer;
      hissSrc.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4600, now);
      const hissGain = ctx.createGain();
      hissGain.gain.setValueAtTime(0.001, now);
      hissGain.gain.linearRampToValueAtTime(0.2, now + 0.022);
      hissGain.gain.setValueAtTime(0.14, now + 0.65);
      hissGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.45);

      hissSrc.connect(hp);
      hp.connect(hissGain);
      hissGain.connect(bus);
      hissSrc.start(now, Math.random() * 0.8);
      hissSrc.stop(now + 1.5);
    }

    // 2. Massive sub-bass drop impact boom
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(138, now);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.54);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.68, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.68);

    if (this.softClipCurve) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.softClipCurve;
      subOsc.connect(shaper);
      shaper.connect(subGain);
    } else {
      subOsc.connect(subGain);
    }
    subGain.connect(bus);
    subOsc.start(now);
    subOsc.stop(now + 0.72);

    // 3. Brief euphoric crowd cheer swell
    if (this.pinkNoiseBuffer) {
      const cheerStart = now + 0.08;
      const cheerDur = 2.05;
      const cheerSrc = ctx.createBufferSource();
      cheerSrc.buffer = this.pinkNoiseBuffer;
      cheerSrc.loop = true;

      // Dual vocal-formant filters for an authentic club crowd roar
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(760, cheerStart);
      f1.frequency.exponentialRampToValueAtTime(1180, cheerStart + 0.55);
      f1.frequency.exponentialRampToValueAtTime(840, cheerStart + cheerDur);
      f1.Q.value = 2.1;

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(1750, cheerStart);
      f2.frequency.exponentialRampToValueAtTime(2450, cheerStart + 0.52);
      f2.frequency.exponentialRampToValueAtTime(1650, cheerStart + cheerDur);
      f2.Q.value = 2.5;

      const cheerGain = ctx.createGain();
      cheerGain.gain.setValueAtTime(0.0008, cheerStart);
      cheerGain.gain.linearRampToValueAtTime(0.28, cheerStart + 0.45);
      cheerGain.gain.setValueAtTime(0.22, cheerStart + 0.95);
      cheerGain.gain.exponentialRampToValueAtTime(0.0008, cheerStart + cheerDur);

      cheerSrc.connect(f1);
      cheerSrc.connect(f2);
      f1.connect(cheerGain);
      f2.connect(cheerGain);
      cheerGain.connect(bus);
      if (this.reverbSend) cheerGain.connect(this.reverbSend);

      cheerSrc.start(cheerStart, Math.random() * 1.2);
      cheerSrc.stop(cheerStart + cheerDur + 0.05);
    }
  }

  playBouncerEscortSfx(): void {
    this.ensureResumed();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. Authoritative low bass impact / imposing bouncer step-in thud
    const impactOsc = ctx.createOscillator();
    impactOsc.type = 'sine';
    impactOsc.frequency.setValueAtTime(126, now);
    impactOsc.frequency.exponentialRampToValueAtTime(36, now + 0.26);

    const impactGain = ctx.createGain();
    impactGain.gain.setValueAtTime(0.001, now);
    impactGain.gain.linearRampToValueAtTime(0.62, now + 0.008);
    impactGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

    if (this.softClipCurve) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.softClipCurve;
      impactOsc.connect(shaper);
      shaper.connect(impactGain);
    } else {
      impactOsc.connect(impactGain);
    }
    impactGain.connect(bus);
    impactOsc.start(now);
    impactOsc.stop(now + 0.38);

    // Subtle chest-thump transient snap
    const snapOsc = ctx.createOscillator();
    snapOsc.type = 'triangle';
    snapOsc.frequency.setValueAtTime(360, now);
    snapOsc.frequency.exponentialRampToValueAtTime(105, now + 0.045);
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.001, now);
    snapGain.gain.linearRampToValueAtTime(0.24, now + 0.004);
    snapGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
    snapOsc.connect(snapGain);
    snapGain.connect(bus);
    snapOsc.start(now);
    snapOsc.stop(now + 0.065);

    // 2. Crisp security earpiece / walkie-talkie PTT chirp + tight radio squelch
    const chirpStart = now + 0.085;
    const chirpOsc = ctx.createOscillator();
    const chirpGain = ctx.createGain();
    chirpOsc.type = 'sine';
    chirpOsc.frequency.setValueAtTime(1480, chirpStart);
    chirpOsc.frequency.setValueAtTime(1980, chirpStart + 0.04);

    chirpGain.gain.setValueAtTime(0.0008, chirpStart);
    chirpGain.gain.linearRampToValueAtTime(0.13, chirpStart + 0.004);
    chirpGain.gain.setValueAtTime(0.13, chirpStart + 0.082);
    chirpGain.gain.exponentialRampToValueAtTime(0.0008, chirpStart + 0.098);

    chirpOsc.connect(chirpGain);
    chirpGain.connect(bus);
    chirpOsc.start(chirpStart);
    chirpOsc.stop(chirpStart + 0.11);

    if (this.whiteNoiseBuffer) {
      // Narrowband VHF radio static burst + tail squelch click
      const sqStart = chirpStart + 0.095;
      const sqDur = 0.22;
      const radioSrc = ctx.createBufferSource();
      radioSrc.buffer = this.whiteNoiseBuffer;

      const radioBp = ctx.createBiquadFilter();
      radioBp.type = 'bandpass';
      radioBp.frequency.setValueAtTime(2150, sqStart);
      radioBp.Q.value = 3.2;

      const radioGain = ctx.createGain();
      radioGain.gain.setValueAtTime(0.0008, sqStart);
      radioGain.gain.linearRampToValueAtTime(0.16, sqStart + 0.01);
      radioGain.gain.setValueAtTime(0.13, sqStart + sqDur - 0.025);
      radioGain.gain.exponentialRampToValueAtTime(0.0008, sqStart + sqDur);

      radioSrc.connect(radioBp);
      radioBp.connect(radioGain);
      radioGain.connect(bus);
      radioSrc.start(sqStart, Math.random() * 0.8, sqDur + 0.02);

      // Squelch release click
      const tailTime = sqStart + sqDur - 0.01;
      const tailOsc = ctx.createOscillator();
      const tailGain = ctx.createGain();
      tailOsc.type = 'triangle';
      tailOsc.frequency.setValueAtTime(1120, tailTime);
      tailOsc.frequency.exponentialRampToValueAtTime(620, tailTime + 0.018);
      tailGain.gain.setValueAtTime(0.0008, tailTime);
      tailGain.gain.linearRampToValueAtTime(0.1, tailTime + 0.002);
      tailGain.gain.exponentialRampToValueAtTime(0.0008, tailTime + 0.024);
      tailOsc.connect(tailGain);
      tailGain.connect(bus);
      tailOsc.start(tailTime);
      tailOsc.stop(tailTime + 0.03);
    }

    // 3. Heavy crash-bar push & acoustic exit door swing
    const doorStart = now + 0.36;
    const barOsc = ctx.createOscillator();
    const barGain = ctx.createGain();
    barOsc.type = 'triangle';
    barOsc.frequency.setValueAtTime(1620, doorStart);
    barOsc.frequency.exponentialRampToValueAtTime(480, doorStart + 0.036);
    barGain.gain.setValueAtTime(0.0008, doorStart);
    barGain.gain.linearRampToValueAtTime(0.22, doorStart + 0.003);
    barGain.gain.exponentialRampToValueAtTime(0.0008, doorStart + 0.045);
    barOsc.connect(barGain);
    barGain.connect(bus);
    barOsc.start(doorStart);
    barOsc.stop(doorStart + 0.055);

    const pushThudTime = doorStart + 0.045;
    const pushOsc = ctx.createOscillator();
    const pushGain = ctx.createGain();
    pushOsc.type = 'sine';
    pushOsc.frequency.setValueAtTime(102, pushThudTime);
    pushOsc.frequency.exponentialRampToValueAtTime(38, pushThudTime + 0.19);
    pushGain.gain.setValueAtTime(0.001, pushThudTime);
    pushGain.gain.linearRampToValueAtTime(0.46, pushThudTime + 0.009);
    pushGain.gain.exponentialRampToValueAtTime(0.0008, pushThudTime + 0.24);
    pushOsc.connect(pushGain);
    pushGain.connect(bus);
    pushOsc.start(pushThudTime);
    pushOsc.stop(pushThudTime + 0.27);

    if (this.whiteNoiseBuffer) {
      const whooshSrc = ctx.createBufferSource();
      whooshSrc.buffer = this.whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(210, doorStart + 0.02);
      bp.frequency.exponentialRampToValueAtTime(560, doorStart + 0.34);
      bp.Q.value = 1.3;

      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.0008, doorStart + 0.02);
      wGain.gain.linearRampToValueAtTime(0.18, doorStart + 0.1);
      wGain.gain.exponentialRampToValueAtTime(0.0008, doorStart + 0.38);

      whooshSrc.connect(bp);
      bp.connect(wGain);
      wGain.connect(bus);
      whooshSrc.start(doorStart + 0.02, Math.random() * 0.7, 0.4);
    }
  }

  playCoatCheckSfx(): void {
    this.ensureResumed();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. Crisp warm brass coat-check / hotel desk bell ding (inharmonic brass partials)
    const partials = [
      { freq: 1760, amp: 0.18, decay: 0.92 },
      { freq: 3535, amp: 0.11, decay: 0.52 },
      { freq: 5310, amp: 0.06, decay: 0.26 },
      { freq: 7180, amp: 0.032, decay: 0.13 },
    ];
    for (let i = 0; i < partials.length; i++) {
      const p = partials[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);

      gain.gain.setValueAtTime(0.0006, now);
      gain.gain.linearRampToValueAtTime(p.amp, now + 0.0025);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + p.decay);

      osc.connect(gain);
      gain.connect(bus);
      if (this.reverbSend && i < 2) gain.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }

    // Tiny brass hammer tap transient
    const striker = ctx.createOscillator();
    const strikerGain = ctx.createGain();
    striker.type = 'triangle';
    striker.frequency.setValueAtTime(4400, now);
    striker.frequency.exponentialRampToValueAtTime(1900, now + 0.01);
    strikerGain.gain.setValueAtTime(0.0006, now);
    strikerGain.gain.linearRampToValueAtTime(0.11, now + 0.0015);
    strikerGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.014);
    striker.connect(strikerGain);
    strikerGain.connect(bus);
    striker.start(now);
    striker.stop(now + 0.018);

    // 2. Subtle fabric coat rustle & chrome hanger rod slide
    const slideStart = now + 0.14;
    if (this.pinkNoiseBuffer) {
      const clothSrc = ctx.createBufferSource();
      clothSrc.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, slideStart);
      bp.frequency.exponentialRampToValueAtTime(920, slideStart + 0.24);
      bp.Q.value = 1.2;

      const clothGain = ctx.createGain();
      clothGain.gain.setValueAtTime(0.0006, slideStart);
      clothGain.gain.linearRampToValueAtTime(0.09, slideStart + 0.05);
      clothGain.gain.exponentialRampToValueAtTime(0.0006, slideStart + 0.27);

      clothSrc.connect(bp);
      bp.connect(clothGain);
      clothGain.connect(bus);
      clothSrc.start(slideStart, Math.random() * 1.4, 0.3);
    }

    const railOsc = ctx.createOscillator();
    const railGain = ctx.createGain();
    railOsc.type = 'sine';
    railOsc.frequency.setValueAtTime(3180, slideStart + 0.02);
    railOsc.frequency.exponentialRampToValueAtTime(2620, slideStart + 0.13);
    railGain.gain.setValueAtTime(0.0005, slideStart + 0.02);
    railGain.gain.linearRampToValueAtTime(0.042, slideStart + 0.035);
    railGain.gain.exponentialRampToValueAtTime(0.0005, slideStart + 0.14);
    railOsc.connect(railGain);
    railGain.connect(bus);
    railOsc.start(slideStart + 0.02);
    railOsc.stop(slideStart + 0.16);
  }

  playCarHornSfx(): void {
    this.ensureResumed();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // Authentic brief distant city night cab double-honk (F#4 370Hz + A#4 466.16Hz)
    const honks = [
      { start: 0.0, dur: 0.125, amp: 0.12 },
      { start: 0.185, dur: 0.205, amp: 0.135 },
    ];
    const hornFreqs = [369.99, 466.16]; // F#4 + A#4 classic dual-tone cab horn

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1040, now);
    bp.Q.value = 1.35;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2050, now);

    bp.connect(lp);
    lp.connect(bus);
    if (this.reverbSend) lp.connect(this.reverbSend);

    for (let h = 0; h < honks.length; h++) {
      const { start, dur, amp } = honks[h];
      const t0 = now + start;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0006, t0);
      env.gain.linearRampToValueAtTime(amp, t0 + 0.014);
      env.gain.setValueAtTime(amp * 0.92, t0 + dur - 0.022);
      env.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
      env.connect(bp);

      for (let f = 0; f < hornFreqs.length; f++) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(hornFreqs[f], t0);
        osc.detune.setValueAtTime(f === 0 ? -4 : 5, t0);
        osc.connect(env);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      }
    }
  }

  playLightingSwitchSfx(): void {
    this.ensureResumed();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. Crisp DMX console tactile switch click
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(2450, now);
    clickOsc.frequency.exponentialRampToValueAtTime(880, now + 0.017);
    clickGain.gain.setValueAtTime(0.0008, now);
    clickGain.gain.linearRampToValueAtTime(0.2, now + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.022);
    clickOsc.connect(clickGain);
    clickGain.connect(bus);
    clickOsc.start(now);
    clickOsc.stop(now + 0.028);

    if (this.whiteNoiseBuffer) {
      const snap = ctx.createBufferSource();
      snap.buffer = this.whiteNoiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4200, now);
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.0008, now);
      sGain.gain.linearRampToValueAtTime(0.14, now + 0.0015);
      sGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.014);
      snap.connect(hp);
      hp.connect(sGain);
      sGain.connect(bus);
      snap.start(now, Math.random() * 0.8, 0.02);
    }

    // 2. Brief futuristic DMX synth power-up sweep
    const sweepStart = now + 0.014;
    const sweepDur = 0.22;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, sweepStart);
    bp.frequency.exponentialRampToValueAtTime(3600, sweepStart + sweepDur);
    bp.Q.value = 1.9;

    const sweepGain = ctx.createGain();
    sweepGain.gain.setValueAtTime(0.0008, sweepStart);
    sweepGain.gain.linearRampToValueAtTime(0.11, sweepStart + 0.032);
    sweepGain.gain.exponentialRampToValueAtTime(0.0006, sweepStart + sweepDur);

    bp.connect(sweepGain);
    sweepGain.connect(bus);
    if (this.delaySend) sweepGain.connect(this.delaySend);
    if (this.reverbSend) sweepGain.connect(this.reverbSend);

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(440, sweepStart);
    oscA.frequency.exponentialRampToValueAtTime(880, sweepStart + sweepDur);

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(660, sweepStart);
    oscB.frequency.exponentialRampToValueAtTime(1320, sweepStart + sweepDur);

    oscA.connect(bp);
    oscB.connect(bp);
    oscA.start(sweepStart);
    oscB.start(sweepStart);
    oscA.stop(sweepStart + sweepDur + 0.02);
    oscB.stop(sweepStart + sweepDur + 0.02);
  }

  playSfx(sfx: 'water' | 'dryer' | 'arcade' | 'scratch' | 'romance' | 'whistle'): void {
    this.ensureResumed();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;

    switch (sfx) {
      case 'water':
        this.playWaterSplashSfx(ctx, bus);
        break;
      case 'dryer':
        this.playHandDryerSfx(ctx, bus);
        break;
      case 'arcade':
        this.playArcadeChimeSfx(ctx, bus);
        break;
      case 'scratch':
        this.playVinylScratchSfx(ctx, bus);
        break;
      case 'romance':
        this.playRomanceChordSfx(ctx, bus);
        break;
      case 'whistle':
        this.playSecurityWhistleSfx(ctx, bus);
        break;
    }
  }

  private playWaterSplashSfx(ctx: AudioContext, bus: GainNode): void {
    const now = ctx.currentTime;

    // 1. Refreshing running water & face-splash stream
    if (this.pinkNoiseBuffer) {
      const dur = 0.92;
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;

      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.setValueAtTime(920, now);
      bp1.frequency.exponentialRampToValueAtTime(1650, now + 0.24);
      bp1.frequency.exponentialRampToValueAtTime(1080, now + dur);
      bp1.Q.value = 1.6;

      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.setValueAtTime(2400, now);
      bp2.frequency.exponentialRampToValueAtTime(3600, now + 0.2);
      bp2.frequency.exponentialRampToValueAtTime(2100, now + dur);
      bp2.Q.value = 2.0;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0008, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.045);
      gain.gain.setValueAtTime(0.18, now + 0.34);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      src.connect(bp1);
      src.connect(bp2);
      bp1.connect(gain);
      bp2.connect(gain);
      gain.connect(bus);
      src.start(now, Math.random() * 1.5, dur + 0.04);
    }

    // 2. Crisp rising water-droplet blips
    const drops = [
      { t: 0.06, f0: 660, f1: 1320 },
      { t: 0.19, f0: 840, f1: 1680 },
      { t: 0.36, f0: 760, f1: 1520 },
    ];
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const t = now + d.t;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(d.f0, t);
      osc.frequency.exponentialRampToValueAtTime(d.f1, t + 0.036);
      g.gain.setValueAtTime(0.0006, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.042);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  }

  private playHandDryerSfx(ctx: AudioContext, bus: GainNode): void {
    const now = ctx.currentTime;
    const dur = 1.42;

    // 1. Warm commercial turbine motor spin-up / hum / spin-down
    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(140, now);
    motor.frequency.exponentialRampToValueAtTime(285, now + 0.2);
    motor.frequency.setValueAtTime(282, now + 1.05);
    motor.frequency.exponentialRampToValueAtTime(110, now + dur);

    const motorLp = ctx.createBiquadFilter();
    motorLp.type = 'lowpass';
    motorLp.frequency.setValueAtTime(640, now);

    const motorGain = ctx.createGain();
    motorGain.gain.setValueAtTime(0.0008, now);
    motorGain.gain.linearRampToValueAtTime(0.085, now + 0.18);
    motorGain.gain.setValueAtTime(0.08, now + 1.05);
    motorGain.gain.exponentialRampToValueAtTime(0.0006, now + dur);

    motor.connect(motorLp);
    motorLp.connect(motorGain);
    motorGain.connect(bus);
    motor.start(now);
    motor.stop(now + dur + 0.04);

    // 2. High-velocity warm jet-air fan roar
    if (this.whiteNoiseBuffer) {
      const airSrc = ctx.createBufferSource();
      airSrc.buffer = this.whiteNoiseBuffer;
      airSrc.loop = true;

      const bpLow = ctx.createBiquadFilter();
      bpLow.type = 'bandpass';
      bpLow.frequency.setValueAtTime(420, now);
      bpLow.frequency.exponentialRampToValueAtTime(840, now + 0.22);
      bpLow.frequency.setValueAtTime(820, now + 1.05);
      bpLow.frequency.exponentialRampToValueAtTime(340, now + dur);
      bpLow.Q.value = 0.85;

      const bpAir = ctx.createBiquadFilter();
      bpAir.type = 'bandpass';
      bpAir.frequency.setValueAtTime(1400, now);
      bpAir.frequency.exponentialRampToValueAtTime(2450, now + 0.22);
      bpAir.frequency.exponentialRampToValueAtTime(1100, now + dur);
      bpAir.Q.value = 1.1;

      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.0008, now);
      airGain.gain.linearRampToValueAtTime(0.24, now + 0.18);
      airGain.gain.setValueAtTime(0.22, now + 1.05);
      airGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      airSrc.connect(bpLow);
      airSrc.connect(bpAir);
      bpLow.connect(airGain);
      bpAir.connect(airGain);
      airGain.connect(bus);
      airSrc.start(now, Math.random() * 0.6);
      airSrc.stop(now + dur + 0.04);
    }
  }

  private playArcadeChimeSfx(ctx: AudioContext, bus: GainNode): void {
    const now = ctx.currentTime;
    // Crisp 8-bit retro synth arpeggio chime (C5, E5, G5, B5, C6)
    const notes = [72, 76, 79, 83, 84];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4600, now);
    lp.connect(bus);
    if (this.delaySend) lp.connect(this.delaySend);

    for (let i = 0; i < notes.length; i++) {
      const t = now + i * 0.056;
      const isLast = i === notes.length - 1;
      const dur = isLast ? 0.22 : 0.07;

      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(midiToHz(notes[i]), t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(isLast ? 0.12 : 0.095, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0006, t + dur);

      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  private playVinylScratchSfx(ctx: AudioContext, bus: GainNode): void {
    const now = ctx.currentTime;

    // Authentic turntable baby-scratch ("wikka-wikka" forward-back pitch sweeps)
    const strokes = [
      { t: 0.0, dur: 0.135, fStart: 185, fPeak: 960, fEnd: 210 },
      { t: 0.155, dur: 0.135, fStart: 205, fPeak: 1180, fEnd: 175 },
      { t: 0.31, dur: 0.17, fStart: 190, fPeak: 780, fEnd: 310 },
    ];

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, now);
    bp.Q.value = 2.4;
    bp.connect(bus);
    if (this.reverbSend) bp.connect(this.reverbSend);

    for (let i = 0; i < strokes.length; i++) {
      const s = strokes[i];
      const t0 = now + s.t;
      const tMid = t0 + s.dur * 0.45;
      const tEnd = t0 + s.dur;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(s.fPeak, tMid);
      osc.frequency.exponentialRampToValueAtTime(s.fEnd, tEnd);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.012);
      g.gain.setValueAtTime(0.2, tEnd - 0.022);
      g.gain.exponentialRampToValueAtTime(0.0006, tEnd);

      osc.connect(g);
      g.connect(bp);
      osc.start(t0);
      osc.stop(tEnd + 0.015);

      // Subtle vinyl needle friction texture
      if (this.whiteNoiseBuffer) {
        const hiss = ctx.createBufferSource();
        hiss.buffer = this.whiteNoiseBuffer;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0006, t0);
        nGain.gain.linearRampToValueAtTime(0.075, tMid);
        nGain.gain.exponentialRampToValueAtTime(0.0006, tEnd);
        hiss.connect(nGain);
        nGain.connect(bp);
        hiss.start(t0, Math.random() * 0.8, s.dur + 0.015);
      }
    }
  }

  private playRomanceChordSfx(ctx: AudioContext, bus: GainNode): void {
    const now = ctx.currentTime;
    // Dreamy warm shimmering harp/bell Fmaj9 chord swell (F4, A4, C5, E5, G5, C6)
    const notes = [65, 69, 72, 76, 79, 84];

    for (let i = 0; i < notes.length; i++) {
      const t = now + i * 0.072;
      const f = midiToHz(notes[i]);
      const dur = 0.95 + i * 0.07;

      const oscMain = ctx.createOscillator();
      oscMain.type = 'triangle';
      oscMain.frequency.setValueAtTime(f, t);

      const oscShimmer = ctx.createOscillator();
      oscShimmer.type = 'sine';
      oscShimmer.frequency.setValueAtTime(f * 2, t);

      const shimmerGain = ctx.createGain();
      shimmerGain.gain.value = 0.28;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0006, t);
      env.gain.linearRampToValueAtTime(0.095, t + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0005, t + dur);

      oscMain.connect(env);
      oscShimmer.connect(shimmerGain);
      shimmerGain.connect(env);
      env.connect(bus);
      if (this.reverbSend) env.connect(this.reverbSend);
      if (this.delaySend) env.connect(this.delaySend);

      oscMain.start(t);
      oscShimmer.start(t);
      oscMain.stop(t + dur + 0.03);
      oscShimmer.stop(t + dur + 0.03);
    }
  }

  private playSecurityWhistleSfx(ctx: AudioContext, bus: GainNode): void {
    const now = ctx.currentTime;

    // 1. Authoritative security double-whistle trill (2780 Hz + 34 Hz pea-flutter FM)
    const blasts = [
      { start: 0.0, dur: 0.21 },
      { start: 0.27, dur: 0.34 },
    ];
    for (let i = 0; i < blasts.length; i++) {
      const t0 = now + blasts[i].start;
      const dur = blasts[i].dur;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2760, t0);
      osc.frequency.linearRampToValueAtTime(2840, t0 + dur * 0.6);

      // Pea-whistle trill LFO
      const trill = ctx.createOscillator();
      trill.type = 'sine';
      trill.frequency.setValueAtTime(34, t0);
      const trillDepth = ctx.createGain();
      trillDepth.gain.value = 115;
      trill.connect(trillDepth);
      trillDepth.connect(osc.frequency);

      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.0006, t0);
      wGain.gain.linearRampToValueAtTime(0.16, t0 + 0.012);
      wGain.gain.setValueAtTime(0.15, t0 + dur - 0.025);
      wGain.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);

      osc.connect(wGain);
      wGain.connect(bus);
      if (this.reverbSend) wGain.connect(this.reverbSend);

      osc.start(t0);
      trill.start(t0);
      osc.stop(t0 + dur + 0.02);
      trill.stop(t0 + dur + 0.02);

      // Breathy whistle air hiss
      if (this.whiteNoiseBuffer) {
        const air = ctx.createBufferSource();
        air.buffer = this.whiteNoiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2800, t0);
        bp.Q.value = 4.5;
        const aGain = ctx.createGain();
        aGain.gain.setValueAtTime(0.0006, t0);
        aGain.gain.linearRampToValueAtTime(0.08, t0 + 0.015);
        aGain.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
        air.connect(bp);
        bp.connect(aGain);
        aGain.connect(bus);
        air.start(t0, Math.random() * 0.8, dur + 0.02);
      }
    }

    // 2. Brief brawl scuffle thud + crowd gasp/commotion swell
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(112, now + 0.02);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now + 0.02);
    thudGain.gain.linearRampToValueAtTime(0.32, now + 0.03);
    thudGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    thud.connect(thudGain);
    thudGain.connect(bus);
    thud.start(now + 0.02);
    thud.stop(now + 0.21);

    if (this.pinkNoiseBuffer) {
      const gaspStart = now + 0.1;
      const gaspDur = 0.78;
      const gaspSrc = ctx.createBufferSource();
      gaspSrc.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1050, gaspStart);
      bp.frequency.exponentialRampToValueAtTime(1750, gaspStart + 0.25);
      bp.frequency.exponentialRampToValueAtTime(920, gaspStart + gaspDur);
      bp.Q.value = 1.9;

      const gGain = ctx.createGain();
      gGain.gain.setValueAtTime(0.0008, gaspStart);
      gGain.gain.linearRampToValueAtTime(0.18, gaspStart + 0.16);
      gGain.gain.exponentialRampToValueAtTime(0.0008, gaspStart + gaspDur);

      gaspSrc.connect(bp);
      bp.connect(gGain);
      gGain.connect(bus);
      if (this.reverbSend) gGain.connect(this.reverbSend);
      gaspSrc.start(gaspStart, Math.random() * 1.4, gaspDur + 0.03);
    }
  }

  private playTrackSwitchWhoosh(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(2800, now + 0.24);
    bp.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(bus);
    src.start(now, 0.2, 0.3);
  }

  // ---- Per-Frame Real-Time Update (Zero Heap Allocations) ----

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    exteriorDoorOpenness: number,
    vestibuleDoorOpenness: number,
    backstageDoorOpenness: number = 0,
    restroomsDoorOpenness: number = 0,
    intoxication: number = 0
  ): AudioReactiveState {
    const safeDt = dt > 0 && dt < 0.25 ? dt : 0.016;
    this.intoxPhase += safeDt;
    const track = TRACKS[this.state.trackIndex];
    const stepDuration = 60 / track.bpm / 4;

    // 1. Acoustic zone classification
    const px = playerPos.x;
    const py = playerPos.y;
    const pz = playerPos.z;
    const zone: AudioReactiveState['acousticZone'] =
      px < -14.0
        ? pz > -7.0
          ? 'arcade'
          : 'backrooms'
        : px > 14.0
          ? pz > -7.0
            ? 'ruby'
            : 'backrooms'
          : pz > 10.0
            ? 'exterior'
            : pz > 6.0
              ? 'vestibule'
              : py > 3.2 || (py > 2.2 && pz >= -7.6)
                ? 'mezzanine'
                : 'interior';
    this.state.acousticZone = zone;

    // 2. Accurate musical beat & bar phase clock
    const ctx = this.ctx;
    const liveRunning = this.isLiveGraphReady && ctx !== null && ctx.state === 'running';

    let stepFloat: number;
    if (liveRunning && ctx) {
      // Exact continuous step position derived from scheduled Web Audio clock
      const rawStep = this.currentStep - (this.nextStepTime - ctx.currentTime) / stepDuration;
      stepFloat = ((rawStep % TOTAL_STEPS) + TOTAL_STEPS) % TOTAL_STEPS;
      this.fallbackStepFloat = stepFloat;
    } else {
      // Silent fallback clock so lights, dance floor & NPCs groove even on title screen
      this.fallbackStepFloat = (this.fallbackStepFloat + safeDt / stepDuration) % TOTAL_STEPS;
      stepFloat = this.fallbackStepFloat;
    }

    const beatFloat = stepFloat * 0.25;
    const barFloat = stepFloat * 0.0625;
    const currentBeatIdx = Math.floor(beatFloat);
    const currentBarIdx = Math.floor(barFloat) % TOTAL_BARS;

    this.state.beatPhase = beatFloat - currentBeatIdx;
    this.state.barPhase = barFloat - Math.floor(barFloat);
    this.state.isBeat = currentBeatIdx !== this.lastReportedBeat;
    this.lastReportedBeat = currentBeatIdx;
    this.state.isDrop = currentBarIdx >= DROP_START_BAR;

    // 3. Real-time spectrum analysis (pre-muffle tap) + rhythmic transient blend
    const isBreakdown = currentBarIdx === 4 || currentBarIdx === 5;
    const isBuildup = currentBarIdx === 6 || currentBarIdx === 7;
    const beatP = this.state.beatPhase;

    // Procedural groove envelope (keeps reactivity lively pre-start or in headless renderers)
    const kickEnv = isBreakdown
      ? Math.pow(1 - beatP, 4.0) * 0.35
      : Math.pow(1 - beatP, 3.2) * (this.state.isDrop ? 0.96 : 0.78);
    const offbeatPhase = (beatP + 0.5) % 1;
    const hatEnv = Math.pow(1 - offbeatPhase, 4.0) * (this.state.isDrop ? 0.72 : 0.45);
    const buildupBoost = isBuildup ? (currentBarIdx - 6 + this.state.barPhase) * 0.5 : 0;

    let rawBass = kickEnv;
    let rawMid = 0.28 + 0.35 * Math.sin(this.state.barPhase * Math.PI * 2) * 0.5 + buildupBoost * 0.45;
    let rawHigh = hatEnv + buildupBoost * 0.42;

    if (liveRunning && ctx && this.analyser) {
      this.analyser.getByteFrequencyData(this.freqData);
      const binCount = this.freqData.length;
      const nyquist = ctx.sampleRate * 0.5;
      const hzPerBin = nyquist / binCount;

      const bassStart = Math.max(1, Math.floor(28 / hzPerBin));
      const bassEnd = Math.min(binCount - 1, Math.ceil(175 / hzPerBin));
      const midEnd = Math.min(binCount - 1, Math.ceil(2100 / hzPerBin));
      const highEnd = Math.min(binCount - 1, Math.ceil(11500 / hzPerBin));

      let bSum = 0;
      let bPeak = 0;
      for (let i = bassStart; i <= bassEnd; i++) {
        const v = this.freqData[i];
        bSum += v;
        if (v > bPeak) bPeak = v;
      }
      const bCount = Math.max(1, bassEnd - bassStart + 1);
      const fftBass = clamp01(((bSum / bCount) * 0.55 + bPeak * 0.45) / 215);

      let mSum = 0;
      for (let i = bassEnd + 1; i <= midEnd; i++) {
        mSum += this.freqData[i];
      }
      const mCount = Math.max(1, midEnd - bassEnd);
      const fftMid = clamp01((mSum / mCount) / 145);

      let hSum = 0;
      for (let i = midEnd + 1; i <= highEnd; i++) {
        hSum += this.freqData[i];
      }
      const hCount = Math.max(1, highEnd - midEnd);
      const fftHigh = clamp01((hSum / hCount) / 98);

      // If FFT has real signal, weight it heavily while keeping crisp beat sync
      if (fftBass + fftMid + fftHigh > 0.02) {
        rawBass = clamp01(fftBass * 0.78 + kickEnv * 0.25);
        rawMid = clamp01(fftMid * 0.85 + rawMid * 0.15);
        rawHigh = clamp01(fftHigh * 0.82 + hatEnv * 0.2);
      }
    }

    // Fast attack, smooth musical release
    const attackAlpha = 1 - Math.exp(-safeDt * 28);
    const releaseAlpha = 1 - Math.exp(-safeDt * 8.0);

    this.smoothedBass += (rawBass - this.smoothedBass) * (rawBass > this.smoothedBass ? attackAlpha : releaseAlpha);
    this.smoothedMid += (rawMid - this.smoothedMid) * (rawMid > this.smoothedMid ? attackAlpha : releaseAlpha);
    this.smoothedHigh += (rawHigh - this.smoothedHigh) * (rawHigh > this.smoothedHigh ? attackAlpha : releaseAlpha);

    const rawEnergy = clamp01(
      this.smoothedBass * 0.48 +
      this.smoothedMid * 0.32 +
      this.smoothedHigh * 0.2 +
      (this.state.isDrop ? 0.08 : 0)
    );
    this.smoothedEnergy += (rawEnergy - this.smoothedEnergy) * (1 - Math.exp(-safeDt * 12));

    this.state.bass = clamp01(this.smoothedBass);
    this.state.mid = clamp01(this.smoothedMid);
    this.state.high = clamp01(this.smoothedHigh);
    this.state.energy = clamp01(this.smoothedEnergy);

    // 4. Spatial Acoustics, Door Muffling, Stereo Panning & Intoxication Modulation
    this.updateSpatialAcoustics(
      safeDt,
      playerPos,
      playerForward,
      clamp01(exteriorDoorOpenness),
      clamp01(vestibuleDoorOpenness),
      clamp01(backstageDoorOpenness),
      clamp01(restroomsDoorOpenness),
      clamp01(intoxication),
      zone
    );

    return this.state;
  }

  private updateSpatialAcoustics(
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    extOpen: number,
    vestOpen: number,
    backstageOpen: number,
    restroomsOpen: number,
    intoxication: number,
    zone: AudioReactiveState['acousticZone']
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.muffleFilter || !this.muffleBassShelf || !this.musicSpatialGain || !this.musicPanner) {
      return;
    }

    // Distance to DJ speaker midpoint (0, 2, -10.5)
    const dxDj = DJ_SPEAKER_X - playerPos.x;
    const dyDj = DJ_SPEAKER_Y - playerPos.y;
    const dzDj = DJ_SPEAKER_Z - playerPos.z;
    const distDj = Math.sqrt(dxDj * dxDj + dyDj * dyDj + dzDj * dzDj);

    let targetCutoff = 18000;
    let targetQ = 0.72;
    let targetBassBoostDb = 0;
    let targetMusicGain = 0.9;
    let targetCrowdGain = 0.0;
    let targetCrowdCutoff = 1850;
    let targetStreetGain = 0.0;
    let targetTrafficGain = 0.0;
    let baseReverbSend = 0.34;

    // Effective directional sound origin depends on zone (doorway when outside/vestibule, speakers inside)
    let srcX = DJ_SPEAKER_X;
    let srcZ = DJ_SPEAKER_Z;

    if (zone === 'exterior') {
      srcX = EXTERIOR_DOOR_X;
      srcZ = EXTERIOR_DOOR_Z;

      const doorDx = playerPos.x - EXTERIOR_DOOR_X;
      const doorDz = Math.max(0, playerPos.z - EXTERIOR_DOOR_Z);
      const doorDist = Math.sqrt(doorDx * doorDx + doorDz * doorDz);
      const nearDoor = Math.exp(-doorDist * 0.115); // 1.0 right at entrance, ~0.27 at spawn z=21.5

      // Closed exterior door: heavy muffled bass thump (~210 Hz)
      const closedCutoff = 185 + 45 * nearDoor;
      // Opening exterior door spills club audio onto the wet street (~750 Hz, or higher if vestibule door also open)
      const openCutoff = lerp(760, 3400, vestOpen) * (0.55 + 0.45 * nearDoor);
      targetCutoff = expLerp(closedCutoff, Math.max(closedCutoff, openCutoff), extOpen);

      targetQ = lerp(1.18, 0.85, extOpen);
      targetBassBoostDb = lerp(4.8, 1.8, extOpen);

      const closedGain = 0.14 + 0.22 * nearDoor;
      const openGain = 0.24 + (0.34 + 0.14 * vestOpen) * nearDoor;
      targetMusicGain = lerp(closedGain, openGain, extOpen);

      targetCrowdGain = 0.01 + 0.055 * extOpen * nearDoor;
      targetCrowdCutoff = lerp(420, 1200, extOpen);
      targetStreetGain = 0.22;
      // Richer wet-boulevard traffic swell as player approaches the 2-lane avenue
      const streetProximity = clamp01((playerPos.z - 11.5) / 10.5);
      targetTrafficGain = lerp(0.14, 0.26, streetProximity);
    } else if (zone === 'vestibule') {
      srcX = VESTIBULE_DOOR_X;
      srcZ = VESTIBULE_DOOR_Z;

      // Medium-muffled soundlock (~600 Hz when interior door closed -> ~9500 Hz when interior door opens)
      targetCutoff = expLerp(600, 9600, vestOpen);
      targetQ = lerp(0.95, 0.72, vestOpen);
      targetBassBoostDb = lerp(2.8, 0.4, vestOpen);
      targetMusicGain = lerp(0.44, 0.82, vestOpen);

      targetCrowdGain = lerp(0.055, 0.17, vestOpen);
      targetCrowdCutoff = expLerp(680, 1750, vestOpen);
      // Night wind & distant avenue traffic leak into vestibule when exterior door is open
      targetStreetGain = 0.04 + 0.13 * extOpen;
      targetTrafficGain = 0.02 + 0.09 * extOpen;
    } else if (zone === 'backrooms') {
      // Backstage Green Room (east, x > 14) or Neon Club Restrooms (west, x < -14)
      const inBackstage = playerPos.x > 14.0;
      srcX = inBackstage ? BACKSTAGE_DOOR_X : RESTROOMS_DOOR_X;
      srcZ = inBackstage ? BACKSTAGE_DOOR_Z : RESTROOMS_DOOR_Z;
      const doorOpen = inBackstage ? backstageOpen : restroomsOpen;

      const roomDx = playerPos.x - srcX;
      const roomDz = playerPos.z - srcZ;
      const roomDist = Math.sqrt(roomDx * roomDx + roomDz * roomDz);
      const nearDoor = Math.exp(-roomDist * 0.14);

      // Warm acoustic partition muffling (~460 Hz closed -> ~3600 Hz when door opens!)
      const closedCutoff = 410 + 95 * nearDoor;
      const openCutoff = 3650 * (0.68 + 0.32 * nearDoor);
      targetCutoff = expLerp(closedCutoff, Math.max(closedCutoff, openCutoff), doorOpen);
      targetQ = lerp(1.02, 0.76, doorOpen);
      targetBassBoostDb = lerp(3.4, 0.8, doorOpen);
      targetMusicGain = lerp(0.3 + 0.14 * nearDoor, 0.56 + 0.22 * nearDoor, doorOpen);

      targetCrowdGain = lerp(0.035, 0.11 * (0.55 + 0.45 * nearDoor), doorOpen);
      targetCrowdCutoff = expLerp(520, 1450, doorOpen);
      targetStreetGain = 0.0;
      targetTrafficGain = 0.0;
    } else if (zone === 'arcade') {
      // Neon Arcade & Chill Lounge (west, x < -14, z > -7): warm cozy chill-lounge acoustics
      srcX = ARCADE_DOOR_X;
      srcZ = ARCADE_DOOR_Z;

      const arcDx = playerPos.x - ARCADE_DOOR_X;
      const arcDz = playerPos.z - ARCADE_DOOR_Z;
      const arcDist = Math.sqrt(arcDx * arcDx + arcDz * arcDz);
      const nearArcadeDoor = Math.exp(-arcDist * 0.11);

      targetCutoff = lerp(2550, 3250, nearArcadeDoor); // ~2800 Hz cozy warm lounge filter
      targetQ = 0.72;
      targetBassBoostDb = 1.6;
      targetMusicGain = lerp(0.5, 0.64, nearArcadeDoor);
      baseReverbSend = 0.28;

      targetCrowdGain = 0.085;
      targetCrowdCutoff = 1450;
      targetStreetGain = 0.0;
      targetTrafficGain = 0.0;
    } else if (zone === 'ruby') {
      // The Ruby Room (east, x > 14, z > -7): punchy underground Berlin techno vault acoustics
      srcX = RUBY_BOOTH_X;
      srcZ = RUBY_BOOTH_Z;

      const rubyDx = playerPos.x - RUBY_BOOTH_X;
      const rubyDz = playerPos.z - RUBY_BOOTH_Z;
      const rubyDist = Math.sqrt(rubyDx * rubyDx + rubyDz * rubyDz);
      const rubyDistNorm = clamp01(rubyDist / 10.5);

      targetCutoff = expLerp(6800, 5800, rubyDistNorm); // ~6500 Hz darker resonant vault filter
      targetQ = 1.18;
      targetBassBoostDb = lerp(4.4, 3.6, rubyDistNorm); // deep tight sub-bass emphasis
      targetMusicGain = lerp(0.95, 0.78, rubyDistNorm);
      baseReverbSend = 0.26; // tight concrete club vault reverb

      targetCrowdGain = 0.14;
      targetCrowdCutoff = 1550;
      targetStreetGain = 0.0;
      targetTrafficGain = 0.0;
    } else if (zone === 'mezzanine') {
      // Level 2 Sky Lounge Mezzanine: crisp panoramic balcony acoustics (~15500 Hz) with airy reverb tail
      const distNorm = clamp01((distDj - 7.0) / 14.0);
      targetCutoff = expLerp(16200, 14200, distNorm);
      targetQ = 0.68;
      targetBassBoostDb = lerp(0.8, 0.2, distNorm);
      targetMusicGain = lerp(0.88, 0.76, distNorm);
      baseReverbSend = 0.42;

      targetCrowdGain = lerp(0.14, 0.1, distNorm);
      targetCrowdCutoff = 1650;
      targetStreetGain = 0.0;
      targetTrafficGain = 0.0;
    } else {
      // Interior: full crystal-clear club audio!
      // Louder & brightest on dance floor / near DJ speakers; slightly warmer/softer in back bar & VIP wings
      const distNorm = clamp01((distDj - 5.5) / 14.0);
      const wingFactor = clamp01((Math.abs(playerPos.x) - 6.0) / 7.5);
      const warmthFactor = clamp01(distNorm * 0.65 + wingFactor * 0.35);

      targetCutoff = expLerp(18500, 12200, warmthFactor);
      targetQ = 0.7;
      targetBassBoostDb = lerp(0.6, 0.0, distNorm);
      targetMusicGain = lerp(1.0, 0.7, warmthFactor);

      // Subtle warm crowd murmur inside club (slightly richer near bar & dance floor)
      targetCrowdGain = lerp(0.18, 0.13, distNorm * 0.5);
      targetCrowdCutoff = 1850;
      // Tiny hint of outside air only near the soundlock door if both doors are wide open
      const nearExit = clamp01((playerPos.z - 2.0) / 4.0);
      targetStreetGain = 0.03 * nearExit * extOpen * vestOpen;
    }

    // Directional stereo panning based on player's facing direction relative to sound origin
    const toSrcX = srcX - playerPos.x;
    const toSrcZ = srcZ - playerPos.z;
    const horizDist = Math.sqrt(toSrcX * toSrcX + toSrcZ * toSrcZ);

    let targetPan = 0;
    if (horizDist > 0.25) {
      const invDist = 1 / horizDist;
      const dirX = toSrcX * invDist;
      const dirZ = toSrcZ * invDist;

      // Normalize horizontal playerForward
      const fwdLen = Math.sqrt(playerForward.x * playerForward.x + playerForward.z * playerForward.z);
      if (fwdLen > 0.001) {
        const fx = playerForward.x / fwdLen;
        const fz = playerForward.z / fwdLen;
        // Three.js Y-up right-handed: Right = Forward x Up = (-fz, 0, fx)
        const rightX = -fz;
        const rightZ = fx;
        const dotRight = dirX * rightX + dirZ * rightZ;
        // Fade panning smoothly if standing directly under the point source
        const distFade = clamp01((horizDist - 0.3) / 2.2);
        const maxPan =
          zone === 'interior' || zone === 'ruby'
            ? 0.52
            : zone === 'backrooms'
              ? 0.46
              : zone === 'mezzanine' || zone === 'arcade'
                ? 0.44
                : 0.42;
        targetPan = clamp(dotRight * maxPan * distFade, -0.58, 0.58);
      }
    }

    // Progressive Intoxication Audio Modulation (0.05..0.35 euphoric warmth -> 0.35..1.0 woozy swim)
    let targetReverbSend = baseReverbSend;
    if (intoxication > 0.01) {
      // Euphoric (0.05..0.35): lush warm bass/presence richness & enveloping club reverb
      const euphoric = clamp01((intoxication - 0.05) / 0.3);
      targetBassBoostDb += euphoric * 1.4;
      targetMusicGain *= 1 + euphoric * 0.055;
      targetReverbSend = baseReverbSend + 0.14 * clamp01(intoxication * 1.35);

      // Tipsy -> Blackout (0.35..1.0): woozy low-pass breathing + dizzy stereo sway + swim
      if (intoxication > 0.35) {
        const tipsy = clamp01((intoxication - 0.35) / 0.65);
        const swim = clamp01((intoxication - 0.65) / 0.35);

        // Multi-frequency slow breathing LFO (0..1)
        const breathLfo = clamp01(
          0.5 +
            0.36 * Math.sin(this.intoxPhase * 0.92) +
            0.14 * Math.sin(this.intoxPhase * 1.67 + 1.2)
        );
        const woozyFloor = expLerp(4200, 340, tipsy);
        const woozyCeil = expLerp(14000, 1450, tipsy);
        const woozyCap = expLerp(woozyFloor, woozyCeil, breathLfo);
        targetCutoff = expLerp(
          targetCutoff,
          Math.min(targetCutoff, woozyCap),
          Math.pow(tipsy, 0.85)
        );

        // Dizzy stereo pan sway layered smoothly onto spatial pan
        const panSway =
          (Math.sin(this.intoxPhase * 0.78) * 0.68 +
            Math.sin(this.intoxPhase * 1.37 + 0.7) * 0.32) *
          tipsy *
          0.42;
        targetPan = clamp(targetPan + panSway, -0.72, 0.72);

        // Subtle dizzying resonance & volume swim at high intoxication (> 0.65)
        if (swim > 0) {
          targetQ += swim * (0.9 + 0.62 * Math.sin(this.intoxPhase * 1.15));
          const volDip = 0.5 - 0.5 * Math.sin(this.intoxPhase * 0.88 + 0.4);
          targetMusicGain *= 1 - swim * (0.13 + 0.1 * volDip);
          targetCrowdGain *= 1 - swim * 0.32;
        }
      }
    }

    // Safe musical ceilings (zero clipping / harsh filter resonance)
    targetQ = clamp(targetQ, 0.5, 2.75);
    targetBassBoostDb = clamp(targetBassBoostDb, 0, 6.2);
    targetMusicGain = clamp(targetMusicGain, 0.05, 1.05);

    // Apply smoothly to Web Audio params (zero clicks / zipper noise)
    const now = ctx.currentTime;
    const maxFreq = Math.min(20000, ctx.sampleRate * 0.45);
    const clampedCutoff = clamp(targetCutoff, 60, maxFreq);
    this.smoothedCutoff += (clampedCutoff - this.smoothedCutoff) * (1 - Math.exp(-dt * 12));

    this.muffleFilter.frequency.setTargetAtTime(clamp(this.smoothedCutoff, 60, maxFreq), now, 0.055);
    this.muffleFilter.Q.setTargetAtTime(targetQ, now, 0.06);
    this.muffleBassShelf.gain.setTargetAtTime(targetBassBoostDb, now, 0.07);
    this.musicSpatialGain.gain.setTargetAtTime(targetMusicGain, now, 0.06);
    this.musicPanner.pan.setTargetAtTime(targetPan, now, 0.05);
    if (this.reverbSend) {
      this.reverbSend.gain.setTargetAtTime(targetReverbSend, now, 0.1);
    }

    if (this.crowdGain && this.crowdFilter) {
      this.crowdGain.gain.setTargetAtTime(targetCrowdGain, now, 0.09);
      this.crowdFilter.frequency.setTargetAtTime(clamp(targetCrowdCutoff, 120, maxFreq), now, 0.09);
    }
    if (this.streetGain) {
      this.streetGain.gain.setTargetAtTime(targetStreetGain, now, 0.1);
    }
    if (this.trafficGain) {
      this.trafficGain.gain.setTargetAtTime(targetTrafficGain, now, 0.11);
    }
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.state.muted ? 0 : this.state.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  // ---- Lookahead 16th-Note Music Sequencer ----

  private runScheduler(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const track = TRACKS[this.state.trackIndex];
    const stepDur = 60 / track.bpm / 4;

    // Recover cleanly if tab was backgrounded and nextStepTime fell far behind
    if (this.nextStepTime < ctx.currentTime - 0.25) {
      this.nextStepTime = ctx.currentTime + 0.04;
    }

    while (this.nextStepTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const stepInBar = this.currentStep % STEPS_PER_BAR;
      const swingOffset = stepInBar % 2 === 1 ? track.swing * stepDur : 0;
      const scheduledTime = this.nextStepTime + swingOffset;

      this.scheduleStep(this.currentStep, scheduledTime, stepDur, track);

      this.nextStepTime += stepDur;
      this.currentStep = (this.currentStep + 1) % TOTAL_STEPS;
    }
  }

  private scheduleStep(step: number, time: number, stepDur: number, track: TrackSpec): void {
    const bar = Math.floor(step / STEPS_PER_BAR); // 0..15
    const s = step % STEPS_PER_BAR;               // 0..15
    const isDrop = bar >= DROP_START_BAR;         // Bars 8..15
    const isBreakdown = bar === 4 || bar === 5;
    const isBuildup = bar === 6 || bar === 7;
    const isLastBeatBeforeDrop = bar === 7 && s >= 12;

    if (track.style === 'deephouse') {
      this.scheduleDeepHouseStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    } else if (track.style === 'techno') {
      this.scheduleTechnoStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    } else {
      this.scheduleSynthwaveStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    }

    // Shared tension riser sweep across buildup bars 6 & 7
    if (bar === 6 && s === 0) {
      this.triggerRiser(time, stepDur * 31, track.style === 'techno' ? 0.22 : 0.16);
    }
    // Impact crash on drop downbeat (bar 8, step 0)
    if (bar === DROP_START_BAR && s === 0) {
      this.triggerDropCrash(time, 0.24);
    }
  }

  // ---- Track 0: Velvet Pulse — Deep House (124 BPM) ----

  private scheduleDeepHouseStep(
    bar: number,
    s: number,
    time: number,
    stepDur: number,
    isDrop: boolean,
    isBreakdown: boolean,
    isBuildup: boolean,
    isLastBeatBeforeDrop: boolean
  ): void {
    const chordIdx = Math.floor(bar / 2) % DH_CHORDS.length;
    const chord = DH_CHORDS[chordIdx];

    // 1. Warm punchy 909 kick (4-on-the-floor; filtered/skipped in breakdown & last beat of buildup)
    if (s % 4 === 0 && !isBreakdown && !isLastBeatBeforeDrop) {
      const kickVol = isDrop ? 0.95 : isBuildup ? 0.65 : 0.85;
      this.triggerKick(time, kickVol, 146, 44, 0.34, false);
      this.triggerSidechain(time, stepDur * 3.6, isDrop ? 0.3 : 0.45);
    }

    // 2. Layered club clap on beats 2 & 4
    if ((s === 4 || s === 12) && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerClap(time, isDrop ? 0.48 : 0.38);
    }

    // 3. Buildup snare roll in bars 6 & 7
    if (isBuildup) {
      if (bar === 6 && s % 2 === 0) {
        this.triggerSnare(time, 0.16 + (s / 16) * 0.16, false);
      } else if (bar === 7) {
        const progress = s / 16;
        this.triggerSnare(time, 0.22 + progress * 0.28, false);
        if (s >= 12) {
          this.triggerSnare(time + stepDur * 0.5, 0.36 + progress * 0.14, false);
        }
      }
    }

    // 4. Crisp swinging off-beat open hi-hat & closed shaker ticks
    if (!isBreakdown && !isLastBeatBeforeDrop) {
      if (s % 4 === 2) {
        this.triggerHiHat(time, true, isDrop ? 0.24 : 0.18, 7600);
      } else if (s % 2 === 1) {
        const vel = isDrop ? 0.11 : 0.075;
        this.triggerHiHat(time, false, vel, 9200);
      }
    }

    // 5. Groovy FM minor-7th warm bassline
    if (!isLastBeatBeforeDrop) {
      const bassStep = (bar % 2) * 16 + s;
      const bassNote = DH_BASS[bassStep];
      if (bassNote >= 0 && (!isBreakdown || s % 4 === 0)) {
        const vol = isBreakdown ? 0.24 : isDrop ? 0.54 : 0.44;
        const cutoff = isBreakdown ? 220 : isDrop ? 440 : 340;
        this.triggerFmBass(time, midiToHz(bassNote), stepDur * 2.1, vol, cutoff);
      }
    }

    // 6. Lush filtered Rhodes chord stabs
    const stabSteps = bar % 2 === 0 ? (s === 0 || s === 6 || s === 11) : (s === 3 || s === 10);
    if (stabSteps) {
      const cutoff = isDrop ? 2100 : isBuildup ? 1500 + (bar - 6) * 600 : 1250;
      const vol = isDrop ? 0.22 : 0.19;
      this.triggerRhodesChord(time, chord, stepDur * 3.8, vol, cutoff);
    }

    // 7. Subtle crystalline shimmer arpeggio during drop bars
    if (isDrop) {
      const arpMidi = DH_ARP[s];
      if (arpMidi >= 0) {
        // Transpose slightly with progression feel
        const transpose = chordIdx === 1 ? -4 : chordIdx === 2 ? -2 : 0;
        this.triggerShimmerPluck(time, midiToHz(arpMidi + transpose), stepDur * 1.4, 0.11);
      }
    }
  }

  // ---- Track 1: Subzero — Berlin Techno (132 BPM) ----

  private scheduleTechnoStep(
    bar: number,
    s: number,
    time: number,
    stepDur: number,
    isDrop: boolean,
    isBreakdown: boolean,
    isBuildup: boolean,
    isLastBeatBeforeDrop: boolean
  ): void {
    // 1. Driving warehouse kick + sub-rumble off-beats
    if (s % 4 === 0 && !isBreakdown && !isLastBeatBeforeDrop) {
      const kickVol = isDrop ? 1.02 : isBuildup ? 0.72 : 0.9;
      this.triggerKick(time, kickVol, 172, 46, 0.3, true);
      this.triggerSidechain(time, stepDur * 3.2, isDrop ? 0.24 : 0.42);
    }
    // Signature Berlin techno rumble tail on off-beats
    if ((s % 4 === 2 || s % 4 === 3) && !isBreakdown && !isBuildup) {
      this.triggerTechnoRumble(time, stepDur * 1.15, isDrop ? 0.36 : 0.26);
    }

    // 2. Relentless tight 16th industrial metallic hats & off-beat ride wash
    if (!isBreakdown && !isLastBeatBeforeDrop) {
      const isOffbeat = s % 4 === 2;
      if (isOffbeat) {
        this.triggerHiHat(time, true, isDrop ? 0.26 : 0.19, 6400);
      } else {
        const accent = s % 2 === 1 ? 0.13 : 0.08;
        this.triggerHiHat(time, false, isDrop ? accent * 1.15 : accent, 7200);
      }
      if (isDrop && s % 2 === 0) {
        // Shimmering metallic techno ride pulse
        this.triggerHiHat(time, false, 0.075, 10800);
      }
    }

    // 3. Industrial clap on beats 2 & 4
    if ((s === 4 || s === 12) && !isBreakdown && !isBuildup) {
      this.triggerClap(time, isDrop ? 0.42 : 0.32);
    }

    // 4. Tension snare roll in buildup bars 6 & 7
    if (isBuildup) {
      if (bar === 6 && s % 2 === 0) {
        this.triggerSnare(time, 0.18 + (s / 16) * 0.18, false);
      } else if (bar === 7) {
        const p = s / 16;
        this.triggerSnare(time, 0.24 + p * 0.3, false);
        if (s >= 10) {
          this.triggerSnare(time + stepDur * 0.5, 0.34 + p * 0.18, false);
        }
      }
    }

    // 5. Resonant 303-style acid bassline with automated filter sweep across 16 bars
    if (!isLastBeatBeforeDrop) {
      const note = TECHNO_ACID_NOTES[s];
      const accent = TECHNO_ACID_ACCENTS[s];
      const phrasePos = (bar * 16 + s) / TOTAL_STEPS;
      // Cutoff sweeps up dramatically through buildup and stays aggressive in drop
      let baseCutoff = 380 + Math.sin(phrasePos * Math.PI * 4) * 180;
      if (isBreakdown) baseCutoff = 460 + (bar - 4) * 160;
      if (isBuildup) baseCutoff = 700 + ((bar - 6) * 16 + s) * 48;
      if (isDrop) baseCutoff = 680 + Math.sin((bar - 8 + s / 16) * Math.PI * 0.75) * 420 + 260;

      const vol = isBreakdown ? 0.22 : isDrop ? 0.36 : 0.28;
      this.triggerAcid303(time, midiToHz(note), stepDur * 0.92, vol, baseCutoff, accent);
    }

    // 6. Hypnotic dark dub stab into dotted-eighth delay
    if ((bar % 2 === 0 && s === 6) || (bar % 2 === 1 && s === 14)) {
      const stabCutoff = isDrop ? 1950 : isBuildup ? 2400 : 1200;
      this.triggerDarkStab(time, TECHNO_STAB_CHORD, stepDur * 1.8, isDrop ? 0.23 : 0.18, stabCutoff);
    }
  }

  // ---- Track 2: Neon Mirage — Synthwave Club (118 BPM) ----

  private scheduleSynthwaveStep(
    bar: number,
    s: number,
    time: number,
    stepDur: number,
    isDrop: boolean,
    isBreakdown: boolean,
    isBuildup: boolean,
    isLastBeatBeforeDrop: boolean
  ): void {
    const chordIdx = Math.floor(bar / 2) % SW_PADS.length;
    const padChord = SW_PADS[chordIdx];
    const bassRoot = SW_BASS_ROOTS[chordIdx];
    const arpSeq = SW_ARPS[chordIdx];

    // 1. Fat punchy retro kick
    if (s % 4 === 0 && !isBreakdown && !isLastBeatBeforeDrop) {
      const kickVol = isDrop ? 0.96 : isBuildup ? 0.68 : 0.86;
      this.triggerKick(time, kickVol, 155, 48, 0.32, false);
      this.triggerSidechain(time, stepDur * 3.5, isDrop ? 0.28 : 0.45);
    }

    // 2. Classic 80s gated-reverb snare on beats 2 & 4
    if ((s === 4 || s === 12) && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerSnare(time, isDrop ? 0.52 : 0.42, true);
    }

    // 3. Buildup snare/tom roll into drop
    if (isBuildup) {
      if (bar === 6 && s % 4 === 2) {
        this.triggerSnare(time, 0.22, true);
      } else if (bar === 7 && s % 2 === 0) {
        this.triggerSnare(time, 0.26 + (s / 16) * 0.26, s < 12);
        if (s >= 12) {
          this.triggerSnare(time + stepDur, 0.44, false);
        }
      }
    }

    // 4. Crisp retro hats
    if (!isBreakdown && !isLastBeatBeforeDrop) {
      if (s % 4 === 2) {
        this.triggerHiHat(time, true, isDrop ? 0.2 : 0.14, 8200);
      } else if (s % 2 === 0) {
        this.triggerHiHat(time, false, 0.09, 9500);
      }
    }

    // 5. Rolling 8th-note octave analog saw bass
    if (s % 2 === 0 && !isLastBeatBeforeDrop) {
      const octaveUp = s % 4 === 2;
      const midi = octaveUp ? bassRoot + 12 : bassRoot;
      const cutoff = isBreakdown ? 360 : isDrop ? 1280 : 880;
      const vol = isBreakdown ? 0.2 : isDrop ? 0.38 : 0.32;
      this.triggerSynthwaveBass(time, midiToHz(midi), stepDur * 1.75, vol, cutoff);
    }

    // 6. Shimmering nostalgic 16th-note neon arpeggio
    if (!isLastBeatBeforeDrop && (isDrop || isBuildup || s % 2 === 0)) {
      const arpNote = arpSeq[s % arpSeq.length];
      const vol = isDrop ? 0.14 : isBuildup ? 0.12 : 0.09;
      const cutoff = isDrop ? 3800 : isBuildup ? 2600 + (bar - 6) * 900 : 2100;
      this.triggerNeonArp(time, midiToHz(arpNote), stepDur * 1.15, vol, cutoff);
    }

    // 7. Lush detuned saw pad triggered on chord changes (every 2 bars)
    if (bar % 2 === 0 && s === 0) {
      const padVol = isDrop ? 0.24 : 0.21;
      const padCutoff = isDrop ? 2400 : isBreakdown ? 1450 : 1800;
      this.triggerDetunedPad(time, padChord, stepDur * 30.5, padVol, padCutoff);
    }
  }

  // ---- Procedural Synth & Drum Voices ----

  private triggerSidechain(time: number, releaseDur: number, duckLevel: number): void {
    const sc = this.sidechainBus;
    if (!sc) return;
    sc.gain.cancelScheduledValues(time);
    sc.gain.setValueAtTime(1.0, time);
    sc.gain.linearRampToValueAtTime(duckLevel, time + 0.008);
    sc.gain.exponentialRampToValueAtTime(1.0, time + Math.max(0.05, releaseDur));
  }

  private triggerKick(
    time: number,
    volume: number,
    startHz: number,
    endHz: number,
    decay: number,
    hardDrive: boolean
  ): void {
    const ctx = this.ctx;
    const bus = this.drumBus;
    if (!ctx || !bus) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.052);
    osc.frequency.exponentialRampToValueAtTime(endHz * 0.82, time + decay);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0008, time + decay);

    // Subtle punch click transient
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(hardDrive ? 2400 : 1650, time);
    clickOsc.frequency.exponentialRampToValueAtTime(220, time + 0.015);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(volume * (hardDrive ? 0.34 : 0.22), time);
    clickGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.018);

    if (hardDrive && this.softClipCurve) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.softClipCurve;
      osc.connect(shaper);
      shaper.connect(env);
    } else {
      osc.connect(env);
    }

    clickOsc.connect(clickGain);
    clickGain.connect(bus);
    env.connect(bus);

    osc.start(time);
    osc.stop(time + decay + 0.02);
    clickOsc.start(time);
    clickOsc.stop(time + 0.024);
  }

  private triggerTechnoRumble(time: number, dur: number, volume: number): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus || !this.pinkNoiseBuffer) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(56, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + dur);

    const noise = ctx.createBufferSource();
    noise.buffer = this.pinkNoiseBuffer;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(118, time);
    lp.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(lp);
    noise.connect(lp);
    lp.connect(gain);
    gain.connect(bus);

    osc.start(time);
    osc.stop(time + dur + 0.02);
    noise.start(time, Math.random() * 1.5, dur + 0.02);
  }

  private triggerHiHat(time: number, open: boolean, volume: number, cutoffHz: number): void {
    const ctx = this.ctx;
    const bus = this.drumBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer) return;

    const dur = open ? 0.16 : 0.042;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(cutoffHz, time);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(cutoffHz * 1.25, time);
    bp.Q.value = 0.85;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(env);
    env.connect(bus);
    if (open && this.reverbSend) {
      env.connect(this.reverbSend);
    }

    src.start(time, Math.random() * 0.8, dur + 0.02);
  }

  private triggerClap(time: number, volume: number): void {
    const ctx = this.ctx;
    const bus = this.drumBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer) return;

    // 3 micro-flammed bursts + tight room tail for an authentic 909/club clap
    const offsets = [0.0, 0.011, 0.022];
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1380, time);
    bp.Q.value = 1.1;

    const out = ctx.createGain();
    out.gain.value = 1.0;
    bp.connect(out);
    out.connect(bus);
    if (this.reverbSend) {
      out.connect(this.reverbSend);
    }

    for (let i = 0; i < offsets.length; i++) {
      const t = time + offsets[i];
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const g = ctx.createGain();
      const tail = i === offsets.length - 1 ? 0.14 : 0.024;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(volume * (i === 2 ? 0.95 : 0.65), t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0008, t + tail);
      src.connect(g);
      g.connect(bp);
      src.start(t, Math.random() * 0.9, tail + 0.015);
    }
  }

  private triggerSnare(time: number, volume: number, gatedReverb: boolean): void {
    const ctx = this.ctx;
    const bus = this.drumBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer) return;

    // Snare tonal body
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(220, time);
    body.frequency.exponentialRampToValueAtTime(125, time + 0.075);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, time);
    bodyGain.gain.linearRampToValueAtTime(volume * 0.62, time + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.12);
    body.connect(bodyGain);
    bodyGain.connect(bus);
    body.start(time);
    body.stop(time + 0.13);

    // Snare noise wires / 80s gated burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(gatedReverb ? 900 : 1450, time);

    const nGain = ctx.createGain();
    const totalDur = gatedReverb ? 0.21 : 0.13;
    nGain.gain.setValueAtTime(0.001, time);
    nGain.gain.linearRampToValueAtTime(volume * 0.72, time + 0.003);
    if (gatedReverb) {
      // Classic 80s gated reverb plateau then sharp gate drop!
      nGain.gain.setValueAtTime(volume * 0.56, time + 0.14);
      nGain.gain.exponentialRampToValueAtTime(0.0008, time + totalDur);
    } else {
      nGain.gain.exponentialRampToValueAtTime(0.0008, time + totalDur);
    }

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(bus);
    if (gatedReverb && this.reverbSend) {
      nGain.connect(this.reverbSend);
    }
    noise.start(time, Math.random() * 0.8, totalDur + 0.02);
  }

  private triggerFmBass(time: number, freq: number, dur: number, volume: number, cutoffHz: number): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);

    // Warm 2x FM harmonic pluck
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 2, time);
    const modDepth = ctx.createGain();
    modDepth.gain.setValueAtTime(freq * 2.1, time);
    modDepth.gain.exponentialRampToValueAtTime(freq * 0.15, time + Math.min(0.14, dur));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoffHz * 2.1, time);
    lp.frequency.exponentialRampToValueAtTime(cutoffHz, time + Math.min(0.18, dur));
    lp.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.008);
    env.gain.setValueAtTime(volume * 0.82, time + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    mod.connect(modDepth);
    modDepth.connect(carrier.frequency);
    carrier.connect(lp);
    lp.connect(env);
    env.connect(bus);

    carrier.start(time);
    mod.start(time);
    carrier.stop(time + dur + 0.02);
    mod.stop(time + dur + 0.02);
  }

  private triggerRhodesChord(
    time: number,
    midiNotes: readonly number[],
    dur: number,
    volume: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoffHz * 1.45, time);
    lp.frequency.exponentialRampToValueAtTime(cutoffHz * 0.65, time + dur);
    lp.Q.value = 1.3;

    const env = ctx.createGain();
    const perVoice = volume / Math.sqrt(midiNotes.length);
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(perVoice, time + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    lp.connect(env);
    env.connect(bus);
    if (this.reverbSend) env.connect(this.reverbSend);
    if (this.delaySend) env.connect(this.delaySend);

    for (let i = 0; i < midiNotes.length; i++) {
      const f = midiToHz(midiNotes[i]);
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, time);
      osc.detune.setValueAtTime((i - 2) * 5.5, time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }
  }

  private triggerShimmerPluck(time: number, freq: number, dur: number, volume: number): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(env);
    env.connect(bus);
    if (this.delaySend) env.connect(this.delaySend);
    if (this.reverbSend) env.connect(this.reverbSend);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerAcid303(
    time: number,
    freq: number,
    dur: number,
    volume: number,
    baseCutoff: number,
    accent: boolean
  ): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = accent ? 11.5 : 8.5;
    const peakCutoff = clamp(baseCutoff * (accent ? 3.2 : 2.0), 220, 7500);
    const endCutoff = clamp(baseCutoff * 0.52, 140, 2600);
    filter.frequency.setValueAtTime(peakCutoff, time);
    filter.frequency.exponentialRampToValueAtTime(endCutoff, time + dur);

    const env = ctx.createGain();
    const peakVol = accent ? volume * 1.25 : volume;
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(peakVol, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(bus);
    if (accent && this.delaySend) {
      env.connect(this.delaySend);
    }

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerDarkStab(
    time: number,
    midiNotes: readonly number[],
    dur: number,
    volume: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(cutoffHz * 1.8, time);
    bp.frequency.exponentialRampToValueAtTime(cutoffHz * 0.35, time + dur);
    bp.Q.value = 3.2;

    const env = ctx.createGain();
    const voiceVol = volume / Math.sqrt(midiNotes.length);
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(voiceVol, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    bp.connect(env);
    env.connect(bus);
    if (this.delaySend) env.connect(this.delaySend);
    if (this.reverbSend) env.connect(this.reverbSend);

    for (let i = 0; i < midiNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(midiNotes[i]), time);
      osc.detune.setValueAtTime((i - 1.5) * 9, time);
      osc.connect(bp);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  private triggerSynthwaveBass(
    time: number,
    freq: number,
    dur: number,
    volume: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-7, time);
    osc2.detune.setValueAtTime(7, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.4;
    lp.frequency.setValueAtTime(clamp(cutoffHz * 2.1, 240, 4800), time);
    lp.frequency.exponentialRampToValueAtTime(clamp(cutoffHz * 0.45, 160, 1600), time + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(env);
    env.connect(bus);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private triggerNeonArp(
    time: number,
    freq: number,
    dur: number,
    volume: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.0;
    lp.frequency.setValueAtTime(cutoffHz, time);
    lp.frequency.exponentialRampToValueAtTime(cutoffHz * 0.4, time + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(bus);
    if (this.delaySend) env.connect(this.delaySend);
    if (this.reverbSend) env.connect(this.reverbSend);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerDetunedPad(
    time: number,
    midiNotes: readonly number[],
    dur: number,
    volume: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(cutoffHz * 0.65, time);
    lp.frequency.linearRampToValueAtTime(cutoffHz * 1.25, time + dur * 0.55);
    lp.frequency.linearRampToValueAtTime(cutoffHz * 0.75, time + dur);

    const env = ctx.createGain();
    const voiceVol = volume / (midiNotes.length * 1.45);
    env.gain.setValueAtTime(0.0008, time);
    env.gain.linearRampToValueAtTime(voiceVol, time + Math.min(0.45, dur * 0.25));
    env.gain.setValueAtTime(voiceVol * 0.9, time + dur * 0.8);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    lp.connect(env);
    env.connect(bus);
    if (this.reverbSend) env.connect(this.reverbSend);

    for (let i = 0; i < midiNotes.length; i++) {
      const f = midiToHz(midiNotes[i]);
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscB.type = 'sawtooth';
      oscA.frequency.setValueAtTime(f, time);
      oscB.frequency.setValueAtTime(f, time);
      oscA.detune.setValueAtTime(-10, time);
      oscB.detune.setValueAtTime(10, time);
      oscA.connect(lp);
      oscB.connect(lp);
      oscA.start(time);
      oscB.start(time);
      oscA.stop(time + dur + 0.05);
      oscB.stop(time + dur + 0.05);
    }
  }

  private triggerRiser(time: number, dur: number, volume: number): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3.2;
    bp.frequency.setValueAtTime(280, time);
    bp.frequency.exponentialRampToValueAtTime(5200, time + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, time);
    env.gain.exponentialRampToValueAtTime(volume, time + dur * 0.94);
    env.gain.linearRampToValueAtTime(0.0008, time + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(bus);
    if (this.reverbSend) env.connect(this.reverbSend);

    src.start(time);
    src.stop(time + dur + 0.02);
  }

  private triggerDropCrash(time: number, volume: number): void {
    const ctx = this.ctx;
    const bus = this.drumBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer) return;

    const dur = 1.45;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    src.connect(hp);
    hp.connect(env);
    env.connect(bus);
    if (this.reverbSend) env.connect(this.reverbSend);

    src.start(time, 0, dur + 0.04);
  }

  // ---- Procedural Buffer & Curve Generators ----

  private createNoiseBuffer(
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
        // Paul Kellet's refined pink noise filter
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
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
        // Smooth brownian noise for dark urban wind ambience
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

  private createClubReverbIR(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lpState = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Exponential decay with warm club-room high-frequency damping
        const env = Math.pow(1 - t, 2.75);
        const raw = (Math.random() * 2 - 1) * env;
        const damp = 0.25 + 0.55 * (1 - t);
        lpState = lpState + damp * (raw - lpState);
        data[i] = lpState * 0.72;
      }
    }

    return buffer;
  }

  private createSoftClipCurve(samples: number, drive: number): Float32Array<ArrayBuffer> {
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }
}
