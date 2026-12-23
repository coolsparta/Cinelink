import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  omdbToMovieRecord,
  parseOmdbYear,
  parsePrimaryLanguage,
} from './src/utils/omdbParser.ts';
import {type MovieRecord, type SeedMovieRaw} from './src/types/game.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const OMDB_BASE = 'https://www.omdbapi.com/';
const MIN_YEAR = 1980;
const SEARCH_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const IMDB_ID_PATTERN = /^tt\d{6,10}$/;

function getOmdbApiKey(): string | null {
  const raw = process.env.OMDB_API_KEY?.trim() || '';
  const key = raw.replace(/^["']|["']$/g, '').trim();
  if (!key || key === 'MY_OMDB_API_KEY') return null;
  return key;
}

// Circuit-breaker for rejected API keys (HTTP 401 / Invalid API key) so we don't spam OMDb or logs.
// Automatically resets if process.env.OMDB_API_KEY changes.
let rejectedApiKeyValue: string | null = null;
let rejectedApiKeyReason: string | null = null;

function isCurrentKeyRejected(apiKey: string | null): boolean {
  return Boolean(apiKey && rejectedApiKeyValue === apiKey);
}

function recordKeyRejection(apiKey: string, reason: string): void {
  if (rejectedApiKeyValue !== apiKey) {
    rejectedApiKeyValue = apiKey;
    rejectedApiKeyReason = reason;
    console.warn(
      `[OMDb] Key rejected (${reason}). Falling back to curated starter pool until OMDB_API_KEY is updated and activated at omdbapi.com.`
    );
  }
}

// Load compact curated starter pool (src/data/seed-movies.json) for instant offline fallback
function loadSeedMap(): Map<string, MovieRecord> {
  const map = new Map<string, MovieRecord>();
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'src/data/seed-movies.json'), 'utf8');
    const items = JSON.parse(raw) as SeedMovieRaw[];
    for (const item of items) {
      if (!item?.imdbID || map.has(item.imdbID)) continue;
      const movie = omdbToMovieRecord(item, 'seed');
      if (movie.year < MIN_YEAR) continue;
      if (movie.originalLanguage !== 'hi' && movie.originalLanguage !== 'en') continue;
      map.set(movie.id, movie);
    }
  } catch {
    // Continue cleanly with empty starter map
  }
  return map;
}

const seedMovieMap = loadSeedMap();

// Permanent server-side caches so the same IMDb ID is never requested from OMDb twice
const movieDetailCache = new Map<
  string,
  MovieRecord | {rejected: 'language' | 'era'; title: string; year: number; language: string}
>();
const searchCache = new Map<string, {expiresAt: number; results: unknown[]}>();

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

