import type { SfxId } from '../types';
import { disconnectOnEnd, midiToHz } from './tracks';

export interface SfxRoutingContext {
  ctx: AudioContext;
  sfxBus: GainNode;
  /** Isolated SFX wet reverb send -> sfxBus (NEVER feeds musicSumBus or analyser!) */
  sfxReverbSend: GainNode | null;
  /** Isolated SFX stereo delay send -> sfxBus (NEVER feeds musicSumBus or analyser!) */
  sfxDelaySend: GainNode | null;
  /** Preallocated shared waveshaper drive bus -> sfxBus (zero per-SFX WaveShaper allocations) */
  sfxDriveBus: GainNode | null;
  whiteNoiseBuffer: AudioBuffer | null;
  pinkNoiseBuffer: AudioBuffer | null;
}

export function playDoorSfx(r: SfxRoutingContext, opening: boolean): void {
  const { ctx, sfxBus: bus, whiteNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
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
  disconnectOnEnd(latchOsc, [latchOsc, latchGain]);
  latchOsc.start(now);
  latchOsc.stop(now + 0.048);

  // 2. Heavy wooden/acoustic door body thud
  const thudStart = now + (opening ? 0.015 : 0.045);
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
  disconnectOnEnd(thudOsc, [thudOsc, thudGain]);
  thudOsc.start(thudStart);
  thudOsc.stop(thudStart + 0.24);

  // 3. Air seal / heavy swing whoosh
  if (whiteNoiseBuffer) {
    const noise = ctx.createBufferSource();
    noise.buffer = whiteNoiseBuffer;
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
    disconnectOnEnd(noise, [noise, bp, nGain]);
    noise.start(now, Math.random() * 0.5, 0.21);
  }
}

export function playDrinkSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, whiteNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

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
    disconnectOnEnd(osc1, [osc1, osc2, gain]);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 0.085);
    osc2.stop(t + 0.085);
  }

  if (whiteNoiseBuffer) {
    const fizz = ctx.createBufferSource();
    fizz.buffer = whiteNoiseBuffer;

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
    disconnectOnEnd(fizz, [fizz, hp, bp, fizzGain]);
    fizz.start(now + 0.04, Math.random() * 0.6, 0.45);
  }
}

export function playUiSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus } = r;
  if (ctx.state !== 'running') return;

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
  disconnectOnEnd(osc, [osc, gain]);
  osc.start(now);
  osc.stop(now + 0.095);
}

export function playCameraFlashSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, whiteNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

  const shotOffsets = [0.0, 0.135, 0.285];
  for (let i = 0; i < shotOffsets.length; i++) {
    const jitter = i === 0 ? 0 : (Math.random() - 0.5) * 0.018;
    const t = now + shotOffsets[i] + jitter;
    const amp = i === 0 ? 1.0 : i === 1 ? 0.82 : 0.72;

    for (let p = 0; p < 2; p++) {
      const pt = t + p * 0.022;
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
      disconnectOnEnd(clickOsc, [clickOsc, clickGain]);
      clickOsc.start(pt);
      clickOsc.stop(pt + 0.024);

      if (whiteNoiseBuffer) {
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = whiteNoiseBuffer;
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
        disconnectOnEnd(nSrc, [nSrc, bp, nGain]);
        nSrc.start(pt, Math.random() * 0.9, 0.022);
      }
    }
  }

  // Xenon capacitor discharge pop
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
  disconnectOnEnd(popOsc, [popOsc, popGain]);
  popOsc.start(flashTime);
  popOsc.stop(flashTime + 0.052);

  if (whiteNoiseBuffer) {
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = whiteNoiseBuffer;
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
    disconnectOnEnd(snapSrc, [snapSrc, hp, snapGain]);
    snapSrc.start(flashTime, Math.random() * 0.7, 0.045);
  }

  // Capacitor recharge whine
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
  disconnectOnEnd(whineOsc, [whineOsc, whineGain]);
  whineOsc.start(whineStart);
  whineOsc.stop(whineStart + whineDur + 0.03);
}

