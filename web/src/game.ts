import { LETTERS, type Prediction } from './asl/features';

export const HOLD_MS = 1000;

export const THRESHOLDS: Record<string, number> = { easy: 0.6, normal: 0.75, strict: 0.9 };

export const HOLD_SPEEDS: Record<string, number> = { fast: 600, normal: 1000, relaxed: 1400 };

export function thresholdFor(difficulty: string): number {
  return THRESHOLDS[difficulty] ?? THRESHOLDS.normal;
}

export function holdMsFor(speed: string, ageProfile = 'standard'): number {
  if (speed === 'fast' || speed === 'relaxed') return HOLD_SPEEDS[speed];
  if (ageProfile === 'kids') return 750;
  return HOLD_SPEEDS.normal;
}

export function isMatch(prediction: Prediction | null, target: string, threshold: number): boolean {
  return prediction !== null && prediction.letter === target && prediction.confidence >= threshold;
}

/**
 * Advance the hold meter (0..1). It fills over `holdMs` while the sign matches
 * and drains twice as fast when it doesn't, so a brief flicker isn't fatal.
 */
export function nextHold(hold: number, matching: boolean, dt: number, holdMs: number = HOLD_MS): number {
  const duration = Math.max(200, holdMs);
  return matching ? Math.min(1, hold + dt / duration) : Math.max(0, hold - (2 * dt) / duration);
}

/** Points earned for completing a letter based on streak, hint usage, and difficulty. */
export function scoreForLetter({
  streak,
  hinted,
  difficulty,
}: {
  streak: number;
  hinted: boolean;
  difficulty: string;
}): number {
  const base = difficulty === 'strict' ? 125 : difficulty === 'easy' ? 80 : 100;
  const streakBonus = Math.min(Math.max(0, streak) * 15, 75);
  const hintPenalty = hinted ? 25 : 0;
  return Math.max(50, base + streakBonus - hintPenalty);
}

export type RunMode = 'alphabet' | 'practice' | 'tricky';

export interface RunState {
  index: number;
  elapsedMs: number;
  completed: string[];
  skipped: string[];
  hinted: string[];
  /** True once the user jumps to a letter via the letter tray or random picker. */
  jumped: boolean;
  score: number;
  streak: number;
  bestStreak: number;
  retries: number;
  mode: RunMode;
  /** Optional targeted subset of letter indices (e.g., letters that need practice). */
  queue?: number[];
}

export const initialRunState = (overrides: Partial<RunState> = {}): RunState => ({
  index: 0,
  elapsedMs: 0,
  completed: [],
  skipped: [],
  hinted: [],
  jumped: false,
  score: 0,
  streak: 0,
  bestStreak: 0,
  retries: 0,
  mode: 'alphabet',
  ...overrides,
});

export const TOTAL_LETTERS = LETTERS.length;

/**
 * Pick a random letter index different from `currentIndex`.
 * Prefers letters in `preferred` (e.g. tricky letters) or uncompleted letters when any remain.
 */
export function pickRandomLetterIndex(
  currentIndex: number,
  completed: readonly string[] = [],
  rng: () => number = Math.random,
): number {
  const completedSet = new Set(completed);
  const uncompleted: number[] = [];
  const allOthers: number[] = [];
  for (let i = 0; i < TOTAL_LETTERS; i++) {
    if (i === currentIndex) continue;
    allOthers.push(i);
    if (!completedSet.has(LETTERS[i])) uncompleted.push(i);
  }
  const pool = uncompleted.length > 0 ? uncompleted : allOthers;
  if (pool.length === 0) return currentIndex;
  const choice = Math.floor(rng() * pool.length);
  return pool[Math.min(choice, pool.length - 1)];
}
