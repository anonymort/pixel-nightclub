import * as THREE from 'three';
import type { TextureLibrary } from '../types';

// Deterministic fast PRNG so procedural textures look sharp and consistent every run
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor = true,
  repeat = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTextures(anisotropy: number): {
  asphalt: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = mulberry32(101);
  const [cColor, ctxColor] = makeCanvas(size, size);
  const [cRough, ctxRough] = makeCanvas(size, size);

  // Dark wet night asphalt base
  ctxColor.fillStyle = '#181920';
  ctxColor.fillRect(0, 0, size, size);

  // Mid-high roughness dry patches
  ctxRough.fillStyle = '#b4b4b4';
  ctxRough.fillRect(0, 0, size, size);

  // Organic dampness clouds & glossy rain puddles
  for (let i = 0; i < 24; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 45 + rand() * 115;
    const isPuddle = i < 9;

    // Wrap across edges for seamless tiling
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const gColor = ctxColor.createRadialGradient(x + ox, y + oy, r * 0.15, x + ox, y + oy, r);
        gColor.addColorStop(0, isPuddle ? 'rgba(9, 10, 16, 0.55)' : 'rgba(28, 30, 38, 0.25)');
        gColor.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctxColor.fillStyle = gColor;
        ctxColor.beginPath();
        ctxColor.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctxColor.fill();

        const gRough = ctxRough.createRadialGradient(x + ox, y + oy, r * 0.2, x + ox, y + oy, r);
        // Low roughness (dark gray/black) = mirror-like wet puddle
        gRough.addColorStop(0, isPuddle ? 'rgba(18, 18, 18, 0.92)' : 'rgba(110, 110, 110, 0.45)');
        gRough.addColorStop(0.65, isPuddle ? 'rgba(42, 42, 42, 0.65)' : 'rgba(140, 140, 140, 0.2)');
        gRough.addColorStop(1, 'rgba(180, 180, 180, 0)');
        ctxRough.fillStyle = gRough;
        ctxRough.beginPath();
        ctxRough.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctxRough.fill();
      }
    }
  }

  // Fine mineral aggregate speckle
  const imgColor = ctxColor.getImageData(0, 0, size, size);
  const imgRough = ctxRough.getImageData(0, 0, size, size);
  const dC = imgColor.data;
  const dR = imgRough.data;
  for (let i = 0; i < dC.length; i += 4) {
    const n = (rand() - 0.5) * 26;
    const sparkle = rand() > 0.985 ? 24 : 0;
    dC[i] = Math.max(0, Math.min(255, dC[i] + n + sparkle));
    dC[i + 1] = Math.max(0, Math.min(255, dC[i + 1] + n + sparkle));
    dC[i + 2] = Math.max(0, Math.min(255, dC[i + 2] + n + sparkle + 2));

    const rNoise = (rand() - 0.5) * 18;
    const rv = Math.max(12, Math.min(235, dR[i] + rNoise));
    dR[i] = rv;
    dR[i + 1] = rv;
    dR[i + 2] = rv;
  }
  ctxColor.putImageData(imgColor, 0, 0);
  ctxRough.putImageData(imgRough, 0, 0);

  // Subtle hairline road cracks
  ctxColor.strokeStyle = 'rgba(7, 7, 10, 0.55)';
  ctxColor.lineWidth = 1.2;
  for (let c = 0; c < 4; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctxColor.beginPath();
    ctxColor.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (rand() - 0.5) * 34;
      cy += (rand() - 0.5) * 34;
      ctxColor.lineTo(cx, cy);
    }
    ctxColor.stroke();
  }

  return {
    asphalt: finalizeTexture(cColor, anisotropy, true, true),
    asphaltRoughness: finalizeTexture(cRough, anisotropy, false, true),
  };
}

function createSidewalkTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(202);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#33353e';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const shade = 44 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 7})`;
      ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);

      // Subtle bevel highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(gx * step + 3, gy * step + 3, step - 6, step - 6);
    }
  }

  // Grit & rain mottling
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.03 + rand() * 0.05})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Expansion joint lines
  ctx.strokeStyle = '#191a20';
  ctx.lineWidth = 4;
  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  return finalizeTexture(canvas, anisotropy, true, true);
}

function createBrickTextures(anisotropy: number): {
  brick: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = mulberry32(303);
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBump, ctxBump] = makeCanvas(size, size);

  // Dark mortar base
  ctxCol.fillStyle = '#141218';
  ctxCol.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#202020';
  ctxBump.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const bh = size / rows;
  const bw = size / cols;
  const mortar = 3;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset;
      const y = r * bh;

      const baseR = 46 + Math.floor(rand() * 24);
      const baseG = 32 + Math.floor(rand() * 14);
      const baseB = 38 + Math.floor(rand() * 18);

      ctxCol.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      ctxCol.fillRect(x + mortar, y + mortar, bw - mortar * 2, bh - mortar * 2);

      // Slight top edge highlight
      ctxCol.fillStyle = 'rgba(255,220,235,0.05)';
      ctxCol.fillRect(x + mortar, y + mortar, bw - mortar * 2, 2);

      const bumpVal = 175 + Math.floor(rand() * 60);
      ctxBump.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
      ctxBump.fillRect(x + mortar, y + mortar, bw - mortar * 2, bh - mortar * 2);
    }
  }

  // Fine brick texture grain
  for (let i = 0; i < 6000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * 0.09;
    ctxCol.fillStyle = rand() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,230,240,${a * 0.45})`;
    ctxCol.fillRect(x, y, 2, 2);
  }

  return {
    brick: finalizeTexture(cCol, anisotropy, true, true),
    brickBump: finalizeTexture(cBump, anisotropy, false, true),
  };
}

function createConcreteTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(404);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#1e2028';
  ctx.fillRect(0, 0, size, size);

  // Polished trowel clouds
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 40 + rand() * 90;
    const shade = rand() > 0.5 ? 'rgba(56, 60, 74, 0.14)' : 'rgba(12, 13, 18, 0.18)';
    const g = ctx.createRadialGradient(x, y, 5, x, y, r);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Architectural slab seams
  ctx.strokeStyle = 'rgba(8, 9, 13, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // Micro speckle
  for (let i = 0; i < 5000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(canvas, anisotropy, true, true);
}

function createWoodTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(505);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#2d1c14';
  ctx.fillRect(0, 0, size, size);

  const planks = 6;
  const pw = size / planks;

  for (let p = 0; p < planks; p++) {
    const px = p * pw;
    const r = 42 + Math.floor(rand() * 18);
    const g = 25 + Math.floor(rand() * 10);
    const b = 18 + Math.floor(rand() * 8);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(px, 0, pw, size);

    // Longitudinal wood grain streaks
    for (let s = 0; s < 55; s++) {
      const gx = px + rand() * pw;
      const alpha = 0.05 + rand() * 0.14;
      ctx.strokeStyle = rand() > 0.4 ? `rgba(18, 9, 5, ${alpha})` : `rgba(92, 58, 38, ${alpha})`;
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(
        gx + (rand() - 0.5) * 8,
        size * 0.33,
        gx + (rand() - 0.5) * 8,
        size * 0.66,
        gx,
        size
      );
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(10, 5, 3, 0.72)';
    ctx.fillRect(px, 0, 2, size);
  }

  return finalizeTexture(canvas, anisotropy, true, true);
}

function createLeatherTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(606);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#1b141c';
  ctx.fillRect(0, 0, size, size);

  // Diamond tufted pattern
  const cell = 64;
  for (let y = 0; y < size + cell; y += cell) {
    for (let x = 0; x < size + cell; x += cell) {
      const cx = x;
      const cy = y;
      // Puff cushion highlight
      const g = ctx.createRadialGradient(cx + cell * 0.5, cy + cell * 0.5, 4, cx + cell * 0.5, cy + cell * 0.5, cell * 0.55);
      g.addColorStop(0, 'rgba(62, 46, 68, 0.45)');
      g.addColorStop(0.7, 'rgba(26, 18, 28, 0.25)');
      g.addColorStop(1, 'rgba(8, 5, 10, 0.65)');
      ctx.fillStyle = g;
      ctx.fillRect(cx, cy, cell, cell);
    }
  }

  // Tuft crease lines
  ctx.strokeStyle = 'rgba(6, 4, 8, 0.68)';
  ctx.lineWidth = 2;
  for (let i = -size; i < size * 2; i += cell) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }

  // Tuft buttons at intersections
  for (let y = 0; y <= size; y += cell) {
    for (let x = 0; x <= size; x += cell) {
      for (const [bx, by] of [
        [x, y],
        [x + cell * 0.5, y + cell * 0.5],
      ]) {
        ctx.fillStyle = '#09060c';
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(130, 100, 140, 0.28)';
        ctx.beginPath();
        ctx.arc(bx - 1.2, by - 1.2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Fine pebble grain
  for (let i = 0; i < 4500; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  return finalizeTexture(canvas, anisotropy, true, true);
}

function createVelvetTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(707);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#4a0b24';
  ctx.fillRect(0, 0, size, size);

  // Plush soft sheen billows
  for (let i = 0; i < 28; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 50 + rand() * 110;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, rand() > 0.45 ? 'rgba(138, 22, 68, 0.28)' : 'rgba(34, 4, 18, 0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Micro-velour fibers
  for (let i = 0; i < 9000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 130, 180, 0.04)' : 'rgba(15, 0, 8, 0.08)';
    ctx.fillRect(x, y, 1, 3);
  }

  return finalizeTexture(canvas, anisotropy, true, true);
}

function createMetalTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(808);
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#565c69';
  ctx.fillRect(0, 0, size, size);

  // Horizontal brushed hairline streaks
  for (let y = 0; y < size; y++) {
    const delta = Math.floor((rand() - 0.5) * 28);
    const v = 82 + delta;
    ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 12})`;
    ctx.fillRect(0, y, size, 1);
  }

  for (let i = 0; i < 600; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 30 + rand() * 140;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, len, 1);
  }

  return finalizeTexture(canvas, anisotropy, true, true);
}

function createAcousticPanelTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);

  // Deep acoustic charcoal felt backing
  ctx.fillStyle = '#0e0e14';
  ctx.fillRect(0, 0, size, size);

  // Vertical architectural dark-walnut / charcoal acoustic slats
  const slats = 16;
  const pitch = size / slats;
  const slatW = pitch * 0.62;

  for (let i = 0; i < slats; i++) {
    const x = i * pitch + (pitch - slatW) * 0.5;
    const grad = ctx.createLinearGradient(x, 0, x + slatW, 0);
    grad.addColorStop(0, '#1d1b24');
    grad.addColorStop(0.25, '#2f2a38');
    grad.addColorStop(0.75, '#25212d');
    grad.addColorStop(1, '#16141c');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, slatW, size);

    // Crisp rim highlight
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(x + 1, 0, 1.5, size);
  }

  // Subtle horizontal mounting channels
  ctx.fillStyle = 'rgba(8, 8, 12, 0.65)';
  ctx.fillRect(0, size * 0.5 - 3, size, 6);

  return finalizeTexture(canvas, anisotropy, true, true);
}

export function createTextureLibrary(renderer: THREE.WebGLRenderer, maxAnisotropy = 8): TextureLibrary {
  const anisotropy = Math.min(maxAnisotropy, renderer.capabilities.getMaxAnisotropy());
  const { asphalt, asphaltRoughness } = createAsphaltTextures(anisotropy);
  const sidewalk = createSidewalkTexture(anisotropy);
  const { brick, brickBump } = createBrickTextures(anisotropy);
  const concrete = createConcreteTexture(anisotropy);
  const wood = createWoodTexture(anisotropy);
  const leather = createLeatherTexture(anisotropy);
  const velvet = createVelvetTexture(anisotropy);
  const metal = createMetalTexture(anisotropy);
  const acousticPanel = createAcousticPanelTexture(anisotropy);

  interface SignEntry {
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
    text: string;
    color: string;
    bg: string;
    width: number;
    height: number;
  }

  const signCache = new Map<string, SignEntry>();
  let fontRefreshScheduled = false;
  let disposed = false;

  const drawNeonSign = (
    canvas: HTMLCanvasElement,
    text: string,
    color: string,
    bg: string,
    width: number,
    height: number
  ): void => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle dark backing vignette
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      height * 0.1,
      width * 0.5,
      height * 0.5,
      width * 0.6
    );
    bgGrad.addColorStop(0, 'rgba(255,255,255,0.06)');
    bgGrad.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Outer neon border frame
    const pad = Math.max(10, Math.floor(height * 0.09));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(3, Math.floor(height * 0.02));
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
    ctx.restore();

    // Auto-fit font size so multi-word or long signs never clip
    let fontSize = Math.floor(height * 0.46);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    while (fontSize > 18) {
      ctx.font = `800 ${fontSize}px "Orbitron", "Inter", sans-serif`;
      const metrics = ctx.measureText(text);
      if (metrics.width <= width - pad * 3.4) break;
      fontSize -= 4;
    }

    // Multi-pass glowing neon tube rendering
    ctx.save();
    ctx.font = `800 ${fontSize}px "Orbitron", "Inter", sans-serif`;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 34;
    ctx.fillText(text, width * 0.5, height * 0.52);

    ctx.shadowBlur = 14;
    ctx.fillText(text, width * 0.5, height * 0.52);

    // White-hot neon inner core
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.86;
    ctx.shadowBlur = 6;
    ctx.fillText(text, width * 0.5, height * 0.52);
    ctx.restore();
  };

  const scheduleOrbitronRefresh = (): void => {
    if (fontRefreshScheduled || typeof document === 'undefined' || !('fonts' in document)) return;
    try {
      if (document.fonts.check('800 32px "Orbitron"')) return;
      fontRefreshScheduled = true;
      document.fonts.ready
        .then(() => {
          if (disposed) return;
          for (const entry of signCache.values()) {
            drawNeonSign(
              entry.canvas,
              entry.text,
              entry.color,
              entry.bg,
              entry.width,
              entry.height
            );
            entry.tex.needsUpdate = true;
          }
        })
        .catch(() => {
          // Font API rejected or unavailable; fallback font already rendered
        });
    } catch {
      // Ignore environments without FontFaceSet support
    }
  };

  const signTexture = (
    text: string,
    color: string,
    bg = '#07060f',
    width = 1024,
    height = 256
  ): THREE.CanvasTexture => {
    const cacheKey = `${text}|${color}|${bg}|${width}x${height}`;
    const cached = signCache.get(cacheKey);
    if (cached) return cached.tex;

    const [canvas] = makeCanvas(width, height);
    drawNeonSign(canvas, text, color, bg, width, height);

    const tex = finalizeTexture(canvas, anisotropy, true, false);
    signCache.set(cacheKey, { canvas, tex, text, color, bg, width, height });
    scheduleOrbitronRefresh();
    return tex;
  };

  const dispose = (): void => {
    disposed = true;
    asphalt.dispose();
    asphaltRoughness.dispose();
    sidewalk.dispose();
    brick.dispose();
    brickBump.dispose();
    concrete.dispose();
    wood.dispose();
    leather.dispose();
    velvet.dispose();
    metal.dispose();
    acousticPanel.dispose();
    for (const entry of signCache.values()) {
      entry.tex.dispose();
    }
    signCache.clear();
  };

  return {
    asphalt,
    asphaltRoughness,
    sidewalk,
    brick,
    brickBump,
    concrete,
    wood,
    leather,
    velvet,
    metal,
    acousticPanel,
    signTexture,
    dispose,
  };
}
