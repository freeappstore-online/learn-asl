import { LETTERS, type Landmark, type Prediction } from './features';

export const SPECIAL_SIGN_LETTERS = new Set(['D', 'J', 'T', 'X']);

export interface SpecialSignEvaluation {
  /** Refined prediction for the target letter when applicable. */
  prediction: Prediction;
  /**
   * True for dynamic motion signs (like J) once the gesture stroke is complete,
   * allowing immediate acceptance instead of requiring a 1s static hold.
   */
  instantAccept?: boolean;
  /** Progress (0..1) of an in-flight dynamic motion (used for J's hold ring). */
  motionProgress?: number;
  /** Short, actionable coaching cue when the user is close to the target sign. */
  hint?: string;
}

const IDX_D = LETTERS.indexOf('D');
const IDX_J = LETTERS.indexOf('J');
const IDX_T = LETTERS.indexOf('T');
const IDX_X = LETTERS.indexOf('X');

function dist2(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function dist3(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function midpoint(a: Landmark, b: Landmark): Landmark {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

/** Interior angle in degrees at vertex `b` formed by `a - b` and `c - b`. */
function angle3(a: Landmark, b: Landmark, c: Landmark): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const abz = a.z - b.z;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const cbz = c.z - b.z;
  const mag = Math.hypot(abx, aby, abz) * Math.hypot(cbx, cby, cbz);
  if (mag < 1e-6) return 180;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby + abz * cbz) / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function palmScale(hand: readonly Landmark[]): number {
  // Wrist (0) to middle MCP (9), fallback to wrist-to-index MCP (5).
  return Math.max(dist2(hand[0], hand[9]), dist2(hand[0], hand[5]), 1e-4);
}

function isFingerExtended(
  hand: readonly Landmark[],
  mcp: number,
  pip: number,
  dip: number,
  tip: number,
  scale: number,
): boolean {
  const tipDist = dist2(hand[tip], hand[0]);
  const pipDist = dist2(hand[pip], hand[0]);
  const reach = dist2(hand[tip], hand[mcp]) / scale;
  const pipAng = angle3(hand[mcp], hand[pip], hand[dip]);
  return tipDist > pipDist * 1.06 && reach > 0.48 && pipAng > 135;
}

function isFingerCurled(
  hand: readonly Landmark[],
  mcp: number,
  pip: number,
  dip: number,
  tip: number,
  scale: number,
): boolean {
  if (isFingerExtended(hand, mcp, pip, dip, tip, scale)) return false;
  const tipToWrist = dist2(hand[tip], hand[0]);
  const pipToWrist = dist2(hand[pip], hand[0]);
  const tipToMcp = dist2(hand[tip], hand[mcp]) / scale;
  const pipAng = angle3(hand[mcp], hand[pip], hand[dip]);
  return tipToWrist < pipToWrist * 1.15 || tipToMcp < 0.78 || pipAng < 132;
}

/**
 * D: Index finger pointing straight up; middle, ring, and pinky curled;
 * thumb curved inward toward the middle/ring fingertips (not out like L).
 */
export function evaluateD(hand: readonly Landmark[], probs: ArrayLike<number>): SpecialSignEvaluation {
  const scale = palmScale(hand);
  const mlpD = probs[IDX_D] ?? 0;

  const indexUp = hand[8].y < hand[5].y - scale * 0.35;
  const indexPipAng = angle3(hand[5], hand[6], hand[7]);
  const indexDipAng = angle3(hand[6], hand[7], hand[8]);
  const indexStraight = indexUp && dist2(hand[8], hand[0]) > dist2(hand[6], hand[0]) * 1.1 && indexPipAng > 138 && indexDipAng > 130;

  const middleCurled = isFingerCurled(hand, 9, 10, 11, 12, scale) && dist2(hand[12], hand[0]) < dist2(hand[8], hand[0]) * 0.88;
  const ringCurled = isFingerCurled(hand, 13, 14, 15, 16, scale) && dist2(hand[16], hand[0]) < dist2(hand[8], hand[0]) * 0.88;
  const pinkyCurled = isFingerCurled(hand, 17, 18, 19, 20, scale) && dist2(hand[20], hand[0]) < dist2(hand[8], hand[0]) * 0.88;
  const othersCurled = middleCurled && ringCurled && pinkyCurled;

  // Thumb should form a loop near the middle/ring fingers rather than sticking out like L.
  const thumbToLoop =
    Math.min(dist2(hand[4], hand[12]), dist2(hand[4], hand[11]), dist2(hand[4], hand[10]), dist2(hand[4], hand[16])) / scale;
  const thumbIn = thumbToLoop < 0.78;

  if (indexStraight && othersCurled && thumbIn) {
    const straightScore = clamp01((Math.min(indexPipAng, indexDipAng) - 130) / 40);
    const loopScore = clamp01((0.78 - thumbToLoop) / 0.45);
    const geoConfidence = 0.78 + 0.12 * straightScore + 0.08 * loopScore;
    return {
      prediction: { letter: 'D', confidence: Math.max(mlpD, geoConfidence) },
    };
  }

  let hint: string;
  if (!indexStraight) hint = 'Point your index finger straight up.';
  else if (!othersCurled) hint = 'Curl your middle, ring, and pinky fingers down.';
  else hint = 'Bring your thumb in to touch your middle finger.';

  return {
    prediction: { letter: 'D', confidence: Math.min(mlpD, 0.55) },
    hint,
  };
}

/**
 * T: Closed fist with all four fingers curled and the thumb tucked inward
 * between the index and middle fingers (not resting outside like A).
 */
export function evaluateT(hand: readonly Landmark[], probs: ArrayLike<number>): SpecialSignEvaluation {
  const scale = palmScale(hand);
  const mlpT = probs[IDX_T] ?? 0;

  const indexCurled = isFingerCurled(hand, 5, 6, 7, 8, scale);
  const middleCurled = isFingerCurled(hand, 9, 10, 11, 12, scale);
  const ringCurled = isFingerCurled(hand, 13, 14, 15, 16, scale);
  const pinkyCurled = isFingerCurled(hand, 17, 18, 19, 20, scale);
  const isFist = indexCurled && middleCurled && ringCurled && pinkyCurled;

  // Mirror-invariant palm lateral axis: from pinky MCP (17) toward index MCP (5).
  const ax = hand[5].x - hand[17].x;
  const ay = hand[5].y - hand[17].y;
  const aLen = Math.hypot(ax, ay) || 1e-4;
  // Positive = outside the index finger (A-like); negative = tucked inward toward middle/ring.
  const thumbOutside = ((hand[4].x - hand[5].x) * (ax / aLen) + (hand[4].y - hand[5].y) * (ay / aLen)) / scale;

  const seamPip = midpoint(hand[6], hand[10]);
  const seamMcp = midpoint(hand[5], hand[9]);
  const distToSeam = Math.min(dist2(hand[4], seamPip), dist2(hand[4], seamMcp), dist2(hand[4], hand[6]), dist2(hand[4], hand[10])) / scale;

  const thumbInTZone = distToSeam < 0.58 && thumbOutside <= 0.18 && thumbOutside > -0.78;
  // Ensure the thumb isn't hanging way down near the wrist.
  const thumbNotLow = hand[4].y < hand[0].y - scale * 0.35;

  if (isFist && thumbInTZone && thumbNotLow) {
    const seamScore = clamp01((0.58 - distToSeam) / 0.38);
    // Ideal thumbOutside for T is roughly [-0.35, 0.05] (right between index & middle).
    const centerScore = clamp01(1 - Math.abs(thumbOutside + 0.15) / 0.55);
    const geoConfidence = 0.78 + 0.12 * seamScore + 0.08 * centerScore;
    return {
      prediction: { letter: 'T', confidence: Math.max(mlpT, geoConfidence) },
    };
  }

  let hint: string;
  if (!isFist) hint = 'Curl all four fingers into a closed fist.';
  else if (thumbOutside > 0.18) hint = 'Tuck your thumb inward between your index and middle fingers.';
  else hint = 'Rest your thumb tip between your index and middle fingers.';

  return {
    prediction: { letter: 'T', confidence: Math.min(mlpT, 0.55) },
    hint,
  };
}

/**
 * X: Middle, ring, and pinky curled into a fist; index finger raised above the
 * fist and bent into a hook (neither straight up like D nor flat in a fist).
 */
export function evaluateX(hand: readonly Landmark[], probs: ArrayLike<number>): SpecialSignEvaluation {
  const scale = palmScale(hand);
  const mlpX = probs[IDX_X] ?? 0;

  const middleCurled = isFingerCurled(hand, 9, 10, 11, 12, scale);
  const ringCurled = isFingerCurled(hand, 13, 14, 15, 16, scale);
  const pinkyCurled = isFingerCurled(hand, 17, 18, 19, 20, scale);
  const othersCurled = middleCurled && ringCurled && pinkyCurled;

  const indexPipAng = angle3(hand[5], hand[6], hand[7]);
  const indexDipAng = angle3(hand[6], hand[7], hand[8]);
  const indexLen = dist3(hand[5], hand[6]) + dist3(hand[6], hand[7]) + dist3(hand[7], hand[8]) + 1e-4;
  const indexStraightRatio = dist3(hand[5], hand[8]) / indexLen;
  const indexStraightRatio2D = dist2(hand[5], hand[8]) / (dist2(hand[5], hand[6]) + dist2(hand[6], hand[7]) + dist2(hand[7], hand[8]) + 1e-4);

  // Index knuckle/PIP should be clearly raised above MCP and standing above the curled middle/ring knuckles.
  const indexPipRaised = hand[6].y < hand[5].y - scale * 0.25 && dist2(hand[6], hand[0]) > scale * 1.05;
  const indexAboveFist =
    hand[6].y < hand[10].y - scale * 0.14 &&
    hand[6].y < hand[14].y - scale * 0.14 &&
    dist2(hand[6], hand[0]) > dist2(hand[10], hand[0]) * 1.1;
  // Hooked: bent at PIP or DIP, or visibly foreshortened/curved, and NOT fully straight like D.
  const notStraightD = indexPipAng < 150 || indexDipAng < 145 || indexStraightRatio < 0.88 || indexStraightRatio2D < 0.82;
  // Also not completely collapsed flat into the palm (tip still has some clearance from wrist).
  const notFlatFist = dist2(hand[8], hand[0]) > scale * 0.78 && indexPipAng > 32;

  // Thumb should be tucked in rather than sticking out sideways like L.
  const thumbTucked = Math.min(dist2(hand[4], hand[9]), dist2(hand[4], hand[10]), dist2(hand[4], hand[12]), dist2(hand[4], hand[5])) / scale < 0.88;

  if (othersCurled && indexPipRaised && indexAboveFist && notStraightD && notFlatFist && thumbTucked) {
    // Ideal hook has PIP angle around 75-125 deg or DIP angle around 80-130 deg.
    const bendStrength = clamp01(Math.max((155 - indexPipAng) / 55, (150 - indexDipAng) / 50, (0.9 - indexStraightRatio) / 0.35));
    const liftScore = clamp01((hand[5].y - hand[6].y) / (scale * 0.45));
    const geoConfidence = 0.78 + 0.12 * bendStrength + 0.08 * liftScore;
    return {
      prediction: { letter: 'X', confidence: Math.max(mlpX, geoConfidence) },
    };
  }

  let hint: string;
  if (!othersCurled) hint = 'Curl your middle, ring, and pinky fingers into a fist.';
  else if (!notStraightD) hint = 'Bend your index finger into a hook.';
  else if (!indexPipRaised || !indexAboveFist) hint = 'Lift your hooked index finger above your fist.';
  else hint = 'Keep your thumb tucked against your fist.';

  return {
    prediction: { letter: 'X', confidence: Math.min(mlpX, 0.55) },
    hint,
  };
}

interface PinkySample {
  x: number;
  y: number;
  scale: number;
  t: number;
}

const J_WINDOW_MS = 1600;
const J_GRACE_MS = 280;

/**
 * Tracks the dynamic J gesture: start from the I handshape (pinky extended,
 * index/middle/ring curled, thumb tucked) and trace a downward + curving J stroke
 * with the little finger.
 */
export class JMotionTracker {
  private samples: PinkySample[] = [];
  private lastValidMs = 0;

  reset(): void {
    this.samples = [];
    this.lastValidMs = 0;
  }

  evaluate(hand: readonly Landmark[], probs: ArrayLike<number>, nowMs: number, threshold: number): SpecialSignEvaluation {
    const scale = palmScale(hand);
    const mlpJ = probs[IDX_J] ?? 0;

    // Static MLP fallback: if the user holds the dataset's J pose with high confidence, accept it.
    if (mlpJ >= threshold) {
      return {
        prediction: { letter: 'J', confidence: mlpJ },
      };
    }

    const pinkyUp = isFingerExtended(hand, 17, 18, 19, 20, scale);
    const indexCurled = isFingerCurled(hand, 5, 6, 7, 8, scale);
    const middleCurled = isFingerCurled(hand, 9, 10, 11, 12, scale);
    const ringCurled = isFingerCurled(hand, 13, 14, 15, 16, scale);
    // Reject Y (thumb sticking far out sideways away from the palm).
    const thumbTucked = Math.min(dist2(hand[4], hand[5]), dist2(hand[4], hand[9]), dist2(hand[4], hand[10])) / scale < 0.92;
    const isJHandshape = pinkyUp && indexCurled && middleCurled && ringCurled && thumbTucked;

    if (!isJHandshape) {
      if (nowMs - this.lastValidMs > J_GRACE_MS) {
        this.samples = [];
      }
      let hint: string;
      if (!pinkyUp) hint = 'Extend your little finger up (I handshape).';
      else if (!thumbTucked) hint = 'Tuck your thumb across your fist.';
      else hint = 'Curl your index, middle, and ring fingers into a fist.';
      return {
        prediction: { letter: 'J', confidence: Math.min(mlpJ, 0.4) },
        motionProgress: 0,
        hint,
      };
    }

    this.lastValidMs = nowMs;
    this.samples.push({ x: hand[20].x, y: hand[20].y, scale, t: nowMs });
    while (this.samples.length > 0 && nowMs - this.samples[0].t > J_WINDOW_MS) {
      this.samples.shift();
    }

    if (this.samples.length < 4) {
      return {
        prediction: { letter: 'J', confidence: Math.max(mlpJ, 0.35) },
        motionProgress: 0.1,
        hint: 'Good! Now sweep your little finger down and curve it to draw J.',
      };
    }

    // Measure the best downward drop followed by a lateral curve / upward hook.
    const avgScale = this.samples.reduce((acc, s) => acc + s.scale, 0) / this.samples.length;
    const minDown = threshold >= 0.85 ? 0.42 : threshold <= 0.65 ? 0.28 : 0.35;
    const minCurve = threshold >= 0.85 ? 0.26 : threshold <= 0.65 ? 0.18 : 0.22;

    let bestDown = 0;
    let bestCurveAfterDown = 0;
    let bestHookUp = 0;

    // Scan for an earlier high point -> later low point -> final curve/hook.
    let minYIndex = 0;
    for (let i = 1; i < this.samples.length; i++) {
      if (this.samples[i].y < this.samples[minYIndex].y) {
        minYIndex = i;
      }
      const down = (this.samples[i].y - this.samples[minYIndex].y) / avgScale;
      if (down > bestDown) {
        bestDown = down;
      }
      if (down >= minDown * 0.65) {
        // Check lateral sweep & upward hook from this bottom region to the end of the buffer.
        const end = this.samples[this.samples.length - 1];
        const totalLateral = Math.abs(end.x - this.samples[minYIndex].x) / avgScale;
        const bottomLateral = Math.abs(end.x - this.samples[i].x) / avgScale;
        const curve = Math.max(totalLateral, bottomLateral * 1.15);
        const hookUp = (this.samples[i].y - end.y) / avgScale;
        if (curve > bestCurveAfterDown) bestCurveAfterDown = curve;
        if (hookUp > bestHookUp) bestHookUp = hookUp;
      }
    }

    const downProgress = clamp01(bestDown / minDown);
    const curveProgress = clamp01(Math.max(bestCurveAfterDown / minCurve, bestHookUp / 0.14));
    const motionProgress = clamp01(0.15 + 0.45 * downProgress + 0.4 * curveProgress);

    if (bestDown >= minDown && (bestCurveAfterDown >= minCurve || bestHookUp >= 0.12)) {
      this.reset();
      return {
        prediction: { letter: 'J', confidence: 0.96 },
        instantAccept: true,
        motionProgress: 1,
      };
    }

    const hint =
      downProgress < 0.65
        ? 'Pinky up! Sweep down and curve to draw J.'
        : 'Now curve sideways to finish the J hook…';

    return {
      prediction: { letter: 'J', confidence: Math.max(mlpJ, 0.4 + 0.3 * motionProgress) },
      motionProgress,
      hint,
    };
  }
}

export function evaluateSpecialSign(
  target: string,
  hand: readonly Landmark[],
  probs: ArrayLike<number>,
  nowMs: number,
  threshold: number,
  jTracker: JMotionTracker,
): SpecialSignEvaluation | null {
  switch (target) {
    case 'D':
      return evaluateD(hand, probs);
    case 'T':
      return evaluateT(hand, probs);
    case 'X':
      return evaluateX(hand, probs);
    case 'J':
      return jTracker.evaluate(hand, probs, nowMs, threshold);
    default:
      return null;
  }
}
