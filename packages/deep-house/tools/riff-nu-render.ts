// **The driven string riff against the rest, today and in each grammar** (round riff-nu, 11-24): a lab tool, in no gate.
//
// Renders a window of each job in headless Chromium, muted (`--mute-audio`, `?out=silent`), the way the page plays it:
// the mix, the riff alone and everything but the riff, for today and each grammar asked (`globalThis.__riffNuLab` in the
// page, so one build renders them all: src/riff-phrase.ts). Reads the riff's loudness (integrated, K-weighted) against
// today's and against the rest, and checks that the rest is the same as today's (only the riff's notes may differ).
// With `--wav <dir>` it writes each mix and each riff alone as 16-bit WAV, as rendered (no matching).
//
//   node tools/riff-nu-render.ts --site <built site> [--port 7511] --jobs <json> --out <json> [--wav <dir>]
//   node tools/riff-nu-render.ts --site <built site> [--port 7511] --jobs <json> --as-built
//        what the site plays by itself (no lab switch): the grammar each job's theme draws and its riff's note count
//
// `--jobs`: [{ "name", "link", "from", "bars", "options": ["strokes", "chug", ...] }] (bars of the theme, from bar `from`).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { playwright, launchOptions, bodyOf, renice } from '@deep-house/engine/harness';
import { integratedLoudness } from '@deep-house/engine/meter';

const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const RATE = 48000;
type Job = { name: string; link: string; from: number; bars: number; options: string[] };

/** Runs in the page: the theme planned as the page plays it under a grammar, the window rendered whole, the riff alone and the rest. */
const RENDER = async (job: { link: string; from: number; bars: number; option: string }) => {
  const W = window as any, D = W.deepHouse;
  const search = `?${job.link}`, q = new URLSearchParams(job.link);
  const seed = q.get('seed')!, theme = Math.max(0, Number(q.get('theme') || 1) - 1);
  if (job.option !== 'built') W.__riffNuLab = job.option;
  const cast = D.recipesFor({ masterSeed: seed, strategy: 'house-v2', search });
  const track = D.planTheme(seed, theme, { preset: 'auto', strategy: 'house-v2', search, spell: cast.spell, recipe: cast.track });
  delete W.__riffNuLab;
  const program = D.programOf(track);
  const isRiff = (e: any) => typeof e.voice === 'string' && /^riff(Amp|Buzz)/.test(e.voice);
  const notes = track.events.filter(isRiff).length;
  const bs = track.barSeconds, pre = Math.min(2, job.from), t0 = (job.from - pre) * bs, t1 = Math.min((job.from + job.bars) * bs, program.duration);
  const whole = D.sliceProgram(program, { from: t0, to: t1, tail: t1 >= program.duration - 1e-6 ? 0 : 0.01 });
  const inWin = program.events.filter((e: any) => isRiff(e) && e.t >= job.from * bs && e.t < (job.from + job.bars) * bs).length;
  const out: Record<string, string[]> = {};
  for (const what of ['mix', 'riff', 'rest']) {
    const p = what === 'mix' ? whole : { ...whole, events: whole.events.filter((e: any) => isRiff(e) === (what === 'riff')).map((e: any, i: number) => ({ ...e, i })) };
    const buf = await D.renderProgram(p, { sampleRate: 48000 });
    const a = Math.round(pre * bs * 48000), b = Math.min(buf.length, a + Math.round(job.bars * bs * 48000));
    const L = buf.getChannelData(0).slice(a, b), R = buf.getChannelData(1).slice(a, b);
    const f32 = new Float32Array(L.length * 2);
    for (let i = 0; i < L.length; i++) { f32[2 * i] = L[i]; f32[2 * i + 1] = R[i]; }
    const bytes = new Uint8Array(f32.buffer); const chunks: string[] = [];
    for (let o = 0; o < bytes.length; o += 1 << 20) { let s = ''; const end = Math.min(bytes.length, o + (1 << 20)); for (let i = o; i < end; i += 4096) s += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 4096))); chunks.push(btoa(s)); }
    out[what] = chunks;
  }
  return { bpm: track.bpm, barSeconds: bs, notes, inWin, riff: track.placeVoices?.riff ?? null, pcm: out };
};

