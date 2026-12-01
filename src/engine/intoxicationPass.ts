import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const IntoxicationShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uIntoxication: { value: 0 },
    uBeat: { value: 0 },
    uBlink: { value: 0 },
    uAspect: { value: 16 / 9 },
    uComfort: { value: 0 },
    uVisor: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uIntoxication;
    uniform float uBeat;
    uniform float uBlink;
    uniform float uAspect;
    uniform float uComfort;
    uniform float uVisor;

    varying vec2 vUv;

    vec2 clampUv(vec2 uv) {
      return clamp(uv, vec2(0.002), vec2(0.998));
    }

    void main() {
      // Zero-cost fast passthrough when sober, eyes open, and visor off
      if (uIntoxication < 0.005 && uBlink < 0.005 && uVisor < 0.005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      float intox = clamp(uIntoxication, 0.0, 1.0);
      float comfort = clamp(uComfort, 0.0, 1.0);
      float motionScale = 1.0 - comfort;
      float t = uTime;
      float aspect = max(uAspect, 0.5);

      // Stage curves:
      // Euphoric (0.0 -> 0.32), Tipsy (0.24 -> 0.62), Sloshed/Blackout (0.52 -> 0.96)
      float euphoric = smoothstep(0.0, 0.32, intox);
      float tipsy = smoothstep(0.24, 0.62, intox);
      float sloshed = smoothstep(0.52, 0.96, intox);

      vec2 centered = vUv - 0.5;
      // Aspect-corrected radial space so vignette, blur, CA, and eyelids remain circular
      vec2 aspectCentered = vec2(centered.x * aspect, centered.y);
      float maxRadius = length(vec2(0.5 * aspect, 0.5));
      float radialNorm = length(aspectCentered) / max(maxRadius, 0.5);
      vec2 isoScale = vec2(1.0 / aspect, 1.0);

      // 1. Progressive liquid UV swim & radial dizziness warp (suppressed in Comfort Mode)
      float waveAmp = (tipsy * 0.0042 + sloshed * 0.0108) * motionScale;
      vec2 swim = vec2(
        sin(vUv.y * 7.5 + t * 2.15) * 0.65 + cos(vUv.x * 5.0 - t * 1.45) * 0.35,
        cos(vUv.x * 6.8 + t * 1.85) * 0.6 + sin(vUv.y * 5.5 + t * 2.5) * 0.4
      ) * waveAmp * isoScale;
      float breathe = sin(t * 1.35) * (tipsy * 0.011 + sloshed * 0.020) * motionScale;
      vec2 baseUv = clampUv(vUv + swim - centered * breathe * radialNorm);

      // 2. Progressive RGB chromatic aberration split (aspect-compensated)
      float caAmount =
        (tipsy * 0.0038 + sloshed * 0.0086) *
        (0.45 + radialNorm * 1.35) *
        (1.0 + uBeat * 0.25 * motionScale) *
        mix(1.0, 0.28, comfort);
      vec2 caDir = normalize(aspectCentered + vec2(0.0001)) * caAmount * isoScale;
      vec2 caHoriz = vec2(cos(t * 1.6), sin(t * 1.2) * 0.35) * (caAmount * 0.48 * motionScale) * isoScale;

      vec3 col;
      if (caAmount > 0.0001) {
        float rCh = texture2D(tDiffuse, clampUv(baseUv + caDir + caHoriz)).r;
        float gCh = texture2D(tDiffuse, baseUv).g;
        float bCh = texture2D(tDiffuse, clampUv(baseUv - caDir - caHoriz)).b;
        col = vec3(rCh, gCh, bCh);
      } else {
        col = texture2D(tDiffuse, baseUv).rgb;
      }

      // 3. Clean 9-tap Gaussian isotropic peripheral blur (no 4-tap diagonal ringing)
      if (tipsy > 0.02 && radialNorm > 0.28) {
        float blurAmt = (tipsy * 0.0026 + sloshed * 0.0052) * smoothstep(0.28, 0.95, radialNorm);
        vec2 o = isoScale * blurAmt;
        vec2 od = o * 0.7071;
        vec3 blurSum = col * 0.24;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(o.x, 0.0))).rgb * 0.12;
        blurSum += texture2D(tDiffuse, clampUv(baseUv - vec2(o.x, 0.0))).rgb * 0.12;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(0.0, o.y))).rgb * 0.12;
        blurSum += texture2D(tDiffuse, clampUv(baseUv - vec2(0.0, o.y))).rgb * 0.12;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(od.x, od.y))).rgb * 0.07;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(-od.x, od.y))).rgb * 0.07;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(od.x, -od.y))).rgb * 0.07;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(-od.x, -od.y))).rgb * 0.07;
        col = mix(col, blurSum, 0.62);
      }

      // 4. Double-vision ghost copies (sloshed -> blackout; disabled in Comfort Mode)
      if (sloshed > 0.01 && motionScale > 0.01) {
        vec2 ghostOffset = vec2(
          sin(t * 1.35) * 0.020 + cos(t * 0.65) * 0.011,
          cos(t * 1.05) * 0.009 + sin(t * 2.1) * 0.005
        ) * sloshed * motionScale * isoScale;
        vec3 ghostA = texture2D(tDiffuse, clampUv(baseUv + ghostOffset)).rgb;
        vec3 ghostB = texture2D(tDiffuse, clampUv(baseUv - ghostOffset * 0.72)).rgb;
        ghostA *= vec3(1.07, 0.95, 1.04);
        ghostB *= vec3(0.93, 1.02, 1.08);
        float ghostMix = sloshed * 0.36 * motionScale;
        col = mix(col, (col * 0.52 + ghostA * 0.28 + ghostB * 0.20), ghostMix * 1.6);
      }

      // 5. Euphoric warm rose/gold saturation boost & dreamy linear-HDR highlight glow
      if (euphoric > 0.005) {
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float satBoost = 1.0 + euphoric * 0.24 - sloshed * 0.10 + uBeat * euphoric * 0.06 * motionScale;
        col = max(vec3(0.0), mix(vec3(luma), col, satBoost));
        vec3 warmTint = vec3(1.05, 0.985, 0.94);
        col *= mix(vec3(1.0), warmTint, euphoric * (0.42 + uBeat * 0.16 * motionScale));
        float brightMask = smoothstep(0.65, 1.65, luma);
        col += col * brightMask * (euphoric * 0.11 + uBeat * euphoric * 0.06 * motionScale);
      }

      // 6. Subtle Club Shades neon-visor tint (linear HDR space)
      if (uVisor > 0.005) {
        float v = clamp(uVisor, 0.0, 1.0);
        // Cool smoked tint + subtle cyan/magenta edge polarization
        col *= mix(vec3(1.0), vec3(0.84, 0.94, 1.05), v * 0.45);
        float edgeGlow = smoothstep(0.52, 1.02, radialNorm);
        vec3 visorRim = mix(vec3(0.0, 0.045, 0.065), vec3(0.055, 0.008, 0.042), vUv.x);
        col += visorRim * edgeGlow * v * 0.65;
        // Faint horizontal visor scanline shimmer
        float scan = 0.985 + 0.015 * sin(vUv.y * 220.0);
        col *= mix(1.0, scan, v);
      }

      // 7. Aspect-circular pulsing tunnel vignette calibrated for linear-HDR before OutputPass
      if (intox > 0.005) {
        float pulse = 0.5 + 0.5 * sin(t * 2.2) * motionScale;
        float vigStart = mix(0.64, 0.34, sloshed);
        float vigEnd = mix(1.08, 0.86, sloshed);
        float vig = smoothstep(vigStart, vigEnd, radialNorm);
        float vigStrength = euphoric * 0.18 + tipsy * 0.26 + sloshed * (0.48 + pulse * 0.10);
        float vigAmount = clamp(vig * vigStrength, 0.0, 0.88);
        // Linear-space dark rose-violet -> deep midnight indigo (avoids washed-out sRGB fog)
        vec3 vigTintLinear = mix(vec3(0.018, 0.0025, 0.016), vec3(0.0012, 0.0006, 0.003), tipsy);
        col = col * (1.0 - vigAmount) + vigTintLinear * vigAmount;
      }

      // 8. Heavy eyelid blink / blackout curtain (aspect-normalized anatomical arch)
      if (uBlink > 0.005) {
        float b = clamp(uBlink, 0.0, 1.0);
        float normX = clamp(centered.x * (aspect / 1.7778), -0.65, 0.65);
        float eyeArch = (normX * normX) * 0.24;
        float halfOpen = max(0.0, (1.0 - b * 1.04) * 0.54 - eyeArch * b);
        float lidDist = abs(vUv.y - 0.5);
        float lidMask = smoothstep(halfOpen - 0.06, halfOpen + 0.04, lidDist);
        float blackout = max(lidMask, smoothstep(0.88, 0.99, b));
        col *= (1.0 - blackout);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface IntoxicationPassController {
  pass: ShaderPass;
  setAspect: (aspect: number) => void;
  update: (
    elapsed: number,
    intoxicationLevel: number,
    beatEnergy: number,
    blink: number,
    comfortMode?: boolean,
    visorStrength?: number
  ) => void;
  dispose: () => void;
}

export function createIntoxicationPass(): IntoxicationPassController {
  const pass = new ShaderPass(IntoxicationShader);
  if (typeof window !== 'undefined') {
    pass.uniforms.uAspect.value = window.innerWidth / Math.max(1, window.innerHeight);
  }
  return {
    pass,
    setAspect(aspect: number) {
      pass.uniforms.uAspect.value = Math.max(0.5, aspect);
    },
    update(
      elapsed: number,
      intoxicationLevel: number,
      beatEnergy: number,
      blink: number,
      comfortMode = false,
      visorStrength = 0
    ) {
      pass.uniforms.uTime.value = elapsed;
      pass.uniforms.uIntoxication.value = intoxicationLevel;
      pass.uniforms.uBeat.value = beatEnergy;
      pass.uniforms.uBlink.value = blink;
      pass.uniforms.uComfort.value = comfortMode ? 1 : 0;
      pass.uniforms.uVisor.value = visorStrength;
    },
    dispose() {
      pass.dispose();
    },
  };
}
