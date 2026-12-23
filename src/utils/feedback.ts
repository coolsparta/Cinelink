/**
 * Tactile haptic vibration (for Android Chrome / Capacitor WebView) and subtle
 * synthesized Web Audio API sound effects with no external audio assets required.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (Ctx) {
      try {
        audioCtx = new Ctx();
      } catch {
        return null;
      }
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported vibration errors
    }
  }
}

function playTone(
  frequency: number,
  durationMs: number,
  type: OscillatorType = 'sine',
  volume = 0.08,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

export function feedbackValidLink(muted: boolean): void {
  triggerHaptic(22);
  if (muted) return;
  playTone(523.25, 110, 'triangle', 0.09, 0); // C5
  playTone(659.25, 150, 'triangle', 0.08, 0.07); // E5
}

export function feedbackBurnedLink(muted: boolean): void {
  triggerHaptic([30, 40, 30]);
  if (muted) return;
  playTone(440, 140, 'triangle', 0.09, 0);
  playTone(349.23, 180, 'sawtooth', 0.045, 0.09);
}

export function feedbackError(muted: boolean): void {
  triggerHaptic([45, 50, 45]);
  if (muted) return;
  playTone(180, 140, 'sawtooth', 0.06, 0);
  playTone(145, 160, 'sawtooth', 0.05, 0.08);
}

export function feedbackLowTimer(muted: boolean): void {
  triggerHaptic(12);
  if (muted) return;
  playTone(880, 55, 'sine', 0.045, 0);
}

export function feedbackLifeline(muted: boolean): void {
  triggerHaptic(28);
  if (muted) return;
  playTone(587.33, 95, 'sine', 0.07, 0);
  playTone(783.99, 130, 'sine', 0.06, 0.06);
}

export function feedbackVictory(muted: boolean): void {
  triggerHaptic([30, 40, 60, 40, 80]);
  if (muted) return;
  playTone(523.25, 160, 'triangle', 0.09, 0);
  playTone(659.25, 160, 'triangle', 0.09, 0.11);
  playTone(783.99, 260, 'triangle', 0.09, 0.22);
}
