#!/usr/bin/env node
/**
 * Renders the opencred launch film: 1920x1080, 60 fps, H.264 High + AAC 256 kbps.
 *
 * The picture is a live page (demo-video/stage/*.js, concatenated in order) that draws every
 * frame as a pure function of time. It runs the extension's real Deep View, hover inspector and
 * popup markup (bundled from src/ and entrypoints/), and takes every tracked person's post, score,
 * claim and source verbatim from web/src/app/featured-posts.ts and web/src/data/subjects.json. Frames are captured at 2x (3840x2160) in parallel headless Chromium
 * workers and downsampled with Lanczos. The soundtrack (demo-video/soundtrack.py) is
 * synthesised from the same cue list the picture uses, then loudness-normalised.
 *
 * Usage (Playwright is not a dependency of this repo; point NODE_PATH at any install):
 *   TMPDIR=/tmp NODE_PATH=/path/to/node_modules node extension/scripts/render-demo-video.mjs
 *
 * Options:
 *   --out <file>          output (default extension/store-assets/opencred-store-demo-1080p.mp4)
 *   --work <dir>          scratch directory for segments and audio (default: OS temp dir)
 *   --workers <n>         parallel Chromium workers (default: min(8, cores / 2))
 *   --scale <n>           device scale factor for capture (default 2)
 *   --stills <t,t,...>    only write PNG stills at these times (seconds) into --work, then exit
 *   --range <a:b>         only render seconds a..b (for previews)
 *   --fonts <dir>         folder with the site's Inter / Geist Mono woff2 files (next/font output)
 *   --mblur <n>           motion blur: up to n samples per frame across a 180° shutter (default 32, 1 = off)
 *   --audio-only          only write cues.json and the soundtrack into --work, then exit
 *   --reuse               keep chunk segments already in --work and render only the missing ones
 *                         (delete the seg_*.mkv files covering a changed stretch, then re-run)
 *
 * Needs: bun, ffmpeg, python3 + numpy.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEMO_DIR = path.join(HERE, 'demo-video');
const EXTENSION_DIR = path.join(HERE, '..');
const REPO_ROOT = path.join(EXTENSION_DIR, '..');
const WEB_DIR = path.join(REPO_ROOT, 'web');

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// ------------------------------------------------------------------ options

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const FPS = 60;
const SCALE = Number(args.scale ?? 2);
// Motion blur: every output frame is the mean of up to MB shutter samples; the stage picks how many
// from how far things move on screen during the shutter (about one sample per px of travel).
const MB = Math.max(1, Number(args.mblur ?? 32));
const SHUTTER = 0.5 / FPS;
const WORKERS = Number(args.workers ?? Math.max(1, Math.min(8, Math.floor(os.cpus().length / 2))));
const OUT = path.resolve(args.out ?? path.join(EXTENSION_DIR, 'store-assets', 'opencred-store-demo-1080p.mp4'));
const WORK = path.resolve(args.work ?? fs.mkdtempSync(path.join(os.tmpdir(), 'opencred-film-')));
fs.mkdirSync(WORK, { recursive: true });

const log = (...m) => console.log(`[film ${new Date().toISOString().slice(11, 19)}]`, ...m);

function run(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { stdio: opts.capture ? 'pipe' : 'inherit', encoding: 'utf8', ...opts });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${cmdArgs.join(' ')} failed (${r.status})\n${r.stderr ?? ''}`);
  }
  return r;
}

// ------------------------------------------------------------------ assets

function findFontDir() {
  const candidates = [];
  if (args.fonts) candidates.push(path.resolve(String(args.fonts)));
  if (process.env.OPENCRED_FONT_DIR) candidates.push(process.env.OPENCRED_FONT_DIR);
  candidates.push(path.join(WEB_DIR, '.next', 'static', 'media'));
  // A worktree has no .next build of its own; the main checkout of the same repository may.
  const common = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: REPO_ROOT, encoding: 'utf8' });
  if (common.status === 0) candidates.push(path.join(path.dirname(common.stdout.trim()), 'web', '.next', 'static', 'media'));
  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir);
    const inter = files.find((f) => f.startsWith('07c7676b89ed2778') && f.endsWith('.woff2'));
    const mono = files.find((f) => f.startsWith('07a39a8a4660cc7c') && f.endsWith('.woff2'));
    if (inter && mono) return { inter: path.join(dir, inter), mono: path.join(dir, mono) };
  }
  throw new Error(
    'Could not find the site fonts (next/font output for Inter and Geist Mono). Run `bun run --cwd web build` once, or pass --fonts <web/.next/static/media>.',
  );
}

const b64 = (p) => fs.readFileSync(p).toString('base64');

/** The stage modules, concatenated in file-name order into one closure. */
function stageScript() {
  const dir = path.join(DEMO_DIR, 'stage');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
  const body = files.map((f) => `// ---- ${f}\n${fs.readFileSync(path.join(dir, f), 'utf8')}`).join('\n');
  const js = `(() => {\n'use strict';\n${body}\n})();`;
  fs.writeFileSync(path.join(WORK, 'stage.js'), js);
  return js;
}

