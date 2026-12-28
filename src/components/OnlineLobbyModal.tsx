import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Globe,
  Link2,
  Lock,
  Play,
  RefreshCw,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { OnlineLobbySnapshot } from '../game/net/NetworkClient';
import { OnlineSubMode, RoomSummary } from '../game/net/protocol';
import { SKINS_CATALOG } from '../game/systems/SaveManager';
import { PlayerProfile } from '../game/types';

interface OnlineLobbyModalProps {
  lobby: OnlineLobbySnapshot;
  profile: PlayerProfile;
  initialRoomCode?: string;
  onClose: () => void;
  onUpdatePlayerName: (name: string) => void;
  onQuickMatch: (subMode: OnlineSubMode) => void;
  onCreateRoom: (isPublic: boolean, fillBots: boolean, subMode: OnlineSubMode) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onSetFillBots: (fillBots: boolean) => void;
  onSetSubMode: (subMode: OnlineSubMode) => void;
  onStartMatch: () => void;
}

export const OnlineLobbyModal: React.FC<OnlineLobbyModalProps> = ({
  lobby,
  profile,
  initialRoomCode,
  onClose,
  onUpdatePlayerName,
  onQuickMatch,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onSetFillBots,
  onSetSubMode,
  onStartMatch,
}) => {
  const [nameInput, setNameInput] = useState(profile.playerName);
  const [joinCode, setJoinCode] = useState(initialRoomCode ?? '');
  const [selectedSubMode, setSelectedSubMode] = useState<OnlineSubMode>('solo');
  const [createPublic, setCreatePublic] = useState(true);
  const [createFillBots, setCreateFillBots] = useState(true);
  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);

  const fetchRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = (await res.json()) as { rooms?: RoomSummary[] };
        setPublicRooms(Array.isArray(data.rooms) ? data.rooms : []);
      }
    } catch (err) {
      console.warn('Failed to fetch public rooms:', err);
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (!lobby.room) {
      fetchRooms();
    }
  }, [lobby.room, fetchRooms]);

  const handleCopy = async (kind: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(kind);
      window.setTimeout(() => setCopiedMode(null), 1800);
    } catch (err) {
      console.warn('Clipboard copy failed:', err);
    }
  };

  const me = lobby.players.find((p) => p.id === lobby.playerId) ?? null;
  const isHost = Boolean(me?.isHost);
  const isConnected = lobby.connectionState === 'connected';

  return (
    <div className="fixed inset-0 z-30 bg-slate-950/85 flex items-center justify-center p-4 sm:p-6">
      <div className="bg-slate-900 border border-white/15 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-950 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white tracking-wider">
                ONLINE MULTIPLAYER LOBBY
              </h2>
              <div className="flex items-center gap-3 text-xs text-slate-400 mt-0.5">
                <span className="flex items-center gap-1.5">
                  <Wifi
                    className={`w-3.5 h-3.5 ${
                      isConnected ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  {isConnected
                    ? `SERVER CONNECTED · ${lobby.pingMs > 0 ? `${lobby.pingMs}ms` : 'READY'}`
                    : lobby.connectionState === 'connecting'
                    ? 'CONNECTING TO SERVER...'
                    : 'RECONNECTING...'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex flex-col gap-5">
          {lobby.error && (
            <div className="bg-red-500/15 border border-red-400/40 text-red-200 text-sm px-4 py-2.5 rounded-lg">
              {lobby.error}
            </div>
          )}

          {/* Callsign Bar */}
          <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-400 tracking-wider">
                PLAYER CALLSIGN
              </div>
              <div className="text-xs text-slate-500">
                Visible to other players in Online rooms and kill feed
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={18}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={() => onUpdatePlayerName(nameInput)}
                className="bg-slate-900 border border-white/15 rounded-lg px-3 py-2 text-sm text-white font-semibold w-48 focus:outline-none focus:border-sky-400"
                placeholder="Enter name..."
              />
              <button
                type="button"
                onClick={() => onUpdatePlayerName(nameInput)}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>

          {!lobby.room ? (
            <>
              {/* 50-Player Mode Format Selector */}
              <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-amber-400 tracking-wider">
                    MATCH FORMAT (50 PLAYERS)
                  </div>
                  <div className="text-xs text-slate-400">
                    Choose Solo, Duos, Squads, or Squad 10 (5 Armed + 5 Medics)
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['solo', 'duos', 'squads', 'squad10'] as OnlineSubMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSelectedSubMode(m)}
                      className={`px-3 py-2 rounded-lg font-display font-bold text-xs uppercase border cursor-pointer transition-colors ${
                        selectedSubMode === m
                          ? m === 'squad10'
                            ? 'bg-emerald-500/25 border-emerald-400 text-white'
                            : 'bg-sky-500/25 border-sky-400 text-white'
                          : 'bg-slate-900 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {m === 'squad10' ? 'SQUAD 10 · 5+5' : `${m} · 50P`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Match & Create/Join */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-950/70 border border-emerald-400/30 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-emerald-400 tracking-wider mb-1">
                      INSTANT 50-PLAYER ARENA
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">
                      QUICK MATCH ({selectedSubMode.toUpperCase()})
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Automatically join an open {selectedSubMode} public lobby or host a new 50-player match.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isConnected}
                    onClick={() => onQuickMatch(selectedSubMode)}
                    className="w-full py-3 px-4 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-display font-bold text-base tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    FIND / JOIN {selectedSubMode.toUpperCase()}
                  </button>
                </div>

                <div className="bg-slate-950/70 border border-white/10 rounded-xl p-5 flex flex-col gap-3">
                  <div className="text-xs font-semibold text-sky-400 tracking-wider">
                    CREATE OR JOIN BY CODE
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="ROOM CODE (E.G. FR7K2)"
                      className="flex-1 bg-slate-900 border border-white/15 rounded-lg px-3 py-2 text-sm font-mono-num text-white uppercase focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      disabled={!isConnected || joinCode.trim().length < 3}
                      onClick={() => onJoinRoom(joinCode)}
                      className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-display font-bold text-sm cursor-pointer"
                    >
                      JOIN
                    </button>
                  </div>

                  <div className="border-t border-white/10 pt-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={createPublic}
                          onChange={(e) => setCreatePublic(e.target.checked)}
                          className="accent-sky-400"
                        />
                        <span>Public Room (Listed)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={createFillBots}
                          onChange={(e) => setCreateFillBots(e.target.checked)}
                          className="accent-sky-400"
                        />
                        <span>Fill to 50 w/ Bots</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={!isConnected}
                      onClick={() => onCreateRoom(createPublic, createFillBots, selectedSubMode)}
                      className="w-full py-2.5 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-display font-bold text-sm cursor-pointer"
                    >
                      CREATE {selectedSubMode.toUpperCase()} ROOM (50P)
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Public Rooms List */}
              <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-semibold text-slate-300 tracking-wider flex items-center gap-2">
                    <Users className="w-4 h-4 text-sky-400" />
                    ACTIVE PUBLIC ROOMS
                  </div>
                  <button
                    type="button"
                    onClick={fetchRooms}
                    className="flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {publicRooms.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">
                    No open public lobbies right now — click Quick Match or Create Room to open one!
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {publicRooms.map((rm) => (
                      <div
                        key={rm.id}
                        className="flex items-center justify-between bg-slate-900 border border-white/10 rounded-lg px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-mono-num text-sm font-bold text-amber-400">
                            {rm.code}
                          </span>
                          <span className="text-[11px] font-display font-bold uppercase px-2 py-0.5 rounded bg-sky-500/20 text-sky-300">
                            {rm.subMode}
                          </span>
                          <span className="text-sm text-white font-semibold">
                            {rm.hostName}&apos;s Match
                          </span>
                          <span className="text-xs text-slate-400 font-mono-num">
                            {rm.playerCount}/{rm.maxPlayers} Players
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={!isConnected}
                          onClick={() => onJoinRoom(rm.code)}
                          className="px-3 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
                        >
                          JOIN
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Inside Active Online Room Lobby */
            <div className="flex flex-col gap-4">
              <div className="bg-slate-950 border border-sky-400/35 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-sky-400 tracking-wider">
                    {lobby.room.isPublic ? (
                      <Globe className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    {lobby.room.isPublic ? 'PUBLIC ROOM' : 'PRIVATE ROOM'} · {lobby.room.subMode.toUpperCase()} (50P)
                  </div>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="font-mono-num text-2xl font-bold text-amber-400 tracking-widest">
                      {lobby.room.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('code', lobby.room!.code)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedMode === 'code' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedMode === 'code' ? 'Copied' : 'Copy Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'link',
                          `${window.location.origin}/?room=${lobby.room!.code}`
                        )
                      }
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-sky-300 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedMode === 'link' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      {copiedMode === 'link' ? 'Link Copied' : 'Invite Link'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-red-950/70 border border-white/10 hover:border-red-400/40 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Leave Room
                </button>
              </div>

              {/* Connected Players */}
              <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div className="text-xs font-semibold text-slate-300 tracking-wider">
                    CONNECTED PLAYERS ({lobby.players.length}/{lobby.room.maxPlayers})
                  </div>
                  {isHost && (
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1">
                        {(['solo', 'duos', 'squads', 'squad10'] as OnlineSubMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => onSetSubMode(m)}
                            className={`px-2 py-1 rounded text-[11px] font-display font-bold uppercase cursor-pointer ${
                              lobby.room!.subMode === m
                                ? m === 'squad10'
                                  ? 'bg-emerald-400 text-slate-950'
                                  : 'bg-sky-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {m === 'squad10' ? '10P (5+5)' : m}
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={lobby.room.fillBots}
                          onChange={(e) => onSetFillBots(e.target.checked)}
                          className="accent-sky-400"
                        />
                        <span>Fill to 50 w/ Bots</span>
                      </label>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {lobby.players.map((p) => {
                    const skin =
                      SKINS_CATALOG.find((s) => s.id === p.skinId) || SKINS_CATALOG[0];
                    const isSelf = p.id === lobby.playerId;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between p-3 rounded-lg border ${
                          isSelf
                            ? 'bg-sky-950/40 border-sky-400/50'
                            : 'bg-slate-900 border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-4 h-4 rounded-sm border border-white/25"
                            style={{ backgroundColor: skin.primaryColor }}
                          />
                          <span className="font-semibold text-sm text-white">
                            {p.name}
                            {isSelf && (
                              <span className="text-xs text-sky-400 ml-1.5">(You)</span>
                            )}
                          </span>
                          {lobby.room!.subMode !== 'solo' && (
                            <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">
                              T{p.teamId + 1}
                            </span>
                          )}
                          {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                        </div>
                        <span
                          className={`text-[11px] font-display font-bold px-2 py-0.5 rounded ${
                            p.isHost || p.ready
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {p.isHost ? 'HOST' : p.ready ? 'READY' : 'WAITING'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex items-center justify-end gap-3">
                {!isHost && me && (
                  <button
                    type="button"
                    onClick={() => onToggleReady(!me.ready)}
                    className={`px-6 py-3 rounded-lg font-display font-bold text-sm cursor-pointer ${
                      me.ready
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                    }`}
                  >
                    {me.ready ? 'CANCEL READY' : 'MARK READY'}
                  </button>
                )}

                {isHost && (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className="px-7 py-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-base tracking-wider flex items-center gap-2 cursor-pointer shadow-lg"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    LAUNCH ONLINE MATCH
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
