import {type MovieRecord, type PlayerSlot, type WinReason} from '../types/game';

/**
 * Transport abstraction so CineLink runs locally (Pass & Play / AI Bot) today
 * and can swap in Socket.io or Supabase Realtime later for online matchmaking
 * without rewriting game UI or rule validation.
 */
export type MatchEvent =
  | {type: 'MOVIE_PLAYED'; player: PlayerSlot; movie: MovieRecord}
  | {type: 'TURN_SKIPPED'; player: PlayerSlot}
  | {type: 'EXTRA_TIME_USED'; player: PlayerSlot}
  | {type: 'DEEP_CREDITS_USED'; player: PlayerSlot}
  | {type: 'MATCH_FORFEITED'; player: PlayerSlot; reason: WinReason};

export interface MatchTransport {
  mode: 'local' | 'online';
  emit(event: MatchEvent): void;
  subscribe(listener: (event: MatchEvent) => void): () => void;
  disconnect(): void;
}

export class LocalMatchTransport implements MatchTransport {
  mode = 'local' as const;
  private listeners = new Set<(event: MatchEvent) => void>();

  emit(event: MatchEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  subscribe(listener: (event: MatchEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  disconnect(): void {
    this.listeners.clear();
  }
}
