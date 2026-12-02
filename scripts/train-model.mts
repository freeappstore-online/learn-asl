// Trains the letter classifier from data/asl-landmarks.json and writes
// web/src/asl/model.json. Run with `pnpm train` (Node >= 22.18, type stripping).
//
// Model: 63 -> 128 -> 64 -> 26 MLP (ReLU, softmax), Adam, on-the-fly augmentation
// (mirror for left/right hands, in-plane and out-of-plane rotation, aspect-ratio
// stretch, scale and jitter) so it generalises past the few dozen people in the set.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FEATURE_SIZE, LETTERS, normalizeLandmarks, predict, type DenseLayer, type LetterModel } from '../web/src/asl/features.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataset = JSON.parse(readFileSync(join(root, 'data', 'asl-landmarks.json'), 'utf8')) as {
  source: string;
  samples: Record<string, number[][]>;
};

// Deterministic RNG so retraining gives the same model.
let seed = 1234567;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
const shuffle = <T,>(arr: T[]) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

interface Sample { raw: number[]; label: number }

const all: Sample[] = [];
LETTERS.forEach((letter, label) => {
  for (const raw of dataset.samples[letter] ?? []) all.push({ raw, label });
});
console.log(`Loaded ${all.length} samples from ${dataset.source}`);

function augment(raw: number[]): Float32Array {
  const pts = new Float32Array(raw);
  const mirror = rand() < 0.5 ? -1 : 1;
  const roll = (rand() * 2 - 1) * 0.35; // ~±20° in the image plane
  const yaw = (rand() * 2 - 1) * 0.35; // turn left/right
  const pitch = (rand() * 2 - 1) * 0.25; // tilt toward/away
  const stretch = 1 + (rand() * 2 - 1) * 0.15; // camera aspect ratios
  const [cr, sr, cy, sy, cp, sp] = [Math.cos(roll), Math.sin(roll), Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const wx = pts[0];
  const wy = pts[1];
  const wz = pts[2];
  for (let i = 0; i < 21; i++) {
    let x = (pts[i * 3] - wx) * mirror * stretch;
    let y = pts[i * 3 + 1] - wy;
    let z = pts[i * 3 + 2] - wz;
    [x, y] = [x * cr - y * sr, x * sr + y * cr];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    [y, z] = [y * cp - z * sp, y * sp + z * cp];
    const jitter = 0.004;
    pts[i * 3] = x + gauss() * jitter;
    pts[i * 3 + 1] = y + gauss() * jitter;
    pts[i * 3 + 2] = z + gauss() * jitter;
  }
  return normalizeLandmarks(pts);
}

function mirrored(raw: number[]): Float32Array {
  const pts = new Float32Array(raw);
  for (let i = 0; i < 21; i++) pts[i * 3] = -pts[i * 3];
  return normalizeLandmarks(pts);
}

// ---- Tiny MLP with Adam ----------------------------------------------------
interface Param { w: Float32Array; m: Float32Array; v: Float32Array; g: Float32Array }
const param = (n: number, scale: number): Param => {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = gauss() * scale;
  return { w, m: new Float32Array(n), v: new Float32Array(n), g: new Float32Array(n) };
};

const SIZES = [FEATURE_SIZE, 128, 64, LETTERS.length];

function train(samples: Sample[], epochs: number) {
  const W: Param[] = [];
  const B: Param[] = [];
  for (let l = 0; l < SIZES.length - 1; l++) {
    W.push(param(SIZES[l] * SIZES[l + 1], Math.sqrt(2 / SIZES[l])));
    B.push(param(SIZES[l + 1], 0));
  }
  const L = W.length;
  const acts = SIZES.map((n) => new Float32Array(n));
  const deltas = SIZES.map((n) => new Float32Array(n));
  const batch = 32;
  const copies = 6; // augmented copies of each sample per epoch
  let step = 0;
  const weightDecay = 1e-4;

  for (let epoch = 0; epoch < epochs; epoch++) {
    const lr = 0.002 * (0.5 + 0.5 * Math.cos((Math.PI * epoch) / epochs)) + 1e-5;
    const order: Sample[] = [];
    for (let c = 0; c < copies; c++) order.push(...samples);
    shuffle(order);
    let loss = 0;
    for (let start = 0; start < order.length; start += batch) {
      const end = Math.min(order.length, start + batch);
      for (const p of [...W, ...B]) p.g.fill(0);
      for (let s = start; s < end; s++) {
        acts[0].set(augment(order[s].raw));
        for (let l = 0; l < L; l++) {
          const inN = SIZES[l];
          const outN = SIZES[l + 1];
          const w = W[l].w;
          const b = B[l].w;
          const a = acts[l];
          const z = acts[l + 1];
          for (let o = 0; o < outN; o++) {
            let sum = b[o];
            const row = o * inN;
            for (let i = 0; i < inN; i++) sum += w[row + i] * a[i];
            z[o] = l < L - 1 && sum < 0 ? 0 : sum;
          }
        }
        // softmax + cross-entropy gradient
        const out = acts[L];
        let max = -Infinity;
        for (const v of out) if (v > max) max = v;
        let total = 0;
        for (let o = 0; o < out.length; o++) total += Math.exp(out[o] - max);
        const label = order[s].label;
        for (let o = 0; o < out.length; o++) {
          const p = Math.exp(out[o] - max) / total;
          deltas[L][o] = p - (o === label ? 1 : 0);
          if (o === label) loss -= Math.log(p + 1e-12);
        }
        for (let l = L - 1; l >= 0; l--) {
          const inN = SIZES[l];
          const outN = SIZES[l + 1];
          const w = W[l].w;
          const gw = W[l].g;
          const gb = B[l].g;
          const a = acts[l];
          const d = deltas[l + 1];
          const prev = deltas[l];
          prev.fill(0);
          for (let o = 0; o < outN; o++) {
            const dv = d[o];
            if (dv === 0) continue;
            gb[o] += dv;
            const row = o * inN;
            for (let i = 0; i < inN; i++) {
              gw[row + i] += dv * a[i];
              prev[i] += dv * w[row + i];
            }
          }
          if (l > 0) for (let i = 0; i < inN; i++) if (a[i] <= 0) prev[i] = 0;
        }
      }
      // Adam update
      step++;
      const n = end - start;
      const b1 = 0.9;
      const b2 = 0.999;
      const c1 = 1 - b1 ** step;
      const c2 = 1 - b2 ** step;
      for (const [i, p] of [...W, ...B].entries()) {
        const decay = i < L ? weightDecay : 0;
        for (let k = 0; k < p.w.length; k++) {
          const g = p.g[k] / n + decay * p.w[k];
          p.m[k] = b1 * p.m[k] + (1 - b1) * g;
          p.v[k] = b2 * p.v[k] + (1 - b2) * g * g;
          p.w[k] -= (lr * (p.m[k] / c1)) / (Math.sqrt(p.v[k] / c2) + 1e-8);
        }
      }
    }
    if ((epoch + 1) % 10 === 0) console.log(`  epoch ${epoch + 1}/${epochs}  loss ${(loss / order.length).toFixed(4)}`);
  }

  const round = (x: number) => Math.round(x * 1e4) / 1e4;
  const layers: DenseLayer[] = W.map((w, l) => ({
    inputs: SIZES[l],
    outputs: SIZES[l + 1],
    weights: Array.from(w.w, round),
    bias: Array.from(B[l].w, round),
  }));
  return layers;
}

function evaluate(model: LetterModel, samples: Sample[]) {
  let correct = 0;
  const misses = new Map<string, number>();
  for (const s of samples) {
    for (const features of [normalizeLandmarks(s.raw), mirrored(s.raw)]) {
      const probs = predict(model, features);
      let best = 0;
      for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
      if (best === s.label) correct++;
      else {
        const key = `${LETTERS[s.label]}->${LETTERS[best]}`;
        misses.set(key, (misses.get(key) ?? 0) + 1);
      }
    }
  }
  return { accuracy: correct / (samples.length * 2), misses: [...misses].sort((a, b) => b[1] - a[1]).slice(0, 8) };
}

const EPOCHS = 80;

// 1) Hold out 15% per letter to measure accuracy.
const train85: Sample[] = [];
const val15: Sample[] = [];
LETTERS.forEach((_, label) => {
  const group = shuffle(all.filter((s) => s.label === label));
  const cut = Math.max(1, Math.round(group.length * 0.15));
  val15.push(...group.slice(0, cut));
  train85.push(...group.slice(cut));
});
console.log(`Validation run: train ${train85.length}, held-out ${val15.length}`);
const valModel: LetterModel = {
  version: 1,
  labels: LETTERS,
  layers: train(train85, EPOCHS),
  trainedOn: dataset.source,
  validationAccuracy: 0,
};
const result = evaluate(valModel, val15);
console.log(`Held-out accuracy (incl. mirrored hands): ${(result.accuracy * 100).toFixed(1)}%`);
console.log(`Most common confusions: ${result.misses.map(([k, n]) => `${k} x${n}`).join(', ') || 'none'}`);

// 2) Final model on every sample.
console.log(`Final run on all ${all.length} samples`);
const model: LetterModel = {
  version: 1,
  labels: LETTERS,
  layers: train(all, EPOCHS),
  trainedOn: dataset.source,
  validationAccuracy: Math.round(result.accuracy * 1000) / 1000,
};
const file = join(root, 'web', 'src', 'asl', 'model.json');
writeFileSync(file, JSON.stringify(model));
console.log(`Wrote ${file}`);
