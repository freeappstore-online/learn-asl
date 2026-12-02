# Learn ASL

A free, on-device American Sign Language (ASL) fingerspelling trainer — part of [FreeAppStore](https://freeappstore.online).

Live app: [learn-asl.freeappstore.online](https://learn-asl.freeappstore.online/)

## Features

- Practise fingerspelling the full ASL alphabet (A–Z) with real-time webcam checks
- Runs completely on your device — camera frames are never uploaded
- Hold-to-confirm progress ring with **Hint**, **Skip**, **Restart**, and **Exit** controls
- **How to sign** guide showing all 26 ASL handshape illustrations (public-domain Wikimedia Commons) with tips and movement notes for **J** and **Z**
- Settings for camera mirroring, confidence threshold (Easy 60% / Normal 75% / Strict 90%), and hand-landmark overlay
- Best completion time saved locally on your device
- PWA — installable, works offline after first load
- Dark mode support
- Free, no tracking, MIT licensed

## Development

```bash
pnpm install
pnpm dev
```

To re-download assets or retrain the landmark classifier from [`sid220/asl-now-fingerspelling`](https://huggingface.co/datasets/sid220/asl-now-fingerspelling):

```bash
pnpm fetch:assets
pnpm train
```

## Build & Deploy

```bash
pnpm typecheck && pnpm test   # type-check + unit & UI tests
pnpm build                    # Vite production build → web/dist/
git push origin main          # auto-deploys to R2 via GitHub Actions
```

## Checks

```bash
fas check        # compliance audit (brand, manifest, PWA, bundle size, …)
fas screencheck  # visual layout check across 12 reference viewports
```

## Tech

- React 19 + TypeScript + Vite 6
- Tailwind CSS 4
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) + [OpenCV.js](https://opencv.org) (self-hosted, lazy-loaded)
- Pure-TypeScript MLP classifier trained on [`sid220/asl-now-fingerspelling`](https://huggingface.co/datasets/sid220/asl-now-fingerspelling) (MIT)
- [`@freeappstore/sdk`](https://freeappstore.online) for shell, settings, and device-local persistence
- PWA via `vite-plugin-pwa` (Workbox, prompt-for-update service worker with busy guards)

## License

MIT
