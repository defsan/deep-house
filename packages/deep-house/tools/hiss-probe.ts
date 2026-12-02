// Review iphone-hiss (11-23): does anything build up while a playlist plays on, track after track? The owner's
// report: on the iPhone, after two or three tracks of a playlist, a light high hiss that slowly grows; a restart of
// the app clears it. This plays a featured playlist on a built site, silent (`?out=silent`, the browser muted), for
// `--minutes`, and reads once a second:
//
// - **the level at the mix's last node** (an analyser on `control.mix.out`): the whole band, and the power above
//   8 kHz and above 12 kHz, each as the mean and the quietest reading of that second (a tenth of a second apart);
// - **what is alive**: the audio nodes made and not yet collected, the worklet nodes among them, the nodes the
//   engine holds after their cut, the page's heap where the browser says it;
// - **the browser's processes**: CPU and resident memory of each process this run started (`ps`), every 5 s, and
//   the busiest thread of each that is not its first (`ps -M`): in WebKit's content process that is the thread the
//   graph renders on;
// - **where the render's time goes** (`--sample-at 170,355,...`, WebKit): at each of those seconds the content
//   process is sampled for four seconds (`sample`), and the samples under the render call are counted, with the
//   share of them inside `BaseAudioContext::updateTailProcessingNodes`: WebKit's walk, after every render quantum,
//   of the nodes it still holds as ringing out.
//
// It writes one JSON a run (`--out`), and prints a table by track: the high band's floor (the 10th percentile of the
// second's quietest readings), its median, and the counts at the track's end. `--compare a.json b.json` lays two
// runs' tracks side by side by the record's own second, which is how a track heard fourth is held against the same
// track heard first.
//
//   node tools/hiss-probe.ts <port> --site <built site> [--minutes 30] [--engine chromium|webkit] [--query in=vibe] --out run.json
//   node tools/hiss-probe.ts --compare long.json fresh.json

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { playwright, launchOptions, renice } from '../../engine/tools/harness.ts';
import { serveSite } from './imprint/render.ts';

