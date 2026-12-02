import { getPreference, setPreference } from '@freeappstore/sdk/persist';

const NAMESPACE = 'learn-asl';
const KEY = 'best-run';

export interface BestRun {
  ms: number;
  hints: number;
  date: string;
}

const isBestRun = (v: unknown): v is BestRun =>
  typeof v === 'object' && v !== null && typeof (v as BestRun).ms === 'number' && typeof (v as BestRun).hints === 'number';

export function readBestRun(): BestRun | null {
  const result = getPreference(NAMESPACE, KEY, isBestRun);
  return result.ok ? (result.value ?? null) : null;
}

/** Saves the run if it beats the stored best. Reports whether the save worked. */
export function saveIfBest(run: BestRun): { isBest: boolean; saved: boolean } {
  const best = readBestRun();
  if (best && best.ms <= run.ms) return { isBest: false, saved: true };
  const result = setPreference(NAMESPACE, KEY, run, isBestRun);
  return { isBest: true, saved: result.ok };
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
