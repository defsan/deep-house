// **A bird's travel, heard** (round review-birds, 11-11): bars 4 to 16 of a theme's first main, rendered
// through the master at the trim the app plays, at each step of one bird's walk, and metered: loudness, six bands,
// the centroid (brightness), the side's share (width), the crest. Numbers only, headless and muted; a scratch tool.
//
//   node tools/bird-travel-render.ts --site <built site> --port 7800 --pages 3 --out <file.jsonl> \
//        --names "Vibe - Pure Gold;tile Techno seed 1" [--step 0.1] [--birds ember,tide] [--jobs <file.json>]
//
// A row is appended as it lands, and a link already in the file is skipped, so a stopped run resumes.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { playwright, launchOptions, bodyOf, renice } from '@deep-house/engine/harness';
import { starts, linkOfStart } from './bird-travel.ts';
import { BIRDS, type Bird, type Spell } from '../src/spell.ts';
import { percentOf } from '../src/bird-percent.ts';

const METER = path.dirname(fileURLToPath(import.meta.resolve('@deep-house/engine/meter')));
const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };

/** Runs in the page. */
const RENDER = async (job: { seed: string; theme: number; spell: string; t?: number; len?: number }) => {
  const meter = await import('/tools/meter.ts' as any);
  const d = (window as any).deepHouse;
  const cast = d.recipesFor({ masterSeed: job.seed, strategy: 'house-v2', search: `?spell=${job.spell}` });
  const track = d.planTheme(job.seed, job.theme, { masterSeed: job.seed, preset: 'auto', strategy: 'house-v2', spell: cast.spell, recipe: cast.track });
  const sr = 48000;
  const program = d.programOf(track);
  const trimDb = track.trimDb ?? 0;
  const bs = track.barSeconds;
  const secs = ((track.arrangement && track.arrangement.sections) || []) as any[];
  const main = secs.find((s) => /main|drop|peak/.test(s.kind));
  let t0: number, t1: number, kind: string;
  // (a job's own window: `t` seconds in, `len` long)
  if (typeof job.t === 'number') { t0 = job.t; t1 = Math.min(program.duration, job.t + (job.len ?? 12)); kind = `t=${job.t}`; }
  else if (main) {
    // bars 4 to 16 of the main (its first four left out: an entry's impact and fill), all of a shorter one
    const bars = Math.min(main.bars, 16), skip = main.bars >= 8 ? 4 : 0;
    t0 = (main.startBar + skip) * bs; t1 = Math.min(program.duration, Math.max((main.startBar + bars) * bs, t0 + 16));
    kind = `${main.kind}@${main.startBar}+${main.bars}`;
  } else { t0 = program.duration * 0.3; t1 = Math.min(program.duration, t0 + 40); kind = 'none'; }
  const cut = { ...program, trimDb, themeGain: Math.pow(10, trimDb / 20), duration: t1 + 0.05, events: program.events.filter((e: any) => e.t < t1) };
  const buf = await d.renderProgram(cut, { sampleRate: sr });
  const a = Math.floor(t0 * sr), b = Math.min(buf.length, Math.floor(t1 * sr));
  const L = buf.getChannelData(0).slice(a, b), R = buf.getChannelData(1).slice(a, b);
  const n = L.length;
  // a radix-2 FFT, 8192 points, Hann, hop 4096: the mean power spectrum of the mid and of the side
  const N = 8192, half = N / 2;
  const cosT = new Float64Array(half), sinT = new Float64Array(half);
  for (let i = 0; i < half; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / N); sinT[i] = Math.sin((2 * Math.PI * i) / N); }
  const rev = new Uint32Array(N); { let bits = Math.log2(N); for (let i = 0; i < N; i++) { let r = 0; for (let k = 0; k < bits; k++) r |= ((i >> k) & 1) << (bits - 1 - k); rev[i] = r; } }
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const re = new Float64Array(N), im = new Float64Array(N);
  const fft = () => { for (let size = 2; size <= N; size *= 2) { const h = size / 2, step = N / size; for (let i = 0; i < N; i += size) for (let j = 0; j < h; j++) { const c = cosT[j * step], s = -sinT[j * step]; const xr = re[i + j + h] * c - im[i + j + h] * s, xi = re[i + j + h] * s + im[i + j + h] * c; re[i + j + h] = re[i + j] - xr; im[i + j + h] = im[i + j] - xi; re[i + j] += xr; im[i + j] += xi; } } };
  const pm = new Float64Array(half), ps = new Float64Array(half);
  let frames = 0;
  for (let p = 0; p + N <= n; p += N / 2) {
    for (const side of [false, true]) {
      for (let i = 0; i < N; i++) { const x = side ? (L[p + i] - R[p + i]) / 2 : (L[p + i] + R[p + i]) / 2; re[rev[i]] = x * win[i]; im[rev[i]] = 0; }
      fft();
      const acc = side ? ps : pm;
      for (let k = 0; k < half; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
    }
    frames++;
  }
  const hz = (k: number) => (k * sr) / N;
  const EDGES = [20, 60, 150, 500, 2000, 6000, 20000];
  const NAMES = ['sub', 'low', 'lowMid', 'mid', 'presence', 'air'];
  const bands: Record<string, number> = {}, widthBands: Record<string, number> = {};
  let tot = 0, totS = 0, cen = 0;
  for (let k = 1; k < half; k++) { const f = hz(k); if (f < 20 || f > 20000) continue; const p = pm[k] + ps[k]; tot += p; totS += ps[k]; cen += p * f; }
  const norm = 1 / Math.max(1, frames);
  NAMES.forEach((name, i) => { let p = 0, s = 0; for (let k = 1; k < half; k++) { const f = hz(k); if (f >= EDGES[i] && f < EDGES[i + 1]) { p += pm[k] + ps[k]; s += ps[k]; } } bands[name] = +(10 * Math.log10(p * norm + 1e-30)).toFixed(2); widthBands[name] = +(10 * Math.log10((s + 1e-30) / (p + 1e-30))).toFixed(2); });
  const third: number[] = [];
  for (let c = 25; c < 20000; c *= Math.pow(2, 1 / 3)) { const lo = c / Math.pow(2, 1 / 6), hi = c * Math.pow(2, 1 / 6); let p = 0; for (let k = 1; k < half; k++) { const f = hz(k); if (f >= lo && f < hi) p += pm[k] + ps[k]; } third.push(+(10 * Math.log10(p * norm + 1e-30)).toFixed(1)); }
  let peak = 0, sq = 0; for (let i = 0; i < n; i++) { const x = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (x > peak) peak = x; sq += (L[i] * L[i] + R[i] * R[i]) / 2; }
  const rms = 10 * Math.log10(sq / Math.max(1, n) + 1e-30);
  const lufs = meter.integratedLoudness([L, R], sr);
  const by: Record<string, number> = {}; for (const e of cut.events) if (e.t >= t0) by[e.layer] = (by[e.layer] ?? 0) + 1;
  return {
    bpm: track.bpm, trimDb: +trimDb.toFixed(3), window: [+t0.toFixed(2), +t1.toFixed(2)], section: kind, events: by,
    lufs: +lufs.toFixed(2), rms: +rms.toFixed(2), peak: +(20 * Math.log10(peak + 1e-30)).toFixed(2), crest: +(20 * Math.log10(peak + 1e-30) - rms).toFixed(2),
    bands, centroid: Math.round(cen / Math.max(tot, 1e-30)), width: +(10 * Math.log10((totS + 1e-30) / (tot + 1e-30))).toFixed(2), widthBands, third,
  };
};

