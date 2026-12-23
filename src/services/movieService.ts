import {
  REJECTED_EXAMPLES,
  SEED_MOVIES,
  SEED_MOVIE_BY_ID,
  STARTER_IMDB_IDS,
  STARTER_SEED_MOVIES,
  searchSeedMovies,
} from '../data/seedPool';
import {
  ALLOWED_LANGUAGES,
  MIN_RELEASE_YEAR,
  type MovieRecord,
  type RejectedMovieInfo,
  type SearchMovieItem,
  type SeedMovieRaw,
} from '../types/game';
import {
  omdbToMovieRecord,
  parseOmdbYear,
  parsePrimaryLanguage,
} from '../utils/omdbParser';

const OMDB_BASE = 'https://www.omdbapi.com/';
const CLIENT_MOVIE_CACHE_KEY = 'omdb_cache_v1';
const OMDB_KEY_STORAGE = 'omdb_api_key';
const IMDB_ID_PATTERN = /^tt\d{6,10}$/;

const CLIENT_SEARCH_CACHE = new Map<string, SearchMovieItem[]>();
const rejectedDetailCache = new Map<
  string,
  {code: 'INVALID_ERA' | 'INVALID_LANGUAGE'; message: string; title: string; year: number; language: string}
>();

// In-memory auth circuit-breaker so an invalid key doesn't spam OMDb on every keystroke.
// Automatically resets when a new key is saved or cleared.
let rejectedApiKeyValue: string | null = null;
let rejectedApiKeyReason: string | null = null;
let onAuthRejectedCallback: ((reason: string) => void) | null = null;

function sanitizeKey(raw: string | null | undefined): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '').trim();
}

/**
 * Resolves the OMDb API key for static browser hosting (Vercel / GitHub Pages / Capacitor):
 *   1. Build-time Vite env var (`VITE_OMDB_API_KEY`)
 *   2. User-saved key in `localStorage` (`omdb_api_key`)
 */
export function getOmdbApiKey(): string {
  const envKey = sanitizeKey(import.meta.env.VITE_OMDB_API_KEY as string | undefined);
  if (envKey && envKey !== 'MY_OMDB_API_KEY') return envKey;
  if (typeof window === 'undefined') return '';
  try {
    return sanitizeKey(window.localStorage.getItem(OMDB_KEY_STORAGE));
  } catch {
    return '';
  }
}

export function getStoredOmdbApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return sanitizeKey(window.localStorage.getItem(OMDB_KEY_STORAGE));
  } catch {
    return '';
  }
}

export function isOmdbKeyFromEnv(): boolean {
  const envKey = sanitizeKey(import.meta.env.VITE_OMDB_API_KEY as string | undefined);
  return Boolean(envKey && envKey !== 'MY_OMDB_API_KEY');
}

export function saveOmdbApiKey(rawKey: string): string {
  const cleaned = sanitizeKey(rawKey);
  if (typeof window !== 'undefined') {
    try {
      if (cleaned) {
        window.localStorage.setItem(OMDB_KEY_STORAGE, cleaned);
      } else {
        window.localStorage.removeItem(OMDB_KEY_STORAGE);
      }
    } catch {
      // Ignore storage errors
    }
  }
  // Reset search cache & auth circuit breaker immediately for the new key
  rejectedApiKeyValue = null;
  rejectedApiKeyReason = null;
  CLIENT_SEARCH_CACHE.clear();
  return cleaned;
}

export function clearOmdbApiKey(): void {
  saveOmdbApiKey('');
}

function isKeyRejected(apiKey: string): boolean {
  return Boolean(apiKey && rejectedApiKeyValue === apiKey);
}

function recordKeyRejection(apiKey: string, reason: string): void {
  if (rejectedApiKeyValue !== apiKey) {
    rejectedApiKeyValue = apiKey;
    rejectedApiKeyReason = reason;
    console.warn(`[OMDb] Key rejected (${reason}). Update your key in Android & API settings.`);
  }
}

