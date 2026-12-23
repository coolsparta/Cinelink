import {SEED_MOVIE_BY_ID, getMovieIdsByPersonKey} from '../data/seedPool';
import {
  fetchMovieDetails,
  getAllCachedMovies,
  getSeedMovies,
  isMovieHydratedOrCached,
  searchOmdbLive,
} from '../services/movieService';
import {
  ALLOWED_LANGUAGES,
  MAX_LINK_USES,
  MIN_RELEASE_YEAR,
  type BotDifficulty,
  type ChainLink,
  type CreditCategory,
  type LinkUsageEntry,
  type MatchStats,
  type MovieRecord,
  type PersonCredit,
} from '../types/game';
import {normalizePersonName} from '../utils/omdbParser';

const STATS_STORAGE_KEY = 'cinelink_match_stats_v1';

export {normalizePersonName as normalizePersonKey};

/**
 * Returns a deduplicated list of all searchable credits parsed from OMDb's
 * comma-separated Actors, Director, and Writer strings.
 */
export function getAllCredits(movie: MovieRecord): PersonCredit[] {
  const byKey = new Map<string, PersonCredit>();
  const ordered: PersonCredit[] = [
    ...movie.topCast,
    ...movie.supportingCast,
    ...movie.directors,
    ...movie.composers,
    ...movie.writers,
  ];
  for (const person of ordered) {
    const key = person.normalizedKey || normalizePersonName(person.name);
    if (!key) continue;
    if (!byKey.has(key)) {
      byKey.set(key, person);
    }
  }
  return Array.from(byKey.values());
}

/**
 * Computes all shared cast/director/writer intersections between two movies
 * using normalized lowercase names.
 */
export function findSharedPeople(
  previousMovie: MovieRecord,
  nextMovie: MovieRecord
): PersonCredit[] {
  const prevMap = new Map<string, PersonCredit>();
  for (const p of getAllCredits(previousMovie)) {
    prevMap.set(p.normalizedKey || normalizePersonName(p.name), p);
  }

  const shared: PersonCredit[] = [];
  const seen = new Set<string>();
  for (const candidate of getAllCredits(nextMovie)) {
    const key = candidate.normalizedKey || normalizePersonName(candidate.name);
    if (seen.has(key)) continue;
    const match = prevMap.get(key);
    if (match) {
      seen.add(key);
      shared.push(match);
    }
  }
  return shared;
}

export type ValidationErrorCode =
  | 'INVALID_LANGUAGE'
  | 'INVALID_ERA'
  | 'ALREADY_PLAYED'
  | 'NO_CONNECTION'
  | 'LINK_BURNED';

export interface MoveValidationResult {
  valid: boolean;
  errorCode?: ValidationErrorCode;
  message?: string;
  detail?: string;
  links?: ChainLink[];
  ignoredBurned?: string[];
  nextLinkCounts?: Record<string, LinkUsageEntry>;
}

/**
 * Validates a candidate movie against the current movie in the chain, enforcing:
 *  1. Primary/original language is Hindi ('hi') or English ('en')
 *  2. Release year >= 1980
 *  3. No duplicate IMDb IDs played in the same match
 *  4. At least 1 shared Actors / Director / Writer name
 *  5. At least 1 shared link has fewer than 3/3 uses across the match
 */
