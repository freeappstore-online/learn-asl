// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { flattenLandmarks, LETTERS, normalizeLandmarks, predict, topPrediction, type Landmark, type LetterModel } from './features';
import rawModel from './model.json';
import { SIGNS } from './signs';
import { evaluateD, evaluateT, evaluateX, JMotionTracker } from './specialSigns';
import { HOLD_MS, holdMsFor, isMatch, nextHold, pickRandomLetterIndex, scoreForLetter, thresholdFor } from '../game';
import {
  formatDuration,
  getMasteredLetters,
  getNeedsPracticeLetters,
  readBestRun,
  readGameStats,
  readLetterStats,
  readRunHistory,
  recordCompletedRun,
  recordLetterOutcome,
  recordRetry,
  saveIfBest,
} from '../progress';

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

  it('picks a random letter different from current and prioritizes uncompleted letters', () => {
    const allExceptD = LETTERS.filter((l) => l !== 'D');
    // Only D is uncompleted; when current is A (0), it must pick D (3).
    expect(pickRandomLetterIndex(0, allExceptD, () => 0.5)).toBe(3);
    // When all 26 are completed, it still picks a letter other than current.
    const next = pickRandomLetterIndex(3, LETTERS, () => 0);
    expect(next).not.toBe(3);
    expect(next).toBeGreaterThanOrEqual(0);
    expect(next).toBeLessThan(26);
  });

  it('calculates game scores, hold paces, and persists scores, retries, history, and needs-practice letters', () => {
    expect(holdMsFor('fast')).toBe(600);
    expect(holdMsFor('normal', 'kids')).toBe(750);
    expect(holdMsFor('relaxed')).toBe(1400);

    expect(scoreForLetter({ streak: 0, hinted: false, difficulty: 'normal' })).toBe(100);
    expect(scoreForLetter({ streak: 3, hinted: false, difficulty: 'normal' })).toBe(145);
    expect(scoreForLetter({ streak: 0, hinted: true, difficulty: 'easy' })).toBe(55);

    // Retries and completed runs persist in localStorage
    expect(readGameStats().totalRetries).toBe(0);
    recordRetry();
    expect(readGameStats().totalRetries).toBe(1);

    const saved = recordCompletedRun({
      date: '2026-12-14T00:00:00.000Z',
      mode: 'alphabet',
      score: 2650,
      lettersCompleted: 26,
      skipped: [],
      hints: 1,
      retries: 1,
      ms: 58_000,
      bestStreak: 14,
    });
    expect(saved.isHighScore).toBe(true);
    expect(readGameStats().highScore).toBe(2650);
    expect(readGameStats().totalRetries).toBe(2);
    expect(readGameStats().bestStreak).toBe(14);
    expect(readRunHistory().length).toBe(1);
    expect(readRunHistory()[0].score).toBe(2650);

    // Skipping or hinting flags a letter as needing practice; 2 clean streaks graduate it
    recordLetterOutcome('T', { outcome: 'skip', hinted: false, durationMs: 4000 });
    expect(getNeedsPracticeLetters(readLetterStats())).toContain('T');

    recordLetterOutcome('T', { outcome: 'success', hinted: false, durationMs: 3000 });
    expect(getNeedsPracticeLetters(readLetterStats())).toContain('T'); // needs 2 clean in a row

    recordLetterOutcome('T', { outcome: 'success', hinted: false, durationMs: 2500 });
    expect(getNeedsPracticeLetters(readLetterStats())).not.toContain('T');
    expect(getMasteredLetters(readLetterStats())).toContain('T');
  });
});

// ---- Synthetic 21-landmark hand helpers for D, J, T, X tests ----
const ZERO_PROBS = new Float32Array(26);

function mirrorHand(hand: Landmark[]): Landmark[] {
  return hand.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
}

function translateHand(hand: Landmark[], dx: number, dy: number): Landmark[] {
  return hand.map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z }));
}

