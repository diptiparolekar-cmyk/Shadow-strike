import React, { useState } from 'react';
import { Copy, Check, Share2, Users, Play, LogOut, Smartphone, Monitor, Crown, X } from 'lucide-react';
import { GAME_MODES, GAME_MODE_MAP, MAPS, type GameModeId, type MapId } from '../shared/catalog.ts';
import type { RoomInfo, Team } from '../shared/protocol.ts';

interface MultiplayerPanelProps {
  connected: boolean;
  room: RoomInfo | null;
  playerId: string;
  selectedMode: GameModeId;
  selectedMap: MapId;
  errorMsg: string | null;
  onCreateRoom: (mode: GameModeId, mapId: MapId, isPrivate: boolean) => void;
  onJoinRoom: (code: string) => void;
  onQuickMatch: (mode: GameModeId, mapId: MapId) => void;
  onToggleReady: () => void;
  onSwitchTeam: (team: Team) => void;
  onUpdateRoom: (opts: { mode?: GameModeId; mapId?: MapId; scoreLimit?: number }) => void;
  onKickPlayer: (targetId: string) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
}

export const MultiplayerPanel: React.FC<MultiplayerPanelProps> = ({
  connected,
  room,
  playerId,
  selectedMode,
  selectedMap,
  errorMsg,
  onCreateRoom,
  onJoinRoom,
  onQuickMatch,
  onToggleReady,
  onSwitchTeam,
  onUpdateRoom,
  onKickPlayer,
  onStartMatch,
  onLeaveRoom,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const inviteUrl = room
    ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
    : '';

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored if permissions restricted
    }
    if (which === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleShare = async () => {
    if (!room) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Operation Shadow Strike',
          text: `Join my Operation Shadow Strike room! Code: ${room.code}`,
          url: inviteUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    copyText(inviteUrl, 'link');
  };

  if (room) {
    const isHost = room.hostId === playerId;
    const modeDef = GAME_MODE_MAP[room.mode];
    const local = room.players.find((p) => p.id === playerId);

    return (
      <div className="h-full flex flex-col gap-3 overflow-y-auto tactical-scroll pr-1">
        {/* Room header with 6-character code & invite */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80">
          <div>
            <div className="text-[11px] text-slate-400">
              {room.isPrivate ? 'Private Room' : 'Public Lobby'} · {room.players.length}/{room.maxPlayers} Operators
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="font-mono-num text-2xl font-bold tracking-[0.18em] text-orange-400">
                {room.code}
              </span>
              <button
                onClick={() => copyText(room.code, 'code')}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 border border-slate-600 text-xs text-slate-200 hover:border-orange-400 cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
              <button
                onClick={handleShare}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/20 border border-sky-400/60 text-xs text-sky-200 hover:bg-sky-500/30 cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
                {copiedLink ? 'Link Copied' : 'Invite Link'}
              </button>
            </div>
          </div>

          <button
            onClick={onLeaveRoom}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-slate-800 border border-slate-600 text-xs text-slate-200 hover:border-red-400 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave Room
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-0">
          {/* Player list */}
          <div className="md:col-span-7 flex flex-col gap-2 p-3.5 rounded-lg bg-[#14181f]/90 border border-slate-700/70">
            <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
              <span className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-400" />
                Squad Roster
              </span>
              {modeDef.teamBased && (
                <div className="flex gap-1">
                  <button
                    onClick={() => onSwitchTeam('alpha')}
                    className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                      local?.team === 'alpha' ? 'bg-sky-500/25 border-sky-400 text-sky-200' : 'border-slate-700 text-slate-400'
                    }`}
                  >
                    Join Alpha
                  </button>
                  <button
                    onClick={() => onSwitchTeam('bravo')}
                    className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                      local?.team === 'bravo' ? 'bg-orange-500/25 border-orange-400 text-orange-200' : 'border-slate-700 text-slate-400'
                    }`}
                  >
                    Join Bravo
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5 overflow-y-auto tactical-scroll">
              {room.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 rounded-md bg-[#0d1117] border border-slate-700/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {p.device === 'mobile' ? (
                      <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
                    ) : (
                      <Monitor className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-white truncate">
                        {p.username}
                        {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Lv.{p.level} · {p.device === 'mobile' ? 'Mobile' : 'Desktop'} ·{' '}
                        <span className={p.team === 'alpha' ? 'text-sky-300' : p.team === 'bravo' ? 'text-orange-300' : 'text-slate-300'}>
                          {p.team.toUpperCase()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-semibold ${p.ready ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {p.ready ? 'Ready' : 'Not Ready'}
                    </span>
                    {isHost && p.id !== playerId && (
                      <button
                        onClick={() => onKickPlayer(p.id)}
                        className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-300 cursor-pointer"
                        title="Remove player"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {room.players.length < 2 && room.mode !== 'survival' && (
                <div className="px-3 py-3 rounded-md border border-dashed border-slate-700 text-xs text-slate-400 text-center">
                  Share room code <span className="font-mono-num text-orange-400 font-bold">{room.code}</span> or Invite Link to play together across Android, iPhone, and Desktop. You can also launch immediately to test the map.
                </div>
              )}
            </div>
          </div>

          {/* Host Controls & Match Launch */}
          <div className="md:col-span-5 flex flex-col justify-between gap-3 p-3.5 rounded-lg bg-[#14181f]/90 border border-slate-700/70">
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Game Mode</label>
                <select
                  value={room.mode}
                  disabled={!isHost}
                  onChange={(e) => onUpdateRoom({ mode: e.target.value as GameModeId })}
                  className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white disabled:opacity-60"
                >
                  {GAME_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Map</label>
                <select
                  value={room.mapId}
                  disabled={!isHost}
                  onChange={(e) => onUpdateRoom({ mapId: e.target.value as MapId })}
                  className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white disabled:opacity-60"
                >
                  {MAPS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Score Target</label>
                <select
                  value={room.scoreLimit}
                  disabled={!isHost}
                  onChange={(e) => onUpdateRoom({ scoreLimit: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white disabled:opacity-60"
                >
                  {[10, 15, 20, 30, 50].map((v) => (
                    <option key={v} value={v}>
                      {v} Eliminations
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={onToggleReady}
                className={`flex-1 py-2.5 rounded-md text-sm font-semibold border cursor-pointer ${
                  local?.ready
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-slate-800 border-slate-600 text-slate-200'
                }`}
              >
                {local?.ready ? 'Ready' : 'Mark Ready'}
              </button>
              {isHost && (
                <button
                  onClick={onStartMatch}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  Start Match
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto tactical-scroll pr-1">
      <div className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80 flex flex-col justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-bold text-white">Create Private Room</h3>
          <p className="text-xs text-slate-400 mt-1">
            Generate a real 6-character room code for Android, iPhone, Tablet, and Desktop players. Real-time server-authoritative combat with zero fake bots.
          </p>
          <div className="mt-4 space-y-2 text-xs text-slate-300">
            <div className="flex justify-between py-1 border-b border-slate-800">
              <span className="text-slate-400">Selected Mode</span>
              <span className="font-semibold text-white">{GAME_MODE_MAP[selectedMode].name}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-800">
              <span className="text-slate-400">Selected Map</span>
              <span className="font-semibold text-white">{MAPS.find((m) => m.id === selectedMap)?.name}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-400">Server Status</span>
              <span className={connected ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                {connected ? 'Connected' : 'Reconnecting...'}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            disabled={!connected}
            onClick={() => onCreateRoom(selectedMode, selectedMap, true)}
            className="flex-1 py-2.5 px-4 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 disabled:opacity-45 cursor-pointer"
          >
            Create Private Room
          </button>
          <button
            disabled={!connected}
            onClick={() => onQuickMatch(selectedMode, selectedMap)}
            className="flex-1 py-2.5 px-4 rounded-md bg-sky-500/20 border border-sky-400/70 text-sky-100 font-display font-bold text-sm hover:bg-sky-500/30 disabled:opacity-45 cursor-pointer"
          >
            Quick Match
          </button>
        </div>
      </div>

      <div className="p-4 rounded-lg bg-[#14181f]/95 border border-slate-700/80 flex flex-col justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-bold text-white">Join With Room Code</h3>
          <p className="text-xs text-slate-400 mt-1">
            Enter the 6-character code shared by your squad host or open their invite link directly on your phone browser.
          </p>
          <div className="mt-4">
            <label className="block text-xs text-slate-400 mb-1.5">Room Code</label>
            <input
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="A7K9P2"
              className="w-full px-4 py-3 rounded-md bg-[#0b0d10] border border-slate-600 font-mono-num text-xl font-bold tracking-[0.25em] text-center text-white focus:outline-none focus:border-orange-500"
            />
          </div>
          {errorMsg && (
            <p className="text-xs text-red-400 mt-2">{errorMsg}</p>
          )}
        </div>
        <button
          disabled={!connected || joinCode.length < 4}
          onClick={() => onJoinRoom(joinCode)}
          className="w-full py-2.5 rounded-md bg-slate-100 text-slate-900 font-display font-bold text-sm hover:bg-white disabled:opacity-40 cursor-pointer"
        >
          Join Room
        </button>
      </div>
    </div>
  );
};
