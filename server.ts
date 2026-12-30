import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BATTLE_PASS_TIERS,
  CHARACTER_MAP,
  DAILY_REWARDS,
  GAME_MODE_MAP,
  GUN_GAME_ORDER,
  MAP_REGISTRY,
  MISSIONS,
  SKIN_MAP,
  WEAPON_MAP,
  getEffectiveWeaponStats,
  getWeaponUpgradeCost,
  getXpForNextLevel,
  type GameModeId,
  type MapDef,
  type MapId,
  type Vec3,
} from './src/shared/catalog.ts';
import {
  PLAYER_CROUCH_EYE_HEIGHT,
  PLAYER_EYE_HEIGHT,
  distance3,
  getGroundHeightAt,
  hasLineOfSight,
  resolveHorizontalCollision,
} from './src/shared/physics.ts';
import type {
  ClientMessage,
  EntitySnapshot,
  GrenadeSnapshot,
  KillFeedItem,
  LeaderboardEntry,
  LobbyPlayer,
  MatchHistoryEntry,
  MatchRewardSummary,
  MatchStateSnapshot,
  PlayerProfile,
  RoomInfo,
  ServerMessage,
  Team,
} from './src/shared/protocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ALLOWED_ORIGIN = (process.env.ALLOWED_ORIGIN || '').trim();
const SESSION_COOKIE_NAME = 'oss_session';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// ---------------------------------------------------------------------------
// Persistent Server-Side Player Store
// ---------------------------------------------------------------------------

interface StoredPlayer extends PlayerProfile {
  passwordHash?: string;
  passwordSalt?: string;
}

interface StoreData {
  players: Record<string, StoredPlayer>;
  usernames: Record<string, string>; // lowercase username -> playerId
}

let store: StoreData = { players: {}, usernames: {} };

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore() {
  try {
    ensureDataDir();
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreData;
      if (parsed && typeof parsed.players === 'object' && typeof parsed.usernames === 'object') {
        store = parsed;
      }
    }
  } catch (err) {
    console.error('[Store] Failed to load store, starting fresh:', err);
  }
}

let savePending = false;
let saveTimer: NodeJS.Timeout | null = null;

function flushStore() {
  try {
    ensureDataDir();
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
    savePending = false;
  } catch (err) {
    console.error('[Store] Failed to persist store:', err);
  }
}

function scheduleSave(immediate = false) {
  if (immediate) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    flushStore();
    return;
  }
  savePending = true;
  if (!saveTimer) {
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (savePending) flushStore();
    }, 300);
  }
}

function sanitizeProfile(p: StoredPlayer): PlayerProfile {
  const { passwordHash: _ph, passwordSalt: _ps, ...publicProfile } = p;
  void _ph;
  void _ps;
  return {
    ...publicProfile,
    ownedWeapons: [...publicProfile.ownedWeapons],
    weaponLevels: { ...publicProfile.weaponLevels },
    ownedCharacters: [...publicProfile.ownedCharacters],
    ownedSkins: [...publicProfile.ownedSkins],
    stats: { ...publicProfile.stats },
    claimedMissions: [...publicProfile.claimedMissions],
    battlePassClaimed: [...publicProfile.battlePassClaimed],
    matchHistory: [...publicProfile.matchHistory],
  };
}

function createDefaultPlayer(username: string, password?: string): StoredPlayer {
  const id = `op_${crypto.randomBytes(8).toString('hex')}`;
  let passwordHash: string | undefined;
  let passwordSalt: string | undefined;
  if (password && password.length > 0) {
    passwordSalt = crypto.randomBytes(16).toString('hex');
    passwordHash = crypto.scryptSync(password, passwordSalt, 64).toString('hex');
  }
  const player: StoredPlayer = {
    id,
    username,
    hasPassword: Boolean(passwordHash),
    passwordHash,
    passwordSalt,
    level: 1,
    xp: 0,
    coins: 1200, // Starter allocation so players can explore the shop immediately
    battlePassXp: 0,
    battlePassClaimed: [],
    ownedWeapons: ['viper_ar', 'shadow_pistol'],
    weaponLevels: { viper_ar: 1, shadow_pistol: 1 },
    ownedCharacters: ['ghost_reaper'],
    ownedSkins: ['ws_default', 'cs_military_classic'],
    equippedPrimary: 'viper_ar',
    equippedSecondary: 'shadow_pistol',
    equippedCharacter: 'ghost_reaper',
    equippedWeaponSkin: 'ws_default',
    equippedCharacterSkin: 'cs_military_classic',
    stats: {
      kills: 0,
      deaths: 0,
      assists: 0,
      wins: 0,
      matches: 0,
      survivalWaves: 0,
      headshots: 0,
      grenadeKills: 0,
      upgrades: 0,
      bestWave: 0,
    },
    claimedMissions: [],
    dailyStreak: 0,
    lastDailyClaimDate: null,
    matchHistory: [],
    createdAt: new Date().toISOString(),
  };
  store.players[id] = player;
  store.usernames[username.toLowerCase()] = id;
  scheduleSave(true);
  return player;
}