const chansOf = (chunks: string[]) => {
  const buf = Buffer.concat(chunks.map((x) => Buffer.from(x, 'base64')));
  const f = new Float32Array(buf.buffer, buf.byteOffset, buf.length >> 2);
  const n = f.length >> 1, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1]; }
  return [L, R];
};
const peakDb = (ch: Float32Array[]) => { let m = 0; for (const c of ch) for (const x of c) m = Math.max(m, Math.abs(x)); return +(20 * Math.log10(m || 1e-9)).toFixed(1); };
function wav16(ch: Float32Array[]): Buffer {
  const n = ch[0].length, pcm = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[k][i])) * 32767), 4 * i + 2 * k);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function main() {
  const site = path.resolve(arg('site')!), port = +arg('port', '7511')!, wavDir = arg('wav');
  const jobs: Job[] = JSON.parse(fs.readFileSync(path.resolve(arg('jobs')!), 'utf8'));
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url!, `http://127.0.0.1:${port}`).pathname);
    const file = path.join(site, name === '/' ? '/index.html' : name);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html' : /\.(m?js|ts)$/.test(file) ? 'text/javascript' : file.endsWith('.json') ? 'application/json' : file.endsWith('.css') ? 'text/css' : file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' });
    res.end(bodyOf(file));
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', () => r()));
  const { pw } = await playwright();
  const opts = launchOptions('chromium');
  const browser = await pw.chromium.launch({ ...opts, args: [...(opts.args || []), '--disable-gpu', '--mute-audio'] });
  renice(browser);
  const rows: any[] = [];
  let page: any = null, since = 0;
  if (process.argv.includes('--as-built')) {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/index.html?out=silent`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => (window as any).deepHouse, { timeout: 60000 });
    for (const j of jobs) {
      const r = await page.evaluate(({ link }: { link: string }) => {
        const D = (window as any).deepHouse, q = new URLSearchParams(link), seed = q.get('seed')!, search = `?${link}`;
        const cast = D.recipesFor({ masterSeed: seed, strategy: 'house-v2', search });
        const track = D.planTheme(seed, Math.max(0, Number(q.get('theme') || 1) - 1), { preset: 'auto', strategy: 'house-v2', search, spell: cast.spell, recipe: cast.track });
        return { riff: track.placeVoices?.riff ?? null, notes: track.events.filter((e: any) => /^riff(Amp|Buzz)/.test(e.voice)).length };
      }, { link: j.link });
      console.log(`${site} ${j.name}: grammar ${r.riff?.grammar ?? 'strokes'}, ${r.notes} riff notes, answers ${r.riff?.answers}`);
    }
    await browser.close(); server.close(); return;
  }
  for (const j of jobs) {
    const row: any = { ...j, options: {} };
    let today: any = null;
    for (const op of j.options) {
      if (!page || since >= 6) {
        if (page) await page.close();
        page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${port}/index.html?out=silent`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => (window as any).deepHouse, { timeout: 60000 });
        await page.evaluate(() => { (window as any).requestAnimationFrame = () => 0; });
        renice(browser); since = 0;
      }
      since++;
      try {
        const r = await page.evaluate(RENDER, { link: j.link, from: j.from, bars: j.bars, option: op });
        const ch: Record<string, Float32Array[]> = {};
        for (const k of Object.keys(r.pcm)) ch[k] = chansOf(r.pcm[k]);
        const x: any = { notes: r.notes, inWindow: r.inWin, grammar: r.riff?.grammar ?? 'strokes', rowDb: r.riff?.db };
        for (const k of Object.keys(ch)) x[`${k}Lufs`] = +integratedLoudness(ch[k], RATE).toFixed(2);
        x.riffPeakDb = peakDb(ch.riff); x.mixPeakDb = peakDb(ch.mix);
        x.riffOverRestDb = +(x.riffLufs - x.restLufs).toFixed(1);
        if (op === 'strokes') { today = { ch, x }; row.bpm = r.bpm; row.barSeconds = r.barSeconds; }
        else if (today) {
          x.riffVsTodayDb = +(x.riffLufs - today.x.riffLufs).toFixed(2);
          x.mixVsTodayDb = +(x.mixLufs - today.x.mixLufs).toFixed(2);
          const a = today.ch.rest, b = ch.rest, n = Math.min(a[0].length, b[0].length);
          let e = 0, s = 0; for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const d = a[k][i] - b[k][i]; e += d * d; s += a[k][i] * a[k][i]; }
          x.restDiffDb = e > 0 ? +(10 * Math.log10(e / s)).toFixed(1) : -Infinity;
        }
        if (wavDir) {
          fs.mkdirSync(wavDir, { recursive: true });
          const slug = j.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          fs.writeFileSync(path.join(wavDir, `${slug}-${op}-mix.wav`), wav16(ch.mix));
          fs.writeFileSync(path.join(wavDir, `${slug}-${op}-riff.wav`), wav16(ch.riff));
        }
        row.options[op] = x;
        console.log(`${j.name} [${op}]: ${JSON.stringify(x)}`);
      } catch (e) {
        console.log(`${j.name} [${op}]: FAILED ${String((e as Error).message || e).slice(0, 300)}`);
        row.options[op] = { error: String((e as Error).message || e) }; since = 99;
      }
    }
    rows.push(row);
  }
  await browser.close();
  server.close();
  const out = path.resolve(arg('out')!);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ note: 'tools/riff-nu-render.ts: the riff against today and the rest (round riff-nu)', site, rows }, null, 1) + '\n');
  console.log(`wrote ${out}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