// Load permanently cached OMDb movies from localStorage so the same IMDb ID is never fetched twice
function loadPersistedMovieCache(): Map<string, MovieRecord> {
  const map = new Map<string, MovieRecord>();
  try {
    const raw = localStorage.getItem(CLIENT_MOVIE_CACHE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, MovieRecord>;
    for (const [id, movie] of Object.entries(parsed)) {
      if (movie && typeof movie.id === 'string' && movie.title) {
        map.set(id, Array.isArray(movie.composers) ? movie : {...movie, composers: []});
      }
    }
  } catch {
    // Ignore storage parse/access errors
  }
  return map;
}

const movieDetailCache = loadPersistedMovieCache();

function persistMovieToCache(movie: MovieRecord): void {
  movieDetailCache.set(movie.id, movie);
  try {
    const entries = Array.from(movieDetailCache.entries()).slice(-1000);
    localStorage.setItem(CLIENT_MOVIE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore quota errors
  }
}

export function isMovieHydratedOrCached(imdbID: string): boolean {
  if (movieDetailCache.has(imdbID)) return true;
  const seed = SEED_MOVIE_BY_ID.get(imdbID);
  return Boolean(seed && seed.topCast.length > 0 && seed.posterPath);
}

export function getAllCachedMovies(): MovieRecord[] {
  return Array.from(movieDetailCache.values());
}

interface OmdbSearchItem {
  imdbID: string;
  Title: string;
  Year: string;
  Type: string;
  Poster: string;
}

interface OmdbSearchResponse {
  Response: 'True' | 'False';
  Search?: OmdbSearchItem[];
  Error?: string;
}

interface OmdbDetailResponse extends SeedMovieRaw {
  Response: 'True' | 'False';
  Error?: string;
}

/**
 * Calls https://www.omdbapi.com/ directly from the browser (no /api backend needed).
 */
async function fetchOmdbDirect<T>(
  params: Record<string, string>,
  overrideKey?: string,
  signal?: AbortSignal
): Promise<T> {
  const apiKey = overrideKey !== undefined ? sanitizeKey(overrideKey) : getOmdbApiKey();
  if (!apiKey) {
    const missingErr = new Error('OMDB_API_KEY not configured.') as Error & {code?: string};
    missingErr.code = 'OMDB_REQUIRED';
    throw missingErr;
  }

  const url = new URL(OMDB_BASE);
  url.searchParams.set('apikey', apiKey);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const combinedSignal = signal ?? AbortSignal.timeout(7000);
  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {Accept: 'application/json'},
    signal: combinedSignal,
  });

  const rawText = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (
    res.status === 401 ||
    (parsed && typeof parsed.Error === 'string' && /invalid api key|no api key/i.test(parsed.Error))
  ) {
    const reason =
      (parsed && typeof parsed.Error === 'string' && parsed.Error.trim()) || 'Invalid API key!';
    if (overrideKey === undefined) {
      recordKeyRejection(apiKey, reason);
    }
    const authErr = new Error(reason) as Error & {code?: string};
    authErr.code = 'OMDB_INVALID_KEY';
    throw authErr;
  }

  if (!res.ok) {
    const msg =
      (parsed && typeof parsed.Error === 'string' && parsed.Error.trim()) ||
      `OMDB_HTTP_${res.status}`;
    const httpErr = new Error(msg) as Error & {code?: string};
    httpErr.code = 'OMDB_ERROR';
    throw httpErr;
  }

  if (!parsed) {
    const parseErr = new Error('Invalid JSON response from OMDb.') as Error & {code?: string};
    parseErr.code = 'OMDB_ERROR';
    throw parseErr;
  }

  return parsed as unknown as T;
}

export interface OmdbHealthStatus {
  available: boolean;
  error?: string;
}

/**
 * Tests an OMDb API key directly against https://www.omdbapi.com/ using 3 Idiots (tt1187043)
 * and permanently caches the movie on success to save quota.
 */
