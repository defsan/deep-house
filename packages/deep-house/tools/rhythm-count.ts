// Lab tool (round breaks-review, pass 4; his word 11-05 on Drive - Eli's Ignition: "too many drum pattern changes in one
// track, I counted 4 or 5 … maybe changing between 1-2 rhythms, but not 5"): how many rhythms a theme's grooves walk
// through. A rhythm is the kit's two-bar figure (the kick, the backbeat with its ghosts, the kit's hats; strong or ghost
// by velocity) played for at least `--hold` bars (4) in all inside the mains and the drops; the bars the seam work marks
// (a fill, a drop-out, a turnaround, the clock, a breather, the top waiting after the break) are left out of the count,
// and a figure two hits or fewer from a more common one is that rhythm leaned (`--near`). Bars are read off the plan the page plays, never a render.
//
//   node tools/rhythm-count.ts --links "<link>;<link>" [--bars]     each theme: its rhythms, where each plays, the rim's marks
//   node tools/rhythm-count.ts --featured | --house 1-20 | --tile "em:0.72,ti:0.45,ze:0.65,sp:0.70" [--themes 3]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planOf, coordinateOf } from './like/features.ts';
import { marksOf } from '../src/ring-subsections.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const has = (k: string) => process.argv.includes(`--${k}`);
const HOLD = +(arg('hold', '4')!);
const quiet = <T,>(f: () => T): T => { const k = [console.log, console.info, console.warn]; console.log = console.info = console.warn = () => {}; try { return f(); } finally { [console.log, console.info, console.warn] = k; } };

type Ev = { t: number; layer?: string; voice: string; p?: { vel?: number }; by?: string };
// the kit: never the quiet players up top (`top-voices/`), and never a seam's one hit (the open-hat clock, the eighth-bar
// answer, the hats' moves at a seam), which mark a line and are not a rhythm
const SEAM = /^(top-voices\/|top\/clock|top\/eighth-bar-answer|phrasing\/hats\/answer)/;
const kit = (e: Ev) => !SEAM.test(String(e.by ?? ''));
const kitHat = (e: Ev) => e.layer === 'hats' && (/^hat/.test(e.voice) || e.voice === 'ride') && kit(e);
const LANES: Array<[string, (e: Ev) => boolean]> = [['K', (e) => e.layer === 'kick' && kit(e)], ['S', (e) => e.layer === 'clap' && kit(e)], ['H', kitHat]];

export function barFigures(track: { bars: number; barSeconds: number; events: Ev[] }): string[] {
  const bs = track.barSeconds, out: string[] = [];
  const grid: string[][][] = Array.from({ length: track.bars }, () => LANES.map(() => Array(16).fill('.')));
  for (const e of track.events) {
    const li = LANES.findIndex(([, f]) => f(e));
    if (li < 0) continue;
    const bar = Math.floor(e.t / bs + 1e-6);
    if (bar < 0 || bar >= track.bars) continue;
    const step = Math.round((e.t - bar * bs) / (bs / 16));
    if (step < 0 || step > 15) continue;
    const v = Number(e.p?.vel ?? 1);
    grid[bar][li][step] = v < 0.45 ? 'o' : 'x';
  }
  for (let b = 0; b < track.bars; b++) out.push(grid[b].map((l, i) => `${LANES[i][0]}${l.join('')}`).join(' '));
  return out;
}

export interface RhythmRead { rhythms: { figure: string; bars: Array<[number, number]>; by: string[] }[]; groovesBars: number }
/**
 * The rhythms of a theme's grooves: the two-bar figures (from each section's start) a main or a drop plays over `hold`
 * bars or more in all. A pair of bars with a seam in it is left out of the count, neither a rhythm nor a break in one:
 * a bar the rim marks as one bar's work (a fill, a drop-out, a turnaround, an answer), a bar the open-hat clock or the
 * eighth-bar answer marks, a bar without the kick (a breather), the top waiting a phrase after the break.
 */
