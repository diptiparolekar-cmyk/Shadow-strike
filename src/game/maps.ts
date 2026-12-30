import * as THREE from 'three';
import type { MapDef } from '../shared/catalog.ts';
import { getGroundTexture, getStructureTexture } from './textures.ts';

export interface BuiltMapScene {
  group: THREE.Group;
  particles: THREE.Points | null;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

export function buildMapEnvironment(map: MapDef, allowShadows: boolean): BuiltMapScene {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // Ground extending well past playable perimeter so world never floats in a void
  const groundSize = 240;
  const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize);
  const groundTex = getGroundTexture(map.id, map.groundColor, map.groundAccent);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: map.id === 'neon_city' || map.id === 'space_station' ? 0.35 : 0.85,
    metalness: map.id === 'space_station' ? 0.52 : map.id === 'neon_city' ? 0.28 : 0.08,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = allowShadows;
  group.add(ground);
  disposables.push(groundGeo, groundMat);

  // Subtle inner arena floor marking (offset Y by 0.02 to prevent Z-fighting)
  const ringGeo = new THREE.RingGeometry(8, 8.4, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: map.accentLight,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  });
  const centerRing = new THREE.Mesh(ringGeo, ringMat);
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.025;
  group.add(centerRing);
  disposables.push(ringGeo, ringMat);

  // Build deterministic collision blocks with architectural accents
  for (const b of map.blocks) {
    const baseColor = b.color || '#5a6270';
    const tex = getStructureTexture(b.kind, baseColor);
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: b.kind === 'vehicle' || map.id === 'space_station' ? 0.42 : 0.78,
      metalness: b.kind === 'vehicle' || map.id === 'space_station' ? 0.58 : 0.14,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, b.y + b.h * 0.5, b.z);
    mesh.castShadow = allowShadows;
    mesh.receiveShadow = allowShadows;
    group.add(mesh);
    disposables.push(geo, mat);

    // Extra detail silhouettes per block kind
    if (b.kind === 'vehicle') {
      const cabGeo = new THREE.BoxGeometry(b.w * 0.8, b.h * 0.45, b.d * 0.48);
      const cabMat = new THREE.MeshStandardMaterial({ color: 0x262d33, roughness: 0.45, metalness: 0.55 });
      const cab = new THREE.Mesh(cabGeo, cabMat);
      cab.position.set(b.x, b.y + b.h + b.h * 0.2, b.z);
      cab.castShadow = allowShadows;
      group.add(cab);
      disposables.push(cabGeo, cabMat);
    } else if (b.kind === 'tower') {
      const roofGeo = new THREE.BoxGeometry(b.w * 1.45, 0.35, b.d * 1.45);
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x252b30, roughness: 0.6, metalness: 0.4 });
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.set(b.x, b.y + b.h + 0.15, b.z);
      group.add(roof);
      const beaconGeo = new THREE.SphereGeometry(0.22, 8, 8);
      const beaconMat = new THREE.MeshBasicMaterial({ color: map.accentLight });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(b.x, b.y + b.h + 0.55, b.z);
      group.add(beacon);
      disposables.push(roofGeo, roofMat, beaconGeo, beaconMat);
    } else if (b.kind === 'pillar' && (map.id === 'neon_city' || map.id === 'space_station')) {
      const stripGeo = new THREE.BoxGeometry(b.w + 0.12, 0.14, b.d + 0.12);
      const stripMat = new THREE.MeshBasicMaterial({ color: map.accentLight });
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(b.x, b.y + b.h * 0.72, b.z);
      group.add(strip);
      disposables.push(stripGeo, stripMat);
    } else if (b.kind === 'bunker') {
      const capGeo = new THREE.BoxGeometry(b.w + 0.24, 0.26, b.d + 0.24);
      const capMat = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.72, metalness: 0.25 });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(b.x, b.y + b.h + 0.12, b.z);
      group.add(cap);
      disposables.push(capGeo, capMat);
    }
  }

  // Natural outer scenery silhouettes (beyond the playable perimeter fence)
  if (map.id === 'desert_strike' || map.id === 'frozen_frontier') {
    const moundMat = new THREE.MeshStandardMaterial({
      color: map.id === 'desert_strike' ? 0xb48a58 : 0xbdd0e2,
      roughness: 0.92,
      metalness: 0.04,
    });
    const moundGeo = new THREE.ConeGeometry(24, map.id === 'frozen_frontier' ? 28 : 16, 7);
    const count = 14;
    const inst = new THREE.InstancedMesh(moundGeo, moundMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = 66 + (i % 3) * 14;
      dummy.position.set(Math.cos(ang) * dist, map.id === 'frozen_frontier' ? 12 : 6, Math.sin(ang) * dist);
      dummy.scale.set(0.9 + (i % 4) * 0.25, 0.8 + (i % 3) * 0.3, 1);
      dummy.rotation.y = ang;
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    group.add(inst);
    disposables.push(moundGeo, moundMat);
  } else if (map.id === 'neon_city' || map.id === 'abandoned_factory') {
    const towerMat = new THREE.MeshStandardMaterial({
      color: map.id === 'neon_city' ? 0x101827 : 0x2c3036,
      roughness: 0.55,
      metalness: 0.45,
    });
    const towerGeo = new THREE.BoxGeometry(10, 32, 10);
    const count = 18;
    const inst = new THREE.InstancedMesh(towerGeo, towerMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = 56 + (i % 3) * 14;
      const h = map.id === 'neon_city' ? 0.8 + (i % 4) * 0.45 : 0.45 + (i % 3) * 0.22;
      dummy.position.set(Math.cos(ang) * dist, 16 * h, Math.sin(ang) * dist);
      dummy.scale.set(0.8 + (i % 3) * 0.3, h, 0.8 + ((i + 1) % 3) * 0.25);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    group.add(inst);
    disposables.push(towerGeo, towerMat);
  } else if (map.id === 'jungle_warfare') {
    const trunkGeo = new THREE.CylinderGeometry(0.4, 0.6, 8, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3827, roughness: 0.9 });
    const leafGeo = new THREE.ConeGeometry(4.2, 6, 7);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x284d2c, roughness: 0.85 });
    const count = 24;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = 46 + (i % 3) * 9;
      const sc = 0.85 + (i % 4) * 0.18;
      dummy.position.set(Math.cos(ang) * dist, 4 * sc, Math.sin(ang) * dist);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(Math.cos(ang) * dist, 8.8 * sc, Math.sin(ang) * dist);
      leaves.setMatrixAt(i, dummy.matrix);
    }
    trunks.computeBoundingSphere();
    leaves.computeBoundingSphere();
    group.add(trunks, leaves);
    disposables.push(trunkGeo, trunkMat, leafGeo, leafMat);
  } else if (map.id === 'space_station') {
    const planetGeo = new THREE.SphereGeometry(28, 32, 24);
    const planetMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.65,
      roughness: 0.6,
      metalness: 0.15,
    });
    const planet = new THREE.Mesh(planetGeo, planetMat);
    planet.position.set(45, 22, -95);
    group.add(planet);
    disposables.push(planetGeo, planetMat);
  }

  // Atmospheric weather / environmental particles
  const pCount = map.particleType === 'rain' ? 320 : map.particleType === 'snow' ? 280 : 180;
  const positions = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 86;
    positions[i * 3 + 1] = Math.random() * 24 + 1;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 86;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pColor =
    map.particleType === 'snow'
      ? 0xe2f1ff
      : map.particleType === 'rain'
        ? 0x7dd3fc
        : map.particleType === 'spores'
          ? 0x86efac
          : map.particleType === 'sparks'
            ? 0xfbbf24
            : map.particleType === 'stars'
              ? 0xffffff
              : 0xe6c79c;
  const pMat = new THREE.PointsMaterial({
    color: pColor,
    size: map.particleType === 'snow' ? 0.28 : map.particleType === 'rain' ? 0.2 : 0.22,
    transparent: true,
    opacity: map.particleType === 'dust' ? 0.55 : 0.78,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);
  disposables.push(pGeo, pMat);

  const update = (dt: number, elapsed: number) => {
    const posAttr = pGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    if (map.particleType === 'rain' || map.particleType === 'snow') {
      const speed = map.particleType === 'rain' ? 22 : 3.2;
      for (let i = 0; i < pCount; i++) {
        arr[i * 3 + 1] -= speed * dt;
        if (arr[i * 3 + 1] < 0.2) arr[i * 3 + 1] = 24;
        if (map.particleType === 'snow') {
          arr[i * 3] += Math.sin(elapsed + i) * 0.4 * dt;
        }
      }
      posAttr.needsUpdate = true;
    } else {
      for (let i = 0; i < pCount; i++) {
        arr[i * 3 + 1] += Math.sin(elapsed * 0.7 + i) * 0.12 * dt;
      }
      posAttr.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return { group, particles, update, dispose };
}