function verifyPassword(player: StoredPlayer, password: string): boolean {
  if (!player.passwordHash || !player.passwordSalt) return false;
  const derived = crypto.scryptSync(password, player.passwordSalt, 64);
  const stored = Buffer.from(player.passwordHash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

// ---------------------------------------------------------------------------
// Signed Session Tokens (HMAC-SHA256)
// ---------------------------------------------------------------------------

function signToken(playerId: string): string {
  const payload = Buffer.from(JSON.stringify({ pid: playerId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined | null): string | null {
  if (!token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { pid?: string };
    if (parsed.pid && store.players[parsed.pid]) return parsed.pid;
  } catch {
    return null;
  }
  return null;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function setSessionCookie(res: Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${60 * 60 * 24 * 30}`
  );
}

function extractAuthPlayerId(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const pid = verifyToken(authHeader.slice(7).trim());
    if (pid) return pid;
  }
  const cookies = parseCookies(req.headers.cookie);
  return verifyToken(cookies[SESSION_COOKIE_NAME]);
}

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9_\- ]/g, '').slice(0, 18).trim();
}

// ---------------------------------------------------------------------------
// Rate Limiting (simple sliding-window in-memory)
// ---------------------------------------------------------------------------

const ipHits = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxPerMin = 120) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const now = Date.now();
    const entry = ipHits.get(ip);
    if (!entry || now > entry.resetAt) {
      ipHits.set(ip, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    entry.count++;
    if (entry.count > maxPerMin) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Real-Time Authoritative Multiplayer Engine
// ---------------------------------------------------------------------------

interface ServerEntity {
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
  respawnTimer: number;
  spawnProtect: number;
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
  reloadTimer: number;
  reloadDuration: number;
  lastShotAt: number;
  lastInputAt: number;
  lastMoveCheckAt: number;
  grenadesLeft: number;
  lastGrenadeAt: number;
  abilityActive: string | null;
  abilityRemaining: number;
  abilityCooldown: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  damageDealt: number;
  gunGameTier: number;
  damageHistory: Map<string, number>; // attackerId -> timestamp
  aiNextShootAt?: number;
  aiMoveTarget?: Vec3;
  aiRetargetAt?: number;
}

interface ServerGrenade {
  id: string;
  ownerId: string;
  ownerTeam: Team;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
}

interface RoomMember {
  playerId: string;
  ws: WebSocket;
  team: Team;
  ready: boolean;
  device: 'mobile' | 'desktop';
  msgTimestamps: number[];
}

interface GameRoom {
  code: string;
  hostId: string;
  mode: GameModeId;
  mapId: MapId;
  scoreLimit: number;
  timeLimitSec: number;
  isPrivate: boolean;
  maxPlayers: number;
  status: 'lobby' | 'playing' | 'ended';
  members: Map<string, RoomMember>;
  entities: Map<string, ServerEntity>;
  grenades: ServerGrenade[];
  killFeed: KillFeedItem[];
  scores: { alpha: number; bravo: number };
  timeLeft: number;
  wave: number;
  waveSpawnCooldown: number;
  aiCounter: number;
  createdAt: number;
  endedAt?: number;
}

const rooms = new Map<string, GameRoom>();
const socketPlayer = new Map<WebSocket, { playerId: string; roomCode: string | null; device: 'mobile' | 'desktop' }>();
const playerSockets = new Map<string, WebSocket>();

function generateRoomCode(): string {
  for (let tries = 0; tries < 50; tries++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CHARS[crypto.randomInt(0, ROOM_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sendWS(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket closing
    }
  }
}

function broadcastRoom(room: GameRoom, msg: ServerMessage) {
  const payload = JSON.stringify(msg);
  for (const m of room.members.values()) {
    if (m.ws.readyState === WebSocket.OPEN) {
      try {
        m.ws.send(payload);
      } catch {
        // ignore
      }
    }
  }
}

function serializeRoomInfo(room: GameRoom): RoomInfo {
  const players: LobbyPlayer[] = [];
  for (const m of room.members.values()) {
    const profile = store.players[m.playerId];
    if (!profile) continue;
    players.push({
      id: m.playerId,
      username: profile.username,
      level: profile.level,
      team: m.team,
      ready: m.ready,
      isHost: m.playerId === room.hostId,
      characterId: profile.equippedCharacter,
      characterSkinId: profile.equippedCharacterSkin,
      weaponId: profile.equippedPrimary,
      weaponSkinId: profile.equippedWeaponSkin,
      device: m.device,
    });
  }
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    mapId: room.mapId,
    scoreLimit: room.scoreLimit,
    timeLimitSec: room.timeLimitSec,
    status: room.status,
    isPrivate: room.isPrivate,
    maxPlayers: room.maxPlayers,
    players,
  };
}

function pickSpawn(map: MapDef, team: Team, index: number): Vec3 {
  if (team === 'alpha') return map.teamASpawns[index % map.teamASpawns.length];
  if (team === 'bravo') return map.teamBSpawns[index % map.teamBSpawns.length];
  return map.ffaSpawns[index % map.ffaSpawns.length];
}

function assignBalancedTeam(room: GameRoom): Team {
  const modeDef = GAME_MODE_MAP[room.mode];
  if (!modeDef.teamBased) return 'ffa';
  let a = 0;
  let b = 0;
  for (const m of room.members.values()) {
    if (m.team === 'alpha') a++;
    else if (m.team === 'bravo') b++;
  }
  return a <= b ? 'alpha' : 'bravo';
}

function chooseWeaponForMode(room: GameRoom, profile: PlayerProfile, gunGameTier = 0): string {
  if (room.mode === 'sniper_arena') {
    const ownedSniper = profile.ownedWeapons.find((id) => WEAPON_MAP[id]?.category === 'sniper');
    return ownedSniper || 'frostbite';
  }
  if (room.mode === 'gun_game') {
    return GUN_GAME_ORDER[Math.min(GUN_GAME_ORDER.length - 1, Math.max(0, gunGameTier))];
  }
  return profile.equippedPrimary;
}

function createEntityForMember(room: GameRoom, member: RoomMember, idx: number): ServerEntity {
  const profile = store.players[member.playerId];
  const map = MAP_REGISTRY[room.mapId];
  const spawn = pickSpawn(map, member.team, idx);
  const weaponId = chooseWeaponForMode(room, profile, 0);
  const weaponLevel = profile.weaponLevels[weaponId] || 1;
  const stats = getEffectiveWeaponStats(weaponId, weaponLevel);
  const yaw = member.team === 'alpha' ? Math.PI : 0;

  return {
    id: member.playerId,
    username: profile.username,
    isAI: false,
    team: member.team,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw,
    pitch: 0,
    hp: 100,
    maxHp: 100,
    shield: 0,
    alive: true,
    respawnTimer: 0,
    spawnProtect: 3.0,
    crouching: false,
    sliding: false,
    sprinting: false,
    weaponId,
    weaponSkinId: profile.equippedWeaponSkin,
    weaponLevel,
    characterId: profile.equippedCharacter,
    characterSkinId: profile.equippedCharacterSkin,
    ammo: stats.magSize,
    reserve: stats.reserveAmmo,
    reloading: false,
    reloadTimer: 0,
    reloadDuration: stats.reloadTime,
    lastShotAt: 0,
    lastInputAt: Date.now(),
    lastMoveCheckAt: Date.now(),
    grenadesLeft: 2,
    lastGrenadeAt: 0,
    abilityActive: null,
    abilityRemaining: 0,
    abilityCooldown: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    score: 0,
    damageDealt: 0,
    gunGameTier: 0,
    damageHistory: new Map(),
  };
}

function spawnSurvivalWave(room: GameRoom) {
  const map = MAP_REGISTRY[room.mapId];
  const count = Math.min(12, 3 + room.wave * 2);
  const enemyChars = ['shadow_viper', 'iron_titan', 'blaze', 'frost'];
  for (let i = 0; i < count; i++) {
    const sp = map.ffaSpawns[(i + room.wave * 2) % map.ffaSpawns.length];
    const id = `ai_${room.wave}_${++room.aiCounter}`;
    const maxHp = 65 + room.wave * 15;
    room.entities.set(id, {
      id,
      username: room.wave >= 4 && i === 0 ? `Vanguard Drone W${room.wave}` : `Strike Unit ${i + 1}`,
      isAI: true,
      team: 'bravo',
      x: sp.x + (Math.random() - 0.5) * 2,
      y: sp.y,
      z: sp.z + (Math.random() - 0.5) * 2,
      yaw: 0,
      pitch: 0,
      hp: maxHp,
      maxHp,
      shield: room.wave >= 5 ? 20 : 0,
      alive: true,
      respawnTimer: 0,
      spawnProtect: 0.5,
      crouching: false,
      sliding: false,
      sprinting: false,
      weaponId: room.wave >= 3 ? 'spectre_smg' : 'viper_ar',
      weaponSkinId: 'ws_shadow_black',
      weaponLevel: 1,
      characterId: enemyChars[i % enemyChars.length],
      characterSkinId: 'cs_dark_knight',
      ammo: 30,
      reserve: 999,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: 2,
      lastShotAt: 0,
      lastInputAt: Date.now(),
      lastMoveCheckAt: Date.now(),
      grenadesLeft: 0,
      lastGrenadeAt: 0,
      abilityActive: null,
      abilityRemaining: 0,
      abilityCooldown: 99,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      damageDealt: 0,
      gunGameTier: 0,
      damageHistory: new Map(),
      aiNextShootAt: Date.now() + 1200 + Math.random() * 1000,
      aiRetargetAt: 0,
    });
  }
}

function serializeEntity(e: ServerEntity): EntitySnapshot {
  return {
    id: e.id,
    username: e.username,
    isAI: e.isAI,
    team: e.team,
    x: Number(e.x.toFixed(3)),
    y: Number(e.y.toFixed(3)),
    z: Number(e.z.toFixed(3)),
    yaw: Number(e.yaw.toFixed(3)),
    pitch: Number(e.pitch.toFixed(3)),
    hp: Math.max(0, Math.round(e.hp)),
    maxHp: e.maxHp,
    shield: Math.max(0, Math.round(e.shield)),
    alive: e.alive,
    spawnProtect: Number(Math.max(0, e.spawnProtect).toFixed(2)),
    crouching: e.crouching,
    sliding: e.sliding,
    sprinting: e.sprinting,
    weaponId: e.weaponId,
    weaponSkinId: e.weaponSkinId,
    weaponLevel: e.weaponLevel,
    characterId: e.characterId,
    characterSkinId: e.characterSkinId,
    ammo: e.ammo,
    reserve: e.reserve,
    reloading: e.reloading,
    reloadProgress: e.reloading && e.reloadDuration > 0 ? Math.min(1, 1 - e.reloadTimer / e.reloadDuration) : 0,
    abilityActive: e.abilityActive,
    abilityRemaining: Number(Math.max(0, e.abilityRemaining).toFixed(1)),
    abilityCooldown: Number(Math.max(0, e.abilityCooldown).toFixed(1)),
    kills: e.kills,
    deaths: e.deaths,
    assists: e.assists,
    score: e.score,
    damageDealt: Math.round(e.damageDealt),
    gunGameTier: e.gunGameTier,
  };
}

function serializeMatchState(room: GameRoom, extra?: Partial<MatchStateSnapshot>): MatchStateSnapshot {
  const reconActiveForTeams: string[] = [];
  let enemiesRemaining = 0;
  for (const e of room.entities.values()) {
    if (e.abilityActive === 'recon_scan' && e.alive) reconActiveForTeams.push(e.id);
    if (e.isAI && e.alive) enemiesRemaining++;
  }
  const grenades: GrenadeSnapshot[] = room.grenades.map((g) => ({
    id: g.id,
    ownerId: g.ownerId,
    x: Number(g.x.toFixed(2)),
    y: Number(g.y.toFixed(2)),
    z: Number(g.z.toFixed(2)),
  }));
  return {
    roomCode: room.code,
    mode: room.mode,
    mapId: room.mapId,
    status: room.status === 'ended' ? 'ended' : 'playing',
    timeLeft: Math.max(0, Math.round(room.timeLeft)),
    scoreLimit: room.scoreLimit,
    scores: { ...room.scores },
    wave: room.wave,
    enemiesRemaining,
    entities: Array.from(room.entities.values()).map(serializeEntity),
    grenades,
    killFeed: room.killFeed.slice(-6),
    reconActiveForTeams,
    ...extra,
  };
}

function startMatch(room: GameRoom) {
  const modeDef = GAME_MODE_MAP[room.mode];
  room.status = 'playing';
  room.entities.clear();
  room.grenades = [];
  room.killFeed = [];
  room.scores = { alpha: 0, bravo: 0 };
  room.timeLeft = room.timeLimitSec || modeDef.timeLimitSec;
  room.wave = 1;
  room.waveSpawnCooldown = 0;
  room.endedAt = undefined;

  let idx = 0;
  for (const m of room.members.values()) {
    if (room.mode === 'survival') {
      m.team = 'alpha';
    } else if (!modeDef.teamBased) {
      m.team = 'ffa';
    } else if (m.team === 'ffa') {
      m.team = idx % 2 === 0 ? 'alpha' : 'bravo';
    }
    room.entities.set(m.playerId, createEntityForMember(room, m, idx));
    idx++;
  }

  if (room.mode === 'survival') {
    spawnSurvivalWave(room);
  }

  broadcastRoom(room, {
    type: 'match_start',
    room: serializeRoomInfo(room),
    state: serializeMatchState(room),
  });
}

function applyDamage(
  room: GameRoom,
  attacker: ServerEntity,
  victim: ServerEntity,
  rawDamage: number,
  weaponName: string,
  headshot: boolean,
  isGrenade: boolean
): { dealt: number; killed: boolean } {
  if (!victim.alive || victim.spawnProtect > 0) return { dealt: 0, killed: false };
  if (attacker.id === victim.id && !isGrenade) return { dealt: 0, killed: false };
  if (GAME_MODE_MAP[room.mode].teamBased && attacker.team === victim.team && !isGrenade) {
    return { dealt: 0, killed: false };
  }

  let dmg = rawDamage;
  if (headshot) dmg *= 1.35;
  if (victim.abilityActive === 'armor_up') dmg *= 0.7; // Iron Titan Fortify
  dmg = Math.max(1, Math.round(dmg));

  // Absorb with Cryo shield first
  let remaining = dmg;
  if (victim.shield > 0) {
    const absorbed = Math.min(victim.shield, remaining);
    victim.shield -= absorbed;
    remaining -= absorbed;
  }
  victim.hp = Math.max(0, victim.hp - remaining);
  attacker.damageDealt += dmg;

  if (attacker.id !== victim.id) {
    victim.damageHistory.set(attacker.id, Date.now());
  }

  const victimMember = room.members.get(victim.id);
  if (victimMember) {
    sendWS(victimMember.ws, {
      type: 'damaged',
      attackerId: attacker.id,
      damage: dmg,
      hp: victim.hp,
      shield: victim.shield,
    });
  }

  let killed = false;
  if (victim.hp <= 0) {
    killed = true;
    victim.alive = false;
    victim.deaths++;
    victim.respawnTimer = victim.isAI ? 999 : 3.2;
    victim.abilityActive = null;
    victim.abilityRemaining = 0;

    if (attacker.id !== victim.id) {
      attacker.kills++;
      attacker.score += headshot ? 125 : 100;

      // Credit assists (other attackers within 5 seconds)
      const now = Date.now();
      for (const [aid, ts] of victim.damageHistory.entries()) {
        if (aid !== attacker.id && now - ts < 5000) {
          const assister = room.entities.get(aid);
          if (assister && !assister.isAI) {
            assister.assists++;
            assister.score += 40;
          }
        }
      }
      victim.damageHistory.clear();

      // Team or mode score updates
      if (GAME_MODE_MAP[room.mode].teamBased && (attacker.team === 'alpha' || attacker.team === 'bravo')) {
        room.scores[attacker.team]++;
      }
      if (room.mode === 'gun_game' && !attacker.isAI) {
        attacker.gunGameTier++;
        const nextWep = GUN_GAME_ORDER[Math.min(GUN_GAME_ORDER.length - 1, attacker.gunGameTier)];
        const prof = store.players[attacker.id];
        const lv = prof?.weaponLevels[nextWep] || 1;
        const stats = getEffectiveWeaponStats(nextWep, lv);
        attacker.weaponId = nextWep;
        attacker.weaponLevel = lv;
        attacker.ammo = stats.magSize;
        attacker.reserve = stats.reserveAmmo;
        attacker.reloading = false;
      }

      if (!attacker.isAI && store.players[attacker.id]) {
        const p = store.players[attacker.id];
        p.stats.kills++;
        if (headshot) p.stats.headshots++;
        if (isGrenade) p.stats.grenadeKills++;
      }
    }

    if (!victim.isAI && store.players[victim.id]) {
      store.players[victim.id].stats.deaths++;
    }

    room.killFeed.push({
      id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      killerName: attacker.username,
      victimName: victim.username,
      weaponName,
      isHeadshot: headshot,
      isGrenade,
      killerTeam: attacker.team,
      victimTeam: victim.team,
      timestamp: Date.now(),
    });
    if (room.killFeed.length > 10) room.killFeed.shift();

    checkMatchVictory(room);
  }

  return { dealt: dmg, killed };
}

function addXpAndLevel(profile: StoredPlayer, xpGain: number): boolean {
  profile.xp += xpGain;
  profile.battlePassXp += Math.round(xpGain * 0.9);
  let leveledUp = false;
  while (profile.xp >= getXpForNextLevel(profile.level)) {
    profile.xp -= getXpForNextLevel(profile.level);
    profile.level++;
    profile.coins += 250; // Level up bonus
    leveledUp = true;
  }
  return leveledUp;
}

function endMatch(room: GameRoom, winnerTeam?: Team | 'draw', winnerId?: string, winnerName?: string) {
  if (room.status === 'ended') return;
  room.status = 'ended';
  room.endedAt = Date.now();

  const finalState = serializeMatchState(room, { winnerTeam, winnerId, winnerName });

  for (const m of room.members.values()) {
    const profile = store.players[m.playerId];
    const ent = room.entities.get(m.playerId);
    if (!profile || !ent) continue;

    let result: 'victory' | 'defeat' | 'draw' = 'draw';
    if (room.mode === 'survival') {
      result = room.wave >= 3 || ent.alive ? 'victory' : 'defeat';
    } else if (winnerTeam === 'draw') {
      result = 'draw';
    } else if (GAME_MODE_MAP[room.mode].teamBased) {
      result = ent.team === winnerTeam ? 'victory' : 'defeat';
    } else if (winnerId) {
      result = ent.id === winnerId ? 'victory' : 'defeat';
    }

    const coinsEarned =
      (result === 'victory' ? 280 : result === 'draw' ? 160 : 120) +
      ent.kills * 25 +
      ent.assists * 10 +
      (room.mode === 'survival' ? room.wave * 40 : 0);
    const xpEarned =
      (result === 'victory' ? 260 : 140) +
      ent.kills * 30 +
      ent.assists * 12 +
      (room.mode === 'survival' ? room.wave * 45 : 0);

    profile.coins += coinsEarned;
    profile.stats.matches++;
    profile.stats.assists += ent.assists;
    if (result === 'victory') profile.stats.wins++;
    if (room.mode === 'survival') {
      const wavesCleared = Math.max(0, room.wave - 1);
      profile.stats.survivalWaves += wavesCleared;
      if (room.wave > profile.stats.bestWave) profile.stats.bestWave = room.wave;
    }

    const leveledUp = addXpAndLevel(profile, xpEarned);

    const historyEntry: MatchHistoryEntry = {
      id: `mh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      mode: room.mode,
      mapId: room.mapId,
      result,
      kills: ent.kills,
      deaths: ent.deaths,
      assists: ent.assists,
      coinsEarned,
      xpEarned,
      playedAt: new Date().toISOString(),
    };
    profile.matchHistory.unshift(historyEntry);
    if (profile.matchHistory.length > 20) profile.matchHistory.length = 20;

    const reward: MatchRewardSummary = {
      coinsEarned,
      xpEarned,
      bpXpEarned: Math.round(xpEarned * 0.9),
      leveledUp,
      newLevel: profile.level,
      result,
    };

    m.ready = false;
    sendWS(m.ws, {
      type: 'match_end',
      state: finalState,
      reward,
      profile: sanitizeProfile(profile),
    });
  }

  scheduleSave(true);
}

function checkMatchVictory(room: GameRoom) {
  if (room.status !== 'playing') return;
  if (room.mode === 'survival') return;

  if (GAME_MODE_MAP[room.mode].teamBased) {
    if (room.scores.alpha >= room.scoreLimit) endMatch(room, 'alpha');
    else if (room.scores.bravo >= room.scoreLimit) endMatch(room, 'bravo');
  } else {
    for (const e of room.entities.values()) {
      if (!e.isAI && e.kills >= room.scoreLimit) {
        endMatch(room, undefined, e.id, e.username);
        return;
      }
    }
  }
}

function leaveRoom(ws: WebSocket) {
  const meta = socketPlayer.get(ws);
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;

  room.members.delete(meta.playerId);
  room.entities.delete(meta.playerId);

  if (room.members.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === meta.playerId) {
    room.hostId = Array.from(room.members.keys())[0];
  }

  broadcastRoom(room, { type: 'room_update', room: serializeRoomInfo(room) });
}

// ---------------------------------------------------------------------------
// 20Hz Authoritative Server Simulation Tick
// ---------------------------------------------------------------------------

const TICK_HZ = 20;
const TICK_DT = 1 / TICK_HZ;

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.status !== 'playing') continue;
    const map = MAP_REGISTRY[room.mapId];

    // Match timer
    room.timeLeft -= TICK_DT;
    if (room.timeLeft <= 0) {
      if (GAME_MODE_MAP[room.mode].teamBased) {
        const w =
          room.scores.alpha > room.scores.bravo ? 'alpha' : room.scores.bravo > room.scores.alpha ? 'bravo' : 'draw';
        endMatch(room, w);
      } else {
        const sorted = Array.from(room.entities.values())
          .filter((e) => !e.isAI)
          .sort((a, b) => b.kills - a.kills || b.score - a.score);
        if (sorted[0]) endMatch(room, undefined, sorted[0].id, sorted[0].username);
        else endMatch(room, 'draw');
      }
      continue;
    }

    // Update entities
    const humans: ServerEntity[] = [];
    let aiAlive = 0;

    for (const e of room.entities.values()) {
      if (!e.isAI) humans.push(e);
      if (e.spawnProtect > 0) e.spawnProtect = Math.max(0, e.spawnProtect - TICK_DT);
      if (e.abilityCooldown > 0) e.abilityCooldown = Math.max(0, e.abilityCooldown - TICK_DT);

      if (e.abilityRemaining > 0) {
        e.abilityRemaining = Math.max(0, e.abilityRemaining - TICK_DT);
        if (e.abilityRemaining <= 0) {
          if (e.abilityActive === 'ice_shield') e.shield = 0;
          e.abilityActive = null;
        }
      }

      if (e.reloading) {
        e.reloadTimer -= TICK_DT;
        if (e.reloadTimer <= 0) {
          e.reloading = false;
          const stats = getEffectiveWeaponStats(e.weaponId, e.weaponLevel);
          const needed = Math.max(0, stats.magSize - e.ammo);
          const load = Math.min(needed, e.reserve);
          e.ammo += load;
          e.reserve -= load;
        }
      }

      if (!e.alive) {
        if (!e.isAI) {
          e.respawnTimer -= TICK_DT;
          if (e.respawnTimer <= 0) {
            const sp = pickSpawn(map, e.team, Math.floor(Math.random() * 6));
            e.x = sp.x;
            e.y = sp.y;
            e.z = sp.z;
            e.hp = e.maxHp;
            e.shield = 0;
            e.alive = true;
            e.spawnProtect = 2.5;
            e.reloading = false;
            const stats = getEffectiveWeaponStats(e.weaponId, e.weaponLevel);
            e.ammo = stats.magSize;
            e.reserve = stats.reserveAmmo;
            e.grenadesLeft = 2;
          }
        }
        continue;
      }

      if (e.isAI) aiAlive++;
    }

    // Survival AI Wave logic (PvE ONLY)
    if (room.mode === 'survival') {
      const anyHumanAlive = humans.some((h) => h.alive);
      if (!anyHumanAlive && humans.length > 0 && humans.every((h) => h.deaths >= 3)) {
        endMatch(room, 'bravo');
        continue;
      }
      if (aiAlive === 0) {
        room.waveSpawnCooldown += TICK_DT;
        if (room.waveSpawnCooldown >= 3.0) {
          room.wave++;
          room.waveSpawnCooldown = 0;
          // Refill dead AI entries out of entity map to keep snapshots compact
          for (const [eid, ent] of room.entities.entries()) {
            if (ent.isAI && !ent.alive) room.entities.delete(eid);
          }
          // Heal surviving players slightly between waves
          for (const h of humans) {
            if (h.alive) h.hp = Math.min(h.maxHp, h.hp + 30);
          }
          spawnSurvivalWave(room);
        }
      } else {
        for (const ai of room.entities.values()) {
          if (!ai.isAI || !ai.alive) continue;
          // Find nearest alive human
          let target: ServerEntity | null = null;
          let bestDist = Infinity;
          for (const h of humans) {
            if (!h.alive) continue;
            const d = distance3(ai, h);
            const effDist = h.abilityActive === 'camouflage' ? d * 2.2 : d;
            if (effDist < bestDist) {
              bestDist = effDist;
              target = h;
            }
          }
          if (!target) continue;

          const dx = target.x - ai.x;
          const dz = target.z - ai.z;
          const dist = Math.max(0.01, Math.sqrt(dx * dx + dz * dz));
          ai.yaw = Math.atan2(dx, dz);

          const desiredSpeed = 3.2 + Math.min(2.6, room.wave * 0.25);
          if (dist > 8.5) {
            const nx = ai.x + (dx / dist) * desiredSpeed * TICK_DT;
            const nz = ai.z + (dz / dist) * desiredSpeed * TICK_DT;
            const resolved = resolveHorizontalCollision(nx, ai.y, nz, map);
            ai.x = resolved.x;
            ai.z = resolved.z;
            ai.y = getGroundHeightAt(ai.x, ai.z, map, ai.y);
          }

          if (now >= (ai.aiNextShootAt || 0) && dist < 34) {
            const from: Vec3 = { x: ai.x, y: ai.y + PLAYER_EYE_HEIGHT - 0.15, z: ai.z };
            const to: Vec3 = { x: target.x, y: target.y + (target.crouching ? PLAYER_CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT) - 0.25, z: target.z };
            if (hasLineOfSight(from, to, map)) {
              ai.aiNextShootAt = now + Math.max(450, 1250 - room.wave * 80) + Math.random() * 400;
              const hitChance = target.abilityActive === 'camouflage' ? 0.25 : 0.55;
              const hit = Math.random() < hitChance;
              let dealt = 0;
              if (hit) {
                const dmg = 6 + Math.min(10, room.wave);
                dealt = applyDamage(room, ai, target, dmg, 'Pulse Rifle', false, false).dealt;
              }
              broadcastRoom(room, {
                type: 'shot',
                shot: {
                  shooterId: ai.id,
                  targetId: hit ? target.id : undefined,
                  weaponId: ai.weaponId,
                  from,
                  to,
                  hit,
                  damage: dealt,
                  timestamp: now,
                },
              });
            }
          }
        }
      }
    }

    // Update grenades
    const remainingGrenades: ServerGrenade[] = [];
    for (const g of room.grenades) {
      g.vy -= 18 * TICK_DT;
      const nx = g.x + g.vx * TICK_DT;
      const ny = g.y + g.vy * TICK_DT;
      const nz = g.z + g.vz * TICK_DT;
      const floorY = getGroundHeightAt(nx, nz, map, g.y);
      const col = resolveHorizontalCollision(nx, ny, nz, map, 0.2);
      if (col.x !== nx) g.vx *= -0.45;
      if (col.z !== nz) g.vz *= -0.45;
      g.x = col.x;
      g.z = col.z;
      if (ny <= floorY + 0.16) {
        g.y = floorY + 0.16;
        g.vy = Math.abs(g.vy) > 1.2 ? -g.vy * 0.38 : 0;
        g.vx *= 0.72;
        g.vz *= 0.72;
      } else {
        g.y = ny;
      }
      g.fuse -= TICK_DT;
      if (g.fuse <= 0) {
        const radius = 6.5;
        const owner = room.entities.get(g.ownerId);
        broadcastRoom(room, {
          type: 'explosion',
          explosion: { x: g.x, y: g.y, z: g.z, radius, timestamp: now },
        });
        if (owner) {
          for (const v of room.entities.values()) {
            if (!v.alive) continue;
            const d = distance3({ x: g.x, y: g.y + 0.5, z: g.z }, { x: v.x, y: v.y + 1, z: v.z });
            if (d <= radius) {
              const los = hasLineOfSight(
                { x: g.x, y: g.y + 0.4, z: g.z },
                { x: v.x, y: v.y + 1.0, z: v.z },
                map
              );
              if (los) {
                const dmg = Math.round(95 * (1 - d / (radius + 0.8)));
                applyDamage(room, owner, v, dmg, 'Frag Grenade', false, true);
              }
            }
          }
        }
      } else {
        remainingGrenades.push(g);
      }
    }
    room.grenades = remainingGrenades;

    // Broadcast authoritative snapshot
    broadcastRoom(room, { type: 'state', state: serializeMatchState(room) });
  }
}, 1000 / TICK_HZ);

