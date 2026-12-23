import React, {useEffect, useState} from 'react';
import {Film} from 'lucide-react';
import {type MovieRecord} from '../types/game';

interface MoviePosterProps {
  movie: Pick<MovieRecord, 'title' | 'year' | 'posterPath' | 'originalLanguage'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showLangTag?: boolean;
}

const SIZE_CLASSES = {
  xs: 'w-8 aspect-[2/3] rounded-md', // 32x48 autocomplete thumbnail
  sm: 'w-14 aspect-[2/3] rounded-lg', // compact card thumbnail
  md: 'w-[92px] sm:w-[112px] aspect-[2/3] rounded-xl', // battle feed card poster
  lg: 'w-[120px] sm:w-[136px] aspect-[2/3] rounded-xl',
} as const;

function getMovieInitials(title: string): string {
  const cleaned = title.replace(/[^a-zA-Z0-9\s]/g, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CL';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Clean, modern 2:3 Movie Poster frame rendering the real OMDb poster directly,
 * with a sleek dark-slate film-icon + initials fallback when Poster === "N/A".
 */
export const MoviePoster: React.FC<MoviePosterProps> = ({
  movie,
  size = 'md',
  showLangTag = false,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [movie.posterPath]);

  const frameClass = SIZE_CLASSES[size];
  const validUrl =
    movie.posterPath &&
    movie.posterPath !== 'N/A' &&
    /^https?:\/\//i.test(movie.posterPath)
      ? movie.posterPath.replace(/^http:\/\//i, 'https://')
      : null;
  const canRenderImage = Boolean(validUrl) && !failed;
  const initials = getMovieInitials(movie.title);

  if (canRenderImage && validUrl) {
    return (
      <div
        className={`${frameClass} relative shrink-0 overflow-hidden border border-white/10 bg-slate-900 shadow-lg shadow-black/40`}
      >
        <img
          src={validUrl}
          alt={`${movie.title} (${movie.year}) poster`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-center"
        />
        {showLangTag && movie.originalLanguage && (
          <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold leading-none text-amber-300 backdrop-blur-sm ring-1 ring-white/15">
            {movie.originalLanguage.toUpperCase()}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`${frameClass} relative flex shrink-0 flex-col items-center justify-center gap-1 overflow-hidden border border-white/10 bg-gradient-to-b from-slate-800/90 to-slate-950 text-slate-400 shadow-lg shadow-black/35 select-none`}
      aria-label={`${movie.title} (${movie.year}) poster placeholder`}
    >
      <Film
        className={
          size === 'xs'
            ? 'h-3 w-3 text-slate-500'
            : size === 'sm'
              ? 'h-4 w-4 text-slate-500'
              : 'h-6 w-6 text-slate-500'
        }
      />
      <span
        className={
          size === 'xs'
            ? 'font-mono-num text-[9px] font-bold tracking-tight text-slate-300'
            : size === 'sm'
              ? 'font-mono-num text-[11px] font-bold tracking-tight text-slate-200'
              : 'font-display text-lg font-bold tracking-tight text-slate-200'
        }
      >
        {initials}
      </span>
    </div>
  );
};
