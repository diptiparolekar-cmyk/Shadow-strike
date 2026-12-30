import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { CHARACTER_MAP, SKIN_MAP, WEAPON_MAP } from '../shared/catalog.ts';
import { SUNSET_PALETTE, buildSunsetEnvironmentTexture, createSoftContactShadow } from './atmosphere.ts';
import {
  animateCharacterRig,
  attachWeaponToCharacter,
  buildCharacterModel,
  buildWeaponModel,
  type CharacterModelRig,
} from './models.ts';
import { detectSoftwareWebGL } from './performance.ts';

interface PreviewCanvasProps {
  mode: 'weapon' | 'character';
  weaponId?: string;
  weaponSkinId?: string;
  characterId?: string;
  characterSkinId?: string;
  pose?: 'idle' | 'walk' | 'victory';
  className?: string;
}

export const PreviewCanvas: React.FC<PreviewCanvasProps> = ({
  mode,
  weaponId = 'viper_ar',
  weaponSkinId = 'ws_default',
  characterId = 'ghost_reaper',
  characterSkinId = 'cs_military_classic',
  pose = 'idle',
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ mode, weaponId, weaponSkinId, characterId, characterSkinId, pose });
  const rotYRef = useRef(0.6);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  useEffect(() => {
    stateRef.current = { mode, weaponId, weaponSkinId, characterId, characterSkinId, pose };
  }, [mode, weaponId, weaponSkinId, characterId, characterSkinId, pose]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const isSoftwareGl = detectSoftwareWebGL();

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, alpha: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth || 320, el.clientHeight || 240);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const sunEnvTex = buildSunsetEnvironmentTexture(pmrem, new THREE.Vector3(-0.52, 0.28, -0.80).normalize());
    scene.environment = sunEnvTex;

    const camera = new THREE.PerspectiveCamera(42, Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight), 0.1, 40);
    camera.position.set(0, 1.0, 3.6);

    scene.add(new THREE.HemisphereLight(SUNSET_PALETTE.hemiSky, SUNSET_PALETTE.hemiGround, 1.05));
    const key = new THREE.DirectionalLight(SUNSET_PALETTE.sunColor, 2.55);
    key.position.set(4, 5, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(SUNSET_PALETTE.rimColor, 1.65);
    rim.position.set(-4, 3, -4);
    scene.add(rim);
    const coolFill = new THREE.DirectionalLight(SUNSET_PALETTE.fillColor, 0.72);
    coolFill.position.set(-3, 4, 4);
    scene.add(coolFill);

    // Pedestal ring & soft contact shadow
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.3, 0.1, 32),
      new THREE.MeshStandardMaterial({ color: 0x1b1d26, metalness: 0.62, roughness: 0.32 })
    );
    ped.position.set(0, -0.05, 0);
    scene.add(ped);

    const contactShadow = createSoftContactShadow(0.95, 0.55);
    contactShadow.mesh.position.set(0, 0.006, 0);
    scene.add(contactShadow.mesh);

    const holder = new THREE.Group();
    scene.add(holder);

    let lastKey = '';
    let charRig: CharacterModelRig | null = null;
    let disposed = false;
    let frameId = 0;
    const clock = new THREE.Clock();

    const rebuild = () => {
      const s = stateRef.current;
      const curKey = `${s.mode}_${s.weaponId}_${s.weaponSkinId}_${s.characterId}_${s.characterSkinId}`;
      if (curKey === lastKey) return;
      lastKey = curKey;
      holder.clear();
      charRig = null;

      if (s.mode === 'weapon') {
        const w = WEAPON_MAP[s.weaponId] || WEAPON_MAP.viper_ar;
        const wRig = buildWeaponModel(w, SKIN_MAP[s.weaponSkinId]);
        wRig.group.scale.setScalar(1.9);
        wRig.group.position.set(0, 0.62, 0);
        wRig.group.rotation.y = Math.PI / 2;
        holder.add(wRig.group);
        ped.visible = false;
        contactShadow.mesh.visible = false;
        camera.position.set(0, 0.72, 2.55);
        camera.lookAt(0, 0.62, 0);
      } else {
        const c = CHARACTER_MAP[s.characterId] || CHARACTER_MAP.ghost_reaper;
        const rig = buildCharacterModel(c, SKIN_MAP[s.characterSkinId]);
        attachWeaponToCharacter(rig, WEAPON_MAP[s.weaponId] || WEAPON_MAP.viper_ar, SKIN_MAP[s.weaponSkinId]);
        holder.add(rig.group);
        charRig = rig;
        ped.visible = true;
        contactShadow.mesh.visible = true;
        camera.position.set(0, 1.15, 3.45);
        camera.lookAt(0, 0.96, 0);
      }
    };

    const tick = () => {
      if (disposed) return;
      rebuild();
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      if (!draggingRef.current) {
        rotYRef.current += dt * (stateRef.current.mode === 'weapon' ? 0.55 : 0.35);
      }
      holder.rotation.y = rotYRef.current;
      if (charRig) {
        animateCharacterRig(charRig, stateRef.current.pose, elapsed);
      }
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        frameId = window.setTimeout(tick, 110);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const onResize = () => {
      if (!el || disposed) return;
      camera.aspect = Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth || 320, el.clientHeight || 240);
    };
    const onDown = (e: PointerEvent) => {
      draggingRef.current = true;
      lastXRef.current = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      rotYRef.current += (e.clientX - lastXRef.current) * 0.012;
      lastXRef.current = e.clientX;
    };
    const onUp = () => {
      draggingRef.current = false;
    };

    window.addEventListener('resize', onResize);
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      contactShadow.dispose();
      sunEnvTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className={`w-full h-full cursor-grab active:cursor-grabbing ${className}`}
      title="Drag to rotate 360°"
    />
  );
};