function buildUiBundle() {
  const outfile = path.join(WORK, 'ui.js');
  run('bun', [path.join(DEMO_DIR, 'build-ui.ts'), outfile]);
  return fs.readFileSync(outfile, 'utf8');
}

function stageHtml() {
  const fonts = findFontDir();
  log('fonts', path.basename(fonts.inter), path.basename(fonts.mono));
  const fontCss = `
@font-face { font-family: "Inter"; font-style: normal; font-weight: 100 900; font-display: block; src: url(data:font/woff2;base64,${b64(fonts.inter)}) format("woff2"); }
@font-face { font-family: "Geist Mono"; font-style: normal; font-weight: 100 900; font-display: block; src: url(data:font/woff2;base64,${b64(fonts.mono)}) format("woff2"); }`;
  const demo = {
    icon128: `data:image/png;base64,${b64(path.join(EXTENSION_DIR, 'public', 'icon', '128.png'))}`,
    sky: `data:image/webp;base64,${b64(path.join(WEB_DIR, 'public', 'footer-dithered-sky.webp'))}`,
    popupCss: fs.readFileSync(path.join(EXTENSION_DIR, 'entrypoints', 'popup', 'style.css'), 'utf8'),
  };
  const ui = buildUiBundle();
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>opencred film</title>
<style>${fontCss}</style>
<style>${fs.readFileSync(path.join(DEMO_DIR, 'stage.css'), 'utf8')}</style>
</head><body><div id="frame"></div>
<script>window.__DEMO = ${JSON.stringify(demo)};</script>
<script>
  // Shadow roots the extension creates closed are opened so the stage can reach its own copies.
  (() => { const a = Element.prototype.attachShadow; Element.prototype.attachShadow = function (init) { return a.call(this, { ...init, mode: 'open' }); }; })();
</script>
<script>${ui}</script>
<script>${stageScript()}</script>
</body></html>`;
}

// ------------------------------------------------------------------ browser workers

// cc rasterises a layer drawn under perspective at no more than ~5 default tiles across it. Larger
// tiles lift that cap so the tilted camera stays as sharp as the flat one.
const CHROME_ARGS = ['--default-tile-width=2560', '--default-tile-height=2560'];

async function openStage(browser, html) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: SCALE });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.error('[page]', m.text());
  });
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === 'https://stage.local/') {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
    }
    const avatar = url.match(/^https:\/\/opencred\.ai\/avatars\/([a-z0-9-]+)\.jpg$/);
    if (avatar) {
      const p = path.join(WEB_DIR, 'public', 'avatars', `${avatar[1]}.jpg`);
      if (fs.existsSync(p)) return route.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(p) });
    }
    if (url.startsWith('data:')) return route.continue();
    return route.abort();
  });
  await page.goto('https://stage.local/', { waitUntil: 'load' });
  const info = await page.evaluate(() => window.__ready());
  const cdp = await context.newCDPSession(page);
  // A fresh CDP session captures at its own device metrics (1x) unless told otherwise.
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: SCALE, mobile: false });
  return { context, page, cdp, info };
}

async function renderAt(stage, t, frameIndex) {
  const res = await stage.page.evaluate((tt) => window.__seek(tt), t);
  // Real pointer moves give the extension UI its real :hover states.
  const m = res.mouse ?? { x: 1, y: 1 };
  const jitter = (frameIndex % 2) * 0.002;
  await stage.page.mouse.move(m.x + jitter, m.y);
  const shot = await stage.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
  return Buffer.from(shot.data, 'base64');
}

async function renderStills(html, times) {
  const browser = await chromium.launch({ headless: true, args: CHROME_ARGS });
  try {
    const stage = await openStage(browser, html);
    for (const t of times) {
      const png = await renderAt(stage, t, Math.round(t * FPS));
      const file = path.join(WORK, `still_${t.toFixed(2).padStart(6, '0')}.png`);
      // Same downsample as the film, so a still shows exactly what a frame will look like.
      const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'png_pipe', '-i', '-', '-vf', 'scale=1920:1080:flags=lanczos+accurate_rnd+full_chroma_int', file], { input: png });
      if (r.status !== 0) throw new Error(`ffmpeg still ${file} failed`);
      log('still', file);
    }
    fs.writeFileSync(path.join(WORK, 'measure.json'), JSON.stringify(await stage.page.evaluate(() => window.__M), null, 1));
  } finally {
    await browser.close();
  }
}

// ------------------------------------------------------------------ frame pipeline
//
// Every capture is decoded and downsampled exactly once (ffmpeg: PNG → 1080p RGB), the shutter
// samples of each frame are averaged here, and the mean is written to an FFV1 segment. Frames are
// handed out in short chunks, heaviest first, so the long motion-blurred stretches spread across
// all workers.

const FRAME_BYTES = 1920 * 1080 * 3;
const CHUNK = 24;

function ffmpegProc(argv, label) {
  const ff = spawn('ffmpeg', argv, { stdio: ['pipe', 'pipe', 'inherit'] });
  const done = new Promise((resolve, reject) => ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${label} exited ${code}`)))));
  const write = (buf) => (ff.stdin.write(buf) ? Promise.resolve() : new Promise((r) => ff.stdin.once('drain', r)));
  return { ff, done, write };
}

