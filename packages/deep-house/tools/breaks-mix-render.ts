// Lab tool (round breaks-review, pass 4): a link's stems as the page plays it, off any built site (an old cut too),
// for reading each layer's level against the mix. The page plans the link itself (`index.html?out=silent&<link>`),
// so the cast, the plan and the room are that build's own. Every stem keeps the whole program's duck (the kick's
// sidechain), so a pad soloed without the kick still pumps as it does in the mix. 32-bit float WAVs; never into git.
//
//   node tools/breaks-mix-render.ts --site <dir> --port 7801 --out <dir> --jobs <jobs.json>
//
// jobs.json: [{ name, link, fromBar?, toBar?, overrides?, stems: { <stem>: 'all' | string[] (layers) | { voices: string[] } } }]
// A stem's name is free. `--facts` alone writes the plan's facts (sections, layers, voices per layer) and renders nothing.
import fs from 'node:fs';
import { serveSite } from './imprint/render.ts';
import { playwright, launchOptions, renice } from '@deep-house/engine/harness';

const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const site = arg('site')!, port = +arg('port', '7801')!, out = arg('out')!;
const jobs = JSON.parse(fs.readFileSync(arg('jobs')!, 'utf8'));
const factsOnly = process.argv.includes('--facts');
fs.mkdirSync(out, { recursive: true });

const FACTS = () => {
  const dh = (window as any).deepHouse; const t = dh.track; const program = dh.programOf(t);
  const voices: Record<string, string[]> = {};
  for (const e of program.events) (voices[e.layer] ??= []).includes(e.voice) || voices[e.layer].push(e.voice);
  return {
    bpm: program.bpm, barSeconds: program.barSeconds, bars: t.bars, theme: t.theme ?? null,
    sections: t.arrangement.sections.map((s: any) => ({ kind: s.kind, startBar: s.startBar, bars: s.bars, label: s.label ?? null })),
    voices, events: program.events.length,
    trimDb: t.trimDb ?? null, room: { sends: t.paramOverrides?.sends ?? null, space: t.paramOverrides?.space ?? null, kitBus: t.paramOverrides?.master?.kitBus ?? null }, breakKit: t.breakKit ?? null,
    // round breaks-drive: what a drive letter moves, read straight off the plan
    aimLufs: t.aimLufs ?? null, drive: t.drive ?? null, sidechain: t.paramOverrides?.sidechain ?? null, bass: t.paramOverrides?.bass ?? null,
    firstBassBar: Math.min(...program.events.filter((e: any) => e.layer === 'bass').map((e: any) => Math.floor(e.t / program.barSeconds + 1e-6)), Infinity),
    hatsByVoice: Object.fromEntries(['hatBreak', 'hatBreakOpen', 'hatBreakClosed', 'hatLoose', 'hatOpen'].map((v) => [v, program.events.filter((e: any) => e.voice === v).length]).filter(([, n]) => n)),
    moments: (t.moments ?? []).map((m: any) => `${m.kind} ${m.from}-${m.to} ${m.label}`),
    strings: t.paramOverrides?.strings ?? null,
    pad: (() => { const pad = program.events.filter((e: any) => e.layer === 'pad' && typeof e.p?.midi === 'number'); const bars = [...new Set(pad.map((e: any) => Math.floor(e.t / program.barSeconds + 1e-6)))].sort((a: number, b: number) => a - b);
      return { notes: pad.length, lowest: Math.min(...pad.map((e: any) => e.p.midi), Infinity), starts: bars.slice(0, 8), gain: pad.length ? +(pad.reduce((s: number, e: any) => s + Number(e.p?.gain ?? 1), 0) / pad.length).toFixed(3) : null }; })(),
    bassVoices: [...new Set(program.events.filter((e: any) => e.layer === 'bass').map((e: any) => e.voice))],
    driveRead: t.driveRead ?? null,
    // round root-grit: the kick's and the bass's notes as planned (time, voice, gain, velocity, pitch, length), for
    // folding a render on its kicks; what Root's rules wrote on the plan
    low: program.events.filter((e: any) => e.layer === 'kick' || e.layer === 'bass').map((e: any) => ({ t: +e.t.toFixed(4), layer: e.layer, voice: e.voice, gain: e.p?.gain ?? 1, vel: e.p?.vel ?? null, midi: e.p?.midi ?? null, dur: e.p?.dur ?? null })),
    backbeat: Object.fromEntries([...new Set(program.events.filter((e: any) => e.layer === 'clap').map((e: any) => e.voice))].map((v: any) => [v, program.events.filter((e: any) => e.layer === 'clap' && e.voice === v).length])),
    rootScale: t.rootScale ?? null, kitKick: t.paramOverrides?.kitKick ?? null, levels: t.paramOverrides?.levels ?? null,
  };
};

