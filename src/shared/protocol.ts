import type { GameModeId, MapId, Vec3 } from './catalog.ts';

export type Team = 'alpha' | 'bravo' | 'ffa';

export interface PlayerProfile {
  id: string;
  username: string;
  hasPassword: boolean;
  level: number;
  xp: number;
  coins: number;
  battlePassXp: number;
  battlePassClaimed: number[];
  ownedWeapons: string[];
  weaponLevels: Record<string, number>;
  ownedCharacters: string[];
  ownedSkins: string[];
  equippedPrimary: string;
  equippedSecondary: string;
  equippedCharacter: string;
  equippedWeaponSkin: string;
  equippedCharacterSkin: string;
  stats: {
    kills: number;
    deaths: number;
    assists: number;
    wins: number;
    matches: number;
    survivalWaves: number;
    headshots: number;
    grenadeKills: number;
    upgrades: number;
    bestWave: number;
  };
  claimedMissions: string[];
  dailyStreak: number;
  lastDailyClaimDate: string | null;
  matchHistory: MatchHistoryEntry[];
  createdAt: string;
}

export interface MatchHistoryEntry {
  id: string;
  mode: GameModeId;
  mapId: MapId;
  result: 'victory' | 'defeat' | 'draw';
  kills: number;
  deaths: number;
  assists: number;
  coinsEarned: number;
  xpEarned: number;
  playedAt: string;
}

export interface LobbyPlayer {
  id: string;
  username: string;
  level: number;
  team: Team;
  ready: boolean;
  isHost: boolean;
  characterId: string;
  characterSkinId: string;
  weaponId: string;
  weaponSkinId: string;
  device: 'mobile' | 'desktop';
}

export interface RoomInfo {
  code: string;
  hostId: string;
  mode: GameModeId;
  mapId: MapId;
  scoreLimit: number;
  timeLimitSec: number;
  status: 'lobby' | 'playing' | 'ended';
  isPrivate: boolean;
  maxPlayers: number;
  players: LobbyPlayer[];
}

export interface EntitySnapshot {
  id: string;
  username: string;
  isAI: boolean;
  team: Team;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  spawnProtect: number; // seconds left
  crouching: boolean;
  sliding: boolean;
  sprinting: boolean;
  weaponId: string;
  weaponSkinId: string;
  weaponLevel: number;
  characterId: string;
  characterSkinId: string;
  ammo: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  abilityActive: string | null;
  abilityRemaining: number;
  abilityCooldown: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  damageDealt: number;
  gunGameTier: number;
}

export interface GrenadeSnapshot {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
}

export interface KillFeedItem {
  id: string;
  killerName: string;
  victimName: string;
  weaponName: string;
  isHeadshot: boolean;
  isGrenade: boolean;
  killerTeam: Team;
  victimTeam: Team;
  timestamp: number;
}

export interface MatchRewardSummary {
  coinsEarned: number;
  xpEarned: number;
  bpXpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  result: 'victory' | 'defeat' | 'draw';
}

export interface MatchStateSnapshot {
  roomCode: string;
  mode: GameModeId;
  mapId: MapId;
  status: 'playing' | 'ended';
  timeLeft: number;
  scoreLimit: number;
  scores: { alpha: number; bravo: number };
  wave: number;
  enemiesRemaining: number;
  entities: EntitySnapshot[];
  grenades: GrenadeSnapshot[];
  killFeed: KillFeedItem[];
  winnerTeam?: Team | 'draw';
  winnerId?: string;
  winnerName?: string;
  reconActiveForTeams: string[]; // playerIds whose recon scan is active
}

export interface ShotEvent {
  shooterId: string;
  targetId?: string;
  weaponId: string;
  from: Vec3;
  to: Vec3;
  hit: boolean;
  damage?: number;
  headshot?: boolean;
  timestamp: number;
}

export interface ExplosionEvent {
  x: number;
  y: number;
  z: number;
  radius: number;
  timestamp: number;
}

// WebSocket Client -> Server messages
export type ClientMessage =
  | { type: 'auth'; token: string; device: 'mobile' | 'desktop' }
  | { type: 'create_room'; mode: GameModeId; mapId: MapId; isPrivate: boolean; scoreLimit?: number }
  | { type: 'join_room'; code: string }
  | { type: 'quick_match'; mode: GameModeId; mapId: MapId }
  | { type: 'leave_room' }
  | { type: 'toggle_ready'; ready?: boolean }
  | { type: 'switch_team'; team: Team }
  | { type: 'update_room'; mode?: GameModeId; mapId?: MapId; scoreLimit?: number; maxPlayers?: number }
  | { type: 'kick_player'; targetId: string }
  | { type: 'start_match' }
  | {
      type: 'input';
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
    }
  | {
      type: 'fire';
      targetId: string;
      aimYaw: number;
      aimPitch: number;
      weaponId: string;
      headshotHint?: boolean;
    }
  | { type: 'reload'; weaponId: string }
  | { type: 'switch_weapon'; weaponId: string }
  | { type: 'throw_grenade'; origin: Vec3; dir: Vec3 }
  | { type: 'use_ability' }
  | { type: 'ping'; t: number };

// WebSocket Server -> Client messages
export type ServerMessage =
  | { type: 'auth_ok'; playerId: string; profile: PlayerProfile }
  | { type: 'error'; message: string }
  | { type: 'room_update'; room: RoomInfo | null }
  | { type: 'match_start'; room: RoomInfo; state: MatchStateSnapshot }
  | { type: 'state'; state: MatchStateSnapshot }
  | { type: 'shot'; shot: ShotEvent }
  | { type: 'hit_confirm'; targetId: string; damage: number; killed: boolean; headshot: boolean }
  | { type: 'damaged'; attackerId: string; damage: number; hp: number; shield: number }
  | { type: 'explosion'; explosion: ExplosionEvent }
  | { type: 'match_end'; state: MatchStateSnapshot; reward: MatchRewardSummary; profile: PlayerProfile }
  | { type: 'profile_update'; profile: PlayerProfile }
  | { type: 'pong'; t: number };

export interface LeaderboardEntry {
  username: string;
  level: number;
  kills: number;
  wins: number;
  kd: number;
  bestWave: number;
}