/** PNG captures in, downsampled 1080p RGB frames out, in order. */
function frameDecoder() {
  const p = ffmpegProc([
    '-hide_banner', '-loglevel', 'error', '-threads', '1', '-probesize', '32', '-analyzeduration', '0',
    '-f', 'image2pipe', '-c:v', 'png', '-i', '-',
    '-vf', 'scale=1920:1080:flags=lanczos+accurate_rnd+full_chroma_int',
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-',
  ], 'decoder');
  const ready = [];
  const waiting = [];
  let parts = [];
  let bytes = 0;
  p.ff.stdout.on('data', (chunk) => {
    parts.push(chunk);
    bytes += chunk.length;
    while (bytes >= FRAME_BYTES) {
      const all = parts.length === 1 ? parts[0] : Buffer.concat(parts, bytes);
      const frame = Buffer.from(all.subarray(0, FRAME_BYTES));
      const rest = all.subarray(FRAME_BYTES);
      parts = rest.length ? [rest] : [];
      bytes = rest.length;
      if (waiting.length) waiting.shift().resolve(frame);
      else ready.push(frame);
    }
  });
  p.done.then(
    () => waiting.splice(0).forEach((w) => w.reject(new Error('decoder ended early'))),
    (e) => waiting.splice(0).forEach((w) => w.reject(e)),
  );
  const next = () => (ready.length ? Promise.resolve(ready.shift()) : new Promise((resolve, reject) => waiting.push({ resolve, reject })));
  return { ...p, next };
}

function segmentEncoder(file) {
  return ffmpegProc([
    '-hide_banner', '-loglevel', 'error', '-y', '-threads', '2',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1920x1080', '-framerate', String(FPS), '-i', '-',
    '-c:v', 'ffv1', '-level', '3', '-slices', '4', '-pix_fmt', 'bgr0', file,
  ], file);
}

/**
 * Weighted mean of a frame's shutter samples. The weights follow a triangle across the shutter:
 * an even (box) average draws hard start and end edges on thin text strokes, which reads as two
 * copies; the triangle fades them out, like a shutter that opens and closes gradually.
 */
