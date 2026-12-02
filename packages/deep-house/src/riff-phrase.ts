// **A riff family's own phrase** (round breaks-leftovers, 11-11). A place's riff family stood in for the struck lane's
// voice and played that lane's figure on its root: a piano's or a stab's notes, every stroke the same kind. A riff is a
// phrase of two kinds of stroke: the open one that rings and carries the pitch, and the short one under the palm that
// carries the time, with rests between and a pickup into the bar line.
//
// Where a family of a place's voices carries a `phrase` table (`recipes/arrangement/place-voices.json`), this writes the
// lane's bars again as that grammar: a cell of one or two bars; the open strokes on the one and on a few drawn places of
// the bar (the kit's own kicks first), most on the bar's home (the chord's root in the family's register), the rest on
// the two tones the theme drew for its riff; the muted strokes written (`p.mute`, never inferred from a note's length)
// on the home, in runs into the open ones; a rest kept in every bar; a pickup into the cell's line; every fourth bar's
// second half an answer. Each theme draws its own cell off a stream of its own; the birds the row names lean it (how
// many strokes and how far from home, the cell's length, how much the answers and the sections vary).
//
// Only the bars the lane already plays are written, and only inside them: an entry or a drop-out the theme laid keeps
// its silence (a bar whose strokes are a rare part of the lane's usual bar is written only where that part sounds). The
// open strokes take the velocity the lane's accents had, and the lane the level it stood at. Nothing here names a genre, a place, a seed or a record.
import { Rng } from './rng.ts';
import { chordAtBar, type Progression } from './theory.ts';

/**
 * A drawn stroke: its sixteenth, its pitch over the bar's home (semitones), open or muted, how many sixteenths an open one
 * may ring, its strength (1 the accent); `raw`, its semitones as they are (a half step or a flat fifth off the key), and
 * `up`, a stroke that may stand an octave over the family's register (the home's octave as a hit); `acc`, a muted
 * stroke that keeps its own strength (a kick's chug), not its place in a run; `walk`, a note of a line by half steps
 * whose widest step is that many semitones (where the line would climb over the register it runs under the home instead).
 */
interface Stroke { step: number; semis: number; open: boolean; ring: number; vel: number; raw?: boolean; up?: boolean; acc?: boolean; walk?: number }
type Token = 'home' | 'tone' | 'other' | 'under';
/** A written answer's stroke: `[step, 'o' | 'm', token, ring, strength]`. */
type AnswerNote = readonly [number, 'o' | 'm', Token, number, number];
interface Lean { bird: string; from: number; to: number }
export interface PhraseRow {
  /** the birds: how many strokes and how far from home; the cell's length; how much the answers and the sections vary */
  density: Lean; length: Lean; variation: Lean;
  /** the chance of a two-bar cell, at the length's `from` and `to` */
  twoBar: readonly [number, number];
  /** open and muted strokes a bar, along the density */
  open: readonly [number, number]; muted: readonly [number, number];
  /** where an open stroke may stand: a weight a sixteenth; a place the kit kicks on weighs `onKick` times more */
  positions: readonly number[]; onKick: number;
  /** the share of the open strokes off the home, along the density (one a cell at the least: a riff is a figure, not a pulse); the tones a theme draws its two from (`[semitones, weight]`, each folded into the family's register: a tone over it sounds an octave under); the tone under the home the pickup takes */
  away: readonly [number, number]; tones: ReadonlyArray<readonly [number, number]>; under: number;
  /** sixteenths an open stroke rings at the most; a muted stroke's length, of a sixteenth; the sixteenths kept empty in a bar at the least */
  ring: number; mutedLen: number; rest: number;
  /** a muted stroke's strength against the accent, at a run's start and at its end; an open stroke's off the one */
  vel: { muted: readonly [number, number]; open: number };
  /** the lane's level kept: an open stroke's loudness against a muted one's at the same velocity, and the seconds under which the family's voices play a note under the palm by themselves (their rows' `muteUnder`) */
  level: { open: number; palm: number };
  /** the pickup into the cell's line: its chance along the density */
  pickup: readonly [number, number];
  /** the answers: every `answerEvery` bars the second half of the bar is one of them; how many a theme keeps along the variation (one, two in turn, a new one each time) */
  answerEvery: number; answers: ReadonlyArray<{ id: string; w: number; notes: readonly AnswerNote[] }>;
  /** small things moved in the cell from the second section on, along the variation */
  mutations: readonly [number, number];
  /** a theme a held layer leads (the plan's `heldLeads`) keeps the lane's own figure: there the riff is the motor under the pads, not a phrase over them */
  heldLedFigure?: boolean;
  /** the grammar the cell is drawn by (`GRAMMARS`; absent, the strokes above) and each grammar's own numbers */
  grammar?: Grammar;
  grammars?: Partial<GrammarRows>;
  /** the grammar drawn by the birds (round riff-birds), and the sparse phrases' own (`GrammarDraw`) */
  birds?: GrammarDraw;
}

/**
 * **The birds draw the grammar** (round riff-birds, 11-26). A die off the theme's own stream picks the main riff's grammar
 * from `pool`, each weighted by its row's `w` (the owner's score) and by how near the birds stand to the grammar's stand,
 * the way a place's band scene is drawn: `w * exp(-d^2 / 2 sigma^2)`, `d` over the birds the pool names, a bird a stand
 * says nothing on standing at `centre` (the place's own). Where the arrangement thins out (`breaks`), the riff plays a
 * second grammar of `breaks.pool`, drawn by the same stands: an arrangement phrase whose riff bars have the bass in
 * `bass` of them at the most and `others` other pitched lanes at the most (a lane counts where it sounds in `lane` of
 * the bars), the drums aside, and the riff in `least` of its bars at the least; a theme whose riff plays in such phrases
 * only keeps its main riff. The break riff plays the main riff's two tones and cell length on the same homes.
 */
