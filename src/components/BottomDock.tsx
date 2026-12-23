import React, {useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Clock, Eye, FastForward, Loader2, Search, Send, X} from 'lucide-react';
import {
  EXTRA_TIME_BONUS,
  type PlayerState,
  type SearchMovieItem,
} from '../types/game';
import {MoviePoster} from './MoviePoster';

interface BottomDockProps {
  activePlayer: PlayerState;
  isBotTurn: boolean;
  isSubmitting: boolean;
  extraTimeUsedThisTurn: boolean;
  deepCreditsAlreadyRevealed: boolean;
  playedMovieIds: Set<string>;
  query: string;
  onQueryChange: (val: string) => void;
  suggestions: SearchMovieItem[];
  isSearching: boolean;
  shakeKey: number;
  onSelectMovie: (item: SearchMovieItem) => void;
  onManualSubmit: (rawQuery: string) => void;
  onSkip: () => void;
  onExtraTime: () => void;
  onRevealDeepCredits: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  activePlayer,
  isBotTurn,
  isSubmitting,
  extraTimeUsedThisTurn,
  deepCreditsAlreadyRevealed,
  playedMovieIds,
  query,
  onQueryChange,
  suggestions,
  isSearching,
  shakeKey,
  onSelectMovie,
  onManualSubmit,
  onSkip,
  onExtraTime,
  onRevealDeepCredits,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const disabled = isBotTurn || isSubmitting;