// ---------------------------------------------------------------------------
// Express App & REST API
// ---------------------------------------------------------------------------

loadStore();
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

// Scoped CORS for optional GitHub Pages + external backend deployment
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (ALLOWED_ORIGIN && origin && origin === ALLOWED_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// Origin / CSRF safeguard for cookie-authenticated mutations
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  if (req.headers.authorization?.startsWith('Bearer ')) {
    next();
    return;
  }
  const hasCookie = req.headers.cookie?.includes(`${SESSION_COOKIE_NAME}=`);
  if (!hasCookie) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    next();
    return;
  }
  if (origin && (origin.includes(host) || (ALLOWED_ORIGIN && origin === ALLOWED_ORIGIN))) {
    next();
    return;
  }
  res.status(403).json({ error: 'Cross-site request blocked.' });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', rooms: rooms.size, playersOnline: playerSockets.size });
});

app.post('/api/auth/guest', rateLimit(30), (req, res) => {
  const requested = normalizeUsername(req.body?.username);
  const existingId = extractAuthPlayerId(req);
  if (existingId && store.players[existingId] && !requested) {
    const token = signToken(existingId);
    setSessionCookie(res, token);
    res.json({ token, profile: sanitizeProfile(store.players[existingId]) });
    return;
  }

  let username = requested || `Operator_${crypto.randomInt(1000, 9999)}`;
  const key = username.toLowerCase();
  if (store.usernames[key]) {
    const existing = store.players[store.usernames[key]];
    if (existing && !existing.hasPassword && existing.id === existingId) {
      const token = signToken(existing.id);
      setSessionCookie(res, token);
      res.json({ token, profile: sanitizeProfile(existing) });
      return;
    }
    username = `${username.slice(0, 12)}_${crypto.randomInt(100, 999)}`;
  }

  const player = createDefaultPlayer(username);
  const token = signToken(player.id);
  setSessionCookie(res, token);
  res.json({ token, profile: sanitizeProfile(player) });
});

