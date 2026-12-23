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
} from '../types/game';

const CLIENT_MOVIE_CACHE_KEY = 'omdb_cache_v1';
const CLIENT_SEARCH_CACHE = new Map<string, SearchMovieItem[]>();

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

export interface OmdbHealthStatus {
  available: boolean;
  error?: string;
}

/**
 * Checks whether the backend server has a working OMDB_API_KEY configured.
 */
export async function checkOmdbAvailability(): Promise<OmdbHealthStatus> {
  try {
    const res = await fetch('/api/health', {method: 'GET', signal: AbortSignal.timeout(3000)});
    if (!res.ok) return {available: false};
    const data = (await res.json()) as {omdbConfigured?: boolean; omdbError?: string};
    return {
      available: Boolean(data.omdbConfigured),
      error: data.omdbError,
    };
  } catch {
    return {available: false};
  }
}

/**
 * Instant search across the curated Bollywood & Hollywood starter pool.
 */
export function searchLocalSeed(query: string): SearchMovieItem[] {
  return searchSeedMovies(query, 10);
}

/**
 * Direct OMDb search (?s=<query>&type=movie) via our server proxy, filtered to Year >= 1980.
 * Logs and surfaces exact OMDb error messages (e.g. "Invalid API key!", "Request limit reached!").
 */
export async function searchOmdbLive(
  query: string,
  signal?: AbortSignal,
  onOmdbError?: (errorMessage: string, code?: string) => void
): Promise<SearchMovieItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = CLIENT_SEARCH_CACHE.get(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(`/api/movies/search?q=${encodeURIComponent(trimmed)}`, {signal});
    const data = (await res.json().catch(() => ({}))) as {
      results?: SearchMovieItem[];
      error?: string;
      omdbError?: string;
      code?: string;
    };
    if (data.code === 'OMDB_INVALID_KEY' || data.omdbError) {
      onOmdbError?.(data.omdbError || data.error || 'Invalid API key!', 'OMDB_INVALID_KEY');
      return [];
    }
    if (!res.ok) {
      const msg = data.error || `OMDb search failed (HTTP ${res.status}).`;
      if (res.status !== 503) {
        console.warn(`[OMDb] Search "${trimmed}":`, msg);
        onOmdbError?.(msg, data.code);
      }
      return [];
    }
    const results = (Array.isArray(data.results) ? data.results : []).filter(
      (item) => Number.isFinite(item.year) && item.year >= MIN_RELEASE_YEAR
    );
    CLIENT_SEARCH_CACHE.set(cacheKey, results);
    return results;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const msg = err instanceof Error ? err.message : 'Network error reaching OMDb search.';
    console.warn(`[OMDb] Search "${trimmed}" failed:`, msg);
    onOmdbError?.(msg);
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

  // Put live OMDb results first when they have real poster artwork so dropdown feels vivid
  for (const item of omdbResults) {
    if (seen.has(item.id) || item.year < MIN_RELEASE_YEAR) continue;
    seen.add(item.id);
    // Attach known local language metadata if available (without filtering out unknown OMDb films)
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
 * Fetches and permanently caches full movie details + poster from OMDb (?i=<imdbID>&plot=short).
 * Checks memory + localStorage (omdb_cache_v1) first so the same IMDb ID is never requested twice.
 */
export async function fetchMovieDetails(
  imdbID: string,
  useOmdb: boolean
): Promise<MovieRecord> {
  // 1. Check permanent memory + localStorage cache (omdb_cache_v1) — 0 API call
  const cached = movieDetailCache.get(imdbID);
  if (cached) return cached;

  // 2. Fetch live from OMDb via our server proxy
  if (useOmdb && /^tt\d{6,10}$/.test(imdbID)) {
    try {
      const res = await fetch(`/api/movies/${encodeURIComponent(imdbID)}`, {
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 422) {
        const body = (await res.json()) as {
          error?: string;
          code?: string;
          title?: string;
          year?: number;
          language?: string;
        };
        const error = new Error(body.error || 'Movie rejected by rules.') as Error & {
          code?: string;
          meta?: {title?: string; year?: number; language?: string};
        };
        error.code = body.code;
        error.meta = {title: body.title, year: body.year, language: body.language};
        throw error;
      }

      if (res.ok) {
        const data = (await res.json()) as {
          movie: MovieRecord;
          omdbError?: string;
          code?: string;
        };
        if (data.code === 'OMDB_INVALID_KEY' || data.omdbError) {
          // Server fell back to curated starter movie because OMDb rejected the key.
          // Return it cleanly without polluting the permanent OMDb cache.
          onAuthRejectedCallback?.(data.omdbError || 'Invalid API key!');
          return data.movie;
        }
        persistMovieToCache(data.movie);
        return data.movie;
      }

      const errBody = (await res.json().catch(() => ({}))) as {error?: string; code?: string};
      const errMsg = errBody.error || `OMDb request failed (HTTP ${res.status}).`;
      if (errBody.code === 'OMDB_INVALID_KEY') {
        onAuthRejectedCallback?.(errMsg);
        const seed = SEED_MOVIE_BY_ID.get(imdbID);
        if (seed) return seed;
      } else {
        console.warn(`[OMDb] Detail ${imdbID}:`, errMsg);
      }
      const apiErr = new Error(errMsg) as Error & {code?: string};
      apiErr.code = errBody.code || 'OMDB_ERROR';
      throw apiErr;
    } catch (err) {
      if ((err as {code?: string}).code) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Network error reaching OMDb.';
      console.warn(`[OMDb] Detail ${imdbID} failed:`, msg);
      // Fall through to curated starter pool on transient network error
    }
  }

  // 3. Curated starter pool fallback (works immediately offline or before OMDB_API_KEY is set)
  const seed = SEED_MOVIE_BY_ID.get(imdbID);
  if (seed) {
    return seed;
  }

  const missingError = new Error(
    useOmdb
      ? 'Could not load movie details from OMDb.'
      : 'Add OMDB_API_KEY on the server to look up live OMDb movies.'
  ) as Error & {code?: string};
  missingError.code = useOmdb ? 'OMDB_UNAVAILABLE' : 'OMDB_REQUIRED';
  throw missingError;
}

let onAuthRejectedCallback: ((reason: string) => void) | null = null;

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
