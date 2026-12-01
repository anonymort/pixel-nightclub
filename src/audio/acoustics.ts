import * as THREE from 'three';
import type { AcousticZone } from '../types';
import { clamp, clamp01, expLerp, lerp } from './tracks';

// Spatial reference points matching src/config/layout.ts
const DEFAULT_SPEAKER_LEFT = new THREE.Vector3(-7.8, 2.0, -11.5);
const DEFAULT_SPEAKER_RIGHT = new THREE.Vector3(7.8, 2.0, -11.5);
const EXTERIOR_DOOR_X = 0;
const EXTERIOR_DOOR_Z = 10.0;
const VESTIBULE_DOOR_X = 0;
const VESTIBULE_DOOR_Z = 6.0;
const BACKSTAGE_DOOR_X = 14.0;
const BACKSTAGE_DOOR_Z = -10.5;
const RESTROOMS_DOOR_X = -14.0;
const RESTROOMS_DOOR_Z = -10.5;
const ARCADE_DOOR_X = -14.0;
const ARCADE_DOOR_Z = 2.7;
const RUBY_DOOR_X = 14.0;
const RUBY_DOOR_Z = 2.7;
const RUBY_BOOTH_X = 19.5;
const RUBY_BOOTH_Z = -5.0;

export interface AcousticGraphNodes {
  ctx: AudioContext;
  muffleFilter: BiquadFilterNode;
  muffleBassShelf: BiquadFilterNode;
  musicPanner: StereoPannerNode;
  musicSpatialGain: GainNode;
  reverbSend: GainNode | null;
  crowdGain: GainNode | null;
  crowdFilter: BiquadFilterNode | null;
  streetGain: GainNode | null;
  trafficGain: GainNode | null;
  rubyLayerGain: GainNode | null;
  rubyVaultFilter: BiquadFilterNode | null;
  rubyPanner: StereoPannerNode | null;
  koRingGain: GainNode | null;
}

export interface AcousticDoorStates {
  extOpen: number;
  vestOpen: number;
  backstageOpen: number;
  restroomsOpen: number;
  arcadeOpen: number;
  rubyOpen: number;
}

export function classifyAcousticZone(pos: THREE.Vector3): AcousticZone {
  const px = pos.x;
  const py = pos.y;
  const pz = pos.z;
  if (px < -14.0) {
    return pz > -7.0 ? 'arcade' : 'backrooms';
  }
  if (px > 14.0) {
    return pz > -7.0 ? 'ruby' : 'backrooms';
  }
  if (pz > 10.0) return 'exterior';
  if (pz > 6.0) return 'vestibule';
  if (py > 3.2 || (py > 2.2 && pz >= -7.6)) return 'mezzanine';
  return 'interior';
}

export class SpatialAcousticsController {
  private speakerPositions: THREE.Vector3[] = [
    DEFAULT_SPEAKER_LEFT.clone(),
    DEFAULT_SPEAKER_RIGHT.clone(),
  ];

  // Epsilon-gated parameter cache (avoids 10/frame redundant setTargetAtTime calls)
  private readonly lastValues = new Map<string, number>();
  private intoxPhase = 0;

  /** Whether Ruby Room's localized minimal-techno stem should schedule voices */
  rubyLayerActive = false;

  setSpeakerPositions(positions: THREE.Vector3[]): void {
    if (!positions || positions.length === 0) return;
    this.speakerPositions = positions.map((p) => p.clone());
  }

  resetCache(): void {
    this.lastValues.clear();
  }

  private setParamSmoothed(
    key: string,
    param: AudioParam,
    target: number,
    now: number,
    tau: number,
    epsilon: number
  ): void {
    const prev = this.lastValues.get(key);
    if (prev !== undefined && Math.abs(target - prev) <= epsilon) {
      return;
    }
    this.lastValues.set(key, target);
    param.setTargetAtTime(target, now, tau);
  }

