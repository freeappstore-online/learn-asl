// Shared by the browser app and scripts/train-model.mts (run with Node's type
// stripping), so keep this file free of imports and non-erasable TS syntax.

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Number of values in one feature vector: 21 landmarks x (x, y, z). */
export const FEATURE_SIZE = 63;

export interface DenseLayer {
  inputs: number;
  outputs: number;
  /** Row-major weights: weights[o * inputs + i]. */
  weights: number[];
  bias: number[];
}

export interface LetterModel {
  version: 1;
  labels: string[];
  /** Hidden layers use ReLU; the last layer is followed by softmax. */
  layers: DenseLayer[];
  trainedOn: string;
  validationAccuracy: number;
}

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

/**
 * Turn 21 hand landmarks into a position- and size-independent vector:
 * the wrist becomes the origin and the hand is scaled so its farthest
 * landmark sits at distance 1. Orientation is kept, because some letters
 * differ only by how the hand is turned (G/Q, H/U, K/P).
 */
export function normalizeLandmarks(flat: ArrayLike<number>): Float32Array {
  const out = new Float32Array(FEATURE_SIZE);
  const wx = flat[0];
  const wy = flat[1];
  const wz = flat[2];
  let maxDist = 0;
  for (let i = 0; i < 21; i++) {
    const x = flat[i * 3] - wx;
    const y = flat[i * 3 + 1] - wy;
    const z = flat[i * 3 + 2] - wz;
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
    const d = Math.hypot(x, y, z);
    if (d > maxDist) maxDist = d;
  }
  if (maxDist > 0) for (let i = 0; i < FEATURE_SIZE; i++) out[i] /= maxDist;
  return out;
}

export function flattenLandmarks(points: readonly Landmark[]): Float32Array {
  const flat = new Float32Array(FEATURE_SIZE);
  for (let i = 0; i < 21; i++) {
    flat[i * 3] = points[i].x;
    flat[i * 3 + 1] = points[i].y;
    flat[i * 3 + 2] = points[i].z;
  }
  return flat;
}

/** Forward pass of the small MLP. Returns softmax probabilities per label. */
export function predict(model: LetterModel, features: ArrayLike<number>): Float32Array {
  let input: ArrayLike<number> = features;
  for (let l = 0; l < model.layers.length; l++) {
    const layer = model.layers[l];
    const output = new Float32Array(layer.outputs);
    const last = l === model.layers.length - 1;
    for (let o = 0; o < layer.outputs; o++) {
      let sum = layer.bias[o];
      const row = o * layer.inputs;
      for (let i = 0; i < layer.inputs; i++) sum += layer.weights[row + i] * input[i];
      output[o] = last || sum > 0 ? sum : 0;
    }
    input = output;
  }
  return softmax(input as Float32Array);
}

export function softmax(logits: Float32Array): Float32Array {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  let total = 0;
  const out = new Float32Array(logits.length);
  for (let i = 0; i < logits.length; i++) {
    out[i] = Math.exp(logits[i] - max);
    total += out[i];
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

export interface Prediction {
  letter: string;
  confidence: number;
}

export function topPrediction(model: LetterModel, probs: ArrayLike<number>): Prediction {
  let best = 0;
  for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
  return { letter: model.labels[best], confidence: probs[best] };
}