export function validateMovieMove(
  candidate: MovieRecord,
  currentMovie: MovieRecord,
  playedMovieIds: Set<string>,
  currentLinkCounts: Record<string, LinkUsageEntry>
): MoveValidationResult {
  // 1. Strict Hindi / English primary language rule
  if (!ALLOWED_LANGUAGES.has(candidate.originalLanguage)) {
    return {
      valid: false,
      errorCode: 'INVALID_LANGUAGE',
      message: 'Only Hindi and English films are allowed!',
      detail: `${candidate.title} has primary language ${candidate.languageLabel}.`,
    };
  }

  // 2. Strict 1980+ cutoff rule
  if (!Number.isFinite(candidate.year) || candidate.year < MIN_RELEASE_YEAR) {
    return {
      valid: false,
      errorCode: 'INVALID_ERA',
      message: 'Only movies from 1980 or later are allowed!',
      detail: `${candidate.title} was released in ${candidate.year || 'pre-1980'}.`,
    };
  }

  // 3. No repeats in the same match
  if (playedMovieIds.has(candidate.id)) {
    return {
      valid: false,
      errorCode: 'ALREADY_PLAYED',
      message: 'Movie already played!',
      detail: `${candidate.title} is already in the chain.`,
    };
  }

  // 4. Full Cast (lead + supporting) / Director / Composer / Writer intersection
  const shared = findSharedPeople(currentMovie, candidate);
  if (shared.length === 0) {
    return {
      valid: false,
      errorCode: 'NO_CONNECTION',
      message: 'No shared cast/crew!',
      detail: `${candidate.title} has no shared cast (lead/supporting), director, composer, or writer with ${currentMovie.title}.`,
    };
  }

  // 5. Enforce 3X rule: keep ALL unburned links simultaneously and ignore already-burned ones
  const usable: PersonCredit[] = [];
  const ignoredBurned: string[] = [];
  for (const person of shared) {
    const key = person.normalizedKey || normalizePersonName(person.name);
    const used = currentLinkCounts[key]?.count ?? 0;
    if (used < MAX_LINK_USES) {
      usable.push(person);
    } else {
      ignoredBurned.push(person.name);
    }
  }

  if (usable.length === 0) {
    const burnedNames = ignoredBurned.slice(0, 3).join(', ');
    return {
      valid: false,
      errorCode: 'LINK_BURNED',
      message: 'Link burned (3/3)!',
      detail: `${burnedNames} can no longer be used in this match.`,
    };
  }

  const nextLinkCounts: Record<string, LinkUsageEntry> = {...currentLinkCounts};
  const links: ChainLink[] = usable.map((person) => {
    const key = person.normalizedKey || normalizePersonName(person.name);
    const existingCount = nextLinkCounts[key]?.count ?? 0;
    const newCount = Math.min(MAX_LINK_USES, existingCount + 1);
    const justBurned = newCount >= MAX_LINK_USES;

    nextLinkCounts[key] = {
      key,
      name: person.name,
      category: person.category,
      count: newCount,
      burned: justBurned,
    };

    return {
      key,
      name: person.name,
      role: person.role,
      category: person.category,
      newCount,
      justBurned,
    };
  });

  // Sort cast links first, then directors, composers, and writers
  links.sort((a, b) => {
    const rank: Record<CreditCategory, number> = {
      cast: 0,
      director: 1,
      composer: 2,
      writer: 3,
    };
    return rank[a.category] - rank[b.category];
  });

  return {
    valid: true,
    links,
    ignoredBurned,
    nextLinkCounts,
  };
}

/**
 * Smart AI Bot (Quota-Safe):
 *  1. Checks permanently cached OMDb movies (omdb_cache_v1) + curated starter pool first
 *     across full cast (lead + supporting), directors, and writers (0 API calls!).
 *  2. If no cached move exists (and OMDB_API_KEY is configured), queries OMDb
 *     (?s=<actor_or_director_last_name>&type=movie) for an unburned person, verifies
 *     up to 3 candidate IMDb IDs via cached OMDb details, and plays the first valid match.
 */