export async function testOmdbApiKey(rawKey: string): Promise<OmdbHealthStatus> {
  const cleaned = sanitizeKey(rawKey);
  if (!cleaned) {
    return {available: false, error: 'Please enter an OMDb API key.'};
  }
  try {
    const data = await fetchOmdbDirect<OmdbDetailResponse>(
      {i: 'tt1187043', plot: 'short'},
      cleaned
    );
    if (data.Response === 'False' || !data.Title) {
      return {available: false, error: data.Error?.trim() || 'OMDb rejected this key.'};
    }
    const movie = omdbToMovieRecord(data, 'omdb');
    persistMovieToCache(movie);
    // Clear any previous rejection for this key
    if (rejectedApiKeyValue === cleaned) {
      rejectedApiKeyValue = null;
      rejectedApiKeyReason = null;
    }
    return {available: true};
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach OMDb API.';
    return {available: false, error: msg};
  }
}

/**
 * Checks whether a working OMDb API key is configured via VITE_OMDB_API_KEY
 * or localStorage ('omdb_api_key').
 */
export async function checkOmdbAvailability(): Promise<OmdbHealthStatus> {
  const apiKey = getOmdbApiKey();
  if (!apiKey) {
    return {available: false};
  }
  if (isKeyRejected(apiKey)) {
    return {available: false, error: rejectedApiKeyReason || 'Invalid API key!'};
  }
  const status = await testOmdbApiKey(apiKey);
  if (!status.available && /invalid api key|no api key/i.test(status.error || '')) {
    recordKeyRejection(apiKey, status.error || 'Invalid API key!');
  }
  return status;
}

/**
 * Instant search across the curated Bollywood & Hollywood starter pool.
 */
export function searchLocalSeed(query: string): SearchMovieItem[] {
  return searchSeedMovies(query, 10);
}

/**
 * Direct OMDb search (?s=<query>&type=movie) from the browser, filtered to Year >= 1980.
 */
export async function searchOmdbLive(
  query: string,
  signal?: AbortSignal,
  onOmdbError?: (errorMessage: string, code?: string) => void
): Promise<SearchMovieItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const apiKey = getOmdbApiKey();
  if (!apiKey) return [];
  if (isKeyRejected(apiKey)) {
    onOmdbError?.(rejectedApiKeyReason || 'Invalid API key!', 'OMDB_INVALID_KEY');
    return [];
  }

  const cacheKey = trimmed.toLowerCase();
  const cached = CLIENT_SEARCH_CACHE.get(cacheKey);
  if (cached) return cached;

  try {
    const data = await fetchOmdbDirect<OmdbSearchResponse>(
      {s: trimmed, type: 'movie'},
      undefined,
      signal
    );

    if (data.Response === 'False' || !Array.isArray(data.Search)) {
      const errMsg = data.Error?.trim() || 'OMDb returned no results.';
      const isNormalMiss = /movie not found|too many results/i.test(errMsg);
      if (isNormalMiss) {
        CLIENT_SEARCH_CACHE.set(cacheKey, []);
        return [];
      }
      console.warn(`[OMDb] Search "${trimmed}":`, errMsg);
      onOmdbError?.(errMsg, 'OMDB_ERROR');
      return [];
    }

    const seen = new Set<string>();
    const results: SearchMovieItem[] = [];
    for (const item of data.Search) {
      if (!item?.imdbID || !IMDB_ID_PATTERN.test(item.imdbID) || seen.has(item.imdbID)) continue;
      const year = parseOmdbYear(item.Year);
      if (!Number.isFinite(year) || year < MIN_RELEASE_YEAR) continue;
      seen.add(item.imdbID);

      const poster =
        item.Poster && item.Poster !== 'N/A' && /^https?:\/\//i.test(item.Poster)
          ? item.Poster.replace(/^http:\/\//i, 'https://')
          : null;

      results.push({
        id: item.imdbID,
        title: item.Title,
        originalLanguage: SEED_MOVIE_BY_ID.get(item.imdbID)?.originalLanguage || '',
        year,
        posterPath: poster,
        popularity: 60,
        source: 'omdb',
        subtitle: `IMDb · ${item.Year}`,
      });
    }

    CLIENT_SEARCH_CACHE.set(cacheKey, results);
    return results;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const code = (err as {code?: string})?.code;
    const msg = err instanceof Error ? err.message : 'Network error reaching OMDb search.';
    if (code === 'OMDB_INVALID_KEY') {
      onOmdbError?.(msg, 'OMDB_INVALID_KEY');
      return [];
    }
    console.warn(`[OMDb] Search "${trimmed}" failed:`, msg);
    onOmdbError?.(msg, code);
    return [];
  }
}