  // Auto-focus search input whenever human turn starts on desktop/capable devices
  useEffect(() => {
    if (!isBotTurn && inputRef.current) {
      const timer = setTimeout(() => {
        inputRef.current?.focus({preventScroll: true});
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [activePlayer.id, isBotTurn]);

  useEffect(() => {
    setHighlightedIdx(0);
    setDropdownOpen(query.trim().length >= 2 && !isBotTurn);
  }, [query, suggestions, isBotTurn]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setHighlightedIdx((prev) => (prev + 1) % suggestions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setHighlightedIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
      }
      return;
    }
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (dropdownOpen && suggestions[highlightedIdx]) {
        const picked = suggestions[highlightedIdx];
        setDropdownOpen(false);
        onSelectMovie(picked);
      } else if (query.trim().length >= 2) {
        setDropdownOpen(false);
        onManualSubmit(query.trim());
      }
    }
  };

  const skipDisabled = disabled || activePlayer.lifelines.skip <= 0;
  const extraTimeDisabled =
    disabled || activePlayer.lifelines.extraTime <= 0 || extraTimeUsedThisTurn;
  const deepDisabled =
    disabled || activePlayer.lifelines.deepCredits <= 0 || deepCreditsAlreadyRevealed;

  return (
    <footer className="relative z-30 border-t border-white/[0.08] bg-[#0B0F19]/95 px-3 pt-2.5 pb-[calc(var(--safe-bottom)+0.65rem)] backdrop-blur-lg sm:px-4">
      <div className="mx-auto max-w-2xl">
        {/* Tactical Lifelines Row */}
        <div className="mb-2 grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={skipDisabled}
            onClick={onSkip}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              skipDisabled
                ? 'border-white/[0.06] bg-white/[0.02] text-slate-500 cursor-not-allowed'
                : 'border-white/15 bg-[#131b2c] text-slate-100 hover:border-amber-400/50 hover:bg-[#192338] cursor-pointer active:scale-[0.98]'
            }`}
          >
            <FastForward className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">Skip</span>
            <span className="font-mono-num rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold">
              x{activePlayer.lifelines.skip}
            </span>
          </button>

          <button
            type="button"
            disabled={extraTimeDisabled}
            onClick={onExtraTime}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              extraTimeDisabled
                ? 'border-white/[0.06] bg-white/[0.02] text-slate-500 cursor-not-allowed'
                : 'border-white/15 bg-[#131b2c] text-slate-100 hover:border-amber-400/50 hover:bg-[#192338] cursor-pointer active:scale-[0.98]'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">+{EXTRA_TIME_BONUS}s</span>
            <span className="font-mono-num rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold">
              x{activePlayer.lifelines.extraTime}
            </span>
          </button>

          <button
            type="button"
            disabled={deepDisabled}
            onClick={onRevealDeepCredits}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              deepDisabled
                ? 'border-white/[0.06] bg-white/[0.02] text-slate-500 cursor-not-allowed'
                : 'border-white/15 bg-[#131b2c] text-slate-100 hover:border-amber-400/50 hover:bg-[#192338] cursor-pointer active:scale-[0.98]'
            }`}
          >
            <Eye className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate sm:hidden">Credits</span>
            <span className="hidden truncate sm:inline">Deep Credits</span>
            <span className="font-mono-num rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold">
              x{activePlayer.lifelines.deepCredits}
            </span>
          </button>
        </div>

        {/* Search Input + Upward-Opening Autocomplete Dropdown */}
        <div
          key={shakeKey}
          className={`relative ${shakeKey > 0 ? 'animate-shake' : ''}`}
        >
          <AnimatePresence>
            {dropdownOpen && query.trim().length >= 2 && (
              <motion.div
                initial={{opacity: 0, y: 8}}
                animate={{opacity: 1, y: 0}}
                exit={{opacity: 0, y: 6}}
                transition={{duration: 0.14}}
                role="listbox"
                aria-label="Matching Hindi and English movies from 1980+"
                className="cinema-scroll absolute bottom-full left-0 right-0 z-40 mb-2 max-h-[42dvh] overflow-y-auto rounded-2xl border border-white/15 bg-[#111827] shadow-2xl"
              >
                {isSearching ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-5 text-xs text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                    <span>Searching 1980+ Hindi &amp; English films…</span>
                  </div>
                ) : suggestions.length === 0 ? (
                  <div className="px-4 py-4 text-center text-xs text-slate-400">
                    No 1980+ Hindi or English match found for &ldquo;{query.trim()}&rdquo;.
                    <span className="mt-1 block text-slate-500">
                      Press Enter to check rule eligibility.
                    </span>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.06]">
                    {suggestions.map((item, idx) => {
                      const alreadyPlayed = playedMovieIds.has(item.id);
                      const active = idx === highlightedIdx;
                      return (
                        <li key={`${item.source}-${item.id}`}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setDropdownOpen(false);
                              onSelectMovie(item);
                            }}
                            className={`flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                              active ? 'bg-amber-500/15' : 'hover:bg-white/[0.05]'
                            } ${alreadyPlayed ? 'opacity-50' : ''}`}
                          >
                            <MoviePoster
                              movie={{
                                title: item.title,
                                year: item.year,
                                posterPath: item.posterPath,
                                originalLanguage: item.originalLanguage,
                              }}
                              size="xs"
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-semibold text-white">
                                  {item.title}
                                </span>
                                {alreadyPlayed && (
                                  <span className="shrink-0 text-[10px] font-semibold text-red-400">
                                    PLAYED
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                                {item.originalLanguage && (
                                  <>
                                    <span className="font-mono-num font-semibold text-amber-300/90">
                                      {item.originalLanguage.toUpperCase()}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                  </>
                                )}
                                <span className="font-mono-num">{item.year}</span>
                                {item.subtitle && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">{item.subtitle}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Main Input Row */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (disabled) return;
              if (dropdownOpen && suggestions[highlightedIdx]) {
                setDropdownOpen(false);
                onSelectMovie(suggestions[highlightedIdx]);
              } else if (query.trim().length >= 2) {
                setDropdownOpen(false);
                onManualSubmit(query.trim());
              }
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                disabled={disabled}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={
                  isBotTurn
                    ? `${activePlayer.name} is thinking…`
                    : `${activePlayer.name}: type a 1980+ HI/EN movie…`
                }
                onChange={(e) => onQueryChange(e.target.value)}
                onFocus={() => {
                  if (query.trim().length >= 2 && !isBotTurn) {
                    setDropdownOpen(true);
                  }
                }}
                onBlur={() => {
                  setTimeout(() => setDropdownOpen(false), 160);
                }}
                onKeyDown={handleKeyDown}
                aria-label="Search for a connecting Hindi or English movie from 1980 or later"
                className="min-h-[48px] w-full rounded-xl border border-white/15 bg-[#121a2b] pl-10 pr-9 text-sm text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25 disabled:cursor-not-allowed disabled:opacity-60"
              />
              {query && !disabled && (
                <button
                  type="button"
                  onClick={() => {
                    onQueryChange('');
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={disabled || query.trim().length < 2}
              aria-label="Play movie"
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl bg-amber-500 px-3.5 text-sm font-semibold text-[#0B0F19] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-500 cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
        </div>
      </div>
    </footer>
  );
};