export function playHypeCannonSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, sfxDriveBus, whiteNoiseBuffer, pinkNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

  if (whiteNoiseBuffer) {
    const jetDur = 1.65;
    const jetSrc = ctx.createBufferSource();
    jetSrc.buffer = whiteNoiseBuffer;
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
    if (sfxReverbSend) jetGain.connect(sfxReverbSend);
    disconnectOnEnd(jetSrc, [jetSrc, bp, jetGain]);
    jetSrc.start(now, Math.random() * 0.5);
    jetSrc.stop(now + jetDur + 0.04);

    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = whiteNoiseBuffer;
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
    disconnectOnEnd(hissSrc, [hissSrc, hp, hissGain]);
    hissSrc.start(now, Math.random() * 0.8);
    hissSrc.stop(now + 1.5);
  }

  // Sub-bass impact boom routed via shared sfxDriveBus (no per-SFX WaveShaperNode!)
  const subOsc = ctx.createOscillator();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(138, now);
  subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.54);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.001, now);
  subGain.gain.linearRampToValueAtTime(0.68, now + 0.01);
  subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.68);

  subOsc.connect(subGain);
  subGain.connect(sfxDriveBus ?? bus);
  disconnectOnEnd(subOsc, [subOsc, subGain]);
  subOsc.start(now);
  subOsc.stop(now + 0.72);

  if (pinkNoiseBuffer) {
    const cheerStart = now + 0.08;
    const cheerDur = 2.05;
    const cheerSrc = ctx.createBufferSource();
    cheerSrc.buffer = pinkNoiseBuffer;
    cheerSrc.loop = true;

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
    if (sfxReverbSend) cheerGain.connect(sfxReverbSend);
    disconnectOnEnd(cheerSrc, [cheerSrc, f1, f2, cheerGain]);

    cheerSrc.start(cheerStart, Math.random() * 1.2);
    cheerSrc.stop(cheerStart + cheerDur + 0.05);
  }
}

export function playBouncerEscortSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxDriveBus, whiteNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

  const impactOsc = ctx.createOscillator();
  impactOsc.type = 'sine';
  impactOsc.frequency.setValueAtTime(126, now);
  impactOsc.frequency.exponentialRampToValueAtTime(36, now + 0.26);

  const impactGain = ctx.createGain();
  impactGain.gain.setValueAtTime(0.001, now);
  impactGain.gain.linearRampToValueAtTime(0.62, now + 0.008);
  impactGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

  impactOsc.connect(impactGain);
  impactGain.connect(sfxDriveBus ?? bus);
  disconnectOnEnd(impactOsc, [impactOsc, impactGain]);
  impactOsc.start(now);
  impactOsc.stop(now + 0.38);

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
  disconnectOnEnd(snapOsc, [snapOsc, snapGain]);
  snapOsc.start(now);
  snapOsc.stop(now + 0.065);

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
  disconnectOnEnd(chirpOsc, [chirpOsc, chirpGain]);
  chirpOsc.start(chirpStart);
  chirpOsc.stop(chirpStart + 0.11);

  if (whiteNoiseBuffer) {
    const sqStart = chirpStart + 0.095;
    const sqDur = 0.22;
    const radioSrc = ctx.createBufferSource();
    radioSrc.buffer = whiteNoiseBuffer;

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
    disconnectOnEnd(radioSrc, [radioSrc, radioBp, radioGain]);
    radioSrc.start(sqStart, Math.random() * 0.8, sqDur + 0.02);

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
    disconnectOnEnd(tailOsc, [tailOsc, tailGain]);
    tailOsc.start(tailTime);
    tailOsc.stop(tailTime + 0.03);
  }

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
  disconnectOnEnd(barOsc, [barOsc, barGain]);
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
  disconnectOnEnd(pushOsc, [pushOsc, pushGain]);
  pushOsc.start(pushThudTime);
  pushOsc.stop(pushThudTime + 0.27);

  if (whiteNoiseBuffer) {
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = whiteNoiseBuffer;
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
    disconnectOnEnd(whooshSrc, [whooshSrc, bp, wGain]);
    whooshSrc.start(doorStart + 0.02, Math.random() * 0.7, 0.4);
  }
}

export function playCoatCheckSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, pinkNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

  playBellRing(ctx, bus, sfxReverbSend, now, 1.0);

  // Coat rustle & hanger rod slide
  const slideStart = now + 0.14;
  if (pinkNoiseBuffer) {
    const clothSrc = ctx.createBufferSource();
    clothSrc.buffer = pinkNoiseBuffer;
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
    disconnectOnEnd(clothSrc, [clothSrc, bp, clothGain]);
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
  disconnectOnEnd(railOsc, [railOsc, railGain]);
  railOsc.start(slideStart + 0.02);
  railOsc.stop(slideStart + 0.16);
}

function playBellRing(
  ctx: AudioContext,
  bus: GainNode,
  sfxReverbSend: GainNode | null,
  now: number,
  gainScale: number
): void {
  const partials = [
    { freq: 1760, amp: 0.18 * gainScale, decay: 0.92 },
    { freq: 3535, amp: 0.11 * gainScale, decay: 0.52 },
    { freq: 5310, amp: 0.06 * gainScale, decay: 0.26 },
    { freq: 7180, amp: 0.032 * gainScale, decay: 0.13 },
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
    if (sfxReverbSend && i < 2) gain.connect(sfxReverbSend);
    disconnectOnEnd(osc, [osc, gain]);
    osc.start(now);
    osc.stop(now + p.decay + 0.03);
  }

  const striker = ctx.createOscillator();
  const strikerGain = ctx.createGain();
  striker.type = 'triangle';
  striker.frequency.setValueAtTime(4400, now);
  striker.frequency.exponentialRampToValueAtTime(1900, now + 0.01);
  strikerGain.gain.setValueAtTime(0.0006, now);
  strikerGain.gain.linearRampToValueAtTime(0.11 * gainScale, now + 0.0015);
  strikerGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.014);
  striker.connect(strikerGain);
  strikerGain.connect(bus);
  disconnectOnEnd(striker, [striker, strikerGain]);
  striker.start(now);
  striker.stop(now + 0.018);
}