/**
 * Merges instant local starter matches with live OMDb search results (?s=<query>&type=movie),
 * prioritizing live OMDb posters and filtering strictly to Year >= 1980.
 */
export async function searchMoviesMerged(
  query: string,
  useOmdb: boolean,
  signal?: AbortSignal,
  onOmdbError?: (errorMessage: string, code?: string) => void
): Promise<SearchMovieItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const localResults = searchSeedMovies(trimmed, 8);

  if (!useOmdb) {
    return localResults;
  }

  const omdbResults = await searchOmdbLive(trimmed, signal, onOmdbError);
  const merged: SearchMovieItem[] = [];
  const seen = new Set<string>();

  for (const item of omdbResults) {
    if (seen.has(item.id) || item.year < MIN_RELEASE_YEAR) continue;
    seen.add(item.id);
    const seed = SEED_MOVIE_BY_ID.get(item.id);
    merged.push({
      ...item,
      originalLanguage: item.originalLanguage || seed?.originalLanguage || '',
    });
  }

  for (const item of localResults) {
    if (seen.has(item.id) || item.year < MIN_RELEASE_YEAR) continue;
    seen.add(item.id);
    merged.push(item);
  }

  return merged.slice(0, 12);
}

/**
 * Fetches and permanently caches full movie details + poster directly from OMDb
 * (?i=<imdbID>&plot=short). Checks memory + localStorage (omdb_cache_v1) first
 * so the same IMDb ID is never requested twice.
 */
