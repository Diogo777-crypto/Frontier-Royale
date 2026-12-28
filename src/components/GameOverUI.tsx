import React from 'react';
import { Home, RotateCcw, Skull, Trophy } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface GameOverUIProps {
  hud: HudSnapshot;
  onPlayAgain: () => void;
  onReturnLobby: () => void;
}

export const GameOverUI: React.FC<GameOverUIProps> = ({
  hud,
  onPlayAgain,
  onReturnLobby,
}) => {
  const isVictory = hud.phase === 'victory';
  const mins = Math.floor(hud.matchTime / 60);
  const secs = Math.floor(hud.matchTime % 60)
    .toString()
    .padStart(2, '0');

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/70 flex items-center justify-center p-6">
      <div className="bg-slate-900 border border-white/15 rounded-2xl p-8 w-full max-w-md text-center shadow-2xl">
        <div
          className={`w-16 h-16 rounded-full mx-auto mb-4 flex items-center justify-center ${
            isVictory ? 'bg-amber-400/20 text-amber-400' : 'bg-rose-500/20 text-rose-400'
          }`}
        >
          {isVictory ? <Trophy className="w-8 h-8" /> : <Skull className="w-8 h-8" />}
        </div>

        <h1
          className={`font-display text-3xl font-bold tracking-wider ${
            isVictory ? 'text-amber-400' : 'text-rose-400'
          }`}
        >
          {isVictory ? 'VICTORY ROYALE!' : 'ELIMINATED'}
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Placement #{hud.placement} of {hud.totalPlayers}
        </p>

        <div className="grid grid-cols-2 gap-3 my-6 text-left">
          <div className="p-3.5 rounded-lg bg-slate-950 border border-white/10">
            <div className="text-xs text-slate-400">Eliminations</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">
              {hud.eliminations}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-950 border border-white/10">
            <div className="text-xs text-slate-400">Damage Dealt</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">
              {hud.damageDealt}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-950 border border-white/10">
            <div className="text-xs text-slate-400">Survival Time</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">
              {mins}:{secs}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-950 border border-white/10">
            <div className="text-xs text-slate-400">XP Earned</div>
            <div className="font-mono-num text-xl font-bold text-sky-400 mt-0.5">
              +{hud.xpEarned} XP
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 py-3 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {hud.isOnline ? 'NEW ONLINE MATCH' : 'PLAY AGAIN'}
          </button>
          <button
            type="button"
            onClick={onReturnLobby}
            className="flex-1 py-3 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            LOBBY
          </button>
        </div>
      </div>
    </div>
  );
};
