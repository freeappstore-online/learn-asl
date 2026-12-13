import { useCallback, useEffect, useRef, useState } from 'react';
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { flattenLandmarks, normalizeLandmarks, predict, topPrediction, type Landmark, type LetterModel, type Prediction } from './features';
import type { CvMat, OpenCv } from './vision';
import { pwa } from '../fas-capabilities/pwa';

export type RecognizerStatus = 'loading' | 'ready' | 'error';

export interface RecognizerFrame {
  /** Smoothed best guess, or null when no hand is in view. */
  prediction: Prediction | null;
  /** Raw 21 MediaPipe hand landmarks in frame coordinates, or null when no hand is in view. */
  hand: readonly Landmark[] | null;
  /** Smoothed 26-class softmax probabilities, or null when no hand is in view. */
  probs: Float32Array | null;
  /** Frame timestamp in milliseconds (performance.now()). */
  nowMs: number;
  /** Milliseconds since the previous processed frame. */
  dt: number;
}

interface Options {
  mirror: boolean;
  overlay: boolean;
  onFrame: (frame: RecognizerFrame) => void;
}

let lastTimestampMs = 0;

function nextTimestampMs(): number {
  const now = Math.round(performance.now());
  lastTimestampMs = Math.max(now, lastTimestampMs + 1);
  return lastTimestampMs;
}

/**
 * Camera -> OpenCV.js pre-processing (mirror + exposure correction) ->
 * MediaPipe hand landmarks -> dataset-trained letter classifier.
 * Starts on mount and releases the camera on unmount.
 */
export function useSignRecognizer({ mirror, overlay, onFrame }: Options) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<RecognizerStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [openCvActive, setOpenCvActive] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const opts = useRef({ mirror, overlay, onFrame });
  opts.current = { mirror, overlay, onFrame };

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let cv: OpenCv | null = null;
    const mats: CvMat[] = [];
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const raw = document.createElement('canvas');
    // Capture is in progress: hold PWA updates until Play is left.
    const releaseGuard = pwa.addBusyGuard(() => true);

    setStatus('loading');
    setError(null);

    (async () => {
      try {
        const vision = await import('./vision');
        vision.loadOpenCv().then(
          (loaded) => {
            if (cancelled) return;
            cv = loaded;
            setOpenCvActive(true);
          },
          () => undefined, // optional: fall back to canvas mirroring
        );
        const [media, landmarker, model, connections] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          }),
          vision.loadHandLandmarker(),
          vision.loadLetterModel(),
          vision.getHandConnections(),
        ]);
        stream = media;
        if (cancelled) return;
        video.srcObject = media;
        await video.play();
        if (cancelled) return;
        setStatus('ready');
        loop(landmarker, model, connections);
      } catch (err) {
        if (!cancelled) {
          setError(describeError(err));
          setStatus('error');
        }
      }
    })();

    function loop(landmarker: HandLandmarker, model: LetterModel, connections: { start: number; end: number }[]) {
      let lastVideoTime = -1;
      let lastStamp = performance.now();
      let smoothed: Float32Array | null = null;

      const tick = () => {
        if (cancelled) return;
        raf = requestAnimationFrame(tick);
        const canvas = canvasRef.current;
        const overlayCanvas = overlayRef.current;
        if (!canvas || !overlayCanvas || video.readyState < 2 || video.currentTime === lastVideoTime) return;
        lastVideoTime = video.currentTime;

        const w = video.videoWidth;
        const h = video.videoHeight;
        for (const c of [canvas, overlayCanvas, raw]) {
          if (c.width !== w || c.height !== h) {
            c.width = w;
            c.height = h;
          }
        }

        drawFrame(canvas, w, h);

        const now = performance.now();
        const dt = Math.min(now - lastStamp, 200);
        lastStamp = now;
        const result = landmarker.detectForVideo(canvas, nextTimestampMs());
        const hand = result.landmarks[0];

        const octx = overlayCanvas.getContext('2d')!;
        octx.clearRect(0, 0, w, h);
        if (!hand) {
          smoothed = null;
          opts.current.onFrame({ prediction: null, hand: null, probs: null, nowMs: now, dt });
          return;
        }
        if (opts.current.overlay) drawHand(octx, hand, connections, w, h);

        const probs = predict(model, normalizeLandmarks(flattenLandmarks(hand)));
        if (smoothed) for (let i = 0; i < probs.length; i++) smoothed[i] = smoothed[i] * 0.4 + probs[i] * 0.6;
        else smoothed = probs;
        opts.current.onFrame({ prediction: topPrediction(model, smoothed), hand, probs: smoothed, nowMs: now, dt });
      };
      raf = requestAnimationFrame(tick);
    }

    // Draw the camera frame into the visible canvas: through OpenCV when it has
    // loaded (flip + automatic exposure correction), else a plain 2D mirror.
    function drawFrame(canvas: HTMLCanvasElement, w: number, h: number) {
      const { mirror } = opts.current;
      if (cv) {
        try {
          raw.getContext('2d', { willReadFrequently: true })!.drawImage(video, 0, 0, w, h);
          if (mats.length === 0) mats.push(new cv.Mat(), new cv.Mat());
          const [rgb, gray] = mats;
          const src = cv.imread(raw);
          try {
            cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
          } finally {
            src.delete();
          }
          if (mirror) cv.flip(rgb, rgb, 1);
          cv.cvtColor(rgb, gray, cv.COLOR_RGB2GRAY);
          const brightness = cv.mean(gray)[0];
          // Dim rooms and blown-out windows both hurt landmark detection.
          if (brightness < 90 || brightness > 180) {
            const gain = Math.min(2.2, Math.max(0.65, 128 / Math.max(brightness, 1)));
            cv.convertScaleAbs(rgb, rgb, gain, 0);
          }
          cv.imshow(canvas, rgb);
          return;
        } catch {
          cv = null; // OpenCV failed at runtime: keep going without it
          setOpenCvActive(false);
        }
      }
      const ctx = canvas.getContext('2d')!;
      ctx.save();
      if (mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      for (const m of mats) m.delete();
      releaseGuard();
    };
  }, [attempt]);

  return { canvasRef, overlayRef, status, error, openCvActive, retry };
}

function drawHand(
  ctx: CanvasRenderingContext2D,
  hand: NormalizedLandmark[],
  connections: { start: number; end: number }[],
  w: number,
  h: number,
) {
  const styles = getComputedStyle(document.documentElement);
  const line = styles.getPropertyValue('--accent').trim() || 'blue';
  const dot = styles.getPropertyValue('--paper').trim() || 'white';
  const scale = Math.max(w, h) / 640;
  ctx.lineWidth = 3 * scale;
  ctx.strokeStyle = line;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const { start, end } of connections) {
    ctx.moveTo(hand[start].x * w, hand[start].y * h);
    ctx.lineTo(hand[end].x * w, hand[end].y * h);
  }
  ctx.stroke();
  ctx.fillStyle = dot;
  for (const p of hand) {
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 3.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function describeError(err: unknown): string {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access was blocked. Allow the camera for this site in your browser settings, then try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device.';
  if (name === 'NotReadableError') return 'The camera is being used by another app. Close it and try again.';
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser cannot use the camera. Try a recent Chrome, Edge, Safari or Firefox.';
  return `The sign checker could not start${err instanceof Error && err.message ? `: ${err.message}` : '.'}`;
}
