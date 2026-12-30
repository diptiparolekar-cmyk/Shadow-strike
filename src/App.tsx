import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Users,
  Map as MapIcon,
  Shield,
  ShoppingBag,
  UserCheck,
  Palette,
  Target,
  Gift,
  Award,
  Settings as SettingsIcon,
  User,
  Play,
  Maximize2,
  RotateCw,
  Volume2,
  VolumeX,
  Coins,
} from 'lucide-react';
import {
  CHARACTER_MAP,
  CURRENT_SEASON,
  GAME_MODES,
  MAPS,
  UI_LABELS,
  WEAPON_MAP,
  getRankForLevel,
  getXpForNextLevel,
  type GameModeId,
  type LanguageCode,
  type MapId,
} from './shared/catalog.ts';
import type {
  ClientMessage,
  MatchRewardSummary,
  MatchStateSnapshot,
  PlayerProfile,
  RoomInfo,
  ServerMessage,
  Team,
} from './shared/protocol.ts';
import { soundEngine } from './game/audio.ts';
import {
  ShadowStrikeEngine,
  type EngineSettings,
  type HudTelemetry,
} from './game/engine.ts';
import { getDeviceKind, isTouchDevice, recommendGraphicsQuality } from './game/performance.ts';
import { apiRequest, getAuthToken, getWsUrl, setAuthToken } from './components/api.ts';
import { MatchHud } from './components/MatchHud.tsx';
import { MultiplayerPanel } from './components/MultiplayerPanel.tsx';
import { CharacterShopPanel, LoadoutPanel, SkinsPanel, WeaponShopPanel } from './components/ShopPanels.tsx';
import {
  BattlePassPanel,
  DailyRewardsPanel,
  MissionsPanel,
  ProfilePanel,
  SettingsPanel,
} from './components/MetaPanels.tsx';

type MenuTab =
  | 'play'
  | 'multiplayer'
  | 'arena'
  | 'loadout'
  | 'weapon_shop'
  | 'characters'
  | 'skins'
  | 'missions'
  | 'daily'
  | 'battle_pass'
  | 'settings'
  | 'profile';

