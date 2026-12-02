// Lab tool (round review-mix): a link's first full groove at the trim the app plays, as the page plans it (a theme with
// no groove gives a window a third of the way in), plus the kick and the bass alone over its first eight bars, for reading a mix's spectrum, balance and low end. 32-bit float WAVs into
// a lab folder; never into git.
//
//   node tools/review-mix-render.ts --site <dir> --port 7804 --out <dir> --jobs <jobs.json> [--pages 3 --cap 44]
//
// jobs.json: [{ name, group, link, bar?, bars?, overrides?, bassSemis? }]. `overrides` merges audio-level values over the plan's own
// (`paramOverrides`), the notes untouched: a lab sketch of a mix row.
import fs from 'node:fs';
import { serveSite } from './imprint/render.ts';
import { playwright, launchOptions, renice } from '@deep-house/engine/harness';

const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const site = arg('site')!, port = +arg('port', '7804')!, out = arg('out')!, pages = +arg('pages', '3')!, cap = +arg('cap', '44')!;
const stemsOn = !process.argv.includes('--no-stems');
const jobs = JSON.parse(fs.readFileSync(arg('jobs')!, 'utf8')) as { name: string; group: string; link: string; bar?: number; bars?: number; overrides?: unknown }[];
fs.mkdirSync(out, { recursive: true });

const FACTS = () => {
  const dh = (window as any).deepHouse; const t = dh.track; const program = dh.programOf(t);
  const voices: Record<string, string[]> = {};
  for (const e of program.events) (voices[e.layer] ??= []).includes(e.voice) || voices[e.layer].push(e.voice);
  return {
    bpm: program.bpm, barSeconds: program.barSeconds, bars: t.bars, clock: t.clock ?? 'bar',
    sections: (t.arrangement?.sections ?? []).map((s: any) => ({ kind: s.kind, startBar: s.startBar, bars: s.bars })),
    voices, events: program.events.length, trimDb: t.trimDb ?? 0, aimLufs: t.aimLufs ?? null,
    master: t.paramOverrides?.master ?? null, levels: t.paramOverrides?.levels ?? null, bass: t.paramOverrides?.bass ?? null,
    sidechain: t.paramOverrides?.sidechain ?? null, sends: t.paramOverrides?.sends ?? null,
    settingsMaster: program.settings?.master ?? null,
  };
};

const RENDER = async (job: any) => {
  const dh = (window as any).deepHouse; const t0r = dh.track;
  const merge = (a: any, b: any): any => { if (!b || typeof b !== 'object' || Array.isArray(b)) return b; const o = { ...(a ?? {}) }; for (const k of Object.keys(b)) o[k] = merge(o[k], b[k]); return o; };
  const t = job.overrides ? { ...t0r, paramOverrides: merge(t0r.paramOverrides, job.overrides) } : t0r;
  const program = dh.programOf(t);
  const trimDb = t.trimDb ?? 0;
  const rate = 48000;
  const whole = dh.sliceProgram(program, { from: job.from, to: job.to, tail: 0 });
  const keep = (e: any) => job.layers ? job.layers.includes(e.layer) : true;
  // `bassSemis`: a lab sketch of the bass's register, every bass note (and the note it slides from) moved by so many semitones
  const moved = (e: any) => (job.bassSemis && e.layer === 'bass' && typeof e.p?.midi === 'number' ? { ...e, p: { ...e.p, midi: e.p.midi + job.bassSemis, ...(typeof e.p.slideFrom === 'number' ? { slideFrom: e.p.slideFrom + job.bassSemis } : {}), ...(typeof e.p.glideFrom === 'number' ? { glideFrom: e.p.glideFrom + job.bassSemis } : {}) } } : e);
  const slice = { ...whole, trimDb, themeGain: Math.pow(10, trimDb / 20), events: whole.events.filter((e: any) => keep(e) || e.duck).map(moved).map((e: any, i: number) => (keep(e) ? { ...e, i } : { ...e, i, p: { ...e.p, gain: 1e-7 } })) };
  const buf = await dh.renderProgram(slice, { sampleRate: rate });
  const a = Math.round((job.skip ?? 0) * rate), b = buf.length;
  const L = buf.getChannelData(0).slice(a, b), R = buf.getChannelData(1).slice(a, b);
  const f = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
  const bytes = new Uint8Array(f.buffer), chunks: string[] = [];
  for (let o = 0; o < bytes.length; o += 3 << 18) { let s = ''; const end = Math.min(bytes.length, o + (3 << 18)); for (let i = o; i < end; i += 4096) s += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 4096))); chunks.push(btoa(s)); }
  return chunks;
};