async function main() {
  const site = path.resolve(arg('site')!), port = +arg('port', '7800')!, pages = +arg('pages', '3')!;
  const out = path.resolve(arg('out')!);
  const step = +arg('step', '0.1')!;
  const names = (arg('names') ?? '').split(/\s*;\s*/);
  const birds = (arg('birds') ? arg('birds')!.split(',') : [...BIRDS]) as Bird[];
  const S = starts().filter((s) => names.includes(s.name));
  const done = new Set<string>(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).key) : []);
  type Job = { key: string; name: string; bird: Bird; v: number; pct: number; link: string; seed: string; theme: number; spell: string; t?: number; len?: number };
  const J: Job[] = [];
  for (const s of S) for (const b of birds) for (let i = 0; i <= Math.round(1 / step); i++) {
    const v = +(i * step).toFixed(2);
    const link = linkOfStart(s, { ...s.spell, [b]: v } as Spell);
    const key = `${s.name}|${b}|${v}`;
    if (done.has(key)) continue;
    J.push({ key, name: s.name, bird: b, v, pct: Math.round(percentOf(b, v)), link, seed: s.seed, theme: Math.max(0, (s.theme ?? 1) - 1), spell: new URLSearchParams(link).get('spell')! });
  }
  // or the jobs as a file: [{ name, bird, v }] of starts by name, any value
  if (arg('jobs')) {
    const all = starts();
    for (const q of JSON.parse(fs.readFileSync(arg('jobs')!, 'utf8')) as Array<{ name: string; bird: Bird; v: number; t?: number; len?: number }>) {
      const s = all.find((x) => x.name === q.name); if (!s) continue;
      const link = linkOfStart(s, { ...s.spell, [q.bird]: q.v } as Spell);
      const key = `${s.name}|${q.bird}|${q.v}${q.t != null ? `|t${q.t}` : ''}`;
      if (done.has(key) || J.some((j) => j.key === key)) continue;
      J.push({ key, name: s.name, bird: q.bird, v: q.v, pct: Math.round(percentOf(q.bird, q.v)), link, seed: s.seed, theme: Math.max(0, (s.theme ?? 1) - 1), spell: new URLSearchParams(link).get('spell')!, ...(q.t != null ? { t: q.t, len: q.len } : {}) });
    }
  }
  console.log(`${J.length} renders`);
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url!, `http://127.0.0.1:${port}`).pathname);
    const file = name.startsWith('/tools/') ? path.join(METER, name.slice(7)) : path.join(site, name === '/' ? '/index.html' : name);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html' : /\.(m?js|ts)$/.test(file) ? 'text/javascript' : file.endsWith('.json') ? 'application/json' : file.endsWith('.css') ? 'text/css' : file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' });
    res.end(bodyOf(file));
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', () => r()));
  const { pw } = await playwright();
  const opts = launchOptions('chromium');
  const browser = await pw.chromium.launch({ ...opts, args: [...(opts.args || []), '--disable-gpu', '--mute-audio'] });
  renice(browser);
  let next = 0;
  const stopAt = arg('until') ? new Date(arg('until')!).getTime() : Infinity;
  await Promise.all(Array.from({ length: Math.min(pages, J.length) }, async () => {
    let page: any = null, since = 0;
    for (;;) {
      const i = next++;
      if (i >= J.length || Date.now() > stopAt) break;
      if (!page || since >= 8) {
        if (page) await page.close();
        page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${port}/index.html?out=silent`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => (window as any).deepHouse, { timeout: 60000 });
        await page.evaluate(() => { (window as any).requestAnimationFrame = () => 0; });
        renice(browser);
        since = 0;
      }
      const j = J[i];
      const t = Date.now();
      try {
        const r = await page.evaluate(RENDER, { seed: j.seed, theme: j.theme, spell: j.spell, t: j.t, len: j.len });
        fs.appendFileSync(out, JSON.stringify({ ...j, ...r, ms: Date.now() - t }) + '\n');
        console.log(`${j.key}: ${r.lufs} LUFS, centroid ${r.centroid}, ${((Date.now() - t) / 1000).toFixed(0)} s`);
      } catch (e) {
        fs.appendFileSync(out, JSON.stringify({ ...j, error: String((e as Error).message || e).slice(0, 300) }) + '\n');
        console.log(`${j.key}: FAILED ${String((e as Error).message || e).slice(0, 200)}`);
        since = 99;
      }
      since++;
    }
    if (page) await page.close();
  }));
  await browser.close();
  server.close();
}
main();