/** Base upright palm with all four fingers curled into a fist (wrist at (0.5, 0.75), middle MCP at (0.5, 0.55) => scale = 0.2). */
function makeBaseFist(): Landmark[] {
  return [
    { x: 0.5, y: 0.75, z: 0 }, // 0 wrist
    // Thumb (1-4) tucked between index & middle (T default)
    { x: 0.43, y: 0.7, z: -0.02 }, // 1 CMC
    { x: 0.41, y: 0.62, z: -0.03 }, // 2 MCP
    { x: 0.43, y: 0.56, z: -0.03 }, // 3 IP
    { x: 0.46, y: 0.52, z: -0.03 }, // 4 TIP (between index 5/6 and middle 9/10)
    // Index (5-8) curled
    { x: 0.43, y: 0.56, z: 0 }, // 5 MCP
    { x: 0.43, y: 0.52, z: -0.02 }, // 6 PIP
    { x: 0.44, y: 0.56, z: -0.03 }, // 7 DIP
    { x: 0.44, y: 0.6, z: -0.02 }, // 8 TIP
    // Middle (9-12) curled
    { x: 0.5, y: 0.55, z: 0 }, // 9 MCP
    { x: 0.5, y: 0.51, z: -0.02 }, // 10 PIP
    { x: 0.5, y: 0.56, z: -0.03 }, // 11 DIP
    { x: 0.5, y: 0.61, z: -0.02 }, // 12 TIP
    // Ring (13-16) curled
    { x: 0.56, y: 0.56, z: 0 }, // 13 MCP
    { x: 0.56, y: 0.52, z: -0.02 }, // 14 PIP
    { x: 0.56, y: 0.57, z: -0.03 }, // 15 DIP
    { x: 0.56, y: 0.62, z: -0.02 }, // 16 TIP
    // Pinky (17-20) curled
    { x: 0.62, y: 0.59, z: 0 }, // 17 MCP
    { x: 0.62, y: 0.56, z: -0.02 }, // 18 PIP
    { x: 0.61, y: 0.6, z: -0.03 }, // 19 DIP
    { x: 0.6, y: 0.64, z: -0.02 }, // 20 TIP
  ];
}

function makeSignD(): Landmark[] {
  const h = makeBaseFist();
  // Straight index pointing up
  h[6] = { x: 0.43, y: 0.45, z: 0 };
  h[7] = { x: 0.43, y: 0.36, z: 0 };
  h[8] = { x: 0.43, y: 0.28, z: 0 };
  // Thumb tip touching curled middle tip
  h[4] = { x: 0.49, y: 0.59, z: -0.02 };
  return h;
}

function makeSignX(): Landmark[] {
  const h = makeBaseFist();
  // Index raised at PIP and hooked forward/downward
  h[6] = { x: 0.43, y: 0.45, z: -0.01 };
  h[7] = { x: 0.45, y: 0.44, z: -0.06 };
  h[8] = { x: 0.46, y: 0.5, z: -0.08 };
  return h;
}

function makeSignI(): Landmark[] {
  const h = makeBaseFist();
  // Pinky straight up
  h[18] = { x: 0.63, y: 0.49, z: 0 };
  h[19] = { x: 0.64, y: 0.41, z: 0 };
  h[20] = { x: 0.65, y: 0.33, z: 0 };
  return h;
}