export interface GrammarDraw {
  sigma: number;
  centre: Readonly<Record<string, number>>;
  pool: ReadonlyArray<{ grammar: Grammar; w: number; at: Readonly<Record<string, number>>; why?: string }>;
  breaks?: { pool: readonly Grammar[]; bass: number; others: number; lane: number; least: number; why?: string };
}
/** The pool's odds where the birds stand (`only`: the grammars a draw may take). */
export function grammarOdds(D: GrammarDraw, birds: Readonly<Partial<Record<string, number>>>, only?: readonly Grammar[]): Array<{ v: Grammar; w: number }> {
  const axes = [...new Set([...Object.keys(D.centre), ...D.pool.flatMap((g) => Object.keys(g.at))])];
  const near = (at: Readonly<Record<string, number>>): number => axes.reduce((n, b) => {
    const c = D.centre[b] ?? 0.5, x = (birds[b] ?? c) - (at[b] ?? c);
    return n + x * x;
  }, 0);
  const out = D.pool.filter((g) => !only || only.includes(g.grammar)).map((g) => ({ v: g.grammar, w: g.w * Math.exp(-near(g.at) / (2 * D.sigma * D.sigma)) }));
  const sum = out.reduce((n, x) => n + x.w, 0) || 1;
  return out.map((x) => ({ v: x.v, w: x.w / sum }));
}

/**
 * **The grammars a cell can be drawn by** (round riff-nu, 11-24). Each keeps what the phrase around the cell does (the
 * cell's length, the theme's two tones, the answers, the sections' small moves, the lane's window and level) and draws
 * the bars of the cell its own way:
 *   chug     the riff locked to the kit: a stroke on every kick, palm-muted sixteenths leading into each and trailing out,
 *            the snare and the sixteenth after it left silent;
 *   dark     the strokes drawn as ever, the tones off the home a flat fifth and a flat second over it, out of the key;
 *   walk     the home chugged, then a line by half steps: away from the home and back into it on the next one, the home
 *            muted between the line's notes where the density allows;
 *   pop      the low home chugged under the palm, its octave struck open on the off sixteenths;
 *   bounce   accents grouped in threes across the four (3+3+2, 3+3+3+3+4, ...), the groups filled under the palm;
 *   hits     two or three open strokes a bar, at full strength, each ringing to the next, on the kicks first, no palm;
 *   grind    the home under the palm on every sixteenth (or eighth), open accents on the kicks, the bar's end a breath;
 *   stops    a call in the bar's first half and a hole after it, one push on the last sixteenths into the next bar.
 */
export const GRAMMARS = ['strokes', 'chug', 'dark', 'walk', 'pop', 'bounce', 'hits', 'grind', 'stops'] as const;
export type Grammar = typeof GRAMMARS[number];
type Range = readonly [number, number];
interface GrammarRows {
  chug: { lead: Range; trail: Range; openKicks: Range };
  dark: { tones: ReadonlyArray<readonly [number, number]>; away: Range };
  walk: { notes: Range; between: Range };
  pop: { pops: Range; muted: Range; positions: readonly number[] };
  bounce: { groups: ReadonlyArray<readonly number[]>; fill: Range };
  hits: { hits: Range; ring: number; spacing: number };
  grind: { accents: Range; stop: number };
  stops: { call: Range; muted: Range };
}
/**
 * Which riff plays: the row's. A row with `birds` draws the main riff by the birds, and with `birds.breaks` the sparse
 * phrases' riff too (the owner, 11-26, on the break riffs: "the riffs are good let's merge it"); a row without them plays
 * its `grammar` (absent: the strokes). A lab (`globalThis.__riffNuLab`: a grammar's name, `birds` or `breaks`) overrides it.
 */
function modeOf(R: PhraseRow): { fixed: Grammar; birds: boolean; breaks: boolean } {
  const lab = (globalThis as { __riffNuLab?: unknown }).__riffNuLab;
  const v = typeof lab === 'string' ? lab : R.birds ? (R.birds.breaks ? 'breaks' : 'birds') : R.grammar ?? 'strokes';
  if ((v === 'birds' || v === 'breaks') && R.birds) return { fixed: 'strokes', birds: true, breaks: v === 'breaks' };
  return { fixed: (GRAMMARS as readonly string[]).includes(v as string) ? v as Grammar : 'strokes', birds: false, breaks: false };
}

interface Ev { t: number; voice: string; layer?: string; bar?: number; p?: Record<string, unknown> & { midi?: number; dur?: number; gain?: number; vel?: number } }
interface TrackFacts {
  events: unknown[];
  key?: { root?: number; scale?: readonly number[] };
  progression?: Progression;
  arrangement?: { sections?: Array<{ kind: string; startBar: number; bars: number; phrases?: Array<{ startBar: number }> }> };
}
export interface RiffPhraseRead { cellBars: number; /** the gain the phrase's notes took to stand where the lane stood */ db: number; open: number; muted: number; tones: number[]; answers: string[]; bars: number; written: number;
  /** a grammar other than the strokes: its name, and the highest note it wrote (the register's fold leaves the home's octave over it) */
  grammar?: Grammar; top?: number;
  /** drawn by the birds: the pool's odds where they stand; the sparse phrases' grammar and its odds; the lane's runs, `[first bar, last bar + 1, grammar]` */
  odds?: Record<string, number>; break?: Grammar; breakOdds?: Record<string, number>; parts?: Array<[number, number, Grammar]> }
/** What the pass wrote: the lane's old notes to take out, the phrase's to put in, and what it drew. */
export interface RiffPhraseOut { replaced: Set<unknown>; written: unknown[]; read: RiffPhraseRead }

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const lerp = (r: readonly [number, number], x: number): number => r[0] + (r[1] - r[0]) * clamp01(x);
const mod12 = (x: number): number => ((x % 12) + 12) % 12;
const along = (l: Lean, birds: Readonly<Partial<Record<string, number>>>): number => clamp01(((birds[l.bird] ?? l.from) - l.from) / Math.max(1e-6, l.to - l.from));

/** The nearest semitone over home that sits in the key's scale (down first on a tie). */
function inScale(semis: number, home: number, key: { root: number; scale: readonly number[] }): number {
  for (const d of [0, -1, 1, -2, 2]) if (key.scale.includes(mod12(home + semis + d - key.root))) return semis + d;
  return semis;
}

