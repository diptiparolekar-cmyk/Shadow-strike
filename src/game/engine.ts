import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  RayTracePostShader,
  SUNSET_PALETTE,
  buildSunsetEnvironmentTexture,
  createSoftContactShadow,
  createSunsetSkyDome,
  type SunsetSkyController,
} from './atmosphere.ts';
import {
  CHARACTER_MAP,
  GAME_MODE_MAP,
  MAP_REGISTRY,
  SKIN_MAP,
  WEAPON_MAP,
  getEffectiveWeaponStats,
  type MapDef,
  type MapId,
  type Vec3,
} from '../shared/catalog.ts';
import {
  PLAYER_CROUCH_EYE_HEIGHT,
  PLAYER_EYE_HEIGHT,
  angleDiffRad,
  distance3,
  getGroundHeightAt,
  hasLineOfSight,
  resolveHorizontalCollision,
} from '../shared/physics.ts';
import type { EntitySnapshot, ExplosionEvent, MatchStateSnapshot, ShotEvent } from '../shared/protocol.ts';
import { soundEngine } from './audio.ts';
import { buildMapEnvironment, type BuiltMapScene } from './maps.ts';
import {
  animateCharacterRig,
  attachWeaponToCharacter,
  buildCharacterModel,
  buildHelicopterModel,
  buildWeaponModel,
  type CharacterModelRig,
  type WeaponModelRig,
} from './models.ts';
import { detectSoftwareWebGL, type GraphicsQuality } from './performance.ts';

export type CameraMode = 'fp' | 'tp';

export interface EngineSettings {
  graphics: GraphicsQuality;
  sensitivity: number; // 0.3..2.5
  cameraMode: CameraMode;
  targetRadius: number; // 0.10..0.38 NDC fraction
  fpsCap: 30 | 60 | 120;
  sfxVolume: number;
  musicVolume: number;
  rayTracing: boolean;
  sunsetLighting: boolean;
}

export interface HudTelemetry {
  lockedTarget: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    distance: number;
    screenX: number; // 0..1
    screenY: number; // 0..1
  } | null;
  autoFiring: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  hitMarker: boolean;
  hitKill: boolean;
  damagedFlash: number; // 0..1
  localHp: number;
  localShield: number;
  localAmmo: number;
  localReserve: number;
  localReloading: boolean;
  localReloadProgress: number;
  localWeaponId: string;
  localAlive: boolean;
  localSpawnProtect: number;
  abilityActive: string | null;
  abilityRemaining: number;
  abilityCooldown: number;
  grenadesLeft: number;
}

export interface TouchInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (positive = forward)
  sprint: boolean;
  crouch: boolean;
}

export interface EngineCallbacks {
  onSendInput: (payload: {
    seq: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    sliding: boolean;
    sprinting: boolean;
    weaponId: string;
    dt: number;
  }) => void;
  onFire: (payload: {
    targetId: string;
    aimYaw: number;
    aimPitch: number;
    weaponId: string;
    headshotHint: boolean;
  }) => void;
  onReload: (weaponId: string) => void;
  onSwitchWeapon: (weaponId: string) => void;
  onThrowGrenade: (origin: Vec3, dir: Vec3) => void;
  onUseAbility: () => void;
  onHudUpdate: (hud: HudTelemetry) => void;
  onContextLost: () => void;
}

interface TracerFX {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface ExplosionFX {
  sphere: THREE.Mesh;
  smoke: THREE.Mesh;
  life: number;
  maxLife: number;
}

// Reusable temp vectors to avoid per-frame GC
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _proj = new THREE.Vector3();

export class ShadowStrikeEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private isSoftwareGl: boolean;
  private callbacks: EngineCallbacks;
  private settings: EngineSettings;

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private lastTickTime = 0;

  private mode: 'menu' | 'match' = 'menu';
  private localPlayerId: string | null = null;
  private primaryWeaponId = 'viper_ar';
  private secondaryWeaponId = 'shadow_pistol';
  private activeWeaponSlot: 1 | 2 = 1;
  private weaponSkinId = 'ws_default';
  private characterId = 'ghost_reaper';
  private characterSkinId = 'cs_military_classic';
  private weaponLevels: Record<string, number> = {};

  // Atmosphere, sunset sky, reflections & ray-tracing post-processing
  private defaultEnvTex: THREE.Texture;
  private sunsetEnvTex: THREE.Texture;
  private sunsetSky: SunsetSkyController;
  private activeSunDir = new THREE.Vector3(-0.46, 0.24, -0.85).normalize();
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private rayTracePass: ShaderPass | null = null;

  // Menu showcase scene objects
  private menuGroup = new THREE.Group();
  private menuCharRig: CharacterModelRig | null = null;
  private menuHeli: { group: THREE.Group; mainRotor: THREE.Group; tailRotor: THREE.Group } | null = null;
  private menuKeyLight: THREE.DirectionalLight | null = null;
  private menuHemiLight: THREE.HemisphereLight | null = null;
  private menuRimLight: THREE.DirectionalLight | null = null;
  private menuFillLight: THREE.DirectionalLight | null = null;
  private menuContactShadow: { mesh: THREE.Mesh; dispose: () => void } | null = null;

  // Active match objects
  private matchGroup = new THREE.Group();
  private builtMap: BuiltMapScene | null = null;
  private currentMapId: MapId | null = null;
  private currentMap: MapDef = MAP_REGISTRY.desert_strike;
  private sunLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private matchRimLight: THREE.DirectionalLight | null = null;
  private viewModelGroup = new THREE.Group();
  private viewModelRig: WeaponModelRig | null = null;
  private viewModelWeaponKey = '';
  private remoteRigs = new Map<string, { rig: CharacterModelRig; charKey: string; wepKey: string; lastPos: THREE.Vector3 }>();
  private grenadeMeshes = new Map<string, THREE.Mesh>();
  private tracers: TracerFX[] = [];
  private explosions: ExplosionFX[] = [];

  // Latest authoritative match snapshot
  private matchState: MatchStateSnapshot | null = null;