function wavFloat(buf: Buffer, rate: number) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + buf.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(buf.length, 40);
  return Buffer.concat([h, buf]);
}

const server = await serveSite(port, site) as { close: () => void };
const { pw } = await playwright();
const opts = launchOptions('chromium');
const browser = await pw.chromium.launch({ ...opts, args: [...(opts.args || []), '--disable-gpu', '--mute-audio'] });
renice(browser);
let next = 0;
try {
  await Promise.all(Array.from({ length: Math.min(pages, jobs.length) }, async () => {
    for (;;) {
      const job = jobs[next++];
      if (!job) break;
      if (fs.existsSync(`${out}/${job.name}.json`) && fs.existsSync(`${out}/${job.name}-mix.wav`)) continue;
      const page = await browser.newPage();
      try {
        await page.goto(`http://127.0.0.1:${port}/index.html?out=silent&${job.link}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => (window as any).deepHouse?.track?.arrangement, null, { timeout: 60000 });
        await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
        renice(browser);
        const facts = await page.evaluate(FACTS);
        const bs = facts.barSeconds, total = facts.bars * bs;
        const save = async (stem: string, spec: any) => {
          const chunks = await page.evaluate(RENDER, { ...spec, overrides: job.overrides, bassSemis: (job as any).bassSemis ?? 0 });
          fs.writeFileSync(`${out}/${job.name}-${stem}.wav`, wavFloat(Buffer.concat(chunks.map((c: string) => Buffer.from(c, 'base64'))), 48000));
        };
        // the window: the first full groove (a main or a drop of 16 bars or more, else of 8), as many whole bars of it
        // as fit the cap; a theme with no groove gives the cap's seconds from a third of the way in
        const grooves = facts.sections.filter((s: any) => (s.kind === 'main' || s.kind === 'drop') && facts.voices.kick);
        const g = job.bar != null ? { startBar: job.bar, bars: job.bars ?? 16 } : (grooves.find((s: any) => s.bars >= 16) ?? grooves.find((s: any) => s.bars >= 8));
        let groove: any = null, from: number, to: number, skip = 0;
        if (g) {
          const n = Math.max(4, Math.min(g.bars, Math.floor(cap / bs))), pre = Math.min(2, g.startBar);
          groove = { fromBar: g.startBar, toBar: g.startBar + n };
          from = (g.startBar - pre) * bs; to = (g.startBar + n) * bs; skip = pre * bs;
          await save('mix', { from, to, skip });
          if (stemsOn) {
            const st = { from, to: (g.startBar + Math.min(8, n)) * bs, skip };
            if (facts.voices.kick) await save('kick', { ...st, layers: ['kick'] });
            if (facts.voices.bass) await save('bass', { ...st, layers: ['bass'] });
          }
        } else {
          from = Math.max(0, Math.min(total - cap, total * 0.35)); to = Math.min(total, from + cap);
          await save('mix', { from: Math.max(0, from - 8), to, skip: Math.min(8, from) });
        }
        const seconds = to - (g ? (g.startBar * bs) : from);
        fs.writeFileSync(`${out}/${job.name}.json`, JSON.stringify({ ...job, ...facts, seconds, at: g ? g.startBar * bs : from, whole: total, groove }));
        console.log(job.name, `${facts.bpm} BPM ${facts.bars} bars ${total.toFixed(0)} s`);
      } catch (e) { console.log(job.name, 'FAILED', String((e as Error).message || e).slice(0, 300)); }
      await page.close();
    }
  }));
} finally { await browser.close(); server.close(); }