  /**
   * Computes realistic energy-weighted stereo pan from the actual L/R club speaker positions
   * when inside Main Hall or Mezzanine, or from a doorway/booth point source elsewhere.
   */
  private computeSpeakerPan(
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    maxPan: number
  ): number {
    const fwdLen = Math.hypot(playerForward.x, playerForward.z);
    if (fwdLen <= 0.001) return 0;
    const fx = playerForward.x / fwdLen;
    const fz = playerForward.z / fwdLen;
    // Three.js Y-up right-handed: Right = Forward x Up = (-fz, 0, fx)
    const rightX = -fz;
    const rightZ = fx;

    let weightedPan = 0;
    let totalWeight = 0;

    for (let i = 0; i < this.speakerPositions.length; i++) {
      const sp = this.speakerPositions[i];
      const toX = sp.x - playerPos.x;
      const toY = sp.y - playerPos.y;
      const toZ = sp.z - playerPos.z;
      const horizDist = Math.hypot(toX, toZ);
      const dist3d = Math.sqrt(toX * toX + toY * toY + toZ * toZ);
      const weight = 1 / Math.max(1.5, dist3d * dist3d);
      totalWeight += weight;

      if (horizDist > 0.25) {
        const dotRight = (toX * rightX + toZ * rightZ) / horizDist;
        const distFade = clamp01((horizDist - 0.3) / 2.0);
        weightedPan += dotRight * distFade * weight;
      }
    }

    if (totalWeight <= 0) return 0;
    const avgDot = weightedPan / totalWeight;
    return clamp(avgDot * maxPan, -0.62, 0.62);
  }

  private computePointSourcePan(
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    srcX: number,
    srcZ: number,
    maxPan: number
  ): number {
    const toSrcX = srcX - playerPos.x;
    const toSrcZ = srcZ - playerPos.z;
    const horizDist = Math.hypot(toSrcX, toSrcZ);
    if (horizDist <= 0.25) return 0;

    const fwdLen = Math.hypot(playerForward.x, playerForward.z);
    if (fwdLen <= 0.001) return 0;

    const fx = playerForward.x / fwdLen;
    const fz = playerForward.z / fwdLen;
    const rightX = -fz;
    const rightZ = fx;
    const dotRight = (toSrcX * rightX + toSrcZ * rightZ) / horizDist;
    const distFade = clamp01((horizDist - 0.3) / 2.2);
    return clamp(dotRight * maxPan * distFade, -0.58, 0.58);
  }