  // Local player physics state
  private px = 0;
  private py = 0;
  private pz = 0;
  private vy = 0;
  private yaw = 0;
  private pitch = 0;
  private onGround = true;
  private sliding = false;
  private slideTimer = 0;
  private recoilKick = 0;
  private localGrenadesLeft = 2;
  private inputSeq = 0;
  private lastInputSend = 0;
  private lastAutoShotAt = 0;
  private lastFootstepAt = 0;
  private lastHudPush = 0;
  private muzzleFlashTimer = 0;
  private hitMarkerTimer = 0;
  private hitKillFlag = false;
  private damagedFlash = 0;
  private spawnedOnce = false;

  // Desktop & Touch input state
  private keys = new Set<string>();
  private touch: TouchInputState = { moveX: 0, moveY: 0, sprint: false, crouch: false };
  private draggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private activePointerId: number | null = null;

  constructor(container: HTMLElement, settings: EngineSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && settings.graphics !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.applyGraphicsSettings(settings.graphics);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.container.innerHTML = '';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      70,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      280
    );
    this.scene.add(this.camera);

    // Viewmodel attached to camera for crisp 1P mode
    this.viewModelGroup.position.set(0.28, -0.24, -0.45);
    this.camera.add(this.viewModelGroup);

    // Build studio default + warm sunset PMREM environment textures for realistic metallic reflections
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.defaultEnvTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.sunsetEnvTex = buildSunsetEnvironmentTexture(this.pmrem, this.activeSunDir);
    this.scene.environment = settings.sunsetLighting ? this.sunsetEnvTex : this.defaultEnvTex;

    // Procedural sunset sky dome with drifting lit clouds and glowing low sun disc
    this.sunsetSky = createSunsetSkyDome(215);
    this.sunsetSky.setSunDirection(this.activeSunDir);
    this.sunsetSky.mesh.visible = settings.sunsetLighting;
    this.scene.add(this.sunsetSky.mesh);

    // Initialize real-time ray-tracing / SSGI / bloom post-processing on real GPUs
    if (!this.isSoftwareGl) {
      this.initPostProcessing(
        container.clientWidth || window.innerWidth,
        container.clientHeight || window.innerHeight
      );
    }

    this.scene.add(this.menuGroup);
    this.scene.add(this.matchGroup);

