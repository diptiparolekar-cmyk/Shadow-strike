import React, { useEffect, useState } from 'react';
import {
  BATTLE_PASS_TIERS,
  CURRENT_SEASON,
  DAILY_REWARDS,
  MISSIONS,
  getRankForLevel,
  getXpForNextLevel,
  type LanguageCode,
} from '../shared/catalog.ts';
import type { LeaderboardEntry, PlayerProfile } from '../shared/protocol.ts';
import type { EngineSettings } from '../game/engine.ts';
import { recommendGraphicsQuality, type GraphicsQuality } from '../game/performance.ts';
import { apiRequest } from './api.ts';

export const MissionsPanel: React.FC<{
  profile: PlayerProfile;
  busy: boolean;
  onClaimMission: (id: string) => void;
}> = ({ profile, busy, onClaimMission }) => {
  const progressFor = (metric: string): number => {
    const map: Record<string, number> = {
      kills: profile.stats.kills,
      matches: profile.stats.matches,
      wins: profile.stats.wins,
      survival_waves: profile.stats.survivalWaves,
      headshots: profile.stats.headshots,
      assists: profile.stats.assists,
      grenade_kills: profile.stats.grenadeKills,
      upgrades: profile.stats.upgrades,
    };
    return map[metric] || 0;
  };

  return (
    <div className="h-full overflow-y-auto tactical-scroll grid grid-cols-1 md:grid-cols-3 gap-3 pr-1">
      {(['daily', 'weekly', 'achievement'] as const).map((period) => (
        <div key={period} className="space-y-2">
          <h3 className="font-display text-sm font-bold text-orange-400 capitalize">{period} Missions</h3>
          {MISSIONS.filter((m) => m.period === period).map((m) => {
            const cur = Math.min(m.goal, progressFor(m.metric));
            const done = cur >= m.goal;
            const claimed = profile.claimedMissions.includes(m.id);
            return (
              <div key={m.id} className="p-3 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="font-display font-bold text-sm text-white">{m.title}</div>
                    <div className="text-[11px] text-slate-400">{m.description}</div>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-300 shrink-0">
                    {cur}/{m.goal}
                  </span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                  <div className="h-full bg-emerald-400" style={{ width: `${(cur / m.goal) * 100}%` }} />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-amber-300 font-mono-num">
                    +{m.coinReward} Coins · +{m.xpReward} XP
                  </span>
                  {claimed ? (
                    <span className="text-emerald-400 font-semibold">Claimed</span>
                  ) : (
                    <button
                      disabled={!done || busy}
                      onClick={() => onClaimMission(m.id)}
                      className="px-2.5 py-1 rounded bg-orange-500 text-black font-bold disabled:opacity-35 cursor-pointer"
                    >
                      Claim
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

export const DailyRewardsPanel: React.FC<{
  profile: PlayerProfile;
  busy: boolean;
  onClaimDaily: () => void;
}> = ({ profile, busy, onClaimDaily }) => {
  const today = new Date().toISOString().slice(0, 10);
  const claimedToday = profile.lastDailyClaimDate === today;
  const nextDay = (profile.dailyStreak % 7) + 1;

  return (
    <div className="h-full flex flex-col gap-3 overflow-y-auto tactical-scroll pr-1">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80">
        <div>
          <h3 className="font-display text-lg font-bold text-white">7-Day Tactical Login Rewards</h3>
          <p className="text-xs text-slate-400">
            Current Streak: Day {profile.dailyStreak}/7 · Server-validated daily bonus
          </p>
        </div>
        <button
          disabled={claimedToday || busy}
          onClick={onClaimDaily}
          className="px-5 py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 disabled:opacity-40 cursor-pointer"
        >
          {claimedToday ? 'Already Claimed Today' : `Claim Day ${nextDay} Reward`}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
        {DAILY_REWARDS.map((r) => {
          const isClaimed = r.day <= profile.dailyStreak && !(profile.dailyStreak === 7 && !claimedToday);
          const isNext = r.day === nextDay && !claimedToday;
          return (
            <div
              key={r.day}
              className={`p-3 rounded-lg border text-center flex flex-col justify-between min-h-[118px] ${
                isNext
                  ? 'bg-orange-500/15 border-orange-400'
                  : isClaimed
                    ? 'bg-emerald-500/10 border-emerald-500/50'
                    : 'bg-[#14181f]/90 border-slate-700/70'
              }`}
            >
              <div className="text-[11px] font-mono-num text-slate-400">Day {r.day}</div>
              <div className="font-display font-bold text-xs text-white leading-snug">{r.label}</div>
              <div className="text-[10px] font-mono-num text-sky-300">+{r.xp} XP</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const BattlePassPanel: React.FC<{
  profile: PlayerProfile;
  busy: boolean;
  onClaimTier: (level: number) => void;
}> = ({ profile, busy, onClaimTier }) => {
  const currentTier = Math.min(50, Math.floor(profile.battlePassXp / 450));

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#14181f]/95 border border-slate-700/80 shrink-0">
        <div>
          <h3 className="font-display text-lg font-bold text-white">{CURRENT_SEASON} · Free Battle Pass</h3>
          <p className="text-xs text-slate-400">
            50 Progression Levels · Tier {currentTier}/50 · {profile.battlePassXp.toLocaleString()} XP
          </p>
        </div>
        <div className="w-48 h-2.5 bg-slate-800 rounded overflow-hidden">
          <div className="h-full bg-orange-500" style={{ width: `${Math.min(100, (currentTier / 50) * 100)}%` }} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto tactical-scroll grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 pr-1">
        {BATTLE_PASS_TIERS.map((t) => {
          const unlocked = profile.battlePassXp >= t.xpRequired;
          const claimed = profile.battlePassClaimed.includes(t.level);
          return (
            <div
              key={t.level}
              className={`p-2.5 rounded-md border flex flex-col justify-between gap-1.5 ${
                claimed
                  ? 'bg-emerald-500/10 border-emerald-500/50'
                  : unlocked
                    ? 'bg-orange-500/15 border-orange-400'
                    : 'bg-[#14181f]/85 border-slate-700/70'
              }`}
            >
              <div className="flex justify-between text-[10px] font-mono-num">
                <span className="text-slate-400">LV.{t.level}</span>
                <span className="text-slate-500">{t.xpRequired} XP</span>
              </div>
              <div className="font-display font-bold text-xs text-white leading-tight">{t.label}</div>
              {claimed ? (
                <span className="text-[10px] text-emerald-400 font-semibold">Claimed</span>
              ) : (
                <button
                  disabled={!unlocked || busy}
                  onClick={() => onClaimTier(t.level)}
                  className="py-1 rounded text-[11px] font-bold bg-orange-500 text-black disabled:opacity-30 cursor-pointer"
                >
                  {unlocked ? 'Claim' : 'Locked'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const SettingsPanel: React.FC<{
  settings: EngineSettings;
  showTouchControls: boolean;
  crosshairStyle: 'tactical' | 'dot' | 'chevron';
  language: LanguageCode;
  onChangeSettings: (next: Partial<EngineSettings>) => void;
  onChangeTouch: (show: boolean) => void;
  onChangeCrosshair: (style: 'tactical' | 'dot' | 'chevron') => void;
  onChangeLanguage: (lang: LanguageCode) => void;
}> = ({
  settings,
  showTouchControls,
  crosshairStyle,
  language,
  onChangeSettings,
  onChangeTouch,
  onChangeCrosshair,
  onChangeLanguage,
}) => {
  const recommended = recommendGraphicsQuality();

  return (
    <div className="h-full overflow-y-auto tactical-scroll grid grid-cols-1 md:grid-cols-2 gap-3 pr-1 content-start">
      <div className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-3">
        <h3 className="font-display text-base font-bold text-white">Graphics & Performance</h3>
        <div>
          <label className="block text-xs text-slate-400 mb-1">
            Quality (Recommended: <span className="capitalize text-sky-300">{recommended}</span>)
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['low', 'medium', 'ultra'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                onClick={() => onChangeSettings({ graphics: q })}
                className={`py-2 rounded text-xs font-semibold capitalize border cursor-pointer ${
                  settings.graphics === q
                    ? 'bg-orange-500 border-orange-400 text-black'
                    : 'bg-[#0b0d10] border-slate-700 text-slate-300'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">FPS Cap</label>
          <div className="grid grid-cols-3 gap-2">
            {([30, 60, 120] as const).map((fps) => (
              <button
                key={fps}
                onClick={() => onChangeSettings({ fpsCap: fps })}
                className={`py-1.5 rounded text-xs font-mono-num font-semibold border cursor-pointer ${
                  settings.fpsCap === fps
                    ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                    : 'bg-[#0b0d10] border-slate-700 text-slate-300'
                }`}
              >
                {fps} FPS
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Camera Perspective</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onChangeSettings({ cameraMode: 'fp' })}
              className={`py-2 rounded text-xs font-semibold border cursor-pointer ${
                settings.cameraMode === 'fp'
                  ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                  : 'bg-[#0b0d10] border-slate-700 text-slate-300'
              }`}
            >
              First-Person (1P)
            </button>
            <button
              onClick={() => onChangeSettings({ cameraMode: 'tp' })}
              className={`py-2 rounded text-xs font-semibold border cursor-pointer ${
                settings.cameraMode === 'tp'
                  ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                  : 'bg-[#0b0d10] border-slate-700 text-slate-300'
              }`}
            >
              Third-Person (3P)
            </button>
          </div>
        </div>

        <div className="space-y-2 pt-1 border-t border-slate-700/70">
          <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
            <span>
              <span className="font-semibold text-amber-300">Ray Tracing</span>
              <span className="block text-[10px] text-slate-400">
                Real-time reflections, GI bounce glow &amp; volumetric sun shafts
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.rayTracing}
              onChange={(e) => onChangeSettings({ rayTracing: e.target.checked })}
              className="w-4 h-4 accent-orange-500 shrink-0"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
            <span>
              <span className="font-semibold text-orange-300">Sunset Atmosphere &amp; Soft Shadows</span>
              <span className="block text-[10px] text-slate-400">
                Golden-hour sky dome, warm/cool lighting &amp; soft-edge PCF shadows
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.sunsetLighting}
              onChange={(e) => onChangeSettings({ sunsetLighting: e.target.checked })}
              className="w-4 h-4 accent-orange-500 shrink-0"
            />
          </label>
        </div>

        <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/40 text-xs">
          <div className="font-semibold text-emerald-300">Automatic Shooting: Permanently Enabled</div>
          <p className="text-slate-300 mt-0.5">
            Targets valid visible enemies inside your targeting ring and fires automatically. Never fires through walls.
          </p>
        </div>
      </div>

      <div className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-3">
        <h3 className="font-display text-base font-bold text-white">Controls, Targeting & Audio</h3>
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-400">Camera Sensitivity</span>
            <span className="font-mono-num text-white">{settings.sensitivity.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={2.4}
            step={0.05}
            value={settings.sensitivity}
            onChange={(e) => onChangeSettings({ sensitivity: Number(e.target.value) })}
            className="w-full accent-orange-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-400">Auto-Fire Targeting Radius</span>
            <span className="font-mono-num text-white">{Math.round(settings.targetRadius * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.12}
            max={0.36}
            step={0.01}
            value={settings.targetRadius}
            onChange={(e) => onChangeSettings({ targetRadius: Number(e.target.value) })}
            className="w-full accent-orange-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">SFX Volume</span>
              <span className="font-mono-num text-white">{Math.round(settings.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => onChangeSettings({ sfxVolume: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">Music Volume</span>
              <span className="font-mono-num text-white">{Math.round(settings.musicVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => onChangeSettings({ musicVolume: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Crosshair Style</label>
            <select
              value={crosshairStyle}
              onChange={(e) => onChangeCrosshair(e.target.value as 'tactical' | 'dot' | 'chevron')}
              className="w-full px-2.5 py-2 rounded bg-[#0b0d10] border border-slate-600 text-xs text-white"
            >
              <option value="tactical">Tactical Cross</option>
              <option value="dot">Precision Dot</option>
              <option value="chevron">Chevron</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
              className="w-full px-2.5 py-2 rounded bg-[#0b0d10] border border-slate-600 text-xs text-white"
            >
              <option value="en">English</option>
              <option value="es">Español</option>
              <option value="hi">हिन्दी</option>
              <option value="fr">Français</option>
            </select>
          </div>
        </div>

        <label className="flex items-center justify-between text-xs text-slate-300 pt-1 cursor-pointer">
          <span>Show Mobile Touch Controls</span>
          <input
            type="checkbox"
            checked={showTouchControls}
            onChange={(e) => onChangeTouch(e.target.checked)}
            className="w-4 h-4 accent-orange-500"
          />
        </label>
      </div>
    </div>
  );
};

export const ProfilePanel: React.FC<{
  profile: PlayerProfile;
  onAuthUpgrade: (mode: 'register' | 'login', username: string, password: string) => Promise<void>;
}> = ({ profile, onAuthUpgrade }) => {
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState(profile.username);
  const [password, setPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    apiRequest<{ leaderboard: LeaderboardEntry[] }>('/api/leaderboard')
      .then((res) => setLeaderboard(res.leaderboard || []))
      .catch(() => {});
  }, [profile.stats.kills]);

  const rank = getRankForLevel(profile.level);
  const nextXp = getXpForNextLevel(profile.level);
  const kd = profile.stats.deaths > 0 ? (profile.stats.kills / profile.stats.deaths).toFixed(2) : profile.stats.kills.toFixed(2);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await onAuthUpgrade(authMode, username, password);
      setPassword('');
      setStatusMsg(authMode === 'register' ? 'Account secured on server!' : 'Signed in successfully.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  return (
    <div className="h-full grid grid-cols-1 md:grid-cols-12 gap-3 overflow-y-auto tactical-scroll pr-1">
      <div className="md:col-span-5 space-y-3">
        <div className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-display text-xl font-bold text-white">{profile.username}</div>
              <div className="text-xs font-semibold" style={{ color: rank.color }}>
                {rank.name} · {rank.division}
              </div>
            </div>
            <div className="text-right font-mono-num">
              <div className="text-xs text-slate-400">Level</div>
              <div className="text-xl font-bold text-white">{profile.level}</div>
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[11px] font-mono-num text-slate-400 mb-1">
              <span>XP</span>
              <span>
                {profile.xp} / {nextXp}
              </span>
            </div>
            <div className="h-2 bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-sky-400" style={{ width: `${Math.min(100, (profile.xp / nextXp) * 100)}%` }} />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center pt-1">
            {[
              { label: 'Kills', val: profile.stats.kills },
              { label: 'Wins', val: profile.stats.wins },
              { label: 'K/D', val: kd },
              { label: 'Best Wv', val: profile.stats.bestWave },
            ].map((s) => (
              <div key={s.label} className="p-2 rounded bg-[#0b0d10] border border-slate-800">
                <div className="text-[10px] text-slate-400">{s.label}</div>
                <div className="font-mono-num font-bold text-sm text-white">{s.val}</div>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-sm font-bold text-white">
              {profile.hasPassword ? 'Switch Account' : 'Save Progress Across Devices'}
            </h4>
            <div className="flex gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  authMode === 'register' ? 'border-orange-400 text-orange-300' : 'border-slate-700 text-slate-400'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  authMode === 'login' ? 'border-sky-400 text-sky-300' : 'border-slate-700 text-slate-400'
                }`}
              >
                Sign In
              </button>
            </div>
          </div>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Callsign"
            className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-xs text-white"
            required
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-xs text-white"
            required
          />
          <button
            type="submit"
            className="w-full py-2 rounded bg-orange-500 text-black font-display font-bold text-xs hover:bg-orange-400 cursor-pointer"
          >
            {authMode === 'register' ? 'Secure Account' : 'Sign In'}
          </button>
          {statusMsg && <div className="text-[11px] text-sky-300">{statusMsg}</div>}
        </form>
      </div>

      <div className="md:col-span-7 space-y-3">
        <div className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80">
          <h4 className="font-display text-sm font-bold text-white mb-2">Global Top Operators</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-1.5 pr-2">#</th>
                  <th className="py-1.5 pr-2">Operator</th>
                  <th className="py-1.5 pr-2 text-right">Lv</th>
                  <th className="py-1.5 pr-2 text-right">Kills</th>
                  <th className="py-1.5 pr-2 text-right">Wins</th>
                  <th className="py-1.5 text-right">K/D</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-3 text-slate-500 text-center">
                      No operators ranked yet. Complete a match to appear here.
                    </td>
                  </tr>
                ) : (
                  leaderboard.slice(0, 8).map((row, idx) => (
                    <tr key={row.username}>
                      <td className="py-1.5 pr-2 font-mono-num text-slate-400">{idx + 1}</td>
                      <td className="py-1.5 pr-2 font-medium text-white">{row.username}</td>
                      <td className="py-1.5 pr-2 text-right font-mono-num text-slate-300">{row.level}</td>
                      <td className="py-1.5 pr-2 text-right font-mono-num text-emerald-400">{row.kills}</td>
                      <td className="py-1.5 pr-2 text-right font-mono-num text-amber-300">{row.wins}</td>
                      <td className="py-1.5 text-right font-mono-num text-sky-300">{row.kd}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80">
          <h4 className="font-display text-sm font-bold text-white mb-2">Recent Match History</h4>
          {profile.matchHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No matches played yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto tactical-scroll">
              {profile.matchHistory.slice(0, 6).map((h) => (
                <div key={h.id} className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded bg-[#0b0d10] border border-slate-800">
                  <div>
                    <span className={h.result === 'victory' ? 'text-emerald-400 font-semibold capitalize' : 'text-orange-400 font-semibold capitalize'}>
                      {h.result}
                    </span>
                    <span className="text-slate-400 ml-2">{h.mode.replace('_', ' ')}</span>
                  </div>
                  <div className="font-mono-num text-slate-300">
                    {h.kills}/{h.deaths}/{h.assists} · <span className="text-amber-300">+{h.coinsEarned}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