/** `k` distinct picks by weight. */
function drawSome<T>(r: Rng, cands: Array<{ v: T; w: number }>, k: number, ok: (v: T, had: T[]) => boolean): T[] {
  const pool = cands.filter((c) => c.w > 0);
  const out: T[] = [];
  while (out.length < k && pool.length) {
    const v = r.weighted(pool);
    pool.splice(pool.findIndex((p) => p.v === v), 1);
    if (ok(v, out)) out.push(v);
  }
  return out;
}

/** The longest run of empty sixteenths in a bar (an open stroke's ring is not empty). */
function longestRest(bar: Stroke[]): number {
  const full = new Array<boolean>(16).fill(false);
  for (const s of bar) for (let i = 0; i < (s.open ? Math.max(1, s.ring) : 1); i++) if (s.step + i < 16) full[s.step + i] = true;
  let best = 0, run = 0;
  for (const f of full) { run = f ? 0 : run + 1; best = Math.max(best, run); }
  return best;
}

/** One bar of a cell: the open strokes, the muted runs into them, a rest. `tones` are the theme's two (semitones over home). */
function drawBar(r: Rng, R: PhraseRow, d: number, tones: readonly [number, number], kicked: ReadonlySet<number>): Stroke[] {
  const nOpen = Math.max(2, Math.round(lerp(R.open, d) + r.float(-0.4, 0.4)));
  // the open strokes: the one, then drawn places two sixteenths apart or more (the string rings through the next sixteenth)
  const opens = [0, ...drawSome(r, R.positions.map((w, s) => ({ v: s, w: s === 0 ? 0 : w * (kicked.has(s) ? R.onKick : 1) })), nOpen - 1,
    (s, had) => [0, ...had].every((x) => Math.abs(x - s) >= 2))].sort((a, b) => a - b);
  const away = lerp(R.away, d);
  const bar: Stroke[] = opens.map((step, i) => ({ step, open: true, ring: R.ring, vel: step === 0 ? 1 : R.vel.open,
    semis: i === 0 || !r.chance(away) ? 0 : r.chance(0.65) ? tones[0] : tones[1] }));
  // the muted strokes on the home: the sixteenths just before an open stroke first (a run into it), the eighths next;
  // never the sixteenth after an open stroke (it rings)
  const nMuted = Math.max(0, Math.round(lerp(R.muted, d) + r.float(-0.5, 0.5)));
  const free = (s: number): boolean => !opens.includes(s) && !opens.includes(s - 1);
  const muted = drawSome(r, Array.from({ length: 16 }, (_, s) => ({ v: s, w: !free(s) ? 0 : opens.includes(s + 1) || s === 15 ? 2.2 : s % 2 === 0 ? 1.2 : 0.7 })), nMuted, () => true);
  for (const step of muted) bar.push({ step, open: false, ring: 0, vel: 0, semis: 0 });
  bar.sort((a, b) => a.step - b.step);
  return rested(shaped(bar, R), R);
}

/** The strokes' lengths and strengths: an open stroke rings to the next stroke; a muted run grows into the stroke it leads to. */
function shaped(bar: Stroke[], R: PhraseRow): Stroke[] {
  const out = bar.map((s) => ({ ...s }));
  for (let i = 0; i < out.length; i++) {
    const s = out[i], next = out[i + 1]?.step ?? 16 + 2;
    if (s.open) { s.ring = Math.max(1, Math.min(s.ring || R.ring, next - s.step)); continue; }
    if (s.acc) continue;
    // a muted stroke: how far it stands from the end of its run (the stroke before an open one is the run's loudest)
    let run = 0;
    while (out[i + run + 1] && !out[i + run + 1].open && out[i + run + 1].step === out[i + run].step + 1) run++;
    s.vel = +(R.vel.muted[1] - (R.vel.muted[1] - R.vel.muted[0]) * Math.min(1, run / 3)).toFixed(3);
  }
  return out;
}

/** A rest kept: muted strokes taken out (the ones that open the longest hole first) until `rest` sixteenths stand empty in a row. */
function rested(bar: Stroke[], R: PhraseRow): Stroke[] {
  let out = bar;
  while (longestRest(out) < R.rest) {
    const muted = out.filter((s) => !s.open);
    if (!muted.length) {
      // only open strokes left: the longest ring gives a sixteenth back
      const o = [...out].filter((s) => s.open && s.ring > 2).sort((a, b) => b.ring - a.ring)[0];
      if (!o) break;
      o.ring -= 1;
      continue;
    }
    const best = muted.map((m) => ({ m, n: longestRest(out.filter((s) => s !== m)) })).sort((a, b) => b.n - a.n || b.m.step - a.m.step)[0];
    out = out.filter((s) => s !== best.m);
  }
  return shaped(out, R);
}

/** A small thing moved in a bar: an open stroke's pitch between the home and a tone, or a muted stroke a sixteenth along. */
function mutate(r: Rng, bar: Stroke[], R: PhraseRow, tones: readonly [number, number], raw = false): Stroke[] {
  const out = bar.map((s) => ({ ...s }));
  const opens = out.filter((s) => s.open && s.step !== 0 && !s.up), muted = out.filter((s) => !s.open);
  if (opens.length && (r.chance(0.6) || !muted.length)) {
    const o = r.pick(opens);
    o.semis = o.semis === 0 ? r.pick(tones) : 0;
    if (raw) o.raw = true;
  } else if (muted.length) {
    const m = r.pick(muted), s = m.step + (r.chance(0.5) ? 1 : -1);
    if (s > 0 && s < 16 && !out.some((x) => x.step === s) && !out.some((x) => x.open && x.step === s - 1)) m.step = s;
    out.sort((a, b) => a.step - b.step);
  }
  return rested(shaped(out, R), R);
}

