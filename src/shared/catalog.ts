export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type WeaponCategory =
  | 'assault'
  | 'sniper'
  | 'smg'
  | 'shotgun'
  | 'lmg'
  | 'pistol';

export type GameModeId =
  | 'tdm'
  | 'ffa'
  | 'sniper_arena'
  | 'gun_game'
  | 'survival'
  | 'private';

export type MapId =
  | 'desert_strike'
  | 'frozen_frontier'
  | 'neon_city'
  | 'jungle_warfare'
  | 'abandoned_factory'
  | 'space_station';

export type AbilityId =
  | 'camouflage'
  | 'speed_boost'
  | 'armor_up'
  | 'recon_scan'
  | 'sprint_surge'
  | 'ice_shield';

export interface WeaponDef {
  id: string;
  name: string;
  category: WeaponCategory;
  rarity: Rarity;
  damage: number;
  fireRate: number; // rounds per minute
  magSize: number;
  reserveAmmo: number;
  reloadTime: number; // seconds
  range: number; // meters
  recoil: number; // 0..1
  accuracy: number; // 0..1
  pellets: number; // >1 for shotguns
  price: number; // 0 = starter
  upgradeBaseCost: number;
  bodyColor: string;
  accentColor: string;
  barrelLength: number;
  description: string;
}

export interface EffectiveWeaponStats {
  damage: number;
  fireRate: number;
  magSize: number;
  reserveAmmo: number;
  reloadTime: number;
  range: number;
  recoil: number;
  accuracy: number;
  pellets: number;
}

export interface CharacterDef {
  id: string;
  name: string;
  rarity: Rarity;
  role: string;
  abilityId: AbilityId;
  abilityName: string;
  abilityDescription: string;
  abilityDuration: number; // seconds
  abilityCooldown: number; // seconds
  price: number;
  voicePitch: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  visorColor: string;
  heavyArmor: boolean;
  description: string;
}

export interface SkinDef {
  id: string;
  name: string;
  target: 'weapon' | 'character';
  rarity: Rarity;
  price: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  metalness: number;
  roughness: number;
  emissiveColor?: string;
  emissiveIntensity?: number;
  animatedPattern?: 'lava' | 'galaxy' | 'neon' | 'electric' | 'ice' | 'gold' | 'toxic' | 'diamond';
  description: string;
}

export interface MapBlock {
  x: number;
  y: number; // bottom y
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'wall' | 'bunker' | 'crate' | 'platform' | 'vehicle' | 'tower' | 'pillar' | 'bridge';
  color?: string;
  walkable?: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  tagline: string;
  imageUrl: string;
  halfSize: number; // playable arena extends [-halfSize, halfSize]
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  groundColor: string;
  groundAccent: string;
  ambientSky: string;
  ambientGround: string;
  sunColor: string;
  sunIntensity: number;
  sunPos: Vec3;
  accentLight: string;
  particleType: 'dust' | 'snow' | 'rain' | 'spores' | 'sparks' | 'stars';
  teamASpawns: Vec3[];
  teamBSpawns: Vec3[];
  ffaSpawns: Vec3[];
  blocks: MapBlock[];
}

export interface GameModeDef {
  id: GameModeId;
  name: string;
  shortName: string;
  description: string;
  scoreLimit: number;
  timeLimitSec: number;
  teamBased: boolean;
  maxPlayers: number;
  minPlayers: number;
}

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  period: 'daily' | 'weekly' | 'achievement';
  metric: 'kills' | 'matches' | 'wins' | 'survival_waves' | 'headshots' | 'assists' | 'grenade_kills' | 'upgrades';
  goal: number;
  coinReward: number;
  xpReward: number;
}

export interface DailyRewardDef {
  day: number;
  label: string;
  coins: number;
  xp: number;
  skinId?: string;
}

export interface BattlePassTier {
  level: number;
  xpRequired: number;
  rewardType: 'coins' | 'xp_boost' | 'weapon_skin' | 'character_skin' | 'character' | 'emote';
  rewardId: string;
  label: string;
  amount?: number;
}

export const RARITY_COLORS: Record<Rarity, { border: string; text: string; bg: string; hex: string }> = {
  common: { border: 'border-slate-500/70', text: 'text-slate-300', bg: 'bg-slate-500/15', hex: '#94a3b8' },
  rare: { border: 'border-sky-400/80', text: 'text-sky-300', bg: 'bg-sky-500/15', hex: '#38bdf8' },
  epic: { border: 'border-violet-400/80', text: 'text-violet-300', bg: 'bg-violet-500/15', hex: '#a78bfa' },
  legendary: { border: 'border-amber-400/90', text: 'text-amber-300', bg: 'bg-amber-500/15', hex: '#fbbf24' },
  mythic: { border: 'border-orange-500', text: 'text-orange-300', bg: 'bg-orange-500/20', hex: '#f97316' },
};

export const WEAPON_CATEGORIES: { id: WeaponCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All Weapons' },
  { id: 'assault', label: 'Assault Rifles' },
  { id: 'sniper', label: 'Sniper Rifles' },
  { id: 'smg', label: 'SMGs' },
  { id: 'shotgun', label: 'Shotguns' },
  { id: 'lmg', label: 'LMGs' },
  { id: 'pistol', label: 'Pistols' },
];