export function rhythmsOf(track: { bars: number; barSeconds: number; events: Ev[]; arrangement: { sections: Array<{ kind: string; startBar: number; bars: number }> } }, hold = HOLD): RhythmRead {
  const fig = barFigures(track);
  const bs = track.barSeconds;
  const seam = new Set<number>();
  for (const e of track.events) if (/^top\/(the-top-waits|clock|eighth-bar-answer)/.test(String(e.by ?? ''))) seam.add(Math.floor(e.t / bs + 1e-6));
  for (const m of marksOf(track as never, track.bars)) if (m.to - m.from <= 1) for (let b = Math.floor(m.from); b < Math.max(m.from + 1, m.to); b++) seam.add(b);
  const at = new Map<string, Array<[number, number]>>();
  let groovesBars = 0;
  for (const s of track.arrangement.sections) {
    if (s.kind !== 'main' && s.kind !== 'drop') continue;
    groovesBars += s.bars;
    for (let b = s.startBar; b + 1 < s.startBar + s.bars; b += 2) {
      const f = `${fig[b]} | ${fig[b + 1]}`;
      if (!/K\S*x/.test(f) || seam.has(b) || seam.has(b + 1)) continue;
      (at.get(f) ?? at.set(f, []).get(f)!).push([b, b + 2]);
    }
  }
  // one rhythm, give or take a hit or two: a figure `near` hits (2) or fewer from one more common is that one, leaned (a
  // pickup on a pair's last step, the lanes' breath), and a new rhythm only past it
  const near = +(arg('near', '2')!);
  const apart = (x: string, y: string) => { let n = 0; for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) n++; return n; };
  const common = [...at.entries()].sort((x, y) => y[1].length - x[1].length || x[1][0][0] - y[1][0][0]);
  const groups: Array<{ figure: string; pairs: Array<[number, number]> }> = [];
  for (const [f, xs] of common) {
    const g = groups.find((x) => apart(x.figure, f) <= near);
    if (g) g.pairs.push(...xs); else groups.push({ figure: f, pairs: [...xs] });
  }
  // the spans each rhythm plays, its pairs joined where they touch
  const join = (xs: Array<[number, number]>) => [...xs].sort((x, y) => x[0] - y[0]).reduce<Array<[number, number]>>((o, [p, q]) => { const l = o[o.length - 1]; if (l && l[1] === p) l[1] = q; else o.push([p, q]); return o; }, []);
  const by = groups.filter((g) => g.pairs.length * 2 >= hold).map((g) => ({ figure: g.figure, bars: join(g.pairs) }))
    .sort((x, y) => x.bars[0][0] - y.bars[0][0]);
  // what wrote each rhythm: the writers of its kit hits (\`by\`), the ones the main rhythm's bars also have left out
  const writers = (spans: Array<[number, number]>) => { const w = new Set<string>(); for (const e of track.events) { if (!LANES.some(([, f]) => f(e))) continue; const b = Math.floor(e.t / bs + 1e-6); if (spans.some(([p, q]) => b >= p && b < q)) w.add(String(e.by ?? '-').replace(/[:#].*$/, '')); } return w; };
  const list = by.map((x) => ({ ...x, by: [...writers(x.bars)] }));
  const main = new Set(list[0]?.by ?? []);
  for (const x of list.slice(1)) x.by = x.by.filter((w) => !main.has(w));
  return { rhythms: list, groovesBars };
}

function links(): { name: string; link: string }[] {
  if (arg('links')) return arg('links')!.split(';').filter(Boolean).map((l) => ({ name: l, link: l }));
  if (has('featured')) {
    const F = JSON.parse(fs.readFileSync(path.join(HERE, '../src/featured.json'), 'utf8'));
    return F.playlists.flatMap((p: { name: string; links: string[]; labels: string[] }) => p.links.map((l, i) => ({ name: `${p.name} - ${p.labels[i]}`, link: l })));
  }
  const themes = +(arg('themes', '3')!);
  const [a, z] = (arg('house') ?? arg('seeds') ?? '1-20').split('-').map(Number);
  const spell = arg('tile');
  const out = [];
  for (let s = a; s <= z; s++) for (let t = 1; t <= themes; t++) out.push({ name: `${s} t${t}`, link: `seed=${s}&v=2&theme=${t}${spell ? `&spell=${spell}` : ''}` });
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const counts: number[] = [];
  let marks = 0, marked16 = 0, n16 = 0;
  for (const { name, link } of links()) {
    const { track } = quiet(() => planOf(coordinateOf(link)));
    const r = rhythmsOf(track);
    counts.push(r.rhythms.length);
    const m = marksOf(track, track.bars).length; marks += m; marked16 += m; n16 += track.bars / 16;
    console.log(`${name}: ${r.rhythms.length} rhythm${r.rhythms.length === 1 ? '' : 's'} over ${r.groovesBars} groove bars, ${track.bpm} BPM${has('by') ? '  ' + r.rhythms.slice(1).map((x) => `[${x.by.join(' ')}]`).join(' ') : ''}`);
    if (has('bars')) {
      r.rhythms.forEach((x, i) => console.log(`  ${i + 1}. ${x.bars.map(([p, q]) => `${p}-${q - 1}`).join(', ')}   ${x.figure}${i ? `   [${x.by.join(' ')}]` : ''}`));
      for (const m of marksOf(track, track.bars)) console.log(`  rim ${m.kind} ${m.from}-${m.to} ${m.label}`);
    }
  }
  const hist: Record<number, number> = {};
  for (const c of counts) hist[c] = (hist[c] ?? 0) + 1;
  const sorted = [...counts].sort((x, y) => x - y);
  console.log(`themes ${counts.length}; rhythms: mean ${(counts.reduce((x, y) => x + y, 0) / counts.length).toFixed(2)}, median ${sorted[Math.floor(sorted.length / 2)]}; ${Object.entries(hist).map(([k, v]) => `${k}: ${v}`).join(', ')}; 3 or more ${counts.filter((c) => c >= 3).length}; rim marks ${(marks / counts.length).toFixed(1)} a theme, ${(marked16 / n16).toFixed(2)} per 16 bars`);
}