const O = (step: number, ring: number, vel: number, semis = 0, more: Partial<Stroke> = {}): Stroke => ({ step, semis, open: true, ring, vel, ...more });
const M = (step: number): Stroke => ({ step, semis: 0, open: false, ring: 0, vel: 0 });
/** The bar's strokes, one a sixteenth (the first written wins), in order. */
const one = (bar: Stroke[]): Stroke[] => { const seen = new Set<number>(); return bar.filter((s) => s.step >= 0 && s.step < 16 && !seen.has(s.step) && !!seen.add(s.step)).sort((a, b) => a.step - b.step); };

/**
 * A cell drawn by a grammar other than the strokes (`GRAMMARS`): its bars, its two tones and whether they stand off the
 * key. `kicked` and `backbeat` are the sixteenths the kit's kicks and its snare or clap stand on in most of the lane's bars.
 */
function grammarCell(G: Exclude<Grammar, 'strokes'>, r: Rng, R: PhraseRow, d: number, cellBars: number, kicked: ReadonlySet<number>, backbeat: ReadonlySet<number>,
  given?: { tones: readonly [number, number]; raw: boolean }): { cell: Stroke[][]; tones: readonly [number, number]; raw: boolean } {
  const T = (R.grammars ?? {}) as Partial<GrammarRows>;
  // (a second grammar of the same theme, the break's, plays the main riff's two tones: `given`)
  let tones: readonly [number, number], raw: boolean;
  if (given) ({ tones, raw } = given);
  else {
    const pool = (G === 'dark' ? T.dark!.tones : R.tones).map(([v, w]) => ({ v, w }));
    const t1 = r.weighted(pool), t2 = r.weighted(pool.filter((x) => x.v !== t1));
    tones = [t1, t2] as const; raw = G === 'dark';
  }
  const kicks = [...new Set([0, ...kicked])].sort((a, b) => a - b);
  const snares = backbeat.size ? [...backbeat] : [4, 12];
  const cell: Stroke[][] = [];
  const groups = G === 'bounce' ? r.pick(T.bounce!.groups) : [];
  for (let b = 0; b < cellBars; b++) {
    const tone = tones[b % 2];
    let bar: Stroke[] = [];
    if (G === 'chug') {
      // every kick a stroke (the one open, the rest open by the density's share, else under the palm at the accent's
      // strength); palm-muted sixteenths lead into each kick and trail out of it; the snare and the sixteenth after it silent
      const C = T.chug!, stops = new Set(snares.flatMap((s) => [s, s + 1]));
      const lead = Math.round(lerp(C.lead, d)), trail = Math.round(lerp(C.trail, d));
      const at = new Set<number>();
      for (const k of kicks) { bar.push(k === 0 || r.chance(lerp(C.openKicks, d)) ? O(k, 2, k === 0 ? 1 : R.vel.open) : { ...M(k), vel: 0.9, acc: true }); at.add(k); }
      for (const k of [...kicks, 16]) for (let i = 1; i <= lead; i++) { const s = k - i; if (s < 0 || at.has(s) || stops.has(s)) break; bar.push(M(s)); at.add(s); }
      for (const k of kicks) for (let i = 1; i <= trail; i++) { const s = k + i; if (s > 15 || at.has(s) || stops.has(s)) break; bar.push(M(s)); at.add(s); }
      // one stroke a bar off the one on the bar's tone: the last open one, else the last kick opened
      bar = one(bar);
      const o = bar.filter((s) => s.open && s.step !== 0).pop() ?? bar.filter((s) => kicks.includes(s.step) && s.step !== 0).pop();
      if (o) { o.open = true; o.ring = 2; o.vel = R.vel.open; o.semis = tone; }
    } else if (G === 'dark') {
      bar = drawBar(r, { ...R, away: T.dark!.away }, d, tones, kicked).map((s) => (s.semis !== 0 ? { ...s, raw: true } : s));
    } else if (G === 'walk') {
      // the first half the home: the one open, the sixteenths after it under the palm; the second half the line by half
      // steps (eighths), away from the home in the first bar of a two-bar cell and back into it in the last (a one-bar
      // cell walks down into the next one); the home under the palm between the line's notes where the density allows
      const W = T.walk!, n = Math.round(lerp(W.notes, d)), between = r.chance(lerp(W.between, d));
      bar.push(O(0, 2, 1));
      for (let s = 2; s < 16 - 2 * n - 1; s++) if (s % 2 === 0 || d > 0.6) bar.push(M(s));
      const down = cellBars === 1 || b === cellBars - 1;
      for (let i = 0; i < n; i++) {
        const step = 16 - 2 * (n - i), semis = down ? n - i : i + 1;
        bar.push(O(step, 1, R.vel.open, semis, { raw: true, walk: n }));
        if (between) bar.push(M(step + 1));
      }
    } else if (G === 'pop') {
      // the one the low home ringing; the octave over it struck open on drawn off sixteenths, two apart or more; the
      // rest of the bar the home under the palm, in runs into each pop; the cell's last bar pops its tone once
      const P = T.pop!, nPop = Math.max(1, Math.round(lerp(P.pops, d) + r.float(-0.4, 0.4)));
      const pops = drawSome(r, P.positions.map((w, s) => ({ v: s, w: s < 2 ? 0 : w })), nPop, (s, had) => had.every((x) => Math.abs(x - s) >= 2)).sort((a, b) => a - b);
      bar.push(O(0, 2, 1));
      pops.forEach((s, i) => bar.push(O(s, 1, R.vel.open, b === cellBars - 1 && i === pops.length - 1 && cellBars > 1 ? tone + 12 : 12, { up: true })));
      const nMuted = Math.round(lerp(P.muted, d));
      const free = Array.from({ length: 16 }, (_, s) => s).filter((s) => s > 1 && !pops.includes(s));
      const muted = drawSome(r, free.map((s) => ({ v: s, w: pops.includes(s + 1) ? 2.5 : s % 2 === 0 ? 1.2 : 0.8 })), nMuted, () => true);
      for (const s of muted) bar.push(M(s));
    } else if (G === 'bounce') {
      // the theme's grouping: an accent at each group's start (the home; the cell's tone on its third group in the first
      // bar and its fifth in the second), the group's other sixteenths under the palm by the density
      const B = T.bounce!;
      let s = 0;
      groups.forEach((g, i) => {
        const toneHere = (b === 0 && i === 2) || (b === 1 && i === Math.min(4, groups.length - 1));
        bar.push(O(s, Math.min(3, g), s === 0 ? 1 : R.vel.open, toneHere ? tone : 0));
        for (let k = 1; k < g; k++) if (r.chance(lerp(B.fill, d))) bar.push(M(s + k));
        s += g;
      });
    } else if (G === 'hits') {
      // two or three open strokes, at full strength, ringing to the next: the one, then the kicks first, `spacing` apart
      const H = T.hits!, n = Math.round(lerp(H.hits, d) + r.float(-0.3, 0.3));
      const apart = (s: number, had: number[]): boolean => [0, ...had].every((x) => Math.abs(x - s) >= H.spacing);
      const onKicks = drawSome(r, kicks.filter((k) => k !== 0).map((k) => ({ v: k, w: 1 })), n - 1, apart);
      const picks = [...onKicks, ...drawSome(r, R.positions.map((w, s) => ({ v: s, w: s === 0 || kicked.has(s) ? 0 : w })), n - 1 - onKicks.length, (s, had) => apart(s, [...onKicks, ...had]))].sort((a, b) => a - b);
      bar.push(O(0, H.ring, 1));
      picks.forEach((s, i) => bar.push(O(s, H.ring, 1, i === picks.length - 1 && r.chance(0.7) ? tone : 0)));
    } else if (G === 'grind') {
      // the home under the palm on every sixteenth (every eighth under half the density), open accents on the one and
      // the kicks (one on the bar's tone), the last `stop` sixteenths a breath
      const Gr = T.grind!, every = d >= 0.5 ? 1 : 2, nAcc = Math.round(lerp(Gr.accents, d));
      const acc = [0, ...drawSome(r, kicks.filter((k) => k !== 0 && k < 16 - Gr.stop).map((k) => ({ v: k, w: 1 })), nAcc - 1, () => true)].sort((a, b) => a - b);
      acc.forEach((s, i) => bar.push(O(s, 1, s === 0 ? 1 : R.vel.open, i === acc.length - 1 && i > 0 ? tone : 0)));
      for (let s = 1; s < 16 - Gr.stop; s++) if (s % every === 0 || kicked.has(s)) bar.push(M(s));
    } else if (G === 'stops') {
      // the call: the bar's first `call` sixteenths (the one open, a run under the palm, the bar's tone struck once);
      // then a hole; one push on the last sixteenths into the next bar (not in the cell's last bar of two: its hole runs on)
      const S = T.stops!, len = Math.round(lerp(S.call, d)), nM = Math.round(lerp(S.muted, d));
      bar.push(O(0, 2, 1));
      const toneAt = r.pick([3, 4, 5, 6].filter((s) => s < len - 1));
      bar.push(O(toneAt, 2, R.vel.open, tone));
      const free = Array.from({ length: len }, (_, s) => s).filter((s) => s > 0 && s !== toneAt);
      for (const s of drawSome(r, free.map((s) => ({ v: s, w: s === toneAt - 1 || s === len - 1 ? 2.2 : 1 })), nM, () => true)) bar.push(M(s));
      if (!(cellBars === 2 && b === 1)) bar.push(O(r.chance(0.5) ? 14 : 15, 2, R.vel.open, r.chance(0.5) ? 0 : tones[(b + 1) % 2]));
    }
    cell.push(rested(shaped(one(bar), R), R));
  }
  // (the main riff's tones off the key stay off it here too)
  if (given?.raw) for (const bar of cell) for (const s of bar) if (s.semis !== 0 && !s.up) s.raw = true;
  return { cell, tones, raw };
}