const argv = process.argv.slice(2);
const take = (k: string, d: string) => { const i = argv.indexOf(`--${k}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };

interface Reading { t: number; ctx: number; rec: string; at: number; tot: number; hf8: number; hf8min: number; hf12: number; hf12min: number; totMin: number;
  live: number; worklets: number; workletsMade: number; held: number; heap: number; made: number; shapers: number; rate: number; state: string }
interface Run { engine: string; site: string; query: string; readings: Reading[]; procs: Array<{ t: number; pid: number; cpu: number; rssMb: number; name: string; thread?: number }>;
  samples: Array<{ t: number; rec: string; render: number; tail: number; shapers: number }>; notes: string[] }

const db = (p: number) => 10 * Math.log10(p + 1e-20);
const pct = (xs: number[], q: number) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };

function tracksOf(run: Run): Array<{ rec: string; rows: Reading[] }> {
  const out: Array<{ rec: string; rows: Reading[] }> = [];
  for (const r of run.readings) {
    if (!r.rec || r.at < 0) continue;
    const last = out[out.length - 1];
    if (last && last.rec === r.rec) last.rows.push(r); else out.push({ rec: r.rec, rows: [r] });
  }
  return out;
}

function table(run: Run): void {
  console.log(`\n${run.engine}  ${run.site}  ${run.query}`);
  const content = (() => { const by = new Map<number, number>(); for (const p of run.procs) by.set(p.pid, (by.get(p.pid) ?? 0) + p.cpu); return [...by].sort((a, b) => b[1] - a[1])[0]?.[0]; })();
  console.log('track  record                seconds  hf8 floor  hf8 median  hf12 floor  total median  live nodes  worklets (made)  shapers made  process CPU %  its busiest thread %  RSS MB  ctx s');
  tracksOf(run).forEach((t, i) => {
    const end = t.rows[t.rows.length - 1];
    const f = (x: number) => x.toFixed(1).padStart(7);
    const ps = run.procs.filter((p) => p.pid === content && p.t >= t.rows[0].t && p.t <= end.t);
    const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
    console.log(`${String(i + 1).padStart(3)}    ${t.rec.padEnd(20)} ${String(t.rows.length).padStart(6)}   ${f(pct(t.rows.map((r) => r.hf8min), 0.1))}    ${f(pct(t.rows.map((r) => r.hf8), 0.5))}     ${f(pct(t.rows.map((r) => r.hf12min), 0.1))}      ${f(pct(t.rows.map((r) => r.tot), 0.5))}     ${String(end.live).padStart(6)}     ${end.worklets} (${end.workletsMade})        ${String(end.shapers ?? -1).padStart(8)}      ${f(mean(ps.map((p) => p.cpu)))}        ${f(mean(ps.map((p) => p.thread ?? NaN)))}        ${f(ps.length ? ps[ps.length - 1].rssMb : NaN)}  ${end.ctx.toFixed(0)}`);
  });
  const byPid = new Map<number, typeof run.procs>();
  for (const p of run.procs) { if (!byPid.has(p.pid)) byPid.set(p.pid, []); byPid.get(p.pid)!.push(p); }
  for (const [pid, rows] of byPid) {
    const q = Math.max(1, Math.floor(rows.length / 4));
    const part = (k: number) => rows.slice(k * q, k === 3 ? rows.length : (k + 1) * q);
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
    console.log(`  pid ${pid} ${rows[0].name}: CPU % by quarter of the run ${[0, 1, 2, 3].map((k) => mean(part(k).map((r) => r.cpu)).toFixed(1)).join(' / ')}; RSS MB ${[0, 1, 2, 3].map((k) => mean(part(k).map((r) => r.rssMb)).toFixed(0)).join(' / ')}`);
  }
  for (const x of run.samples ?? []) console.log(`  sampled at ${x.t.toFixed(0)} s (${x.rec}, ${x.shapers} shapers made): ${x.render} samples under the render, ${x.tail} of them in updateTailProcessingNodes (${x.render ? (100 * x.tail / x.render).toFixed(0) : '-'} %)`);
  for (const n of run.notes) console.log(`  note: ${n}`);
}

const cmp = argv.indexOf('--compare');
if (cmp >= 0) {
  const [a, b] = [argv[cmp + 1], argv[cmp + 2]].map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as Run);
  table(a); table(b);
  console.log('\nthe same record in both runs, second by second of the record (a minus b, dB): the median and the 10th/90th percentile of the difference');
  const tb = tracksOf(b);
  tracksOf(a).forEach((t, i) => {
    const other = tb.find((x) => x.rec === t.rec);
    if (!other) return;
    const at = new Map(other.rows.map((r) => [Math.round(r.at), r]));
    const d8: number[] = [], d12: number[] = [], dt: number[] = [], f8: number[] = [];
    for (const r of t.rows) {
      const o = at.get(Math.round(r.at));
      if (!o) continue;
      d8.push(r.hf8 - o.hf8); d12.push(r.hf12 - o.hf12); dt.push(r.tot - o.tot); f8.push(r.hf8min - o.hf8min);
    }
    const s = (xs: number[]) => `${pct(xs, 0.5).toFixed(2)} (${pct(xs, 0.1).toFixed(1)}..${pct(xs, 0.9).toFixed(1)})`;
    console.log(`  a's track ${i + 1} ${t.rec}: ${d8.length} s matched; total ${s(dt)}; above 8 kHz ${s(d8)}; its quietest tenth ${s(f8)}; above 12 kHz ${s(d12)}`);
  });
  process.exit(0);
}

const SITE = take('site', '');
const MINUTES = +take('minutes', '30');
const ENGINE = take('engine', 'chromium');
const QUERY = take('query', '');
const OUT = take('out', '');
const SAMPLE_AT = take('sample-at', '').split(',').filter(Boolean).map(Number);
take('nice', '18');
const port = +argv[0];
if (!SITE || !port || !OUT) throw new Error('usage: node tools/hiss-probe.ts <port> --site <dir> --out run.json [--minutes 30] [--engine chromium|webkit] [--query in=vibe]');