export const WEAPONS: WeaponDef[] = [
  // Assault Rifles (5)
  {
    id: 'viper_ar',
    name: 'Viper AR',
    category: 'assault',
    rarity: 'common',
    damage: 22,
    fireRate: 620,
    magSize: 30,
    reserveAmmo: 150,
    reloadTime: 1.9,
    range: 70,
    recoil: 0.28,
    accuracy: 0.84,
    pellets: 1,
    price: 0,
    upgradeBaseCost: 220,
    bodyColor: '#2d333b',
    accentColor: '#5c6b4f',
    barrelLength: 0.56,
    description: 'Balanced modular rifle built for dependable mid-range engagements.',
  },
  {
    id: 'phantom_47',
    name: 'Phantom 47',
    category: 'assault',
    rarity: 'rare',
    damage: 26,
    fireRate: 560,
    magSize: 30,
    reserveAmmo: 150,
    reloadTime: 2.0,
    range: 74,
    recoil: 0.34,
    accuracy: 0.82,
    pellets: 1,
    price: 650,
    upgradeBaseCost: 260,
    bodyColor: '#363b42',
    accentColor: '#8f6b47',
    barrelLength: 0.6,
    description: 'High-caliber rifle with heavy punch and crisp armored silhouette.',
  },
  {
    id: 'titan_x',
    name: 'Titan X',
    category: 'assault',
    rarity: 'epic',
    damage: 24,
    fireRate: 680,
    magSize: 32,
    reserveAmmo: 160,
    reloadTime: 1.75,
    range: 72,
    recoil: 0.22,
    accuracy: 0.88,
    pellets: 1,
    price: 1200,
    upgradeBaseCost: 320,
    bodyColor: '#242a32',
    accentColor: '#22a7f0',
    barrelLength: 0.58,
    description: 'Precision bullpup chassis engineered for rapid stabilization.',
  },
  {
    id: 'stormbreaker',
    name: 'Stormbreaker',
    category: 'assault',
    rarity: 'legendary',
    damage: 25,
    fireRate: 700,
    magSize: 35,
    reserveAmmo: 175,
    reloadTime: 1.7,
    range: 76,
    recoil: 0.2,
    accuracy: 0.9,
    pellets: 1,
    price: 1900,
    upgradeBaseCost: 380,
    bodyColor: '#1f242c',
    accentColor: '#f59e0b',
    barrelLength: 0.62,
    description: 'Experimental tactical carbine with low-drift muzzle compensation.',
  },
  {
    id: 'shadow_ak',
    name: 'Shadow AK',
    category: 'assault',
    rarity: 'mythic',
    damage: 28,
    fireRate: 600,
    magSize: 32,
    reserveAmmo: 160,
    reloadTime: 1.8,
    range: 78,
    recoil: 0.26,
    accuracy: 0.87,
    pellets: 1,
    price: 2600,
    upgradeBaseCost: 440,
    bodyColor: '#16191e',
    accentColor: '#f97316',
    barrelLength: 0.64,
    description: 'Custom blackened assault rifle tuned for elite stealth operations.',
  },

  // Sniper Rifles (4)
  {
    id: 'frostbite',
    name: 'Frostbite',
    category: 'sniper',
    rarity: 'rare',
    damage: 78,
    fireRate: 56,
    magSize: 5,
    reserveAmmo: 30,
    reloadTime: 2.5,
    range: 140,
    recoil: 0.65,
    accuracy: 0.96,
    pellets: 1,
    price: 750,
    upgradeBaseCost: 280,
    bodyColor: '#2c3e50',
    accentColor: '#7dd3fc',
    barrelLength: 0.92,
    description: 'Cold-weather bolt-action rifle designed for long lane control.',
  },
  {
    id: 'longshot_x',
    name: 'Longshot X',
    category: 'sniper',
    rarity: 'epic',
    damage: 86,
    fireRate: 52,
    magSize: 5,
    reserveAmmo: 25,
    reloadTime: 2.6,
    range: 150,
    recoil: 0.72,
    accuracy: 0.97,
    pellets: 1,
    price: 1350,
    upgradeBaseCost: 340,
    bodyColor: '#22262d',
    accentColor: '#a78bfa',
    barrelLength: 0.96,
    description: 'Long-barrel marksman platform delivering pinpoint stopping power.',
  },
  {
    id: 'deadeye',
    name: 'Deadeye',
    category: 'sniper',
    rarity: 'legendary',
    damage: 74,
    fireRate: 88,
    magSize: 8,
    reserveAmmo: 40,
    reloadTime: 2.3,
    range: 135,
    recoil: 0.45,
    accuracy: 0.95,
    pellets: 1,
    price: 2000,
    upgradeBaseCost: 390,
    bodyColor: '#2a2d34',
    accentColor: '#fbbf24',
    barrelLength: 0.88,
    description: 'Semi-auto tactical DMR for rapid follow-up shots at distance.',
  },
  {
    id: 'arctic_phantom',
    name: 'Arctic Phantom',
    category: 'sniper',
    rarity: 'mythic',
    damage: 92,
    fireRate: 58,
    magSize: 6,
    reserveAmmo: 30,
    reloadTime: 2.25,
    range: 160,
    recoil: 0.58,
    accuracy: 0.99,
    pellets: 1,
    price: 2800,
    upgradeBaseCost: 460,
    bodyColor: '#cfd8e3',
    accentColor: '#22a7f0',
    barrelLength: 1.0,
    description: 'Snow-camo anti-materiel sniper with stabilized thermal optic.',
  },

  // SMGs (3)
  {
    id: 'spectre_smg',
    name: 'Spectre SMG',
    category: 'smg',
    rarity: 'common',
    damage: 15,
    fireRate: 860,
    magSize: 32,
    reserveAmmo: 192,
    reloadTime: 1.5,
    range: 42,
    recoil: 0.24,
    accuracy: 0.78,
    pellets: 1,
    price: 450,
    upgradeBaseCost: 220,
    bodyColor: '#2f353d',
    accentColor: '#94a3b8',
    barrelLength: 0.34,
    description: 'Compact close-quarters submachine gun built for fast flankers.',
  },
  {
    id: 'venom_9',
    name: 'Venom 9',
    category: 'smg',
    rarity: 'epic',
    damage: 16,
    fireRate: 920,
    magSize: 36,
    reserveAmmo: 216,
    reloadTime: 1.45,
    range: 45,
    recoil: 0.22,
    accuracy: 0.81,
    pellets: 1,
    price: 1150,
    upgradeBaseCost: 300,
    bodyColor: '#1f2622',
    accentColor: '#4ade80',
    barrelLength: 0.36,
    description: 'Rapid-cycling PDW with integrated suppressor shroud.',
  },
  {
    id: 'rapidfire_x',
    name: 'Rapidfire X',
    category: 'smg',
    rarity: 'legendary',
    damage: 14,
    fireRate: 1050,
    magSize: 40,
    reserveAmmo: 240,
    reloadTime: 1.55,
    range: 40,
    recoil: 0.27,
    accuracy: 0.77,
    pellets: 1,
    price: 1800,
    upgradeBaseCost: 360,
    bodyColor: '#222630',
    accentColor: '#38bdf8',
    barrelLength: 0.35,
    description: 'Blistering fire-rate SMG that shreds inside tight corridors.',
  },

  // Shotguns (3)
  {
    id: 'thunder_12',
    name: 'Thunder 12',
    category: 'shotgun',
    rarity: 'common',
    damage: 13,
    fireRate: 88,
    magSize: 6,
    reserveAmmo: 36,
    reloadTime: 2.3,
    range: 24,
    recoil: 0.62,
    accuracy: 0.62,
    pellets: 6,
    price: 550,
    upgradeBaseCost: 230,
    bodyColor: '#33363b',
    accentColor: '#f97316',
    barrelLength: 0.56,
    description: 'Heavy pump-action 12-gauge firing six devastating pellets.',
  },
  {
    id: 'destroyer',
    name: 'Destroyer',
    category: 'shotgun',
    rarity: 'epic',
    damage: 11,
    fireRate: 150,
    magSize: 8,
    reserveAmmo: 48,
    reloadTime: 2.4,
    range: 22,
    recoil: 0.54,
    accuracy: 0.6,
    pellets: 6,
    price: 1250,
    upgradeBaseCost: 310,
    bodyColor: '#282424',
    accentColor: '#ef4444',
    barrelLength: 0.54,
    description: 'Semi-automatic tactical breacher built to clear rooms quickly.',
  },
  {
    id: 'iron_beast',
    name: 'Iron Beast',
    category: 'shotgun',
    rarity: 'legendary',
    damage: 14,
    fireRate: 120,
    magSize: 10,
    reserveAmmo: 50,
    reloadTime: 2.6,
    range: 26,
    recoil: 0.58,
    accuracy: 0.66,
    pellets: 6,
    price: 1950,
    upgradeBaseCost: 380,
    bodyColor: '#2d3138',
    accentColor: '#fbbf24',
    barrelLength: 0.58,
    description: 'Drum-fed heavy combat shotgun with reinforced recoil frame.',
  },

  // LMGs (2)
  {
    id: 'titan_lmg',
    name: 'Titan LMG',
    category: 'lmg',
    rarity: 'rare',
    damage: 21,
    fireRate: 560,
    magSize: 75,
    reserveAmmo: 225,
    reloadTime: 3.0,
    range: 75,
    recoil: 0.36,
    accuracy: 0.76,
    pellets: 1,
    price: 950,
    upgradeBaseCost: 280,
    bodyColor: '#2f3530',
    accentColor: '#6f875e',
    barrelLength: 0.72,
    description: 'Sustained-fire support machine gun with oversized ammo belt.',
  },
  {
    id: 'war_machine',
    name: 'War Machine',
    category: 'lmg',
    rarity: 'mythic',
    damage: 23,
    fireRate: 620,
    magSize: 90,
    reserveAmmo: 270,
    reloadTime: 2.8,
    range: 80,
    recoil: 0.31,
    accuracy: 0.8,
    pellets: 1,
    price: 2500,
    upgradeBaseCost: 430,
    bodyColor: '#1d2024',
    accentColor: '#f97316',
    barrelLength: 0.76,
    description: 'Heavy suppression LMG engineered to lock down entire lanes.',
  },

  // Pistols (2)
  {
    id: 'shadow_pistol',
    name: 'Shadow Pistol',
    category: 'pistol',
    rarity: 'common',
    damage: 20,
    fireRate: 360,
    magSize: 12,
    reserveAmmo: 72,
    reloadTime: 1.25,
    range: 38,
    recoil: 0.18,
    accuracy: 0.85,
    pellets: 1,
    price: 0,
    upgradeBaseCost: 180,
    bodyColor: '#22262b',
    accentColor: '#94a3b8',
    barrelLength: 0.22,
    description: 'Reliable tactical sidearm with crisp draw and steady iron sights.',
  },
  {
    id: 'ghost_9',
    name: 'Ghost 9',
    category: 'pistol',
    rarity: 'rare',
    damage: 22,
    fireRate: 440,
    magSize: 16,
    reserveAmmo: 80,
    reloadTime: 1.15,
    range: 42,
    recoil: 0.15,
    accuracy: 0.88,
    pellets: 1,
    price: 520,
    upgradeBaseCost: 220,
    bodyColor: '#1e242c',
    accentColor: '#38bdf8',
    barrelLength: 0.26,
    description: 'Suppressed rapid-cycle sidearm tailored for stealth backup.',
  },
];

