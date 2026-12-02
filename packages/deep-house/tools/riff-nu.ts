// riff-nu.ts — the driven string riff's notes, read off the plan (round riff-nu, 11-24): a lab tool, in no gate.
//
//   node tools/riff-nu.ts --list [--option a]                which featured tracks play a riff family's phrase
//   node tools/riff-nu.ts --roll <link> --out <file.json> [--from <bar>] [--bars 4] [--option a]
//        the riff's strokes and the kicks in a window, and for every bar of the theme which lanes play (to find a passage
//        where the riff is exposed), written for `ops/riff-nu-roll.py` to draw
//   node tools/riff-nu.ts --level [--option a]               every riff track's lane level against today's (the energy
//        the open and muted strokes carry, the row's `level` weights), and the bars and strokes
//
// `--option` plays a phrase grammar of the round (`src/riff-phrase.ts`, `globalThis.__riffNuLab`); `0` or none is today's.
import fs from 'node:fs';
import { played } from './link-digest.ts';
import { FEATURED } from '../src/featured.ts';

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const has = (k: string) => process.argv.includes(`--${k}`);
/** The round's letters: `0` today's strokes, then one grammar each (`GRAMMARS`, src/riff-phrase.ts). */
export const LETTERS: Record<string, string> = { 0: 'strokes', a: 'chug', b: 'dark', c: 'walk', d: 'pop', e: 'bounce', f: 'hits', g: 'grind', h: 'stops' };
const OPTION = arg('option');
if (OPTION && OPTION !== '0') (globalThis as { __riffNuLab?: string }).__riffNuLab = LETTERS[OPTION] ?? OPTION;

interface Ev { t: number; voice: string; layer?: string; bar?: number; p?: Record<string, unknown> & { midi?: number; dur?: number; vel?: number; gain?: number; mute?: boolean } }
type Plan = { bpm: number; barSeconds: number; bars: number; events: Ev[]; arrangement?: { sections?: Array<{ kind: string; startBar: number; bars: number }> };
  placeVoices?: { row: string; scene: string; stab?: string; riff?: Record<string, unknown> } };

const riffVoice = (plan: Plan): string | null => {
  const s = plan.placeVoices?.stab;
  const m = typeof s === 'string' ? /^[^:]+:(riff\w+)/.exec(s) : null;
  return m ? m[1] : null;
};

