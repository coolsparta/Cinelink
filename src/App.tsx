import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  Flag,
  Flame,
  Home,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {BottomDock} from './components/BottomDock';
import {GameOverModal} from './components/GameOverModal';
import {MovieChainCard} from './components/MovieChainCard';
import {OfflineIndicator} from './components/PWAInstallButton';
import {TitleScreen} from './components/TitleScreen';
import {ToastBanner} from './components/ToastBanner';
import {
  computeBotMove,
  loadMatchStats,
  saveMatchStats,
  validateMovieMove,
} from './game/engine';
import {LocalMatchTransport} from './game/transport';
import {
  checkOmdbAvailability,
  detectKnownRejectedTitle,
  fetchMovieDetails,
  pickRandomStarterMovie,
  searchLocalSeed,
  searchMoviesMerged,
  setOmdbAuthRejectedHandler,
} from './services/movieService';
import {
  EXTRA_TIME_BONUS,
  INITIAL_LIFELINES,
  LOW_TIMER_SECONDS,
  MAX_LINK_USES,
  MIN_RELEASE_YEAR,
  TURN_SECONDS,
  type BotDifficulty,
  type ChainEntry,
  type GameMode,
  type GamePhase,
  type GameResult,
  type GameToast,
  type LinkUsageEntry,
  type MatchStats,
  type MovieRecord,
  type PlayerSlot,
  type PlayerState,
  type SearchMovieItem,
  type ToastTone,
  type WinReason,
} from './types/game';
import {
  feedbackBurnedLink,
  feedbackError,
  feedbackLifeline,
  feedbackLowTimer,
  feedbackValidLink,
  feedbackVictory,
} from './utils/feedback';