export const WEAPON_MAP: Record<string, WeaponDef> = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

// Gun Game weapon progression sequence
export const GUN_GAME_ORDER = [
  'viper_ar',
  'phantom_47',
  'spectre_smg',
  'venom_9',
  'thunder_12',
  'destroyer',
  'titan_lmg',
  'frostbite',
  'longshot_x',
  'shadow_pistol',
  'ghost_9',
  'shadow_ak',
];

export const UPGRADE_PERKS = [
  { level: 1, label: 'Standard Issue', detail: 'Factory specifications' },
  { level: 2, label: 'Fast Mag', detail: '-10% reload time' },
  { level: 3, label: 'Stabilizer', detail: '+6% accuracy, -10% recoil' },
  { level: 4, label: 'Extended Mag', detail: '+15% magazine capacity' },
  { level: 5, label: 'Match Barrel', detail: '+8% balanced damage perk' },
];

export function getWeaponUpgradeCost(weapon: WeaponDef, currentLevel: number): number {
  if (currentLevel >= 5) return 0;
  return Math.round(weapon.upgradeBaseCost * Math.pow(1.45, currentLevel - 1));
}

export function getEffectiveWeaponStats(weaponId: string, level = 1): EffectiveWeaponStats {
  const w = WEAPON_MAP[weaponId] || WEAPONS[0];
  const lv = Math.max(1, Math.min(5, Math.floor(level)));
  return {
    damage: Math.round(w.damage * (lv >= 5 ? 1.08 : 1.0)),
    fireRate: w.fireRate,
    magSize: Math.round(w.magSize * (lv >= 4 ? 1.15 : 1.0)),
    reserveAmmo: w.reserveAmmo,
    reloadTime: Number((w.reloadTime * (lv >= 2 ? 0.9 : 1.0)).toFixed(2)),
    range: w.range,
    recoil: Number((w.recoil * (lv >= 3 ? 0.9 : 1.0)).toFixed(2)),
    accuracy: Number(Math.min(0.99, w.accuracy + (lv >= 3 ? 0.06 : 0)).toFixed(2)),
    pellets: w.pellets,
  };
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'ghost_reaper',
    name: 'Ghost Reaper',
    rarity: 'epic',
    role: 'Infiltrator',
    abilityId: 'camouflage',
    abilityName: 'Active Camo',
    abilityDescription: 'Turns semi-transparent for 5 seconds, making enemies lose quick visual lock.',
    abilityDuration: 5,
    abilityCooldown: 20,
    price: 0,
    voicePitch: 0.72,
    primaryColor: '#161a20',
    secondaryColor: '#28303b',
    accentColor: '#22a7f0',
    visorColor: '#38bdf8',
    heavyArmor: false,
    description: 'Black tactical specialist with luminous blue optics built for covert flanks.',
  },
  {
    id: 'shadow_viper',
    name: 'Shadow Viper',
    rarity: 'rare',
    role: 'Skirmisher',
    abilityId: 'speed_boost',
    abilityName: 'Viper Step',
    abilityDescription: 'Grants +28% movement speed for 6 seconds to reposition aggressively.',
    abilityDuration: 6,
    abilityCooldown: 18,
    price: 900,
    voicePitch: 1.12,
    primaryColor: '#261b36',
    secondaryColor: '#3f2c59',
    accentColor: '#a855f7',
    visorColor: '#c084fc',
    heavyArmor: false,
    description: 'Agile vanguard clad in deep violet composite armor and neon edge trim.',
  },
  {
    id: 'iron_titan',
    name: 'Iron Titan',
    rarity: 'epic',
    role: 'Heavy',
    abilityId: 'armor_up',
    abilityName: 'Fortify',
    abilityDescription: 'Reduces incoming damage by 30% for 6 seconds during heavy pushes.',
    abilityDuration: 6,
    abilityCooldown: 22,
    price: 1200,
    voicePitch: 0.62,
    primaryColor: '#2f3830',
    secondaryColor: '#4c5749',
    accentColor: '#f97316',
    visorColor: '#fb923c',
    heavyArmor: true,
    description: 'Frontline breacher wearing reinforced ballistic plates and a wide blast helm.',
  },
  {
    id: 'phantom',
    name: 'Phantom',
    rarity: 'legendary',
    role: 'Recon',
    abilityId: 'recon_scan',
    abilityName: 'Pulse Scan',
    abilityDescription: 'Reveals enemy positions on radar and through HUD markers for 7 seconds.',
    abilityDuration: 7,
    abilityCooldown: 24,
    price: 1650,
    voicePitch: 0.96,
    primaryColor: '#d9dfe6',
    secondaryColor: '#8d99a6',
    accentColor: '#22a7f0',
    visorColor: '#0ea5e9',
    heavyArmor: false,
    description: 'Precision scout in sleek white-and-silver armor specializing in intel.',
  },
  {
    id: 'blaze',
    name: 'Blaze',
    rarity: 'rare',
    role: 'Assault',
    abilityId: 'sprint_surge',
    abilityName: 'Overdrive',
    abilityDescription: 'Triggers +35% sprint boost and tighter slide momentum for 5 seconds.',
    abilityDuration: 5,
    abilityCooldown: 17,
    price: 1050,
    voicePitch: 0.85,
    primaryColor: '#241818',
    secondaryColor: '#7f1d1d',
    accentColor: '#f97316',
    visorColor: '#ef4444',
    heavyArmor: false,
    description: 'High-tempo point operator wearing crimson-and-obsidian assault gear.',
  },
  {
    id: 'frost',
    name: 'Frost',
    rarity: 'mythic',
    role: 'Defender',
    abilityId: 'ice_shield',
    abilityName: 'Cryo Barrier',
    abilityDescription: 'Deploys a 40-point defensive energy shield that absorbs damage for 6 seconds.',
    abilityDuration: 6,
    abilityCooldown: 24,
    price: 2100,
    voicePitch: 1.04,
    primaryColor: '#1e3a4c',
    secondaryColor: '#67a5c2',
    accentColor: '#7dd3fc',
    visorColor: '#e0f2fe',
    heavyArmor: true,
    description: 'Arctic defense specialist armored in frosted titanium plates.',
  },
];