app.post('/api/auth/register', rateLimit(20), (req, res) => {
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (username.length < 3) {
    res.status(400).json({ error: 'Callsign must be at least 3 characters.' });
    return;
  }
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Password must be between 6 and 100 characters.' });
    return;
  }

  // Allow upgrading an existing passwordless guest session in-place
  const currentId = extractAuthPlayerId(req);
  const current = currentId ? store.players[currentId] : undefined;
  const targetKey = username.toLowerCase();
  if (store.usernames[targetKey] && store.usernames[targetKey] !== current?.id) {
    res.status(409).json({ error: 'That callsign is already registered.' });
    return;
  }

  if (current && !current.hasPassword) {
    delete store.usernames[current.username.toLowerCase()];
    current.username = username;
    const salt = crypto.randomBytes(16).toString('hex');
    current.passwordSalt = salt;
    current.passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');
    current.hasPassword = true;
    store.usernames[targetKey] = current.id;
    scheduleSave(true);
    const token = signToken(current.id);
    setSessionCookie(res, token);
    res.json({ token, profile: sanitizeProfile(current) });
    return;
  }

  const player = createDefaultPlayer(username, password);
  const token = signToken(player.id);
  setSessionCookie(res, token);
  res.json({ token, profile: sanitizeProfile(player) });
});

