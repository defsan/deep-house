// snare-real (11-05), scratch: drum hits and short kit loops rendered by the engine alone (its source served as
// `ear-drums.ts` serves it), headless and silent (an OfflineAudioContext, Chromium muted), for the round's lab and
// its page. Every job is a list of hits at the level table's own gain; the rows are read from disk on every page
// load, so an edited row is heard on the next run.
//
//   node tools/snare-real-hits.ts <port> <out-dir> <jobs.json>
//
// jobs.json: [{ name, bpm?, seconds?, hits: [[t, voice, vel, p?], ...] } | { name, bpm, bars, loop: { kick, snare,
// hat, ghost? } }] — a loop names a voice per part over a two-bar break figure (see LOOP below).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { playwright, launchOptions, renice } from '../packages/engine/tools/harness.ts';

const ENGINE = path.join(new URL('..', import.meta.url).pathname, 'packages', 'engine');
const ROOTS: Record<string, string> = { '/src/': path.join(ENGINE, 'src'), '/tools/': path.join(ENGINE, 'tools'), '/sounds/': path.join(ENGINE, 'sounds'), '/spaces/': path.join(ENGINE, 'spaces') };
const [port, out, jobsFile] = [+process.argv[2], process.argv[3], process.argv[4]];
const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
fs.mkdirSync(out, { recursive: true });
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.ts': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url!, `http://127.0.0.1:${port}`).pathname);
  if (name === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>snare</title>'); return; }
  const root = Object.keys(ROOTS).find((r) => name.startsWith(r));
  const file = root ? path.join(ROOTS[root], name.slice(root.length)) : null;
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  let body = fs.readFileSync(file);
  if (file.endsWith('.ts')) body = Buffer.from(stripTypeScriptTypes(body.toString('utf8'), { mode: 'strip' }));
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(body);
});
await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));

// A two-bar break at the loop's tempo: [step, part, vel] — the kick on the one and late in the bar, the snare on two
// and four with a ghost before the four in the second bar, the hats in eighths.
const LOOP: Array<[number, string, number]> = [
  [0, 'kick', 0.95], [4, 'snare', 0.92], [10, 'kick', 0.85], [12, 'snare', 0.9],
  [16, 'kick', 0.95], [20, 'snare', 0.9], [23, 'ghost', 0.32], [26, 'kick', 0.8], [27, 'kick', 0.6], [28, 'snare', 0.95], [30, 'ghost', 0.28],
  ...Array.from({ length: 16 }, (_, i) => [i * 2, 'hat', i % 2 ? 0.55 : 0.75] as [number, string, number]),
];

const RENDER = async (job: any) => {
  const S = `http://127.0.0.1:${location.port}/`;
  const [G, MA, VO, SC, PL, SE, FX, ME] = await Promise.all([
    import(`${S}src/graph.ts`), import(`${S}src/master.ts`), import(`${S}src/voices/index.ts`), import(`${S}src/schedule.ts`),
    import(`${S}src/scheduler.ts`), import(`${S}src/settings.ts`), import(`${S}tools/fixture.ts`), import(`${S}tools/meter.ts`),
  ]);
  const settings = SE.resolveSettings({ base: FX.table });
  const bpm = job.bpm ?? 100;
  const beat = 60 / bpm, step = beat / 4;
  let hits: Array<[number, string, number, any]> = job.hits ?? [];
  if (job.loop) {
    hits = [];
    for (let b = 0; b < (job.bars ?? 4); b += 2) for (const [s, part, vel] of LOOP) {
      const voice = job.loop[part]; if (!voice) continue;
      hits.push([(b * 16 + s) * step, voice, vel, part === 'ghost' ? { hit: 'ghost' } : {}]);
    }
  }
  const dur = job.seconds ?? (hits.reduce((m, h) => Math.max(m, h[0]), 0) + 1.5);
  const gain = (v: string) => Math.pow(10, (settings.levels as any)[VO.VOICE_LEVEL[v]] / 20);
  const events = hits.sort((a, b) => a[0] - b[0]).map(([t, voice, vel, p], i) => ({
    i, voice, layer: VO.BY_NAME[voice].layer, bus: VO.VOICE_BUS[voice], level: VO.VOICE_LEVEL[voice], bar: Math.floor(t / (beat * 4)), step: 0,
    t, onset: t, lead: 0, duck: false, gap: null, p: { ...(p || {}), vel, gain: gain(voice) },
  }));
  const levels: Record<string, number> = {};
  for (const e of events) levels[e.level] = (settings.levels as any)[e.level];
  const program = { seed: 'snare', index: null, preset: 'audition', bpm, beat, barSeconds: beat * 4, trimDb: 0, themeGain: 1, seam: null, blendBars: null, filterMove: null,
    routing: {}, levels, events, automation: [], duckShape: [], duck: [], development: [], bars: Math.ceil(dur / (beat * 4)), duration: dur, settings };
  const rate = job.rate ?? 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * rate), rate);
  await MA.prepareLimiter(ctx, settings);
  const graph = G.makeV1Graph(ctx, settings, { bpm, trimDb: 0 });
  graph.out.connect(ctx.destination);
  await VO.prepareVoices(ctx, settings, events, { all: true });
  PL.scheduleAutomation(graph, program, 0);
  for (const s of SC.schedule(program, SC.offsetGrid(0)).events) PL.fireEvent(ctx, graph, program, s.pe, s.at);
  const buf = await ctx.startRendering();
  graph.dispose();
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const f = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
  const bytes = new Uint8Array(f.buffer); const chunks: string[] = [];
  for (let o = 0; o < bytes.length; o += 1 << 20) { let s2 = ''; const end = Math.min(bytes.length, o + (1 << 20)); for (let i = o; i < end; i += 4096) s2 += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 4096))); chunks.push(btoa(s2)); }
  return { chunks, rate, lufs: ME.integratedLoudness([L, R], rate), hits: events.length };
};

function wav(buf: Buffer, rate: number) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + buf.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(buf.length, 40);
  return Buffer.concat([h, buf]);
}

const { pw } = await playwright();
const browser = await pw.chromium.launch(launchOptions('chromium'));
renice(browser);
try {
  for (const job of jobs) {
    const page = await browser.newPage();
    page.on('pageerror', (e: Error) => console.log('page error', e.message));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    const r = await page.evaluate(RENDER, job);
    fs.writeFileSync(path.join(out, `${job.name}.wav`), wav(Buffer.concat(r.chunks.map((c: string) => Buffer.from(c, 'base64'))), r.rate));
    console.log(job.name, `${r.hits} hits`, `${r.lufs} LUFS`);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
