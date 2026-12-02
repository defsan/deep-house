// **Which voices take drive**, measured from the sound (round root-ladder; his idea 11-09: *"voice change following root,
// to ones that have harder grit or more tunable to harder grit, to the underlying request of an overdriven tone"*). Each
// voice a lane plays, alone in a theme where it plays (the plans of tools/root-ladder-measure.ts say where), eight bars of
// its first main, rendered twice off the built site through the real graph: clean (the harmonic bus's edge off, the bass
// bus's copy off) and driven (a struck or held voice through the harmonic bus's edge at the ladder's top drive, the edge
// six decibels under the bus; a bass through the bass bus's driven copy at the ladder's top). Headless Chromium, the
// silent route, an OfflineAudioContext: nothing can be heard. Then `voice-drive.py` reads the pairs into `src/voice-drive.json`.
//
//   node tools/voice-drive.ts --site <built site> --measure tmp/analysis/root-ladder/measure-after.json --out tmp/analysis/root-ladder/drive [--port 7773]
//
// A debug tool: it changes no sound and writes only into --out.
import fs from 'node:fs';
import { serveSite } from './imprint/render.ts';
import { playwright, launchOptions, renice } from '@deep-house/engine/harness';

const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const site = arg('site')!, port = +arg('port', '7773')!, out = arg('out')!;
const measure = JSON.parse(fs.readFileSync(arg('measure')!, 'utf8')) as { rows: Array<Record<string, any>> };
fs.mkdirSync(out, { recursive: true });

// where each voice plays: the first row that plays it on its layer (a tile or a sweep row first, a featured one last)
const LAYERS = ['pad', 'keys', 'stab', 'lead', 'bass'] as const;
const jobs: Array<{ voice: string; layer: string; link: string; name: string }> = [];
const seen = new Set<string>();
const rows = [...measure.rows].sort((a, b) => (a.group === 'featured' ? 1 : 0) - (b.group === 'featured' ? 1 : 0));
for (const r of rows) {
  if (r.error) continue;
  for (const layer of LAYERS) for (const v of (r[layer] as string[] | undefined) ?? []) {
    if (seen.has(v)) continue;
    seen.add(v);
    jobs.push({ voice: v, layer, link: r.link, name: String(r.name) });
  }
}
console.log(`${jobs.length} voices to measure`);

const EDGE = { blend: 0.5, drive: 0.88, preHz: 250, floorHz: 1800, toneHz: 5000 };
const BASS = { blend: 0.5, drive: 0.6, preHz: 50, floorHz: 130, toneHz: 1500 };

const RENDER = async (job: { voice: string; layer: string; driven: boolean }) => {
  const dh = (window as any).deepHouse; const t0r = dh.track;
  const merge = (a: any, b: any): any => { if (!b || typeof b !== 'object' || Array.isArray(b)) return b; const o = { ...(a ?? {}) }; for (const k of Object.keys(b)) o[k] = merge(o[k], b[k]); return o; };
  const bass = job.layer === 'bass';
  const EDGE = { blend: 0.5, drive: 0.88, preHz: 250, floorHz: 1800, toneHz: 5000 };
  const BASS = { blend: 0.5, drive: 0.6, preHz: 50, floorHz: 130, toneHz: 1500 };
  const over = bass
    ? { bass: { parallel: job.driven ? BASS : { ...BASS, blend: 0 } } }
    : { harmonicEdge: job.driven ? EDGE : { ...EDGE, blend: 0 } };
  const po = merge(t0r.paramOverrides, over);
  // the clean door open for the driven render (an empty list is refused: the key goes)
  if (!bass) delete po.cleanKeys;
  const t = { ...t0r, paramOverrides: po };
  const program = dh.programOf(t);
  const bs = program.barSeconds;
  // the window: eight bars from the first main or drop where the voice has notes, else the first eight bars it has four in
  const secs = t.arrangement.sections as Array<{ kind: string; startBar: number; bars: number }>;
  const mine = program.events.filter((e: any) => e.voice === job.voice);
  const count = (from: number) => mine.filter((e: any) => e.t >= from * bs && e.t < (from + 8) * bs).length;
  let from = -1;
  for (const s of secs) if ((s.kind === 'main' || s.kind === 'drop' || s.kind === 'groove') && count(s.startBar) >= 4) { from = s.startBar; break; }
  if (from < 0) for (let b = 0; b + 8 <= t.bars; b += 4) if (count(b) >= 4) { from = b; break; }
  if (from < 0) return null;
  const rate = 48000;
  const tp = Math.max(0, from - 1) * bs, t0 = from * bs, t1 = (from + 8) * bs;
  const whole = dh.sliceProgram(program, { from: tp, to: t1, tail: 0 });
  const slice = { ...whole, events: whole.events.filter((e: any) => e.voice === job.voice).map((e: any, i: number) => ({ ...e, i })) };
  const buf = await dh.renderProgram(slice, { sampleRate: rate });
  const a = Math.round((t0 - tp) * rate), b = Math.min(buf.length, Math.round((t1 - tp) * rate));
  const L = buf.getChannelData(0).slice(a, b), R = buf.getChannelData(1).slice(a, b);
  const f = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) f[i] = (L[i] + R[i]) / 2;
  const bytes = new Uint8Array(f.buffer), chunks: string[] = [];
  for (let o = 0; o < bytes.length; o += 1 << 20) { let s = ''; const end = Math.min(bytes.length, o + (1 << 20)); for (let i = o; i < end; i += 4096) s += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 4096))); chunks.push(btoa(s)); }
  return { chunks, from, notes: count(from), bpm: program.bpm };
};

function wavFloatMono(buf: Buffer, rate: number) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + buf.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(buf.length, 40);
  return Buffer.concat([h, buf]);
}

const server = await serveSite(port, site) as { close: () => void };
const { pw } = await playwright();
const opts = launchOptions('chromium');
const browser = await pw.chromium.launch({ ...opts, args: [...(opts.args || []), '--disable-gpu', '--mute-audio'] });
renice(browser);
const facts: Record<string, unknown> = {};
try {
  for (const job of jobs) {
    const page = await browser.newPage();
    try {
      await page.goto(`http://127.0.0.1:${port}/index.html?out=silent&${job.link}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => (window as any).deepHouse?.track?.arrangement, null, { timeout: 60000 });
      await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
      let said = '';
      for (const driven of [false, true]) {
        const r = await page.evaluate(RENDER, { voice: job.voice, layer: job.layer, driven });
        if (!r) { said = 'no window with four notes'; break; }
        fs.writeFileSync(`${out}/${job.voice}-${driven ? 'driven' : 'clean'}.wav`, wavFloatMono(Buffer.concat(r.chunks.map((c: string) => Buffer.from(c, 'base64'))), 48000));
        facts[job.voice] = { layer: job.layer, link: job.link, where: job.name, from: r.from, notes: r.notes, bpm: r.bpm, stage: job.layer === 'bass' ? BASS : EDGE };
        said = `bars ${r.from}-${r.from + 8}, ${r.notes} notes`;
      }
      console.log(job.voice, `(${job.layer})`, said);
    } catch (e) { console.log(job.voice, 'failed:', String((e as Error).message).slice(0, 120)); }
    await page.close();
  }
} finally { await browser.close(); server.close(); }
fs.writeFileSync(`${out}/facts.json`, JSON.stringify(facts, null, 1));
