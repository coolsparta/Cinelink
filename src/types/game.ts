export type CreditCategory = 'cast' | 'director' | 'writer' | 'composer';

export interface PersonCredit {
  name: string;
  normalizedKey: string;
  role: string;
  category: CreditCategory;
  billingOrder?: number;
}

/**
 * Raw OMDb-compatible movie shape returned by OMDb (?i=tt...&plot=short).
 */
export interface SeedMovieRaw {
  imdbID: string;
  Title: string;
  Year: string;
  Language: string;
  Poster: string;
  Actors: string;
  Director: string;
  Writer: string;
  Plot?: string;
}

/**
 * Unified eligible-movies.json entry shape supporting both Wikidata SPARQL
 * arrays ({ cast, directors, writers, composers, sitelinks }) and legacy OMDb CSV fields.
 */
export interface EligibleIndexMovie {
  imdbID: string;
  Title: string;
  Year: string | number;
  Language: string;
  Poster?: string;
  Plot?: string;
  sitelinks?: number;
  Votes?: number;
  cast?: string[];
  directors?: string[];
  writers?: string[];
  composers?: string[];
  Actors?: string;
  Director?: string;
  Writer?: string;
}

export interface MovieRecord {
  id: string; // IMDb ID (e.g. "tt0112870") or Wikidata Q-ID
  title: string;
  originalLanguage: string; // 'hi' | 'en' | raw lowercase primary language
  languageLabel: string; // Display label (e.g. "Hindi", "English", "Hindi, English")
  year: number;
  posterPath: string | null;
  topCast: PersonCredit[]; // Always-visible first 3 cast members
  supportingCast: PersonCredit[]; // Cast #4 onward (revealed via Deep Credits)
  directors: PersonCredit[]; // Director list
  writers: PersonCredit[]; // Screenwriter / Writer list
  composers: PersonCredit[]; // Composer list (wdt:P86)
  director: string; // Primary director display text
  plot?: string;
  palette: [string, string];
  source: 'omdb' | 'seed';
}

export interface SearchMovieItem {
  id: string; // IMDb ID
  title: string;
  originalLanguage: string; // 'hi' | 'en' | '' (when search preview has no lang yet)
  year: number;
  posterPath: string | null;
  popularity: number;
  source: 'omdb' | 'seed';
  subtitle?: string;
}

export interface RejectedMovieInfo {
  title: string;
  reason: 'language' | 'era';
  originalLanguage: string;
  year: number;
}

export type PlayerSlot = 1 | 2;
export type GameMode = 'bot' | 'local';
export type BotDifficulty = 'casual' | 'cinephile';
export type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

export interface LifelineCharges {
  skip: number;
  extraTime: number;
  deepCredits: number;
}

export interface PlayerState {
  id: PlayerSlot;
  name: string;
  isBot: boolean;
  lifelines: LifelineCharges;
  movesMade: number;
  skippedCount: number;
}

export interface ChainLink {
  key: string;
  name: string;
  role: string;
  category: CreditCategory;
  newCount: number;
  justBurned: boolean;
}

export interface ChainEntry {
  uid: string;
  movie: MovieRecord;
  playedBy: 'starter' | PlayerSlot;
  linkedVia: ChainLink[];
  deepCreditsRevealed: boolean;
  revealedBy?: PlayerSlot;
  playedAt: number;
}

export interface LinkUsageEntry {
  key: string;
  name: string;
  category: CreditCategory;
  count: number;
  burned: boolean;
}

export type ToastTone = 'error' | 'warning' | 'success' | 'info';

export interface GameToast {
  id: number;
  message: string;
  detail?: string;
  tone: ToastTone;
}

export type WinReason = 'timeout' | 'forfeit' | 'exhausted' | 'no_move';

export interface GameResult {
  winner: PlayerSlot;
  loser: PlayerSlot;
  reason: WinReason;
  chainLength: number;
  durationSec: number;
}

export interface MatchStats {
  winsP1: number;
  winsP2: number;
  longestChain: number;
  matchesPlayed: number;
}

export const TURN_SECONDS = 25;
export const LOW_TIMER_SECONDS = 6;
export const EXTRA_TIME_BONUS = 15;
export const MAX_LINK_USES = 3;
export const MIN_RELEASE_YEAR = 1980;
export const FULL_POOL_ENFORCEMENT_THRESHOLD = 1000;
export const ALLOWED_LANGUAGES = new Set(['hi', 'en']);

export const INITIAL_LIFELINES: LifelineCharges = {
  skip: 1,
  extraTime: 2,
  deepCredits: 2,
};
