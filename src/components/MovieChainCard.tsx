import React from 'react';
import {motion} from 'framer-motion';
import {
  Clapperboard,
  Flame,
  Link2,
  Music,
  PenTool,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {normalizePersonKey} from '../game/engine';
import {
  MAX_LINK_USES,
  type ChainEntry,
  type CreditCategory,
  type LinkUsageEntry,
  type PersonCredit,
  type PlayerState,
} from '../types/game';
import {MoviePoster} from './MoviePoster';

interface MovieChainCardProps {
  entry: ChainEntry;
  index: number;
  total: number;
  isLatest: boolean;
  linkCounts: Record<string, LinkUsageEntry>;
  players: [PlayerState, PlayerState];
  canRevealDeepCredits: boolean;
  onRevealDeepCredits: () => void;
}

function categoryIcon(category: CreditCategory) {
  switch (category) {
    case 'director':
      return <Clapperboard className="h-3 w-3 shrink-0" />;
    case 'composer':
      return <Music className="h-3 w-3 shrink-0" />;
    case 'writer':
      return <PenTool className="h-3 w-3 shrink-0" />;
    default:
      return <UserCheck className="h-3 w-3 shrink-0" />;
  }
}

function formatCategoryLabel(category: CreditCategory): string {
  switch (category) {
    case 'director':
      return 'Director';
    case 'composer':
      return 'Composer';
    case 'writer':
      return 'Writer';
    default:
      return 'Cast';
  }
}

export const MovieChainCard: React.FC<MovieChainCardProps> = ({
  entry,
  index,
  total,
  isLatest,
  linkCounts,
  players,
  canRevealDeepCredits,
  onRevealDeepCredits,
}) => {
  const {movie, playedBy, linkedVia, deepCreditsRevealed} = entry;
  const chainNumber = total - index;
  const linkedKeys = new Set(linkedVia.map((l) => l.key));

  const playerLabel =
    playedBy === 'starter'
      ? 'Opening Blockbuster'
      : playedBy === 1
        ? players[0].name
        : players[1].name;

  const renderCastPill = (person: PersonCredit, compact = false) => {
    const key = normalizePersonKey(person.name);
    const usage = linkCounts[key]?.count ?? 0;
    const isBurned = usage >= MAX_LINK_USES;
    const isConnecting = linkedKeys.has(key);

    return (
      <div
        key={`${person.category}-${person.name}`}
        className={`inline-flex max-w-full items-center justify-between gap-2 rounded-full px-3 py-1.5 text-xs transition-colors ${
          isBurned
            ? 'border border-red-500/40 bg-red-500/12 text-red-200'
            : isConnecting
              ? 'border border-amber-400/50 bg-amber-500/15 text-amber-100'
              : compact
                ? 'border border-white/[0.08] bg-white/[0.04] text-slate-200'
                : 'border border-white/10 bg-white/[0.06] text-slate-100'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {categoryIcon(person.category)}
          <span className={`truncate font-medium ${isBurned ? 'line-through decoration-red-400/80' : ''}`}>
            {person.name}
          </span>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 font-mono-num text-[11px] font-semibold ${
            isBurned
              ? 'text-red-300'
              : usage === 2
                ? 'text-amber-300'
                : usage === 1
                  ? 'text-amber-200/85'
                  : 'text-slate-400'
          }`}
        >
          {isBurned && <Flame className="h-3 w-3 shrink-0 text-red-400" />}
          {usage}/{MAX_LINK_USES}
          {isBurned ? ' BURNED' : ''}
        </span>
      </div>
    );
  };

  return (
    <motion.article
      layout="position"
      initial={{opacity: 0, y: -14, scale: 0.985}}
      animate={{opacity: 1, y: 0, scale: 1}}
      transition={{duration: 0.26, ease: [0.16, 1, 0.3, 1]}}
      className="relative"
    >
      {/* Glowing Connection Link Badges between stacked movie cards */}
      {linkedVia.length > 0 && (
        <div className="flex flex-col items-center pb-2.5 pt-1">
          <div
            className="h-3 w-[2px] rounded-full bg-gradient-to-b from-amber-500/15 to-amber-400/70"
            aria-hidden="true"
          />
          {linkedVia.length > 1 && (
            <span className="mb-1.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-amber-300/85">
              {linkedVia.length} matched connections
            </span>
          )}
          <div
            className="flex max-w-full flex-wrap items-center justify-center gap-2 px-1 py-0.5"
            aria-label={`Connected via ${linkedVia.map((l) => `${l.name} (${l.newCount}/${MAX_LINK_USES})`).join(', ')}`}
          >
            {linkedVia.map((link) => (
              <div
                key={link.key}
                className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                  link.justBurned
                    ? 'border border-red-400/65 bg-red-950/85 text-red-100 shadow-[0_0_18px_rgba(239,68,68,0.38)]'
                    : 'border border-amber-400/65 bg-amber-950/75 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.32)]'
                }`}
              >
                {link.justBurned ? (
                  <Flame className="h-3.5 w-3.5 shrink-0 text-red-400" />
                ) : (
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                )}
                <span className="truncate font-semibold">{link.name}</span>
                <span className="text-white/35">·</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] opacity-90">
                  {categoryIcon(link.category)}
                  <span>{formatCategoryLabel(link.category)}</span>
                </span>
                <span
                  className={`font-mono-num shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                    link.justBurned
                      ? 'bg-red-500/25 text-red-200 ring-1 ring-red-400/45'
                      : 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/35'
                  }`}
                >
                  {link.newCount}/{MAX_LINK_USES}
                  {link.justBurned ? ' BURNED' : ''}
                </span>
              </div>
            ))}
          </div>
          <div
            className="h-3 w-[2px] rounded-full bg-gradient-to-b from-amber-400/70 to-amber-500/15"
            aria-hidden="true"
          />
        </div>
      )}

      {/* Sleek Modern Poster-First Dark-Mode Movie Card */}
      <div
        className={`rounded-2xl border p-4 transition-colors sm:p-5 ${
          isLatest
            ? 'border-amber-400/45 bg-[#121a2b] shadow-[0_0_0_1px_rgba(245,158,11,0.12),0_14px_38px_rgba(0,0,0,0.45)]'
            : 'border-white/[0.08] bg-[#111827]/95 shadow-lg shadow-black/25'
        }`}
      >
        {/* Top Metadata Row */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-slate-400">
            <span className="font-mono-num font-semibold text-amber-400">
              #{String(chainNumber).padStart(2, '0')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate font-medium text-slate-200">{playerLabel}</span>
            {isLatest && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-300">Active target</span>
              </>
            )}
          </div>
        </div>

        {/* Real 2:3 Movie Poster + Title / Year / Language / Top 3 Cast Pills */}
        <div className="flex items-start gap-4 sm:gap-5">
          <MoviePoster movie={movie} size="md" />

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div>
              <h3 className="font-display text-lg font-bold leading-snug text-white sm:text-xl">
                {movie.title}
              </h3>

              {/* Release Year, HI/EN Badge & Director */}
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-mono-num font-semibold text-slate-200">
                  {movie.year}
                </span>
                <span className="inline-flex items-center rounded-md border border-amber-400/35 bg-amber-500/12 px-1.5 py-0.5 font-mono-num text-[10px] font-bold tracking-wider text-amber-300">
                  {movie.originalLanguage.toUpperCase()}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="truncate">Dir. {movie.director}</span>
              </div>
            </div>

            {/* Always-Visible Top 3 Billed Cast Pill Badges */}
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-slate-400">
                Top 3 billed cast
              </p>
              <div className="flex flex-wrap gap-1.5">
                {movie.topCast.slice(0, 3).map((actor) => renderCastPill(actor))}
              </div>
            </div>
          </div>
        </div>

        {/* Expandable Deep Credits Drawer */}
        {deepCreditsRevealed ? (
          <motion.div
            initial={{opacity: 0, y: -6}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.2}}
            className="mt-4 border-t border-white/[0.08] pt-3.5"
          >
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Deep credits unlocked
              </span>
              {entry.revealedBy && (
                <span className="text-slate-400">
                  by {players[entry.revealedBy - 1].name}
                </span>
              )}
            </div>

            <div className="space-y-3">
              {movie.directors.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                    Director
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {movie.directors.map((member) => renderCastPill(member, true))}
                  </div>
                </div>
              )}

              {movie.composers.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                    Music Composers
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {movie.composers.map((member) => renderCastPill(member, true))}
                  </div>
                </div>
              )}

              {movie.writers.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                    Writers
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {movie.writers.map((member) => renderCastPill(member, true))}
                  </div>
                </div>
              )}

              {movie.supportingCast.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                    Supporting Cast (#4+)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {movie.supportingCast.map((actor) => renderCastPill(actor, true))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        ) : (
          isLatest &&
          canRevealDeepCredits && (
            <div className="mt-3.5 flex justify-end border-t border-white/[0.06] pt-2.5">
              <button
                type="button"
                onClick={onRevealDeepCredits}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-amber-300/90 transition-colors hover:text-amber-200 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Use Deep Credits for director, composer, writers &amp; supporting cast</span>
              </button>
            </div>
          )
        )}
      </div>
    </motion.article>
  );
};