app.post('/api/auth/login', rateLimit(20), (req, res) => {
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const pid = store.usernames[username.toLowerCase()];
  const player = pid ? store.players[pid] : undefined;
  if (!player || !player.hasPassword || !verifyPassword(player, password)) {
    res.status(401).json({ error: 'Invalid callsign or password.' });
    return;
  }
  const token = signToken(player.id);
  setSessionCookie(res, token);
  res.json({ token, profile: sanitizeProfile(player) });
});

function requireAuth(req: Request, res: Response): StoredPlayer | null {
  const pid = extractAuthPlayerId(req);
  if (!pid || !store.players[pid]) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  return store.players[pid];
}

app.get('/api/profile', rateLimit(120), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  res.json({ profile: sanitizeProfile(player) });
});

app.post('/api/profile/loadout', rateLimit(60), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const { primary, secondary, characterId, weaponSkinId, characterSkinId } = req.body || {};

  if (typeof primary === 'string' && player.ownedWeapons.includes(primary) && WEAPON_MAP[primary]) {
    player.equippedPrimary = primary;
  }
  if (
    typeof secondary === 'string' &&
    player.ownedWeapons.includes(secondary) &&
    WEAPON_MAP[secondary]?.category === 'pistol'
  ) {
    player.equippedSecondary = secondary;
  }
  if (typeof characterId === 'string' && player.ownedCharacters.includes(characterId) && CHARACTER_MAP[characterId]) {
    player.equippedCharacter = characterId;
  }
  if (
    typeof weaponSkinId === 'string' &&
    player.ownedSkins.includes(weaponSkinId) &&
    SKIN_MAP[weaponSkinId]?.target === 'weapon'
  ) {
    player.equippedWeaponSkin = weaponSkinId;
  }
  if (
    typeof characterSkinId === 'string' &&
    player.ownedSkins.includes(characterSkinId) &&
    SKIN_MAP[characterSkinId]?.target === 'character'
  ) {
    player.equippedCharacterSkin = characterSkinId;
  }

  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player) });
});

app.post('/api/shop/buy-weapon', rateLimit(40), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const weaponId = typeof req.body?.weaponId === 'string' ? req.body.weaponId : '';
  const weapon = WEAPON_MAP[weaponId];
  if (!weapon) {
    res.status(400).json({ error: 'Invalid weapon.' });
    return;
  }
  if (player.ownedWeapons.includes(weaponId)) {
    res.status(409).json({ error: 'Weapon already owned.' });
    return;
  }
  if (player.coins < weapon.price) {
    res.status(400).json({ error: 'Insufficient coins.' });
    return;
  }
  player.coins -= weapon.price;
  player.ownedWeapons.push(weaponId);
  player.weaponLevels[weaponId] = 1;
  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player) });
});

