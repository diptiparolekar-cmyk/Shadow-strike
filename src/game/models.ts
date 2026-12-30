import * as THREE from 'three';
import type { CharacterDef, SkinDef, WeaponDef } from '../shared/catalog.ts';
import { getSkinTexture } from './textures.ts';

export interface WeaponModelRig {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
  skin?: SkinDef;
}

export interface CharacterModelRig {
  group: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  shieldMesh: THREE.Mesh;
  protectRing: THREE.Mesh;
  bodyMaterials: THREE.MeshStandardMaterial[];
  visorMaterial: THREE.MeshStandardMaterial;
  currentWeaponRig: WeaponModelRig | null;
}

export function buildWeaponModel(weapon: WeaponDef, skin?: SkinDef): WeaponModelRig {
  const group = new THREE.Group();
  const isCustomSkin = Boolean(skin && skin.id !== 'ws_default');
  const tex = isCustomSkin && skin ? getSkinTexture(skin) : undefined;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: isCustomSkin && skin ? skin.primaryColor : weapon.bodyColor,
    metalness: isCustomSkin && skin ? skin.metalness : 0.62,
    roughness: isCustomSkin && skin ? skin.roughness : 0.42,
    map: tex,
    emissive: isCustomSkin && skin?.emissiveColor ? new THREE.Color(skin.emissiveColor) : new THREE.Color(0x000000),
    emissiveIntensity: isCustomSkin && skin?.emissiveIntensity ? skin.emissiveIntensity : 0,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: isCustomSkin && skin ? skin.accentColor : weapon.accentColor,
    metalness: 0.72,
    roughness: 0.28,
    emissive: isCustomSkin && skin?.emissiveColor ? new THREE.Color(skin.emissiveColor) : new THREE.Color(0x000000),
    emissiveIntensity: isCustomSkin && skin?.emissiveIntensity ? skin.emissiveIntensity * 0.8 : 0,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22,
    metalness: 0.86,
    roughness: 0.25,
  });

  const isPistol = weapon.category === 'pistol';
  const isSniper = weapon.category === 'sniper';
  const isShotgun = weapon.category === 'shotgun';
  const isLMG = weapon.category === 'lmg';
  const isSMG = weapon.category === 'smg';

  // Main receiver
  const recLen = isPistol ? 0.24 : isSMG ? 0.34 : isSniper ? 0.56 : isLMG ? 0.54 : 0.44;
  const recH = isPistol ? 0.07 : isLMG ? 0.13 : 0.1;
  const recW = isLMG ? 0.1 : 0.068;
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(recW, recH, recLen), primaryMat);
  receiver.castShadow = true;
  group.add(receiver);

  // Upper tactical rail
  const rail = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.55, 0.022, recLen * 0.9), steelMat);
  rail.position.set(0, recH * 0.58, 0);
  group.add(rail);

  // Grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.06), steelMat);
  grip.position.set(0, -0.085, -recLen * 0.22);
  grip.rotation.x = 0.28;
  group.add(grip);

  // Stock (non-pistol)
  if (!isPistol) {
    const stockLen = isSniper ? 0.28 : isSMG ? 0.18 : 0.24;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.09, stockLen), accentMat);
    stock.position.set(0, -0.015, -recLen * 0.5 - stockLen * 0.45);
    group.add(stock);
  }

  // Barrel & muzzle brake
  const barrelLen = weapon.barrelLength;
  const barrelRadius = isShotgun ? 0.026 : isSniper ? 0.019 : isLMG ? 0.021 : 0.016;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius * 1.05, barrelLen, 10),
    steelMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.018, recLen * 0.5 + barrelLen * 0.42);
  group.add(barrel);

  // Handguard / Shroud
  if (!isPistol) {
    const shroud = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.9, recH * 0.72, Math.min(barrelLen * 0.65, 0.34)),
      accentMat
    );
    shroud.position.set(0, 0.01, recLen * 0.5 + Math.min(barrelLen * 0.3, 0.16));
    group.add(shroud);
  }

  // Magazine / Drum / Ammo box
  if (isLMG) {
    const drum = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.14), accentMat);
    drum.position.set(-0.04, -0.1, 0.05);
    group.add(drum);
  } else if (isShotgun && weapon.id === 'iron_beast') {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 14), accentMat);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, -0.1, 0.06);
    group.add(drum);
  } else {
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, isSniper ? 0.11 : isPistol ? 0.1 : 0.18, isPistol ? 0.05 : 0.07),
      steelMat
    );
    mag.position.set(0, -0.11, isPistol ? -recLen * 0.22 : 0.06);
    mag.rotation.x = isSMG || isPistol ? 0.12 : -0.16;
    group.add(mag);
  }

  // Optic / Scope
  if (isSniper) {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.3, 12), steelMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, recH * 0.5 + 0.058, 0.04);
    group.add(scope);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.023, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    lens.position.set(0, recH * 0.5 + 0.058, 0.192);
    group.add(lens);
  } else if (!isPistol && !isShotgun) {
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.044, 0.085), accentMat);
    optic.position.set(0, recH * 0.5 + 0.036, -0.02);
    group.add(optic);
  }

  // Muzzle anchor & flash
  const muzzleZ = recLen * 0.5 + barrelLen * 0.92;
  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(barrelRadius * 1.45, barrelRadius * 1.3, 0.06, 8), accentMat);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, 0.018, muzzleZ - 0.02);
  group.add(muzzleBrake);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.018, muzzleZ + 0.04);
  group.add(muzzlePoint);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd066,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), flashMat);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.scale.set(0.9, 0.9, 2.2);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  return { group, muzzlePoint, muzzleFlash, materials: [primaryMat, accentMat], skin };
}

