import { getPreference, setPreference } from '@freeappstore/sdk/persist';
import { LETTERS } from './asl/features';
import type { RunMode } from './game';

const NAMESPACE = 'learn-asl';
const BEST_RUN_KEY = 'best-run';
const GAME_STATS_KEY = 'game-stats';
const HISTORY_KEY = 'game-history';
const LETTER_STATS_KEY = 'letter-stats';
const MAX_HISTORY = 25;
const SLOW_LETTER_MS = 12_000;

export interface BestRun {
  ms: number;
  hints: number;
  date: string;
}

export interface GameStats {
  highScore: number;
  totalGames: number;
  totalRetries: number;
  totalLettersSigned: number;
  bestStreak: number;
}

export interface RunRecord {
  id: string;
  date: string;
  mode: RunMode;
  score: number;
  lettersCompleted: number;
  skipped: string[];
  hints: number;
  retries: number;
  ms: number;
}

export interface LetterStat {
  attempts: number;
  successes: number;
  skips: number;
  hints: number;
  /** Consecutive clean completions (signed without skipping or needing a hint). */
  streak: number;
  totalMs: number;
  lastPracticed?: string;
}

export type LetterStatsMap = Record<string, LetterStat>;

export const EMPTY_GAME_STATS: GameStats = {
  highScore: 0,
  totalGames: 0,
  totalRetries: 0,
  totalLettersSigned: 0,
  bestStreak: 0,
};

const isBestRun = (v: unknown): v is BestRun =>
  typeof v === 'object' && v !== null && typeof (v as BestRun).ms === 'number' && typeof (v as BestRun).hints === 'number';

const isGameStats = (v: unknown): v is GameStats =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as GameStats).highScore === 'number' &&
  typeof (v as GameStats).totalGames === 'number' &&
  typeof (v as GameStats).totalRetries === 'number' &&
  typeof (v as GameStats).totalLettersSigned === 'number' &&
  typeof (v as GameStats).bestStreak === 'number';

const isRunRecord = (v: unknown): v is RunRecord =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as RunRecord).id === 'string' &&
  typeof (v as RunRecord).date === 'string' &&
  typeof (v as RunRecord).score === 'number' &&
  typeof (v as RunRecord).lettersCompleted === 'number' &&
  typeof (v as RunRecord).ms === 'number' &&
  Array.isArray((v as RunRecord).skipped);

const isRunHistory = (v: unknown): v is RunRecord[] => Array.isArray(v) && v.every(isRunRecord);

const isLetterStat = (v: unknown): v is LetterStat =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as LetterStat).attempts === 'number' &&
  typeof (v as LetterStat).successes === 'number' &&
  typeof (v as LetterStat).skips === 'number' &&
  typeof (v as LetterStat).hints === 'number' &&
  typeof (v as LetterStat).streak === 'number' &&
  typeof (v as LetterStat).totalMs === 'number';

const isLetterStatsMap = (v: unknown): v is LetterStatsMap =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v as Record<string, unknown>).every(isLetterStat);

export function readBestRun(): BestRun | null {
  const result = getPreference(NAMESPACE, BEST_RUN_KEY, isBestRun);
  return result.ok ? (result.value ?? null) : null;
}

/** Saves the run if it beats the stored best. Reports whether the save worked. */
export function saveIfBest(run: BestRun): { isBest: boolean; saved: boolean } {
  const best = readBestRun();
  if (best && best.ms <= run.ms) return { isBest: false, saved: true };
  const result = setPreference(NAMESPACE, BEST_RUN_KEY, run, isBestRun);
  return { isBest: true, saved: result.ok };
}

export function readGameStats(): GameStats {
  const result = getPreference(NAMESPACE, GAME_STATS_KEY, isGameStats);
  return result.ok && result.value ? result.value : { ...EMPTY_GAME_STATS };
}

export function readRunHistory(): RunRecord[] {
  const result = getPreference(NAMESPACE, HISTORY_KEY, isRunHistory);
  return result.ok && result.value ? result.value : [];
}

export function readLetterStats(): LetterStatsMap {
  const result = getPreference(NAMESPACE, LETTER_STATS_KEY, isLetterStatsMap);
  return result.ok && result.value ? result.value : {};
}