  update(
    nodes: AcousticGraphNodes,
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    doors: AcousticDoorStates,
    intoxication: number,
    zone: AcousticZone,
    koDazeLevel = 0
  ): void {
    this.intoxPhase += dt;

    const { extOpen, vestOpen, backstageOpen, restroomsOpen, arcadeOpen, rubyOpen } = doors;

    // Nearest speaker distance for natural main-hall attenuation
    let minSpeakerDist = Infinity;
    for (let i = 0; i < this.speakerPositions.length; i++) {
      const sp = this.speakerPositions[i];
      const d = Math.hypot(sp.x - playerPos.x, sp.y - playerPos.y, sp.z - playerPos.z);
      if (d < minSpeakerDist) minSpeakerDist = d;
    }
    const distDj = Number.isFinite(minSpeakerDist) ? minSpeakerDist : 10;

    let targetCutoff = 18000;
    let targetQ = 0.72;
    let targetBassBoostDb = 0;
    let targetMusicGain = 0.9;
    let targetCrowdGain = 0.0;
    let targetCrowdCutoff = 1850;
    let targetStreetGain = 0.0;
    let targetTrafficGain = 0.0;
    let baseReverbSend = 0.34;

    // Ruby Room localized underground minimal-techno layer targets
    let targetRubyGain = 0.0;
    let targetRubyCutoff = 6800;
    let targetRubyPan = 0;

    let useMultiSpeakerPan = false;
    let srcX = 0;
    let srcZ = -11.5;
    let maxPan = 0.5;

    if (zone === 'exterior') {
      srcX = EXTERIOR_DOOR_X;
      srcZ = EXTERIOR_DOOR_Z;
      maxPan = 0.42;

      const doorDx = playerPos.x - EXTERIOR_DOOR_X;
      const doorDz = Math.max(0, playerPos.z - EXTERIOR_DOOR_Z);
      const doorDist = Math.hypot(doorDx, doorDz);
      const nearDoor = Math.exp(-doorDist * 0.115);

      const closedCutoff = 185 + 45 * nearDoor;
      const openCutoff = lerp(760, 3400, vestOpen) * (0.55 + 0.45 * nearDoor);
      targetCutoff = expLerp(closedCutoff, Math.max(closedCutoff, openCutoff), extOpen);

      targetQ = lerp(1.18, 0.85, extOpen);
      targetBassBoostDb = lerp(3.8, 1.5, extOpen);

      const closedGain = 0.14 + 0.22 * nearDoor;
      const openGain = 0.24 + (0.34 + 0.14 * vestOpen) * nearDoor;
      targetMusicGain = lerp(closedGain, openGain, extOpen);

      targetCrowdGain = 0.01 + 0.055 * extOpen * nearDoor;
      targetCrowdCutoff = lerp(420, 1200, extOpen);
      targetStreetGain = 0.22;
      const streetProximity = clamp01((playerPos.z - 11.5) / 10.5);
      targetTrafficGain = lerp(0.14, 0.26, streetProximity);
    } else if (zone === 'vestibule') {
      srcX = VESTIBULE_DOOR_X;
      srcZ = VESTIBULE_DOOR_Z;
      maxPan = 0.42;

      targetCutoff = expLerp(600, 9600, vestOpen);
      targetQ = lerp(0.95, 0.72, vestOpen);
      targetBassBoostDb = lerp(2.4, 0.4, vestOpen);
      targetMusicGain = lerp(0.44, 0.82, vestOpen);

      targetCrowdGain = lerp(0.055, 0.17, vestOpen);
      targetCrowdCutoff = expLerp(680, 1750, vestOpen);
      targetStreetGain = 0.04 + 0.13 * extOpen;
      targetTrafficGain = 0.02 + 0.09 * extOpen;
    } else if (zone === 'backrooms') {
      const inBackstage = playerPos.x > 14.0;
      srcX = inBackstage ? BACKSTAGE_DOOR_X : RESTROOMS_DOOR_X;
      srcZ = inBackstage ? BACKSTAGE_DOOR_Z : RESTROOMS_DOOR_Z;
      maxPan = 0.46;
      const doorOpen = inBackstage ? backstageOpen : restroomsOpen;

      const roomDist = Math.hypot(playerPos.x - srcX, playerPos.z - srcZ);
      const nearDoor = Math.exp(-roomDist * 0.14);

      const closedCutoff = 410 + 95 * nearDoor;
      const openCutoff = 3650 * (0.68 + 0.32 * nearDoor);
      targetCutoff = expLerp(closedCutoff, Math.max(closedCutoff, openCutoff), doorOpen);
      targetQ = lerp(1.02, 0.76, doorOpen);
      targetBassBoostDb = lerp(2.8, 0.7, doorOpen);
      targetMusicGain = lerp(0.3 + 0.14 * nearDoor, 0.56 + 0.22 * nearDoor, doorOpen);

      targetCrowdGain = lerp(0.035, 0.11 * (0.55 + 0.45 * nearDoor), doorOpen);
      targetCrowdCutoff = expLerp(520, 1450, doorOpen);
    } else if (zone === 'arcade') {
      // Neon Arcade & Chill Lounge: door-coupled acoustics via arcadeOpen!
      srcX = ARCADE_DOOR_X;
      srcZ = ARCADE_DOOR_Z;
      maxPan = 0.44;

      const arcDist = Math.hypot(playerPos.x - ARCADE_DOOR_X, playerPos.z - ARCADE_DOOR_Z);
      const nearArcadeDoor = Math.exp(-arcDist * 0.12);

      // Closed arcade door = warm cozy lounge (~1150..1650 Hz); open door lets bright Main Hall spill in (~5400 Hz)
      const closedCutoff = lerp(1150, 1650, nearArcadeDoor);
      const openCutoff = lerp(3400, 6800, nearArcadeDoor);
      targetCutoff = expLerp(closedCutoff, openCutoff, arcadeOpen);
      targetQ = lerp(0.88, 0.72, arcadeOpen);
      targetBassBoostDb = lerp(2.0, 0.9, arcadeOpen);
      targetMusicGain = lerp(lerp(0.36, 0.48, nearArcadeDoor), lerp(0.58, 0.76, nearArcadeDoor), arcadeOpen);
      baseReverbSend = 0.28;

      targetCrowdGain = lerp(0.06, 0.12, arcadeOpen);
      targetCrowdCutoff = expLerp(1100, 1650, arcadeOpen);
    } else if (zone === 'ruby') {
      // The Ruby Room: localized underground minimal-techno vault + door-coupled Main Hall bleed
      srcX = RUBY_DOOR_X;
      srcZ = RUBY_DOOR_Z;
      maxPan = 0.48;

      const doorDist = Math.hypot(playerPos.x - RUBY_DOOR_X, playerPos.z - RUBY_DOOR_Z);
      const nearRubyDoor = Math.exp(-doorDist * 0.15);

      // Main hall music bleeds in gently when Ruby door is open, stays heavily muffled when closed
      const closedBleedCutoff = 520 + 180 * nearRubyDoor;
      const openBleedCutoff = 3200 * (0.65 + 0.35 * nearRubyDoor);
      targetCutoff = expLerp(closedBleedCutoff, openBleedCutoff, rubyOpen);
      targetQ = lerp(1.12, 0.88, rubyOpen);
      targetBassBoostDb = lerp(2.2, 1.4, rubyOpen);
      targetMusicGain = lerp(0.24 + 0.1 * nearRubyDoor, 0.48 + 0.18 * nearRubyDoor, rubyOpen);
      baseReverbSend = 0.26;

      // Dedicated Ruby Room underground minimal-techno stem centered on Vex's booth!
      const boothDist = Math.hypot(playerPos.x - RUBY_BOOTH_X, playerPos.z - RUBY_BOOTH_Z);
      const rubyDistNorm = clamp01(boothDist / 11.5);
      targetRubyGain = lerp(0.86, 0.66, rubyDistNorm);
      targetRubyCutoff = expLerp(7400, 4800, rubyDistNorm);
      targetRubyPan = this.computePointSourcePan(playerPos, playerForward, RUBY_BOOTH_X, RUBY_BOOTH_Z, 0.56);

      targetCrowdGain = 0.14;
      targetCrowdCutoff = 1550;
    } else if (zone === 'mezzanine') {
      useMultiSpeakerPan = true;
      maxPan = 0.48;
      const distNorm = clamp01((distDj - 7.0) / 14.0);
      targetCutoff = expLerp(16200, 14200, distNorm);
      targetQ = 0.68;
      targetBassBoostDb = lerp(0.6, 0.2, distNorm);
      targetMusicGain = lerp(0.88, 0.76, distNorm);
      baseReverbSend = 0.42;

      targetCrowdGain = lerp(0.14, 0.1, distNorm);
      targetCrowdCutoff = 1650;
    } else {
      // Main Hall Interior: realistic stereo L/R speaker stack panning + open-door Ruby bleed
      useMultiSpeakerPan = true;
      maxPan = 0.56;

      const distNorm = clamp01((distDj - 4.5) / 14.0);
      const wingFactor = clamp01((Math.abs(playerPos.x) - 6.0) / 7.5);
      const warmthFactor = clamp01(distNorm * 0.65 + wingFactor * 0.35);

      targetCutoff = expLerp(18500, 12200, warmthFactor);
      targetQ = 0.7;
      targetBassBoostDb = lerp(0.5, 0.0, distNorm);
      targetMusicGain = lerp(0.98, 0.72, warmthFactor);

      targetCrowdGain = lerp(0.18, 0.13, distNorm * 0.5);
      targetCrowdCutoff = 1850;

      const nearExit = clamp01((playerPos.z - 2.0) / 4.0);
      targetStreetGain = 0.03 * nearExit * extOpen * vestOpen;

      // Subtle Ruby Room minimal-techno spill right next to the open Ruby door from Main Hall
      if (rubyOpen > 0.05 && playerPos.x > 7.0) {
        const rubyDoorDist = Math.hypot(playerPos.x - RUBY_DOOR_X, playerPos.z - RUBY_DOOR_Z);
        const spill = Math.exp(-rubyDoorDist * 0.32) * rubyOpen;
        if (spill > 0.03) {
          targetRubyGain = spill * 0.34;
          targetRubyCutoff = expLerp(950, 3200, rubyOpen);
          targetRubyPan = this.computePointSourcePan(playerPos, playerForward, RUBY_DOOR_X, RUBY_DOOR_Z, 0.5);
        }
      }
    }

    this.rubyLayerActive = targetRubyGain > 0.025;

    let targetPan = useMultiSpeakerPan
      ? this.computeSpeakerPan(playerPos, playerForward, maxPan)
      : this.computePointSourcePan(playerPos, playerForward, srcX, srcZ, maxPan);

    // Progressive Intoxication & Concussed KO Daze Audio Modulation
    const effectiveIntox = Math.max(clamp01(intoxication), clamp01(koDazeLevel));
    const daze = Math.max(
      clamp01(koDazeLevel),
      clamp01((intoxication - 0.78) / 0.22) * 0.55
    );
    let targetReverbSend = baseReverbSend;
    let targetKoRingGain = 0;

    if (effectiveIntox > 0.01) {
      const euphoric = clamp01((effectiveIntox - 0.05) / 0.3);
      targetBassBoostDb += euphoric * 1.1;
      targetMusicGain *= 1 + euphoric * 0.05;
      targetReverbSend = baseReverbSend + 0.14 * clamp01(effectiveIntox * 1.35);

      if (effectiveIntox > 0.35) {
        const tipsy = clamp01((effectiveIntox - 0.35) / 0.65);
        const swim = clamp01((effectiveIntox - 0.65) / 0.35);

        const breathLfo = clamp01(
          0.5 +
            0.36 * Math.sin(this.intoxPhase * 0.92) +
            0.14 * Math.sin(this.intoxPhase * 1.67 + 1.2)
        );
        const woozyFloor = expLerp(4200, 300, tipsy);
        const woozyCeil = expLerp(14000, 1250, tipsy);
        const woozyCap = expLerp(woozyFloor, woozyCeil, breathLfo);
        targetCutoff = expLerp(
          targetCutoff,
          Math.min(targetCutoff, woozyCap),
          Math.pow(tipsy, 0.85)
        );

        const panSway =
          (Math.sin(this.intoxPhase * 0.78) * 0.68 +
            Math.sin(this.intoxPhase * 1.37 + 0.7) * 0.32) *
          tipsy *
          0.42;
        targetPan = clamp(targetPan + panSway, -0.72, 0.72);

        if (swim > 0) {
          targetQ += swim * (0.9 + 0.62 * Math.sin(this.intoxPhase * 1.15));
          const volDip = 0.5 - 0.5 * Math.sin(this.intoxPhase * 0.88 + 0.4);
          targetMusicGain *= 1 - swim * (0.14 + 0.1 * volDip);
          targetCrowdGain *= 1 - swim * 0.38;
        }
      }
    }

    // Concussed low-pass ringing muffle when knocked out or at extreme daze
    if (daze > 0.02) {
      const concussedCutoff = expLerp(950, 230, daze);
      targetCutoff = Math.min(targetCutoff, concussedCutoff);
      targetQ = Math.max(targetQ, lerp(1.0, 1.9, daze));
      targetMusicGain *= 1 - daze * 0.28;
      targetCrowdGain *= 1 - daze * 0.55;
      targetStreetGain *= 1 - daze * 0.45;
      targetTrafficGain *= 1 - daze * 0.5;
      // Gentle, non-fatiguing cinematic ear-ringing harmonic shimmer
      const ringPulse = 0.82 + 0.18 * Math.sin(this.intoxPhase * 2.4);
      targetKoRingGain = daze * daze * 0.028 * ringPulse;
    }

    // Strict headroom ceilings: clubWarmth (2.0 dB) + muffleBassShelf (<= 4.0 dB) <= 6.0 dB max!
    targetQ = clamp(targetQ, 0.5, 2.5);
    targetBassBoostDb = clamp(targetBassBoostDb, 0, 4.0);
    targetMusicGain = clamp(targetMusicGain, 0.05, 1.0);

    const now = nodes.ctx.currentTime;
    const maxFreq = Math.min(20000, nodes.ctx.sampleRate * 0.45);
    const clampedCutoff = clamp(targetCutoff, 60, maxFreq);

    // Single-stage epsilon-gated smoothing (eliminates double smoothing & per-frame automation churn)
    this.setParamSmoothed('muffleFreq', nodes.muffleFilter.frequency, clampedCutoff, now, 0.075, 4.0);
    this.setParamSmoothed('muffleQ', nodes.muffleFilter.Q, targetQ, now, 0.07, 0.015);
    this.setParamSmoothed('bassShelf', nodes.muffleBassShelf.gain, targetBassBoostDb, now, 0.08, 0.04);
    this.setParamSmoothed('spatialGain', nodes.musicSpatialGain.gain, targetMusicGain, now, 0.07, 0.004);
    this.setParamSmoothed('musicPan', nodes.musicPanner.pan, targetPan, now, 0.06, 0.008);

    if (nodes.reverbSend) {
      this.setParamSmoothed('reverbSend', nodes.reverbSend.gain, targetReverbSend, now, 0.1, 0.005);
    }
    if (nodes.crowdGain && nodes.crowdFilter) {
      this.setParamSmoothed('crowdGain', nodes.crowdGain.gain, targetCrowdGain, now, 0.09, 0.003);
      this.setParamSmoothed(
        'crowdFreq',
        nodes.crowdFilter.frequency,
        clamp(targetCrowdCutoff, 120, maxFreq),
        now,
        0.09,
        8.0
      );
    }
    if (nodes.streetGain) {
      this.setParamSmoothed('streetGain', nodes.streetGain.gain, targetStreetGain, now, 0.1, 0.003);
    }
    if (nodes.trafficGain) {
      this.setParamSmoothed('trafficGain', nodes.trafficGain.gain, targetTrafficGain, now, 0.11, 0.003);
    }
    if (nodes.rubyLayerGain && nodes.rubyVaultFilter && nodes.rubyPanner) {
      this.setParamSmoothed('rubyGain', nodes.rubyLayerGain.gain, targetRubyGain, now, 0.09, 0.004);
      this.setParamSmoothed(
        'rubyFreq',
        nodes.rubyVaultFilter.frequency,
        clamp(targetRubyCutoff, 180, maxFreq),
        now,
        0.09,
        12.0
      );
      this.setParamSmoothed('rubyPan', nodes.rubyPanner.pan, targetRubyPan, now, 0.06, 0.008);
    }
    if (nodes.koRingGain) {
      this.setParamSmoothed('koRingGain', nodes.koRingGain.gain, targetKoRingGain, now, 0.14, 0.0008);
    }
  }
}