function tracks(): Array<{ name: string; link: string }> {
  const out: Array<{ name: string; link: string }> = [];
  for (const f of FEATURED) f.links.forEach((link, i) => out.push({ name: `${f.name} - ${f.labels?.[i] || `#${i + 1}`}`, link }));
  return out;
}

if (has('list') || has('level')) {
  for (const { name, link } of tracks()) {
    const plan = played(link).plan as unknown as Plan;
    const pv = plan.placeVoices;
    if (!pv?.riff) { if (has('list') && pv?.stab && /riff/.test(String(pv.stab))) console.log(`${name}\t(no phrase) ${pv.stab}`); continue; }
    const v = riffVoice(plan)!;
    const notes = plan.events.filter((e) => e.voice === v && typeof e.p?.midi === 'number');
    const open = notes.filter((e) => !e.p?.mute).length, muted = notes.length - open;
    const energy = notes.reduce((n, e) => n + (Number(e.p?.vel ?? 0.8) * Number(e.p?.gain ?? 1)) ** 2 * (e.p?.mute ? 1 : 0.7), 0);
    console.log([name, link, pv.stab, JSON.stringify(pv.riff), `notes ${notes.length} open ${open} muted ${muted}`, `energy ${energy.toFixed(2)}`].join('\t'));
  }
}

// `--sweep <spell> --seeds 1-60`: the seeds whose first theme at a spell plays a riff family's phrase
if (arg('sweep')) {
  const [a, b] = arg('seeds', '1-60')!.split('-').map(Number);
  for (let s = a; s <= b; s++) {
    const link = `seed=${s}&v=2&spell=${arg('sweep')}`;
    let plan: Plan;
    try { plan = played(link).plan as unknown as Plan; } catch { continue; }
    const pv = plan.placeVoices;
    if (!pv?.riff) continue;
    // the string bodies the theme asks the voice for (a pitch, open or muted; three takes each; the voice caches 48)
    const v = riffVoice(plan)!, bodies = new Set(plan.events.filter((e) => e.voice === v && typeof e.p?.midi === 'number').map((e) => `${e.p!.midi}:${!!e.p!.mute}`));
    console.log([link, pv.stab, JSON.stringify(pv.riff), `bpm ${plan.bpm}`, `bodies ${3 * bodies.size}`].join('\t'));
  }
}

if (arg('roll')) {
  const link = arg('roll')!;
  const plan = played(link).plan as unknown as Plan;
  const v = riffVoice(plan);
  if (!v) { console.error('no riff family on the stab lane:', plan.placeVoices?.stab); process.exit(1); }
  const bs = plan.barSeconds, st = bs / 16;
  const FROM = +(arg('from', '-1')!);
  // every bar: which lanes play (a note starting or sounding in it)
  const nBars = Math.ceil(Math.max(...plan.events.map((e) => e.t)) / bs) + 1;
  const lanes: Record<number, Record<string, number>> = {};
  for (const e of plan.events) {
    if (typeof e.p?.midi !== 'number' && e.layer !== 'kick' && e.layer !== 'snare' && e.layer !== 'hats' && e.layer !== 'clap') continue;
    const b = Math.floor(e.t / bs + 1e-6), name = e.voice === v ? 'riff' : (e.layer ?? e.voice);
    const end = Math.floor((e.t + Number(e.p?.dur ?? 0)) / bs + 1e-6);
    for (let x = b; x <= Math.min(end, b + 8); x++) { (lanes[x] ??= {})[name] = ((lanes[x] ??= {})[name] ?? 0) + 1; }
  }
  const from = FROM >= 0 ? FROM : 0, bars = +(arg('bars', '4')!);
  const inWin = (e: Ev) => e.t >= from * bs - 1e-6 && e.t < (from + bars) * bs - 1e-6;
  const at = (e: Ev) => ({ bar: Math.floor(e.t / bs + 1e-6) - from, step: +((e.t - Math.floor(e.t / bs + 1e-6) * bs) / st).toFixed(2) });
  const riff = plan.events.filter((e) => e.voice === v && typeof e.p?.midi === 'number' && inWin(e))
    .map((e) => ({ ...at(e), midi: e.p!.midi, len: +(Number(e.p!.dur ?? 0) / st).toFixed(2), vel: e.p!.vel, gain: e.p!.gain ?? 1, mute: !!e.p!.mute, glide: e.p!.glide ?? null, bend: e.p!.bend ?? null }));
  const kick = plan.events.filter((e) => e.layer === 'kick' && inWin(e)).map((e) => at(e));
  const snare = plan.events.filter((e) => (e.layer === 'snare' || e.layer === 'clap') && inWin(e)).map((e) => at(e));
  const bass = plan.events.filter((e) => e.layer === 'bass' && typeof e.p?.midi === 'number' && inWin(e)).map((e) => ({ ...at(e), midi: e.p!.midi, len: +(Number(e.p!.dur ?? 0) / st).toFixed(2) }));
  const out = { link, option: OPTION ?? '0', voice: v, bpm: plan.bpm, barSeconds: bs, from, bars, t: +(from * bs).toFixed(2),
    sections: plan.arrangement?.sections ?? [], placeVoices: plan.placeVoices, riff, kick, snare, bass,
    lanes: Array.from({ length: nBars }, (_, b) => ({ bar: b, t: +(b * bs).toFixed(1), ...(lanes[b] ?? {}) })) };
  fs.writeFileSync(arg('out')!, JSON.stringify(out, null, 1));
  console.log(`${v}: ${riff.length} strokes in bars ${from}-${from + bars - 1} (t=${out.t}), bpm ${plan.bpm}`);
}
