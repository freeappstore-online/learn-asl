// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { flattenLandmarks, LETTERS, normalizeLandmarks, predict, topPrediction, type LetterModel } from './features';
import rawModel from './model.json';
import { SIGNS } from './signs';
import { HOLD_MS, isMatch, nextHold, thresholdFor } from '../game';
import { formatDuration, readBestRun, saveIfBest } from '../progress';

const model = rawModel as LetterModel;

afterEach(() => {
  localStorage.clear();
});

describe('landmark normalization and classifier', () => {
  it('centers the wrist at the origin and scales farthest point to 1', () => {
    const pts = Array.from({ length: 21 }, (_, i) => ({ x: 0.4 + i * 0.02, y: 0.5 - i * 0.01, z: 0.1 }));
    const shifted = pts.map((p) => ({ x: p.x * 2 + 10, y: p.y * 2 - 5, z: p.z * 2 + 3 }));
    const a = normalizeLandmarks(flattenLandmarks(pts));
    const b = normalizeLandmarks(flattenLandmarks(shifted));

    expect(a[0]).toBeCloseTo(0, 5);
    expect(a[1]).toBeCloseTo(0, 5);
    expect(a[2]).toBeCloseTo(0, 5);

    let maxDist = 0;
    for (let i = 0; i < 21; i++) {
      expect(a[i * 3]).toBeCloseTo(b[i * 3], 4);
      expect(a[i * 3 + 1]).toBeCloseTo(b[i * 3 + 1], 4);
      expect(a[i * 3 + 2]).toBeCloseTo(b[i * 3 + 2], 4);
      maxDist = Math.max(maxDist, Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]));
    }
    expect(maxDist).toBeCloseTo(1, 5);
  });

  it('produces valid probabilities over all 26 ASL letters', () => {
    expect(model.labels).toEqual(LETTERS);
    expect(model.validationAccuracy).toBeGreaterThan(0.9);
    const input = new Float32Array(63);
    input[3] = 1;
    const probs = predict(model, input);
    expect(probs.length).toBe(26);
    const sum = Array.from(probs).reduce((acc, v) => acc + v, 0);
    expect(sum).toBeCloseTo(1, 5);
    const top = topPrediction(model, probs);
    expect(LETTERS).toContain(top.letter);
    expect(top.confidence).toBeGreaterThan(0);
    expect(top.confidence).toBeLessThanOrEqual(1);
  });
});

describe('game rules and hold meter', () => {
  it('maps difficulty settings to confidence thresholds', () => {
    expect(thresholdFor('easy')).toBe(0.6);
    expect(thresholdFor('normal')).toBe(0.75);
    expect(thresholdFor('strict')).toBe(0.9);
    expect(thresholdFor('unknown')).toBe(0.75);
  });

  it('checks letter and confidence threshold', () => {
    expect(isMatch({ letter: 'A', confidence: 0.8 }, 'A', 0.75)).toBe(true);
    expect(isMatch({ letter: 'A', confidence: 0.74 }, 'A', 0.75)).toBe(false);
    expect(isMatch({ letter: 'B', confidence: 0.99 }, 'A', 0.75)).toBe(false);
    expect(isMatch(null, 'A', 0.75)).toBe(false);
  });

  it('fills hold meter over HOLD_MS and drains twice as fast on miss', () => {
    expect(nextHold(0, true, HOLD_MS / 2)).toBeCloseTo(0.5, 5);
    expect(nextHold(0.8, true, HOLD_MS / 2)).toBe(1);
    expect(nextHold(0.5, false, HOLD_MS / 4)).toBeCloseTo(0, 5);
    expect(nextHold(0.1, false, HOLD_MS)).toBe(0);
  });
});

describe('sign catalogue and device-local best run', () => {
  it('covers all 26 letters with motion notes for J and Z', () => {
    expect(SIGNS.map((s) => s.letter)).toEqual(LETTERS);
    expect(SIGNS.find((s) => s.letter === 'J')?.motion).toBeTruthy();
    expect(SIGNS.find((s) => s.letter === 'Z')?.motion).toBeTruthy();
    expect(SIGNS.find((s) => s.letter === 'A')?.motion).toBeUndefined();
  });

  it('saves only faster completed runs and formats durations', () => {
    expect(readBestRun()).toBeNull();
    expect(saveIfBest({ ms: 65_000, hints: 2, date: '2026-01-01' })).toEqual({ isBest: true, saved: true });
    expect(readBestRun()?.ms).toBe(65_000);
    expect(saveIfBest({ ms: 70_000, hints: 0, date: '2026-01-02' })).toEqual({ isBest: false, saved: true });
    expect(readBestRun()?.ms).toBe(65_000);
    expect(saveIfBest({ ms: 42_000, hints: 1, date: '2026-01-03' })).toEqual({ isBest: true, saved: true });
    expect(readBestRun()?.ms).toBe(42_000);
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65_000)).toBe('1:05');
  });
});