describe('dedicated D, J, T, X sign recognition', () => {
  it('recognizes D (both hands) and rejects L and V with coaching hints', () => {
    const d = makeSignD();
    expect(evaluateD(d, ZERO_PROBS).prediction.confidence).toBeGreaterThanOrEqual(0.85);
    expect(evaluateD(mirrorHand(d), ZERO_PROBS).prediction.confidence).toBeGreaterThanOrEqual(0.85);

    // L: thumb sticking far out sideways
    const l = makeSignD();
    l[4] = { x: 0.22, y: 0.58, z: 0 };
    const lRes = evaluateD(l, ZERO_PROBS);
    expect(lRes.prediction.confidence).toBeLessThan(0.6);
    expect(lRes.hint).toMatch(/thumb/i);

    // V: middle finger also extended up
    const v = makeSignD();
    v[10] = { x: 0.51, y: 0.44, z: 0 };
    v[11] = { x: 0.52, y: 0.35, z: 0 };
    v[12] = { x: 0.53, y: 0.27, z: 0 };
    const vRes = evaluateD(v, ZERO_PROBS);
    expect(vRes.prediction.confidence).toBeLessThan(0.6);
    expect(vRes.hint).toMatch(/curl/i);
  });

  it('recognizes T (both hands) and rejects A (thumb outside) and open hand', () => {
    const t = makeBaseFist();
    expect(evaluateT(t, ZERO_PROBS).prediction.confidence).toBeGreaterThanOrEqual(0.85);
    expect(evaluateT(mirrorHand(t), ZERO_PROBS).prediction.confidence).toBeGreaterThanOrEqual(0.85);

    // A: thumb upright outside the index finger
    const a = makeBaseFist();
    a[4] = { x: 0.34, y: 0.48, z: 0 };
    const aRes = evaluateT(a, ZERO_PROBS);
    expect(aRes.prediction.confidence).toBeLessThan(0.6);
    expect(aRes.hint).toMatch(/thumb/i);

    // D (index extended): not a closed fist
    const dRes = evaluateT(makeSignD(), ZERO_PROBS);
    expect(dRes.prediction.confidence).toBeLessThan(0.6);
    expect(dRes.hint).toMatch(/fist/i);
  });

  it('recognizes X (both hands) and rejects straight D and flat fist', () => {
    const x = makeSignX();
    expect(evaluateX(x, ZERO_PROBS).prediction.confidence).toBeGreaterThanOrEqual(0.85);
    expect(evaluateX(mirrorHand(x), ZERO_PROBS).prediction.confidence).toBeGreaterThanOrEqual(0.85);

    // Straight D should not pass as X
    const dRes = evaluateX(makeSignD(), ZERO_PROBS);
    expect(dRes.prediction.confidence).toBeLessThan(0.6);
    expect(dRes.hint).toMatch(/hook/i);

    // Flat fist should not pass as X
    const fistRes = evaluateX(makeBaseFist(), ZERO_PROBS);
    expect(fistRes.prediction.confidence).toBeLessThan(0.6);
  });

  it('recognizes J via pinky downward-and-curve motion (both hands) and rejects static I or Y', () => {
    const tracker = new JMotionTracker();
    const baseI = makeSignI();

    // Static I held in place should not complete J
    let last = tracker.evaluate(baseI, ZERO_PROBS, 100, 0.75);
    for (let t = 200; t <= 600; t += 100) {
      last = tracker.evaluate(baseI, ZERO_PROBS, t, 0.75);
    }
    expect(last.instantAccept).toBeFalsy();
    expect(last.hint).toMatch(/sweep down/i);

    // Draw a J stroke: move downward then curve sideways + slightly up
    const path: [number, number][] = [
      [0, 0],
      [0, 0.03],
      [0, 0.06],
      [0, 0.09],
      [-0.03, 0.095],
      [-0.06, 0.08],
    ];
    let accepted = false;
    path.forEach(([dx, dy], idx) => {
      const res = tracker.evaluate(translateHand(baseI, dx, dy), ZERO_PROBS, 1000 + idx * 80, 0.75);
      if (res.instantAccept) accepted = true;
    });
    expect(accepted).toBe(true);

    // Mirrored (left-hand) J stroke curving the opposite way
    const leftTracker = new JMotionTracker();
    const leftI = mirrorHand(baseI);
    let leftAccepted = false;
    path.forEach(([dx, dy], idx) => {
      const res = leftTracker.evaluate(translateHand(leftI, -dx, dy), ZERO_PROBS, 2000 + idx * 80, 0.75);
      if (res.instantAccept) leftAccepted = true;
    });
    expect(leftAccepted).toBe(true);

    // Y handshape (thumb sticking out sideways) should be rejected
    const y = makeSignI();
    y[4] = { x: 0.22, y: 0.56, z: 0 };
    const yTracker = new JMotionTracker();
    const yRes = yTracker.evaluate(y, ZERO_PROBS, 100, 0.75);
    expect(yRes.instantAccept).toBeFalsy();
    expect(yRes.hint).toMatch(/thumb/i);
  });
});