export function buildCharacterModel(charDef: CharacterDef, skinDef?: SkinDef): CharacterModelRig {
  const group = new THREE.Group();
  const useSkin = Boolean(skinDef && skinDef.id !== 'cs_military_classic');
  const tex = useSkin && skinDef ? getSkinTexture(skinDef) : undefined;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: useSkin && skinDef ? skinDef.primaryColor : charDef.primaryColor,
    metalness: useSkin && skinDef ? skinDef.metalness : charDef.heavyArmor ? 0.55 : 0.28,
    roughness: useSkin && skinDef ? skinDef.roughness : charDef.heavyArmor ? 0.42 : 0.68,
    map: tex,
    emissive: useSkin && skinDef?.emissiveColor ? new THREE.Color(skinDef.emissiveColor) : new THREE.Color(0x000000),
    emissiveIntensity: useSkin && skinDef?.emissiveIntensity ? skinDef.emissiveIntensity * 0.4 : 0,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: useSkin && skinDef ? skinDef.secondaryColor : charDef.secondaryColor,
    metalness: 0.4,
    roughness: 0.55,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: useSkin && skinDef ? skinDef.accentColor : charDef.accentColor,
    metalness: 0.65,
    roughness: 0.3,
    emissive: new THREE.Color(useSkin && skinDef ? skinDef.accentColor : charDef.accentColor),
    emissiveIntensity: 0.35,
  });

  const visorMaterial = new THREE.MeshStandardMaterial({
    color: charDef.visorColor,
    emissive: new THREE.Color(charDef.visorColor),
    emissiveIntensity: 1.4,
    metalness: 0.85,
    roughness: 0.12,
  });

  const bulk = charDef.heavyArmor ? 1.16 : 1.0;

  // Torso group pivoted at waist (y = 0.88)
  const torso = new THREE.Group();
  torso.position.set(0, 0.88, 0);
  group.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46 * bulk, 0.58, 0.27 * bulk), primaryMat);
  chest.position.set(0, 0.29, 0);
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  // Tactical plate carrier vest
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.5 * bulk, 0.42, 0.31 * bulk), secondaryMat);
  vest.position.set(0, 0.3, 0);
  vest.castShadow = true;
  torso.add(vest);

  // Accent chest strip
  const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.28 * bulk, 0.055, 0.32 * bulk), accentMat);
  chestStrip.position.set(0, 0.42, 0);
  torso.add(chestStrip);

  // Belt & tactical pouches
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47 * bulk, 0.09, 0.29 * bulk), secondaryMat);
  belt.position.set(0, 0.04, 0);
  torso.add(belt);

  // Backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), secondaryMat);
  pack.position.set(0, 0.33, -0.2 * bulk);
  pack.castShadow = true;
  torso.add(pack);

  // Head / Helmet
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0);
  torso.add(head);

  const helmet = new THREE.Mesh(
    new THREE.BoxGeometry(charDef.heavyArmor ? 0.3 : 0.25, 0.28, charDef.heavyArmor ? 0.3 : 0.26),
    primaryMat
  );
  helmet.position.set(0, 0.13, 0);
  helmet.castShadow = true;
  head.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(charDef.heavyArmor ? 0.25 : 0.21, 0.065, 0.04), visorMaterial);
  visor.position.set(0, 0.14, charDef.heavyArmor ? 0.15 : 0.13);
  head.add(visor);

  const helmCrest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.24), accentMat);
  helmCrest.position.set(0, 0.28, 0);
  head.add(helmCrest);

  // Shoulders & Arms
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * (0.31 * bulk), 0.5, 0);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.16 * bulk, 0.15, 0.18 * bulk), accentMat);
    pauldron.position.set(side * 0.01, 0.01, 0);
    pauldron.castShadow = true;
    arm.add(pauldron);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13 * bulk, 0.48, 0.13 * bulk), primaryMat);
    sleeve.position.set(side * 0.02, -0.22, 0);
    sleeve.castShadow = true;
    arm.add(sleeve);
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.12), secondaryMat);
    glove.position.set(side * 0.02, -0.49, 0.02);
    arm.add(glove);
    torso.add(arm);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Weapon mount attached to right arm
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.02, -0.38, 0.26);
  rightArm.add(weaponMount);

  // Legs
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.135, 0.88, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.165 * bulk, 0.42, 0.175 * bulk), primaryMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = true;
    leg.add(thigh);
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.15 * bulk, 0.11, 0.06), accentMat);
    kneePad.position.set(0, -0.43, 0.085 * bulk);
    leg.add(kneePad);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.145 * bulk, 0.36, 0.155 * bulk), secondaryMat);
    shin.position.set(0, -0.6, 0);
    shin.castShadow = true;
    leg.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.155 * bulk, 0.14, 0.25), new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.75, metalness: 0.2 }));
    boot.position.set(0, -0.81, 0.04);
    leg.add(boot);
    group.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Cryo shield bubble (visible when Frost ability active)
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 18, 14),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      wireframe: true,
      depthWrite: false,
    })
  );
  shieldMesh.position.set(0, 1.0, 0);
  shieldMesh.visible = false;
  group.add(shieldMesh);

  // Spawn protection ring on ground
  const protectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.92, 24),
    new THREE.MeshBasicMaterial({
      color: 0x22a7f0,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  protectRing.rotation.x = -Math.PI / 2;
  protectRing.position.set(0, 0.05, 0);
  protectRing.visible = false;
  group.add(protectRing);

  return {
    group,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    shieldMesh,
    protectRing,
    bodyMaterials: [primaryMat, secondaryMat, accentMat],
    visorMaterial,
    currentWeaponRig: null,
  };
}

export function attachWeaponToCharacter(rig: CharacterModelRig, weapon: WeaponDef, skin?: SkinDef) {
  if (rig.currentWeaponRig) {
    rig.weaponMount.remove(rig.currentWeaponRig.group);
  }
  const wRig = buildWeaponModel(weapon, skin);
  wRig.group.position.set(0, 0, 0.06);
  rig.weaponMount.add(wRig.group);
  rig.currentWeaponRig = wRig;
}

export function animateCharacterRig(
  rig: CharacterModelRig,
  mode: 'idle' | 'walk' | 'sprint' | 'crouch' | 'slide' | 'jump' | 'victory',
  time: number
) {
  if (mode === 'victory') {
    rig.torso.position.y = 0.88 + Math.abs(Math.sin(time * 3)) * 0.03;
    rig.torso.rotation.x = -0.05;
    rig.rightArm.rotation.x = -2.2 + Math.sin(time * 4) * 0.14;
    rig.leftArm.rotation.x = -0.4;
    rig.leftLeg.rotation.x = -0.08;
    rig.rightLeg.rotation.x = 0.08;
    return;
  }

  if (mode === 'slide') {
    rig.torso.position.y = 0.45;
    rig.torso.rotation.x = -0.45;
    rig.leftLeg.rotation.x = -1.2;
    rig.rightLeg.rotation.x = 0.5;
    rig.rightArm.rotation.x = -1.1;
    rig.leftArm.rotation.x = -0.6;
    return;
  }

  if (mode === 'crouch') {
    rig.torso.position.y = 0.62;
    rig.torso.rotation.x = 0.18;
    rig.leftLeg.rotation.x = -0.55 + Math.sin(time * 6) * 0.12;
    rig.rightLeg.rotation.x = -0.4 - Math.sin(time * 6) * 0.12;
    rig.rightArm.rotation.x = -1.35;
    rig.leftArm.rotation.x = -1.15;
    return;
  }

  if (mode === 'jump') {
    rig.torso.position.y = 0.92;
    rig.torso.rotation.x = 0.08;
    rig.leftLeg.rotation.x = -0.45;
    rig.rightLeg.rotation.x = 0.35;
    rig.rightArm.rotation.x = -1.25;
    rig.leftArm.rotation.x = -0.7;
    return;
  }

  if (mode === 'sprint' || mode === 'walk') {
    const freq = mode === 'sprint' ? 12 : 7.5;
    const amp = mode === 'sprint' ? 0.65 : 0.42;
    const bob = Math.abs(Math.sin(time * freq)) * (mode === 'sprint' ? 0.07 : 0.04);
    rig.torso.position.y = 0.88 + bob;
    rig.torso.rotation.x = mode === 'sprint' ? 0.16 : 0.05;
    rig.leftLeg.rotation.x = Math.sin(time * freq) * amp;
    rig.rightLeg.rotation.x = -Math.sin(time * freq) * amp;
    rig.leftArm.rotation.x = -1.15 + Math.sin(time * freq) * 0.18;
    rig.rightArm.rotation.x = -1.38 - Math.sin(time * freq) * 0.08;
    return;
  }

  // Idle breathing
  const breathe = Math.sin(time * 2.2) * 0.018;
  rig.torso.position.y = 0.88 + breathe;
  rig.torso.rotation.x = 0;
  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.rightArm.rotation.x = -1.32 + breathe * 0.6;
  rig.leftArm.rotation.x = -1.05;
  rig.head.rotation.y = Math.sin(time * 0.7) * 0.12;
}

export function buildHelicopterModel(): {
  group: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
} {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x262c28, metalness: 0.55, roughness: 0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b453c, metalness: 0.4, roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, metalness: 0.9, roughness: 0.12, emissive: 0x0c4a6e, emissiveIntensity: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14171a, metalness: 0.75, roughness: 0.35 });

  // Fuselage
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.55, 4.8), hullMat);
  body.castShadow = true;
  group.add(body);

  // Nose cockpit
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.25, 1.4), glassMat);
  nose.position.set(0, -0.05, 2.75);
  group.add(nose);

  // Twin side pods
  [-1.35, 1.35].forEach((x) => {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.58, 2.1), trimMat);
    pod.position.set(x, -0.25, 0.3);
    group.add(pod);
  });

  // Tail boom
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 5.2), hullMat);
  tail.position.set(0, 0.25, -4.6);
  group.add(tail);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.5, 1.1), trimMat);
  fin.position.set(0, 0.75, -7.1);
  group.add(fin);

  // Skids
  [-1.05, 1.05].forEach((x) => {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.6, 8), darkMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(x, -1.25, 0.2);
    group.add(skid);
    [-1.1, 1.3].forEach((z) => {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 6), darkMat);
      strut.position.set(x * 0.88, -0.95, z);
      group.add(strut);
    });
  });

  // Nav lights
  const beaconRed = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  beaconRed.position.set(-1.6, -0.25, 0.3);
  group.add(beaconRed);
  const beaconBlue = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  beaconBlue.position.set(1.6, -0.25, 0.3);
  group.add(beaconBlue);

  // Main rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.1, 0.1);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.45, 10), darkMat);
  mainRotor.add(hub);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 4.8), darkMat);
    blade.position.set(0, 0.18, 0);
    blade.rotation.y = (i * Math.PI) / 2;
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    blade.position.set(0, 0.18, 2.3);
    arm.add(blade);
    mainRotor.add(arm);
  }
  group.add(mainRotor);

  // Tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.25, 1.05, -7.2);
  for (let i = 0; i < 2; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.35, 0.16), darkMat);
    b.rotation.x = (i * Math.PI) / 2;
    tailRotor.add(b);
  }
  group.add(tailRotor);

  return { group, mainRotor, tailRotor };
}