export function playCarHornSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus } = r;
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

  // Exterior street horn — strictly dry to sfxBus (NEVER feeds indoor music reverb or analyser!)
  const honks = [
    { start: 0.0, dur: 0.125, amp: 0.12 },
    { start: 0.185, dur: 0.205, amp: 0.135 },
  ];
  const hornFreqs = [369.99, 466.16]; // F#4 + A#4 dual-tone cab horn

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1040, now);
  bp.Q.value = 1.35;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2050, now);

  bp.connect(lp);
  lp.connect(bus);

  let lastOsc: OscillatorNode | null = null;
  const allNodes: AudioNode[] = [bp, lp];

  for (let h = 0; h < honks.length; h++) {
    const { start, dur, amp } = honks[h];
    const t0 = now + start;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0006, t0);
    env.gain.linearRampToValueAtTime(amp, t0 + 0.014);
    env.gain.setValueAtTime(amp * 0.92, t0 + dur - 0.022);
    env.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
    env.connect(bp);
    allNodes.push(env);

    for (let f = 0; f < hornFreqs.length; f++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hornFreqs[f], t0);
      osc.detune.setValueAtTime(f === 0 ? -4 : 5, t0);
      osc.connect(env);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      allNodes.push(osc);
      lastOsc = osc;
    }
  }

  if (lastOsc) {
    disconnectOnEnd(lastOsc, allNodes);
  }
}

export function playLightingSwitchSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, sfxDelaySend, whiteNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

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
  disconnectOnEnd(clickOsc, [clickOsc, clickGain]);
  clickOsc.start(now);
  clickOsc.stop(now + 0.028);

  if (whiteNoiseBuffer) {
    const snap = ctx.createBufferSource();
    snap.buffer = whiteNoiseBuffer;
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
    disconnectOnEnd(snap, [snap, hp, sGain]);
    snap.start(now, Math.random() * 0.8, 0.02);
  }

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
  if (sfxDelaySend) sweepGain.connect(sfxDelaySend);
  if (sfxReverbSend) sweepGain.connect(sfxReverbSend);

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
  disconnectOnEnd(oscA, [oscA, oscB, bp, sweepGain]);
  oscA.start(sweepStart);
  oscB.start(sweepStart);
  oscA.stop(sweepStart + sweepDur + 0.02);
  oscB.stop(sweepStart + sweepDur + 0.02);
}

export function playTrackSwitchWhoosh(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, whiteNoiseBuffer } = r;
  if (!whiteNoiseBuffer || ctx.state !== 'running') return;
  const now = ctx.currentTime;

  const src = ctx.createBufferSource();
  src.buffer = whiteNoiseBuffer;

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
  disconnectOnEnd(src, [src, bp, gain]);
  src.start(now, 0.2, 0.3);
}

/**
 * Beat-quantized DJ Booth Cue Pad FX (4 distinct club FX pads).
 */
