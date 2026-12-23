import React, {useState} from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {
  Bot,
  BookOpen,
  Play,
  Smartphone,
  Users,
  X,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Trash2,
} from 'lucide-react';
import {getSeedPoolStats} from '../data/seedPool';
import {
  checkOmdbAvailability,
  clearOmdbApiKey,
  getStoredOmdbApiKey,
  isOmdbKeyFromEnv,
  saveOmdbApiKey,
  testOmdbApiKey,
} from '../services/movieService';
import {
  type BotDifficulty,
  type GameMode,
  type MatchStats,
} from '../types/game';
import {PWAInstallButton} from './PWAInstallButton';

interface TitleScreenProps {
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  difficulty: BotDifficulty;
  onDifficultyChange: (diff: BotDifficulty) => void;
  player1Name: string;
  player2Name: string;
  onPlayer1NameChange: (name: string) => void;
  onPlayer2NameChange: (name: string) => void;
  stats: MatchStats;
  omdbConfigured: boolean;
  onOmdbStatusChange: (available: boolean, error?: string) => void;
  onStartMatch: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  mode,
  onModeChange,
  difficulty,
  onDifficultyChange,
  player1Name,
  player2Name,
  onPlayer1NameChange,
  onPlayer2NameChange,
  stats,
  omdbConfigured,
  onOmdbStatusChange,
  onStartMatch,
}) => {
  const [infoTab, setInfoTab] = useState<'rules' | 'android' | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(() => getStoredOmdbApiKey());
  const [hasSavedKey, setHasSavedKey] = useState(() => Boolean(getStoredOmdbApiKey()));
  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const keyFromEnv = isOmdbKeyFromEnv();
  const poolStats = getSeedPoolStats();

  const capCommands = `npm run build\nnpx cap add android\nnpx cap sync android\nnpx cap open android`;

  const copyCommands = () => {
    navigator.clipboard?.writeText(capCommands).then(() => {
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    });
  };

  const handleSaveKey = async () => {
    const cleaned = saveOmdbApiKey(apiKeyInput);
    setApiKeyInput(cleaned);
    setHasSavedKey(Boolean(cleaned));
    if (!cleaned) {
      setKeyFeedback({tone: 'error', text: 'Enter a valid OMDb API key first.'});
      if (keyFromEnv) {
        const status = await checkOmdbAvailability();
        onOmdbStatusChange(status.available, status.error);
      } else {
        onOmdbStatusChange(false);
      }
      return;
    }

    setTestingKey(true);
    setKeyFeedback(null);
    const status = await testOmdbApiKey(cleaned);
    setTestingKey(false);

    if (status.available) {
      setKeyFeedback({
        tone: 'success',
        text: 'Key verified — OMDb Live Search & Posters Active.',
      });
      onOmdbStatusChange(true);
    } else {
      setKeyFeedback({
        tone: 'error',
        text: status.error || 'OMDb rejected this key.',
      });
      onOmdbStatusChange(false, status.error);
    }
  };

  const handleClearKey = async () => {
    clearOmdbApiKey();
    setApiKeyInput('');
    setHasSavedKey(false);
    setKeyFeedback(null);
    if (keyFromEnv) {
      const status = await checkOmdbAvailability();
      onOmdbStatusChange(status.available, status.error);
    } else {
      onOmdbStatusChange(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[#0B0F19] text-[#F3F4F6]">
      {/* Generated Cinema Projector Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src="/src/assets/images/hero_cinema_backdrop_1798045500182.jpg"
          alt=""
          className="h-full w-full object-cover object-center opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0F19]/85 via-[#0B0F19]/75 to-[#0B0F19]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0F19]/90 via-transparent to-[#0B0F19]/90" />
      </div>

      {/* Minimal Clean Top Bar */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-5 pt-[calc(var(--safe-top)+1rem)] pb-4 sm:px-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <img
            src="/src/assets/images/cinema_app_icon_1798045505192.jpg"
            alt="CineLink emblem"
            className="h-8 w-8 rounded-lg object-cover ring-1 ring-amber-400/30"
          />
          <span className="font-display text-lg font-bold tracking-tight text-white">
            CineLink
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setInfoTab('rules')}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-slate-300 transition-colors hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="h-4 w-4 text-amber-400" />
            <span>Rules</span>
          </button>
          <button
            type="button"
            onClick={() => setInfoTab('android')}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-slate-300 transition-colors hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Smartphone className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">Android &amp; API</span>
            <span className="sm:hidden">App</span>
          </button>
          <PWAInstallButton compact />
        </div>
      </header>

      {/* Main Centered Split Hero */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center px-5 py-6 sm:px-8 lg:py-10">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Hero Copy */}
          <motion.section
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.35, ease: [0.16, 1, 0.3, 1]}}
            className="lg:col-span-7"
          >
            <p className="font-mono-num text-xs font-medium tracking-wide text-amber-400">
              1980+ · Hindi &amp; English · 25s Turn Clock
            </p>
            <h1 className="font-display mt-3 text-[clamp(2.4rem,5vw,4rem)] font-bold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
              Chain Bollywood &amp; Hollywood before time runs out.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
              Every battle opens on an iconic post-1980 Hindi blockbuster. Take turns naming
              films that share a cast or crew member — with each person limited to 3 links
              per match.
            </p>

            {/* Clean unboxed match stats row */}
            <div className="mt-8 grid max-w-md grid-cols-3 gap-6 border-t border-white/10 pt-6">
              <div>
                <p className="font-mono-num text-2xl font-bold text-white">
                  {stats.matchesPlayed}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">Matches</p>
              </div>
              <div>
                <p className="font-mono-num text-2xl font-bold text-amber-400">
                  {stats.longestChain}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">Best Chain</p>
              </div>
              <div>
                <p className="font-mono-num text-2xl font-bold text-white">
                  {poolStats.total}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {omdbConfigured ? 'Starter + Live OMDb' : 'Starter Pool'}
                </p>
              </div>
            </div>
          </motion.section>

          {/* Right Setup Card */}
          <motion.section
            initial={{opacity: 0, y: 16}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1]}}
            className="rounded-2xl border border-white/10 bg-[#111827]/90 p-5 shadow-2xl backdrop-blur-md sm:p-6 lg:col-span-5"
          >
            <h2 className="font-display text-lg font-semibold text-white">Match Setup</h2>

            {/* Mode Segmented Toggle */}
            <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B0F19] p-1">
              <button
                type="button"
                onClick={() => onModeChange('bot')}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'bot'
                    ? 'bg-amber-500 text-[#0B0F19] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Bot className="h-4 w-4" />
                <span>Vs. Bot</span>
              </button>
              <button
                type="button"
                onClick={() => onModeChange('local')}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'local'
                    ? 'bg-amber-500 text-[#0B0F19] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="h-4 w-4" />
                <span>Pass &amp; Play</span>
              </button>
            </div>

            {/* Bot Difficulty */}
            {mode === 'bot' && (
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium text-slate-400">
                  Bot difficulty
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['casual', 'cinephile'] as BotDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => onDifficultyChange(diff)}
                      className={`min-h-[42px] rounded-xl border text-xs font-semibold capitalize transition-colors cursor-pointer ${
                        difficulty === diff
                          ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      {diff === 'casual' ? 'Casual' : 'Cinephile'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Player Names */}
            <div className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="player1-name"
                  className="mb-1 block text-xs font-medium text-slate-400"
                >
                  Player 1
                </label>
                <input
                  id="player1-name"
                  type="text"
                  maxLength={18}
                  value={player1Name}
                  onChange={(e) => onPlayer1NameChange(e.target.value)}
                  placeholder="Player 1"
                  className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#0B0F19] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              {mode === 'local' && (
                <div>
                  <label
                    htmlFor="player2-name"
                    className="mb-1 block text-xs font-medium text-slate-400"
                  >
                    Player 2
                  </label>
                  <input
                    id="player2-name"
                    type="text"
                    maxLength={18}
                    value={player2Name}
                    onChange={(e) => onPlayer2NameChange(e.target.value)}
                    placeholder="Player 2"
                    className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#0B0F19] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Lifeline Inventory Summary */}
            <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] pt-4 text-xs text-slate-400">
              <span>Per player lifelines</span>
              <span className="font-mono-num text-slate-200">
                Skip x1 · +15s x2 · Credits x2
              </span>
            </div>

            <button
              type="button"
              onClick={onStartMatch}
              className="mt-5 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-[#0B0F19] shadow-lg shadow-amber-500/15 transition-colors hover:bg-amber-400 active:scale-[0.99] cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Start Match</span>
            </button>
          </motion.section>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 px-5 pb-[calc(var(--safe-bottom)+1rem)] pt-2 text-center text-xs text-slate-500">
        {omdbConfigured
          ? 'OMDb Live Search & Posters Active'
          : `${poolStats.total} curated starter films ready · Add your OMDb key in Android & API for live search & posters`}
      </footer>

      {/* Rules / Android Build Modal */}
      <AnimatePresence>
        {infoTab && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            onClick={() => setInfoTab(null)}
          >
            <motion.div
              initial={{opacity: 0, scale: 0.96, y: 10}}
              animate={{opacity: 1, scale: 1, y: 0}}
              exit={{opacity: 0, scale: 0.96, y: 10}}
              transition={{duration: 0.18}}
              onClick={(e) => e.stopPropagation()}
              className="cinema-scroll max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#111827] p-6 text-slate-200 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-display text-xl font-bold text-white">
                  {infoTab === 'rules' ? 'How to Play' : 'Android APK & OMDb Setup'}
                </h3>
                <button
                  type="button"
                  onClick={() => setInfoTab(null)}
                  aria-label="Close modal"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {infoTab === 'rules' ? (
                <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-300">
                  <p>
                    <strong className="text-white">Opening Film:</strong> Every match starts
                    with a random post-1980 Hindi blockbuster. Top 3 billed cast members are
                    always visible on every card.
                  </p>
                  <p>
                    <strong className="text-white">Strict Eligibility:</strong> Only original
                    Hindi (<span className="font-mono-num text-amber-300">hi</span>) or English
                    (<span className="font-mono-num text-amber-300">en</span>) movies released
                    on or after <span className="font-mono-num text-amber-300">1980-01-01</span>{' '}
                    are accepted.
                  </p>
                  <p>
                    <strong className="text-white">3X Multi-Link Rule:</strong> Every shared
                    unburned person across the full cast (lead + supporting), director, composer,
                    or writer counts simultaneously (+1 toward{' '}
                    <span className="font-mono-num text-amber-300">3/3</span>). At{' '}
                    <span className="font-mono-num text-red-400">3/3 BURNED</span>, they are
                    ignored while any other unburned link still allows the move. Only the top 3
                    billed cast show on cards by default; Deep Credits unlocks supporting cast
                    &amp; crew.
                  </p>
                  <p>
                    <strong className="text-white">Clock &amp; Repeats:</strong> 25 seconds per
                    turn. Movies cannot be repeated. Running out of time loses the match.
                  </p>
                  <div className="border-t border-white/10 pt-3">
                    <p className="mb-1.5 font-semibold text-white">Tactical Lifelines</p>
                    <ul className="space-y-1 text-xs text-slate-300">
                      <li>· Skip (x1): Passes turn back on the same current movie.</li>
                      <li>· +15s (x2): Adds 15 seconds once per turn.</li>
                      <li>
                        · Deep Credits (x2): Reveals director, composer, writers &amp; actors #4+
                        on the active card.
                      </li>
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-4 text-sm text-slate-300">
                  <div>
                    <p className="font-semibold text-white">Install as PWA</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      Open this site in Android Chrome and tap Install App or menu → Add to
                      Home screen for full standalone mode.
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-white">Package Android APK (Capacitor)</p>
                      <button
                        type="button"
                        onClick={copyCommands}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
                      >
                        {copiedCmd ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="mt-2 overflow-x-auto rounded-xl border border-white/10 bg-[#0B0F19] p-3 font-mono-num text-xs text-amber-200">
                      {capCommands}
                    </pre>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#0B0F19]/80 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1.5 font-semibold text-white">
                        <KeyRound className="h-4 w-4 text-amber-400" />
                        <span>Live OMDb API Key</span>
                      </p>
                      <span
                        className={`font-mono-num text-[11px] font-medium ${
                          omdbConfigured ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {omdbConfigured ? 'Active' : 'Not connected'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      Calls <span className="font-mono-num text-slate-200">omdbapi.com</span>{' '}
                      directly from your browser with permanent{' '}
                      <span className="font-mono-num text-slate-200">omdb_cache_v1</span>{' '}
                      caching. Saved locally in{' '}
                      <span className="font-mono-num text-amber-200">omdb_api_key</span>
                      {keyFromEnv ? ' (VITE_OMDB_API_KEY is also set in build env).' : '.'}
                    </p>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <input
                          type={showKey ? 'text' : 'password'}
                          value={apiKeyInput}
                          onChange={(e) => {
                            setApiKeyInput(e.target.value);
                            if (keyFeedback) setKeyFeedback(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !testingKey) {
                              e.preventDefault();
                              void handleSaveKey();
                            }
                          }}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="Enter OMDb API key..."
                          aria-label="OMDb API key"
                          className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#111827] pl-3.5 pr-11 font-mono-num text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((prev) => !prev)}
                          aria-label={showKey ? 'Hide API key' : 'Show API key'}
                          className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          {showKey ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveKey()}
                          disabled={testingKey}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-[#0B0F19] transition-colors hover:bg-amber-400 disabled:opacity-60 sm:flex-none whitespace-nowrap cursor-pointer"
                        >
                          {testingKey ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Testing...</span>
                            </>
                          ) : (
                            <span>Save Key</span>
                          )}
                        </button>
                        {hasSavedKey && (
                          <button
                            type="button"
                            onClick={() => void handleClearKey()}
                            disabled={testingKey}
                            aria-label="Clear saved API key"
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:opacity-60 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {keyFeedback && (
                      <p
                        role="status"
                        className={`mt-2.5 text-xs font-medium ${
                          keyFeedback.tone === 'success'
                            ? 'text-emerald-400'
                            : 'text-red-400'
                        }`}
                      >
                        {keyFeedback.text}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setInfoTab(null)}
                className="mt-6 min-h-[44px] w-full rounded-xl bg-amber-500 text-sm font-bold text-[#0B0F19] transition-colors hover:bg-amber-400 cursor-pointer"
              >
                Done
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
