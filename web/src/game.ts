import { LETTERS, type Prediction } from './asl/features';

export const HOLD_MS = 1000;

export const THRESHOLDS: Record<string, number> = { easy: 0.6, normal: 0.75, strict: 0.9 };

export function thresholdFor(difficulty: string): number {
  return THRESHOLDS[difficulty] ?? THRESHOLDS.normal;
}

export function isMatch(prediction: Prediction | null, target: string, threshold: number): boolean {
  return prediction !== null && prediction.letter === target && prediction.confidence >= threshold;
}

/**
 * Advance the hold meter (0..1). It fills over HOLD_MS while the sign matches
 * and drains twice as fast when it doesn't, so a brief flicker isn't fatal.
 */
export function nextHold(hold: number, matching: boolean, dt: number): number {
  return matching ? Math.min(1, hold + dt / HOLD_MS) : Math.max(0, hold - (2 * dt) / HOLD_MS);
}

export interface RunState {
  index: number;
  elapsedMs: number;
  skipped: string[];
  hinted: string[];
}

export const initialRunState = (): RunState => ({
  index: 0,
  elapsedMs: 0,
  skipped: [],
  hinted: [],
});

export const TOTAL_LETTERS = LETTERS.length;