export const CHARACTER_MAP: Record<string, CharacterDef> = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

export const WEAPON_SKINS: SkinDef[] = [
  { id: 'ws_default', name: 'Factory Matte', target: 'weapon', rarity: 'common', price: 0, primaryColor: '#2f353d', secondaryColor: '#1f2328', accentColor: '#94a3b8', metalness: 0.45, roughness: 0.55, description: 'Standard matte gunmetal finish.' },
  { id: 'ws_golden_dragon', name: 'Golden Dragon', target: 'weapon', rarity: 'legendary', price: 1400, primaryColor: '#b48324', secondaryColor: '#1a1510', accentColor: '#f59e0b', metalness: 0.9, roughness: 0.2, emissiveColor: '#b45309', emissiveIntensity: 0.25, animatedPattern: 'gold', description: 'Gilded dragon-scale engraving with brushed bronze steel.' },
  { id: 'ws_neon_cyber', name: 'Neon Cyber', target: 'weapon', rarity: 'epic', price: 900, primaryColor: '#121826', secondaryColor: '#1e293b', accentColor: '#22d3ee', metalness: 0.65, roughness: 0.3, emissiveColor: '#06b6d4', emissiveIntensity: 0.45, animatedPattern: 'neon', description: 'Dark carbon alloy traced with pulsing electric cyan channels.' },
  { id: 'ws_ice_crystal', name: 'Ice Crystal', target: 'weapon', rarity: 'epic', price: 850, primaryColor: '#bae6fd', secondaryColor: '#0c4a6e', accentColor: '#e0f2fe', metalness: 0.55, roughness: 0.14, emissiveColor: '#38bdf8', emissiveIntensity: 0.28, animatedPattern: 'ice', description: 'Frosted glacial shell with crisp specular reflections.' },
  { id: 'ws_lava_inferno', name: 'Lava Inferno', target: 'weapon', rarity: 'mythic', price: 1850, primaryColor: '#1c1917', secondaryColor: '#450a0a', accentColor: '#f97316', metalness: 0.5, roughness: 0.4, emissiveColor: '#ea580c', emissiveIntensity: 0.6, animatedPattern: 'lava', description: 'Volcanic basalt finish glowing with molten orange seams.' },
  { id: 'ws_galaxy', name: 'Galaxy', target: 'weapon', rarity: 'mythic', price: 1950, primaryColor: '#17153b', secondaryColor: '#2e236c', accentColor: '#818cf8', metalness: 0.78, roughness: 0.18, emissiveColor: '#6366f1', emissiveIntensity: 0.4, animatedPattern: 'galaxy', description: 'Deep-space nebula lacquer flecked with starlight glint.' },
  { id: 'ws_toxic_green', name: 'Toxic Green', target: 'weapon', rarity: 'rare', price: 550, primaryColor: '#1a2e1f', secondaryColor: '#14532d', accentColor: '#4ade80', metalness: 0.45, roughness: 0.38, emissiveColor: '#22c55e', emissiveIntensity: 0.35, animatedPattern: 'toxic', description: 'Bio-hazard olive steel with luminous emerald rails.' },
  { id: 'ws_shadow_black', name: 'Shadow Black', target: 'weapon', rarity: 'rare', price: 500, primaryColor: '#111317', secondaryColor: '#1e2228', accentColor: '#64748b', metalness: 0.7, roughness: 0.32, description: 'Stealth satin-obsidian coating for zero glare.' },
  { id: 'ws_diamond', name: 'Diamond', target: 'weapon', rarity: 'legendary', price: 1600, primaryColor: '#e2e8f0', secondaryColor: '#94a3b8', accentColor: '#f8fafc', metalness: 0.96, roughness: 0.08, emissiveColor: '#cbd5e1', emissiveIntensity: 0.18, animatedPattern: 'diamond', description: 'Faceted mirror-chrome finish with crystalline sheen.' },
  { id: 'ws_electric_blue', name: 'Electric Blue', target: 'weapon', rarity: 'epic', price: 800, primaryColor: '#0f2744', secondaryColor: '#1d4ed8', accentColor: '#38bdf8', metalness: 0.72, roughness: 0.24, emissiveColor: '#0284c7', emissiveIntensity: 0.35, animatedPattern: 'electric', description: 'Anodized cobalt receiver charged with cyan accents.' },
  { id: 'ws_royal_gold', name: 'Royal Gold', target: 'weapon', rarity: 'legendary', price: 1500, primaryColor: '#d4af37', secondaryColor: '#3b2f10', accentColor: '#fef08a', metalness: 0.95, roughness: 0.16, emissiveColor: '#ca8a04', emissiveIntensity: 0.15, animatedPattern: 'gold', description: 'Pure ceremonial gold plate accented with dark walnut trim.' },
];

