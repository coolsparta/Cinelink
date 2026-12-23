import {
  type CreditCategory,
  type EligibleIndexMovie,
  type MovieRecord,
  type PersonCredit,
  type SeedMovieRaw,
} from '../types/game';

/**
 * Normalizes a person's name into a canonical lookup key:
 * strips parenthetical role annotations, diacritics, and punctuation.
 */
export function normalizePersonName(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts a string array of credit names (e.g. Wikidata P161/P57/P58/P86)
 * into clean, deduplicated structured PersonCredit records.
 */
export function parseCreditArray(
  names: string[] | undefined,
  category: CreditCategory,
  roleLabel: string
): PersonCredit[] {
  if (!Array.isArray(names) || names.length === 0) return [];

  const seen = new Set<string>();
  const list: PersonCredit[] = [];

  for (const raw of names) {
    if (typeof raw !== 'string') continue;
    const cleanedDisplay = raw.replace(/\([^)]*\)/g, '').trim();
    if (!cleanedDisplay || cleanedDisplay.toUpperCase() === 'N/A') continue;

    const normalizedKey = normalizePersonName(cleanedDisplay);
    if (!normalizedKey || seen.has(normalizedKey)) continue;
    seen.add(normalizedKey);

    list.push({
      name: cleanedDisplay,
      normalizedKey,
      role: roleLabel,
      category,
      billingOrder: category === 'cast' ? list.length : undefined,
    });
  }

  return list;
}

/**
 * Splits an OMDb comma-separated credit string (Actors, Director, Writer)
 * into clean, deduplicated structured PersonCredit records.
 */
export function parseOmdbCredits(
  csv: string | undefined,
  category: CreditCategory,
  roleLabel: string
): PersonCredit[] {
  if (!csv || csv.trim() === '' || csv.trim().toUpperCase() === 'N/A') {
    return [];
  }

  const seen = new Set<string>();
  const list: PersonCredit[] = [];
  const parts = csv.split(',');

  for (let i = 0; i < parts.length; i++) {
    const cleanedDisplay = parts[i].replace(/\([^)]*\)/g, '').trim();
    if (!cleanedDisplay || cleanedDisplay.toUpperCase() === 'N/A') continue;

    const normalizedKey = normalizePersonName(cleanedDisplay);
    if (!normalizedKey || seen.has(normalizedKey)) continue;
    seen.add(normalizedKey);

    // Extract optional role annotation like "(screenplay)" for writers
    const roleMatch = parts[i].match(/\(([^)]+)\)/);
    const derivedRole = roleMatch?.[1]?.trim() || roleLabel;

    list.push({
      name: cleanedDisplay,
      normalizedKey,
      role: derivedRole,
      category,
      billingOrder: category === 'cast' ? list.length : undefined,
    });
  }

  return list;
}

/**
 * Parses an OMDb Year string or number (e.g. "2009", "2009–2012", 2009) into an integer year
 * using the first 4 characters.
 */
