import * as THREE from 'three';
import type { SandTexturePattern } from './types';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createBrushedMetalTextures(maxAnisotropy: number): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const rand = seededRand(4207);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, size, size);

  // Fine linear brushed streaks
  for (let i = 0; i < 1600; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 60 + rand() * 240;
    const tone = Math.floor(105 + rand() * 55);
    bCtx.fillStyle = `rgba(${tone},${tone},${tone},0.22)`;
    bCtx.fillRect(x, y, len, 1);

    const rTone = Math.floor(85 + rand() * 75);
    rCtx.fillStyle = `rgba(${rTone},${rTone},${rTone},0.18)`;
    rCtx.fillRect(x, y, len, 1.2);
  }

  // Subtle micro pitting/noise
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(90 + rand() * 80);
    bCtx.fillStyle = `rgba(${v},${v},${v},0.12)`;
    bCtx.fillRect(x, y, 2, 2);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.anisotropy = maxAnisotropy;

  return { bumpMap, roughnessMap };
}

export function createRadialContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlinthGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c1017';
  ctx.fillRect(0, 0, size, size);

  // Optical bench subtle dot & hairline grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Subtle tapped mounting holes (optical breadboard look)
  for (let x = step / 2; x < size; x += step) {
    for (let y = step / 2; y < size; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.06)';
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createFrequencyDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181d26';
  ctx.fillRect(0, 0, w, h);

  const ticks = 72;
  for (let i = 0; i < ticks; i++) {
    const x = (i / ticks) * w;
    const isMajor = i % 6 === 0;
    ctx.strokeStyle = isMajor ? 'rgba(226, 162, 63, 0.85)' : 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = isMajor ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, h * 0.18);
    ctx.lineTo(x, isMajor ? h * 0.62 : h * 0.44);
    ctx.stroke();

    if (isMajor) {
      ctx.fillStyle = 'rgba(236, 239, 244, 0.72)';
      ctx.font = '500 18px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round((i / ticks) * 360)}°`, x, h * 0.84);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a high-contrast procedural sand grain sprite texture so each GPU
 * particle reads as a faceted mineral grain, crystal, or metallic flake.
 */
export function createSandGrainSpriteTexture(pattern: SandTexturePattern): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(pattern === 'silica' ? 101 : pattern === 'quartz' ? 202 : pattern === 'crystalline' ? 303 : pattern === 'metallic' ? 404 : 505);

  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  if (pattern === 'crystalline' || pattern === 'quartz') {
    // Crisp faceted mineral crystal grain
    const sides = pattern === 'crystalline' ? 6 : 7;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + rand() * 0.25;
      const r = size * (0.34 + rand() * 0.1);
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(-size * 0.1, -size * 0.12, size * 0.04, 0, 0, size * 0.45);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.55, 'rgba(230, 236, 244, 0.94)');
    grad.addColorStop(0.88, 'rgba(170, 185, 200, 0.65)');
    grad.addColorStop(1, 'rgba(170, 185, 200, 0)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner bright facet ridge
    ctx.beginPath();
    ctx.moveTo(-size * 0.18, -size * 0.15);
    ctx.lineTo(size * 0.1, -size * 0.06);
    ctx.lineTo(-size * 0.04, size * 0.2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fill();
    ctx.restore();
  } else if (pattern === 'metallic') {
    // Burnished micro-flake with sharp specular center
    const grad = ctx.createRadialGradient(cx - 8, cy - 8, 2, cx, cy, size * 0.42);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(248, 232, 195, 0.98)');
    grad.addColorStop(0.7, 'rgba(190, 155, 100, 0.85)');
    grad.addColorStop(1, 'rgba(120, 90, 50, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * 0.4, size * 0.34, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (pattern === 'basalt') {
    // Irregular matte volcanic grain
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    const pts = 11;
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const r = size * (0.31 + rand() * 0.13);
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    const grad = ctx.createRadialGradient(-size * 0.08, -size * 0.08, size * 0.05, 0, 0, size * 0.44);
    grad.addColorStop(0, 'rgba(245, 236, 228, 1)');
    grad.addColorStop(0.55, 'rgba(190, 180, 172, 0.94)');
    grad.addColorStop(0.88, 'rgba(110, 102, 96, 0.6)');
    grad.addColorStop(1, 'rgba(80, 75, 70, 0)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Mineral speckles inside grain
    for (let i = 0; i < 18; i++) {
      const px = (rand() - 0.5) * size * 0.52;
      const py = (rand() - 0.5) * size * 0.52;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.3)';
      ctx.fillRect(px, py, 4, 4);
    }
    ctx.restore();
  } else {
    // Silica natural rounded mineral grain with soft shading
    const grad = ctx.createRadialGradient(cx - 10, cy - 12, 4, cx, cy, size * 0.44);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.45, 'rgba(240, 232, 218, 0.96)');
    grad.addColorStop(0.78, 'rgba(185, 170, 148, 0.78)');
    grad.addColorStop(1, 'rgba(185, 170, 148, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.43, 0, Math.PI * 2);
    ctx.fill();

    // Subtle micro-speckle for tactile sand grain texture
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * size * 0.28;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(255,255,255,0.32)' : 'rgba(80,60,30,0.24)';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.5 + rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