export const CHARACTER_SKINS: SkinDef[] = [
  { id: 'cs_military_classic', name: 'Military Classic', target: 'character', rarity: 'common', price: 0, primaryColor: '#3d4c37', secondaryColor: '#293026', accentColor: '#a3a380', metalness: 0.2, roughness: 0.78, description: 'Field-ready olive tactical uniform.' },
  { id: 'cs_cyber_soldier', name: 'Cyber Soldier', target: 'character', rarity: 'epic', price: 1050, primaryColor: '#162133', secondaryColor: '#25354f', accentColor: '#22d3ee', metalness: 0.58, roughness: 0.35, emissiveColor: '#06b6d4', emissiveIntensity: 0.3, animatedPattern: 'neon', description: 'Reinforced smart-armor with blue telemetry strips.' },
  { id: 'cs_arctic_warrior', name: 'Arctic Warrior', target: 'character', rarity: 'rare', price: 650, primaryColor: '#d7e2ec', secondaryColor: '#8fa3b5', accentColor: '#38bdf8', metalness: 0.25, roughness: 0.65, description: 'Alpine white camo built for sub-zero operations.' },
  { id: 'cs_desert_assassin', name: 'Desert Assassin', target: 'character', rarity: 'rare', price: 650, primaryColor: '#a68d65', secondaryColor: '#5c4b33', accentColor: '#f97316', metalness: 0.22, roughness: 0.76, description: 'Sandstone khaki tactical weave suited for arid bases.' },
  { id: 'cs_golden_commander', name: 'Golden Commander', target: 'character', rarity: 'legendary', price: 1650, primaryColor: '#b88b26', secondaryColor: '#1f1b14', accentColor: '#fef08a', metalness: 0.85, roughness: 0.22, emissiveColor: '#b45309', emissiveIntensity: 0.16, animatedPattern: 'gold', description: 'Command-grade black & gilded titanium armor.' },
  { id: 'cs_neon_phantom', name: 'Neon Phantom', target: 'character', rarity: 'epic', price: 1100, primaryColor: '#171526', secondaryColor: '#2a2245', accentColor: '#a855f7', metalness: 0.55, roughness: 0.36, emissiveColor: '#9333ea', emissiveIntensity: 0.35, animatedPattern: 'neon', description: 'Low-light stealth armor with violet edge conduits.' },
  { id: 'cs_legendary_dragon', name: 'Legendary Dragon', target: 'character', rarity: 'mythic', price: 2200, primaryColor: '#450a0a', secondaryColor: '#1c1917', accentColor: '#f59e0b', metalness: 0.75, roughness: 0.28, emissiveColor: '#ea580c', emissiveIntensity: 0.35, animatedPattern: 'lava', description: 'Scaled obsidian-and-ember plate forged for champions.' },
  { id: 'cs_dark_knight', name: 'Dark Knight', target: 'character', rarity: 'legendary', price: 1550, primaryColor: '#13161c', secondaryColor: '#252a34', accentColor: '#c5cdd6', metalness: 0.78, roughness: 0.26, description: 'Brushed graphite heavy plating with silver helm trim.' },
];

export const ALL_SKINS: SkinDef[] = [...WEAPON_SKINS, ...CHARACTER_SKINS];
export const SKIN_MAP: Record<string, SkinDef> = Object.fromEntries(ALL_SKINS.map((s) => [s.id, s]));

export const GAME_MODES: GameModeDef[] = [
  {
    id: 'tdm',
    name: 'Team Deathmatch',
    shortName: 'TDM',
    description: 'Alpha vs Bravo. First team to reach the elimination target wins.',
    scoreLimit: 30,
    timeLimitSec: 300,
    teamBased: true,
    maxPlayers: 12,
    minPlayers: 2,
  },
  {
    id: 'ffa',
    name: 'Free For All',
    shortName: 'FFA',
    description: 'Every operator for themselves. Highest elimination count takes victory.',
    scoreLimit: 20,
    timeLimitSec: 270,
    teamBased: false,
    maxPlayers: 12,
    minPlayers: 2,
  },
  {
    id: 'sniper_arena',
    name: 'Sniper Arena',
    shortName: 'Sniper',
    description: 'Long-range precision duel using bolt-action & semi-auto sniper rifles only.',
    scoreLimit: 18,
    timeLimitSec: 270,
    teamBased: false,
    maxPlayers: 12,
    minPlayers: 2,
  },
  {
    id: 'gun_game',
    name: 'Gun Game',
    shortName: 'Gun Game',
    description: 'Every elimination upgrades your weapon through a 12-tier arsenal.',
    scoreLimit: 12,
    timeLimitSec: 300,
    teamBased: false,
    maxPlayers: 12,
    minPlayers: 2,
  },
  {
    id: 'survival',
    name: 'Survival Waves',
    shortName: 'Survival',
    description: 'Co-op or solo combat against escalating waves of tactical AI drones & troopers.',
    scoreLimit: 100,
    timeLimitSec: 600,
    teamBased: false,
    maxPlayers: 6,
    minPlayers: 1,
  },
  {
    id: 'private',
    name: 'Private Match',
    shortName: 'Private',
    description: 'Host a 6-character code room for friends across Android, iPhone, and Desktop.',
    scoreLimit: 20,
    timeLimitSec: 300,
    teamBased: true,
    maxPlayers: 12,
    minPlayers: 2,
  },
];

export const GAME_MODE_MAP: Record<GameModeId, GameModeDef> = Object.fromEntries(
  GAME_MODES.map((m) => [m.id, m])
) as Record<GameModeId, GameModeDef>;

function mirroredArena(
  halfSize: number,
  extra: MapBlock[],
  palette: { wall: string; bunker: string; crate: string; vehicle: string; tower: string; platform: string }
): MapBlock[] {
  const blocks: MapBlock[] = [...extra];
  // Outer tactical perimeter walls (visual detail handled outdoors by natural terrain beyond fence)
  blocks.push(
    { x: 0, y: 0, z: -halfSize, w: halfSize * 2, h: 3.4, d: 1.4, kind: 'wall', color: palette.wall },
    { x: 0, y: 0, z: halfSize, w: halfSize * 2, h: 3.4, d: 1.4, kind: 'wall', color: palette.wall },
    { x: -halfSize, y: 0, z: 0, w: 1.4, h: 3.4, d: halfSize * 2, kind: 'wall', color: palette.wall },
    { x: halfSize, y: 0, z: 0, w: 1.4, h: 3.4, d: halfSize * 2, kind: 'wall', color: palette.wall },
    // Symmetric cover bunkers
    { x: -16, y: 0, z: -12, w: 7, h: 3.2, d: 4, kind: 'bunker', color: palette.bunker },
    { x: 16, y: 0, z: 12, w: 7, h: 3.2, d: 4, kind: 'bunker', color: palette.bunker },
    { x: 16, y: 0, z: -12, w: 4, h: 2.2, d: 7, kind: 'vehicle', color: palette.vehicle },
    { x: -16, y: 0, z: 12, w: 4, h: 2.2, d: 7, kind: 'vehicle', color: palette.vehicle },
    // Central landmark cover with flanks
    { x: 0, y: 0, z: 0, w: 6, h: 1.5, d: 6, kind: 'platform', color: palette.platform, walkable: true },
    { x: -6, y: 0, z: 0, w: 1.6, h: 2.4, d: 4.5, kind: 'crate', color: palette.crate },
    { x: 6, y: 0, z: 0, w: 1.6, h: 2.4, d: 4.5, kind: 'crate', color: palette.crate },
    // Spawn protection walls
    { x: 0, y: 0, z: -26, w: 11, h: 2.6, d: 1.6, kind: 'wall', color: palette.wall },
    { x: 0, y: 0, z: 26, w: 11, h: 2.6, d: 1.6, kind: 'wall', color: palette.wall },
    // Corner watchtowers / pillars
    { x: -25, y: 0, z: -24, w: 3.4, h: 6.5, d: 3.4, kind: 'tower', color: palette.tower },
    { x: 25, y: 0, z: 24, w: 3.4, h: 6.5, d: 3.4, kind: 'tower', color: palette.tower },
    { x: 25, y: 0, z: -24, w: 3.4, h: 5.5, d: 3.4, kind: 'pillar', color: palette.bunker },
    { x: -25, y: 0, z: 24, w: 3.4, h: 5.5, d: 3.4, kind: 'pillar', color: palette.bunker },
  );
  return blocks;
}

