import React, { useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  Flame,
  Pause,
  RotateCcw,
  Shield,
  Sparkles,
  ArrowLeftRight,
  ArrowUp,
  Wind,
  LogOut,
  Trophy,
  Skull,
} from 'lucide-react';
import {
  CHARACTER_MAP,
  GAME_MODE_MAP,
  MAP_REGISTRY,
  WEAPON_MAP,
  type MapDef,
} from '../shared/catalog.ts';
import type { MatchRewardSummary, MatchStateSnapshot } from '../shared/protocol.ts';
import type { CameraMode, HudTelemetry, ShadowStrikeEngine } from '../game/engine.ts';
import { formatTime } from './api.ts';

interface MatchHudProps {
  engineRef: React.MutableRefObject<ShadowStrikeEngine | null>;
  matchState: MatchStateSnapshot;
  hud: HudTelemetry;
  localPlayerId: string;
  showTouchControls: boolean;
  cameraMode: CameraMode;
  targetRadius: number;
  crosshairStyle: 'tactical' | 'dot' | 'chevron';
  matchEndReward: MatchRewardSummary | null;
  onToggleCamera: () => void;
  onLeaveMatch: () => void;
  onPlayAgain: () => void;
}

function Minimap({
  map,
  state,
  localId,
  px,
  pz,
  yaw,
}: {
  map: MapDef;
  state: MatchStateSnapshot;
  localId: string;
  px: number;
  pz: number;
  yaw: number;
}) {
  const size = 96;
  const scale = size / (map.halfSize * 2);
  const toMapX = (wx: number) => (wx + map.halfSize) * scale;
  const toMapY = (wz: number) => (wz + map.halfSize) * scale;
  const local = state.entities.find((e) => e.id === localId);
  const reconActive = state.reconActiveForTeams.some((id) => {
    const r = state.entities.find((e) => e.id === id);
    return r && (r.id === localId || (GAME_MODE_MAP[state.mode].teamBased && r.team === local?.team));
  });

  return (
    <div
      className="relative rounded-md border border-slate-600/60 bg-[#0b0d10]/85 overflow-hidden shrink-0"
      style={{ width: size, height: size }}
    >
      {map.blocks.map((b, i) => (
        <div
          key={i}
          className="absolute bg-slate-500/45"
          style={{
            left: toMapX(b.x - b.w * 0.5),
            top: toMapY(b.z - b.d * 0.5),
            width: Math.max(2, b.w * scale),
            height: Math.max(2, b.d * scale),
          }}
        />
      ))}
      {state.entities.map((e) => {
        if (!e.alive || e.id === localId) return null;
        const isAlly = GAME_MODE_MAP[state.mode].teamBased && e.team === local?.team;
        const showEnemy = reconActive || state.mode === 'survival' || Math.hypot(e.x - px, e.z - pz) < 22;
        if (!isAlly && !showEnemy) return null;
        return (
          <div
            key={e.id}
            className="absolute w-2 h-2 rounded-full -translate-x-1/2 -translate-y-1/2"
            style={{
              left: toMapX(e.x),
              top: toMapY(e.z),
              backgroundColor: isAlly ? '#22a7f0' : '#f97316',
            }}
          />
        );
      })}
      {/* Local operator marker */}
      <div
        className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2"
        style={{
          left: toMapX(px),
          top: toMapY(pz),
          transform: `translate(-50%, -50%) rotate(${-yaw}rad)`,
        }}
      >
        <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[9px] border-b-emerald-400" />
      </div>
    </div>
  );
}

