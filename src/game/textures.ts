import * as THREE from 'three';
import type { MapId, SkinDef } from '../shared/catalog.ts';

const textureCache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function getGroundTexture(mapId: MapId, base: string, accent: string): THREE.CanvasTexture {
  const key = `ground_${mapId}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(512);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle deterministic grain & tile pattern
  let seed = mapId.length * 917;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (mapId === 'space_station' || mapId === 'neon_city' || mapId === 'abandoned_factory') {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(rand() * 440, rand() * 440, 48, 8);
    }
    if (mapId === 'neon_city') {
      ctx.fillStyle = 'rgba(34, 167, 240, 0.28)';
      ctx.fillRect(0, 250, 512, 6);
    }
    if (mapId === 'space_station') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(126, 0, 4, 512);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
      ctx.fillRect(382, 0, 4, 512);
    }
  } else {
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = i % 2 === 0 ? accent : 'rgba(255,255,255,0.06)';
      ctx.globalAlpha = 0.08 + rand() * 0.14;
      const sz = 2 + rand() * 14;
      ctx.fillRect(rand() * 512, rand() * 512, sz, sz * (mapId === 'desert_strike' ? 0.5 : 1));
    }
    ctx.globalAlpha = 1;
    if (mapId === 'frozen_frontier') {
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 10; i++) {
        ctx.beginPath();
        ctx.moveTo(rand() * 512, rand() * 512);
        ctx.lineTo(rand() * 512, rand() * 512);
        ctx.stroke();
      }
    }
  }

  const tex = finalizeTexture(c, 16, 16, true);
  textureCache.set(key, tex);
  return tex;
}

export function getStructureTexture(kind: string, baseColor: string): THREE.CanvasTexture {
  const key = `struct_${kind}_${baseColor}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(256);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  if (kind === 'crate') {
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 240, 240);
    for (let x = 28; x < 240; x += 28) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x, 12, 8, 232);
    }
    ctx.fillStyle = 'rgba(249,115,22,0.45)';
    ctx.fillRect(16, 22, 52, 12);
  } else if (kind === 'wall' || kind === 'bunker' || kind === 'tower') {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 3;
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 6, 6);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, 224, 256, 32);
  } else if (kind === 'platform' || kind === 'bridge') {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    // Hazard border stripes
    ctx.fillStyle = 'rgba(245,158,11,0.55)';
    for (let x = 0; x < 256; x += 32) {
      ctx.fillRect(x, 0, 16, 10);
      ctx.fillRect(x, 246, 16, 10);
    }
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 236, 236);
  }

  const tex = finalizeTexture(c, 1, 1, true);
  textureCache.set(key, tex);
  return tex;
}

export function getSkinTexture(skin: SkinDef): THREE.CanvasTexture {
  const key = `skin_${skin.id}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(256);
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, skin.primaryColor);
  grad.addColorStop(0.55, skin.secondaryColor);
  grad.addColorStop(1, skin.primaryColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  if (skin.animatedPattern === 'gold') {
    ctx.strokeStyle = skin.accentColor;
    ctx.lineWidth = 3;
    for (let y = 0; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 32) {
        ctx.beginPath();
        ctx.arc(x + ((y / 32) % 2) * 16, y, 16, 0, Math.PI);
        ctx.stroke();
      }
    }
  } else if (skin.animatedPattern === 'neon' || skin.animatedPattern === 'electric') {
    ctx.strokeStyle = skin.accentColor;
    ctx.lineWidth = 4;
    for (let i = -256; i < 512; i += 44) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 180, 256);
      ctx.stroke();
    }
  } else if (skin.animatedPattern === 'lava') {
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 5;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 22, 0);
      ctx.bezierCurveTo(i * 20 + 40, 80, i * 20 - 30, 170, i * 22 + 12, 256);
      ctx.stroke();
    }
  } else if (skin.animatedPattern === 'galaxy') {
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = i % 5 === 0 ? '#a5b4fc' : '#ffffff';
      ctx.globalAlpha = 0.4 + Math.random() * 0.6;
      const r = i % 9 === 0 ? 2.6 : 1.3;
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (skin.animatedPattern === 'ice' || skin.animatedPattern === 'diamond') {
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const cx = (i * 67) % 256;
      const cy = (i * 97) % 256;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 28);
      ctx.lineTo(cx + 24, cy);
      ctx.lineTo(cx, cy + 28);
      ctx.lineTo(cx - 24, cy);
      ctx.closePath();
      ctx.stroke();
    }
  } else if (skin.animatedPattern === 'toxic') {
    ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.arc((i * 53) % 256, (i * 79) % 256, 12 + (i % 4) * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Tactical brushed metal noise
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let y = 0; y < 256; y += 4) {
      ctx.fillRect(0, y, 256, 1);
    }
  }

  const tex = finalizeTexture(c, 1, 1, true);
  textureCache.set(key, tex);
  return tex;
}

export function disposeCachedTextures() {
  for (const t of textureCache.values()) {
    t.dispose();
  }
  textureCache.clear();
}
