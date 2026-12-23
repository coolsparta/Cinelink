import React from 'react';
import {motion} from 'framer-motion';
import {Home, RotateCcw, Trophy} from 'lucide-react';
import {
  type GameResult,
  type LinkUsageEntry,
  type PlayerState,
} from '../types/game';

interface GameOverModalProps {
  result: GameResult;
  players: [PlayerState, PlayerState];
  linkCounts: Record<string, LinkUsageEntry>;
  onPlayAgain: () => void;
  onBackToMenu: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  result,
  players,
  linkCounts,
  onPlayAgain,
  onBackToMenu,
}) => {
  const winner = players[result.winner - 1];
  const loser = players[result.loser - 1];
  const burnedCount = Object.values(linkCounts).filter((l) => l.burned).length;

  const reasonText =
    result.reason === 'timeout'
      ? `${loser.name} ran out of time.`
      : result.reason === 'forfeit'
        ? `${loser.name} forfeited the match.`
        : `${loser.name} had no remaining valid connection.`;

  return (
    <motion.div
      initial={{opacity: 0}}
      animate={{opacity: 1}}
      exit={{opacity: 0}}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={{opacity: 0, scale: 0.94, y: 12}}
        animate={{opacity: 1, scale: 1, y: 0}}
        transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
        className="w-full max-w-md rounded-2xl border border-amber-400/35 bg-[#111827] p-6 text-center shadow-2xl"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 ring-1 ring-amber-400/40">
          <Trophy className="h-7 w-7 text-amber-400" />
        </div>

        <h2 className="font-display mt-4 text-2xl font-bold text-white">
          {winner.name} wins
        </h2>
        <p className="mt-1.5 text-sm text-slate-300">{reasonText}</p>

        <div className="mt-6 grid grid-cols-3 gap-4 border-y border-white/10 py-4">
          <div>
            <p className="font-mono-num text-xl font-bold text-white">
              {result.chainLength}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Movies</p>
          </div>
          <div>
            <p className="font-mono-num text-xl font-bold text-amber-400">
              {burnedCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Burned 3/3</p>
          </div>
          <div>
            <p className="font-mono-num text-xl font-bold text-white">
              {result.durationSec}s
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Duration</p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-[#0B0F19] transition-colors hover:bg-amber-400 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={onBackToMenu}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 cursor-pointer"
          >
            <Home className="h-4 w-4" />
            <span>Menu</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
