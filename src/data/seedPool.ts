import rawSeed from './seed-movies.json';
import {
  type MovieRecord,
  type RejectedMovieInfo,
  type SearchMovieItem,
  type SeedMovieRaw,
} from '../types/game';
import {normalizePersonName, omdbToMovieRecord} from '../utils/omdbParser';

/**
 * Curated opening Bollywood blockbusters (all post-1980 Hindi hits with verified IMDb IDs).
 * Starts every match instantaneously with zero API delay.
 */
export const STARTER_IMDB_IDS: string[] = [
  'tt0112870', // Dilwale Dulhania Le Jayenge (1995)
  'tt1187043', // 3 Idiots (2009)
  'tt0169102', // Lagaan (2001)
  'tt0248126', // Kabhi Khushi Kabhie Gham... (2001)
  'tt1562872', // Zindagi Na Milegi Dobara (2011)
  'tt3863552', // Bajrangi Bhaijaan (2015)
  'tt1024943', // Om Shanti Om (2007)
  'tt1954470', // Gangs of Wasseypur (2012)
  'tt8108198', // Andhadhun (2018)
  'tt0292490', // Dil Chahta Hai (2001)
  'tt0172684', // Kuch Kuch Hota Hai (1998)
  'tt5074352', // Dangal (2016)
  'tt2178470', // Yeh Jawaani Hai Deewani (2013)
  'tt0871510', // Chak De! India (2007)
  'tt0367110', // Swades (2004)
  'tt15354916', // Jawan (2023)
  'tt1188996', // My Name Is Khan (2010)
  'tt2338151', // PK (2014)
];

const parsedMovies: MovieRecord[] = [];
export const SEED_MOVIE_BY_ID = new Map<string, MovieRecord>();
export const PERSON_TO_MOVIE_IDS = new Map<string, string[]>();

function indexPerson(key: string, imdbID: string) {
  if (!key) return;
  const existing = PERSON_TO_MOVIE_IDS.get(key);
  if (existing) {
    if (!existing.includes(imdbID)) existing.push(imdbID);
  } else {
    PERSON_TO_MOVIE_IDS.set(key, [imdbID]);
  }
}

for (const raw of rawSeed as SeedMovieRaw[]) {
  if (!raw?.imdbID || !raw?.Title) continue;
  if (SEED_MOVIE_BY_ID.has(raw.imdbID)) continue;
  const movie = omdbToMovieRecord(raw, 'seed');
  if (movie.year < 1980) continue;
  if (movie.originalLanguage !== 'hi' && movie.originalLanguage !== 'en') continue;

  parsedMovies.push(movie);
  SEED_MOVIE_BY_ID.set(movie.id, movie);

  // Build inverted index across full cast (lead + supporting), directors, and writers
  for (const p of [
    ...movie.topCast,
    ...movie.supportingCast,
    ...movie.directors,
    ...movie.writers,
  ]) {
    indexPerson(p.normalizedKey || normalizePersonName(p.name), movie.id);
  }
}

export const SEED_MOVIES: MovieRecord[] = parsedMovies;

export const STARTER_SEED_MOVIES: MovieRecord[] = STARTER_IMDB_IDS.map((id) =>
  SEED_MOVIE_BY_ID.get(id)
).filter((m): m is MovieRecord => Boolean(m && m.topCast.length >= 2));

export function getSeedPoolStats() {
  let hi = 0;
  let en = 0;
  for (const m of SEED_MOVIES) {
    if (m.originalLanguage === 'hi') hi++;
    if (m.originalLanguage === 'en') en++;
  }
  return {
    total: SEED_MOVIES.length,
    hindi: hi,
    english: en,
    starterCount: STARTER_SEED_MOVIES.length,
  };
}

export function getMovieIdsByPersonKey(normalizedKey: string): string[] {
  return PERSON_TO_MOVIE_IDS.get(normalizedKey) ?? [];
}