    this.buildMenuScene();
    this.bindEvents();
    this.loop();
  }

  private initPostProcessing(width: number, height: number) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));

    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.52, 0.86);
    composer.addPass(bloom);

    const rtPass = new ShaderPass(RayTracePostShader);
    rtPass.uniforms.uResolution.value.set(w, h);
    rtPass.uniforms.uRayTraceStrength.value = this.settings.rayTracing ? 1.0 : 0.0;
    rtPass.uniforms.uSunsetStrength.value = this.settings.sunsetLighting ? 1.0 : 0.0;
    composer.addPass(rtPass);

    composer.addPass(new OutputPass());

    this.composer = composer;
    this.bloomPass = bloom;
    this.rayTracePass = rtPass;
  }

  private applyGraphicsSettings(quality: GraphicsQuality) {
    const cap = this.isSoftwareGl
      ? 1
      : quality === 'low'
        ? 1
        : quality === 'medium'
          ? Math.min(window.devicePixelRatio, 1.5)
          : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(cap);
    const shadows = !this.isSoftwareGl && quality !== 'low';
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const mapSize = quality === 'ultra' ? 2048 : 1024;
    if (this.sunLight) {
      this.sunLight.castShadow = shadows;
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      this.sunLight.shadow.radius = quality === 'ultra' ? 5.2 : 4.0;
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    if (this.menuKeyLight) {
      this.menuKeyLight.castShadow = shadows;
      this.menuKeyLight.shadow.mapSize.set(mapSize, mapSize);
      this.menuKeyLight.shadow.radius = quality === 'ultra' ? 6.0 : 4.5;
      this.menuKeyLight.shadow.map?.dispose();
      this.menuKeyLight.shadow.map = null;
    }
    if (this.composer) {
      this.composer.setPixelRatio(cap);
    }
  }

  private applyAtmosphere() {
    const useSunset = this.settings.sunsetLighting;
    this.sunsetSky.mesh.visible = useSunset;
    this.scene.environment = useSunset ? this.sunsetEnvTex : this.defaultEnvTex;

    if (this.rayTracePass) {
      this.rayTracePass.uniforms.uRayTraceStrength.value = this.settings.rayTracing ? 1.0 : 0.0;
      this.rayTracePass.uniforms.uSunsetStrength.value = useSunset ? 1.0 : 0.0;
    }
    if (this.bloomPass) {
      this.bloomPass.strength = this.settings.rayTracing ? (useSunset ? 0.30 : 0.22) : 0.0;
    }

    if (this.mode === 'menu') {
      if (useSunset) {
        this.activeSunDir.set(-0.46, 0.24, -0.85).normalize();
        this.sunsetSky.setSunDirection(this.activeSunDir);
        this.scene.background = new THREE.Color(SUNSET_PALETTE.skyBgFallback);
        this.scene.fog = new THREE.FogExp2(SUNSET_PALETTE.menuFogColor, SUNSET_PALETTE.menuFogDensity);
        if (this.menuHemiLight) {
          this.menuHemiLight.color.setHex(SUNSET_PALETTE.hemiSky);
          this.menuHemiLight.groundColor.setHex(SUNSET_PALETTE.hemiGround);
          this.menuHemiLight.intensity = SUNSET_PALETTE.hemiIntensity;
        }
        if (this.menuKeyLight) {
          this.menuKeyLight.color.setHex(SUNSET_PALETTE.sunColor);
          this.menuKeyLight.intensity = SUNSET_PALETTE.sunIntensity;
          this.menuKeyLight.position.set(-14, 9.5, -24);
        }
        if (this.menuRimLight) {
          this.menuRimLight.color.setHex(SUNSET_PALETTE.rimColor);
          this.menuRimLight.intensity = SUNSET_PALETTE.rimIntensity;
        }
        if (this.menuFillLight) {
          this.menuFillLight.color.setHex(SUNSET_PALETTE.fillColor);
          this.menuFillLight.intensity = 0.72;
        }
      } else {
        this.scene.background = new THREE.Color(0x0b0f14);
        this.scene.fog = new THREE.FogExp2(0x0b0f14, 0.022);
        if (this.menuHemiLight) {
          this.menuHemiLight.color.setHex(0x88b4e6);
          this.menuHemiLight.groundColor.setHex(0x202820);
          this.menuHemiLight.intensity = 0.85;
        }
        if (this.menuKeyLight) {
          this.menuKeyLight.color.setHex(0xffdfb0);
          this.menuKeyLight.intensity = 2.2;
          this.menuKeyLight.position.set(8, 12, 10);
        }
        if (this.menuRimLight) {
          this.menuRimLight.color.setHex(0x38bdf8);
          this.menuRimLight.intensity = 1.4;
        }
        if (this.menuFillLight) {
          this.menuFillLight.intensity = 0.0;
        }
      }
    } else {
      const map = this.currentMap;
      if (useSunset) {
        const horiz = new THREE.Vector2(map.sunPos.x, map.sunPos.z);
        if (horiz.lengthSq() < 0.01) horiz.set(-0.5, -0.86);
        horiz.normalize();
        this.activeSunDir.set(horiz.x * 0.94, 0.30, horiz.y * 0.94).normalize();
        this.sunsetSky.setSunDirection(this.activeSunDir);
        this.scene.background = new THREE.Color(SUNSET_PALETTE.skyBgFallback);
        this.scene.fog = new THREE.FogExp2(SUNSET_PALETTE.matchFogColor, SUNSET_PALETTE.matchFogDensity);
        if (this.hemiLight) {
          this.hemiLight.color.setHex(SUNSET_PALETTE.hemiSky);
          this.hemiLight.groundColor.setHex(SUNSET_PALETTE.hemiGround);
          this.hemiLight.intensity = 1.05;
        }
        if (this.sunLight) {
          this.sunLight.color.setHex(SUNSET_PALETTE.sunColor);
          this.sunLight.intensity = 2.75;
          this.sunLight.position.copy(this.activeSunDir).multiplyScalar(58);
        }
        if (this.matchRimLight) {
          this.matchRimLight.intensity = 0.65;
          this.matchRimLight.position.set(-this.activeSunDir.x * 32, 14, -this.activeSunDir.z * 32);
        }
      } else {
        this.scene.background = new THREE.Color(map.skyColor);
        this.scene.fog = new THREE.FogExp2(map.fogColor, map.fogDensity);
        if (this.hemiLight) {
          this.hemiLight.color.set(map.ambientSky);
          this.hemiLight.groundColor.set(map.ambientGround);
          this.hemiLight.intensity = 0.9;
        }
        if (this.sunLight) {
          this.sunLight.color.set(map.sunColor);
          this.sunLight.intensity = map.sunIntensity;
          this.sunLight.position.set(map.sunPos.x, map.sunPos.y, map.sunPos.z);
        }
        if (this.matchRimLight) {
          this.matchRimLight.intensity = 0;
        }
      }
    }
  }

  public updateSettings(next: EngineSettings) {
    const gfxChanged = next.graphics !== this.settings.graphics;
    const atmoChanged =
      next.rayTracing !== this.settings.rayTracing || next.sunsetLighting !== this.settings.sunsetLighting;
    this.settings = { ...next };
    if (gfxChanged) this.applyGraphicsSettings(next.graphics);
    if (atmoChanged) this.applyAtmosphere();
  }

  public setLocalLoadout(opts: {
    playerId?: string;
    primary: string;
    secondary: string;
    characterId: string;
    weaponSkinId: string;
    characterSkinId: string;
    weaponLevels: Record<string, number>;
  }) {
    if (opts.playerId) this.localPlayerId = opts.playerId;
    const changed =
      opts.primary !== this.primaryWeaponId ||
      opts.characterId !== this.characterId ||
      opts.weaponSkinId !== this.weaponSkinId ||
      opts.characterSkinId !== this.characterSkinId;
    this.primaryWeaponId = opts.primary;
    this.secondaryWeaponId = opts.secondary;
    this.characterId = opts.characterId;
    this.weaponSkinId = opts.weaponSkinId;
    this.characterSkinId = opts.characterSkinId;
    this.weaponLevels = { ...opts.weaponLevels };

    if (changed && this.mode === 'menu') {
      this.rebuildMenuCharacter();
    }
  }

  public setMode(mode: 'menu' | 'match', mapId?: MapId) {
    this.mode = mode;
    if (mode === 'menu') {
      this.menuGroup.visible = true;
      this.matchGroup.visible = false;
      this.viewModelGroup.visible = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.clearMatchObjects();
      this.rebuildMenuCharacter();
      this.applyAtmosphere();
      this.spawnedOnce = false;
      this.matchState = null;
    } else {
      this.menuGroup.visible = false;
      this.matchGroup.visible = true;
      this.spawnedOnce = false;
      this.activeWeaponSlot = 1;
      this.localGrenadesLeft = 2;
      if (mapId) this.loadMap(mapId);
    }
  }

  public onMatchState(state: MatchStateSnapshot) {
    this.matchState = state;
    if (this.mode === 'match' && this.currentMapId !== state.mapId) {
      this.loadMap(state.mapId);
    }
    const local = state.entities.find((e) => e.id === this.localPlayerId);
    if (local && !this.spawnedOnce) {
      this.px = local.x;
      this.py = local.y;
      this.pz = local.z;
      this.yaw = local.yaw;
      this.pitch = local.pitch;
      this.spawnedOnce = true;
    }
    // Snap back on respawn if local jumped far away from server position
    if (local && local.alive && Math.hypot(local.x - this.px, local.z - this.pz) > 10) {
      this.px = local.x;
      this.py = local.y;
      this.pz = local.z;
      this.vy = 0;
    }
    this.syncRemoteEntities(state);
    this.syncGrenades(state);
  }

  public onShotEvent(shot: ShotEvent) {
    const start = _vecA.set(shot.from.x, shot.from.y, shot.from.z);
    const end = _vecB.set(shot.to.x, shot.to.y, shot.to.z);
    const distToLocal = start.distanceTo(new THREE.Vector3(this.px, this.py + 1.4, this.pz));
    const wDef = WEAPON_MAP[shot.weaponId] || WEAPON_MAP.viper_ar;
    if (shot.shooterId !== this.localPlayerId) {
      soundEngine.playShot(wDef.category, Math.max(0.15, 1 - distToLocal / 60));
    }

    const geo = new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]);
    const isLocal = shot.shooterId === this.localPlayerId;
    const mat = new THREE.LineBasicMaterial({
      color: isLocal ? 0xffb347 : 0xff5a5a,
      transparent: true,
      opacity: 0.9,
    });
    const line = new THREE.Line(geo, mat);
    this.matchGroup.add(line);
    this.tracers.push({ line, life: 0.11, maxLife: 0.11 });

    // Muzzle flash on remote shooter
    const remote = this.remoteRigs.get(shot.shooterId);
    if (remote?.rig.currentWeaponRig) {
      remote.rig.currentWeaponRig.muzzleFlash.visible = true;
      setTimeout(() => {
        if (remote.rig.currentWeaponRig) remote.rig.currentWeaponRig.muzzleFlash.visible = false;
      }, 55);
    }
  }

  public onHitConfirm(killed: boolean) {
    this.hitMarkerTimer = killed ? 0.28 : 0.14;
    this.hitKillFlag = killed;
    soundEngine.playHit(killed);
  }

  public onDamaged() {
    this.damagedFlash = 0.85;
  }

  public onExplosion(ev: ExplosionEvent) {
    soundEngine.playExplosion();
    const sGeo = new THREE.SphereGeometry(0.6, 12, 10);
    const sMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.92, depthWrite: false });
    const sphere = new THREE.Mesh(sGeo, sMat);
    sphere.position.set(ev.x, ev.y + 0.4, ev.z);
    this.matchGroup.add(sphere);

    const kGeo = new THREE.SphereGeometry(0.85, 10, 8);
    const kMat = new THREE.MeshBasicMaterial({ color: 0x33373d, transparent: true, opacity: 0.65, depthWrite: false });
    const smoke = new THREE.Mesh(kGeo, kMat);
    smoke.position.set(ev.x, ev.y + 0.8, ev.z);
    this.matchGroup.add(smoke);

    this.explosions.push({ sphere, smoke, life: 0.65, maxLife: 0.65 });
  }

  // Touch & HUD button actions
  public setTouchState(next: Partial<TouchInputState>) {
    Object.assign(this.touch, next);
  }

  public addLookDelta(dx: number, dy: number) {
    const sens = 0.0042 * this.settings.sensitivity;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * sens));
  }

  public triggerJump() {
    if (this.mode !== 'match' || !this.onGround) return;
    this.vy = 7.4;
    this.onGround = false;
  }

  public triggerSlide() {
    if (this.mode !== 'match' || this.sliding) return;
    this.sliding = true;
    this.slideTimer = 0.65;
  }

  public triggerReload() {
    if (this.mode !== 'match') return;
    const local = this.matchState?.entities.find((e) => e.id === this.localPlayerId);
    if (local) {
      soundEngine.playReload();
      this.callbacks.onReload(local.weaponId);
    }
  }

  public triggerSwapWeapon() {
    if (this.mode !== 'match') return;
    this.activeWeaponSlot = this.activeWeaponSlot === 1 ? 2 : 1;
    const nextWep = this.activeWeaponSlot === 1 ? this.primaryWeaponId : this.secondaryWeaponId;
    this.callbacks.onSwitchWeapon(nextWep);
  }

  public triggerGrenade() {
    if (this.mode !== 'match' || this.localGrenadesLeft <= 0) return;
    this.localGrenadesLeft--;
    const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch) + 0.25, -Math.cos(this.yaw) * Math.cos(this.pitch)).normalize();
    this.callbacks.onThrowGrenade({ x: this.px, y: this.py + 1.5, z: this.pz }, { x: dir.x, y: dir.y, z: dir.z });
  }

  public triggerAbility() {
    if (this.mode !== 'match') return;
    const ch = CHARACTER_MAP[this.characterId];
    soundEngine.playAbility(ch?.voicePitch || 1);
    this.callbacks.onUseAbility();
  }

  private buildMenuScene() {
    const shadows = !this.isSoftwareGl && this.settings.graphics !== 'low';
    const mapSize = this.settings.graphics === 'ultra' ? 2048 : 1024;

    const hemi = new THREE.HemisphereLight(SUNSET_PALETTE.hemiSky, SUNSET_PALETTE.hemiGround, SUNSET_PALETTE.hemiIntensity);
    this.menuGroup.add(hemi);
    this.menuHemiLight = hemi;

    // Low golden-hour sun positioned behind-left horizon to cast long soft shadows toward camera
    const key = new THREE.DirectionalLight(SUNSET_PALETTE.sunColor, SUNSET_PALETTE.sunIntensity);
    key.position.set(-14, 9.5, -24);
    key.castShadow = shadows;
    key.shadow.mapSize.set(mapSize, mapSize);
    key.shadow.radius = this.settings.graphics === 'ultra' ? 6.0 : 4.5;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 64;
    key.shadow.camera.left = -15;
    key.shadow.camera.right = 15;
    key.shadow.camera.top = 15;
    key.shadow.camera.bottom = -15;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.028;
    this.menuGroup.add(key);
    this.menuKeyLight = key;

    // Warm sunset rim highlight catching shoulders, helmet, and weapon edges
    const rim = new THREE.DirectionalLight(SUNSET_PALETTE.rimColor, SUNSET_PALETTE.rimIntensity);
    rim.position.set(-10, 6, -8);
    this.menuGroup.add(rim);
    this.menuRimLight = rim;

    // Subtle cool twilight front-side fill so operator armor & weapon stay readable
    const fill = new THREE.DirectionalLight(SUNSET_PALETTE.fillColor, 0.72);
    fill.position.set(10, 7, 11);
    this.menuGroup.add(fill);
    this.menuFillLight = fill;

    // Concrete military helipad base (higher metalness/lower roughness to reflect sunset sky)
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.2, 0.35, 36),
      new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.44, metalness: 0.42 })
    );
    pad.position.set(0, -0.18, 0);
    pad.receiveShadow = true;
    this.menuGroup.add(pad);

    // Helipad ring markings
    const hRing = new THREE.Mesh(
      new THREE.RingGeometry(4.1, 4.45, 48),
      new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
    );
    hRing.rotation.x = -Math.PI / 2;
    hRing.position.set(0, 0.02, 0);
    this.menuGroup.add(hRing);

    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(210, 210),
      new THREE.MeshStandardMaterial({ color: 0x1a1920, roughness: 0.78, metalness: 0.18 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(0, -0.35, 0);
    outerGround.receiveShadow = true;
    this.menuGroup.add(outerGround);

    // Background radar & hangar silhouettes catching warm sunset light
    const hangarMat = new THREE.MeshStandardMaterial({ color: 0x1e212a, roughness: 0.56, metalness: 0.44 });
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 9), hangarMat);
    h1.position.set(-15, 2.8, -14);
    h1.castShadow = true;
    h1.receiveShadow = true;
    const h2 = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 8), hangarMat);
    h2.position.set(16, 3.8, -18);
    h2.castShadow = true;
    h2.receiveShadow = true;
    this.menuGroup.add(h1, h2);

    // Soft radial contact shadow grounding the operator on the helipad
    this.menuContactShadow = createSoftContactShadow(1.25, 0.56);
    this.menuContactShadow.mesh.position.set(1.15, 0.018, 1.3);
    this.menuGroup.add(this.menuContactShadow.mesh);

    // Helicopter hovering behind operator (casts soft shadows & reflects sunset sky)
    this.menuHeli = buildHelicopterModel();
    this.menuHeli.group.position.set(3.2, 5.2, -9.5);
    this.menuHeli.group.rotation.y = -0.55;
    this.menuHeli.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.menuGroup.add(this.menuHeli.group);

    this.rebuildMenuCharacter();
    this.applyAtmosphere();
  }

  private rebuildMenuCharacter() {
    if (this.menuCharRig) {
      this.menuGroup.remove(this.menuCharRig.group);
      this.menuCharRig = null;
    }
    const ch = CHARACTER_MAP[this.characterId] || CHARACTER_MAP.ghost_reaper;
    const cSkin = SKIN_MAP[this.characterSkinId];
    const wep = WEAPON_MAP[this.primaryWeaponId] || WEAPON_MAP.viper_ar;
    const wSkin = SKIN_MAP[this.weaponSkinId];
    const rig = buildCharacterModel(ch, cSkin);
    attachWeaponToCharacter(rig, wep, wSkin);
    rig.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    rig.group.position.set(1.15, 0, 1.3);
    rig.group.rotation.y = -0.45;
    this.menuGroup.add(rig.group);
    this.menuCharRig = rig;
  }

  private clearMatchObjects() {
    if (this.builtMap) {
      this.matchGroup.remove(this.builtMap.group);
      this.builtMap.dispose();
      this.builtMap = null;
      this.currentMapId = null;
    }
    if (this.sunLight) {
      this.matchGroup.remove(this.sunLight);
      this.sunLight = null;
    }
    if (this.hemiLight) {
      this.matchGroup.remove(this.hemiLight);
      this.hemiLight = null;
    }
    if (this.matchRimLight) {
      this.matchGroup.remove(this.matchRimLight);
      this.matchRimLight = null;
    }
    for (const r of this.remoteRigs.values()) {
      this.matchGroup.remove(r.rig.group);
    }
    this.remoteRigs.clear();
    for (const g of this.grenadeMeshes.values()) {
      this.matchGroup.remove(g);
    }
    this.grenadeMeshes.clear();
    for (const t of this.tracers) {
      this.matchGroup.remove(t.line);
      t.line.geometry.dispose();
    }
    this.tracers = [];
    for (const e of this.explosions) {
      this.matchGroup.remove(e.sphere, e.smoke);
    }
    this.explosions = [];
  }

  private loadMap(mapId: MapId) {
    this.clearMatchObjects();
    const map = MAP_REGISTRY[mapId] || MAP_REGISTRY.desert_strike;
    this.currentMap = map;
    this.currentMapId = map.id;

    const hemi = new THREE.HemisphereLight(map.ambientSky, map.ambientGround, 0.9);
    this.matchGroup.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(map.sunColor, map.sunIntensity);
    sun.position.set(map.sunPos.x, map.sunPos.y, map.sunPos.z);
    const shadows = !this.isSoftwareGl && this.settings.graphics !== 'low';
    sun.castShadow = shadows;
    const mapSize = this.settings.graphics === 'ultra' ? 2048 : 1024;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.radius = this.settings.graphics === 'ultra' ? 5.2 : 4.0;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -42;
    sun.shadow.camera.right = 42;
    sun.shadow.camera.top = 42;
    sun.shadow.camera.bottom = -42;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.matchGroup.add(sun);
    this.sunLight = sun;

    // Cool twilight counter-rim light for warm/cool separation across combat cover
    const matchRim = new THREE.DirectionalLight(0x7c97e8, 0.65);
    matchRim.position.set(-28, 16, 28);
    this.matchGroup.add(matchRim);
    this.matchRimLight = matchRim;

    this.builtMap = buildMapEnvironment(map, shadows);
    this.matchGroup.add(this.builtMap.group);

    this.applyAtmosphere();
  }

  private syncRemoteEntities(state: MatchStateSnapshot) {
    const aliveIds = new Set<string>();
    const isTP = this.settings.cameraMode === 'tp';

    for (const ent of state.entities) {
      // Show local character body in Third-Person mode, hide in First-Person mode
      if (ent.id === this.localPlayerId && !isTP) {
        const existingLocal = this.remoteRigs.get(ent.id);
        if (existingLocal) existingLocal.rig.group.visible = false;
        continue;
      }
      aliveIds.add(ent.id);
      const charKey = `${ent.characterId}_${ent.characterSkinId}`;
      const wepKey = `${ent.weaponId}_${ent.weaponSkinId}`;
      let entry = this.remoteRigs.get(ent.id);

      if (!entry || entry.charKey !== charKey) {
        if (entry) this.matchGroup.remove(entry.rig.group);
        const cDef = CHARACTER_MAP[ent.characterId] || CHARACTER_MAP.ghost_reaper;
        const cSkin = SKIN_MAP[ent.characterSkinId];
        const rig = buildCharacterModel(cDef, cSkin);
        const wDef = WEAPON_MAP[ent.weaponId] || WEAPON_MAP.viper_ar;
        attachWeaponToCharacter(rig, wDef, SKIN_MAP[ent.weaponSkinId]);
        this.matchGroup.add(rig.group);
        entry = { rig, charKey, wepKey, lastPos: new THREE.Vector3(ent.x, ent.y, ent.z) };
        this.remoteRigs.set(ent.id, entry);
      } else if (entry.wepKey !== wepKey) {
        const wDef = WEAPON_MAP[ent.weaponId] || WEAPON_MAP.viper_ar;
        attachWeaponToCharacter(entry.rig, wDef, SKIN_MAP[ent.weaponSkinId]);
        entry.wepKey = wepKey;
      }

      entry.rig.group.visible = ent.alive;
      entry.rig.shieldMesh.visible = ent.shield > 0 || ent.abilityActive === 'ice_shield';
      entry.rig.protectRing.visible = ent.spawnProtect > 0;

      // Active Camo visual transparency
      const camo = ent.abilityActive === 'camouflage' && ent.id !== this.localPlayerId;
      for (const m of entry.rig.bodyMaterials) {
        m.transparent = camo;
        m.opacity = camo ? 0.24 : 1;
      }
    }

    for (const [id, entry] of this.remoteRigs.entries()) {
      if (!aliveIds.has(id)) {
        this.matchGroup.remove(entry.rig.group);
        this.remoteRigs.delete(id);
      }
    }
  }

  private syncGrenades(state: MatchStateSnapshot) {
    const active = new Set<string>();
    for (const g of state.grenades) {
      active.add(g.id);
      let mesh = this.grenadeMeshes.get(g.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 10, 8),
          new THREE.MeshStandardMaterial({ color: 0x3b4d32, metalness: 0.4, roughness: 0.5, emissive: 0xf97316, emissiveIntensity: 0.4 })
        );
        this.matchGroup.add(mesh);
        this.grenadeMeshes.set(g.id, mesh);
      }
      mesh.position.set(g.x, g.y, g.z);
    }
    for (const [id, m] of this.grenadeMeshes.entries()) {
      if (!active.has(id)) {
        this.matchGroup.remove(m);
        this.grenadeMeshes.delete(id);
      }
    }
  }

  private ensureViewModel(weaponId: string, skinId: string) {
    const key = `${weaponId}_${skinId}`;
    if (this.viewModelWeaponKey === key && this.viewModelRig) return;
    if (this.viewModelRig) {
      this.viewModelGroup.remove(this.viewModelRig.group);
    }
    const wDef = WEAPON_MAP[weaponId] || WEAPON_MAP.viper_ar;
    const rig = buildWeaponModel(wDef, SKIN_MAP[skinId]);
    // Orient barrel forward (-Z in camera space)
    rig.group.rotation.y = Math.PI;
    this.viewModelGroup.add(rig.group);
    this.viewModelRig = rig;
    this.viewModelWeaponKey = key;
  }

  private updateMatch(dt: number, elapsed: number) {
    const state = this.matchState;
    if (this.builtMap) this.builtMap.update(dt, elapsed);

    const local = state?.entities.find((e) => e.id === this.localPlayerId);
    const alive = local ? local.alive : true;
    const weaponId = local?.weaponId || this.primaryWeaponId;
    const weaponSkinId = local?.weaponSkinId || this.weaponSkinId;
    const weaponLevel = local?.weaponLevel || this.weaponLevels[weaponId] || 1;
    const stats = getEffectiveWeaponStats(weaponId, weaponLevel);
    const wDef = WEAPON_MAP[weaponId] || WEAPON_MAP.viper_ar;

    // Movement input
    let mx = this.touch.moveX;
    let mz = this.touch.moveY; // forward positive
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    const moveLen = Math.hypot(mx, mz);
    if (moveLen > 1) {
      mx /= moveLen;
      mz /= moveLen;
    }

    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.sprint) && mz > 0.2;
    const crouching = this.keys.has('KeyC') || this.touch.crouch;
    if (this.sliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) this.sliding = false;
    }

    if (alive && state?.status === 'playing') {
      let speed = crouching ? 3.8 : sprinting ? 8.8 : 6.1;
      if (this.sliding) speed = 10.6;
      if (local?.abilityActive === 'speed_boost') speed *= 1.28;
      if (local?.abilityActive === 'sprint_surge') speed *= 1.35;

      // Forward direction on XZ plane from yaw
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const wishX = (fwdX * mz + rightX * mx) * speed;
      const wishZ = (fwdZ * mz + rightZ * mx) * speed;

      const nextCol = resolveHorizontalCollision(this.px + wishX * dt, this.py, this.pz + wishZ * dt, this.currentMap);
      this.px = nextCol.x;
      this.pz = nextCol.z;

      // Vertical physics & jumping
      this.vy -= 19.5 * dt;
      this.py += this.vy * dt;
      const floorY = getGroundHeightAt(this.px, this.pz, this.currentMap, this.py);
      if (this.py <= floorY) {
        this.py = floorY;
        this.vy = 0;
        this.onGround = true;
      }

      // Footstep cadence
      if (this.onGround && moveLen > 0.25 && performance.now() - this.lastFootstepAt > (sprinting ? 290 : 440)) {
        soundEngine.playFootstep();
        this.lastFootstepAt = performance.now();
      }
    }

    // Camera positioning (1P vs 3P)
    const eyeHeight = this.sliding ? 0.72 : crouching ? PLAYER_CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT;
    const isTP = this.settings.cameraMode === 'tp';

    if (isTP) {
      const distBack = 4.2;
      const targetCamX = this.px + Math.sin(this.yaw) * distBack * Math.cos(this.pitch * 0.4) + Math.cos(this.yaw) * 0.65;
      const targetCamZ = this.pz + Math.cos(this.yaw) * distBack * Math.cos(this.pitch * 0.4) - Math.sin(this.yaw) * 0.65;
      const targetCamY = this.py + eyeHeight + 0.9 - Math.sin(this.pitch) * 1.6;
      const clampedCam = resolveHorizontalCollision(targetCamX, this.py + 0.4, targetCamZ, this.currentMap, 0.35);
      this.camera.position.lerp(_vecA.set(clampedCam.x, Math.max(this.py + 0.7, targetCamY), clampedCam.z), 1 - Math.exp(-14 * dt));
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch * 0.85;
      this.viewModelGroup.visible = false;
    } else {
      this.camera.position.set(this.px, this.py + eyeHeight, this.pz);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch + this.recoilKick * 0.04;
      this.viewModelGroup.visible = alive;
      this.ensureViewModel(weaponId, weaponSkinId);
      const bob = this.onGround && moveLen > 0.2 ? Math.sin(elapsed * (sprinting ? 13 : 8)) * 0.014 : 0;
      const reloadDip = local?.reloading ? Math.sin(local.reloadProgress * Math.PI) * 0.16 : 0;
      this.viewModelGroup.position.set(0.28, -0.24 + bob - reloadDip, -0.45 + this.recoilKick * 0.08);
      if (this.viewModelRig) {
        this.viewModelRig.muzzleFlash.visible = this.muzzleFlashTimer > 0;
      }
    }

    this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 14, dt);
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer -= dt;
    if (this.damagedFlash > 0) this.damagedFlash = Math.max(0, this.damagedFlash - dt * 2.2);

    // Smoothly interpolate remote entities & animations
    if (state) {
      for (const ent of state.entities) {
        const entry = this.remoteRigs.get(ent.id);
        if (!entry) continue;
        if (ent.id === this.localPlayerId && isTP) {
          entry.rig.group.visible = ent.alive;
          entry.rig.group.position.set(this.px, this.py, this.pz);
          entry.rig.group.rotation.y = this.yaw + Math.PI;
          animateCharacterRig(
            entry.rig,
            this.sliding ? 'slide' : !this.onGround ? 'jump' : crouching ? 'crouch' : sprinting ? 'sprint' : moveLen > 0.15 ? 'walk' : 'idle',
            elapsed
          );
        } else {
          const prevX = entry.rig.group.position.x;
          const prevZ = entry.rig.group.position.z;
          const k = 1 - Math.exp(-15 * dt);
          entry.rig.group.position.x = THREE.MathUtils.lerp(prevX, ent.x, k);
          entry.rig.group.position.y = THREE.MathUtils.lerp(entry.rig.group.position.y, ent.y, k);
          entry.rig.group.position.z = THREE.MathUtils.lerp(prevZ, ent.z, k);
          entry.rig.group.rotation.y = ent.yaw;
          const moved = Math.hypot(ent.x - prevX, ent.z - prevZ) > 0.04;
          animateCharacterRig(
            entry.rig,
            ent.sliding ? 'slide' : ent.crouching ? 'crouch' : ent.sprinting ? 'sprint' : moved ? 'walk' : 'idle',
            elapsed
          );
        }
      }
    }

    // =========================================================================
    // ALWAYS-ON AUTOMATIC SHOOTING SYSTEM (permanently enabled, no off toggle)
    // =========================================================================
    let lockedTarget: HudTelemetry['lockedTarget'] = null;
    let autoFiring = false;
    const nowMs = performance.now();

    if (state && state.status === 'playing' && alive && local) {
      const myEye: Vec3 = { x: this.px, y: this.py + eyeHeight - 0.08, z: this.pz };
      const teamBased = GAME_MODE_MAP[state.mode].teamBased;
      const radiusNDC = this.settings.targetRadius;

      let bestScore = Infinity;
      let bestEnt: EntitySnapshot | null = null;
      let bestDist = 0;
      let bestSX = 0.5;
      let bestSY = 0.5;

      for (const ent of state.entities) {
        if (!ent.alive || ent.id === this.localPlayerId) continue;
        if (teamBased && ent.team === local.team) continue;

        const targetPos: Vec3 = { x: ent.x, y: ent.y + (ent.crouching ? 0.85 : 1.25), z: ent.z };
        const dist = distance3(myEye, targetPos);
        if (dist > stats.range) continue;

        // Camouflage shrinks effective lock range
        if (ent.abilityActive === 'camouflage' && dist > 18) continue;

        // Project into screen space
        _proj.set(targetPos.x, targetPos.y, targetPos.z).project(this.camera);
        if (_proj.z < -1 || _proj.z > 1) continue; // behind camera
        const ndcDist = Math.hypot(_proj.x, _proj.y);
        if (ndcDist > radiusNDC) continue;

        // Strictly respect walls & obstacles
        if (!hasLineOfSight(myEye, targetPos, this.currentMap)) continue;

        if (ndcDist < bestScore) {
          bestScore = ndcDist;
          bestEnt = ent;
          bestDist = dist;
          bestSX = (_proj.x + 1) * 0.5;
          bestSY = (1 - _proj.y) * 0.5;
        }
      }

      if (bestEnt) {
        lockedTarget = {
          id: bestEnt.id,
          name: bestEnt.username,
          hp: bestEnt.hp,
          maxHp: bestEnt.maxHp,
          distance: Math.round(bestDist),
          screenX: bestSX,
          screenY: bestSY,
        };

        // Smooth subtle aim tracking toward valid locked enemy
        const dx = bestEnt.x - this.px;
        const dz = bestEnt.z - this.pz;
        const dy = bestEnt.y + (bestEnt.crouching ? 0.85 : 1.25) - (this.py + eyeHeight);
        const desiredYaw = Math.atan2(-dx, -dz);
        const desiredPitch = Math.max(-1.1, Math.min(1.1, Math.atan2(dy, Math.hypot(dx, dz))));
        this.yaw += angleDiffRad(this.yaw, desiredYaw) * Math.min(1, dt * 6.5);
        this.pitch = THREE.MathUtils.lerp(this.pitch, desiredPitch, Math.min(1, dt * 5.0));

        // Automatically fire when ammo available & not reloading
        const fireIntervalMs = 60_000 / stats.fireRate;
        if (!local.reloading && local.ammo > 0) {
          autoFiring = true;
          if (nowMs - this.lastAutoShotAt >= fireIntervalMs) {
            this.lastAutoShotAt = nowMs;
            this.recoilKick = Math.min(1.4, this.recoilKick + stats.recoil * 1.15);
            this.muzzleFlashTimer = 0.055;
            soundEngine.playShot(wDef.category, 1);
            this.callbacks.onFire({
              targetId: bestEnt.id,
              aimYaw: this.yaw,
              aimPitch: this.pitch,
              weaponId,
              headshotHint: Math.abs(bestSY - 0.45) < 0.09,
            });
          }
        }
      }

      // Auto-reload if magazine hits 0 and reserve ammo remains
      if (!local.reloading && local.ammo <= 0 && local.reserve > 0) {
        soundEngine.playReload();
        this.callbacks.onReload(weaponId);
      }

      // Send input updates at ~20Hz
      if (nowMs - this.lastInputSend >= 50) {
        this.lastInputSend = nowMs;
        this.callbacks.onSendInput({
          seq: ++this.inputSeq,
          x: this.px,
          y: this.py,
          z: this.pz,
          yaw: this.yaw,
          pitch: this.pitch,
          crouching,
          sliding: this.sliding,
          sprinting,
          weaponId,
          dt,
        });
      }
    }

    // Update FX pools
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / t.maxLife);
      if (t.life <= 0) {
        this.matchGroup.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.life -= dt;
      const p = 1 - ex.life / ex.maxLife;
      ex.sphere.scale.setScalar(1 + p * 7.5);
      (ex.sphere.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - p) * 0.9);
      ex.smoke.scale.setScalar(1 + p * 8.5);
      (ex.smoke.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - p) * 0.55);
      if (ex.life <= 0) {
        this.matchGroup.remove(ex.sphere, ex.smoke);
        this.explosions.splice(i, 1);
      }
    }

    // Push HUD telemetry at ~20Hz to avoid React render thrashing
    if (nowMs - this.lastHudPush >= 50) {
      this.lastHudPush = nowMs;
      this.callbacks.onHudUpdate({
        lockedTarget,
        autoFiring,
        playerX: this.px,
        playerZ: this.pz,
        playerYaw: this.yaw,
        hitMarker: this.hitMarkerTimer > 0,
        hitKill: this.hitKillFlag,
        damagedFlash: this.damagedFlash,
        localHp: local?.hp ?? 100,
        localShield: local?.shield ?? 0,
        localAmmo: local?.ammo ?? stats.magSize,
        localReserve: local?.reserve ?? stats.reserveAmmo,
        localReloading: local?.reloading ?? false,
        localReloadProgress: local?.reloadProgress ?? 0,
        localWeaponId: weaponId,
        localAlive: alive,
        localSpawnProtect: local?.spawnProtect ?? 0,
        abilityActive: local?.abilityActive ?? null,
        abilityRemaining: local?.abilityRemaining ?? 0,
        abilityCooldown: local?.abilityCooldown ?? 0,
        grenadesLeft: this.localGrenadesLeft,
      });
    }
  }

  private updateMenu(dt: number, elapsed: number) {
    // Cinematic slow camera drift framing the operator & hovering military helicopter
    this.camera.position.set(
      Math.sin(elapsed * 0.22) * 0.9,
      2.15 + Math.sin(elapsed * 0.35) * 0.12,
      6.4
    );
    this.camera.lookAt(0.4, 1.5, -1.5);

    if (this.menuCharRig) {
      this.menuCharRig.group.rotation.y = -0.42 + Math.sin(elapsed * 0.38) * 0.28;
      animateCharacterRig(this.menuCharRig, 'idle', elapsed);
    }

    if (this.menuHeli) {
      this.menuHeli.mainRotor.rotation.y += dt * 16;
      this.menuHeli.tailRotor.rotation.x += dt * 22;
      this.menuHeli.group.position.y = 5.1 + Math.sin(elapsed * 1.1) * 0.32;
      this.menuHeli.group.position.x = 2.8 + Math.sin(elapsed * 0.3) * 0.8;
      this.menuHeli.group.rotation.z = Math.sin(elapsed * 0.5) * 0.06;
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = window.setTimeout(cb, 90);
    }
  }

  private loop = () => {
    if (this.disposed) return;
    const now = performance.now();
    const minFrameMs = this.settings.fpsCap > 0 ? 1000 / this.settings.fpsCap : 0;
    if (!this.isSoftwareGl && minFrameMs > 0 && now - this.lastTickTime < minFrameMs * 0.9) {
      this.frameId = requestAnimationFrame(this.loop);
      return;
    }
    this.lastTickTime = now;

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.getElapsedTime();

    if (this.mode === 'menu') {
      this.updateMenu(dt, elapsed);
    } else {
      this.updateMatch(dt, elapsed);
    }

    // Keep sunset sky dome centered on camera so horizon remains infinite
    if (this.sunsetSky.mesh.visible) {
      this.sunsetSky.mesh.position.copy(this.camera.position);
      this.sunsetSky.update(elapsed);
    }

    // Update projected sun screen position for volumetric sunset god-rays
    if (this.rayTracePass && this.settings.sunsetLighting && this.settings.rayTracing) {
      _vecA.copy(this.camera.position).addScaledVector(this.activeSunDir, 150);
      _vecA.project(this.camera);
      const facingSun = _vecA.z >= -1 && _vecA.z <= 1;
      this.rayTracePass.uniforms.uSunScreenPos.value.set((_vecA.x + 1) * 0.5, (_vecA.y + 1) * 0.5);
      const vis = facingSun ? THREE.MathUtils.clamp(1.25 - Math.hypot(_vecA.x, _vecA.y) * 0.55, 0, 1) : 0;
      this.rayTracePass.uniforms.uSunVisible.value = vis;
    }

    if (!this.isSoftwareGl && this.composer && (this.settings.rayTracing || this.settings.sunsetLighting)) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = Math.max(1, w) / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
    if (this.rayTracePass) {
      this.rayTracePass.uniforms.uResolution.value.set(w, h);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    this.keys.add(e.code);
    if (this.mode !== 'match') return;
    if (e.code === 'Space') {
      e.preventDefault();
      this.triggerJump();
    } else if (e.code === 'KeyR') {
      this.triggerReload();
    } else if (e.code === 'KeyF' || e.code === 'ControlLeft') {
      this.triggerSlide();
    } else if (e.code === 'Digit1') {
      this.activeWeaponSlot = 1;
      this.callbacks.onSwitchWeapon(this.primaryWeaponId);
    } else if (e.code === 'Digit2') {
      this.activeWeaponSlot = 2;
      this.callbacks.onSwitchWeapon(this.secondaryWeaponId);
    } else if (e.code === 'KeyG') {
      this.triggerGrenade();
    } else if (e.code === 'KeyQ') {
      this.triggerAbility();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.mode !== 'match') return;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.addLookDelta(e.movementX, e.movementY);
    } else if (this.draggingLook) {
      this.addLookDelta(e.clientX - this.lastMouseX, e.clientY - this.lastMouseY);
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    soundEngine.unlock();
    if (this.mode !== 'match') return;
    if (e.pointerType === 'mouse') {
      this.draggingLook = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.activePointerId = e.pointerId;
      // Try pointer lock for desktop FPS smoothness; fallback drag-look works seamlessly if blocked
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // ignore iframe restrictions
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.activePointerId) {
      this.draggingLook = false;
      this.activePointerId = null;
    }
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost();
  };

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.clearMatchObjects();
    this.menuContactShadow?.dispose();
    this.sunsetSky.dispose();
    this.defaultEnvTex.dispose();
    this.sunsetEnvTex.dispose();
    this.composer?.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