export default function App() {
  // App & configuration state
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [mode, setMode] = useState<GameMode>('bot');
  const [difficulty, setDifficulty] = useState<BotDifficulty>('casual');
  const [player1Name, setPlayer1Name] = useState('Player 1');
  const [player2Name, setPlayer2Name] = useState('Player 2');
  const [muted, setMuted] = useState(false);
  const [omdbConfigured, setOmdbConfigured] = useState(false);
  const [stats, setStats] = useState<MatchStats>(() => loadMatchStats());

  // Active match state
  const [players, setPlayers] = useState<[PlayerState, PlayerState]>([
    {id: 1, name: 'Player 1', isBot: false, lifelines: {...INITIAL_LIFELINES}, movesMade: 0, skippedCount: 0},
    {id: 2, name: 'Cinema Bot', isBot: true, lifelines: {...INITIAL_LIFELINES}, movesMade: 0, skippedCount: 0},
  ]);
  const [chain, setChain] = useState<ChainEntry[]>([]);
  const [linkCounts, setLinkCounts] = useState<Record<string, LinkUsageEntry>>({});
  const [activeTurn, setActiveTurn] = useState<PlayerSlot>(1);
  const [timeLeft, setTimeLeft] = useState<number>(TURN_SECONDS);
  const [extraTimeUsedThisTurn, setExtraTimeUsedThisTurn] = useState(false);
  const [matchStartedAt, setMatchStartedAt] = useState<number>(Date.now());
  const [result, setResult] = useState<GameResult | null>(null);

  // Search & UI feedback state
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SearchMovieItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<GameToast | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const toastTimerRef = useRef<number | null>(null);
  const lastWarningSecRef = useRef<number | null>(null);
  const lastOmdbErrorRef = useRef<{msg: string; ts: number}>({msg: '', ts: 0});
  const chainTopRef = useRef<HTMLDivElement>(null);
  const transportRef = useRef(new LocalMatchTransport());
  const lastStarterIdRef = useRef<string | undefined>(undefined);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info', detail?: string, durationMs = 2800) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      const next: GameToast = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        message,
        tone,
        detail,
      };
      setToast(next);
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, durationMs);
    },
    []
  );

  const triggerErrorShake = useCallback(
    (message: string, detail?: string) => {
      setShakeKey((k) => k + 1);
      feedbackError(muted);
      showToast(message, 'error', detail, 3200);
    },
    [muted, showToast]
  );

  const reportOmdbError = useCallback(
    (errMsg: string, code?: string) => {
      if (code === 'OMDB_INVALID_KEY') {
        setOmdbConfigured(false);
        if (lastOmdbErrorRef.current.msg === 'INVALID_KEY') return;
        lastOmdbErrorRef.current = {msg: 'INVALID_KEY', ts: Date.now()};
        showToast(
          `OMDb: ${errMsg}`,
          'warning',
          'Playing with curated starter pool. Update & verify your key in Android & API.',
          5000
        );
        return;
      }
      const now = Date.now();
      if (
        lastOmdbErrorRef.current.msg === errMsg &&
        now - lastOmdbErrorRef.current.ts < 4000
      ) {
        return;
      }
      lastOmdbErrorRef.current = {msg: errMsg, ts: now};
      showToast(`OMDb: ${errMsg}`, 'error', 'Check your OMDb key in Android & API or daily quota.', 4200);
    },
    [showToast]
  );

  // Detect whether a working OMDb API key is available via VITE_OMDB_API_KEY or localStorage
  useEffect(() => {
    let active = true;
    setOmdbAuthRejectedHandler((reason) => {
      if (active) {
        reportOmdbError(reason, 'OMDB_INVALID_KEY');
      }
    });
    checkOmdbAvailability().then((status) => {
      if (!active) return;
      setOmdbConfigured(status.available);
      if (status.error) {
        reportOmdbError(status.error, 'OMDB_INVALID_KEY');
      }
    });
    return () => {
      active = false;
      setOmdbAuthRejectedHandler(null);
    };
  }, [reportOmdbError]);

  const playedMovieIds = useMemo(
    () => new Set(chain.map((entry) => entry.movie.id)),
    [chain]
  );

  const currentEntry = chain[0] ?? null;
  const activePlayer = players[activeTurn - 1];
  const isBotTurn = phase === 'PLAYING' && activePlayer.isBot;

  const endMatch = useCallback(
    (loser: PlayerSlot, reason: WinReason, finalChainLength?: number) => {
      const winner: PlayerSlot = loser === 1 ? 2 : 1;
      const length = finalChainLength ?? chain.length;
      const durationSec = Math.max(1, Math.round((Date.now() - matchStartedAt) / 1000));

      setPhase('GAME_OVER');
      setResult({winner, loser, reason, chainLength: length, durationSec});
      feedbackVictory(muted);

      setStats((prev) => {
        const updated: MatchStats = {
          winsP1: prev.winsP1 + (winner === 1 ? 1 : 0),
          winsP2: prev.winsP2 + (winner === 2 ? 1 : 0),
          longestChain: Math.max(prev.longestChain, length),
          matchesPlayed: prev.matchesPlayed + 1,
        };
        saveMatchStats(updated);
        return updated;
      });
    },
    [chain.length, matchStartedAt, muted]
  );

  // Instant match start with ZERO OMDb API calls (uses curated Bollywood starter pool)
  const startNewMatch = useCallback(() => {
    const starter = pickRandomStarterMovie(lastStarterIdRef.current);
    lastStarterIdRef.current = starter.id;

    const p1Clean = player1Name.trim() || 'Player 1';
    const p2Clean =
      mode === 'bot'
        ? difficulty === 'cinephile'
          ? 'Cinephile Bot'
          : 'Cinema Bot'
        : player2Name.trim() || 'Player 2';

    setPlayers([
      {
        id: 1,
        name: p1Clean,
        isBot: false,
        lifelines: {...INITIAL_LIFELINES},
        movesMade: 0,
        skippedCount: 0,
      },
      {
        id: 2,
        name: p2Clean,
        isBot: mode === 'bot',
        lifelines: {...INITIAL_LIFELINES},
        movesMade: 0,
        skippedCount: 0,
      },
    ]);

    setChain([
      {
        uid: `starter-${starter.id}-${Date.now()}`,
        movie: starter,
        playedBy: 'starter',
        linkedVia: [],
        deepCreditsRevealed: false,
        playedAt: Date.now(),
      },
    ]);
    setLinkCounts({});
    setActiveTurn(1);
    setTimeLeft(TURN_SECONDS);
    setExtraTimeUsedThisTurn(false);
    setQuery('');
    setSuggestions([]);
    setResult(null);
    setToast(null);
    setMatchStartedAt(Date.now());
    lastWarningSecRef.current = null;
    setPhase('PLAYING');
    showToast(`Match started with ${starter.title} (${starter.year})`, 'info');

    // Hydrate opening blockbuster poster live from OMDb once (cached permanently in omdb_cache_v1)
    if (omdbConfigured && !starter.posterPath) {
      void fetchMovieDetails(starter.id, true)
        .then((hydrated) => {
          setChain((prev) =>
            prev.map((entry) =>
              entry.movie.id === hydrated.id && entry.playedBy === 'starter'
                ? {...entry, movie: hydrated}
                : entry
            )
          );
        })
        .catch((err: unknown) => {
          const code = (err as {code?: string})?.code;
          const msg = err instanceof Error ? err.message : 'Unable to hydrate starter poster.';
          if (code === 'OMDB_INVALID_KEY') {
            reportOmdbError(msg, 'OMDB_INVALID_KEY');
          } else if (code === 'OMDB_ERROR') {
            console.warn('[OMDb] Starter hydration skipped:', msg);
            reportOmdbError(msg, code);
          }
        });
    }
  }, [difficulty, mode, omdbConfigured, player1Name, player2Name, reportOmdbError, showToast]);

  const commitValidMove = useCallback(
    (movie: MovieRecord, playerSlot: PlayerSlot) => {
      if (!currentEntry) return false;
      const validation = validateMovieMove(
        movie,
        currentEntry.movie,
        playedMovieIds,
        linkCounts
      );

      if (!validation.valid || !validation.links || !validation.nextLinkCounts) {
        triggerErrorShake(validation.message || 'Invalid move!', validation.detail);
        return false;
      }

      const newlyBurned = validation.links.filter((l) => l.justBurned);
      const nextEntry: ChainEntry = {
        uid: `${movie.id}-${Date.now()}`,
        movie,
        playedBy: playerSlot,
        linkedVia: validation.links,
        deepCreditsRevealed: false,
        playedAt: Date.now(),
      };

      setChain((prev) => [nextEntry, ...prev]);
      setLinkCounts(validation.nextLinkCounts);
      setPlayers((prev) => {
        const next: [PlayerState, PlayerState] = [{...prev[0]}, {...prev[1]}];
        next[playerSlot - 1] = {
          ...next[playerSlot - 1],
          movesMade: next[playerSlot - 1].movesMade + 1,
        };
        return next;
      });
      setQuery('');
      setSuggestions([]);
      setExtraTimeUsedThisTurn(false);
      setTimeLeft(TURN_SECONDS);
      lastWarningSecRef.current = null;
      setActiveTurn(playerSlot === 1 ? 2 : 1);

      transportRef.current.emit({type: 'MOVIE_PLAYED', player: playerSlot, movie});

      const ignoredBurned = validation.ignoredBurned ?? [];
      const linkSummary = validation.links
        .slice(0, 3)
        .map((l) => `${l.name} (${l.newCount}/${MAX_LINK_USES})`)
        .join(', ');
      const extraCount = validation.links.length > 3 ? ` +${validation.links.length - 3} more` : '';
      const ignoredNote =
        ignoredBurned.length > 0
          ? ` · Ignored burned: ${ignoredBurned.slice(0, 2).join(', ')}`
          : '';

      if (newlyBurned.length > 0) {
        feedbackBurnedLink(muted);
        showToast(
          `${newlyBurned.map((b) => b.name).join(', ')} burned (3/3)!`,
          'warning',
          `${validation.links.length > 1 ? `${validation.links.length} links: ${linkSummary}${extraCount}` : `${movie.title} (${movie.year})`}${ignoredNote}`,
          3600
        );
      } else {
        feedbackValidLink(muted);
        showToast(
          validation.links.length > 1
            ? `${validation.links.length} links matched: ${linkSummary}${extraCount}`
            : `Linked via ${linkSummary}`,
          'success',
          `${movie.title} (${movie.year})${ignoredNote}`,
          validation.links.length > 1 || ignoredNote ? 3600 : 2800
        );
      }

      requestAnimationFrame(() => {
        chainTopRef.current?.scrollTo({top: 0, behavior: 'smooth'});
      });

      return true;
    },
    [currentEntry, linkCounts, muted, playedMovieIds, showToast, triggerErrorShake]
  );

  // Turn countdown timer
  useEffect(() => {
    if (phase !== 'PLAYING') return;

    const interval = window.setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, Number((prev - 0.1).toFixed(1)));
        const wholeSec = Math.ceil(next);
        if (
          wholeSec <= LOW_TIMER_SECONDS &&
          wholeSec >= 1 &&
          lastWarningSecRef.current !== wholeSec
        ) {
          lastWarningSecRef.current = wholeSec;
          feedbackLowTimer(muted);
        }
        return next;
      });
    }, 100);

    return () => window.clearInterval(interval);
  }, [activeTurn, muted, phase]);

  // Trigger timeout defeat when clock hits zero
  useEffect(() => {
    if (phase === 'PLAYING' && timeLeft <= 0) {
      endMatch(activeTurn, 'timeout');
    }
  }, [activeTurn, endMatch, phase, timeLeft]);

  // Instant local seed autocomplete + debounced live OMDb search (?s=<query>&type=movie)
  useEffect(() => {
    if (phase !== 'PLAYING' || isBotTurn) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    // Always paint local seed matches immediately (0ms lag, 0 API cost)
    setSuggestions(searchLocalSeed(trimmed));

    if (!omdbConfigured) {
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const merged = await searchMoviesMerged(
          trimmed,
          omdbConfigured,
          controller.signal,
          reportOmdbError
        );
        if (!controller.signal.aborted) {
          setSuggestions(merged);
          setIsSearching(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isBotTurn, omdbConfigured, phase, query, reportOmdbError]);

  // Smart AI Bot turn execution (queries local 10k inverted index & prefers cached entries)
  useEffect(() => {
    if (phase !== 'PLAYING' || !isBotTurn || !currentEntry) return;
    let cancelled = false;
    const delay = difficulty === 'cinephile' ? 1350 : 1700;

    const timer = window.setTimeout(async () => {
      const botChoice = await computeBotMove(
        currentEntry.movie,
        playedMovieIds,
        linkCounts,
        difficulty,
        omdbConfigured
      );
      if (cancelled) return;

      if (botChoice) {
        commitValidMove(botChoice, 2);
      } else if (players[1].lifelines.skip > 0) {
        setPlayers((prev) => [
          prev[0],
          {
            ...prev[1],
            lifelines: {...prev[1].lifelines, skip: prev[1].lifelines.skip - 1},
            skippedCount: prev[1].skippedCount + 1,
          },
        ]);
        setActiveTurn(1);
        setTimeLeft(TURN_SECONDS);
        setExtraTimeUsedThisTurn(false);
        showToast(`${players[1].name} used Skip!`, 'info');
      } else {
        endMatch(2, 'no_move');
      }
    }, delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Intentionally keyed on turn & current movie uid
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isBotTurn, currentEntry?.uid, difficulty]);

  // Handle selecting a movie from autocomplete dropdown
  const handleSelectMovie = async (item: SearchMovieItem) => {
    if (phase !== 'PLAYING' || isBotTurn || !currentEntry) return;

    if (item.originalLanguage && item.originalLanguage !== 'hi' && item.originalLanguage !== 'en') {
      triggerErrorShake('Only Hindi and English films are allowed!', item.title);
      return;
    }
    if (item.year < MIN_RELEASE_YEAR) {
      triggerErrorShake('Only movies from 1980 or later are allowed!', item.title);
      return;
    }
    if (playedMovieIds.has(item.id)) {
      triggerErrorShake('Movie already played!', item.title);
      return;
    }

    setIsSubmitting(true);
    try {
      const fullMovie = await fetchMovieDetails(item.id, omdbConfigured);
      commitValidMove(fullMovie, activeTurn);
    } catch (err) {
      const typed = err as {
        code?: string;
        meta?: {title?: string; year?: number; language?: string};
      };
      if (typed.code === 'INVALID_LANGUAGE') {
        triggerErrorShake(
          'Only Hindi and English films are allowed!',
          `${typed.meta?.title || item.title} (${typed.meta?.language || 'Other'}) is excluded.`
        );
      } else if (typed.code === 'INVALID_ERA') {
        triggerErrorShake(
          'Only movies from 1980 or later are allowed!',
          `${typed.meta?.title || item.title} (${typed.meta?.year || 'pre-1980'}) is pre-1980.`
        );
      } else if (typed.code === 'OMDB_ERROR') {
        const exactMsg = err instanceof Error ? err.message : 'OMDb request failed.';
        triggerErrorShake(`OMDb: ${exactMsg}`, 'Check your OMDb API key in Android & API or daily quota.');
      } else if (typed.code === 'OMDB_REQUIRED') {
        triggerErrorShake(
          'OMDb API key needed',
          'Add your OMDb API key in Android & API settings to search and hydrate live movies.'
        );
      } else {
        const exactMsg = err instanceof Error ? err.message : 'Please try another title.';
        triggerErrorShake('Could not load movie details.', exactMsg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle pressing Enter / Submit directly on typed text
  const handleManualSubmit = async (rawQuery: string) => {
    if (phase !== 'PLAYING' || isBotTurn || !currentEntry) return;

    const knownRejected = detectKnownRejectedTitle(rawQuery);
    if (knownRejected) {
      if (knownRejected.reason === 'language') {
        triggerErrorShake(
          'Only Hindi and English films are allowed!',
          `${knownRejected.title} (${knownRejected.originalLanguage.toUpperCase()}) is excluded.`
        );
      } else {
        triggerErrorShake(
          'Only movies from 1980 or later are allowed!',
          `${knownRejected.title} (${knownRejected.year}) is pre-1980.`
        );
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const matches = await searchMoviesMerged(rawQuery, omdbConfigured);
      if (matches.length === 0) {
        triggerErrorShake(
          'No matching movie found!',
          'Try selecting a 1980+ Hindi or English title from the suggestions.'
        );
        return;
      }

      const exact = matches.find(
        (m) => m.title.toLowerCase() === rawQuery.toLowerCase()
      );
      await handleSelectMovie(exact || matches[0]);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Tactical Lifeline handlers
  const handleSkip = () => {
    if (phase !== 'PLAYING' || isBotTurn || activePlayer.lifelines.skip <= 0) return;

    const skipper = activeTurn;
    setPlayers((prev) => {
      const next: [PlayerState, PlayerState] = [{...prev[0]}, {...prev[1]}];
      next[skipper - 1] = {
        ...next[skipper - 1],
        lifelines: {
          ...next[skipper - 1].lifelines,
          skip: next[skipper - 1].lifelines.skip - 1,
        },
        skippedCount: next[skipper - 1].skippedCount + 1,
      };
      return next;
    });
    setActiveTurn(skipper === 1 ? 2 : 1);
    setTimeLeft(TURN_SECONDS);
    setExtraTimeUsedThisTurn(false);
    setQuery('');
    setSuggestions([]);
    lastWarningSecRef.current = null;
    feedbackLifeline(muted);
    transportRef.current.emit({type: 'TURN_SKIPPED', player: skipper});
    showToast(
      `${players[skipper - 1].name} skipped the turn!`,
      'info',
      `Same target movie: ${currentEntry?.movie.title}`
    );
  };

  const handleExtraTime = () => {
    if (
      phase !== 'PLAYING' ||
      isBotTurn ||
      activePlayer.lifelines.extraTime <= 0 ||
      extraTimeUsedThisTurn
    ) {
      return;
    }

    const user = activeTurn;
    setPlayers((prev) => {
      const next: [PlayerState, PlayerState] = [{...prev[0]}, {...prev[1]}];
      next[user - 1] = {
        ...next[user - 1],
        lifelines: {
          ...next[user - 1].lifelines,
          extraTime: next[user - 1].lifelines.extraTime - 1,
        },
      };
      return next;
    });
    setTimeLeft((prev) => Number((prev + EXTRA_TIME_BONUS).toFixed(1)));
    setExtraTimeUsedThisTurn(true);
    lastWarningSecRef.current = null;
    feedbackLifeline(muted);
    transportRef.current.emit({type: 'EXTRA_TIME_USED', player: user});
    showToast(`+${EXTRA_TIME_BONUS} seconds added!`, 'success');
  };

  const handleRevealDeepCredits = () => {
    if (
      phase !== 'PLAYING' ||
      isBotTurn ||
      !currentEntry ||
      currentEntry.deepCreditsRevealed ||
      activePlayer.lifelines.deepCredits <= 0
    ) {
      return;
    }

    const user = activeTurn;
    setPlayers((prev) => {
      const next: [PlayerState, PlayerState] = [{...prev[0]}, {...prev[1]}];
      next[user - 1] = {
        ...next[user - 1],
        lifelines: {
          ...next[user - 1].lifelines,
          deepCredits: next[user - 1].lifelines.deepCredits - 1,
        },
      };
      return next;
    });
    setChain((prev) =>
      prev.map((entry, idx) =>
        idx === 0
          ? {...entry, deepCreditsRevealed: true, revealedBy: user}
          : entry
      )
    );
    feedbackLifeline(muted);
    transportRef.current.emit({type: 'DEEP_CREDITS_USED', player: user});
    showToast('Deep Credits revealed!', 'info', 'Director, composer, writers & cast #4+ unlocked.');
  };

  // Burned & active link ledger sorted by usage count
  const activeLedger = useMemo(() => {
    return Object.values(linkCounts).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    );
  }, [linkCounts]);

  const burnedLinks = activeLedger.filter((l) => l.burned);
  const timerPercent = Math.min(
    100,
    (timeLeft / (extraTimeUsedThisTurn ? TURN_SECONDS + EXTRA_TIME_BONUS : TURN_SECONDS)) * 100
  );
  const isUrgent = timeLeft <= LOW_TIMER_SECONDS;

  if (phase === 'TITLE_MENU') {
    return (
      <>
        <OfflineIndicator />
        <TitleScreen
          mode={mode}
          onModeChange={setMode}
          difficulty={difficulty}
          onDifficultyChange={setDifficulty}
          player1Name={player1Name}
          player2Name={player2Name}
          onPlayer1NameChange={setPlayer1Name}
          onPlayer2NameChange={setPlayer2Name}
          stats={stats}
          omdbConfigured={omdbConfigured}
          onOmdbStatusChange={(available, error) => {
            setOmdbConfigured(available);
            if (available) {
              lastOmdbErrorRef.current = {msg: '', ts: 0};
            } else if (error) {
              lastOmdbErrorRef.current = {msg: 'INVALID_KEY', ts: Date.now()};
            }
          }}
          onStartMatch={startNewMatch}
        />
      </>
    );
  }

  return (
    <div className="flex h-dvh-app flex-col overflow-hidden bg-[#0B0F19] text-[#F3F4F6]">
      <OfflineIndicator />
      <ToastBanner toast={toast} />

      {/* Compact Sticky Top Bar with Player Pills, Rule Badges & Countdown */}
      <header className="relative z-20 border-b border-white/[0.08] bg-[#0B0F19]/95 px-3 pt-[calc(var(--safe-top)+0.6rem)] pb-2.5 backdrop-blur-md sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-2">
            {/* Brand + Menu */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPhase('TITLE_MENU')}
                aria-label="Back to menu"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <Home className="h-4 w-4" />
              </button>
              <div className="hidden sm:block">
                <p className="font-display text-sm font-bold leading-none text-white">
                  CineLink
                </p>
                <p className="font-mono-num mt-0.5 text-[10px] text-amber-400">
                  1980+ · HI / EN
                </p>
              </div>
            </div>

            {/* Player 1 vs Player 2 Active Turn Pills */}
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              {players.map((player) => {
                const isActive = activeTurn === player.id && phase === 'PLAYING';
                return (
                  <div
                    key={player.id}
                    className={`flex min-w-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition-colors sm:px-3.5 ${
                      isActive
                        ? isUrgent
                          ? 'border-red-500/70 bg-red-500/15 text-red-100'
                          : 'border-amber-400/70 bg-amber-500/15 text-amber-100'
                        : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
                    }`}
                  >
                    <span className="max-w-[78px] truncate font-semibold sm:max-w-[120px]">
                      {player.name}
                    </span>
                    <span className="font-mono-num text-[11px] opacity-80">
                      {player.movesMade}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Audio Mute + Forfeit / Restart */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (phase === 'PLAYING') {
                    endMatch(activeTurn, 'forfeit');
                  } else {
                    startNewMatch();
                  }
                }}
                aria-label={phase === 'PLAYING' ? 'Forfeit match' : 'New match'}
                title={phase === 'PLAYING' ? 'Forfeit turn' : 'New match'}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 cursor-pointer"
              >
                {phase === 'PLAYING' ? (
                  <Flag className="h-4 w-4" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Clean Countdown Progress Bar (25s) + Numeric Clock */}
          <div className="mt-2.5 flex items-center gap-3">
            <div
              className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-label="Turn countdown timer"
              aria-valuemin={0}
              aria-valuemax={extraTimeUsedThisTurn ? TURN_SECONDS + EXTRA_TIME_BONUS : TURN_SECONDS}
              aria-valuenow={Math.ceil(timeLeft)}
            >
              <motion.div
                className={`h-full rounded-full ${
                  isUrgent
                    ? 'bg-gradient-to-r from-red-600 to-red-400'
                    : 'bg-gradient-to-r from-amber-500 to-amber-300'
                }`}
                style={{width: `${timerPercent}%`}}
                transition={{duration: 0.08, ease: 'linear'}}
              />
            </div>
            <div className="flex shrink-0 items-center gap-2 text-xs">
              <span className="font-mono-num text-xs text-slate-400 sm:hidden">
                1980+ HI/EN
              </span>
              <span
                className={`font-mono-num min-w-[46px] text-right text-sm font-bold ${
                  isUrgent ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                {Math.ceil(timeLeft)}s
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Arena Layout (Centered on mobile, spacious side ledger on desktop) */}
      <div className="mx-auto flex w-full max-w-6xl flex-1 overflow-hidden">
        {/* Scrollable Movie Chain Feed (Newest top -> Oldest bottom) */}
        <main
          ref={chainTopRef}
          className="cinema-scroll flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6"
        >
          <div className="mx-auto max-w-2xl space-y-1 pb-6">
            {chain.map((entry, idx) => (
              <MovieChainCard
                key={entry.uid}
                entry={entry}
                index={idx}
                total={chain.length}
                isLatest={idx === 0}
                linkCounts={linkCounts}
                players={players}
                canRevealDeepCredits={
                  !isBotTurn &&
                  activePlayer.lifelines.deepCredits > 0 &&
                  !entry.deepCreditsRevealed
                }
                onRevealDeepCredits={handleRevealDeepCredits}
              />
            ))}
          </div>
        </main>

        {/* Desktop Side Match Ledger */}
        <aside className="cinema-scroll hidden w-72 shrink-0 overflow-y-auto border-l border-white/[0.08] bg-[#0d1320]/60 p-5 lg:block">
          <div>
            <h2 className="font-display text-sm font-semibold text-white">Match Ledger</h2>
            <p className="mt-1 text-xs text-slate-400">
              {chain.length} movie{chain.length === 1 ? '' : 's'} chained ·{' '}
              {burnedLinks.length} burned
            </p>
          </div>

          <div className="mt-5 border-t border-white/[0.08] pt-4">
            <h3 className="text-xs font-semibold text-slate-300">Active rules</h3>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-400">
              <li>· Primary language: Hindi or English</li>
              <li>· Release year: 1980 or later</li>
              <li>· Link cap: 3 uses per person</li>
              <li>· Shared: Full cast, Director, Composer, Writer</li>
              <li>· Multi-links: All unburned matches count (+1 each)</li>
              <li>· No repeated movies</li>
            </ul>
          </div>

          <div className="mt-5 border-t border-white/[0.08] pt-4">
            <h3 className="mb-2.5 flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Link usage</span>
              <span className="font-mono-num text-slate-500">{activeLedger.length}</span>
            </h3>

            {activeLedger.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500">
                People used to connect films appear here with their 3/3 burn count.
              </p>
            ) : (
              <ul className="space-y-2">
                {activeLedger.map((item) => (
                  <li
                    key={item.key}
                    className={`flex items-center justify-between gap-2 text-xs ${
                      item.burned ? 'text-red-300' : 'text-slate-200'
                    }`}
                  >
                    <span
                      className={`truncate ${
                        item.burned ? 'line-through decoration-red-400/80' : ''
                      }`}
                    >
                      {item.name}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono-num text-[11px] font-semibold">
                      {item.burned && <Flame className="h-3 w-3 text-red-400" />}
                      {item.count}/{MAX_LINK_USES}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Fixed Thumb-Zone Bottom Dock */}
      <BottomDock
        activePlayer={activePlayer}
        isBotTurn={isBotTurn}
        isSubmitting={isSubmitting}
        extraTimeUsedThisTurn={extraTimeUsedThisTurn}
        deepCreditsAlreadyRevealed={Boolean(currentEntry?.deepCreditsRevealed)}
        playedMovieIds={playedMovieIds}
        query={query}
        onQueryChange={setQuery}
        suggestions={suggestions}
        isSearching={isSearching}
        shakeKey={shakeKey}
        onSelectMovie={(item) => {
          void handleSelectMovie(item);
        }}
        onManualSubmit={(raw) => {
          void handleManualSubmit(raw);
        }}
        onSkip={handleSkip}
        onExtraTime={handleExtraTime}
        onRevealDeepCredits={handleRevealDeepCredits}
      />

      {/* Game Over Summary Modal */}
      <AnimatePresence>
        {phase === 'GAME_OVER' && result && (
          <GameOverModal
            result={result}
            players={players}
            linkCounts={linkCounts}
            onPlayAgain={startNewMatch}
            onBackToMenu={() => setPhase('TITLE_MENU')}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
