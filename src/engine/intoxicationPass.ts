import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const IntoxicationShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uIntoxication: { value: 0 },
    uBeat: { value: 0 },
    uBlink: { value: 0 },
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

    varying vec2 vUv;

    vec2 clampUv(vec2 uv) {
      return clamp(uv, vec2(0.002), vec2(0.998));
    }

    void main() {
      // Zero-cost fast passthrough when sober and not blinking
      if (uIntoxication < 0.005 && uBlink < 0.005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      float intox = clamp(uIntoxication, 0.0, 1.0);
      float t = uTime;

      // Stage curves:
      // Euphoric (0.0 -> 0.35), Tipsy (0.28 -> 0.65), Sloshed/Blackout (0.55 -> 1.0)
      float euphoric = smoothstep(0.0, 0.32, intox);
      float tipsy = smoothstep(0.24, 0.62, intox);
      float sloshed = smoothstep(0.52, 0.96, intox);

      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // 1. Progressive liquid UV swim & radial dizziness warp
      float waveAmp = tipsy * 0.0045 + sloshed * 0.0115;
      vec2 swim = vec2(
        sin(vUv.y * 7.5 + t * 2.15) * 0.65 + cos(vUv.x * 5.0 - t * 1.45) * 0.35,
        cos(vUv.x * 6.8 + t * 1.85) * 0.6 + sin(vUv.y * 5.5 + t * 2.5) * 0.4
      ) * waveAmp;
      // Subtle radial breathing zoom warp
      float breathe = sin(t * 1.35) * (tipsy * 0.012 + sloshed * 0.022);
      vec2 baseUv = clampUv(vUv + swim - centered * breathe * dist);

      // 2. Progressive RGB chromatic aberration split
      float caAmount = (tipsy * 0.0042 + sloshed * 0.0095) * (0.55 + dist * 1.45) * (1.0 + uBeat * 0.28);
      vec2 caDir = normalize(centered + vec2(0.0001)) * caAmount;
      vec2 caHoriz = vec2(cos(t * 1.6), sin(t * 1.2) * 0.35) * (caAmount * 0.55);

      float rCh = texture2D(tDiffuse, clampUv(baseUv + caDir + caHoriz)).r;
      float gCh = texture2D(tDiffuse, baseUv).g;
      float bCh = texture2D(tDiffuse, clampUv(baseUv - caDir - caHoriz)).b;
      vec3 col = vec3(rCh, gCh, bCh);

      // 3. Soft peripheral blur at tipsy -> blackout
      if (tipsy > 0.02 && dist > 0.2) {
        float blurAmt = (tipsy * 0.0028 + sloshed * 0.0055) * smoothstep(0.2, 0.72, dist);
        vec3 blurSum = col;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(blurAmt, blurAmt))).rgb;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(-blurAmt, blurAmt))).rgb;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(blurAmt, -blurAmt))).rgb;
        blurSum += texture2D(tDiffuse, clampUv(baseUv + vec2(-blurAmt, -blurAmt))).rgb;
        col = mix(col, blurSum * 0.2, 0.55);
      }

      // 4. Unmistakable double-vision ghost copies (sloshed -> blackout)
      if (sloshed > 0.01) {
        vec2 ghostOffset = vec2(
          sin(t * 1.35) * 0.022 + cos(t * 0.65) * 0.012,
          cos(t * 1.05) * 0.009 + sin(t * 2.1) * 0.005
        ) * sloshed;
        vec3 ghostA = texture2D(tDiffuse, clampUv(baseUv + ghostOffset)).rgb;
        vec3 ghostB = texture2D(tDiffuse, clampUv(baseUv - ghostOffset * 0.72)).rgb;
        // Slight rosy/cyan tint on separated double-vision images
        ghostA *= vec3(1.08, 0.94, 1.05);
        ghostB *= vec3(0.92, 1.02, 1.1);
        float ghostMix = sloshed * 0.38;
        col = mix(col, (col * 0.52 + ghostA * 0.28 + ghostB * 0.20), ghostMix * 1.65);
      }

      // 5. Euphoric warm rose/gold saturation boost & dreamy radial highlight glow
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      float satBoost = 1.0 + euphoric * 0.26 - sloshed * 0.12 + uBeat * euphoric * 0.08;
      col = mix(vec3(luma), col, satBoost);
      vec3 warmTint = vec3(1.06, 0.99, 0.95);
      col *= mix(vec3(1.0), warmTint, euphoric * (0.45 + uBeat * 0.2));
      // Soft dreamy highlight bloom lift
      float brightMask = smoothstep(0.55, 1.35, luma);
      col += col * brightMask * (euphoric * 0.14 + uBeat * euphoric * 0.08);

      // 6. Pulsing tunnel vignette (soft rose-violet when euphoric, deeper dark when sloshed)
      float pulse = 0.5 + 0.5 * sin(t * 2.2);
      float vigStart = mix(0.62, 0.28, sloshed);
      float vigEnd = mix(1.05, 0.74, sloshed);
      float vig = smoothstep(vigStart, vigEnd, dist);
      float vigStrength = euphoric * 0.14 + tipsy * 0.24 + sloshed * (0.44 + pulse * 0.12);
      vec3 vigTint = mix(vec3(0.14, 0.03, 0.12), vec3(0.02, 0.01, 0.04), tipsy);
      col = mix(col, vigTint, clamp(vig * vigStrength, 0.0, 0.88));

      // 7. Heavy eyelid blink / blackout curtain (anatomical curved upper & lower lids)
      if (uBlink > 0.005) {
        float b = clamp(uBlink, 0.0, 1.0);
        // Arch slightly higher in center of eye, tighter at corners
        float eyeArch = (centered.x * centered.x) * 0.22;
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
  update: (elapsed: number, intoxicationLevel: number, beatEnergy: number, blink: number) => void;
}

export function createIntoxicationPass(): IntoxicationPassController {
  const pass = new ShaderPass(IntoxicationShader);
  return {
    pass,
    update(elapsed: number, intoxicationLevel: number, beatEnergy: number, blink: number) {
      pass.uniforms.uTime.value = elapsed;
      pass.uniforms.uIntoxication.value = intoxicationLevel;
      pass.uniforms.uBeat.value = beatEnergy;
      pass.uniforms.uBlink.value = blink;
    },
  };
}