const INITIAL_HUD: HudTelemetry = {
  lockedTarget: null,
  autoFiring: false,
  playerX: 0,
  playerZ: 0,
  playerYaw: 0,
  hitMarker: false,
  hitKill: false,
  damagedFlash: 0,
  localHp: 100,
  localShield: 0,
  localAmmo: 30,
  localReserve: 150,
  localReloading: false,
  localReloadProgress: 0,
  localWeaponId: 'viper_ar',
  localAlive: true,
  localSpawnProtect: 0,
  abilityActive: null,
  abilityRemaining: 0,
  abilityCooldown: 0,
  grenadesLeft: 2,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShadowStrikeEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pendingRoomRef = useRef<string | null>(null);

  const [tab, setTab] = useState<MenuTab>('play');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [matchState, setMatchState] = useState<MatchStateSnapshot | null>(null);
  const [matchEndReward, setMatchEndReward] = useState<MatchRewardSummary | null>(null);
  const [hud, setHud] = useState<HudTelemetry>(INITIAL_HUD);
  const [selectedMode, setSelectedMode] = useState<GameModeId>('survival');
  const [selectedMap, setSelectedMap] = useState<MapId>('desert_strike');
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissRotate, setDismissRotate] = useState(false);
  const [muted, setMuted] = useState(false);

  const [settings, setSettings] = useState<EngineSettings>(() => ({
    graphics: recommendGraphicsQuality(),
    sensitivity: 1.0,
    cameraMode: 'fp',
    targetRadius: 0.24,
    fpsCap: 60,
    sfxVolume: 0.7,
    musicVolume: 0.32,
    rayTracing: true,
    sunsetLighting: true,
  }));
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() => isTouchDevice());
  const [crosshairStyle, setCrosshairStyle] = useState<'tactical' | 'dot' | 'chevron'>('tactical');
  const [language, setLanguage] = useState<LanguageCode>('en');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  const sendWS = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  // Orientation watcher for horizontal mobile play
  useEffect(() => {
    const check = () => {
      setIsPortraitMobile(window.innerHeight > window.innerWidth && window.innerWidth < 700);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  // Capture ?room=XXXXXX deep link for effortless iPhone/Android joining
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && /^[A-Za-z0-9]{4,6}$/.test(code)) {
      pendingRoomRef.current = code.toUpperCase();
      setTab('multiplayer');
    }
  }, []);

  // Audio volume sync
  useEffect(() => {
    soundEngine.setVolumes(muted ? 0 : settings.sfxVolume, muted ? 0 : settings.musicVolume);
    if (!matchState && !muted && settings.musicVolume > 0.01) {
      soundEngine.startMenuMusic();
    } else if (matchState || muted) {
      soundEngine.stopMusic();
    }
  }, [settings.sfxVolume, settings.musicVolume, muted, matchState]);

  // Engine mount (isolated outside React state updates)
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;
    const engine = new ShadowStrikeEngine(el, settings, {
      onSendInput: (p) => sendWS({ type: 'input', ...p }),
      onFire: (p) => sendWS({ type: 'fire', ...p }),
      onReload: (weaponId) => sendWS({ type: 'reload', weaponId }),
      onSwitchWeapon: (weaponId) => sendWS({ type: 'switch_weapon', weaponId }),
      onThrowGrenade: (origin, dir) => sendWS({ type: 'throw_grenade', origin, dir }),
      onUseAbility: () => sendWS({ type: 'use_ability' }),
      onHudUpdate: (nextHud) => setHud(nextHud),
      onContextLost: () => setContextLost(true),
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push settings & loadout updates into engine ref
  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!profile) return;
    engineRef.current?.setLocalLoadout({
      playerId: profile.id,
      primary: profile.equippedPrimary,
      secondary: profile.equippedSecondary,
      characterId: profile.equippedCharacter,
      weaponSkinId: profile.equippedWeaponSkin,
      characterSkinId: profile.equippedCharacterSkin,
      weaponLevels: profile.weaponLevels,
    });
  }, [profile]);

  // WebSocket connect & auto-reconnect
  const connectWebSocket = useCallback(
    (token: string) => {
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
        return;
      }
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'auth', token, device: getDeviceKind() } satisfies ClientMessage));
      };

      ws.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'auth_ok':
            setProfile(msg.profile);
            if (pendingRoomRef.current) {
              const code = pendingRoomRef.current;
              pendingRoomRef.current = null;
              ws.send(JSON.stringify({ type: 'join_room', code } satisfies ClientMessage));
            }
            break;
          case 'error':
            setErrorMsg(msg.message);
            showToast(msg.message);
            break;
          case 'room_update':
            setRoom(msg.room);
            setErrorMsg(null);
            if (!msg.room && matchState) {
              setMatchState(null);
              engineRef.current?.setMode('menu');
            }
            break;
          case 'match_start':
            setRoom(msg.room);
            setMatchEndReward(null);
            setMatchState(msg.state);
            engineRef.current?.setMode('match', msg.state.mapId);
            engineRef.current?.onMatchState(msg.state);
            soundEngine.stopMusic();
            break;
          case 'state':
            setMatchState(msg.state);
            engineRef.current?.onMatchState(msg.state);
            break;
          case 'shot':
            engineRef.current?.onShotEvent(msg.shot);
            break;
          case 'hit_confirm':
            engineRef.current?.onHitConfirm(msg.killed);
            break;
          case 'damaged':
            engineRef.current?.onDamaged();
            break;
          case 'explosion':
            engineRef.current?.onExplosion(msg.explosion);
            break;
          case 'match_end':
            setMatchState(msg.state);
            setMatchEndReward(msg.reward);
            setProfile(msg.profile);
            soundEngine.playMatchResult(msg.reward.result === 'victory');
            if (document.pointerLockElement) document.exitPointerLock?.();
            break;
          case 'profile_update':
            setProfile(msg.profile);
            break;
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          const curTok = getAuthToken();
          if (curTok) connectWebSocket(curTok);
        }, 2500);
      };
    },
    [showToast, matchState]
  );

  // Bootstrap operator session securely from server
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiRequest<{ token: string; profile: PlayerProfile }>('/api/auth/guest', {
          method: 'POST',
          body: JSON.stringify({}),
        });
        if (cancelled) return;
        setAuthToken(res.token);
        setProfile(res.profile);
        connectWebSocket(res.token);
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error ? err.message : 'Unable to reach game server.');
        }
      }
    })();
    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Shop & progression API actions
  const runAction = async (fn: () => Promise<{ profile: PlayerProfile }>, okMsg: string) => {
    setBusy(true);
    try {
      soundEngine.playUiClick();
      const res = await fn();
      setProfile(res.profile);
      showToast(okMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEquipLoadout = (opts: {
    primary?: string;
    secondary?: string;
    characterId?: string;
    weaponSkinId?: string;
    characterSkinId?: string;
  }) =>
    runAction(
      () => apiRequest('/api/profile/loadout', { method: 'POST', body: JSON.stringify(opts) }),
      'Loadout updated.'
    );

  const handleBuyWeapon = (weaponId: string) =>
    runAction(
      () => apiRequest('/api/shop/buy-weapon', { method: 'POST', body: JSON.stringify({ weaponId }) }),
      'Weapon purchased!'
    );

  const handleUpgradeWeapon = (weaponId: string) =>
    runAction(
      () => apiRequest('/api/shop/upgrade-weapon', { method: 'POST', body: JSON.stringify({ weaponId }) }),
      'Weapon upgraded!'
    );

  const handleBuyCharacter = (characterId: string) =>
    runAction(
      () => apiRequest('/api/shop/buy-character', { method: 'POST', body: JSON.stringify({ characterId }) }),
      'Operator unlocked!'
    );

  const handleBuySkin = (skinId: string) =>
    runAction(
      () => apiRequest('/api/shop/buy-skin', { method: 'POST', body: JSON.stringify({ skinId }) }),
      'Skin unlocked!'
    );

  const handleClaimMission = (missionId: string) =>
    runAction(
      () => apiRequest('/api/missions/claim', { method: 'POST', body: JSON.stringify({ missionId }) }),
      'Mission reward claimed!'
    );

  const handleClaimDaily = () =>
    runAction(
      () => apiRequest('/api/daily/claim', { method: 'POST', body: JSON.stringify({}) }),
      'Daily reward claimed!'
    );

  const handleClaimTier = (level: number) =>
    runAction(
      () => apiRequest('/api/battlepass/claim', { method: 'POST', body: JSON.stringify({ level }) }),
      `Battle Pass Lv.${level} claimed!`
    );

  const handleAuthUpgrade = async (mode: 'register' | 'login', username: string, password: string) => {
    const res = await apiRequest<{ token: string; profile: PlayerProfile }>(`/api/auth/${mode}`, {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setAuthToken(res.token);
    setProfile(res.profile);
    wsRef.current?.close();
    window.setTimeout(() => connectWebSocket(res.token), 200);
  };

  const handleEnterLandscapeFullscreen = async () => {
    soundEngine.unlock();
    try {
      await document.documentElement.requestFullscreen?.();
      const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      await orient.lock?.('landscape');
    } catch {
      // iOS Safari may not support orientation lock
    }
    setDismissRotate(true);
  };

  const handleLeaveMatch = () => {
    sendWS({ type: 'leave_room' });
    setMatchState(null);
    setMatchEndReward(null);
    setRoom(null);
    engineRef.current?.setMode('menu');
  };

  const handlePlayAgain = () => {
    if (room?.hostId === profile?.id) {
      sendWS({ type: 'start_match' });
    } else {
      sendWS({ type: 'quick_match', mode: selectedMode, mapId: selectedMap });
    }
  };

  const L = UI_LABELS[language];
  const rank = profile ? getRankForLevel(profile.level) : null;
  const nextXp = profile ? getXpForNextLevel(profile.level) : 400;

  const navItems: { id: MenuTab; label: string; icon: React.ReactNode }[] = [
    { id: 'play', label: L.play, icon: <Play className="w-4 h-4" /> },
    { id: 'multiplayer', label: L.multiplayer, icon: <Users className="w-4 h-4" /> },
    { id: 'arena', label: L.arena, icon: <MapIcon className="w-4 h-4" /> },
    { id: 'loadout', label: L.loadout, icon: <Shield className="w-4 h-4" /> },
    { id: 'weapon_shop', label: L.weaponShop, icon: <ShoppingBag className="w-4 h-4" /> },
    { id: 'characters', label: L.characterShop, icon: <UserCheck className="w-4 h-4" /> },
    { id: 'skins', label: L.skins, icon: <Palette className="w-4 h-4" /> },
    { id: 'missions', label: L.missions, icon: <Target className="w-4 h-4" /> },
    { id: 'daily', label: L.daily, icon: <Gift className="w-4 h-4" /> },
    { id: 'battle_pass', label: L.battlePass, icon: <Award className="w-4 h-4" /> },
    { id: 'settings', label: L.settings, icon: <SettingsIcon className="w-4 h-4" /> },
    { id: 'profile', label: L.profile, icon: <User className="w-4 h-4" /> },
  ];

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#0b0d10] text-[#e5e9f0]"
      onPointerDown={() => soundEngine.unlock()}
    >
      {/* Dedicated isolated WebGL 3D Canvas Container */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0 w-full h-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 bg-[#0b0d10] flex items-center justify-center p-6 text-center">
          <div>
            <h2 className="font-display text-2xl font-bold text-orange-400">Graphics Context Lost</h2>
            <p className="text-sm text-slate-300 mt-2">Tap below to restore the 3D viewport.</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-5 py-2.5 rounded bg-orange-500 text-black font-display font-bold text-sm"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}

      {/* Portrait Mobile Horizontal Orientation Tip */}
      {isPortraitMobile && !dismissRotate && (
        <div className="fixed top-2 left-2 right-2 z-50 flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-orange-500 text-black text-xs font-semibold shadow-lg">
          <div className="flex items-center gap-2">
            <RotateCw className="w-4 h-4 shrink-0" />
            <span>Rotate horizontally for the best landscape combat view.</span>
          </div>
          <button
            onClick={handleEnterLandscapeFullscreen}
            className="px-2.5 py-1 rounded bg-black text-white text-[11px] shrink-0"
          >
            Landscape
          </button>
        </div>
      )}

      {/* Toast Notifications */}
      {toast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded bg-[#14181f] border border-orange-500/80 text-xs font-semibold text-white shadow-lg pointer-events-none">
          {toast}
        </div>
      )}

      {/* Active Match Tactical HUD */}
      {matchState && profile && (
        <MatchHud
          engineRef={engineRef}
          matchState={matchState}
          hud={hud}
          localPlayerId={profile.id}
          showTouchControls={showTouchControls}
          cameraMode={settings.cameraMode}
          targetRadius={settings.targetRadius}
          crosshairStyle={crosshairStyle}
          matchEndReward={matchEndReward}
          onToggleCamera={() => setSettings((s) => ({ ...s, cameraMode: s.cameraMode === 'fp' ? 'tp' : 'fp' }))}
          onLeaveMatch={handleLeaveMatch}
          onPlayAgain={handlePlayAgain}
        />
      )}

      {/* Main Menu & Lobby Overlay (Horizontal Landscape Layout) */}
      {!matchState && (
        <div className="fixed inset-0 z-10 flex flex-col pointer-events-none">
          {/* Top Tactical Header */}
          <header className="flex items-center justify-between gap-4 px-4 py-2 bg-[#0b0d10]/85 border-b border-slate-700/60 pointer-events-auto shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-2 h-6 bg-orange-500 rounded-sm shrink-0" />
              <div className="min-w-0">
                <div className="font-display text-sm sm:text-base font-bold tracking-wider text-white whitespace-nowrap truncate">
                  OPERATION SHADOW STRIKE
                </div>
                <div className="text-[10px] text-slate-400 hidden sm:block whitespace-nowrap">
                  {CURRENT_SEASON} · <span className="text-emerald-400">{L.autoFireOn}</span>
                </div>
              </div>
            </div>

            {profile && (
              <div className="flex items-center gap-3 sm:gap-4 text-xs shrink-0">
                <button
                  onClick={() => setTab('profile')}
                  className="hidden md:flex items-center gap-2 text-left hover:opacity-85 cursor-pointer"
                >
                  <div>
                    <div className="font-semibold text-white leading-tight">{profile.username}</div>
                    <div className="text-[10px]" style={{ color: rank?.color }}>
                      Lv.{profile.level} · {rank?.name}
                    </div>
                  </div>
                  <div className="w-16 h-1.5 bg-slate-800 rounded overflow-hidden">
                    <div className="h-full bg-sky-400" style={{ width: `${Math.min(100, (profile.xp / nextXp) * 100)}%` }} />
                  </div>
                </button>

                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#14181f] border border-amber-500/40 font-mono-num text-amber-300 font-bold">
                  <Coins className="w-3.5 h-3.5" />
                  <span>{profile.coins.toLocaleString()}</span>
                </div>

                <button
                  onClick={() => setMuted((m) => !m)}
                  className="p-1.5 rounded bg-[#14181f] border border-slate-700 text-slate-300 hover:border-slate-500 cursor-pointer"
                  aria-label="Toggle Audio"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={handleEnterLandscapeFullscreen}
                  className="hidden sm:flex p-1.5 rounded bg-[#14181f] border border-slate-700 text-slate-300 hover:border-slate-500 cursor-pointer"
                  aria-label="Fullscreen"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </header>

          {/* Horizontal Body: Compact Left Rail + Active Content Area */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Compact Left Navigation Rail */}
            <nav className="w-14 sm:w-44 bg-[#0b0d10]/82 border-r border-slate-700/60 flex flex-col py-2 px-1.5 gap-0.5 overflow-y-auto tactical-scroll pointer-events-auto shrink-0">
              {navItems.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      soundEngine.playUiClick();
                      setTab(item.id);
                    }}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-orange-500 text-black font-bold'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="hidden sm:inline truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right Main Viewport Area */}
            <main className="flex-1 min-w-0 min-h-0 p-3 sm:p-4 overflow-hidden flex flex-col">
              {tab === 'play' && (
                <div className="flex-1 flex flex-col justify-between pointer-events-none">
                  <div className="max-w-md bg-[#0b0d10]/72 border border-slate-700/60 rounded-lg p-4 pointer-events-auto">
                    <div className="text-[11px] font-semibold text-orange-400">
                      Cross-Platform 3D Tactical Shooter
                    </div>
                    <h1 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight mt-0.5">
                      Deploy Into The Zone
                    </h1>
                    <p className="text-xs text-slate-300 mt-1.5">
                      Real-time private rooms across Android, iPhone, Tablet, and Desktop. Always-on automatic shooting handles fire while you master positioning and tactics.
                    </p>
                    {profile && (
                      <div className="flex items-center gap-3 text-[11px] text-slate-300 mt-3 pt-2.5 border-t border-slate-700/60">
                        <span>Operator: <strong className="text-white">{CHARACTER_MAP[profile.equippedCharacter]?.name}</strong></span>
                        <span>·</span>
                        <span>Weapon: <strong className="text-sky-300">{WEAPON_MAP[profile.equippedPrimary]?.name}</strong></span>
                      </div>
                    )}
                  </div>

                  {/* Primary Action Dock pinned bottom-left, leaving operator & helicopter unobstructed */}
                  <div className="flex flex-wrap items-center gap-2.5 pointer-events-auto">
                    <button
                      onClick={() => {
                        soundEngine.playUiClick();
                        sendWS({ type: 'quick_match', mode: 'survival', mapId: selectedMap });
                      }}
                      className="flex items-center gap-2 px-6 py-3 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 shadow-lg cursor-pointer"
                    >
                      <Crosshair className="w-4 h-4" />
                      Play Survival Waves
                    </button>
                    <button
                      onClick={() => {
                        soundEngine.playUiClick();
                        setTab('multiplayer');
                      }}
                      className="flex items-center gap-2 px-5 py-3 rounded-md bg-[#14181f]/95 border border-sky-400/70 text-sky-100 font-display font-bold text-sm hover:bg-sky-500/25 cursor-pointer"
                    >
                      <Users className="w-4 h-4" />
                      Private Room / Co-op
                    </button>
                    <button
                      onClick={() => {
                        soundEngine.playUiClick();
                        setTab('arena');
                      }}
                      className="px-4 py-3 rounded-md bg-[#14181f]/90 border border-slate-600 text-xs font-semibold text-slate-200 hover:border-slate-400 cursor-pointer"
                    >
                      Map: {MAPS.find((m) => m.id === selectedMap)?.name}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'multiplayer' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <MultiplayerPanel
                    connected={wsConnected}
                    room={room}
                    playerId={profile.id}
                    selectedMode={selectedMode}
                    selectedMap={selectedMap}
                    errorMsg={errorMsg}
                    onCreateRoom={(mode, mapId, isPrivate) =>
                      sendWS({ type: 'create_room', mode, mapId, isPrivate })
                    }
                    onJoinRoom={(code) => sendWS({ type: 'join_room', code })}
                    onQuickMatch={(mode, mapId) => sendWS({ type: 'quick_match', mode, mapId })}
                    onToggleReady={() => sendWS({ type: 'toggle_ready' })}
                    onSwitchTeam={(team: Team) => sendWS({ type: 'switch_team', team })}
                    onUpdateRoom={(opts) => sendWS({ type: 'update_room', ...opts })}
                    onKickPlayer={(targetId) => sendWS({ type: 'kick_player', targetId })}
                    onStartMatch={() => sendWS({ type: 'start_match' })}
                    onLeaveRoom={() => sendWS({ type: 'leave_room' })}
                  />
                </div>
              )}

              {tab === 'arena' && (
                <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto tactical-scroll pr-1 pointer-events-auto">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 shrink-0">
                    {GAME_MODES.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setSelectedMode(m.id)}
                        className={`p-2.5 rounded-md border text-left cursor-pointer ${
                          selectedMode === m.id
                            ? 'bg-orange-500/20 border-orange-400 text-white'
                            : 'bg-[#14181f]/90 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="font-display font-bold text-xs">{m.name}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{m.description}</div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {MAPS.map((m) => {
                      const active = selectedMap === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() => setSelectedMap(m.id)}
                          className={`group relative rounded-lg overflow-hidden border text-left h-36 sm:h-40 cursor-pointer ${
                            active ? 'border-orange-500 ring-1 ring-orange-500' : 'border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          <img
                            src={m.imageUrl}
                            alt={m.name}
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                          <div className="absolute bottom-2.5 left-3 right-3">
                            <div className="flex items-center justify-between">
                              <span className="font-display font-bold text-base text-white">{m.name}</span>
                              {active && <span className="text-[10px] font-bold text-orange-400">Selected</span>}
                            </div>
                            <p className="text-[11px] text-slate-300 line-clamp-1">{m.tagline}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex justify-end gap-2 mt-1">
                    <button
                      onClick={() => {
                        if (selectedMode === 'private') {
                          sendWS({ type: 'create_room', mode: 'private', mapId: selectedMap, isPrivate: true });
                          setTab('multiplayer');
                        } else {
                          sendWS({ type: 'quick_match', mode: selectedMode, mapId: selectedMap });
                          if (selectedMode !== 'survival') setTab('multiplayer');
                        }
                      }}
                      className="px-6 py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 cursor-pointer"
                    >
                      Deploy · {GAME_MODES.find((g) => g.id === selectedMode)?.shortName} on {MAPS.find((x) => x.id === selectedMap)?.name}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'loadout' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <LoadoutPanel
                    profile={profile}
                    busy={busy}
                    onBuyWeapon={handleBuyWeapon}
                    onUpgradeWeapon={handleUpgradeWeapon}
                    onBuyCharacter={handleBuyCharacter}
                    onBuySkin={handleBuySkin}
                    onEquipLoadout={handleEquipLoadout}
                  />
                </div>
              )}

              {tab === 'weapon_shop' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <WeaponShopPanel
                    profile={profile}
                    busy={busy}
                    onBuyWeapon={handleBuyWeapon}
                    onUpgradeWeapon={handleUpgradeWeapon}
                    onBuyCharacter={handleBuyCharacter}
                    onBuySkin={handleBuySkin}
                    onEquipLoadout={handleEquipLoadout}
                  />
                </div>
              )}

              {tab === 'characters' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <CharacterShopPanel
                    profile={profile}
                    busy={busy}
                    onBuyWeapon={handleBuyWeapon}
                    onUpgradeWeapon={handleUpgradeWeapon}
                    onBuyCharacter={handleBuyCharacter}
                    onBuySkin={handleBuySkin}
                    onEquipLoadout={handleEquipLoadout}
                  />
                </div>
              )}

              {tab === 'skins' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <SkinsPanel
                    profile={profile}
                    busy={busy}
                    onBuyWeapon={handleBuyWeapon}
                    onUpgradeWeapon={handleUpgradeWeapon}
                    onBuyCharacter={handleBuyCharacter}
                    onBuySkin={handleBuySkin}
                    onEquipLoadout={handleEquipLoadout}
                  />
                </div>
              )}

              {tab === 'missions' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <MissionsPanel profile={profile} busy={busy} onClaimMission={handleClaimMission} />
                </div>
              )}

              {tab === 'daily' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <DailyRewardsPanel profile={profile} busy={busy} onClaimDaily={handleClaimDaily} />
                </div>
              )}

              {tab === 'battle_pass' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <BattlePassPanel profile={profile} busy={busy} onClaimTier={handleClaimTier} />
                </div>
              )}

              {tab === 'settings' && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <SettingsPanel
                    settings={settings}
                    showTouchControls={showTouchControls}
                    crosshairStyle={crosshairStyle}
                    language={language}
                    onChangeSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
                    onChangeTouch={setShowTouchControls}
                    onChangeCrosshair={setCrosshairStyle}
                    onChangeLanguage={setLanguage}
                  />
                </div>
              )}

              {tab === 'profile' && profile && (
                <div className="flex-1 min-h-0 pointer-events-auto">
                  <ProfilePanel profile={profile} onAuthUpgrade={handleAuthUpgrade} />
                </div>
              )}
            </main>
          </div>
        </div>
      )}
    </div>
  );
}
