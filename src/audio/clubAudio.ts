import * as THREE from 'three';
import type { AudioReactiveState, SfxId } from '../types';
import {
  DH_ARP,
  DH_BASS,
  DH_CHORDS,
  DNB_BASS,
  DNB_PADS,
  DNB_PLUCK,
  DROP_START_BAR,
  FFT_BAND_COUNT,
  INITIAL_STEP,
  RUBY_STAB_CHORD,
  RUBY_SUB_NOTES,
  SCHEDULE_AHEAD_SEC,
  SCHEDULER_INTERVAL_MS,
  STEPS_PER_BAR,
  SW_ARPS,
  SW_BASS_ROOTS,
  SW_PADS,
  TECHNO_ACID_ACCENTS,
  TECHNO_ACID_NOTES,
  TECHNO_STAB_CHORD,
  TOTAL_BARS,
  TOTAL_STEPS,
  TRACKS,
  UKG_BASS,
  UKG_CHOPS,
  UKG_CHORDS,
  clamp,
  clamp01,
  createClubReverbIR,
  createNoiseBuffer,
  createSoftClipCurve,
  disconnectOnEnd,
  midiToHz,
  type TrackSpec,
} from './tracks';
import {
  playBouncerEscortSfx,
  playCameraFlashSfx,
  playCarHornSfx,
  playCoatCheckSfx,
  playCuePadFx,
  playDoorSfx,
  playDrinkSfx,
  playHypeCannonSfx,
  playLightingSwitchSfx,
  playNamedSfx,
  playTrackSwitchWhoosh,
  playUiSfx,
  type SfxRoutingContext,
} from './sfx';
import {
  SpatialAcousticsController,
  classifyAcousticZone,
  type AcousticGraphNodes,
} from './acoustics';

interface ActiveLongVoice {
  sources: AudioScheduledSourceNode[];
  gain: GainNode;
  endTime: number;
}

const TEMPO_NUDGE_STEPS = [1.0, 1.04, 1.08, 0.96, 0.92] as const;

export class ClubAudioEngine {
  readonly state: AudioReactiveState;

  private ctx: AudioContext | null = null;
  private initPromise: Promise<void> | null = null;
  private disposed = false;

  // Music routing & headroom nodes
  private drumBus: GainNode | null = null;
  private drumDriveBus: GainNode | null = null;
  private sidechainBus: GainNode | null = null;
  private trackCrossfadeGain: GainNode | null = null;
  private djFilterNode: BiquadFilterNode | null = null;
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

  // Ruby Room dedicated minimal-techno vault stem
  private rubyLayerBus: GainNode | null = null;
  private rubyVaultFilter: BiquadFilterNode | null = null;
  private rubyPanner: StereoPannerNode | null = null;
  private rubyLayerGain: GainNode | null = null;

  // Ambience & isolated SFX nodes
  private crowdFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private streetGain: GainNode | null = null;
  private trafficGain: GainNode | null = null;
  private koRingGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private sfxReverbSend: GainNode | null = null;
  private sfxDelaySend: GainNode | null = null;
  private sfxDriveBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  /** Extra master attenuation for the closing-time fade (1 = none). Never saved as a setting. */
  private closingDuck = 1;
  private continuousSources: AudioScheduledSourceNode[] = [];

  // Preallocated buffers & FFT arrays
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private fftBandEdges: Uint16Array = new Uint16Array(FFT_BAND_COUNT + 1);
  private fftEdgesSampleRate = 0;

  // Spatial acoustics controller
  private readonly acoustics = new SpatialAcousticsController();

  // Active long voices (pads/risers) tracked so cycleTrack() fades them out cleanly
  private readonly activeLongVoices = new Set<ActiveLongVoice>();

  // Sequencer & interactive DJ state
  private schedulerTimer: number | null = null;
  private currentStep: number = INITIAL_STEP;
  private nextStepTime = 0;
  private lastSidechainEndTime = 0;
  private bonusTrackUnlocked = false;
  private tempoNudgeIdx = 0;

  // Continuous beat & section tracking
  private fallbackStepFloat: number = INITIAL_STEP;
  private lastReportedBeat = -1;
  private lastSection: AudioReactiveState['section'] = 'drop';
  private isLiveGraphReady = false;
  private gestureHookAttached = false;

  // Smoothed spectrum values
  private smoothedBass = 0;
  private smoothedMid = 0;
  private smoothedHigh = 0;
  private smoothedEnergy = 0;

  // Bound event listeners for clean removal in dispose()
  private readonly onVisibilityChange = (): void => {
    if (this.disposed || !this.isLiveGraphReady || !this.ctx) return;
    if (document.hidden) {
      if (this.schedulerTimer !== null) {
        window.clearInterval(this.schedulerTimer);
        this.schedulerTimer = null;
      }
    } else {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.nextStepTime = this.ctx.currentTime + 0.05;
      if (this.schedulerTimer === null) {
        this.schedulerTimer = window.setInterval(() => this.runScheduler(), SCHEDULER_INTERVAL_MS);
      }
    }
  };