/** Increment lifetime retries counter in local storage when a player restarts or retries. */
export function recordRetry(): GameStats {
  const current = readGameStats();
  const next: GameStats = { ...current, totalRetries: current.totalRetries + 1 };
  setPreference(NAMESPACE, GAME_STATS_KEY, next, isGameStats);
  return next;
}

/** Save a completed game run to history and update aggregate high score & streak stats. */
export function recordCompletedRun(
  run: Omit<RunRecord, 'id'> & { bestStreak?: number },
): { stats: GameStats; isHighScore: boolean; saved: boolean } {
  const current = readGameStats();
  const isHighScore = run.score > current.highScore && run.score > 0;
  const nextStats: GameStats = {
    highScore: Math.max(current.highScore, run.score),
    totalGames: current.totalGames + 1,
    totalRetries: current.totalRetries + run.retries,
    totalLettersSigned: current.totalLettersSigned + run.lettersCompleted,
    bestStreak: Math.max(current.bestStreak, run.bestStreak ?? 0),
  };

  const record: RunRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    date: run.date,
    mode: run.mode,
    score: run.score,
    lettersCompleted: run.lettersCompleted,
    skipped: run.skipped,
    hints: run.hints,
    retries: run.retries,
    ms: run.ms,
  };

  const history = [record, ...readRunHistory()].slice(0, MAX_HISTORY);
  const s1 = setPreference(NAMESPACE, GAME_STATS_KEY, nextStats, isGameStats);
  const s2 = setPreference(NAMESPACE, HISTORY_KEY, history, isRunHistory);
  return { stats: nextStats, isHighScore, saved: s1.ok && s2.ok };
}

/** Record an individual letter outcome so tricky letters are automatically tracked. */
export function recordLetterOutcome(
  letter: string,
  {
    outcome,
    hinted,
    durationMs,
  }: {
    outcome: 'success' | 'skip';
    hinted: boolean;
    durationMs: number;
  },
): LetterStatsMap {
  if (!LETTERS.includes(letter)) return readLetterStats();
  const stats = { ...readLetterStats() };
  const prev: LetterStat = stats[letter] ?? {
    attempts: 0,
    successes: 0,
    skips: 0,
    hints: 0,
    streak: 0,
    totalMs: 0,
  };

  const cleanSuccess = outcome === 'success' && !hinted;
  const next: LetterStat = {
    attempts: prev.attempts + 1,
    successes: prev.successes + (outcome === 'success' ? 1 : 0),
    skips: prev.skips + (outcome === 'skip' ? 1 : 0),
    hints: prev.hints + (hinted ? 1 : 0),
    streak: cleanSuccess ? prev.streak + 1 : 0,
    totalMs: prev.totalMs + Math.max(0, Math.min(durationMs, 120_000)),
    lastPracticed: new Date().toISOString(),
  };

  stats[letter] = next;
  setPreference(NAMESPACE, LETTER_STATS_KEY, stats, isLetterStatsMap);
  return stats;
}

/** Determine whether a single letter currently needs extra practice. */
export function letterNeedsPractice(stat: LetterStat | undefined): boolean {
  if (!stat || stat.attempts === 0) return false;
  // Two clean consecutive completions graduate a letter out of "needs practice".
  if (stat.streak >= 2) return false;
  if (stat.skips > 0 || stat.hints > 0 || stat.successes === 0) return true;
  const avgMs = stat.totalMs / stat.attempts;
  return avgMs > SLOW_LETTER_MS;
}

/** Letters automatically identified as needing practice, sorted by highest priority first. */
export function getNeedsPracticeLetters(stats: LetterStatsMap): string[] {
  return LETTERS.filter((letter) => letterNeedsPractice(stats[letter])).sort((a, b) => {
    const sa = stats[a];
    const sb = stats[b];
    const priorityA = (sa.skips * 3 + sa.hints * 2 + (sa.successes === 0 ? 4 : 0)) - sa.streak;
    const priorityB = (sb.skips * 3 + sb.hints * 2 + (sb.successes === 0 ? 4 : 0)) - sb.streak;
    if (priorityB !== priorityA) return priorityB - priorityA;
    return a.localeCompare(b);
  });
}

/** Letters the user has signed at least once and are not currently flagged for extra practice. */
export function getMasteredLetters(stats: LetterStatsMap): string[] {
  return LETTERS.filter((letter) => {
    const s = stats[letter];
    return Boolean(s && s.successes > 0 && !letterNeedsPractice(s));
  });
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