const COUNTER = `
(() => {
  const c = window.__hiss = { made: 0, live: 0, worklets: 0, workletsMade: 0, shapers: 0, readings: [] };
  const alive = new Set(); let next = 0; const wl = new Set();
  const reg = new FinalizationRegistry((id) => { alive.delete(id); wl.delete(id); });
  const note = (node, worklet) => { const id = ++next; alive.add(id); if (worklet) { wl.add(id); c.workletsMade++; } reg.register(node, id); c.made++; };
  const P = BaseAudioContext.prototype;
  for (const name of Object.getOwnPropertyNames(P)) {
    if (!name.startsWith('create') || name === 'createBuffer' || name === 'createPeriodicWave') continue;
    const make = P[name];
    if (typeof make !== 'function') continue;
    P[name] = function (...a) { const n = make.apply(this, a); if (n instanceof AudioNode && !(this instanceof OfflineAudioContext)) { note(n, false); if (name === 'createWaveShaper') c.shapers++; } return n; };
  }
  const W = window.AudioWorkletNode;
  if (W) window.AudioWorkletNode = class extends W { constructor(...a) { super(...a); if (!(a[0] instanceof OfflineAudioContext)) note(this, true); } };
  let tapped = null, an = null, bins = null, sec = null, t0 = performance.now();
  const lin = (d) => Math.pow(10, d / 10);
  setInterval(() => {
    const ctl = window.ring && window.ring.control;
    const mix = ctl && ctl.mix;
    if (!mix || !mix.out) return;
    if (tapped !== mix.out) {
      tapped = mix.out;
      an = tapped.context.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0;
      tapped.connect(an);
      bins = new Float32Array(an.frequencyBinCount);
    }
    an.getFloatFrequencyData(bins);
    const hz = an.context.sampleRate / an.fftSize;
    let tot = 0, h8 = 0, h12 = 0;
    for (let i = 1; i < bins.length; i++) { const p = lin(bins[i]); tot += p; if (i * hz >= 8000) h8 += p; if (i * hz >= 12000) h12 += p; }
    if (!sec) sec = { n: 0, tot: 0, h8: 0, h12: 0, totMin: Infinity, h8min: Infinity, h12min: Infinity };
    sec.n++; sec.tot += tot; sec.h8 += h8; sec.h12 += h12;
    sec.totMin = Math.min(sec.totMin, tot); sec.h8min = Math.min(sec.h8min, h8); sec.h12min = Math.min(sec.h12min, h12);
    if (sec.n >= 10) {
      const s = ctl.state, r = ctl.readout ? ctl.readout() : null;
      let held = -1; try { held = window.__held ? window.__held() : -1; } catch (e) {}
      c.readings.push({ t: (performance.now() - t0) / 1000, ctx: an.context.currentTime, rec: s.playing ? s.seed + '|' + s.themeIndex : '', at: r ? r.seconds : -1,
        tot: sec.tot / sec.n, hf8: sec.h8 / sec.n, hf12: sec.h12 / sec.n, totMin: sec.totMin, hf8min: sec.h8min, hf12min: sec.h12min,
        live: alive.size, worklets: wl.size, workletsMade: c.workletsMade, held, made: c.made, shapers: c.shapers,
        heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : -1, rate: an.context.sampleRate, state: an.context.state });
      sec = null;
    }
  }, 100);
})();
`;

const pidsNow = (): Map<number, string> => {
  const out = new Map<number, string>();
  try {
    for (const line of execFileSync('ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' }).split('\n')) {
      const m = line.match(/^\s*(\d+)\s+(.*)$/);
      if (m && /ms-playwright/.test(m[2])) out.set(+m[1], m[2].split('/').pop()!);
    }
  } catch (e) { /* no ps: no process rows */ }
  return out;
};