app.post('/api/shop/upgrade-weapon', rateLimit(40), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const weaponId = typeof req.body?.weaponId === 'string' ? req.body.weaponId : '';
  const weapon = WEAPON_MAP[weaponId];
  if (!weapon || !player.ownedWeapons.includes(weaponId)) {
    res.status(400).json({ error: 'Weapon not owned.' });
    return;
  }
  const cur = player.weaponLevels[weaponId] || 1;
  if (cur >= 5) {
    res.status(400).json({ error: 'Weapon is already at max level.' });
    return;
  }
  const cost = getWeaponUpgradeCost(weapon, cur);
  if (player.coins < cost) {
    res.status(400).json({ error: 'Insufficient coins for upgrade.' });
    return;
  }
  player.coins -= cost;
  player.weaponLevels[weaponId] = cur + 1;
  player.stats.upgrades++;
  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player) });
});

app.post('/api/shop/buy-character', rateLimit(40), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const characterId = typeof req.body?.characterId === 'string' ? req.body.characterId : '';
  const ch = CHARACTER_MAP[characterId];
  if (!ch) {
    res.status(400).json({ error: 'Invalid operator.' });
    return;
  }
  if (player.ownedCharacters.includes(characterId)) {
    res.status(409).json({ error: 'Operator already unlocked.' });
    return;
  }
  if (player.coins < ch.price) {
    res.status(400).json({ error: 'Insufficient coins.' });
    return;
  }
  player.coins -= ch.price;
  player.ownedCharacters.push(characterId);
  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player) });
});

app.post('/api/shop/buy-skin', rateLimit(40), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const skinId = typeof req.body?.skinId === 'string' ? req.body.skinId : '';
  const skin = SKIN_MAP[skinId];
  if (!skin) {
    res.status(400).json({ error: 'Invalid skin.' });
    return;
  }
  if (player.ownedSkins.includes(skinId)) {
    res.status(409).json({ error: 'Skin already owned.' });
    return;
  }
  if (player.coins < skin.price) {
    res.status(400).json({ error: 'Insufficient coins.' });
    return;
  }
  player.coins -= skin.price;
  player.ownedSkins.push(skinId);
  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player) });
});

app.post('/api/missions/claim', rateLimit(30), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const missionId = typeof req.body?.missionId === 'string' ? req.body.missionId : '';
  const mission = MISSIONS.find((m) => m.id === missionId);
  if (!mission) {
    res.status(400).json({ error: 'Invalid mission.' });
    return;
  }
  if (player.claimedMissions.includes(missionId)) {
    res.status(409).json({ error: 'Reward already claimed.' });
    return;
  }
  const progressMap: Record<string, number> = {
    kills: player.stats.kills,
    matches: player.stats.matches,
    wins: player.stats.wins,
    survival_waves: player.stats.survivalWaves,
    headshots: player.stats.headshots,
    assists: player.stats.assists,
    grenade_kills: player.stats.grenadeKills,
    upgrades: player.stats.upgrades,
  };
  if ((progressMap[mission.metric] || 0) < mission.goal) {
    res.status(400).json({ error: 'Mission objective not yet completed.' });
    return;
  }
  player.claimedMissions.push(missionId);
  player.coins += mission.coinReward;
  addXpAndLevel(player, mission.xpReward);
  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player) });
});

app.post('/api/daily/claim', rateLimit(20), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const today = new Date().toISOString().slice(0, 10);
  if (player.lastDailyClaimDate === today) {
    res.status(409).json({ error: 'Daily reward already claimed today.' });
    return;
  }
  const nextDay = (player.dailyStreak % 7) + 1;
  const reward = DAILY_REWARDS[nextDay - 1];
  player.dailyStreak = nextDay;
  player.lastDailyClaimDate = today;
  player.coins += reward.coins;
  addXpAndLevel(player, reward.xp);
  if (reward.skinId && !player.ownedSkins.includes(reward.skinId)) {
    player.ownedSkins.push(reward.skinId);
  }
  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player), reward });
});

app.post('/api/battlepass/claim', rateLimit(40), (req, res) => {
  const player = requireAuth(req, res);
  if (!player) return;
  const level = Number(req.body?.level);
  const tier = BATTLE_PASS_TIERS.find((t) => t.level === level);
  if (!tier) {
    res.status(400).json({ error: 'Invalid Battle Pass tier.' });
    return;
  }
  if (player.battlePassClaimed.includes(level)) {
    res.status(409).json({ error: 'Tier reward already claimed.' });
    return;
  }
  if (player.battlePassXp < tier.xpRequired) {
    res.status(400).json({ error: 'Tier not yet unlocked.' });
    return;
  }
  player.battlePassClaimed.push(level);
  if (tier.rewardType === 'coins' && tier.amount) player.coins += tier.amount;
  if (tier.rewardType === 'xp_boost' && tier.amount) addXpAndLevel(player, tier.amount);
  if ((tier.rewardType === 'weapon_skin' || tier.rewardType === 'character_skin') && !player.ownedSkins.includes(tier.rewardId)) {
    player.ownedSkins.push(tier.rewardId);
  }
  if (tier.rewardType === 'character' && !player.ownedCharacters.includes(tier.rewardId)) {
    player.ownedCharacters.push(tier.rewardId);
  }
  scheduleSave(true);
  res.json({ profile: sanitizeProfile(player) });
});

app.get('/api/leaderboard', rateLimit(60), (_req, res) => {
  const list: LeaderboardEntry[] = Object.values(store.players)
    .map((p) => ({
      username: p.username,
      level: p.level,
      kills: p.stats.kills,
      wins: p.stats.wins,
      kd: p.stats.deaths > 0 ? Number((p.stats.kills / p.stats.deaths).toFixed(2)) : p.stats.kills,
      bestWave: p.stats.bestWave,
    }))
    .sort((a, b) => b.kills - a.kills || b.wins - a.wins)
    .slice(0, 25);
  res.json({ leaderboard: list });
});

// ---------------------------------------------------------------------------
// HTTP Server + WebSocket Server (Port 3000)
// ---------------------------------------------------------------------------

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