const STANDARD_TEAM_A: Vec3[] = [
  { x: -8, y: 0, z: -31 },
  { x: 0, y: 0, z: -32 },
  { x: 8, y: 0, z: -31 },
  { x: -16, y: 0, z: -29 },
  { x: 16, y: 0, z: -29 },
  { x: -4, y: 0, z: -33 },
];

const STANDARD_TEAM_B: Vec3[] = [
  { x: -8, y: 0, z: 31 },
  { x: 0, y: 0, z: 32 },
  { x: 8, y: 0, z: 31 },
  { x: -16, y: 0, z: 29 },
  { x: 16, y: 0, z: 29 },
  { x: 4, y: 0, z: 33 },
];

const STANDARD_FFA: Vec3[] = [
  { x: -28, y: 0, z: -18 },
  { x: 28, y: 0, z: 18 },
  { x: 28, y: 0, z: -18 },
  { x: -28, y: 0, z: 18 },
  { x: 0, y: 0, z: -31 },
  { x: 0, y: 0, z: 31 },
  { x: -22, y: 0, z: 0 },
  { x: 22, y: 0, z: 0 },
  { x: -10, y: 0, z: -20 },
  { x: 10, y: 0, z: 20 },
  { x: 10, y: 0, z: -20 },
  { x: -10, y: 0, z: 20 },
];