/**
 * Fast local search across the curated Bollywood & Hollywood starter pool
 * (supports title, lead/supporting cast, director, and writer matching).
 */
export function searchSeedMovies(query: string, limit = 10): SearchMovieItem[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const scored: Array<{movie: MovieRecord; score: number}> = [];

  for (const movie of SEED_MOVIES) {
    const titleLower = movie.title.toLowerCase();
    let score = 0;

    if (titleLower === q) {
      score = 220;
    } else if (titleLower.startsWith(q)) {
      score = 165;
    } else if (titleLower.split(/[^a-z0-9]+/).some((w) => w.startsWith(q))) {
      score = 130;
    } else if (titleLower.includes(q)) {
      score = 95;
    } else if (
      movie.topCast.some((c) => c.name.toLowerCase().includes(q)) ||
      movie.supportingCast.some((c) => c.name.toLowerCase().includes(q)) ||
      movie.directors.some((d) => d.name.toLowerCase().includes(q)) ||
      movie.writers.some((w) => w.name.toLowerCase().includes(q))
    ) {
      score = 45;
    } else {
      continue;
    }

    if (movie.originalLanguage === 'hi') score += 5;
    scored.push({movie, score});
  }

  scored.sort((a, b) => b.score - a.score || b.movie.year - a.movie.year);

  return scored.slice(0, limit).map(({movie, score}) => ({
    id: movie.id,
    title: movie.title,
    originalLanguage: movie.originalLanguage,
    year: movie.year,
    posterPath: movie.posterPath,
    popularity: score,
    source: 'seed' as const,
    subtitle: `${movie.director}${movie.topCast.length > 0 ? ` · ${movie.topCast.slice(0, 2).map((c) => c.name).join(', ')}` : ''}`,
  }));
}

/**
 * Curated examples of pre-1980 or non-Hindi/non-English titles for crisp
 * rule-rejection alerts when typed manually while offline.
 */
export const REJECTED_EXAMPLES: RejectedMovieInfo[] = [
  {title: 'Sholay', reason: 'era', originalLanguage: 'hi', year: 1975},
  {title: 'The Godfather', reason: 'era', originalLanguage: 'en', year: 1972},
  {title: 'The Godfather Part II', reason: 'era', originalLanguage: 'en', year: 1974},
  {title: 'Deewaar', reason: 'era', originalLanguage: 'hi', year: 1975},
  {title: 'Mughal-E-Azam', reason: 'era', originalLanguage: 'hi', year: 1960},
  {title: 'Star Wars', reason: 'era', originalLanguage: 'en', year: 1977},
  {title: 'Jaws', reason: 'era', originalLanguage: 'en', year: 1975},
  {title: 'Alien', reason: 'era', originalLanguage: 'en', year: 1979},
  {title: 'RRR', reason: 'language', originalLanguage: 'te', year: 2022},
  {title: 'Baahubali', reason: 'language', originalLanguage: 'te', year: 2015},
  {title: 'Baahubali 2', reason: 'language', originalLanguage: 'te', year: 2017},
  {title: 'Pushpa', reason: 'language', originalLanguage: 'te', year: 2021},
  {title: 'Vikram', reason: 'language', originalLanguage: 'ta', year: 2022},
  {title: 'Leo', reason: 'language', originalLanguage: 'ta', year: 2023},
  {title: 'Kantara', reason: 'language', originalLanguage: 'kn', year: 2018},
  {title: 'KGF', reason: 'language', originalLanguage: 'kn', year: 2018},
  {title: 'Parasite', reason: 'language', originalLanguage: 'ko', year: 2019},
  {title: 'Oldboy', reason: 'language', originalLanguage: 'ko', year: 2003},
  {title: 'Spirited Away', reason: 'language', originalLanguage: 'ja', year: 2001},
  {title: 'Amelie', reason: 'language', originalLanguage: 'fr', year: 2001},
  {title: 'Pather Panchali', reason: 'language', originalLanguage: 'bn', year: 1955},
];
