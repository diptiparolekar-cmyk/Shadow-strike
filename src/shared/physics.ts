import type { MapBlock, MapDef, Vec3 } from './catalog.ts';

export const PLAYER_RADIUS = 0.48;
export const PLAYER_HEIGHT = 1.82;
export const PLAYER_CROUCH_HEIGHT = 1.25;
export const PLAYER_EYE_HEIGHT = 1.6;
export const PLAYER_CROUCH_EYE_HEIGHT = 1.05;

export function getGroundHeightAt(x: number, z: number, map: MapDef, currentY = 0): number {
  let highest = 0;
  for (const b of map.blocks) {
    if (!b.walkable) continue;
    const minX = b.x - b.w * 0.5 - PLAYER_RADIUS * 0.4;
    const maxX = b.x + b.w * 0.5 + PLAYER_RADIUS * 0.4;
    const minZ = b.z - b.d * 0.5 - PLAYER_RADIUS * 0.4;
    const maxZ = b.z + b.d * 0.5 + PLAYER_RADIUS * 0.4;
    const top = b.y + b.h;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ && currentY + 0.75 >= top) {
      if (top > highest) highest = top;
    }
  }
  return highest;
}

export function resolveHorizontalCollision(
  x: number,
  y: number,
  z: number,
  map: MapDef,
  radius = PLAYER_RADIUS
): { x: number; z: number } {
  const limit = map.halfSize - 1.2;
  let rx = Math.max(-limit, Math.min(limit, x));
  let rz = Math.max(-limit, Math.min(limit, z));

  for (const b of map.blocks) {
    const top = b.y + b.h;
    if (y + 0.65 >= top) continue; // standing on top or jumping over
    if (y + PLAYER_HEIGHT <= b.y) continue; // below block

    const minX = b.x - b.w * 0.5;
    const maxX = b.x + b.w * 0.5;
    const minZ = b.z - b.d * 0.5;
    const maxZ = b.z + b.d * 0.5;

    const closestX = Math.max(minX, Math.min(maxX, rx));
    const closestZ = Math.max(minZ, Math.min(maxZ, rz));
    const dx = rx - closestX;
    const dz = rz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      } else {
        // Inside box: push out along nearest edge
        const dLeft = Math.abs(rx - minX);
        const dRight = Math.abs(maxX - rx);
        const dFront = Math.abs(rz - minZ);
        const dBack = Math.abs(maxZ - rz);
        const m = Math.min(dLeft, dRight, dFront, dBack);
        if (m === dLeft) rx = minX - radius;
        else if (m === dRight) rx = maxX + radius;
        else if (m === dFront) rz = minZ - radius;
        else rz = maxZ + radius;
      }
    }
  }

  rx = Math.max(-limit, Math.min(limit, rx));
  rz = Math.max(-limit, Math.min(limit, rz));
  return { x: rx, z: rz };
}

/** Slab method ray-vs-AABB intersection returning distance t in [0, maxDist] or null. */
export function intersectRayAABB(
  origin: Vec3,
  dir: Vec3,
  block: MapBlock,
  maxDist: number
): number | null {
  const minX = block.x - block.w * 0.5;
  const maxX = block.x + block.w * 0.5;
  const minY = block.y;
  const maxY = block.y + block.h;
  const minZ = block.z - block.d * 0.5;
  const maxZ = block.z + block.d * 0.5;

  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dir.x) < 1e-7) {
    if (origin.x < minX || origin.x > maxX) return null;
  } else {
    const inv = 1 / dir.x;
    let t1 = (minX - origin.x) * inv;
    let t2 = (maxX - origin.x) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dir.y) < 1e-7) {
    if (origin.y < minY || origin.y > maxY) return null;
  } else {
    const inv = 1 / dir.y;
    let t1 = (minY - origin.y) * inv;
    let t2 = (maxY - origin.y) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dir.z) < 1e-7) {
    if (origin.z < minZ || origin.z > maxZ) return null;
  } else {
    const inv = 1 / dir.z;
    let t1 = (minZ - origin.z) * inv;
    let t2 = (maxZ - origin.z) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (tmin < 0 || tmin > maxDist) return null;
  return tmin;
}

/** Returns true when no solid map block obstructs the segment from A to B. */
export function hasLineOfSight(a: Vec3, b: Vec3, map: MapDef): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.15) return true;
  const dir: Vec3 = { x: dx / dist, y: dy / dist, z: dz / dist };
  const maxDist = Math.max(0.05, dist - 0.18);

  for (const block of map.blocks) {
    const hit = intersectRayAABB(a, dir, block, maxDist);
    if (hit !== null) return false;
  }
  return true;
}

export function distance3(a: Vec3, b: Vec3): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function angleDiffRad(a: number, b: number): number {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