wss.on('connection', (ws) => {
  ws.on('message', (data) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(String(data)) as ClientMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      sendWS(ws, { type: 'pong', t: msg.t });
      return;
    }

    if (msg.type === 'auth') {
      const pid = verifyToken(msg.token);
      if (!pid || !store.players[pid]) {
        sendWS(ws, { type: 'error', message: 'Invalid session. Please sign in again.' });
        return;
      }
      const device = msg.device === 'mobile' ? 'mobile' : 'desktop';
      // Close duplicate socket if player reconnected
      const prev = playerSockets.get(pid);
      if (prev && prev !== ws) {
        leaveRoom(prev);
        prev.close();
      }
      playerSockets.set(pid, ws);
      socketPlayer.set(ws, { playerId: pid, roomCode: null, device });
      sendWS(ws, { type: 'auth_ok', playerId: pid, profile: sanitizeProfile(store.players[pid]) });
      return;
    }

    const meta = socketPlayer.get(ws);
    if (!meta) {
      sendWS(ws, { type: 'error', message: 'Authenticate before sending game actions.' });
      return;
    }

    // Per-socket message rate cap
    const roomRef = meta.roomCode ? rooms.get(meta.roomCode) : null;
    const memberRef = roomRef?.members.get(meta.playerId);
    if (memberRef) {
      const now = Date.now();
      memberRef.msgTimestamps.push(now);
      while (memberRef.msgTimestamps.length > 0 && now - memberRef.msgTimestamps[0] > 1000) {
        memberRef.msgTimestamps.shift();
      }
      if (memberRef.msgTimestamps.length > 90) return;
    }

    switch (msg.type) {
      case 'create_room': {
        leaveRoom(ws);
        const mode: GameModeId = GAME_MODE_MAP[msg.mode] ? msg.mode : 'private';
        const mapId: MapId = MAP_REGISTRY[msg.mapId] ? msg.mapId : 'desert_strike';
        const modeDef = GAME_MODE_MAP[mode];
        const code = generateRoomCode();
        const room: GameRoom = {
          code,
          hostId: meta.playerId,
          mode,
          mapId,
          scoreLimit: Math.max(5, Math.min(100, Number(msg.scoreLimit || modeDef.scoreLimit))),
          timeLimitSec: modeDef.timeLimitSec,
          isPrivate: Boolean(msg.isPrivate),
          maxPlayers: modeDef.maxPlayers,
          status: 'lobby',
          members: new Map(),
          entities: new Map(),
          grenades: [],
          killFeed: [],
          scores: { alpha: 0, bravo: 0 },
          timeLeft: modeDef.timeLimitSec,
          wave: 1,
          waveSpawnCooldown: 0,
          aiCounter: 0,
          createdAt: Date.now(),
        };
        const team: Team = modeDef.teamBased ? 'alpha' : 'ffa';
        room.members.set(meta.playerId, {
          playerId: meta.playerId,
          ws,
          team,
          ready: true,
          device: meta.device,
          msgTimestamps: [],
        });
        rooms.set(code, room);
        meta.roomCode = code;
        sendWS(ws, { type: 'room_update', room: serializeRoomInfo(room) });
        break;
      }

      case 'join_room': {
        const code = String(msg.code || '').trim().toUpperCase().slice(0, 6);
        const room = rooms.get(code);
        if (!room) {
          sendWS(ws, { type: 'error', message: `Room ${code} was not found. Check the 6-character code.` });
          return;
        }
        if (room.members.size >= room.maxPlayers) {
          sendWS(ws, { type: 'error', message: 'Room is full.' });
          return;
        }
        leaveRoom(ws);
        const team = assignBalancedTeam(room);
        const member: RoomMember = {
          playerId: meta.playerId,
          ws,
          team,
          ready: true,
          device: meta.device,
          msgTimestamps: [],
        };
        room.members.set(meta.playerId, member);
        meta.roomCode = code;

        if (room.status === 'playing') {
          room.entities.set(meta.playerId, createEntityForMember(room, member, room.members.size));
          sendWS(ws, { type: 'match_start', room: serializeRoomInfo(room), state: serializeMatchState(room) });
        } else {
          broadcastRoom(room, { type: 'room_update', room: serializeRoomInfo(room) });
        }
        break;
      }

      case 'quick_match': {
        leaveRoom(ws);
        const mode: GameModeId = GAME_MODE_MAP[msg.mode] ? msg.mode : 'tdm';
        const mapId: MapId = MAP_REGISTRY[msg.mapId] ? msg.mapId : 'desert_strike';
        // Survival is instantly playable solo or co-op; public PvP joins an open matching lobby if available
        let targetRoom: GameRoom | undefined;
        if (mode !== 'private' && mode !== 'survival') {
          for (const r of rooms.values()) {
            if (!r.isPrivate && r.mode === mode && r.members.size < r.maxPlayers && r.status !== 'ended') {
              targetRoom = r;
              break;
            }
          }
        }
        if (!targetRoom) {
          const modeDef = GAME_MODE_MAP[mode];
          const code = generateRoomCode();
          targetRoom = {
            code,
            hostId: meta.playerId,
            mode,
            mapId,
            scoreLimit: modeDef.scoreLimit,
            timeLimitSec: modeDef.timeLimitSec,
            isPrivate: false,
            maxPlayers: modeDef.maxPlayers,
            status: 'lobby',
            members: new Map(),
            entities: new Map(),
            grenades: [],
            killFeed: [],
            scores: { alpha: 0, bravo: 0 },
            timeLeft: modeDef.timeLimitSec,
            wave: 1,
            waveSpawnCooldown: 0,
            aiCounter: 0,
            createdAt: Date.now(),
          };
          rooms.set(code, targetRoom);
        }
        const team = assignBalancedTeam(targetRoom);
        const member: RoomMember = {
          playerId: meta.playerId,
          ws,
          team,
          ready: true,
          device: meta.device,
          msgTimestamps: [],
        };
        targetRoom.members.set(meta.playerId, member);
        meta.roomCode = targetRoom.code;

        if (mode === 'survival') {
          startMatch(targetRoom);
        } else if (targetRoom.status === 'playing') {
          targetRoom.entities.set(meta.playerId, createEntityForMember(targetRoom, member, targetRoom.members.size));
          sendWS(ws, {
            type: 'match_start',
            room: serializeRoomInfo(targetRoom),
            state: serializeMatchState(targetRoom),
          });
        } else {
          broadcastRoom(targetRoom, { type: 'room_update', room: serializeRoomInfo(targetRoom) });
        }
        break;
      }

      case 'leave_room': {
        leaveRoom(ws);
        sendWS(ws, { type: 'room_update', room: null });
        break;
      }

      case 'toggle_ready': {
        if (!roomRef || !memberRef) return;
        memberRef.ready = typeof msg.ready === 'boolean' ? msg.ready : !memberRef.ready;
        broadcastRoom(roomRef, { type: 'room_update', room: serializeRoomInfo(roomRef) });
        break;
      }

      case 'switch_team': {
        if (!roomRef || !memberRef) return;
        if (!GAME_MODE_MAP[roomRef.mode].teamBased) return;
        if (msg.team === 'alpha' || msg.team === 'bravo') {
          memberRef.team = msg.team;
          broadcastRoom(roomRef, { type: 'room_update', room: serializeRoomInfo(roomRef) });
        }
        break;
      }

      case 'update_room': {
        if (!roomRef || roomRef.hostId !== meta.playerId || roomRef.status === 'playing') return;
        if (msg.mode && GAME_MODE_MAP[msg.mode]) {
          roomRef.mode = msg.mode;
          roomRef.timeLimitSec = GAME_MODE_MAP[msg.mode].timeLimitSec;
          const teamBased = GAME_MODE_MAP[msg.mode].teamBased;
          let i = 0;
          for (const m of roomRef.members.values()) {
            m.team = teamBased ? (i++ % 2 === 0 ? 'alpha' : 'bravo') : 'ffa';
          }
        }
        if (msg.mapId && MAP_REGISTRY[msg.mapId]) roomRef.mapId = msg.mapId;
        if (typeof msg.scoreLimit === 'number') {
          roomRef.scoreLimit = Math.max(5, Math.min(100, Math.round(msg.scoreLimit)));
        }
        if (typeof msg.maxPlayers === 'number') {
          roomRef.maxPlayers = Math.max(2, Math.min(12, Math.round(msg.maxPlayers)));
        }
        broadcastRoom(roomRef, { type: 'room_update', room: serializeRoomInfo(roomRef) });
        break;
      }

      case 'kick_player': {
        if (!roomRef || roomRef.hostId !== meta.playerId) return;
        const target = roomRef.members.get(msg.targetId);
        if (!target || msg.targetId === meta.playerId) return;
        const targetMeta = socketPlayer.get(target.ws);
        if (targetMeta) targetMeta.roomCode = null;
        roomRef.members.delete(msg.targetId);
        roomRef.entities.delete(msg.targetId);
        sendWS(target.ws, { type: 'room_update', room: null });
        sendWS(target.ws, { type: 'error', message: 'You were removed from the room by the host.' });
        broadcastRoom(roomRef, { type: 'room_update', room: serializeRoomInfo(roomRef) });
        break;
      }

      case 'start_match': {
        if (!roomRef || roomRef.hostId !== meta.playerId) return;
        startMatch(roomRef);
        break;
      }

      case 'input': {
        if (!roomRef || roomRef.status !== 'playing') return;
        const ent = roomRef.entities.get(meta.playerId);
        if (!ent || !ent.alive) return;
        const map = MAP_REGISTRY[roomRef.mapId];
        const now = Date.now();
        const elapsedSec = Math.min(0.25, Math.max(0.016, (now - ent.lastMoveCheckAt) / 1000));
        ent.lastMoveCheckAt = now;

        // Server-authoritative movement speed cap (anti-speed-hack)
        let maxSpeed = 12.5;
        if (ent.abilityActive === 'speed_boost') maxSpeed *= 1.32;
        if (ent.abilityActive === 'sprint_surge') maxSpeed *= 1.4;
        if (msg.sliding) maxSpeed *= 1.35;

        const dx = Number(msg.x) - ent.x;
        const dz = Number(msg.z) - ent.z;
        const distXZ = Math.sqrt(dx * dx + dz * dz);
        let nx = Number(msg.x);
        let nz = Number(msg.z);
        if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;
        if (distXZ > maxSpeed * elapsedSec + 1.1) {
          const clamp = (maxSpeed * elapsedSec + 0.8) / Math.max(0.001, distXZ);
          nx = ent.x + dx * clamp;
          nz = ent.z + dz * clamp;
        }
        const resolved = resolveHorizontalCollision(nx, Number(msg.y) || 0, nz, map);
        ent.x = resolved.x;
        ent.z = resolved.z;
        const floorY = getGroundHeightAt(ent.x, ent.z, map, ent.y);
        const ny = Number.isFinite(msg.y) ? Math.max(floorY, Math.min(floorY + 3.2, Number(msg.y))) : floorY;
        ent.y = ny;
        ent.yaw = Number.isFinite(msg.yaw) ? Number(msg.yaw) : ent.yaw;
        ent.pitch = Number.isFinite(msg.pitch) ? Math.max(-1.45, Math.min(1.45, Number(msg.pitch))) : ent.pitch;
        ent.crouching = Boolean(msg.crouching);
        ent.sliding = Boolean(msg.sliding);
        ent.sprinting = Boolean(msg.sprinting);
        ent.lastInputAt = now;
        break;
      }

      case 'switch_weapon': {
        if (!roomRef || roomRef.status !== 'playing') return;
        if (roomRef.mode === 'gun_game' || roomRef.mode === 'sniper_arena') return;
        const ent = roomRef.entities.get(meta.playerId);
        const prof = store.players[meta.playerId];
        if (!ent || !prof || !ent.alive) return;
        if (!prof.ownedWeapons.includes(msg.weaponId)) return;
        if (msg.weaponId !== prof.equippedPrimary && msg.weaponId !== prof.equippedSecondary) return;
        if (ent.weaponId === msg.weaponId) return;
        ent.weaponId = msg.weaponId;
        ent.weaponLevel = prof.weaponLevels[msg.weaponId] || 1;
        const stats = getEffectiveWeaponStats(ent.weaponId, ent.weaponLevel);
        ent.ammo = stats.magSize;
        ent.reserve = stats.reserveAmmo;
        ent.reloading = false;
        ent.reloadTimer = 0;
        break;
      }

      case 'reload': {
        if (!roomRef || roomRef.status !== 'playing') return;
        const ent = roomRef.entities.get(meta.playerId);
        if (!ent || !ent.alive || ent.reloading) return;
        const stats = getEffectiveWeaponStats(ent.weaponId, ent.weaponLevel);
        if (ent.ammo >= stats.magSize || ent.reserve <= 0) return;
        ent.reloading = true;
        ent.reloadDuration = stats.reloadTime;
        ent.reloadTimer = stats.reloadTime;
        break;
      }

      case 'fire': {
        if (!roomRef || roomRef.status !== 'playing') return;
        const ent = roomRef.entities.get(meta.playerId);
        if (!ent || !ent.alive || ent.reloading) return;
        const map = MAP_REGISTRY[roomRef.mapId];
        const stats = getEffectiveWeaponStats(ent.weaponId, ent.weaponLevel);
        const weaponDef = WEAPON_MAP[ent.weaponId];
        if (!weaponDef) return;

        // Server-authoritative fire rate enforcement (anti-rapid-fire)
        const now = Date.now();
        const minIntervalMs = (60_000 / stats.fireRate) * 0.88;
        if (now - ent.lastShotAt < minIntervalMs) return;

        if (ent.ammo <= 0) {
          if (ent.reserve > 0) {
            ent.reloading = true;
            ent.reloadDuration = stats.reloadTime;
            ent.reloadTimer = stats.reloadTime;
          }
          return;
        }

        const target = roomRef.entities.get(msg.targetId);
        if (!target || !target.alive || target.id === ent.id) return;
        if (GAME_MODE_MAP[roomRef.mode].teamBased && target.team === ent.team) return;

        const from: Vec3 = {
          x: ent.x,
          y: ent.y + (ent.crouching ? PLAYER_CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT) - 0.1,
          z: ent.z,
        };
        const to: Vec3 = {
          x: target.x,
          y: target.y + (target.crouching ? PLAYER_CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT) - 0.2,
          z: target.z,
        };
        const dist = distance3(from, to);
        if (dist > stats.range + 4) return;

        // CRITICAL: Never allow shooting through solid walls/obstacles
        if (!hasLineOfSight(from, to, map)) return;

        ent.lastShotAt = now;
        ent.ammo = Math.max(0, ent.ammo - 1);
        if (ent.ammo === 0 && ent.reserve > 0) {
          ent.reloading = true;
          ent.reloadDuration = stats.reloadTime;
          ent.reloadTimer = stats.reloadTime;
        }

        // Compute hit probability & pellet spread server-side
        const rangeFactor = Math.max(0.5, 1 - dist / (stats.range * 1.35));
        let totalDmg = 0;
        let killed = false;
        const headshot = Boolean(msg.headshotHint) && Math.random() < 0.35;

        for (let p = 0; p < stats.pellets; p++) {
          const hitRoll = Math.random();
          if (hitRoll <= Math.min(0.98, stats.accuracy * rangeFactor + 0.18)) {
            totalDmg += stats.damage;
          }
        }

        if (totalDmg > 0) {
          const res = applyDamage(roomRef, ent, target, totalDmg, weaponDef.name, headshot, false);
          totalDmg = res.dealt;
          killed = res.killed;
          sendWS(ws, {
            type: 'hit_confirm',
            targetId: target.id,
            damage: totalDmg,
            killed,
            headshot,
          });
        }

        broadcastRoom(roomRef, {
          type: 'shot',
          shot: {
            shooterId: ent.id,
            targetId: target.id,
            weaponId: ent.weaponId,
            from,
            to,
            hit: totalDmg > 0,
            damage: totalDmg,
            headshot,
            timestamp: now,
          },
        });
        break;
      }

      case 'throw_grenade': {
        if (!roomRef || roomRef.status !== 'playing') return;
        const ent = roomRef.entities.get(meta.playerId);
        if (!ent || !ent.alive || ent.grenadesLeft <= 0) return;
        const now = Date.now();
        if (now - ent.lastGrenadeAt < 1800) return;
        ent.lastGrenadeAt = now;
        ent.grenadesLeft--;
        const dx = Number(msg.dir?.x) || 0;
        const dy = Number(msg.dir?.y) || 0.2;
        const dz = Number(msg.dir?.z) || 1;
        const len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz));
        roomRef.grenades.push({
          id: `gr_${now}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: ent.id,
          ownerTeam: ent.team,
          x: ent.x,
          y: ent.y + 1.5,
          z: ent.z,
          vx: (dx / len) * 18,
          vy: Math.max(4.5, (dy / len) * 12 + 5.5),
          vz: (dz / len) * 18,
          fuse: 1.9,
        });
        break;
      }

      case 'use_ability': {
        if (!roomRef || roomRef.status !== 'playing') return;
        const ent = roomRef.entities.get(meta.playerId);
        if (!ent || !ent.alive || ent.abilityCooldown > 0) return;
        const ch = CHARACTER_MAP[ent.characterId];
        if (!ch) return;
        ent.abilityActive = ch.abilityId;
        ent.abilityRemaining = ch.abilityDuration;
        ent.abilityCooldown = ch.abilityCooldown;
        if (ch.abilityId === 'ice_shield') {
          ent.shield = 40;
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    const meta = socketPlayer.get(ws);
    if (meta) {
      leaveRoom(ws);
      if (playerSockets.get(meta.playerId) === ws) {
        playerSockets.delete(meta.playerId);
      }
      socketPlayer.delete(ws);
    }
  });
});

// ---------------------------------------------------------------------------
// Frontend Serving (Vite Middleware in dev, static dist/ in production)
// ---------------------------------------------------------------------------

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Operation Shadow Strike server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
