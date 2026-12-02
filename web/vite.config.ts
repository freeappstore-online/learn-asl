import { createReadStream } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from './fas-pwa-config';

const webDir = dirname(fileURLToPath(import.meta.url));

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

// Self-host MediaPipe WASM and OpenCV.js without copying 28 MB into public/.
function selfHostVisionAssets(): Plugin {
  return {
    name: 'self-host-vision-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const key = req.url?.split('?')[0] ?? '';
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
          globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2,json,task}'],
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