export async function fetchMovieDetails(
  imdbID: string,
  useOmdb: boolean
): Promise<MovieRecord> {
  // 1. Check permanent memory + localStorage cache (omdb_cache_v1) — 0 API call
  const cached = movieDetailCache.get(imdbID);
  if (cached) return cached;

  const rejected = rejectedDetailCache.get(imdbID);
  if (rejected) {
    const err = new Error(rejected.message) as Error & {
      code?: string;
      meta?: {title?: string; year?: number; language?: string};
    };
    err.code = rejected.code;
    err.meta = {title: rejected.title, year: rejected.year, language: rejected.language};
    throw err;
  }

  const apiKey = getOmdbApiKey();

  // 2. Fetch live directly from https://www.omdbapi.com/
  if (useOmdb && apiKey && !isKeyRejected(apiKey) && IMDB_ID_PATTERN.test(imdbID)) {
    try {
      const data = await fetchOmdbDirect<OmdbDetailResponse>({
        i: imdbID,
        plot: 'short',
      });

      if (data.Response === 'False' || !data.Title) {
        const errMsg = data.Error?.trim() || 'Movie not found on OMDb.';
        const apiErr = new Error(errMsg) as Error & {code?: string};
        apiErr.code = /not found|incorrect imdb id/i.test(errMsg) ? 'OMDB_NOT_FOUND' : 'OMDB_ERROR';
        throw apiErr;
      }

      const year = parseOmdbYear(data.Year);
      const langInfo = parsePrimaryLanguage(data.Language);

      // Strict 1980+ cutoff check
      if (!Number.isFinite(year) || year < MIN_RELEASE_YEAR) {
        const info = {
          code: 'INVALID_ERA' as const,
          message: 'Only movies from 1980 or later are allowed!',
          title: data.Title,
          year,
          language: data.Language || 'Unknown',
        };
        rejectedDetailCache.set(imdbID, info);
        const eraErr = new Error(info.message) as Error & {
          code?: string;
          meta?: {title?: string; year?: number; language?: string};
        };
        eraErr.code = info.code;
        eraErr.meta = {title: info.title, year: info.year, language: info.language};
        throw eraErr;
      }

      // Strict primary Hindi / English language check
      if (!langInfo.isAllowed) {
        const info = {
          code: 'INVALID_LANGUAGE' as const,
          message: 'Only Hindi and English films are allowed!',
          title: data.Title,
          year,
          language: langInfo.primaryName,
        };
        rejectedDetailCache.set(imdbID, info);
        const langErr = new Error(info.message) as Error & {
          code?: string;
          meta?: {title?: string; year?: number; language?: string};
        };
        langErr.code = info.code;
        langErr.meta = {title: info.title, year: info.year, language: info.language};
        throw langErr;
      }

      const movie = omdbToMovieRecord(data, 'omdb');
      persistMovieToCache(movie);
      return movie;
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code === 'INVALID_ERA' || code === 'INVALID_LANGUAGE') {
        throw err;
      }
      if (code === 'OMDB_INVALID_KEY') {
        const msg = err instanceof Error ? err.message : 'Invalid API key!';
        onAuthRejectedCallback?.(msg);
        const seed = SEED_MOVIE_BY_ID.get(imdbID);
        if (seed) return seed;
        throw err;
      }
      if (code === 'OMDB_ERROR' || code === 'OMDB_NOT_FOUND') {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Network error reaching OMDb.';
      console.warn(`[OMDb] Detail ${imdbID} failed:`, msg);
      // Fall through to starter pool on transient network failure
    }
  }

  // 3. Curated starter pool fallback (works immediately offline or before key is entered)
  const seed = SEED_MOVIE_BY_ID.get(imdbID);
  if (seed) {
    return seed;
  }

  const missingError = new Error(
    useOmdb
      ? 'Could not load movie details from OMDb.'
      : 'Add your OMDb API key in Android & API settings to search live movies.'
  ) as Error & {code?: string};
  missingError.code = useOmdb ? 'OMDB_UNAVAILABLE' : 'OMDB_REQUIRED';
  throw missingError;
}

export function setOmdbAuthRejectedHandler(handler: ((reason: string) => void) | null): void {
  onAuthRejectedCallback = handler;
}

/**
 * Picks a random iconic post-1980 Bollywood blockbuster from the curated starter pool.
 * Prefers the permanently cached OMDb record (with real poster) if already hydrated.
 */
export function pickRandomStarterMovie(excludeId?: string): MovieRecord {
  const pool = STARTER_SEED_MOVIES.filter((m) => m.id !== excludeId);
  const picked =
    pool.length > 0
      ? pool[Math.floor(Math.random() * pool.length)]
      : SEED_MOVIE_BY_ID.get(STARTER_IMDB_IDS[0]) ?? SEED_MOVIES[0];
  return movieDetailCache.get(picked.id) ?? picked;
}

/**
 * Detects known pre-1980 or non-Hindi/non-English titles for crisp rejection alerts.
 */
export function detectKnownRejectedTitle(query: string): RejectedMovieInfo | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return REJECTED_EXAMPLES.find((r) => r.title.toLowerCase() === q) || null;
}

export function getSeedMovies(): MovieRecord[] {
  return SEED_MOVIES;
}

export function isMovieLanguageAndYearValid(movie: MovieRecord): boolean {
  return (
    ALLOWED_LANGUAGES.has(movie.originalLanguage) &&
    Number.isFinite(movie.year) &&
    movie.year >= MIN_RELEASE_YEAR
  );
}