export const MAPS: MapDef[] = [
  {
    id: 'desert_strike',
    name: 'Desert Strike',
    tagline: 'Arid military outpost surrounded by sun-bleached dunes and watchtowers.',
    imageUrl: '/src/assets/images/map_desert_strike_1798607774327.jpg',
    halfSize: 38,
    skyColor: '#c7a274',
    fogColor: '#c9a374',
    fogDensity: 0.011,
    groundColor: '#b99666',
    groundAccent: '#8e6e48',
    ambientSky: '#ffe3b3',
    ambientGround: '#6b4f32',
    sunColor: '#ffe7be',
    sunIntensity: 2.3,
    sunPos: { x: 45, y: 60, z: 25 },
    accentLight: '#f97316',
    particleType: 'dust',
    teamASpawns: STANDARD_TEAM_A,
    teamBSpawns: STANDARD_TEAM_B,
    ffaSpawns: STANDARD_FFA,
    blocks: mirroredArena(
      38,
      [
        { x: -11, y: 0, z: -18, w: 3.2, h: 1.5, d: 2.2, kind: 'crate', color: '#8f7248' },
        { x: 11, y: 0, z: 18, w: 3.2, h: 1.5, d: 2.2, kind: 'crate', color: '#8f7248' },
        { x: -24, y: 0, z: 0, w: 2.6, h: 2.0, d: 8, kind: 'wall', color: '#9c8360' },
        { x: 24, y: 0, z: 0, w: 2.6, h: 2.0, d: 8, kind: 'wall', color: '#9c8360' },
      ],
      { wall: '#8f7c60', bunker: '#a29276', crate: '#6e5c3e', vehicle: '#48503c', tower: '#756651', platform: '#8f826a' }
    ),
  },
  {
    id: 'frozen_frontier',
    name: 'Frozen Frontier',
    tagline: 'Blizzard-swept arctic research compound with icy lanes and radar bunkers.',
    imageUrl: '/src/assets/images/map_frozen_frontier_1798607776724.jpg',
    halfSize: 38,
    skyColor: '#4c6582',
    fogColor: '#56728f',
    fogDensity: 0.014,
    groundColor: '#cad8e6',
    groundAccent: '#829bb5',
    ambientSky: '#b7d7f7',
    ambientGround: '#3d5166',
    sunColor: '#e2f1ff',
    sunIntensity: 2.0,
    sunPos: { x: -40, y: 55, z: 35 },
    accentLight: '#38bdf8',
    particleType: 'snow',
    teamASpawns: STANDARD_TEAM_A,
    teamBSpawns: STANDARD_TEAM_B,
    ffaSpawns: STANDARD_FFA,
    blocks: mirroredArena(
      38,
      [
        { x: 0, y: 0, z: -13, w: 8, h: 1.6, d: 2, kind: 'crate', color: '#5c7c99' },
        { x: 0, y: 0, z: 13, w: 8, h: 1.6, d: 2, kind: 'crate', color: '#5c7c99' },
        { x: -24, y: 0, z: -1, w: 3.5, h: 2.6, d: 6, kind: 'bunker', color: '#6b7e91' },
        { x: 24, y: 0, z: 1, w: 3.5, h: 2.6, d: 6, kind: 'bunker', color: '#6b7e91' },
      ],
      { wall: '#667a8e', bunker: '#4f6275', crate: '#3d5369', vehicle: '#485a6a', tower: '#374859', platform: '#8ca4ba' }
    ),
  },
  {
    id: 'neon_city',
    name: 'Neon City',
    tagline: 'Rain-slick futuristic rooftops illuminated by electric blue and orange light strips.',
    imageUrl: '/src/assets/images/map_neon_city_1798607776765.jpg',
    halfSize: 38,
    skyColor: '#0e1624',
    fogColor: '#131f33',
    fogDensity: 0.015,
    groundColor: '#1a202c',
    groundAccent: '#253245',
    ambientSky: '#3b82f6',
    ambientGround: '#1a1a2e',
    sunColor: '#93c5fd',
    sunIntensity: 1.6,
    sunPos: { x: 35, y: 65, z: -30 },
    accentLight: '#22a7f0',
    particleType: 'rain',
    teamASpawns: STANDARD_TEAM_A,
    teamBSpawns: STANDARD_TEAM_B,
    ffaSpawns: STANDARD_FFA,
    blocks: mirroredArena(
      38,
      [
        { x: -12, y: 0, z: -20, w: 5, h: 1.8, d: 2.2, kind: 'crate', color: '#1e293b' },
        { x: 12, y: 0, z: 20, w: 5, h: 1.8, d: 2.2, kind: 'crate', color: '#1e293b' },
        { x: 0, y: 0, z: -15, w: 2.8, h: 4.5, d: 2.8, kind: 'pillar', color: '#172030' },
        { x: 0, y: 0, z: 15, w: 2.8, h: 4.5, d: 2.8, kind: 'pillar', color: '#172030' },
      ],
      { wall: '#1b2434', bunker: '#222d40', crate: '#2d3b52', vehicle: '#1a2230', tower: '#101826', platform: '#2a3950' }
    ),
  },
  {
    id: 'jungle_warfare',
    name: 'Jungle Warfare',
    tagline: 'Dense tropical camp with wooden bridges, mossy stone cover, and canopy light.',
    imageUrl: '/src/assets/images/map_jungle_warfare_1798607774909.jpg',
    halfSize: 38,
    skyColor: '#486655',
    fogColor: '#4a6856',
    fogDensity: 0.015,
    groundColor: '#3f5233',
    groundAccent: '#5d4a34',
    ambientSky: '#b6dbbd',
    ambientGround: '#2f3825',
    sunColor: '#f8efd4',
    sunIntensity: 2.1,
    sunPos: { x: 30, y: 70, z: 40 },
    accentLight: '#4ade80',
    particleType: 'spores',
    teamASpawns: STANDARD_TEAM_A,
    teamBSpawns: STANDARD_TEAM_B,
    ffaSpawns: STANDARD_FFA,
    blocks: mirroredArena(
      38,
      [
        { x: -12, y: 0, z: 0, w: 4, h: 1.2, d: 9, kind: 'bridge', color: '#6b4e31', walkable: true },
        { x: 12, y: 0, z: 0, w: 4, h: 1.2, d: 9, kind: 'bridge', color: '#6b4e31', walkable: true },
        { x: 0, y: 0, z: -17, w: 7, h: 2.4, d: 2.4, kind: 'crate', color: '#586344' },
        { x: 0, y: 0, z: 17, w: 7, h: 2.4, d: 2.4, kind: 'crate', color: '#586344' },
      ],
      { wall: '#4d5742', bunker: '#595f4a', crate: '#6b5336', vehicle: '#3d4c35', tower: '#5a442d', platform: '#6a7054' }
    ),
  },
  {
    id: 'abandoned_factory',
    name: 'Abandoned Factory',
    tagline: 'Industrial shipping yard, concrete pillars, steel platforms, and amber skylights.',
    imageUrl: '/src/assets/images/map_abandoned_factory_1798607777293.jpg',
    halfSize: 38,
    skyColor: '#363b42',
    fogColor: '#3a3f46',
    fogDensity: 0.013,
    groundColor: '#3c4045',
    groundAccent: '#524b42',
    ambientSky: '#cbd5e1',
    ambientGround: '#27292e',
    sunColor: '#fbd38d',
    sunIntensity: 2.0,
    sunPos: { x: -30, y: 55, z: -20 },
    accentLight: '#f59e0b',
    particleType: 'sparks',
    teamASpawns: STANDARD_TEAM_A,
    teamBSpawns: STANDARD_TEAM_B,
    ffaSpawns: STANDARD_FFA,
    blocks: mirroredArena(
      38,
      [
        { x: -13, y: 0, z: -1, w: 2.6, h: 2.8, d: 7, kind: 'crate', color: '#7c3f2c' },
        { x: 13, y: 0, z: 1, w: 2.6, h: 2.8, d: 7, kind: 'crate', color: '#335263' },
        { x: -9, y: 0, z: -18, w: 2.4, h: 6, d: 2.4, kind: 'pillar', color: '#4d5157' },
        { x: 9, y: 0, z: 18, w: 2.4, h: 6, d: 2.4, kind: 'pillar', color: '#4d5157' },
      ],
      { wall: '#4d5158', bunker: '#57524c', crate: '#75412b', vehicle: '#434b52', tower: '#3a3e44', platform: '#5a5f66' }
    ),
  },
  {
    id: 'space_station',
    name: 'Space Station',
    tagline: 'Orbital metallic defense deck with panoramic star viewports and energy conduits.',
    imageUrl: '/src/assets/images/map_space_station_1798607775947.jpg',
    halfSize: 38,
    skyColor: '#070b14',
    fogColor: '#0b1324',
    fogDensity: 0.011,
    groundColor: '#252c38',
    groundAccent: '#364357',
    ambientSky: '#7dd3fc',
    ambientGround: '#111827',
    sunColor: '#e0f2fe',
    sunIntensity: 2.2,
    sunPos: { x: 40, y: 45, z: 40 },
    accentLight: '#22a7f0',
    particleType: 'stars',
    teamASpawns: STANDARD_TEAM_A,
    teamBSpawns: STANDARD_TEAM_B,
    ffaSpawns: STANDARD_FFA,
    blocks: mirroredArena(
      38,
      [
        { x: -10, y: 0, z: -16, w: 4.5, h: 2.2, d: 1.8, kind: 'crate', color: '#334155' },
        { x: 10, y: 0, z: 16, w: 4.5, h: 2.2, d: 1.8, kind: 'crate', color: '#334155' },
        { x: 0, y: 0, z: -11, w: 3.2, h: 3.2, d: 3.2, kind: 'pillar', color: '#475569' },
        { x: 0, y: 0, z: 11, w: 3.2, h: 3.2, d: 3.2, kind: 'pillar', color: '#475569' },
      ],
      { wall: '#334155', bunker: '#3d4c63', crate: '#475569', vehicle: '#2c3747', tower: '#1e293b', platform: '#4f627a' }
    ),
  },
];

export const MAP_REGISTRY: Record<MapId, MapDef> = Object.fromEntries(MAPS.map((m) => [m.id, m])) as Record<MapId, MapDef>;

export const MISSIONS: MissionDef[] = [
  { id: 'd_kills_10', title: 'First Contact', description: 'Score 10 eliminations in any mode.', period: 'daily', metric: 'kills', goal: 10, coinReward: 250, xpReward: 200 },
  { id: 'd_match_2', title: 'Active Duty', description: 'Complete 2 matches today.', period: 'daily', metric: 'matches', goal: 2, coinReward: 200, xpReward: 180 },
  { id: 'd_wave_3', title: 'Hold The Line', description: 'Survive 3 waves in Survival mode.', period: 'daily', metric: 'survival_waves', goal: 3, coinReward: 300, xpReward: 250 },
  { id: 'w_kills_60', title: 'Shadow Sweep', description: 'Score 60 total eliminations this week.', period: 'weekly', metric: 'kills', goal: 60, coinReward: 950, xpReward: 700 },
  { id: 'w_wins_5', title: 'Match Commander', description: 'Win 5 matches in any mode.', period: 'weekly', metric: 'wins', goal: 5, coinReward: 1100, xpReward: 850 },
  { id: 'w_upgrade_2', title: 'Armorer', description: 'Upgrade any weapon 2 times.', period: 'weekly', metric: 'upgrades', goal: 2, coinReward: 600, xpReward: 400 },
  { id: 'a_kills_250', title: 'Veteran Striker', description: 'Reach 250 career eliminations.', period: 'achievement', metric: 'kills', goal: 250, coinReward: 1800, xpReward: 1200 },
  { id: 'a_assists_25', title: 'Team Player', description: 'Record 25 career assists.', period: 'achievement', metric: 'assists', goal: 25, coinReward: 700, xpReward: 500 },
  { id: 'a_wave_10', title: 'Unbreakable', description: 'Clear 10 total Survival waves.', period: 'achievement', metric: 'survival_waves', goal: 10, coinReward: 1200, xpReward: 900 },
];