const acc = new Float32Array(FRAME_BYTES);
function meanFrame(frames) {
  const n = frames.length;
  if (n === 1) return frames[0];
  const w = Array.from({ length: n }, (_, k) => 1 - Math.abs(((k + 0.5) / n) * 2 - 1));
  const sum = w.reduce((a, b) => a + b, 0);
  acc.fill(0);
  for (let k = 0; k < n; k++) {
    const f = frames[k];
    const wk = w[k] / sum;
    for (let i = 0; i < FRAME_BYTES; i++) acc[i] += f[i] * wk;
  }
  const out = Buffer.allocUnsafe(FRAME_BYTES);
  for (let i = 0; i < FRAME_BYTES; i++) out[i] = Math.min(255, Math.round(acc[i]));
  return out;
}

async function renderChunk(stage, first, last, file, progress) {
  const dec = frameDecoder();
  // written under a temporary name so an interrupted run never leaves a segment --reuse would trust
  const part = file.replace(/\.mkv$/, '.part.mkv');
  const enc = segmentEncoder(part);
  const counts = [];
  const countWaiters = [];
  const pushCount = (n) => (countWaiters.length ? countWaiters.shift()(n) : counts.push(n));
  const nextCount = () => (counts.length ? Promise.resolve(counts.shift()) : new Promise((r) => countWaiters.push(r)));
  // Consumer: average each frame's samples as they leave the decoder (never blocks the captures).
  const consumer = (async () => {
    for (let i = first; i <= last; i++) {
      const n = await nextCount();
      const frames = [];
      for (let k = 0; k < n; k++) frames.push(await dec.next());
      await enc.write(meanFrame(frames));
    }
    enc.ff.stdin.end();
  })();
  try {
    for (let i = first; i <= last; i++) {
      const t = i / FPS;
      // Every sample is captured at full scale: capturing fast frames at 1x saves half the render
      // time, but the frames where the capture scale switches visibly pop in sharpness.
      const times = MB > 1 ? await stage.page.evaluate(([tt, s, m]) => window.__subTimes(tt, s, m), [t, SHUTTER, MB]) : [t];
      for (const st of times) await dec.write(await renderAt(stage, st, i));
      pushCount(times.length);
      progress(times.length);
    }
  } finally {
    dec.ff.stdin.end();
  }
  await Promise.all([consumer, dec.done, enc.done]);
  fs.renameSync(part, file);
}

async function renderWorker(html, queue, chunks, segments, progress) {
  const browser = await chromium.launch({ headless: true, args: CHROME_ARGS });
  try {
    const stage = await openStage(browser, html);
    while (queue.length) {
      const c = queue.shift();
      await renderChunk(stage, chunks[c][0], chunks[c][1], segments[c], progress);
    }
  } finally {
    await browser.close();
  }
}

// ------------------------------------------------------------------ audio

async function getCues(html) {
  const browser = await chromium.launch({ headless: true, args: CHROME_ARGS });
  try {
    const stage = await openStage(browser, html);
    const cues = await stage.page.evaluate(() => window.__cues());
    // shutter samples per frame, to schedule the heaviest chunks first
    const frames = Math.round(cues.duration * FPS);
    cues.samples = await stage.page.evaluate(
      ([n, fps, s, m]) => Array.from({ length: n }, (_, i) => (m <= 1 ? 1 : window.__subTimes(i / fps, s, m).length)),
      [frames, FPS, SHUTTER, MB],
    );
    return cues;
  } finally {
    await browser.close();
  }
}

function buildSoundtrack(cues, duration) {
  const cueFile = path.join(WORK, 'cues.json');
  fs.writeFileSync(cueFile, JSON.stringify(cues, null, 1));
  const raw = path.join(WORK, 'soundtrack-raw.wav');
  run('python3', [path.join(DEMO_DIR, 'soundtrack.py'), cueFile, raw]);
  // Two-pass EBU R128 normalisation to -15 LUFS integrated, -1.5 dBTP.
  const target = 'I=-15:TP=-1.5:LRA=9';
  const pass1 = run('ffmpeg', ['-hide_banner', '-nostats', '-i', raw, '-af', `loudnorm=${target}:print_format=json`, '-f', 'null', '-'], { capture: true });
  const json = JSON.parse(pass1.stderr.slice(pass1.stderr.lastIndexOf('{'), pass1.stderr.lastIndexOf('}') + 1));
  const final = path.join(WORK, 'soundtrack.wav');
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', raw,
    '-af', `loudnorm=${target}:measured_I=${json.input_i}:measured_TP=${json.input_tp}:measured_LRA=${json.input_lra}:measured_thresh=${json.input_thresh}:offset=${json.target_offset}:linear=true,aresample=48000`,
    '-t', String(duration), '-ar', '48000', '-c:a', 'pcm_s24le', final,
  ]);
  return final;
}