const server = await serveSite(port, SITE) as { close: () => void };
const { pw, label } = await playwright();
const opts = launchOptions(ENGINE);
if (ENGINE === 'chromium') opts.args = [...(opts.args || []), '--js-flags=--expose-gc', '--disable-gpu', '--enable-precise-memory-info'];
const before = pidsNow();
const browser = await pw[ENGINE].launch(opts);
renice(browser);
const run: Run = { engine: `${label}, ${ENGINE}`, site: SITE, query: QUERY, readings: [], procs: [], samples: [], notes: [] };
/** the busiest thread of a process that is not its first, in % of a core (`ps -M`) */
const busiestThread = (pid: number): number => {
  try {
    const rows = execFileSync('ps', ['-M', '-p', String(pid)], { encoding: 'utf8' }).trim().split('\n').slice(2);
    return Math.max(0, ...rows.map((r) => Number(r.trim().split(/\s+/)[1]) || 0));
  } catch (e) { return NaN; }
};
/** four seconds of the content process's stacks: the samples under the render call, and those in the tail walk */
const sampleRender = (pid: number): { render: number; tail: number } | null => {
  try {
    const text = execFileSync('sample', [String(pid), '4', '-mayDie'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
    const count = (re: RegExp) => text.split('\n').reduce((s, l) => { const m = l.match(re); return m ? s + Number(m[1]) : s; }, 0);
    return { render: count(/^[\s+!:|]*(\d+) WebCore::DefaultAudioDestinationNode::render\(/), tail: count(/^[\s+!:|]*(\d+) WebCore::BaseAudioContext::updateTailProcessingNodes\(\)/) };
  } catch (e) { return null; }
};
const sampleAt = SAMPLE_AT.slice();
console.log(`${run.engine}; ${MINUTES} min of ${QUERY || 'the first featured playlist'}`);
try {
  const page = await browser.newPage();
  page.on('pageerror', (e: Error) => run.notes.push(`pageerror: ${e.message}`));
  await page.addInitScript(COUNTER);
  await page.goto(`http://127.0.0.1:${port}/index.html?out=silent${QUERY ? `&${QUERY}` : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ring && window.ring.control, { timeout: 30000 });
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; window.ring.control.start(); });
  await page.waitForFunction(() => window.ring.control.state.playing, { timeout: 30000 });
  await page.waitForTimeout(3000);
  const mine = [...pidsNow()].filter(([pid]) => !before.has(pid));
  const silent = await page.evaluate(() => { const c = window.ring.control; return `${c.out}, sink gain ${c.state.sink && c.state.sink.gain ? c.state.sink.gain.value : '?'}, ${location.search}`; });
  run.notes.push(`output: ${silent}`);
  console.log(`  ${silent}`);
  const started = Date.now();
  let lastRec = '';
  while (Date.now() - started < MINUTES * 60000) {
    await page.waitForTimeout(5000);
    const t = (Date.now() - started) / 1000;
    try {
      const rows = execFileSync('ps', ['-o', 'pid=,%cpu=,rss=', '-p', mine.map(([pid]) => pid).join(',')], { encoding: 'utf8' }).trim().split('\n');
      for (const row of rows) {
        const [pid, cpu, rss] = row.trim().split(/\s+/).map(Number);
        if (pid) run.procs.push({ t, pid, cpu, rssMb: rss / 1024, name: mine.find(([p]) => p === pid)?.[1] ?? '', ...(cpu > 5 ? { thread: busiestThread(pid) } : {}) });
      }
    } catch (e) { /* a process gone */ }
    if (ENGINE === 'chromium') await page.evaluate(() => { if (typeof gc === 'function') gc(); });
    const where = await page.evaluate(() => { const c = window.ring.control; return { rec: `${c.state.seed}|${c.state.themeIndex}`, playing: c.state.playing, n: window.__hiss.readings.length }; });
    if (sampleAt.length && t >= sampleAt[0]) {
      sampleAt.shift();
      const web = mine.find(([, name]) => /WebContent/.test(name));
      const got = web ? sampleRender(web[0]) : null;
      if (got) { run.samples.push({ t, rec: where.rec, ...got, shapers: await page.evaluate(() => window.__hiss.shapers) }); console.log(`  ${t.toFixed(0)} s: sampled, ${got.tail} of ${got.render} render samples in the tail walk`); }
    }
    if (where.rec !== lastRec) { console.log(`  ${t.toFixed(0)} s: ${where.rec}${where.playing ? '' : ' NOT playing'}`); lastRec = where.rec; }
    if (Math.round(t / 5) % 24 === 0) {
      run.readings = await page.evaluate(() => window.__hiss.readings);
      fs.writeFileSync(OUT, JSON.stringify(run));
    }
  }
  run.readings = await page.evaluate(() => window.__hiss.readings);
  for (const r of run.readings) for (const k of ['tot', 'hf8', 'hf12', 'totMin', 'hf8min', 'hf12min'] as const) r[k] = +db(r[k]).toFixed(2);
  fs.writeFileSync(OUT, JSON.stringify(run));
  table(run);
} finally {
  await browser.close();
  server.close();
}