async function fetchOmdb<T>(params: Record<string, string>): Promise<T> {
  const apiKey = getOmdbApiKey();
  if (!apiKey) {
    throw new Error('OMDB_NOT_CONFIGURED');
  }

  // Construct URL strictly against hardcoded OMDB_BASE to prevent SSRF
  const url = new URL(OMDB_BASE);
  url.searchParams.set('apikey', apiKey);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {Accept: 'application/json'},
    signal: AbortSignal.timeout(7000),
  });

  // Always try parsing JSON first so we get OMDb's exact error message (e.g. "Invalid API key!")
  const rawText = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (res.status === 401 || (parsed && typeof parsed.Error === 'string' && /invalid api key|no api key/i.test(parsed.Error))) {
    const reason = (parsed && typeof parsed.Error === 'string' && parsed.Error.trim()) || 'Invalid API key!';
    recordKeyRejection(apiKey, reason);
    const authErr = new Error(reason) as Error & {code?: string};
    authErr.code = 'OMDB_INVALID_KEY';
    throw authErr;
  }

  if (!res.ok) {
    const msg =
      (parsed && typeof parsed.Error === 'string' && parsed.Error.trim()) ||
      `OMDB_HTTP_${res.status}`;
    throw new Error(msg);
  }

  if (!parsed) {
    throw new Error('Invalid JSON response from OMDb.');
  }

  return parsed as unknown as T;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '100kb'}));

  // Public capability check (never exposes secret API keys)
  app.get('/api/health', (_req: Request, res: Response) => {
    const apiKey = getOmdbApiKey();
    const authRejected = isCurrentKeyRejected(apiKey);
    res.json({
      ok: true,
      omdbConfigured: Boolean(apiKey) && !authRejected,
      omdbError: authRejected ? rejectedApiKeyReason : undefined,
      seedCount: seedMovieMap.size,
      cachedCount: movieDetailCache.size,
    });
  });

  // Direct OMDb movie autocomplete search (?s=<query>&type=movie) filtered to Year >= 1980
  app.get('/api/movies/search', async (req: Request, res: Response) => {
    const apiKey = getOmdbApiKey();
    if (!apiKey) {
      res.status(503).json({error: 'OMDB_API_KEY not configured', fallback: true});
      return;
    }
    if (isCurrentKeyRejected(apiKey)) {
      res.json({
        results: [],
        cached: false,
        fallback: true,
        omdbError: rejectedApiKeyReason || 'Invalid API key!',
        code: 'OMDB_INVALID_KEY',
      });
      return;
    }

    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawQuery.length < 2 || rawQuery.length > 100) {
      res.json({results: [], cached: false});
      return;
    }

    const cacheKey = rawQuery.toLowerCase();
    const cached = searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({results: cached.results, cached: true});
      return;
    }

    try {
      const data = await fetchOmdb<OmdbSearchResponse>({
        s: rawQuery,
        type: 'movie',
      });

      if (data.Response === 'False' || !Array.isArray(data.Search)) {
        const errMsg = data.Error?.trim() || 'OMDb returned no results.';
        const isNormalMiss = /movie not found|too many results/i.test(errMsg);
        if (isNormalMiss) {
          searchCache.set(cacheKey, {expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, results: []});
          res.json({results: [], cached: false});
          return;
        }
        console.warn(`[OMDb search] "${rawQuery}" returned:`, errMsg);
        res.status(502).json({error: errMsg, code: 'OMDB_ERROR'});
        return;
      }

      const seen = new Set<string>();
      const results = data.Search.filter((item) => {
        if (!item?.imdbID || !IMDB_ID_PATTERN.test(item.imdbID)) return false;
        if (seen.has(item.imdbID)) return false;
        const year = parseOmdbYear(item.Year);
        if (!Number.isFinite(year) || year < MIN_YEAR) return false;
        seen.add(item.imdbID);
        return true;
      }).map((item) => {
        const poster =
          item.Poster && item.Poster !== 'N/A' && /^https?:\/\//i.test(item.Poster)
            ? item.Poster.replace(/^http:\/\//i, 'https://')
            : null;
        return {
          id: item.imdbID,
          title: item.Title,
          originalLanguage: seedMovieMap.get(item.imdbID)?.originalLanguage || '',
          year: parseOmdbYear(item.Year),
          posterPath: poster,
          popularity: 60,
          source: 'omdb' as const,
          subtitle: `IMDb · ${item.Year}`,
        };
      });

      if (searchCache.size > 1500) {
        const firstKey = searchCache.keys().next().value;
        if (firstKey) searchCache.delete(firstKey);
      }
      searchCache.set(cacheKey, {expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, results});

      res.json({results, cached: false});
    } catch (err) {
      const code = (err as {code?: string})?.code;
      const msg = err instanceof Error ? err.message : 'Unable to reach OMDb search.';
      if (code === 'OMDB_INVALID_KEY') {
        res.json({
          results: [],
          cached: false,
          fallback: true,
          omdbError: msg,
          code: 'OMDB_INVALID_KEY',
        });
        return;
      }
      console.warn(`[OMDb search] "${rawQuery}" failed:`, msg);
      res.status(502).json({error: msg, code: 'OMDB_ERROR', fallback: true});
    }
  });

  // Direct OMDb movie details (?i=<imdbID>&plot=short) with strict 1980+ & primary HI/EN rules + permanent cache
  app.get('/api/movies/:imdbID', async (req: Request, res: Response) => {
    const imdbID = (req.params.imdbID || '').trim();
    if (!IMDB_ID_PATTERN.test(imdbID)) {
      res.status(400).json({error: 'Invalid IMDb ID format.'});
      return;
    }

    // 1. Check permanent server-side cache first so the same movie is never requested twice
    const cached = movieDetailCache.get(imdbID);
    if (cached) {
      if ('rejected' in cached) {
        res.status(422).json({
          error:
            cached.rejected === 'language'
              ? 'Only Hindi and English films are allowed!'
              : 'Only movies from 1980 or later are allowed!',
          code: cached.rejected === 'language' ? 'INVALID_LANGUAGE' : 'INVALID_ERA',
          title: cached.title,
          year: cached.year,
          language: cached.language,
        });
        return;
      }
      res.json({movie: cached, cached: true});
      return;
    }

    // 2. If OMDB_API_KEY is unset or already rejected (401), serve curated starter pool silently
    const apiKey = getOmdbApiKey();
    if (!apiKey || isCurrentKeyRejected(apiKey)) {
      const seed = seedMovieMap.get(imdbID);
      if (seed) {
        res.json({
          movie: seed,
          cached: true,
          ...(isCurrentKeyRejected(apiKey)
            ? {omdbError: rejectedApiKeyReason || 'Invalid API key!', code: 'OMDB_INVALID_KEY'}
            : {}),
        });
        return;
      }
      res.status(503).json({
        error: isCurrentKeyRejected(apiKey)
          ? rejectedApiKeyReason || 'Invalid API key!'
          : 'OMDB_API_KEY not configured',
        code: isCurrentKeyRejected(apiKey) ? 'OMDB_INVALID_KEY' : 'OMDB_NOT_CONFIGURED',
        fallback: true,
      });
      return;
    }

    // 3. Live OMDb hydration (?i=<imdbID>&plot=short)
    try {
      const data = await fetchOmdb<OmdbDetailResponse>({
        i: imdbID,
        plot: 'short',
      });

      if (data.Response === 'False' || !data.Title) {
        const errMsg = data.Error?.trim() || 'Movie not found on OMDb.';
        const isApiFailure = !/not found|incorrect imdb id/i.test(errMsg);
        console.error(`[OMDb detail] ${imdbID} failed:`, errMsg);
        res.status(isApiFailure ? 502 : 404).json({
          error: errMsg,
          code: isApiFailure ? 'OMDB_ERROR' : 'OMDB_NOT_FOUND',
        });
        return;
      }

      const year = parseOmdbYear(data.Year);
      const langInfo = parsePrimaryLanguage(data.Language);

      // Strict 1980+ cutoff check
      if (!Number.isFinite(year) || year < MIN_YEAR) {
        movieDetailCache.set(imdbID, {
          rejected: 'era',
          title: data.Title,
          year,
          language: data.Language || 'Unknown',
        });
        res.status(422).json({
          error: 'Only movies from 1980 or later are allowed!',
          code: 'INVALID_ERA',
          title: data.Title,
          year,
        });
        return;
      }

      // Strict primary Hindi / English language check
      if (!langInfo.isAllowed) {
        movieDetailCache.set(imdbID, {
          rejected: 'language',
          title: data.Title,
          year,
          language: langInfo.primaryName,
        });
        res.status(422).json({
          error: 'Only Hindi and English films are allowed!',
          code: 'INVALID_LANGUAGE',
          title: data.Title,
          language: langInfo.primaryName,
        });
        return;
      }

      const movie = omdbToMovieRecord(data, 'omdb');
      movieDetailCache.set(imdbID, movie);
      res.json({movie, cached: false});
    } catch (err) {
      const code = (err as {code?: string})?.code;
      const msg = err instanceof Error ? err.message : 'Unable to fetch movie details from OMDb.';
      if (code !== 'OMDB_INVALID_KEY') {
        console.warn(`[OMDb detail] ${imdbID} failed:`, msg);
      }
      const seed = seedMovieMap.get(imdbID);
      if (seed) {
        res.json({
          movie: seed,
          cached: true,
          ...(code === 'OMDB_INVALID_KEY' ? {omdbError: msg, code: 'OMDB_INVALID_KEY'} : {}),
        });
        return;
      }
      res.status(code === 'OMDB_INVALID_KEY' ? 503 : 502).json({
        error: msg,
        code: code || 'OMDB_ERROR',
        fallback: true,
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineLink server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CineLink server:', err);
  process.exit(1);
});