// ------------------------------------------------------------------ main

async function main() {
  const t0 = Date.now();
  const html = stageHtml();
  fs.writeFileSync(path.join(WORK, 'stage.html'), html);

  if (args.stills) {
    const times = String(args.stills).split(',').map(Number);
    await renderStills(html, times);
    return;
  }

  const cues = await getCues(html);
  const duration = cues.duration;
  if (args['audio-only']) {
    const audio = buildSoundtrack(cues, duration);
    log(`wrote ${audio}`);
    return;
  }
  let [ra, rb] = [0, duration];
  if (args.range) [ra, rb] = String(args.range).split(':').map(Number);
  const firstFrame = Math.round(ra * FPS);
  const lastFrame = Math.round(rb * FPS) - 1;
  const total = lastFrame - firstFrame + 1;
  log(`rendering ${total} frames (${(total / FPS).toFixed(2)} s) with ${WORKERS} workers at ${SCALE}x → ${WORK}`);

  let doneFrames = 0;
  let shots = 0;
  let lastLog = Date.now();
  const progress = (n = 1) => {
    doneFrames++;
    shots += n;
    if (Date.now() - lastLog > 10000) {
      lastLog = Date.now();
      const rate = doneFrames / ((Date.now() - t0) / 1000);
      const srate = shots / ((Date.now() - t0) / 1000);
      log(`${doneFrames}/${total} frames, ${shots} captures (${srate.toFixed(1)}/s), ${rate.toFixed(1)} fps`);
    }
  };
  const chunks = [];
  for (let a = firstFrame; a <= lastFrame; a += CHUNK) chunks.push([a, Math.min(lastFrame, a + CHUNK - 1)]);
  const segments = chunks.map((_, c) => path.join(WORK, `seg_${String(c).padStart(3, '0')}.mkv`));
  const shotsIn = (c) => {
    let sum = 0;
    for (let i = chunks[c][0]; i <= chunks[c][1]; i++) sum += cues.samples[i] ?? 1;
    return sum;
  };
  const reuse = Boolean(args.reuse);
  const queue = chunks
    .map((_, c) => c)
    .filter((c) => !(reuse && fs.existsSync(segments[c])))
    .sort((a, b) => shotsIn(b) - shotsIn(a));
  if (reuse) log(`reusing ${chunks.length - queue.length} of ${chunks.length} chunks`);
  const totalShots = queue.reduce((s, c) => s + shotsIn(c), 0);
  log(`${totalShots} captures planned (${(totalShots / total).toFixed(2)} per frame), ${queue.length} of ${chunks.length} chunks`);
  const jobs = [];
  for (let w = 0; w < Math.min(WORKERS, chunks.length); w++) jobs.push(renderWorker(html, queue, chunks, segments, progress));
  const audioJob = (async () => buildSoundtrack(cues, duration))();
  await Promise.all(jobs);
  const audio = await audioJob;
  log(`frames done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

  const list = path.join(WORK, 'segments.txt');
  fs.writeFileSync(list, segments.map((s) => `file '${s}'`).join('\n'));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const audioArgs = args.range ? ['-ss', String(ra), '-t', String(rb - ra), '-i', audio] : ['-i', audio];
  // A keyframe every 2 s while things move, and none once the end card has landed: a keyframe
  // re-quantises the still dithered sky, and it visibly twinkles.
  const holdAt = cues.sections.endChord - ra;
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'concat', '-safe', '0', '-r', String(FPS), '-i', list,
    ...audioArgs,
    '-map', '0:v', '-map', '1:a',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '15', '-tune', 'animation',
    '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=-1,-1:colorprim=bt709:transfer=bt709:colormatrix=bt709',
    '-g', '900', '-force_key_frames', `expr:lt(t,${holdAt.toFixed(3)})*gte(t,n_forced*2)`, '-r', String(FPS),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart',
    '-shortest',
    OUT,
  ]);
  log(`wrote ${OUT} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