export const MatchHud: React.FC<MatchHudProps> = ({
  engineRef,
  matchState,
  hud,
  localPlayerId,
  showTouchControls,
  cameraMode,
  targetRadius,
  crosshairStyle,
  matchEndReward,
  onToggleCamera,
  onLeaveMatch,
  onPlayAgain,
}) => {
  const [paused, setPaused] = useState(false);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyOriginRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const lookRef = useRef<{ x: number; y: number; id: number } | null>(null);

  const map = MAP_REGISTRY[matchState.mapId] || MAP_REGISTRY.desert_strike;
  const modeDef = GAME_MODE_MAP[matchState.mode];
  const weapon = WEAPON_MAP[hud.localWeaponId] || WEAPON_MAP.viper_ar;
  const localEnt = matchState.entities.find((e) => e.id === localPlayerId);
  const charDef = localEnt ? CHARACTER_MAP[localEnt.characterId] : undefined;

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyOriginRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOriginRef.current || joyOriginRef.current.id !== e.pointerId) return;
    e.stopPropagation();
    const maxR = 40;
    const dx = e.clientX - joyOriginRef.current.x;
    const dy = e.clientY - joyOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    setJoyKnob({ x: kx, y: ky });
    engineRef.current?.setTouchState({ moveX: kx / maxR, moveY: -ky / maxR });
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOriginRef.current || joyOriginRef.current.id !== e.pointerId) return;
    joyOriginRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setTouchState({ moveX: 0, moveY: 0 });
  };

  const handleLookStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    lookRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lookRef.current || lookRef.current.id !== e.pointerId) return;
    const dx = e.clientX - lookRef.current.x;
    const dy = e.clientY - lookRef.current.y;
    lookRef.current.x = e.clientX;
    lookRef.current.y = e.clientY;
    engineRef.current?.addLookDelta(dx * 1.4, dy * 1.4);
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookRef.current?.id === e.pointerId) lookRef.current = null;
  };

  const sortedBoard = [...matchState.entities]
    .filter((e) => !e.isAI)
    .sort((a, b) => b.kills - a.kills || b.score - a.score);

  const ringPx = Math.round(Math.min(window.innerWidth, window.innerHeight) * targetRadius * 0.9);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none overflow-hidden select-none">
      {/* Damage edge vignette */}
      {hud.damagedFlash > 0.04 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 90px rgba(239, 68, 68, ${hud.damagedFlash * 0.72})`,
          }}
        />
      )}

      {/* Right-side touch camera swipe surface */}
      {showTouchControls && matchState.status === 'playing' && !paused && (
        <div
          className="absolute top-0 right-0 w-1/2 h-full pointer-events-auto"
          style={{ touchAction: 'none' }}
          onPointerDown={handleLookStart}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookEnd}
          onPointerCancel={handleLookEnd}
        />
      )}

      {/* Top HUD Bar */}
      <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Minimap
            map={map}
            state={matchState}
            localId={localPlayerId}
            px={hud.playerX}
            pz={hud.playerZ}
            yaw={hud.playerYaw}
          />
          <div className="hidden sm:flex flex-col text-[11px] bg-[#0b0d10]/80 border border-slate-700/60 rounded-md px-2.5 py-1.5">
            <span className="font-display font-semibold text-white">{map.name}</span>
            <span className="text-slate-400">
              {modeDef.shortName} · Room <span className="font-mono-num text-orange-400">{matchState.roomCode}</span>
            </span>
            <span className="text-sky-300 font-medium mt-0.5">Auto-Fire Always On</span>
          </div>
        </div>

        {/* Score / Wave / Timer */}
        <div className="flex items-center gap-3 px-4 py-1.5 rounded-md bg-[#0b0d10]/88 border border-slate-600/60">
          {modeDef.teamBased ? (
            <>
              <div className="text-center">
                <div className="text-[10px] text-sky-400 font-semibold">Alpha</div>
                <div className="font-mono-num text-lg font-bold text-white leading-none">{matchState.scores.alpha}</div>
              </div>
              <div className="px-2.5 border-x border-slate-700 text-center">
                <div className="font-mono-num text-sm font-bold text-orange-400">{formatTime(matchState.timeLeft)}</div>
                <div className="text-[10px] text-slate-400">Goal {matchState.scoreLimit}</div>
              </div>
              <div className="text-center">
                <div className="text-[10px] text-orange-400 font-semibold">Bravo</div>
                <div className="font-mono-num text-lg font-bold text-white leading-none">{matchState.scores.bravo}</div>
              </div>
            </>
          ) : matchState.mode === 'survival' ? (
            <>
              <div className="text-center">
                <div className="text-[10px] text-orange-400 font-semibold">Wave</div>
                <div className="font-mono-num text-lg font-bold text-white leading-none">{matchState.wave}</div>
              </div>
              <div className="px-2.5 border-x border-slate-700 text-center">
                <div className="font-mono-num text-sm font-bold text-sky-300">{formatTime(matchState.timeLeft)}</div>
                <div className="text-[10px] text-slate-400">{matchState.enemiesRemaining} Hostiles</div>
              </div>
              <div className="text-center">
                <div className="text-[10px] text-emerald-400 font-semibold">Elims</div>
                <div className="font-mono-num text-lg font-bold text-white leading-none">{localEnt?.kills ?? 0}</div>
              </div>
            </>
          ) : (
            <>
              <div className="text-center">
                <div className="text-[10px] text-sky-400 font-semibold">Kills</div>
                <div className="font-mono-num text-lg font-bold text-white leading-none">{localEnt?.kills ?? 0}</div>
              </div>
              <div className="px-2.5 border-x border-slate-700 text-center">
                <div className="font-mono-num text-sm font-bold text-orange-400">{formatTime(matchState.timeLeft)}</div>
                <div className="text-[10px] text-slate-400">
                  {matchState.mode === 'gun_game' ? `Tier ${(localEnt?.gunGameTier ?? 0) + 1}/12` : `Goal ${matchState.scoreLimit}`}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right: Kill feed + Quick controls */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              onClick={onToggleCamera}
              className="flex items-center gap-1 px-2.5 h-9 rounded-md bg-[#0b0d10]/85 border border-slate-600/60 text-xs font-semibold text-slate-200 hover:border-sky-400 cursor-pointer"
              title="Toggle 1P / 3P Camera"
            >
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>{cameraMode === 'fp' ? '1P' : '3P'}</span>
            </button>
            <button
              onClick={() => setPaused(true)}
              className="w-9 h-9 flex items-center justify-center rounded-md bg-[#0b0d10]/85 border border-slate-600/60 text-slate-200 hover:border-orange-400 cursor-pointer"
              aria-label="Pause Menu"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-col items-end gap-1 max-w-[210px]">
            {matchState.killFeed.slice(-3).map((kf) => (
              <div
                key={kf.id}
                className="text-[10px] px-2 py-0.5 rounded bg-[#0b0d10]/80 border border-slate-700/60 text-slate-200 whitespace-nowrap truncate max-w-full"
              >
                <span className={kf.killerTeam === 'alpha' ? 'text-sky-300 font-semibold' : 'text-orange-300 font-semibold'}>
                  {kf.killerName}
                </span>
                <span className="text-slate-400 mx-1">[{kf.weaponName}]</span>
                <span className="text-slate-200">{kf.victimName}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Center Auto-Fire Targeting Ring & Crosshair */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div
          className="rounded-full border transition-colors"
          style={{
            width: ringPx,
            height: ringPx,
            borderColor: hud.autoFiring ? 'rgba(249, 115, 22, 0.55)' : 'rgba(56, 189, 248, 0.2)',
          }}
        />
        <div className="absolute flex items-center justify-center">
          {crosshairStyle === 'dot' ? (
            <div className={`w-2 h-2 rounded-full ${hud.autoFiring ? 'bg-orange-400' : 'bg-white'}`} />
          ) : crosshairStyle === 'chevron' ? (
            <div className={`w-3.5 h-3.5 border-t-2 border-l-2 rotate-45 translate-y-1 ${hud.autoFiring ? 'border-orange-400' : 'border-white'}`} />
          ) : (
            <Crosshair className={`w-6 h-6 ${hud.autoFiring ? 'text-orange-400' : 'text-white/85'}`} />
          )}
          {hud.hitMarker && (
            <div
              className={`absolute w-7 h-7 border-2 rotate-45 ${
                hud.hitKill ? 'border-orange-500 scale-125' : 'border-white'
              }`}
            />
          )}
        </div>
        {hud.autoFiring && (
          <div className="absolute translate-y-12 px-2.5 py-0.5 rounded bg-orange-500/90 text-[10px] font-display font-bold tracking-wide text-black">
            AUTO-FIRE ACTIVE
          </div>
        )}
      </div>

      {/* Locked enemy indicator projected in screen space */}
      {hud.lockedTarget && (
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
          style={{
            left: `${Math.max(8, Math.min(92, hud.lockedTarget.screenX * 100))}%`,
            top: `${Math.max(12, Math.min(84, hud.lockedTarget.screenY * 100))}%`,
          }}
        >
          <div className="w-6 h-6 border-2 border-orange-500 rotate-45 mb-1" />
          <div className="w-16 h-1.5 bg-black/75 rounded overflow-hidden">
            <div
              className="h-full bg-orange-500"
              style={{ width: `${Math.max(0, (hud.lockedTarget.hp / Math.max(1, hud.lockedTarget.maxHp)) * 100)}%` }}
            />
          </div>
          <span className="text-[9px] font-mono-num text-orange-200 bg-black/65 px-1 rounded mt-0.5">
            {hud.lockedTarget.name} · {hud.lockedTarget.distance}m
          </span>
        </div>
      )}

      {/* Respawn overlay */}
      {!hud.localAlive && matchState.status === 'playing' && (
        <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
          <div className="text-center px-6 py-4 rounded-lg bg-[#0b0d10]/95 border border-orange-500/60">
            <Skull className="w-8 h-8 text-orange-400 mx-auto mb-1" />
            <div className="font-display text-lg font-bold text-white">Eliminated</div>
            <div className="text-xs text-slate-300 mt-1">Respawning shortly...</div>
          </div>
        </div>
      )}

      {/* Bottom Center Health / Ammo / Ability Strip */}
      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-end gap-2.5">
        <div className="flex flex-col gap-1 px-3 py-2 rounded-md bg-[#0b0d10]/88 border border-slate-600/60 min-w-[210px] sm:min-w-[260px]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-display font-bold text-white">{weapon.name}</span>
            <span className="font-mono-num text-orange-400 font-bold">
              {hud.localReloading ? 'RELOADING' : `${hud.localAmmo} / ${hud.localReserve}`}
            </span>
          </div>
          {hud.localReloading && (
            <div className="w-full h-1 bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-orange-400" style={{ width: `${hud.localReloadProgress * 100}%` }} />
            </div>
          )}
          <div className="flex items-center gap-2 mt-0.5">
            <div className="flex-1 h-2.5 bg-slate-800 rounded overflow-hidden relative">
              <div
                className="h-full bg-emerald-400 transition-[width] duration-75"
                style={{ width: `${Math.max(0, Math.min(100, hud.localHp))}%` }}
              />
              {hud.localShield > 0 && (
                <div
                  className="absolute inset-y-0 left-0 bg-sky-400/75"
                  style={{ width: `${Math.min(100, hud.localShield * 2.5)}%` }}
                />
              )}
            </div>
            <span className="font-mono-num text-xs font-bold text-white w-8 text-right">{hud.localHp}</span>
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>
              {hud.localSpawnProtect > 0
                ? 'Spawn Shield Active'
                : hud.abilityActive
                  ? `${charDef?.abilityName || 'Ability'} (${hud.abilityRemaining.toFixed(1)}s)`
                  : charDef?.abilityName || 'Tactical Ability'}
            </span>
            <span>Grenades: {hud.grenadesLeft}</span>
          </div>
        </div>
      </div>

      {/* Mobile Touch Controls (Left Joystick + Right Action Cluster) */}
      {showTouchControls && matchState.status === 'playing' && !paused && (
        <>
          <div
            className="absolute bottom-5 left-5 w-28 h-28 rounded-full bg-black/35 border border-slate-500/50 flex items-center justify-center pointer-events-auto"
            style={{ touchAction: 'none' }}
            onPointerDown={handleJoyStart}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
          >
            <div
              className="w-12 h-12 rounded-full bg-slate-200/25 border border-slate-200/70"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>

          <div className="absolute bottom-4 right-3 grid grid-cols-3 gap-2 pointer-events-auto">
            <button
              onPointerDown={() => engineRef.current?.triggerReload()}
              className="w-12 h-12 rounded-lg bg-[#0b0d10]/85 border border-slate-500/60 flex flex-col items-center justify-center text-[9px] text-slate-200 active:bg-orange-500/30"
            >
              <RotateCcw className="w-4 h-4 mb-0.5" />
              Reload
            </button>
            <button
              onPointerDown={() => engineRef.current?.triggerSwapWeapon()}
              className="w-12 h-12 rounded-lg bg-[#0b0d10]/85 border border-slate-500/60 flex flex-col items-center justify-center text-[9px] text-slate-200 active:bg-sky-500/30"
            >
              <ArrowLeftRight className="w-4 h-4 mb-0.5" />
              Swap
            </button>
            <button
              onPointerDown={() => engineRef.current?.triggerJump()}
              className="w-12 h-12 rounded-lg bg-[#0b0d10]/85 border border-slate-500/60 flex flex-col items-center justify-center text-[9px] text-slate-200 active:bg-sky-500/30"
            >
              <ArrowUp className="w-4 h-4 mb-0.5" />
              Jump
            </button>

            <button
              onPointerDown={() => engineRef.current?.setTouchState({ crouch: true })}
              onPointerUp={() => engineRef.current?.setTouchState({ crouch: false })}
              onPointerCancel={() => engineRef.current?.setTouchState({ crouch: false })}
              className="w-12 h-12 rounded-lg bg-[#0b0d10]/85 border border-slate-500/60 flex flex-col items-center justify-center text-[9px] text-slate-200 active:bg-slate-600/50"
            >
              <Shield className="w-4 h-4 mb-0.5" />
              Crouch
            </button>
            <button
              onPointerDown={() => engineRef.current?.triggerSlide()}
              className="w-12 h-12 rounded-lg bg-[#0b0d10]/85 border border-slate-500/60 flex flex-col items-center justify-center text-[9px] text-slate-200 active:bg-orange-500/30"
            >
              <Wind className="w-4 h-4 mb-0.5" />
              Slide
            </button>
            <button
              onPointerDown={() => engineRef.current?.setTouchState({ sprint: true })}
              onPointerUp={() => engineRef.current?.setTouchState({ sprint: false })}
              onPointerCancel={() => engineRef.current?.setTouchState({ sprint: false })}
              className="w-12 h-12 rounded-lg bg-[#0b0d10]/85 border border-slate-500/60 flex flex-col items-center justify-center text-[9px] text-slate-200 active:bg-emerald-500/30"
            >
              <Flame className="w-4 h-4 mb-0.5" />
              Sprint
            </button>

            <button
              onPointerDown={() => engineRef.current?.triggerGrenade()}
              disabled={hud.grenadesLeft <= 0}
              className="col-span-1 h-11 rounded-lg bg-orange-500/20 border border-orange-500/60 flex items-center justify-center gap-1 text-[10px] font-semibold text-orange-200 disabled:opacity-40"
            >
              Frag ({hud.grenadesLeft})
            </button>
            <button
              onPointerDown={() => engineRef.current?.triggerAbility()}
              disabled={hud.abilityCooldown > 0}
              className="col-span-2 h-11 rounded-lg bg-sky-500/25 border border-sky-400/70 flex items-center justify-center gap-1 text-[10px] font-semibold text-sky-100 disabled:opacity-45"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {hud.abilityCooldown > 0 ? `${Math.ceil(hud.abilityCooldown)}s` : charDef?.abilityName || 'Ability'}
            </button>
          </div>
        </>
      )}

      {/* Desktop subtle key hints */}
      {!showTouchControls && matchState.status === 'playing' && !paused && (
        <div className="absolute bottom-2.5 right-3 text-[10px] text-slate-300/80 bg-[#0b0d10]/70 px-2.5 py-1 rounded border border-slate-700/50">
          WASD Move · Mouse Aim · Space Jump · Shift Sprint · C Crouch · F Slide · R Reload · 1/2 Swap · G Frag · Q Ability
        </div>
      )}

      {/* Pause Overlay */}
      {paused && matchState.status === 'playing' && (
        <div className="absolute inset-0 bg-black/70 flex items-center justify-center pointer-events-auto p-4">
          <div className="w-full max-w-md rounded-lg bg-[#12161d] border border-slate-600 p-5">
            <h2 className="font-display text-xl font-bold text-white mb-3">Match Paused</h2>
            <div className="text-xs text-slate-300 mb-3 space-y-1">
              <div className="flex justify-between"><span>Mode</span><span className="text-white">{modeDef.name}</span></div>
              <div className="flex justify-between"><span>Map</span><span className="text-white">{map.name}</span></div>
              <div className="flex justify-between"><span>Room Code</span><span className="font-mono-num text-orange-400">{matchState.roomCode}</span></div>
              <div className="flex justify-between"><span>Auto-Fire</span><span className="text-emerald-400">Always Enabled</span></div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setPaused(false)}
                className="flex-1 py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 cursor-pointer"
              >
                Resume Match
              </button>
              <button
                onClick={onLeaveMatch}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md bg-slate-800 border border-slate-600 text-slate-200 text-sm hover:border-red-400 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Match End Victory / Defeat Scoreboard */}
      {matchState.status === 'ended' && (
        <div className="absolute inset-0 bg-black/80 flex items-center justify-center pointer-events-auto p-4">
          <div className="w-full max-w-2xl rounded-lg bg-[#12161d] border border-slate-600 p-5 max-h-[90vh] overflow-y-auto tactical-scroll">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <Trophy
                  className={`w-9 h-9 ${matchEndReward?.result === 'victory' ? 'text-amber-400' : 'text-slate-400'}`}
                />
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    {matchEndReward?.result === 'victory'
                      ? 'Victory'
                      : matchEndReward?.result === 'defeat'
                        ? 'Defeat'
                        : 'Match Complete'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {modeDef.name} · {map.name}
                  </p>
                </div>
              </div>
              {matchEndReward && (
                <div className="flex items-center gap-3 text-right font-mono-num text-xs">
                  <div>
                    <div className="text-slate-400">Coins</div>
                    <div className="text-amber-400 font-bold text-sm">+{matchEndReward.coinsEarned}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">XP</div>
                    <div className="text-sky-400 font-bold text-sm">+{matchEndReward.xpEarned}</div>
                  </div>
                  {matchEndReward.leveledUp && (
                    <div className="px-2 py-1 rounded bg-orange-500/20 border border-orange-500/60 text-orange-300 font-bold">
                      Level {matchEndReward.newLevel}!
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="border border-slate-700 rounded-md overflow-hidden mb-4">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0b0d10] text-slate-400">
                  <tr>
                    <th className="py-2 px-3">Operator</th>
                    <th className="py-2 px-2">Team</th>
                    <th className="py-2 px-2 text-right">K</th>
                    <th className="py-2 px-2 text-right">D</th>
                    <th className="py-2 px-2 text-right">A</th>
                    <th className="py-2 px-3 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {sortedBoard.map((e) => (
                    <tr key={e.id} className={e.id === localPlayerId ? 'bg-sky-500/10' : ''}>
                      <td className="py-2 px-3 font-medium text-white">{e.username}</td>
                      <td className="py-2 px-2 text-slate-300 capitalize">{e.team}</td>
                      <td className="py-2 px-2 text-right font-mono-num text-emerald-400">{e.kills}</td>
                      <td className="py-2 px-2 text-right font-mono-num text-slate-300">{e.deaths}</td>
                      <td className="py-2 px-2 text-right font-mono-num text-sky-300">{e.assists}</td>
                      <td className="py-2 px-3 text-right font-mono-num font-bold text-white">{e.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                onClick={onLeaveMatch}
                className="px-4 py-2 rounded-md bg-slate-800 border border-slate-600 text-sm text-slate-200 hover:border-slate-400 cursor-pointer"
              >
                Return to Menu
              </button>
              <button
                onClick={onPlayAgain}
                className="px-5 py-2 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 cursor-pointer"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
