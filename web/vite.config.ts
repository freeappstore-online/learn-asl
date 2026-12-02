import { createReadStream, existsSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from './fas-pwa-config';

const webDir = dirname(fileURLToPath(import.meta.url));
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const HAND_MODEL_CACHE = join(webDir, 'node_modules', '.cache', 'learn-asl', 'hand_landmarker.bin');

const VENDOR_FILES: Record<string, { src: string; type: string }> = {
  '/vendor/mediapipe/vision_wasm_internal.js': {
    src: join(webDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm', 'vision_wasm_internal.js'),
    type: 'application/javascript; charset=utf-8',
  },
  '/vendor/mediapipe/vision_wasm_internal.wasm': {
    src: join(webDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm', 'vision_wasm_internal.wasm'),
    type: 'application/wasm',
  },
  '/vendor/opencv/opencv.js': {
    src: join(webDir, 'node_modules', '@techstark', 'opencv-js', 'dist', 'opencv.js'),
    type: 'application/javascript; charset=utf-8',
  },
};

async function ensureHandModel(): Promise<string | null> {
  if (existsSync(HAND_MODEL_CACHE)) return HAND_MODEL_CACHE;
  try {
    const res = await fetch(HAND_MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await mkdir(dirname(HAND_MODEL_CACHE), { recursive: true });
    await writeFile(HAND_MODEL_CACHE, buf);
    return HAND_MODEL_CACHE;
  } catch (err) {
    console.warn(`[self-host-vision-assets] Could not fetch hand_landmarker model at build time (will fall back to CDN): ${err}`);
    return null;
  }
}

// Self-host MediaPipe WASM, model (.bin), and OpenCV.js without committing >512 KB files to git.
function selfHostVisionAssets(): Plugin {
  return {
    name: 'self-host-vision-assets',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const key = req.url?.split('?')[0] ?? '';
        if (key === '/mediapipe/hand_landmarker.bin') {
          const cached = await ensureHandModel();
          if (!cached) return next();
          res.setHeader('Content-Type', 'application/octet-stream');
          createReadStream(cached).pipe(res);
          return;
        }
        const entry = VENDOR_FILES[key];
        if (!entry) return next();
        res.setHeader('Content-Type', entry.type);
        createReadStream(entry.src).pipe(res);
      });
    },
    async closeBundle() {
      for (const [urlPath, entry] of Object.entries(VENDOR_FILES)) {
        const dest = join(webDir, 'dist', urlPath.slice(1));
        await mkdir(dirname(dest), { recursive: true });
        await copyFile(entry.src, dest);
      }
      const modelPath = await ensureHandModel();
      if (modelPath) {
        const dest = join(webDir, 'dist', 'mediapipe', 'hand_landmarker.bin');
        await mkdir(dirname(dest), { recursive: true });
        await copyFile(modelPath, dest);
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    selfHostVisionAssets(),
    VitePWA(
      pwaOptions({
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2,json}'],
          globIgnores: ['vendor/**', 'mediapipe/**'],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          navigateFallback: '/index.html',
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\//i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'fas-font-styles-v1',
                cacheableResponse: { statuses: [0, 200] },
                expiration: { maxEntries: 20, maxAgeSeconds: 7 * 24 * 60 * 60 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\//i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'fas-font-files-v1',
                cacheableResponse: { statuses: [0, 200] },
                expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 60 * 60 },
              },
            },
            {
              urlPattern: /^\/(?:vendor|mediapipe)\//i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'asl-vision-v1',
                cacheableResponse: { statuses: [0, 200] },
                expiration: { maxEntries: 12, maxAgeSeconds: 90 * 24 * 60 * 60 },
              },
            },
          ],
        },
      }),
    ),
  ],
});