export const DAILY_REWARDS: DailyRewardDef[] = [
  { day: 1, label: '250 Coins', coins: 250, xp: 100 },
  { day: 2, label: '350 Coins', coins: 350, xp: 140 },
  { day: 3, label: '450 Coins', coins: 450, xp: 180 },
  { day: 4, label: '600 Coins', coins: 600, xp: 220 },
  { day: 5, label: 'Shadow Black Skin', coins: 300, xp: 260, skinId: 'ws_shadow_black' },
  { day: 6, label: '850 Coins', coins: 850, xp: 320 },
  { day: 7, label: '1,400 Coins + Bonus XP', coins: 1400, xp: 600 },
];

export const BATTLE_PASS_TIERS: BattlePassTier[] = Array.from({ length: 50 }, (_, idx) => {
  const level = idx + 1;
  const xpRequired = level * 450;
  if (level === 5) return { level, xpRequired, rewardType: 'weapon_skin', rewardId: 'ws_toxic_green', label: 'Toxic Green Skin' };
  if (level === 10) return { level, xpRequired, rewardType: 'character_skin', rewardId: 'cs_desert_assassin', label: 'Desert Assassin' };
  if (level === 15) return { level, xpRequired, rewardType: 'weapon_skin', rewardId: 'ws_electric_blue', label: 'Electric Blue Skin' };
  if (level === 20) return { level, xpRequired, rewardType: 'character', rewardId: 'shadow_viper', label: 'Operator: Shadow Viper' };
  if (level === 25) return { level, xpRequired, rewardType: 'weapon_skin', rewardId: 'ws_ice_crystal', label: 'Ice Crystal Skin' };
  if (level === 30) return { level, xpRequired, rewardType: 'character_skin', rewardId: 'cs_arctic_warrior', label: 'Arctic Warrior' };
  if (level === 35) return { level, xpRequired, rewardType: 'weapon_skin', rewardId: 'ws_neon_cyber', label: 'Neon Cyber Skin' };
  if (level === 40) return { level, xpRequired, rewardType: 'character_skin', rewardId: 'cs_neon_phantom', label: 'Neon Phantom' };
  if (level === 45) return { level, xpRequired, rewardType: 'weapon_skin', rewardId: 'ws_golden_dragon', label: 'Golden Dragon Skin' };
  if (level === 50) return { level, xpRequired, rewardType: 'character_skin', rewardId: 'cs_legendary_dragon', label: 'Legendary Dragon' };
  if (level % 3 === 0) return { level, xpRequired, rewardType: 'xp_boost', rewardId: `xp_${level}`, label: '+300 XP Bonus', amount: 300 };
  if (level % 7 === 0) return { level, xpRequired, rewardType: 'emote', rewardId: `emote_${level}`, label: level % 14 === 0 ? 'Emote: Tactical Salute' : 'Emote: Victory Fist' };
  const coins = 120 + level * 15;
  return { level, xpRequired, rewardType: 'coins', rewardId: `coins_${level}`, label: `${coins} Coins`, amount: coins };
});

export function getRankForLevel(level: number): { name: string; color: string; division: string } {
  if (level >= 45) return { name: 'Shadow Commander', color: '#f97316', division: 'Tier VI' };
  if (level >= 35) return { name: 'Grand Marshal', color: '#fbbf24', division: 'Tier V' };
  if (level >= 25) return { name: 'Vanguard Elite', color: '#a78bfa', division: 'Tier IV' };
  if (level >= 15) return { name: 'Strike Captain', color: '#38bdf8', division: 'Tier III' };
  if (level >= 7) return { name: 'Tactical Sergeant', color: '#4ade80', division: 'Tier II' };
  return { name: 'Field Recruit', color: '#94a3b8', division: 'Tier I' };
}

export function getXpForNextLevel(level: number): number {
  return 400 + (level - 1) * 220;
}

export const CURRENT_SEASON = 'Season 01: Obsidian Horizon';

export type LanguageCode = 'en' | 'es' | 'hi' | 'fr';

export const UI_LABELS: Record<LanguageCode, Record<string, string>> = {
  en: {
    play: 'Play',
    multiplayer: 'Multiplayer',
    arena: 'Battle Arena',
    loadout: 'Loadout',
    weaponShop: 'Weapon Shop',
    characterShop: 'Characters',
    skins: 'Skins',
    missions: 'Missions',
    daily: 'Daily Rewards',
    battlePass: 'Battle Pass',
    settings: 'Settings',
    profile: 'Profile',
    autoFireOn: 'Auto-Fire Always On',
    startMatch: 'Start Match',
    leaveRoom: 'Leave Room',
    ready: 'Ready',
  },
  es: {
    play: 'Jugar',
    multiplayer: 'Multijugador',
    arena: 'Arena',
    loadout: 'Equipamiento',
    weaponShop: 'Armas',
    characterShop: 'Operadores',
    skins: 'Aspectos',
    missions: 'Misiones',
    daily: 'Recompensas',
    battlePass: 'Pase de Batalla',
    settings: 'Ajustes',
    profile: 'Perfil',
    autoFireOn: 'Disparo Auto Activo',
    startMatch: 'Iniciar Partida',
    leaveRoom: 'Salir',
    ready: 'Listo',
  },
  hi: {
    play: 'खेलें',
    multiplayer: 'मल्टीप्लेयर',
    arena: 'बैटल एरिना',
    loadout: 'लोडआउट',
    weaponShop: 'हथियार',
    characterShop: 'कैरेक्टर',
    skins: 'स्किन्स',
    missions: 'मिशन',
    daily: 'दैनिक इनाम',
    battlePass: 'बैटल पास',
    settings: 'सेटिंग्स',
    profile: 'प्रोफ़ाइल',
    autoFireOn: 'ऑटो-फायर हमेशा चालू',
    startMatch: 'मैच शुरू करें',
    leaveRoom: 'रूम छोड़ें',
    ready: 'तैयार',
  },
  fr: {
    play: 'Jouer',
    multiplayer: 'Multijoueur',
    arena: 'Arène',
    loadout: 'Équipement',
    weaponShop: 'Armes',
    characterShop: 'Opérateurs',
    skins: 'Skins',
    missions: 'Missions',
    daily: 'Récompenses',
    battlePass: 'Passe',
    settings: 'Paramètres',
    profile: 'Profil',
    autoFireOn: 'Tir Auto Actif',
    startMatch: 'Lancer',
    leaveRoom: 'Quitter',
    ready: 'Prêt',
  },
};