  private readonly onUserGestureResume = (): void => {
    if (this.disposed) return;
    this.ensureResumed();
    if (this.ctx && this.ctx.state === 'running') {
      this.detachGestureResumeHook();
    }
  };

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
      section: 'drop',
      buildupProgress: 0,
      dropTriggered: false,
      fftBands: new Float32Array(FFT_BAND_COUNT),
      acousticZone: 'exterior',
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.attachGestureResumeHook();
  }

  private attachGestureResumeHook(): void {
    if (this.gestureHookAttached || typeof window === 'undefined') return;
    this.gestureHookAttached = true;
    window.addEventListener('pointerdown', this.onUserGestureResume, { capture: true, passive: true });
    window.addEventListener('keydown', this.onUserGestureResume, { capture: true, passive: true });
  }

  private detachGestureResumeHook(): void {
    if (!this.gestureHookAttached || typeof window === 'undefined') return;
    this.gestureHookAttached = false;
    window.removeEventListener('pointerdown', this.onUserGestureResume, { capture: true });
    window.removeEventListener('keydown', this.onUserGestureResume, { capture: true });
  }

  async start(): Promise<void> {
    if (this.disposed) return;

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

      // 1. Pre-generate procedural noise buffers, reverb IR, and saturation curves (once!)
      this.whiteNoiseBuffer = createNoiseBuffer(ctx, 2.0, 'white');
      this.pinkNoiseBuffer = createNoiseBuffer(ctx, 4.5, 'pink');
      const brownNoiseBuffer = createNoiseBuffer(ctx, 5.0, 'brown');
      const reverbIR = createClubReverbIR(ctx, 1.75);
      const sfxReverbIR = createClubReverbIR(ctx, 1.1);
      const driveCurve = createSoftClipCurve(1024, 1.65);
      const masterClipCurve = createSoftClipCurve(2048, 1.15);

      // 2. Master output chain with true soft-clipper + brickwall limiter headroom
      const masterBus = ctx.createGain();
      masterBus.gain.value = 0.88;

      const masterSoftClipper = ctx.createWaveShaper();
      masterSoftClipper.curve = masterClipCurve;
      masterSoftClipper.oversample = '2x';

      const masterLimiter = ctx.createDynamicsCompressor();
      masterLimiter.threshold.value = -1.5;
      masterLimiter.knee.value = 2.0;
      masterLimiter.ratio.value = 16.0;
      masterLimiter.attack.value = 0.001;
      masterLimiter.release.value = 0.05;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.state.muted ? 0 : this.state.volume * this.closingDuck;
      this.masterGain = masterGain;

      masterBus.connect(masterSoftClipper);
      masterSoftClipper.connect(masterLimiter);
      masterLimiter.connect(masterGain);
      masterGain.connect(ctx.destination);

      // 3. Isolated SFX bus + isolated SFX reverb/delay/drive (NEVER feeds musicSumBus or analyser!)
      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.85;
      sfxBus.connect(masterBus);
      this.sfxBus = sfxBus;

      const sfxDriveBus = ctx.createGain();
      sfxDriveBus.gain.value = 1.0;
      const sfxShaper = ctx.createWaveShaper();
      sfxShaper.curve = driveCurve;
      sfxDriveBus.connect(sfxShaper);
      sfxShaper.connect(sfxBus);
      this.sfxDriveBus = sfxDriveBus;

      const sfxReverbSend = ctx.createGain();
      sfxReverbSend.gain.value = 0.28;
      const sfxConvolver = ctx.createConvolver();
      sfxConvolver.buffer = sfxReverbIR;
      const sfxRevLp = ctx.createBiquadFilter();
      sfxRevLp.type = 'lowpass';
      sfxRevLp.frequency.value = 4400;
      const sfxRevWet = ctx.createGain();
      sfxRevWet.gain.value = 0.52;
      sfxReverbSend.connect(sfxConvolver);
      sfxConvolver.connect(sfxRevLp);
      sfxRevLp.connect(sfxRevWet);
      sfxRevWet.connect(sfxBus);
      this.sfxReverbSend = sfxReverbSend;

      const sfxDelaySend = ctx.createGain();
      sfxDelaySend.gain.value = 0.24;
      const sfxDelay = ctx.createDelay(1.0);
      sfxDelay.delayTime.value = 0.28;
      const sfxDelayFb = ctx.createGain();
      sfxDelayFb.gain.value = 0.28;
      const sfxDelayLp = ctx.createBiquadFilter();
      sfxDelayLp.type = 'lowpass';
      sfxDelayLp.frequency.value = 2600;
      sfxDelaySend.connect(sfxDelay);
      sfxDelay.connect(sfxDelayLp);
      sfxDelayLp.connect(sfxDelayFb);
      sfxDelayFb.connect(sfxDelay);
      sfxDelayLp.connect(sfxBus);
      this.sfxDelaySend = sfxDelaySend;

      // 4. Music mix busses -> DJ performance filter -> crossfade gain -> glue compressor -> pre-muffle tap
      const musicSumBus = ctx.createGain();
      musicSumBus.gain.value = 0.9;

      const drumBus = ctx.createGain();
      drumBus.gain.value = 1.0;
      drumBus.connect(musicSumBus);
      this.drumBus = drumBus;

      // Shared drum waveshaper drive bus (eliminates per-kick WaveShaperNode allocations)
      const drumDriveBus = ctx.createGain();
      drumDriveBus.gain.value = 1.0;
      const drumShaper = ctx.createWaveShaper();
      drumShaper.curve = driveCurve;
      drumDriveBus.connect(drumShaper);
      drumShaper.connect(drumBus);
      this.drumDriveBus = drumDriveBus;

      const sidechainBus = ctx.createGain();
      sidechainBus.gain.value = 1.0;
      sidechainBus.connect(musicSumBus);
      this.sidechainBus = sidechainBus;

      // Club Music Reverb Send Bus (strictly for music instruments)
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

      // Dotted-eighth Stereo Delay Send Bus (strictly for music instruments)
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

      // Interactive DJ Booth Buildup Filter (highpass sweep during manual buildup trigger)
      const djFilterNode = ctx.createBiquadFilter();
      djFilterNode.type = 'highpass';
      djFilterNode.frequency.value = 20;
      djFilterNode.Q.value = 0.8;
      this.djFilterNode = djFilterNode;

      // Track switch crossfade bus
      const trackCrossfadeGain = ctx.createGain();
      trackCrossfadeGain.gain.value = 1.0;
      this.trackCrossfadeGain = trackCrossfadeGain;

      // Music glue compressor + capped club sub warmth (2.0 dB so +muffleBassShelf <= 6.0 dB max)
      const musicComp = ctx.createDynamicsCompressor();
      musicComp.threshold.value = -13.0;
      musicComp.knee.value = 12.0;
      musicComp.ratio.value = 4.2;
      musicComp.attack.value = 0.004;
      musicComp.release.value = 0.13;

      const clubWarmth = ctx.createBiquadFilter();
      clubWarmth.type = 'lowshelf';
      clubWarmth.frequency.value = 88;
      clubWarmth.gain.value = 2.0;

      const preMuffleTap = ctx.createGain();
      preMuffleTap.gain.value = 1.0;

      musicSumBus.connect(djFilterNode);
      djFilterNode.connect(trackCrossfadeGain);
      trackCrossfadeGain.connect(musicComp);
      musicComp.connect(clubWarmth);
      clubWarmth.connect(preMuffleTap);

      // 5. Pre-muffling AnalyserNode (drives LED wall, dance floor & NPCs cleanly from MUSIC only!)
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.68;
      preMuffleTap.connect(analyser);
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.computeFftBandEdges(ctx.sampleRate, analyser.frequencyBinCount);

      // 6. Spatial & Acoustic Muffling Chain
      const muffleFilter = ctx.createBiquadFilter();
      muffleFilter.type = 'lowpass';
      muffleFilter.frequency.value = 220;
      muffleFilter.Q.value = 1.05;
      this.muffleFilter = muffleFilter;

      const muffleBassShelf = ctx.createBiquadFilter();
      muffleBassShelf.type = 'lowshelf';
      muffleBassShelf.frequency.value = 95;
      muffleBassShelf.gain.value = 3.2;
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

      // 6b. Ruby Room Localized Minimal-Techno Vault Bus (independent underground sonic identity)
      const rubyLayerBus = ctx.createGain();
      rubyLayerBus.gain.value = 0.9;
      const rubyVaultFilter = ctx.createBiquadFilter();
      rubyVaultFilter.type = 'lowpass';
      rubyVaultFilter.frequency.value = 6200;
      rubyVaultFilter.Q.value = 1.25;
      const rubyPanner = ctx.createStereoPanner();
      rubyPanner.pan.value = 0;
      const rubyLayerGain = ctx.createGain();
      rubyLayerGain.gain.value = 0.0;

      rubyLayerBus.connect(rubyVaultFilter);
      rubyVaultFilter.connect(rubyPanner);
      rubyPanner.connect(rubyLayerGain);
      rubyLayerGain.connect(masterBus);

      this.rubyLayerBus = rubyLayerBus;
      this.rubyVaultFilter = rubyVaultFilter;
      this.rubyPanner = rubyPanner;
      this.rubyLayerGain = rubyLayerGain;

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
      this.continuousSources.push(crowdSrc, crowdLfo);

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
      this.continuousSources.push(streetSrc, windLfo, cityHum);

      // 8b. Distant Boulevard Wet-Asphalt Traffic Soundscape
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
      this.continuousSources.push(trafficSrc, carSwellLfoA, carSwellLfoB);

      // 8c. Subtle concussed KO / heavy-daze ear-ringing shimmer oscillator (muted unless koDazeLevel > 0)
      const koRingOscA = ctx.createOscillator();
      koRingOscA.type = 'sine';
      koRingOscA.frequency.value = 2380;
      const koRingOscB = ctx.createOscillator();
      koRingOscB.type = 'sine';
      koRingOscB.frequency.value = 3570;
      const koRingSubMix = ctx.createGain();
      koRingSubMix.gain.value = 0.28;
      const koRingGain = ctx.createGain();
      koRingGain.gain.value = 0.0;

      koRingOscA.connect(koRingGain);
      koRingOscB.connect(koRingSubMix);
      koRingSubMix.connect(koRingGain);
      koRingGain.connect(masterBus);
      koRingOscA.start();
      koRingOscB.start();
      this.koRingGain = koRingGain;
      this.continuousSources.push(koRingOscA, koRingOscB);

      // 9. Start lookahead sequencer synced seamlessly to fallback clock
      this.currentStep = Math.floor(this.fallbackStepFloat) % TOTAL_STEPS;
      this.nextStepTime = ctx.currentTime + 0.05;
      this.isLiveGraphReady = true;
      this.state.started = true;
      this.acoustics.resetCache();

      if (this.schedulerTimer !== null) {
        window.clearInterval(this.schedulerTimer);
      }
      if (typeof document === 'undefined' || !document.hidden) {
        this.schedulerTimer = window.setInterval(() => this.runScheduler(), SCHEDULER_INTERVAL_MS);
      }
    } catch {
      // Allow future start() calls to retry cleanly instead of staying permanently wedged!
      this.initPromise = null;
      this.ctx = null;
      this.isLiveGraphReady = false;
      this.state.started = true;
    }
  }

  private computeFftBandEdges(sampleRate: number, binCount: number): void {
    if (this.fftEdgesSampleRate === sampleRate) return;
    this.fftEdgesSampleRate = sampleRate;
    const nyquist = sampleRate * 0.5;
    const minHz = 32;
    const maxHz = Math.min(14500, nyquist * 0.92);
    const ratio = maxHz / minHz;

    for (let i = 0; i <= FFT_BAND_COUNT; i++) {
      const hz = minHz * Math.pow(ratio, i / FFT_BAND_COUNT);
      const bin = clamp(Math.floor((hz / nyquist) * binCount), 1, binCount - 1);
      this.fftBandEdges[i] = bin;
    }
  }

  private getSfxRouting(): SfxRoutingContext | null {
    if (!this.ctx || !this.sfxBus) return null;
    return {
      ctx: this.ctx,
      sfxBus: this.sfxBus,
      sfxReverbSend: this.sfxReverbSend,
      sfxDelaySend: this.sfxDelaySend,
      sfxDriveBus: this.sfxDriveBus,
      whiteNoiseBuffer: this.whiteNoiseBuffer,
      pinkNoiseBuffer: this.pinkNoiseBuffer,
    };
  }

  private ensureResumed(): void {
    if (this.disposed) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getEffectiveBpm(track: TrackSpec): number {
    return Math.round(track.bpm * TEMPO_NUDGE_STEPS[this.tempoNudgeIdx] * 10) / 10;
  }

  private getAvailableTrackCount(): number {
    return this.bonusTrackUnlocked ? TRACKS.length : TRACKS.length - 1;
  }

  // ---- Public Controls ----

  setSpeakerPositions(positions: THREE.Vector3[]): void {
    this.acoustics.setSpeakerPositions(positions);
  }

  toggleMute(): boolean {
    this.ensureResumed();
    this.state.muted = !this.state.muted;
    this.applyMasterGain();
    return this.state.muted;
  }

  /** Set mute explicitly (e.g. restoring a saved preference) without resuming the AudioContext. */
  setMuted(muted: boolean): void {
    this.state.muted = muted;
    this.applyMasterGain();
  }

  setVolume(v: number): void {
    this.ensureResumed();
    this.state.volume = clamp01(v);
    this.applyMasterGain();
  }

  unlockBonusTrack(): boolean {
    if (this.bonusTrackUnlocked) return false;
    this.bonusTrackUnlocked = true;
    return true;
  }

  private fadeOutLingeringVoices(now: number): void {
    for (const entry of this.activeLongVoices) {
      if (entry.endTime <= now) {
        this.activeLongVoices.delete(entry);
        continue;
      }
      try {
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setTargetAtTime(0.0005, now, 0.045);
        for (let i = 0; i < entry.sources.length; i++) {
          try {
            entry.sources[i].stop(now + 0.18);
          } catch {
            // Already stopped
          }
        }
      } catch {
        // Ignore stale node
      }
      this.activeLongVoices.delete(entry);
    }
  }

  cycleTrack(): string {
    this.ensureResumed();
    const count = this.getAvailableTrackCount();
    const nextIndex = (this.state.trackIndex + 1) % count;
    const track = TRACKS[nextIndex];
    this.state.trackIndex = nextIndex;
    this.state.trackName = track.name;
    this.tempoNudgeIdx = 0;
    this.state.bpm = this.getEffectiveBpm(track);

    // Jump cleanly into the energetic drop of the new track without flickering isDrop off
    this.currentStep = INITIAL_STEP;
    this.fallbackStepFloat = INITIAL_STEP;
    this.state.isDrop = true;
    this.state.section = 'drop';
    this.state.buildupProgress = 0;
    this.lastSection = 'drop';

    if (this.ctx) {
      const now = this.ctx.currentTime;
      // Smoothly fade out any lingering 2-bar pads or buildup risers from the previous track
      this.fadeOutLingeringVoices(now);

      // Reset nextStepTime strictly >= now so rawStep stays >= INITIAL_STEP (no bar-7 flicker!)
      this.nextStepTime = now + 0.035;

      // Reset DJ buildup filter cleanly
      if (this.djFilterNode) {
        this.djFilterNode.frequency.cancelScheduledValues(now);
        this.djFilterNode.frequency.setTargetAtTime(20, now, 0.03);
      }

      // Brief smooth DJ crossfade dip & recovery
      if (this.trackCrossfadeGain) {
        const g = this.trackCrossfadeGain.gain;
        g.cancelScheduledValues(now);
        g.setTargetAtTime(0.42, now, 0.025);
        g.setTargetAtTime(1.0, now + 0.09, 0.055);
      }

      if (this.delayNode) {
        const dottedEighth = (60 / this.state.bpm) * 0.75;
        this.delayNode.delayTime.setTargetAtTime(dottedEighth, now, 0.08);
      }
      if (this.delayFeedback) {
        const fb =
          track.style === 'techno'
            ? 0.44
            : track.style === 'dnb'
              ? 0.34
              : track.style === 'synthwave'
                ? 0.38
                : 0.32;
        this.delayFeedback.gain.setTargetAtTime(fb, now, 0.08);
      }

      const routing = this.getSfxRouting();
      if (routing) playTrackSwitchWhoosh(routing);
    }

    return track.name;
  }

  /**
   * Interactive DJ Booth Control: Triggers a live 2-bar high-energy filter buildup
   * (bars 6 & 7) that sweeps into a massive bar-8 drop with dropTriggered = true!
   */
  triggerBuildupDrop(): void {
    this.ensureResumed();
    const track = TRACKS[this.state.trackIndex];
    const effBpm = this.getEffectiveBpm(track);
    const stepDur = 60 / effBpm / 4;
    const buildupStartStep = 6 * STEPS_PER_BAR;

    this.currentStep = buildupStartStep;
    this.fallbackStepFloat = buildupStartStep;
    this.state.isDrop = false;
    this.state.section = 'buildup';
    this.state.buildupProgress = 0;
    this.lastSection = 'buildup';

    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.fadeOutLingeringVoices(now);
      this.nextStepTime = now + 0.03;

      // Sweeping DJ Booth high-pass filter rise that snaps wide open on the bar-8 drop!
      if (this.djFilterNode) {
        const dropDur = stepDur * 32;
        const f = this.djFilterNode.frequency;
        f.cancelScheduledValues(now);
        f.setValueAtTime(120, now);
        f.exponentialRampToValueAtTime(1450, now + dropDur * 0.92);
        f.setTargetAtTime(20, now + dropDur * 0.97, 0.015);
      }
    }
  }

  /**
   * Interactive DJ Booth Control: Nudges playback tempo across ±8% steps and returns the new BPM.
   */
  nudgeTempo(): number {
    this.ensureResumed();
    this.tempoNudgeIdx = (this.tempoNudgeIdx + 1) % TEMPO_NUDGE_STEPS.length;
    const track = TRACKS[this.state.trackIndex];
    const nextBpm = this.getEffectiveBpm(track);
    this.state.bpm = nextBpm;

    if (this.ctx && this.delayNode) {
      const dottedEighth = (60 / nextBpm) * 0.75;
      this.delayNode.delayTime.setTargetAtTime(dottedEighth, this.ctx.currentTime, 0.06);
    }
    return nextBpm;
  }

  /**
   * Interactive DJ Booth Control: Fires beat-quantized cue pad FX aligned to the next 16th-note step.
   */
  triggerCuePad(padIndex: number): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (!routing || !this.ctx) return;
    const now = this.ctx.currentTime;
    const quantizedTime =
      this.isLiveGraphReady && this.nextStepTime > now && this.nextStepTime - now < 0.2
        ? this.nextStepTime
        : now;
    playCuePadFx(routing, padIndex, quantizedTime);
  }

  // ---- Interactive SFX (all call ensureResumed() & route strictly to isolated sfxBus) ----

  playDoorSfx(opening: boolean): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playDoorSfx(routing, opening);
  }

  playDrinkSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playDrinkSfx(routing);
  }

  playUiSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playUiSfx(routing);
  }

  playCameraFlashSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playCameraFlashSfx(routing);
  }

  playHypeCannonSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playHypeCannonSfx(routing);
  }

  playBouncerEscortSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playBouncerEscortSfx(routing);
  }

  playCoatCheckSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playCoatCheckSfx(routing);
  }

  playCarHornSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playCarHornSfx(routing);
  }

  playLightingSwitchSfx(): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playLightingSwitchSfx(routing);
  }

  playSfx(sfx: SfxId): void {
    this.ensureResumed();
    const routing = this.getSfxRouting();
    if (routing) playNamedSfx(routing, sfx);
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
    intoxication: number = 0,
    arcadeDoorOpenness: number = 0,
    rubyDoorOpenness: number = 0,
    koDazeLevel: number = 0
  ): AudioReactiveState {
    const safeDt = dt >= 0 && dt < 0.25 ? dt : 0.016;
    const track = TRACKS[this.state.trackIndex];
    const effBpm = this.getEffectiveBpm(track);
    this.state.bpm = effBpm;
    const stepDuration = 60 / effBpm / 4;

    // 1. Acoustic zone classification
    const zone = classifyAcousticZone(playerPos);
    this.state.acousticZone = zone;

    // 2. Accurate musical beat, bar, and section clock
    const ctx = this.ctx;
    const liveRunning = this.isLiveGraphReady && ctx !== null && ctx.state === 'running';

    let stepFloat: number;
    if (liveRunning && ctx) {
      const timeUntilNext = Math.max(0, this.nextStepTime - ctx.currentTime);
      const stepsAhead = Math.min(4, timeUntilNext / stepDuration);
      const rawStep = this.currentStep - stepsAhead;
      stepFloat = ((rawStep % TOTAL_STEPS) + TOTAL_STEPS) % TOTAL_STEPS;
      // Guard right after cycleTrack() jump so bar 8 never wraps back to bar 7
      if (this.lastSection === 'drop' && this.currentStep === INITIAL_STEP && stepFloat < INITIAL_STEP) {
        stepFloat = INITIAL_STEP;
      }
      this.fallbackStepFloat = stepFloat;
    } else {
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

    const isBreakdown = currentBarIdx === 4 || currentBarIdx === 5;
    const isBuildup = currentBarIdx === 6 || currentBarIdx === 7;
    const isDrop = currentBarIdx >= DROP_START_BAR;
    const section: AudioReactiveState['section'] = isDrop
      ? 'drop'
      : isBuildup
        ? 'buildup'
        : isBreakdown
          ? 'breakdown'
          : 'groove';

    this.state.isDrop = isDrop;
    this.state.section = section;
    this.state.buildupProgress = isBuildup
      ? clamp01((currentBarIdx - 6 + this.state.barPhase) * 0.5)
      : 0;
    this.state.dropTriggered = section === 'drop' && this.lastSection !== 'drop';
    this.lastSection = section;

    // 3. Real-time 32-band logarithmic FFT spectrum + rhythmic band metrics
    const beatP = this.state.beatPhase;
    const kickEnv = isBreakdown
      ? Math.pow(1 - beatP, 4.0) * 0.35
      : Math.pow(1 - beatP, 3.2) * (isDrop ? 0.96 : 0.78);
    const offbeatPhase = (beatP + 0.5) % 1;
    const hatEnv = Math.pow(1 - offbeatPhase, 4.0) * (isDrop ? 0.72 : 0.45);
    const buildupBoost = this.state.buildupProgress;

    let rawBass = kickEnv;
    let rawMid = 0.28 + 0.35 * Math.sin(this.state.barPhase * Math.PI * 2) * 0.5 + buildupBoost * 0.45;
    let rawHigh = hatEnv + buildupBoost * 0.42;

    const fftAttack = 1 - Math.exp(-safeDt * 32);
    const fftRelease = 1 - Math.exp(-safeDt * 9.5);
    const bands = this.state.fftBands;
    let usedLiveFft = false;

    if (liveRunning && ctx && this.analyser) {
      this.analyser.getByteFrequencyData(this.freqData);
      const binCount = this.freqData.length;
      this.computeFftBandEdges(ctx.sampleRate, binCount);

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

      if (fftBass + fftMid + fftHigh > 0.02) {
        usedLiveFft = true;
        rawBass = clamp01(fftBass * 0.78 + kickEnv * 0.25);
        rawMid = clamp01(fftMid * 0.85 + rawMid * 0.15);
        rawHigh = clamp01(fftHigh * 0.82 + hatEnv * 0.2);

        // Fill preallocated 32 logarithmic FFT bands (zero heap allocations)
        for (let b = 0; b < FFT_BAND_COUNT; b++) {
          const startBin = this.fftBandEdges[b];
          const endBin = Math.max(startBin, this.fftBandEdges[b + 1]);
          let sum = 0;
          let peak = 0;
          for (let k = startBin; k <= endBin; k++) {
            const v = this.freqData[k];
            sum += v;
            if (v > peak) peak = v;
          }
          const avg = sum / (endBin - startBin + 1);
          // Slight treble lift so upper bands stay vivid on LED wall
          const scale = 1.0 / (215 - (b / FFT_BAND_COUNT) * 95);
          const target = clamp01((avg * 0.62 + peak * 0.38) * scale);
          const prev = bands[b];
          bands[b] = prev + (target - prev) * (target > prev ? fftAttack : fftRelease);
        }
      }
    }

    if (!usedLiveFft) {
      // Procedural 32-band beat-synced fallback when silent / pre-start
      for (let b = 0; b < FFT_BAND_COUNT; b++) {
        const norm = b / (FFT_BAND_COUNT - 1);
        const bassW = Math.max(0, 1 - norm * 2.4);
        const midW = Math.max(0, 1 - Math.abs(norm - 0.45) * 2.4);
        const highW = Math.max(0, (norm - 0.4) * 1.65);
        const harmonic = 0.5 + 0.5 * Math.sin(beatFloat * 3.14159 + b * 0.55);
        const target = clamp01(
          bassW * rawBass * 0.95 +
            midW * rawMid * 0.78 +
            highW * rawHigh * 0.85 +
            harmonic * 0.12 * (isDrop ? 1.2 : 0.8)
        );
        const prev = bands[b];
        bands[b] = prev + (target - prev) * (target > prev ? fftAttack : fftRelease);
      }
    }

    // Fast attack, smooth musical release
    const attackAlpha = 1 - Math.exp(-safeDt * 28);
    const releaseAlpha = 1 - Math.exp(-safeDt * 8.0);

    this.smoothedBass +=
      (rawBass - this.smoothedBass) * (rawBass > this.smoothedBass ? attackAlpha : releaseAlpha);
    this.smoothedMid +=
      (rawMid - this.smoothedMid) * (rawMid > this.smoothedMid ? attackAlpha : releaseAlpha);
    this.smoothedHigh +=
      (rawHigh - this.smoothedHigh) * (rawHigh > this.smoothedHigh ? attackAlpha : releaseAlpha);

    const rawEnergy = clamp01(
      this.smoothedBass * 0.48 +
        this.smoothedMid * 0.32 +
        this.smoothedHigh * 0.2 +
        (isDrop ? 0.08 : 0)
    );
    this.smoothedEnergy += (rawEnergy - this.smoothedEnergy) * (1 - Math.exp(-safeDt * 12));

    this.state.bass = clamp01(this.smoothedBass);
    this.state.mid = clamp01(this.smoothedMid);
    this.state.high = clamp01(this.smoothedHigh);
    this.state.energy = clamp01(this.smoothedEnergy);

    // 4. Spatial Acoustics, Door Muffling, L/R Speaker Panning, Ruby Vault & Intoxication
    if (
      this.ctx &&
      this.muffleFilter &&
      this.muffleBassShelf &&
      this.musicSpatialGain &&
      this.musicPanner
    ) {
      const nodes: AcousticGraphNodes = {
        ctx: this.ctx,
        muffleFilter: this.muffleFilter,
        muffleBassShelf: this.muffleBassShelf,
        musicPanner: this.musicPanner,
        musicSpatialGain: this.musicSpatialGain,
        reverbSend: this.reverbSend,
        crowdGain: this.crowdGain,
        crowdFilter: this.crowdFilter,
        streetGain: this.streetGain,
        trafficGain: this.trafficGain,
        rubyLayerGain: this.rubyLayerGain,
        rubyVaultFilter: this.rubyVaultFilter,
        rubyPanner: this.rubyPanner,
        koRingGain: this.koRingGain,
      };
      this.acoustics.update(
        nodes,
        safeDt,
        playerPos,
        playerForward,
        {
          extOpen: clamp01(exteriorDoorOpenness),
          vestOpen: clamp01(vestibuleDoorOpenness),
          backstageOpen: clamp01(backstageDoorOpenness),
          restroomsOpen: clamp01(restroomsDoorOpenness),
          arcadeOpen: clamp01(arcadeDoorOpenness),
          rubyOpen: clamp01(rubyDoorOpenness),
        },
        clamp01(intoxication),
        zone,
        clamp01(koDazeLevel)
      );
    }

    return this.state;
  }

  private applyMasterGain(timeConstant = 0.03): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.state.muted ? 0 : this.state.volume * this.closingDuck;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
  }

  /**
   * Fade the whole mix towards `level` (0..1 of the player's volume) for the
   * closing-time house-lights sequence. Separate from the volume setting, so the
   * player's saved preference is untouched; call with 1 to restore.
   */
  setClosingDuck(level: number): void {
    this.closingDuck = clamp01(level);
    this.applyMasterGain(level < 1 ? 1.2 : 0.05);
  }

  // ---- Lookahead 16th-Note Music Sequencer ----

  private runScheduler(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.disposed) return;

    const track = TRACKS[this.state.trackIndex];
    const effBpm = this.getEffectiveBpm(track);
    const stepDur = 60 / effBpm / 4;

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
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const isDrop = bar >= DROP_START_BAR;
    const isBreakdown = bar === 4 || bar === 5;
    const isBuildup = bar === 6 || bar === 7;
    const isLastBeatBeforeDrop = bar === 7 && s >= 12;

    if (track.style === 'deephouse') {
      this.scheduleDeepHouseStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    } else if (track.style === 'techno') {
      this.scheduleTechnoStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    } else if (track.style === 'synthwave') {
      this.scheduleSynthwaveStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    } else if (track.style === 'ukgarage') {
      this.scheduleUkGarageStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    } else {
      this.scheduleDnbStep(bar, s, time, stepDur, isDrop, isBreakdown, isBuildup, isLastBeatBeforeDrop);
    }

    // Ruby Room localized minimal-techno vault layer (only scheduled when audible!)
    if (this.acoustics.rubyLayerActive) {
      this.scheduleRubyMinimalStep(bar, s, time, stepDur);
    }

    // Shared tension riser sweep across buildup bars 6 & 7
    if (bar === 6 && s === 0) {
      this.triggerRiser(time, stepDur * 31, track.style === 'techno' || track.style === 'dnb' ? 0.22 : 0.16);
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

    if (s % 4 === 0 && !isBreakdown && !isLastBeatBeforeDrop) {
      const kickVol = isDrop ? 0.95 : isBuildup ? 0.65 : 0.85;
      this.triggerKick(time, kickVol, 146, 44, 0.34, false);
      this.triggerSidechain(time, stepDur * 3.3, isDrop ? 0.3 : 0.45);
    }

    if ((s === 4 || s === 12) && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerClap(time, isDrop ? 0.48 : 0.38);
    }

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

    if (!isBreakdown && !isLastBeatBeforeDrop) {
      if (s % 4 === 2) {
        this.triggerHiHat(time, true, isDrop ? 0.24 : 0.18, 7600);
      } else if (s % 2 === 1) {
        this.triggerHiHat(time, false, isDrop ? 0.11 : 0.075, 9200);
      }
    }

    if (!isLastBeatBeforeDrop) {
      const bassStep = (bar % 2) * 16 + s;
      const bassNote = DH_BASS[bassStep];
      if (bassNote >= 0 && (!isBreakdown || s % 4 === 0)) {
        const vol = isBreakdown ? 0.24 : isDrop ? 0.54 : 0.44;
        const cutoff = isBreakdown ? 220 : isDrop ? 440 : 340;
        this.triggerFmBass(time, midiToHz(bassNote), stepDur * 2.1, vol, cutoff);
      }
    }

    const stabSteps = bar % 2 === 0 ? s === 0 || s === 6 || s === 11 : s === 3 || s === 10;
    if (stabSteps) {
      const cutoff = isDrop ? 2100 : isBuildup ? 1500 + (bar - 6) * 600 : 1250;
      this.triggerRhodesChord(time, chord, stepDur * 3.8, isDrop ? 0.22 : 0.19, cutoff);
    }

    if (isDrop) {
      const arpMidi = DH_ARP[s];
      if (arpMidi >= 0) {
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
    if (s % 4 === 0 && !isBreakdown && !isLastBeatBeforeDrop) {
      const kickVol = isDrop ? 0.98 : isBuildup ? 0.72 : 0.88;
      this.triggerKick(time, kickVol, 172, 46, 0.3, true);
      this.triggerSidechain(time, stepDur * 3.1, isDrop ? 0.24 : 0.42);
    }

    if ((s % 4 === 2 || s % 4 === 3) && !isBreakdown && !isBuildup) {
      this.triggerTechnoRumble(time, stepDur * 1.15, isDrop ? 0.34 : 0.24);
    }

    if (!isBreakdown && !isLastBeatBeforeDrop) {
      if (s % 4 === 2) {
        this.triggerHiHat(time, true, isDrop ? 0.26 : 0.19, 6400);
      } else {
        const accent = s % 2 === 1 ? 0.13 : 0.08;
        this.triggerHiHat(time, false, isDrop ? accent * 1.15 : accent, 7200);
      }
      if (isDrop && s % 2 === 0) {
        this.triggerHiHat(time, false, 0.075, 10800);
      }
    }

    if ((s === 4 || s === 12) && !isBreakdown && !isBuildup) {
      this.triggerClap(time, isDrop ? 0.42 : 0.32);
    }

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

    if (!isLastBeatBeforeDrop) {
      const note = TECHNO_ACID_NOTES[s];
      const accent = TECHNO_ACID_ACCENTS[s];
      const phrasePos = (bar * 16 + s) / TOTAL_STEPS;
      let baseCutoff = 380 + Math.sin(phrasePos * Math.PI * 4) * 180;
      if (isBreakdown) baseCutoff = 460 + (bar - 4) * 160;
      if (isBuildup) baseCutoff = 700 + ((bar - 6) * 16 + s) * 48;
      if (isDrop) baseCutoff = 680 + Math.sin((bar - 8 + s / 16) * Math.PI * 0.75) * 420 + 260;

      const vol = isBreakdown ? 0.22 : isDrop ? 0.36 : 0.28;
      this.triggerAcid303(time, midiToHz(note), stepDur * 0.92, vol, baseCutoff, accent);
    }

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

    if (s % 4 === 0 && !isBreakdown && !isLastBeatBeforeDrop) {
      const kickVol = isDrop ? 0.94 : isBuildup ? 0.68 : 0.84;
      this.triggerKick(time, kickVol, 155, 48, 0.32, false);
      this.triggerSidechain(time, stepDur * 3.3, isDrop ? 0.28 : 0.45);
    }

    if ((s === 4 || s === 12) && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerSnare(time, isDrop ? 0.52 : 0.42, true);
    }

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

    if (!isBreakdown && !isLastBeatBeforeDrop) {
      if (s % 4 === 2) {
        this.triggerHiHat(time, true, isDrop ? 0.2 : 0.14, 8200);
      } else if (s % 2 === 0) {
        this.triggerHiHat(time, false, 0.09, 9500);
      }
    }

    if (s % 2 === 0 && !isLastBeatBeforeDrop) {
      const midi = s % 4 === 2 ? bassRoot + 12 : bassRoot;
      const cutoff = isBreakdown ? 360 : isDrop ? 1280 : 880;
      const vol = isBreakdown ? 0.2 : isDrop ? 0.38 : 0.32;
      this.triggerSynthwaveBass(time, midiToHz(midi), stepDur * 1.75, vol, cutoff);
    }

    if (!isLastBeatBeforeDrop && (isDrop || isBuildup || s % 2 === 0)) {
      const arpNote = arpSeq[s % arpSeq.length];
      const vol = isDrop ? 0.14 : isBuildup ? 0.12 : 0.09;
      const cutoff = isDrop ? 3800 : isBuildup ? 2600 + (bar - 6) * 900 : 2100;
      this.triggerNeonArp(time, midiToHz(arpNote), stepDur * 1.15, vol, cutoff);
    }

    if (bar % 2 === 0 && s === 0) {
      const padVol = isDrop ? 0.24 : 0.21;
      const padCutoff = isDrop ? 2400 : isBreakdown ? 1450 : 1800;
      this.triggerDetunedPad(time, padChord, stepDur * 30.5, padVol, padCutoff);
    }
  }

  // ---- Track 3: Midnight Two-Step — UK Garage (130 BPM) ----

  private scheduleUkGarageStep(
    bar: number,
    s: number,
    time: number,
    stepDur: number,
    isDrop: boolean,
    isBreakdown: boolean,
    isBuildup: boolean,
    isLastBeatBeforeDrop: boolean
  ): void {
    const chordIdx = Math.floor(bar / 2) % UKG_CHORDS.length;
    const chord = UKG_CHORDS[chordIdx];

    // Iconic UKG 2-step syncopated kick pattern (steps 0, 10, plus ghost 7 on alternate bars)
    const isKickStep = s === 0 || s === 10 || (isDrop && bar % 2 === 1 && s === 6);
    if (isKickStep && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerKick(time, isDrop ? 0.92 : 0.8, 152, 46, 0.24, false);
      this.triggerSidechain(time, stepDur * 2.6, isDrop ? 0.36 : 0.5);
    }

    // Crisp tight garage snare on beats 2 & 4 + shuffled ghost rims
    if ((s === 4 || s === 12) && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerSnare(time, isDrop ? 0.48 : 0.38, false);
    } else if ((s === 7 || s === 15) && isDrop && !isLastBeatBeforeDrop) {
      this.triggerClap(time, 0.19);
    }

    if (isBuildup) {
      if (bar === 6 && s % 2 === 0) {
        this.triggerSnare(time, 0.18 + (s / 16) * 0.16, false);
      } else if (bar === 7) {
        this.triggerSnare(time, 0.24 + (s / 16) * 0.26, false);
      }
    }

    // Swung skippy UKG hi-hat groove
    if (!isBreakdown && !isLastBeatBeforeDrop) {
      if (s === 2 || s === 10 || s === 14) {
        this.triggerHiHat(time, true, isDrop ? 0.22 : 0.16, 8600);
      } else if (s % 2 === 1 || s === 6) {
        this.triggerHiHat(time, false, isDrop ? 0.11 : 0.075, 10200);
      }
    }

    // Warm bouncy organ/FM sub-bass
    if (!isLastBeatBeforeDrop) {
      const bassStep = (bar % 2) * 16 + s;
      const bassNote = UKG_BASS[bassStep];
      if (bassNote >= 0 && (!isBreakdown || s % 4 === 0)) {
        const vol = isBreakdown ? 0.26 : isDrop ? 0.56 : 0.46;
        this.triggerFmBass(time, midiToHz(bassNote), stepDur * 2.2, vol, isDrop ? 560 : 380);
      }
    }

    // Syncopated soulful Rhodes/organ garage stabs
    if ((s === 0 || s === 3 || s === 9 || (bar % 2 === 1 && s === 14)) && !isLastBeatBeforeDrop) {
      const cutoff = isDrop ? 2500 : isBuildup ? 1800 + (bar - 6) * 550 : 1450;
      this.triggerRhodesChord(time, chord, stepDur * 2.6, isDrop ? 0.21 : 0.17, cutoff);
    }

    // Bright chopped vocal-style pluck in drop
    if (isDrop) {
      const chop = UKG_CHOPS[s];
      if (chop >= 0) {
        const transpose = chordIdx === 1 ? -4 : chordIdx === 2 ? -7 : chordIdx === 3 ? -5 : 0;
        this.triggerShimmerPluck(time, midiToHz(chop + transpose), stepDur * 1.25, 0.12);
      }
    }
  }

  // ---- Track 4 (Unlockable): Velvet After-Hours — Liquid Drum & Bass (172 BPM) ----

  private scheduleDnbStep(
    bar: number,
    s: number,
    time: number,
    stepDur: number,
    isDrop: boolean,
    isBreakdown: boolean,
    isBuildup: boolean,
    isLastBeatBeforeDrop: boolean
  ): void {
    const chordIdx = Math.floor(bar / 2) % DNB_PADS.length;
    const padChord = DNB_PADS[chordIdx];

    // Classic rolling DnB breakbeat kick (steps 0 and 10, plus ghost 14 on every 4th bar)
    const isKick = s === 0 || s === 10 || (isDrop && bar % 4 === 3 && s === 14);
    if (isKick && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerKick(time, isDrop ? 0.94 : 0.82, 168, 52, 0.2, true);
      this.triggerSidechain(time, stepDur * 2.4, isDrop ? 0.34 : 0.48);
    }

    // Punchy liquid DnB snare on steps 4 & 12 + ghost shuffle on 7 & 9
    if ((s === 4 || s === 12) && !isBreakdown && !isLastBeatBeforeDrop) {
      this.triggerSnare(time, isDrop ? 0.56 : 0.44, false);
    } else if ((s === 7 || s === 9) && isDrop && !isLastBeatBeforeDrop) {
      this.triggerSnare(time, 0.17, false);
    }

    if (isBuildup) {
      if (bar === 6 && s % 2 === 0) {
        this.triggerSnare(time, 0.2 + (s / 16) * 0.18, false);
      } else if (bar === 7) {
        this.triggerSnare(time, 0.26 + (s / 16) * 0.28, false);
      }
    }

    // Rapid rolling 16th liquid shaker/hats
    if (!isBreakdown && !isLastBeatBeforeDrop) {
      if (s % 4 === 2) {
        this.triggerHiHat(time, true, isDrop ? 0.21 : 0.15, 8400);
      } else {
        this.triggerHiHat(time, false, s % 2 === 0 ? 0.11 : 0.075, 10400);
      }
    }

    // Deep liquid Reese/sub bass
    if (!isLastBeatBeforeDrop) {
      const bassStep = (bar % 2) * 16 + s;
      const bassNote = DNB_BASS[bassStep];
      if (bassNote >= 0) {
        const vol = isBreakdown ? 0.24 : isDrop ? 0.44 : 0.36;
        const cutoff = isDrop ? 920 : 540;
        this.triggerSynthwaveBass(time, midiToHz(bassNote), stepDur * 5.2, vol, cutoff);
      }
    }

    // Lush atmospheric liquid DnB pads every 2 bars
    if (bar % 2 === 0 && s === 0) {
      this.triggerDetunedPad(time, padChord, stepDur * 30.5, isDrop ? 0.21 : 0.23, isDrop ? 2600 : 1700);
    }

    // Crystalline liquid pluck arp during drops & breakdowns
    if ((isDrop || isBreakdown) && !isLastBeatBeforeDrop) {
      const pluckNote = DNB_PLUCK[s];
      if (pluckNote >= 0) {
        this.triggerShimmerPluck(time, midiToHz(pluckNote), stepDur * 1.6, isBreakdown ? 0.095 : 0.125);
      }
    }
  }

  // ---- Ruby Room Localized Underground Minimal-Techno Vault Layer ----

  private scheduleRubyMinimalStep(bar: number, s: number, time: number, stepDur: number): void {
    const ctx = this.ctx;
    const bus = this.rubyLayerBus;
    if (!ctx || !bus) return;

    // Hypnotic tight minimal vault kick on every quarter note
    if (s % 4 === 0) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(132, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(0.74, time + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0008, time + 0.24);
      osc.connect(g);
      g.connect(bus);
      disconnectOnEnd(osc, [osc, g]);
      osc.start(time);
      osc.stop(time + 0.26);
    }

    // Crisp minimal metallic rim/hat click on off-beats
    if ((s % 4 === 2 || s === 7 || s === 15) && this.whiteNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(s % 4 === 2 ? 7800 : 3200, time);
      bp.Q.value = s % 4 === 2 ? 1.8 : 4.2;
      const g = ctx.createGain();
      const dur = s % 4 === 2 ? 0.065 : 0.025;
      g.gain.setValueAtTime(0.0008, time);
      g.gain.linearRampToValueAtTime(s % 4 === 2 ? 0.16 : 0.11, time + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0006, time + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(bus);
      disconnectOnEnd(src, [src, bp, g]);
      src.start(time, Math.random() * 0.7, dur + 0.01);
    }

    // Deep hypnotic minimal sub-pulse
    const subNote = RUBY_SUB_NOTES[s];
    if (subNote >= 0) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToHz(subNote), time);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, time);
      const g = ctx.createGain();
      const dur = stepDur * 1.4;
      g.gain.setValueAtTime(0.0008, time);
      g.gain.linearRampToValueAtTime(0.32, time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0006, time + dur);
      osc.connect(lp);
      lp.connect(g);
      g.connect(bus);
      disconnectOnEnd(osc, [osc, lp, g]);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }

    // Dark minimal dub chord stab on syncopated beats
    if ((bar % 2 === 0 && s === 6) || (bar % 2 === 1 && s === 10)) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1450, time);
      lp.frequency.exponentialRampToValueAtTime(340, time + stepDur * 2.4);
      lp.Q.value = 3.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, time);
      g.gain.linearRampToValueAtTime(0.11, time + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0006, time + stepDur * 2.4);
      lp.connect(g);
      g.connect(bus);
      const nodes: AudioNode[] = [lp, g];
      let lastOsc: OscillatorNode | null = null;
      for (let i = 0; i < RUBY_STAB_CHORD.length; i++) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(midiToHz(RUBY_STAB_CHORD[i]), time);
        o.detune.setValueAtTime((i - 1.5) * 7, time);
        o.connect(lp);
        o.start(time);
        o.stop(time + stepDur * 2.5);
        nodes.push(o);
        lastOsc = o;
      }
      if (lastOsc) disconnectOnEnd(lastOsc, nodes);
    }
  }

  // ---- Procedural Synth & Drum Voices (All with .disconnect() on onended!) ----

  private triggerSidechain(time: number, releaseDur: number, duckLevel: number): void {
    const sc = this.sidechainBus;
    if (!sc) return;
    // Avoid discontinuous click jumps: only anchor at 1.0 if previous release finished cleanly
    sc.gain.cancelScheduledValues(time);
    if (time >= this.lastSidechainEndTime) {
      sc.gain.setValueAtTime(1.0, time);
    }
    sc.gain.linearRampToValueAtTime(duckLevel, time + 0.01);
    const endTime = time + Math.max(0.05, releaseDur);
    sc.gain.exponentialRampToValueAtTime(1.0, endTime);
    this.lastSidechainEndTime = endTime;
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
    const bus = hardDrive && this.drumDriveBus ? this.drumDriveBus : this.drumBus;
    if (!ctx || !bus || !this.drumBus) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.052);
    osc.frequency.exponentialRampToValueAtTime(endHz * 0.82, time + decay);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0008, time + decay);

    // Subtle punch click transient routed cleanly to drumBus
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(hardDrive ? 2400 : 1650, time);
    clickOsc.frequency.exponentialRampToValueAtTime(220, time + 0.015);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(volume * (hardDrive ? 0.3 : 0.2), time);
    clickGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.018);

    osc.connect(env);
    env.connect(bus);
    clickOsc.connect(clickGain);
    clickGain.connect(this.drumBus);

    disconnectOnEnd(osc, [osc, env]);
    disconnectOnEnd(clickOsc, [clickOsc, clickGain]);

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
    disconnectOnEnd(osc, [osc, noise, lp, gain]);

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
    disconnectOnEnd(src, [src, hp, bp, env]);
    src.start(time, Math.random() * 0.8, dur + 0.02);
  }

  private triggerClap(time: number, volume: number): void {
    const ctx = this.ctx;
    const bus = this.drumBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer) return;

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

    const allNodes: AudioNode[] = [bp, out];
    let lastSrc: AudioBufferSourceNode | null = null;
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
      allNodes.push(src, g);
      lastSrc = src;
    }
    if (lastSrc) disconnectOnEnd(lastSrc, allNodes);
  }

  private triggerSnare(time: number, volume: number, gatedReverb: boolean): void {
    const ctx = this.ctx;
    const bus = this.drumBus;
    if (!ctx || !bus || !this.whiteNoiseBuffer) return;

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
    disconnectOnEnd(body, [body, bodyGain]);
    body.start(time);
    body.stop(time + 0.13);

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
    disconnectOnEnd(noise, [noise, hp, nGain]);
    noise.start(time, Math.random() * 0.8, totalDur + 0.02);
  }

  private triggerFmBass(
    time: number,
    freq: number,
    dur: number,
    volume: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    const bus = this.sidechainBus;
    if (!ctx || !bus) return;

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);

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
    disconnectOnEnd(carrier, [carrier, mod, modDepth, lp, env]);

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

    const nodes: AudioNode[] = [lp, env];
    let lastOsc: OscillatorNode | null = null;
    for (let i = 0; i < midiNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(midiNotes[i]), time);
      osc.detune.setValueAtTime((i - 2) * 5.5, time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.03);
      nodes.push(osc);
      lastOsc = osc;
    }
    if (lastOsc) disconnectOnEnd(lastOsc, nodes);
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
    disconnectOnEnd(osc, [osc, env]);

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
    disconnectOnEnd(osc, [osc, filter, env]);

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

    const nodes: AudioNode[] = [bp, env];
    let lastOsc: OscillatorNode | null = null;
    for (let i = 0; i < midiNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(midiNotes[i]), time);
      osc.detune.setValueAtTime((i - 1.5) * 9, time);
      osc.connect(bp);
      osc.start(time);
      osc.stop(time + dur + 0.02);
      nodes.push(osc);
      lastOsc = osc;
    }
    if (lastOsc) disconnectOnEnd(lastOsc, nodes);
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
    disconnectOnEnd(osc1, [osc1, osc2, lp, env]);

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
    disconnectOnEnd(osc, [osc, lp, env]);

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

    const sources: AudioScheduledSourceNode[] = [];
    const allNodes: AudioNode[] = [lp, env];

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
      sources.push(oscA, oscB);
      allNodes.push(oscA, oscB);
    }

    const entry: ActiveLongVoice = { sources, gain: env, endTime: time + dur + 0.06 };
    this.activeLongVoices.add(entry);
    const lastOsc = sources[sources.length - 1];
    lastOsc.onended = () => {
      lastOsc.onended = null;
      this.activeLongVoices.delete(entry);
      for (let i = 0; i < allNodes.length; i++) {
        try {
          allNodes[i].disconnect();
        } catch {
          // Already disconnected
        }
      }
    };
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

    const entry: ActiveLongVoice = { sources: [src], gain: env, endTime: time + dur + 0.04 };
    this.activeLongVoices.add(entry);
    src.onended = () => {
      src.onended = null;
      this.activeLongVoices.delete(entry);
      try {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      } catch {
        // Already disconnected
      }
    };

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
    disconnectOnEnd(src, [src, hp, env]);

    src.start(time, 0, dur + 0.04);
  }

  // ---- Lifecycle Cleanup ----

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.detachGestureResumeHook();

    for (let i = 0; i < this.continuousSources.length; i++) {
      try {
        this.continuousSources[i].stop();
        this.continuousSources[i].disconnect();
      } catch {
        // Ignore already stopped sources
      }
    }
    this.continuousSources.length = 0;

    if (this.ctx) {
      this.fadeOutLingeringVoices(this.ctx.currentTime);
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }

    this.activeLongVoices.clear();
    this.acoustics.resetCache();
    this.initPromise = null;
    this.isLiveGraphReady = false;
  }
}
