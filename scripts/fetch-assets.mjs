// Downloads the committed source assets. Run once (needs network): `pnpm fetch:assets`.
//  1. sid220/asl-now-fingerspelling (MIT) -> data/asl-landmarks.json
//  2. Wikimedia Commons "Sign language X.svg" (public domain) -> web/public/signs/X.svg
//  3. MediaPipe hand_landmarker.task (Apache-2.0) -> web/public/mediapipe/hand_landmarker.bin (FreeAppStore deploy allows .bin, not .task)
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const UA = 'learn-asl/1.0 (https://learn-asl.freeappstore.online; asset fetch script)';
const HF = 'https://huggingface.co';
const DATASET = 'sid220/asl-now-fingerspelling';
const only = new Set(process.argv.slice(2)); // e.g. `dataset signs model`
const want = (part) => only.size === 0 || only.has(part);

async function get(url, { tries = 6 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.ok) return res;
    if (attempt >= tries || (res.status < 500 && res.status !== 429)) {
      throw new Error(`${res.status} ${res.statusText} for ${url}`);
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

async function listFolder(letter) {
  const files = [];
  let url = `${HF}/api/datasets/${DATASET}/tree/main/${letter}`;
  while (url) {
    const res = await get(url);
    for (const entry of await res.json()) {
      if (entry.type === 'file' && entry.path.endsWith('.json')) files.push(entry.path);
    }
    const link = res.headers.get('link') ?? '';
    url = /<([^>]+)>;\s*rel="next"/.exec(link)?.[1] ?? '';
  }
  return files;
}

const round = (n) => Math.round(n * 1e5) / 1e5;

async function fetchDataset() {
  const data = {};
  let total = 0;
  for (const letter of LETTERS) {
    const paths = await listFolder(letter);
    const samples = await pool(paths, 8, async (path) => {
      const res = await get(`${HF}/datasets/${DATASET}/resolve/main/${path}`);
      const points = await res.json();
      if (!Array.isArray(points) || points.length !== 21) return null;
      return points.flatMap((p) => [round(p.x), round(p.y), round(p.z)]);
    });
    data[letter] = samples.filter(Boolean);
    total += data[letter].length;
    console.log(`dataset ${letter}: ${data[letter].length} samples`);
  }
  const file = join(root, 'data', 'asl-landmarks.json');
  await mkdir(dirname(file), { recursive: true });
  const body = {
    source: `${HF}/datasets/${DATASET}`,
    license: 'MIT',
    format: '21 MediaPipe hand landmarks per sample, flattened [x0,y0,z0,x1,...]',
    samples: data,
  };
  await writeFile(file, JSON.stringify(body));
  console.log(`dataset: ${total} samples -> ${file}`);
}

async function fetchSigns() {
  const credits = {};
  await pool(LETTERS, 4, async (letter) => {
    const title = `File:Sign language ${letter}.svg`;
    const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&titles=${encodeURIComponent(title)}`;
    const info = await (await get(api)).json();
    const page = Object.values(info.query.pages)[0];
    const image = page?.imageinfo?.[0];
    if (!image) throw new Error(`Missing on Commons: ${title}`);
    const svg = await (await get(image.url)).text();
    const file = join(root, 'web', 'public', 'signs', `${letter}.svg`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, svg);
    const meta = image.extmetadata ?? {};
    credits[letter] = {
      page: image.descriptionurl,
      license: meta.LicenseShortName?.value ?? 'unknown',
      artist: (meta.Artist?.value ?? '').replace(/<[^>]+>/g, '').trim(),
    };
    console.log(`sign ${letter}: ${credits[letter].license}`);
  });
  const sorted = Object.fromEntries(LETTERS.map((l) => [l, credits[l]]));
  await writeFile(join(root, 'web', 'src', 'asl', 'sign-credits.json'), JSON.stringify(sorted, null, 2) + '\n');
}

async function fetchModel() {
  const url = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  const buf = Buffer.from(await (await get(url)).arrayBuffer());
  const file = join(root, 'web', 'public', 'mediapipe', 'hand_landmarker.bin');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, buf);
  console.log(`model: ${(buf.length / 1e6).toFixed(1)} MB -> ${file}`);
}

if (want('model')) await fetchModel();
if (want('signs')) await fetchSigns();
if (want('dataset')) await fetchDataset();