export function playCuePadFx(r: SfxRoutingContext, padIndex: number, startTime?: number): void {
  const { ctx, sfxBus: bus, sfxReverbSend, sfxDelaySend, sfxDriveBus, whiteNoiseBuffer } = r;
  if (ctx.state !== 'running') return;
  const t = Math.max(ctx.currentTime, startTime ?? ctx.currentTime);
  const pad = ((padIndex % 4) + 4) % 4;

  if (pad === 0) {
    // Pad 0: Sub-Bass Drop Boom + shimmering stab
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(124, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.58, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.48);
    osc.connect(g);
    g.connect(sfxDriveBus ?? bus);
    disconnectOnEnd(osc, [osc, g]);
    osc.start(t);
    osc.stop(t + 0.5);
  } else if (pad === 1) {
    // Pad 1: Dub Laser Siren into isolated SFX delay/reverb
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1480, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.26);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, t);
    bp.Q.value = 2.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0006, t + 0.28);
    osc.connect(bp);
    bp.connect(g);
    g.connect(bus);
    if (sfxDelaySend) g.connect(sfxDelaySend);
    if (sfxReverbSend) g.connect(sfxReverbSend);
    disconnectOnEnd(osc, [osc, bp, g]);
    osc.start(t);
    osc.stop(t + 0.3);
  } else if (pad === 2) {
    // Pad 2: Classic DJ Rave Airhorn / Brass Stab (3 rapid hits)
    const offsets = [0, 0.11, 0.22];
    const durs = [0.085, 0.085, 0.32];
    const freqs = [392, 493.88, 587.33]; // G4, B4, D5
    for (let h = 0; h < offsets.length; h++) {
      const th = t + offsets[h];
      const d = durs[h];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2800, th);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, th);
      g.gain.linearRampToValueAtTime(0.11, th + 0.008);
      g.gain.setValueAtTime(0.1, th + d - 0.02);
      g.gain.exponentialRampToValueAtTime(0.0006, th + d);
      lp.connect(g);
      g.connect(bus);
      if (sfxReverbSend) g.connect(sfxReverbSend);
      const nodes: AudioNode[] = [lp, g];
      let lastOsc: OscillatorNode | null = null;
      for (let f = 0; f < freqs.length; f++) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(freqs[f], th);
        o.detune.setValueAtTime((f - 1) * 9, th);
        o.connect(lp);
        o.start(th);
        o.stop(th + d + 0.02);
        nodes.push(o);
        lastOsc = o;
      }
      if (lastOsc) disconnectOnEnd(lastOsc, nodes);
    }
  } else {
    // Pad 3: Vinyl Backspin / Filter Chop FX
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(1420, t + 0.19);
    osc.frequency.exponentialRampToValueAtTime(92, t + 0.34);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1500, t);
    bp.Q.value = 2.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0006, t + 0.36);
    osc.connect(bp);
    bp.connect(g);
    g.connect(bus);
    if (sfxDelaySend) g.connect(sfxDelaySend);
    disconnectOnEnd(osc, [osc, bp, g]);
    osc.start(t);
    osc.stop(t + 0.38);

    if (whiteNoiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = whiteNoiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0008, t);
      ng.gain.linearRampToValueAtTime(0.14, t + 0.08);
      ng.gain.exponentialRampToValueAtTime(0.0006, t + 0.32);
      n.connect(hp);
      hp.connect(ng);
      ng.connect(bus);
      disconnectOnEnd(n, [n, hp, ng]);
      n.start(t, Math.random() * 0.5, 0.34);
    }
  }
}

export function playNamedSfx(r: SfxRoutingContext, sfx: SfxId): void {
  const { ctx, sfxBus: bus } = r;
  if (ctx.state !== 'running') return;

  switch (sfx) {
    case 'water':
      playWaterSplashSfx(r);
      break;
    case 'dryer':
      playHandDryerSfx(r);
      break;
    case 'arcade':
      playArcadeChimeSfx(r);
      break;
    case 'scratch':
      playVinylScratchSfx(r);
      break;
    case 'romance':
      playRomanceChordSfx(r);
      break;
    case 'whistle':
      playSecurityWhistleSfx(r);
      break;
    case 'bell':
      playBellRing(ctx, bus, r.sfxReverbSend, ctx.currentTime, 0.92);
      break;
    case 'ramen':
      playRamenSizzleSfx(r);
      break;
    case 'flush':
      playToiletFlushSfx(r);
      break;
    case 'sparkler':
      playBottleSparklerSfx(r);
      break;
    case 'cab':
      playCabDepartureSfx(r);
      break;
    case 'cue':
      playCuePadFx(r, Math.floor(Math.random() * 4));
      break;
    case 'argue':
      playArgueSfx(r);
      break;
    case 'punch':
      playPunchSfx(r);
      break;
    case 'block':
      playBlockSfx(r);
      break;
    case 'hit-stagger':
      playHitStaggerSfx(r);
      break;
    case 'ko-bell':
      playKoBellSfx(r);
      break;
  }
}

function playWaterSplashSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, pinkNoiseBuffer } = r;
  const now = ctx.currentTime;

  if (pinkNoiseBuffer) {
    const dur = 0.92;
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;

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
    disconnectOnEnd(src, [src, bp1, bp2, gain]);
    src.start(now, Math.random() * 1.5, dur + 0.04);
  }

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
    disconnectOnEnd(osc, [osc, g]);
    osc.start(t);
    osc.stop(t + 0.05);
  }
}

function playHandDryerSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;
  const dur = 1.42;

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
  disconnectOnEnd(motor, [motor, motorLp, motorGain]);
  motor.start(now);
  motor.stop(now + dur + 0.04);

  if (whiteNoiseBuffer) {
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = whiteNoiseBuffer;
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
    disconnectOnEnd(airSrc, [airSrc, bpLow, bpAir, airGain]);
    airSrc.start(now, Math.random() * 0.6);
    airSrc.stop(now + dur + 0.04);
  }
}

function playArcadeChimeSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxDelaySend } = r;
  const now = ctx.currentTime;
  const notes = [72, 76, 79, 83, 84];
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(4600, now);
  lp.connect(bus);
  if (sfxDelaySend) lp.connect(sfxDelaySend);

  const nodes: AudioNode[] = [lp];
  let lastOsc: OscillatorNode | null = null;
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
    nodes.push(osc, g);
    lastOsc = osc;
  }
  if (lastOsc) disconnectOnEnd(lastOsc, nodes);
}

function playVinylScratchSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;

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
  if (sfxReverbSend) bp.connect(sfxReverbSend);

  const nodes: AudioNode[] = [bp];
  let lastOsc: OscillatorNode | null = null;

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
    nodes.push(osc, g);
    lastOsc = osc;

    if (whiteNoiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = whiteNoiseBuffer;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0006, t0);
      nGain.gain.linearRampToValueAtTime(0.075, tMid);
      nGain.gain.exponentialRampToValueAtTime(0.0006, tEnd);
      hiss.connect(nGain);
      nGain.connect(bp);
      disconnectOnEnd(hiss, [hiss, nGain]);
      hiss.start(t0, Math.random() * 0.8, s.dur + 0.015);
    }
  }
  if (lastOsc) disconnectOnEnd(lastOsc, nodes);
}

function playRomanceChordSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, sfxDelaySend } = r;
  const now = ctx.currentTime;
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
    if (sfxReverbSend) env.connect(sfxReverbSend);
    if (sfxDelaySend) env.connect(sfxDelaySend);
    disconnectOnEnd(oscMain, [oscMain, oscShimmer, shimmerGain, env]);

    oscMain.start(t);
    oscShimmer.start(t);
    oscMain.stop(t + dur + 0.03);
    oscShimmer.stop(t + dur + 0.03);
  }
}

function playSecurityWhistleSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, whiteNoiseBuffer, pinkNoiseBuffer } = r;
  const now = ctx.currentTime;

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
    if (sfxReverbSend) wGain.connect(sfxReverbSend);
    disconnectOnEnd(osc, [osc, trill, trillDepth, wGain]);

    osc.start(t0);
    trill.start(t0);
    osc.stop(t0 + dur + 0.02);
    trill.stop(t0 + dur + 0.02);

    if (whiteNoiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = whiteNoiseBuffer;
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
      disconnectOnEnd(air, [air, bp, aGain]);
      air.start(t0, Math.random() * 0.8, dur + 0.02);
    }
  }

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
  disconnectOnEnd(thud, [thud, thudGain]);
  thud.start(now + 0.02);
  thud.stop(now + 0.21);

  if (pinkNoiseBuffer) {
    const gaspStart = now + 0.1;
    const gaspDur = 0.78;
    const gaspSrc = ctx.createBufferSource();
    gaspSrc.buffer = pinkNoiseBuffer;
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
    if (sfxReverbSend) gGain.connect(sfxReverbSend);
    disconnectOnEnd(gaspSrc, [gaspSrc, bp, gGain]);
    gaspSrc.start(gaspStart, Math.random() * 1.4, gaspDur + 0.03);
  }
}

function playRamenSizzleSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;

  // Ceramic bowl set-down clink
  const bowl = ctx.createOscillator();
  bowl.type = 'sine';
  bowl.frequency.setValueAtTime(1420, now);
  bowl.frequency.exponentialRampToValueAtTime(980, now + 0.05);
  const bGain = ctx.createGain();
  bGain.gain.setValueAtTime(0.0008, now);
  bGain.gain.linearRampToValueAtTime(0.14, now + 0.004);
  bGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);
  bowl.connect(bGain);
  bGain.connect(bus);
  disconnectOnEnd(bowl, [bowl, bGain]);
  bowl.start(now);
  bowl.stop(now + 0.1);

  // Hot broth steam hiss & wok sizzle
  if (whiteNoiseBuffer) {
    const dur = 1.15;
    const steam = ctx.createBufferSource();
    steam.buffer = whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2800, now + 0.04);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(5200, now + 0.04);
    bp.frequency.exponentialRampToValueAtTime(3400, now + dur);
    bp.Q.value = 1.2;

    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.0008, now + 0.04);
    sGain.gain.linearRampToValueAtTime(0.18, now + 0.14);
    sGain.gain.setValueAtTime(0.13, now + 0.55);
    sGain.gain.exponentialRampToValueAtTime(0.0006, now + dur);

    steam.connect(hp);
    hp.connect(bp);
    bp.connect(sGain);
    sGain.connect(bus);
    disconnectOnEnd(steam, [steam, hp, bp, sGain]);
    steam.start(now + 0.04, Math.random() * 0.6, dur);
  }
}

function playToiletFlushSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, pinkNoiseBuffer, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;

  // Handle lever metallic click
  const handle = ctx.createOscillator();
  handle.type = 'triangle';
  handle.frequency.setValueAtTime(1650, now);
  handle.frequency.exponentialRampToValueAtTime(520, now + 0.028);
  const hGain = ctx.createGain();
  hGain.gain.setValueAtTime(0.0008, now);
  hGain.gain.linearRampToValueAtTime(0.14, now + 0.003);
  hGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.036);
  handle.connect(hGain);
  hGain.connect(bus);
  disconnectOnEnd(handle, [handle, hGain]);
  handle.start(now);
  handle.stop(now + 0.042);

  // Swirling flush rush
  if (pinkNoiseBuffer) {
    const dur = 1.65;
    const rush = ctx.createBufferSource();
    rush.buffer = pinkNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now + 0.04);
    bp.frequency.exponentialRampToValueAtTime(1150, now + 0.42);
    bp.frequency.exponentialRampToValueAtTime(280, now + dur);
    bp.Q.value = 1.4;

    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.0008, now + 0.04);
    rGain.gain.linearRampToValueAtTime(0.28, now + 0.2);
    rGain.gain.setValueAtTime(0.22, now + 0.85);
    rGain.gain.exponentialRampToValueAtTime(0.0006, now + dur);

    rush.connect(bp);
    bp.connect(rGain);
    rGain.connect(bus);
    disconnectOnEnd(rush, [rush, bp, rGain]);
    rush.start(now + 0.04, Math.random() * 1.2, dur);
  }

  // Cistern refill hiss tail
  if (whiteNoiseBuffer) {
    const t0 = now + 0.7;
    const dur = 1.05;
    const fill = ctx.createBufferSource();
    fill.buffer = whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3600, t0);
    const fGain = ctx.createGain();
    fGain.gain.setValueAtTime(0.0006, t0);
    fGain.gain.linearRampToValueAtTime(0.06, t0 + 0.15);
    fGain.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
    fill.connect(hp);
    hp.connect(fGain);
    fGain.connect(bus);
    disconnectOnEnd(fill, [fill, hp, fGain]);
    fill.start(t0, Math.random() * 0.6, dur);
  }
}

function playBottleSparklerSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;

  // 1. Champagne cork pop
  const pop = ctx.createOscillator();
  pop.type = 'sine';
  pop.frequency.setValueAtTime(290, now);
  pop.frequency.exponentialRampToValueAtTime(620, now + 0.025);
  pop.frequency.exponentialRampToValueAtTime(110, now + 0.07);
  const popGain = ctx.createGain();
  popGain.gain.setValueAtTime(0.001, now);
  popGain.gain.linearRampToValueAtTime(0.36, now + 0.006);
  popGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
  pop.connect(popGain);
  popGain.connect(bus);
  if (sfxReverbSend) popGain.connect(sfxReverbSend);
  disconnectOnEnd(pop, [pop, popGain]);
  pop.start(now);
  pop.stop(now + 0.1);

  // 2. Crackling VIP table sparkler fizz
  if (whiteNoiseBuffer) {
    const dur = 1.6;
    const fizz = ctx.createBufferSource();
    fizz.buffer = whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4800, now + 0.05);
    const fGain = ctx.createGain();
    fGain.gain.setValueAtTime(0.0008, now + 0.05);
    fGain.gain.linearRampToValueAtTime(0.18, now + 0.14);
    fGain.gain.setValueAtTime(0.15, now + 0.95);
    fGain.gain.exponentialRampToValueAtTime(0.0006, now + dur);
    fizz.connect(hp);
    hp.connect(fGain);
    fGain.connect(bus);
    disconnectOnEnd(fizz, [fizz, hp, fGain]);
    fizz.start(now + 0.05, Math.random() * 0.5, dur);
  }

  // 3. Bright VIP celebratory chime arpeggio
  const shimmerNotes = [76, 80, 83, 88]; // E5, G#5, B5, E6
  for (let i = 0; i < shimmerNotes.length; i++) {
    const t = now + 0.08 + i * 0.055;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToHz(shimmerNotes[i]), t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0006, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.45);
    osc.connect(g);
    g.connect(bus);
    if (sfxReverbSend) g.connect(sfxReverbSend);
    disconnectOnEnd(osc, [osc, g]);
    osc.start(t);
    osc.stop(t + 0.48);
  }
}

function playCabDepartureSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus } = r;
  const now = ctx.currentTime;

  // Friendly double cab-arrival horn chirp
  const chirpTimes = [0, 0.16];
  for (let i = 0; i < chirpTimes.length; i++) {
    const t = now + chirpTimes[i];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1900, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0006, t + 0.11);
    lp.connect(g);
    g.connect(bus);

    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(370, t);
    o2.frequency.setValueAtTime(466.16, t);
    o1.connect(lp);
    o2.connect(lp);
    disconnectOnEnd(o1, [o1, o2, lp, g]);
    o1.start(t);
    o2.start(t);
    o1.stop(t + 0.12);
    o2.stop(t + 0.12);
  }

  // Smooth engine purr & warm departure chord
  const eng = ctx.createOscillator();
  eng.type = 'sawtooth';
  eng.frequency.setValueAtTime(62, now + 0.25);
  eng.frequency.exponentialRampToValueAtTime(118, now + 1.05);
  const engLp = ctx.createBiquadFilter();
  engLp.type = 'lowpass';
  engLp.frequency.setValueAtTime(240, now + 0.25);
  const engGain = ctx.createGain();
  engGain.gain.setValueAtTime(0.0008, now + 0.25);
  engGain.gain.linearRampToValueAtTime(0.14, now + 0.42);
  engGain.gain.exponentialRampToValueAtTime(0.0006, now + 1.15);
  eng.connect(engLp);
  engLp.connect(engGain);
  engGain.connect(bus);
  disconnectOnEnd(eng, [eng, engLp, engGain]);
  eng.start(now + 0.25);
  eng.stop(now + 1.2);
}

function playArgueSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;

  // Snappy zero-gore confrontation sting: animated two-syllable formant banter + sharp snap
  const syllables = [
    { start: 0.0, dur: 0.095, f0: 235, f1: 315, formant: 860 },
    { start: 0.115, dur: 0.125, f0: 305, f1: 210, formant: 1120 },
  ];
  for (let i = 0; i < syllables.length; i++) {
    const s = syllables[i];
    const t0 = now + s.start;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(s.f0, t0);
    osc.frequency.exponentialRampToValueAtTime(s.f1, t0 + s.dur);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(s.formant, t0);
    bp.Q.value = 3.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t0);
    g.gain.linearRampToValueAtTime(0.18, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0006, t0 + s.dur);

    osc.connect(bp);
    bp.connect(g);
    g.connect(bus);
    if (sfxReverbSend) g.connect(sfxReverbSend);
    disconnectOnEnd(osc, [osc, bp, g]);
    osc.start(t0);
    osc.stop(t0 + s.dur + 0.02);
  }

  // Crisp finger-snap / tension cue accent
  if (whiteNoiseBuffer) {
    const snap = ctx.createBufferSource();
    snap.buffer = whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2450, now + 0.02);
    bp.Q.value = 2.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, now + 0.02);
    g.gain.linearRampToValueAtTime(0.16, now + 0.024);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 0.055);
    snap.connect(bp);
    bp.connect(g);
    g.connect(bus);
    disconnectOnEnd(snap, [snap, bp, g]);
    snap.start(now + 0.02, Math.random() * 0.5, 0.045);
  }
}

function playPunchSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxDriveBus, sfxReverbSend, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;

  // 1. Crisp aerodynamic fist swing whoosh
  if (whiteNoiseBuffer) {
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(1920, now + 0.068);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.13);
    bp.Q.value = 1.65;

    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.0008, now);
    wGain.gain.linearRampToValueAtTime(0.24, now + 0.028);
    wGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.14);

    whoosh.connect(bp);
    bp.connect(wGain);
    wGain.connect(bus);
    disconnectOnEnd(whoosh, [whoosh, bp, wGain]);
    whoosh.start(now, Math.random() * 0.6, 0.15);
  }

  // 2. Kinetic zero-gore arcade bass impact thud (+28ms)
  const hitT = now + 0.028;
  const thud = ctx.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(164, hitT);
  thud.frequency.exponentialRampToValueAtTime(42, hitT + 0.12);

  const thudGain = ctx.createGain();
  thudGain.gain.setValueAtTime(0.001, hitT);
  thudGain.gain.linearRampToValueAtTime(0.56, hitT + 0.005);
  thudGain.gain.exponentialRampToValueAtTime(0.0008, hitT + 0.16);

  thud.connect(thudGain);
  thudGain.connect(sfxDriveBus ?? bus);
  disconnectOnEnd(thud, [thud, thudGain]);
  thud.start(hitT);
  thud.stop(hitT + 0.18);

  // 3. Snappy leather/arcade slap transient
  const slap = ctx.createOscillator();
  slap.type = 'triangle';
  slap.frequency.setValueAtTime(980, hitT);
  slap.frequency.exponentialRampToValueAtTime(240, hitT + 0.036);
  const slapGain = ctx.createGain();
  slapGain.gain.setValueAtTime(0.001, hitT);
  slapGain.gain.linearRampToValueAtTime(0.26, hitT + 0.003);
  slapGain.gain.exponentialRampToValueAtTime(0.0008, hitT + 0.045);
  slap.connect(slapGain);
  slapGain.connect(bus);
  if (sfxReverbSend) slapGain.connect(sfxReverbSend);
  disconnectOnEnd(slap, [slap, slapGain]);
  slap.start(hitT);
  slap.stop(hitT + 0.055);
}

function playBlockSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, whiteNoiseBuffer } = r;
  const now = ctx.currentTime;

  // Tight muffled forearm guard absorb thump
  const guardOsc = ctx.createOscillator();
  guardOsc.type = 'triangle';
  guardOsc.frequency.setValueAtTime(132, now);
  guardOsc.frequency.exponentialRampToValueAtTime(58, now + 0.068);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(420, now);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.42, now + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

  guardOsc.connect(lp);
  lp.connect(g);
  g.connect(bus);
  disconnectOnEnd(guardOsc, [guardOsc, lp, g]);
  guardOsc.start(now);
  guardOsc.stop(now + 0.095);

  // Brief muted jacket/leather cushion pat
  if (whiteNoiseBuffer) {
    const pat = ctx.createBufferSource();
    pat.buffer = whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(640, now);
    bp.Q.value = 1.4;
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.0008, now);
    pGain.gain.linearRampToValueAtTime(0.18, now + 0.004);
    pGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.048);
    pat.connect(bp);
    bp.connect(pGain);
    pGain.connect(bus);
    disconnectOnEnd(pat, [pat, bp, pGain]);
    pat.start(now, Math.random() * 0.7, 0.055);
  }
}

function playHitStaggerSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, pinkNoiseBuffer } = r;
  const now = ctx.currentTime;

  // Dizzy kinetic arcade pitch-wobble stagger
  const dur = 0.34;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(360, now);
  osc.frequency.exponentialRampToValueAtTime(145, now + dur);

  const wobble = ctx.createOscillator();
  wobble.type = 'sine';
  wobble.frequency.setValueAtTime(18, now);
  const wobbleDepth = ctx.createGain();
  wobbleDepth.gain.value = 34;
  wobble.connect(wobbleDepth);
  wobbleDepth.connect(osc.frequency);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0008, now);
  g.gain.linearRampToValueAtTime(0.22, now + 0.014);
  g.gain.exponentialRampToValueAtTime(0.0006, now + dur);

  osc.connect(g);
  g.connect(bus);
  if (sfxReverbSend) g.connect(sfxReverbSend);
  disconnectOnEnd(osc, [osc, wobble, wobbleDepth, g]);
  osc.start(now);
  wobble.start(now);
  osc.stop(now + dur + 0.02);
  wobble.stop(now + dur + 0.02);

  // Brief breathy stagger air whoosh
  if (pinkNoiseBuffer) {
    const oof = ctx.createBufferSource();
    oof.buffer = pinkNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    bp.Q.value = 2.0;
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.0008, now);
    oGain.gain.linearRampToValueAtTime(0.18, now + 0.015);
    oGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.18);
    oof.connect(bp);
    bp.connect(oGain);
    oGain.connect(bus);
    disconnectOnEnd(oof, [oof, bp, oGain]);
    oof.start(now, Math.random() * 1.0, 0.2);
  }
}

function playKoBellSfx(r: SfxRoutingContext): void {
  const { ctx, sfxBus: bus, sfxReverbSend, sfxDelaySend } = r;
  const now = ctx.currentTime;

  // 1. Classic boxing-ring triple brass bell ("DING-DING-DING!")
  const strikes = [0.0, 0.165, 0.33];
  const bellPartials = [
    { freq: 1046.5, amp: 0.18, decay: 1.15 },
    { freq: 2098.0, amp: 0.11, decay: 0.72 },
    { freq: 3156.0, amp: 0.065, decay: 0.42 },
    { freq: 4412.0, amp: 0.036, decay: 0.22 },
  ];

  for (let s = 0; s < strikes.length; s++) {
    const t = now + strikes[s];
    const scale = s === 2 ? 1.1 : 0.92;
    for (let p = 0; p < bellPartials.length; p++) {
      const part = bellPartials[p];
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(part.freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0006, t);
      g.gain.linearRampToValueAtTime(part.amp * scale, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0005, t + part.decay);
      osc.connect(g);
      g.connect(bus);
      if (sfxReverbSend && p < 2) g.connect(sfxReverbSend);
      disconnectOnEnd(osc, [osc, g]);
      osc.start(t);
      osc.stop(t + part.decay + 0.03);
    }
  }

  // 2. Shimmering dizzy orbiting-stars celesta chord arpeggio
  const starNotes = [76, 80, 83, 87, 91, 95]; // E5 -> B6 dreamy augmented/maj7 twinkle
  for (let i = 0; i < starNotes.length; i++) {
    const t = now + 0.22 + i * 0.075;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToHz(starNotes[i]), t);

    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.setValueAtTime(6.5, t);
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = 14;
    vib.connect(vibDepth);
    vibDepth.connect(osc.frequency);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, t);
    g.gain.linearRampToValueAtTime(0.068, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.72);

    osc.connect(g);
    g.connect(bus);
    if (sfxDelaySend) g.connect(sfxDelaySend);
    if (sfxReverbSend) g.connect(sfxReverbSend);
    disconnectOnEnd(osc, [osc, vib, vibDepth, g]);
    osc.start(t);
    vib.start(t);
    osc.stop(t + 0.75);
    vib.stop(t + 0.75);
  }
}