const RENDER = async (job: any) => {
  const dh = (window as any).deepHouse; const t0r = dh.track;
  // `overrides`: a lab sketch's audio-level values, merged over the plan's own (`paramOverrides`), the notes untouched
  const merge = (a: any, b: any): any => { if (!b || typeof b !== 'object' || Array.isArray(b)) return b; const o = { ...(a ?? {}) }; for (const k of Object.keys(b)) o[k] = merge(o[k], b[k]); return o; };
  const t = job.overrides ? { ...t0r, paramOverrides: merge(t0r.paramOverrides, job.overrides) } : t0r;
  const program = dh.programOf(t);
  const bs = program.barSeconds;
  const from = job.fromBar ?? 0, to = job.toBar ?? t.bars;
  const tp = Math.max(0, from - 2) * bs, t0 = from * bs, t1 = to * bs;
  const rate = 48000;
  const whole = dh.sliceProgram(program, { from: tp, to: t1, tail: 0 });
  const keep = (e: any) => job.voices ? job.voices.includes(e.voice) : job.layers ? job.layers.includes(e.layer) : true;
  // (round root-grit) a hit that posts the duck stays in a stem that leaves its layer out, silent: the scheduler writes the
  // duck as the hit plays, so a bass stem without the kicks did not dip under them
  const slice = { ...whole, events: whole.events.filter((e: any) => keep(e) || e.duck).map((e: any, i: number) => (keep(e) ? { ...e, i } : { ...e, i, p: { ...e.p, gain: 1e-7 } })) };
  const buf = await dh.renderProgram(slice, { sampleRate: rate });
  const a = Math.round((t0 - tp) * rate), b = Math.min(buf.length, Math.round((t1 - tp) * rate));
  const L = buf.getChannelData(0).slice(a, b), R = buf.getChannelData(1).slice(a, b);
  const f = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
  const bytes = new Uint8Array(f.buffer), chunks: string[] = [];
  for (let o = 0; o < bytes.length; o += 1 << 20) { let s = ''; const end = Math.min(bytes.length, o + (1 << 20)); for (let i = o; i < end; i += 4096) s += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 4096))); chunks.push(btoa(s)); }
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
try {
  for (const job of jobs) {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/index.html?out=silent&${job.link}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => (window as any).deepHouse?.track?.arrangement, null, { timeout: 60000 });
    await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
    const facts = await page.evaluate(FACTS);
    fs.writeFileSync(`${out}/${job.name}.json`, JSON.stringify({ ...facts, link: job.link, fromBar: job.fromBar ?? 0, toBar: job.toBar ?? facts.bars }));
    console.log(job.name, `${facts.bpm} BPM ${facts.bars} bars`, facts.sections.map((s: any) => `${s.kind}@${s.startBar}+${s.bars}`).join(' '));
    if (!factsOnly) for (const [stem, spec] of Object.entries(job.stems ?? { mix: 'all' }) as any) {
      const voices = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec.voices : null;
      const layers = Array.isArray(spec) ? spec : null;
      const chunks = await page.evaluate(RENDER, { fromBar: job.fromBar, toBar: job.toBar, layers, voices, overrides: job.overrides });
      fs.writeFileSync(`${out}/${job.name}-${stem}.wav`, wavFloat(Buffer.concat(chunks.map((c: string) => Buffer.from(c, 'base64'))), 48000));
      console.log(' ', stem);
    }
    await page.close();
  }
} finally { await browser.close(); server.close(); }