export async function computeBotMove(
  currentMovie: MovieRecord,
  playedMovieIds: Set<string>,
  linkCounts: Record<string, LinkUsageEntry>,
  difficulty: BotDifficulty,
  useOmdb: boolean
): Promise<MovieRecord | null> {
  const unburnedPeople = getAllCredits(currentMovie).filter((p) => {
    const key = p.normalizedKey || normalizePersonName(p.name);
    return (linkCounts[key]?.count ?? 0) < MAX_LINK_USES;
  });

  // 1. Gather candidate movies from both curated starter pool AND permanently cached OMDb films
  const candidateMap = new Map<string, MovieRecord>();
  for (const cachedMovie of getAllCachedMovies()) {
    if (!playedMovieIds.has(cachedMovie.id) && cachedMovie.id !== currentMovie.id) {
      candidateMap.set(cachedMovie.id, cachedMovie);
    }
  }
  for (const person of unburnedPeople) {
    const key = person.normalizedKey || normalizePersonName(person.name);
    for (const id of getMovieIdsByPersonKey(key)) {
      if (!playedMovieIds.has(id) && id !== currentMovie.id && !candidateMap.has(id)) {
        const seed = SEED_MOVIE_BY_ID.get(id);
        if (seed) candidateMap.set(id, seed);
      }
    }
  }

  const scored: Array<{
    id: string;
    movie: MovieRecord;
    cached: boolean;
    score: number;
  }> = [];

  for (const [id, base] of candidateMap.entries()) {
    const check = validateMovieMove(base, currentMovie, playedMovieIds, linkCounts);
    if (!check.valid || !check.links) continue;

    const cached = isMovieHydratedOrCached(id);
    let score = cached ? 10 : 0; // Prefer already-cached movies to preserve OMDb quota

    if (difficulty === 'cinephile') {
      if (check.links.length > 1) score += 3;
      if (check.links.some((l) => l.category !== 'cast')) score += 4;
      if (check.links.some((l) => l.justBurned)) score += 5;
      score += Math.random() * 2;
    } else {
      if (check.links.some((l) => l.category === 'cast')) score += 3;
      score += Math.random() * 4;
    }

    scored.push({id, movie: base, cached, score});
  }

  // 2. Play best cached/known candidate (hydrating poster once if OMDb is enabled & not cached yet)
  if (scored.length > 0) {
    scored.sort((a, b) => b.score - a.score);
    for (const option of scored.slice(0, 3)) {
      if (!useOmdb || option.cached) {
        return option.movie;
      }
      try {
        const hydrated = await fetchMovieDetails(option.id, true);
        const recheck = validateMovieMove(hydrated, currentMovie, playedMovieIds, linkCounts);
        if (recheck.valid) return hydrated;
      } catch {
        return option.movie;
      }
    }
    return scored[0].movie;
  }

  // 3. Quota-safe live OMDb search fallback: ?s=<actor_or_director_last_name>&type=movie
  if (useOmdb && unburnedPeople.length > 0) {
    const prioritizedPeople = [...unburnedPeople].sort((a, b) => {
      const rank: Record<CreditCategory, number> = {cast: 0, director: 1, composer: 2, writer: 3};
      return rank[a.category] - rank[b.category];
    });

    for (const person of prioritizedPeople.slice(0, 2)) {
      const parts = person.name.trim().split(/\s+/).filter(Boolean);
      const lastName = parts[parts.length - 1];
      if (!lastName || lastName.length < 3) continue;

      const results = await searchOmdbLive(lastName);
      for (const item of results.slice(0, 4)) {
        if (playedMovieIds.has(item.id) || item.id === currentMovie.id) continue;
        try {
          const hydrated = await fetchMovieDetails(item.id, true);
          const recheck = validateMovieMove(hydrated, currentMovie, playedMovieIds, linkCounts);
          if (recheck.valid) return hydrated;
        } catch {
          // Skip rejected (non-HI/EN or pre-1980) or unreachable candidate
        }
      }
    }
  }

  // 4. Final offline safety scan across curated starter pool
  const fallback = getSeedMovies()
    .map((m) => ({
      movie: m,
      validation: validateMovieMove(m, currentMovie, playedMovieIds, linkCounts),
    }))
    .filter((e) => e.validation.valid);
  if (fallback.length === 0) return null;
  const picked = fallback[Math.floor(Math.random() * fallback.length)].movie;
  return useOmdb ? fetchMovieDetails(picked.id, true).catch(() => picked) : picked;
}

export function loadMatchStats(): MatchStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) {
      return {winsP1: 0, winsP2: 0, longestChain: 0, matchesPlayed: 0};
    }
    const parsed = JSON.parse(raw) as Partial<MatchStats>;
    return {
      winsP1: typeof parsed.winsP1 === 'number' ? parsed.winsP1 : 0,
      winsP2: typeof parsed.winsP2 === 'number' ? parsed.winsP2 : 0,
      longestChain: typeof parsed.longestChain === 'number' ? parsed.longestChain : 0,
      matchesPlayed: typeof parsed.matchesPlayed === 'number' ? parsed.matchesPlayed : 0,
    };
  } catch {
    return {winsP1: 0, winsP2: 0, longestChain: 0, matchesPlayed: 0};
  }
}

export function saveMatchStats(stats: MatchStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}
