// Lazy loaders for the self-hosted vision runtimes. Nothing here is in the
// initial bundle: Play imports this module on demand, and the WASM, model and
// OpenCV files come from /vendor and /mediapipe on this origin.
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { LetterModel } from './features';

const MEDIAPIPE_WASM = '/vendor/mediapipe';
const HAND_MODEL = '/mediapipe/hand_landmarker.bin';
const HAND_MODEL_CDN =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const OPENCV_SCRIPT = '/vendor/opencv/opencv.js';

/** The subset of OpenCV.js the frame pre-processor uses. */
export interface OpenCv {
  Mat: new () => CvMat;
  imread(source: HTMLCanvasElement): CvMat;
  imshow(target: HTMLCanvasElement, mat: CvMat): void;
  flip(src: CvMat, dst: CvMat, code: number): void;
  cvtColor(src: CvMat, dst: CvMat, code: number): void;
  mean(src: CvMat): number[];
  convertScaleAbs(src: CvMat, dst: CvMat, alpha: number, beta: number): void;
  COLOR_RGBA2RGB: number;
  COLOR_RGB2GRAY: number;
}
export interface CvMat {
  delete(): void;
}

let handLandmarker: Promise<HandLandmarker> | null = null;
let openCv: Promise<OpenCv> | null = null;
let letterModel: Promise<LetterModel> | null = null;

async function resolveHandModelUrl(): Promise<string> {
  try {
    const res = await fetch(HAND_MODEL, { method: 'HEAD' });
    const type = res.headers.get('content-type') ?? '';
    if (res.ok && !type.includes('text/html')) return HAND_MODEL;
  } catch {
    // Fall through to official MediaPipe model host.
  }
  return HAND_MODEL_CDN;
}

export function loadHandLandmarker(): Promise<HandLandmarker> {
  handLandmarker ??= (async () => {
    const [{ FilesetResolver, HandLandmarker }, modelAssetPath] = await Promise.all([
      import('@mediapipe/tasks-vision'),
      resolveHandModelUrl(),
    ]);
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    const create = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    try {
      return await create('GPU');
    } catch {
      return await create('CPU'); // no WebGL2: slower, still works
    }
  })();
  handLandmarker.catch(() => (handLandmarker = null)); // allow a retry
  return handLandmarker;
}

export async function getHandConnections() {
  const { HandLandmarker } = await import('@mediapipe/tasks-vision');
  return HandLandmarker.HAND_CONNECTIONS;
}

/**
 * Load OpenCV.js with a classic script tag (it is a 13 MB UMD build). The 5.x
 * build sets `window.cv` to a promise of the initialised module.
 */
export function loadOpenCv(): Promise<OpenCv> {
  openCv ??= new Promise<OpenCv>((resolve, reject) => {
    const w = window as unknown as { cv?: unknown };
    const finish = async () => {
      try {
        let cv = w.cv as (OpenCv & { onRuntimeInitialized?: () => void }) | PromiseLike<OpenCv> | undefined;
        if (cv && typeof (cv as PromiseLike<OpenCv>).then === 'function') cv = await cv;
        const mod = cv as OpenCv & { onRuntimeInitialized?: () => void };
        if (!mod) throw new Error('OpenCV did not load');
        if (typeof mod.Mat !== 'function') await new Promise<void>((r) => (mod.onRuntimeInitialized = r));
        resolve(mod);
      } catch (error) {
        reject(error);
      }
    };
    if (w.cv) return void finish();
    const script = document.createElement('script');
    script.src = OPENCV_SCRIPT;
    script.async = true;
    script.onload = () => void finish();
    script.onerror = () => reject(new Error('OpenCV.js failed to download'));
    document.head.appendChild(script);
  });
  openCv.catch(() => (openCv = null));
  return openCv;
}

export function loadLetterModel(): Promise<LetterModel> {
  letterModel ??= import('./model.json').then((m) => m.default as LetterModel);
  return letterModel;
}