/**
 * The pass: the bars the family's voice plays written again as its phrase (the caller takes the old notes out and puts the new in).
 * @param voice the family's voice as the lane plays it
 * @param register the family's register: a bar's home is the chord's root folded into it
 * @param seed the theme's seed (the phrase draws off `<seed>::riff-phrase`)
 * @param birds the birds the row's leans read
 * @param beat seconds a beat
 */
export function riffPhrase(track: TrackFacts, voice: string, R: PhraseRow, register: readonly [number, number], seed: string, birds: Readonly<Partial<Record<string, number>>>, beat: number): RiffPhraseOut | null {
  const events = track.events as Ev[];
  const bs = 4 * beat, st = beat / 4;
  const line = events.filter((e) => e.voice === voice && typeof e.p?.midi === 'number');
  if (!line.length || !R.answers?.length) return null;
  const key = { root: Number(track.key?.root ?? 0), scale: track.key?.scale ?? [0, 2, 3, 5, 7, 8, 10] };
  const barOf = (t: number): number => Math.floor(t / bs + 1e-6);
  const stepOf = (e: Ev): number => Math.max(0, Math.min(15, Math.round((e.t - barOf(e.t) * bs) / st)));
  const byBar = new Map<number, Ev[]>();
  for (const e of line) { const b = barOf(e.t); (byBar.get(b) ?? byBar.set(b, []).get(b)!).push(e); }
  // the lane's usual bar (the sixteenths its strokes stand on, the commonest) and the kit's usual kicks under it
  const sig = (es: Ev[]): string => [...new Set(es.map(stepOf))].sort((a, b) => a - b).join(',');
  const sigs = new Map<string, number>();
  for (const es of byBar.values()) sigs.set(sig(es), (sigs.get(sig(es)) ?? 0) + 1);
  const usual = new Set([...sigs].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number));
  const kickAt = new Array<number>(16).fill(0);
  for (const e of events) if (e.layer === 'kick' && byBar.has(barOf(e.t))) kickAt[stepOf(e)]++;
  const kicked = new Set(kickAt.map((n, s) => (n >= 0.4 * byBar.size ? s : -1)).filter((s) => s >= 0));
  // the accent: where the lane's own strokes' upper velocities stood
  const vels = line.map((e) => Number(e.p?.vel ?? 0.8)).sort((a, b) => a - b);
  const accent = vels[Math.min(vels.length - 1, Math.floor(vels.length * 0.75))];

  const d = along(R.density, birds), len = along(R.length, birds), vary = along(R.variation, birds);
  const r = new Rng(`${seed}::riff-phrase`);
  const cellBars = r.chance(lerp(R.twoBar, len)) ? 2 : 1;
  const mode = modeOf(R), D = R.birds;
  // the main riff's grammar: the birds' die (`<seed>::riff-grammar`), else the build's, the lab's or the row's
  const odds = mode.birds && D ? grammarOdds(D, birds) : null;
  const G: Grammar = odds ? new Rng(`${seed}::riff-grammar`).weighted(odds) : mode.fixed;
  // the sixteenths the kit's snare or clap stands on in most of the lane's bars (a grammar's stops)
  const snareAt = new Array<number>(16).fill(0);
  if (G !== 'strokes' || mode.breaks) for (const e of events) if ((e.layer === 'snare' || e.layer === 'clap') && byBar.has(barOf(e.t))) snareAt[stepOf(e)]++;
  const backbeat = new Set(snareAt.map((n, s) => (n >= 0.4 * byBar.size ? s : -1)).filter((s) => s >= 0));
  const drawn = G === 'strokes' ? null : grammarCell(G, r, R, d, cellBars, kicked, backbeat);
  // the theme's two tones
  const pool = R.tones.map(([v, w]) => ({ v, w }));
  const t1 = drawn ? drawn.tones[0] : r.weighted(pool), t2 = drawn ? drawn.tones[1] : r.weighted(pool.filter((x) => x.v !== t1));
  const tones = [t1, t2] as const, raw = !!drawn?.raw;
  const cell: Stroke[][] = drawn ? drawn.cell : [drawBar(r, R, d, tones, kicked)];
  if (cellBars === 2 && !drawn) {
    // the second bar answers the first: its first half kept, its second drawn again
    const second = drawBar(r, R, d, tones, kicked);
    const kept = cell[0].filter((s) => s.step < 8), drawn = second.filter((s) => s.step >= 8 && !(s.step === 8 && kept.some((k) => k.open && k.step === 7)));
    // (the answering half has an open stroke of its own: where the draw left it none, its first muted stroke opens, or the half bar's line is struck)
    if (!drawn.some((s) => s.open)) {
      const m = drawn.find((s) => !s.open && !drawn.some((x) => x.step === s.step + 1));
      if (m) { m.open = true; m.ring = R.ring; m.vel = R.vel.open; } else if (!kept.some((k) => k.step === 7)) drawn.unshift({ step: 8, semis: 0, open: true, ring: R.ring, vel: R.vel.open });
    }
    cell.push(rested(shaped([...kept, ...drawn].sort((a, b) => a.step - b.step), R), R));
  }
  // a riff is a figure: one open stroke of the cell off the home at the least (the last one off the one: the phrase leans out, the next line brings it home)
  const figured = (c: Stroke[][]): void => {
    if (c.some((bar) => bar.some((s) => s.open && s.semis !== 0))) return;
    const o = c[cellBars - 1].filter((s) => s.open && s.step !== 0).pop() ?? c[0].filter((s) => s.open && s.step !== 0).pop();
    if (o) { o.semis = tones[0]; if (raw) o.raw = true; }
  };
  figured(cell);
  // the pickup into the cell's line: a tone under the home on the bar's last eighth, or two muted sixteenths (the
  // strokes' grammar only: the others write their bar's end themselves)
  if (!drawn && r.chance(lerp(R.pickup, d))) {
    const last = cell[cellBars - 1].filter((s) => s.step < 13 || (s.step === 13 && !s.open));
    const openUp = r.chance(0.5);
    cell[cellBars - 1] = shaped(openUp ? [...last.filter((s) => s.step < 13), { step: 14, semis: R.under, open: true, ring: 2, vel: R.vel.open }]
      : [...last, { step: 14, semis: 0, open: false, ring: 0, vel: 0 }, { step: 15, semis: 0, open: false, ring: 0, vel: 0 }], R);
  }
  // the answers the theme keeps: one, two in turn, or a new one each time (the variation); a grammar may write its own
  const answersOf = (g: Grammar): Array<{ v: PhraseRow['answers'][number]; w: number }> =>
    ((g !== 'strokes' && (R.grammars as Record<string, { answers?: PhraseRow['answers'] }> | undefined)?.[g]?.answers) || R.answers).map((a) => ({ v: a, w: a.w }));
  const answers = answersOf(G);
  const kept = [r.weighted(answers), r.weighted(answers)];

  // **The break's riff** (round riff-birds): the arrangement's phrases (a section's `phrases`, else the section) whose
  // riff bars are sparse take a second grammar, drawn by the same stands off a stream of its own; its cell is drawn off
  // another, on the main riff's tones and cell length. The switch stands on a phrase's line, never inside one.
  const B = mode.breaks ? D?.breaks : undefined;
  const sparse = new Set<number>();
  let breakOdds: Array<{ v: Grammar; w: number }> | null = null, Gb: Grammar | null = null;
  let breakCell: Stroke[][] | null = null, breakKept: typeof kept | null = null, breakAnswers: typeof answers | null = null;
  if (B) {
    const secs = track.arrangement?.sections ?? [];
    const units = secs.flatMap((sec) => {
      const starts = (sec.phrases?.length ? sec.phrases.map((p) => p.startBar) : [sec.startBar]).filter((b) => b >= sec.startBar && b < sec.startBar + sec.bars).sort((a, b) => a - b);
      if (!starts.length || starts[0] !== sec.startBar) starts.unshift(sec.startBar);
      return starts.map((from, i) => [from, starts[i + 1] ?? sec.startBar + sec.bars] as const);
    });
    // a pitched event sounds in a bar where it starts in it or rings into it
    const pitched = events.filter((e) => typeof e.p?.midi === 'number' && e.voice !== voice);
    const soundsIn = (e: Ev, b: number): boolean => e.t < (b + 1) * bs - 1e-6 && e.t + Number(e.p?.dur ?? 0) > b * bs + 1e-6;
    const read: Array<{ bars: number[]; sparse: boolean }> = [];
    for (const [from, to] of units) {
      const bars = Array.from({ length: to - from }, (_, i) => from + i).filter((b) => byBar.has(b));
      if (!bars.length) continue;
      const share = (list: Ev[]): number => bars.filter((b) => list.some((e) => soundsIn(e, b))).length / bars.length;
      const inUnit = pitched.filter((e) => e.t < to * bs && e.t + Number(e.p?.dur ?? 0) > from * bs);
      const lanes = new Map<string, Ev[]>();
      for (const e of inUnit) (lanes.get(e.layer ?? e.voice) ?? lanes.set(e.layer ?? e.voice, []).get(e.layer ?? e.voice)!).push(e);
      const bass = share(lanes.get('bass') ?? []);
      const others = [...lanes].filter(([k, list]) => k !== 'bass' && share(list) >= B.lane).length;
      read.push({ bars, sparse: bars.length >= B.least && bass <= B.bass && others <= B.others });
    }
    // (a phrase the riff plays fewer than `least` bars of goes with the phrase it runs into, else the one it runs out of:
    // a bar or two of the riff is a pickup or a tail, never a riff of its own)
    read.forEach((u, i) => {
      if (u.bars.length >= B.least) return;
      const next = read[i + 1], prev = read[i - 1];
      if (next && next.bars[0] === u.bars[u.bars.length - 1] + 1 && next.bars.length >= B.least) u.sparse = next.sparse;
      else if (prev && prev.bars[prev.bars.length - 1] === u.bars[0] - 1 && prev.bars.length >= B.least) u.sparse = prev.sparse;
    });
    for (const u of read) if (u.sparse) for (const b of u.bars) sparse.add(b);
    // (a break riff answers a main one: a theme whose riff plays in sparse phrases only plays its main riff there)
    if (sparse.size && sparse.size < byBar.size) {
      breakOdds = grammarOdds(D!, birds, B.pool);
      if (breakOdds.length) Gb = new Rng(`${seed}::riff-grammar:break`).weighted(breakOdds);
      if (Gb && Gb !== G && Gb !== 'strokes') {
        const rb = new Rng(`${seed}::riff-phrase:break`);
        breakCell = grammarCell(Gb, rb, R, d, cellBars, kicked, backbeat, { tones, raw }).cell;
        figured(breakCell);
        breakAnswers = answersOf(Gb);
        breakKept = [rb.weighted(breakAnswers), rb.weighted(breakAnswers)];
      }
    }
  }
  const partOf = (bar: number): 'main' | 'break' => (breakCell && sparse.has(bar) ? 'break' : 'main');
  const used = new Set<string>();

  const homeOf = (bar: number, olds: Ev[]): number => {
    let pc: number;
    try { pc = mod12(chordAtBar(track.progression as Progression, bar).rootMidi); } catch { pc = mod12(Math.min(...olds.map((e) => e.p!.midi as number))); }
    let m = pc + 12 * Math.floor(register[0] / 12);
    while (m < register[0]) m += 12;
    while (m > register[1]) m -= 12;
    return m;
  };
  const pitch = (home: number, semis: number, s?: Stroke): number => {
    let m = home + (semis === 0 ? 0 : s?.raw ? (s.walk && home + s.walk > register[1] ? -semis : semis) : inScale(semis, home, key));
    // (a tone stays in the family's register: over it, an octave down; the pickup's tone may stand under the home; the
    // home's octave struck as a hit may stand an octave over it)
    while (m > register[1] + (s?.up ? 12 : 0)) m -= 12;
    return m;
  };

  const written: Ev[] = [];
  const replaced = new Set<Ev>();
  const parted = { main: { written: [] as Ev[], replaced: new Set<Ev>() }, break: { written: [] as Ev[], replaced: new Set<Ev>() } };
  const runs: Array<[number, number, Grammar]> = [];
  const sections = track.arrangement?.sections?.length ? track.arrangement.sections : [{ kind: 'main', startBar: 0, bars: Math.max(...byBar.keys()) + 1 }];
  const ordinal = { main: 0, break: 0 };
  for (const sec of sections) {
    const all = Array.from({ length: sec.bars }, (_, i) => sec.startBar + i).filter((b) => byBar.has(b));
    if (!all.length) continue;
    // the section's bars in runs of one riff each (a single run without a break riff)
    const groups: number[][] = [];
    for (const b of all) { const g = groups[groups.length - 1]; if (g && partOf(g[0]) === partOf(b)) g.push(b); else groups.push([b]); }
    groups.forEach((bars, gi) => {
      const part = partOf(bars[0]), theCell = part === 'break' ? breakCell! : cell, keptHere = part === 'break' ? breakKept! : kept;
      const ansHere = part === 'break' ? breakAnswers! : answers, gHere = part === 'break' ? Gb! : G, rawHere = raw;
      const last = runs[runs.length - 1];
      if (last && last[2] === gHere && last[1] === bars[0]) last[1] = bars[bars.length - 1] + 1; else runs.push([bars[0], bars[bars.length - 1] + 1, gHere]);
      const rs = new Rng(`${seed}::riff-phrase:${gi === 0 ? sec.startBar : bars[0]}`);
      const moves = ordinal[part] === 0 ? 0 : Math.round(lerp(R.mutations, vary) * Math.min(1, ordinal[part] / 2));
      const own = theCell.map((bar) => { let x = bar; for (let m = 0; m < moves; m++) x = mutate(rs, x, R, tones, rawHere); return x; });
      ordinal[part]++;
      const answerOf = (n: number, ra: Rng): PhraseRow['answers'][number] => (vary < 0.34 ? keptHere[0] : vary < 0.67 ? keptHere[n % 2] : ra.weighted(ansHere));
      bars.forEach((bar, n) => {
        const i = bar - sec.startBar, olds = byBar.get(bar)!;
        const home = homeOf(bar, olds);
        let strokes = own[n % cellBars];
        // (every fourth bar the lane plays in the run: a lane that plays a bar and rests a bar answers on its fourth, the eighth)
        if ((n + 1) % R.answerEvery === 0) {
          // the answer: the bar's second half written again (an open stroke ringing over the half bar's line ends there)
          const a = answerOf(Math.floor(n / R.answerEvery), new Rng(`${seed}::riff-phrase:${sec.startBar}:${i}`));
          used.add(a.id);
          const first = strokes.filter((s) => s.step < 8).map((s) => (s.open && s.step === 7 ? { ...s, open: false, ring: 0 } : s));
          strokes = shaped([...first, ...a.notes.map(([step, kind, token, ring, vel]) => ({ step, open: kind === 'o', ring, vel,
            semis: token === 'home' ? 0 : token === 'tone' ? tones[0] : token === 'other' ? tones[1] : R.under, ...(rawHere && (token === 'tone' || token === 'other') ? { raw: true } : {}) }))], R)
            .map((s) => (s.step >= 8 && !s.open ? { ...s, vel: a.notes.find((x) => x[0] === s.step)?.[4] ?? s.vel } : s));
        }
        // the bar's window: its entry and its drop-out kept: a bar that starts later or ends sooner than the lane's usual
        // bar, beside a bar the lane rests in or where its strokes are a rare part of the usual bar (a stop the theme laid)
        const steps = [...new Set(olds.map(stepOf))].sort((a, b) => a - b);
        const partial = steps.length < usual.size && steps.every((s) => usual.has(s)) && (sigs.get(sig(olds)) ?? 0) < 0.15 * byBar.size;
        const t0 = bar * bs;
        const first = steps[0], end = Math.min(16, Math.round((Math.max(...olds.map((e) => e.t + Number(e.p?.dur ?? 0))) - t0) / st) + 1);
        const from = first > Math.min(...usual) && (partial || !byBar.has(bar - 1)) ? first : 0;
        const to = steps[steps.length - 1] < Math.max(...usual) && (partial || !byBar.has(bar + 1)) ? end : 16;
        const tpl = olds[0];
        const { midi: _m, dur: _d, vel: _v, mute: _u, ...rest } = tpl.p as Record<string, unknown>;
        for (const s of strokes) {
          if (s.step < from || s.step >= to) continue;
          const midi = pitch(home, s.semis, s);
          const p: Record<string, unknown> = { ...rest, midi, dur: +((s.open ? Math.min(s.ring, to - s.step) - 0.08 : R.mutedLen) * st).toFixed(6), vel: +(accent * s.vel).toFixed(3) };
          if (!s.open) p.mute = true;
          const ev = { ...tpl, t: +(t0 + s.step * st).toFixed(6), bar, p, ...({ step: s.step, by: 'place-voices/riff' } as object) } as Ev;
          written.push(ev); parted[part].written.push(ev);
        }
        for (const e of olds) { replaced.add(e); parted[part].replaced.add(e); }
      });
    });
  }
  // the lane stands where it stood: a stroke of this kind of voice carries its velocity's energy whatever its length,
  // an open one `level.open` of a muted one's (MEASURED on the driven string, K-weighted: the voice alone, and the lane
  // in ten themes before and after, which then stood within 1 dB on eight and 2 dB under on two), so the phrase's
  // notes take the gain that gives the lane the energy its old notes had, 6 dB either way at the most; an old note
  // shorter than `level.palm` seconds was played under the palm. (A main riff and a break riff each carry, bar for bar,
  // the energy the lane's old notes carried a bar over the whole lane: each stands where it would stand as the theme's
  // only riff, and so where today's riff stands, which carries the same in every bar.)
  const energy = (list: Iterable<Ev>): number => { let e = 0; for (const x of list) e += Number(x.p?.vel ?? 0.8) ** 2 * (x.p?.mute === true || Number(x.p?.dur ?? 1) < R.level.palm ? 1 : R.level.open); return e; };
  let g = 1;
  for (const part of ['main', 'break'] as const) {
    const P = parted[part], gp = part === 'break' ? Gb : G;
    if (!P.written.length) continue;
    // (a grammar whose open strokes ring long reads louder than its count says: its row's measured trim, `db`)
    const trim = gp && gp !== 'strokes' ? Math.pow(10, ((R.grammars as Record<string, { db?: number }> | undefined)?.[gp]?.db ?? 0) / 20) : 1;
    const barsOf = (list: Iterable<Ev>): number => new Set([...list].map((e) => barOf(e.t))).size;
    const share = barsOf(P.replaced) / Math.max(1, barsOf(replaced));
    const gg = Math.max(0.5, Math.min(2, trim * Math.sqrt(share * energy(replaced) / Math.max(1e-9, energy(P.written)))));
    if (part === 'main') g = gg;
    if (Math.abs(gg - 1) > 0.01) for (const e of P.written) e.p = { ...e.p, gain: +(Number(e.p?.gain ?? 1) * gg).toFixed(6) };
  }
  const named = (o: Array<{ v: Grammar; w: number }>): Record<string, number> => Object.fromEntries(o.map((x) => [x.v, +x.w.toFixed(3)]));
  return { replaced, written, read: { cellBars, db: +(20 * Math.log10(g)).toFixed(1), open: +(cell.reduce((n, b) => n + b.filter((s) => s.open).length, 0) / cellBars).toFixed(1), muted: +(cell.reduce((n, b) => n + b.filter((s) => !s.open).length, 0) / cellBars).toFixed(1),
    tones: [...tones], answers: [...used], bars: byBar.size, written: written.length,
    ...(drawn || breakCell || odds ? { grammar: G, top: Math.max(register[1], ...written.map((e) => Number(e.p?.midi))) } : {}),
    ...(odds ? { odds: named(odds) } : {}), ...(mode.breaks ? { ...(Gb ? { break: Gb } : {}), ...(breakOdds ? { breakOdds: named(breakOdds) } : {}), parts: runs } : {}) } };
}