export function parseOmdbYear(yearStr: string | number | undefined): number {
  if (typeof yearStr === 'number') return Number.isFinite(yearStr) ? Math.trunc(yearStr) : 0;
  if (!yearStr) return 0;
  const trimmed = yearStr.trim();
  const parsed = Number.parseInt(trimmed.slice(0, 4), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Checks the primary/original language from OMDb's Language field.
 * E.g. "Hindi, English" -> primary "hi" (allowed)
 *      "English, French" -> primary "en" (allowed)
 *      "Telugu, Hindi" -> primary "te" (rejected!)
 *      "Tamil, English" -> primary "ta" (rejected!)
 */
export function parsePrimaryLanguage(languageStr: string | undefined): {
  code: string;
  primaryName: string;
  isAllowed: boolean;
} {
  if (!languageStr || languageStr.trim().toUpperCase() === 'N/A') {
    return {code: 'unknown', primaryName: 'Unknown', isAllowed: false};
  }
  const primaryName = languageStr.split(',')[0]?.trim() || '';
  const primaryLang = primaryName.toLowerCase();

  if (primaryLang === 'hindi') {
    return {code: 'hi', primaryName: 'Hindi', isAllowed: true};
  }
  if (primaryLang === 'english') {
    return {code: 'en', primaryName: 'English', isAllowed: true};
  }
  return {code: primaryLang.slice(0, 2) || 'xx', primaryName: primaryName || 'Unknown', isAllowed: false};
}

/**
 * Deterministic duotone cinema poster palette per IMDb / Wikidata ID and language.
 */
export function paletteForImdb(imdbID: string, lang: string): [string, string] {
  const hiPalettes: [string, string][] = [
    ['#4a1d14', '#d97706'],
    ['#381027', '#f59e0b'],
    ['#132a4a', '#eab308'],
    ['#3d1118', '#ef4444'],
    ['#143018', '#f59e0b'],
    ['#2f1438', '#f97316'],
  ];
  const enPalettes: [string, string][] = [
    ['#111c33', '#f59e0b'],
    ['#17295c', '#38bdf8'],
    ['#261c19', '#dc2626'],
    ['#221d52', '#eab308'],
    ['#102c36', '#f97316'],
    ['#162235', '#94a3b8'],
  ];
  let hash = 0;
  for (let i = 0; i < imdbID.length; i++) {
    hash = (hash * 31 + imdbID.charCodeAt(i)) | 0;
  }
  const pool = lang === 'hi' ? hiPalettes : enPalettes;
  return pool[Math.abs(hash) % pool.length];
}

/**
 * Converts a raw OMDb movie response into a structured MovieRecord.
 */
export function omdbToMovieRecord(
  raw: SeedMovieRaw,
  source: 'omdb' | 'seed'
): MovieRecord {
  const year = parseOmdbYear(raw.Year);
  const langInfo = parsePrimaryLanguage(raw.Language);
  const allActors = parseOmdbCredits(raw.Actors, 'cast', 'Cast');
  const directors = parseOmdbCredits(raw.Director, 'director', 'Director');
  const writers = parseOmdbCredits(raw.Writer, 'writer', 'Writer');

  const poster =
    raw.Poster && raw.Poster !== 'N/A' && /^https?:\/\//i.test(raw.Poster)
      ? raw.Poster.replace(/^http:\/\//i, 'https://')
      : null;

  return {
    id: raw.imdbID.trim(),
    title: raw.Title.trim(),
    originalLanguage: langInfo.code,
    languageLabel: raw.Language && raw.Language !== 'N/A' ? raw.Language : langInfo.primaryName,
    year,
    posterPath: poster,
    topCast: allActors.slice(0, 3),
    supportingCast: allActors.slice(3),
    directors,
    writers,
    composers: [],
    director: directors[0]?.name || (raw.Director && raw.Director !== 'N/A' ? raw.Director : 'Unknown Director'),
    plot: raw.Plot && raw.Plot !== 'N/A' ? raw.Plot : undefined,
    palette: paletteForImdb(raw.imdbID, langInfo.code),
    source,
  };
}

/**
 * Converts an entry from src/data/eligible-movies.json (supporting both Wikidata
 * string arrays with composers and legacy OMDb CSV fields) into a MovieRecord.
 */
export function indexEntryToMovieRecord(raw: EligibleIndexMovie): MovieRecord {
  const year = parseOmdbYear(raw.Year);
  const langInfo = parsePrimaryLanguage(raw.Language);

  const allActors = Array.isArray(raw.cast)
    ? parseCreditArray(raw.cast, 'cast', 'Cast')
    : parseOmdbCredits(raw.Actors, 'cast', 'Cast');
  const directors = Array.isArray(raw.directors)
    ? parseCreditArray(raw.directors, 'director', 'Director')
    : parseOmdbCredits(raw.Director, 'director', 'Director');
  const writers = Array.isArray(raw.writers)
    ? parseCreditArray(raw.writers, 'writer', 'Writer')
    : parseOmdbCredits(raw.Writer, 'writer', 'Writer');
  const composers = Array.isArray(raw.composers)
    ? parseCreditArray(raw.composers, 'composer', 'Composer')
    : [];

  const poster =
    raw.Poster && raw.Poster !== 'N/A' && /^https?:\/\//i.test(raw.Poster)
      ? raw.Poster.replace(/^http:\/\//i, 'https://')
      : null;

  return {
    id: raw.imdbID.trim(),
    title: raw.Title.trim(),
    originalLanguage: langInfo.code,
    languageLabel: raw.Language && raw.Language !== 'N/A' ? raw.Language : langInfo.primaryName,
    year,
    posterPath: poster,
    topCast: allActors.slice(0, 3),
    supportingCast: allActors.slice(3),
    directors,
    writers,
    composers,
    director:
      directors[0]?.name ||
      (raw.Director && raw.Director !== 'N/A' ? raw.Director : 'Unknown Director'),
    plot: raw.Plot && raw.Plot !== 'N/A' ? raw.Plot : undefined,
    palette: paletteForImdb(raw.imdbID, langInfo.code),
    source: 'seed',
  };
}
