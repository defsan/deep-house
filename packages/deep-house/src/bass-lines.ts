// **A place's basses as a draw, and the struck lines on the plain sub** (round techno-bass-variety, 11-11). His word on the
// acid line in every theme of the place that plays it: *"yeah let's make variety here"*. A bass row with `draws` gives each
// theme one of its basses off the theme's own stream (`<seed>::bass-line`), the birds leaning the weights (`leans`, a lean
// on the knob a draw's line names); the drawn one's sound, line and mass stand in the row's place for every reader.
//
// Two lines for the plain sub (`recipes/arrangement/sub-lines.json`), written over the lane's bars as the acid line is
// (`src/acid-line.ts`): only notes of the lane's voice, only inside the bars the lane plays, an entry or a drop-out kept.
// - `rolling-line`: the sixteenths after each kick, one figure a beat drawn per theme (the fourth beat sometimes its own,
//   the second beat another figure in some themes: figure, answer, figure),
//   the first of a group leaning on, short notes, an octave popped on the last of a group (Ember).
// - `offbeat-pulse`: a longer note on each offbeat eighth, moved under the theme's struck chord where it lands between the
//   kicks (read off the first main), a pickup now and then (Spark), the ring by Tide.
// Both: a turn in most four-bar phrases, on the bar the theme's habit and the phrase's draw give it (`src/line-moves.ts`,
// round acid-leftovers), a bigger answer every eighth or sixteenth bar (Veil), the cell moved a little
// from the second section on, a breath in the bar before a breakdown or a build, the sub's body opening and closing
// across each section (Zephyr how far) and carried over a section line the line plays through. Root is not read: it is the weight (the
// sub's body, as the house's). Nothing here names a genre, a place, a seed or a record.
//
// And the struck saw's three (round trance-bass, his word 11-12: "Trance gets its own bass"), rows of the same file: the
// offbeat eighths (`pulse`), the rolling sixteenths (`rolling`), and long notes the kick's duck pumps (`held`, a kind of
// its own); each row names its kind and the control its body's hand writes (the saw's `sweep`).
import { Rng } from './rng.ts';
import type { PlanEvent, Track } from './generator.ts';
import { noteName, chordAtBar } from './theory.ts';
import { leanFactor, type BassEntry } from './places.ts';
import type { Spell } from './spell.ts';
import { turnHabit, turnBars, handPath, turnRowOk, rideRowOk, type TurnRow, type RideRow, type HandShape, type HandSection } from './line-moves.ts';
import ROW from '../recipes/arrangement/sub-lines.json' with { type: 'json' };

/** The bass the theme plays: the row's draw off `<seed>::bass-line` under the birds, or the row itself where it has none. */
export function drawnBass<E extends BassEntry>(e: E | null | undefined, seed: string | number, spell: Spell): E | null {
  if (!e) return null;
  if (!e.draws?.length) return e;
  const d = new Rng(`${seed}::bass-line`).weighted(e.draws.map((x) => ({ v: x, w: x.w * leanFactor(e.leans, x.line ?? x.sound, spell) })));
  const { draws: _d, leans: _l, line: _x, mass: _m, ...rest } = e;
  return { ...rest, sound: d.sound, ...(d.line ? { line: d.line } : {}), ...(d.mass != null ? { mass: d.mass } : {}) } as E;
}
/** The draw a theme played, read back off the voices it drew (`played`: a sound word whose voice sounds), for a reader with no seed. */
export function playedBass<E extends BassEntry>(e: E | null | undefined, played: (sound: string) => boolean): E | null {
  if (!e?.draws?.length) return e ?? null;
  const d = e.draws.find((x) => played(x.sound));
  if (!d) return e;
  const { draws: _d, leans: _l, line: _x, mass: _m, ...rest } = e;
  return { ...rest, sound: d.sound, ...(d.line ? { line: d.line } : {}), ...(d.mass != null ? { mass: d.mass } : {}) } as E;
}

type Pair = [number, number];
interface Turn { w: number; notes: Pair[] }
/**
 * What a line is written as (`kind`): `rolling` a figure of sixteenths after each kick, `pulse` a note or two between the
 * kicks from a drawn shape, `held` a long note struck on a drawn shape and ringing to the next (round trance-bass). The
 * body's hand writes the voice's own corner control (`body.control`): the plain sub's `cutoffMul` (its body under the
 * clean sine), a struck saw's `sweep` (its corner under the note's throw).
 */
type Kind = 'rolling' | 'pulse' | 'held';
interface Common { kind: Kind; move: { chance: number; tones: Pair[] }; body: { closed: number; open: Pair; shapes: Record<'rise' | 'wave' | 'arch', number>; breakdownTop: number; control?: 'cutoffMul' | 'sweep' }; levelDb: number; levelAt: number; register: Pair; gate: Pair; vel: Pair; turns: Turn[]; answerEvery: Pair; answerTones: Pair[]; mutations: Pair; breath: number }
interface Rolling extends Common { kind: 'rolling'; gap: number; figures: Array<{ steps: number[]; w: number; spark: number }>; lastBeat: number; secondBeat: number; pops: Pair }
/** `pops`: octave notes a bar on the pulse's own steps, Ember at nought to Ember at one (absent, none) */
interface Pulse extends Common { kind: 'pulse'; steps: Array<{ steps: number[]; w: number; spark?: number }>; stab: { follow: number; most: number }; gap: number; pickup: Pair; twoBar: number; pops?: Pair }
/** `shapes`: where a bar's long notes are struck, by weight (Loom leans the longer ones: `loom`); each rings to `gap` before the next */
interface Held extends Common { kind: 'held'; shapes: Array<{ steps: number[]; w: number; loom?: number }>; gap: number; pickup: Pair; twoBar: number }
type Line = Rolling | Pulse | Held;
const L = (ROW as unknown as { lines: Record<string, Line> }).lines;
const { turnAt: TURN_AT, ride: RIDE } = ROW as unknown as { turnAt: TurnRow; ride: RideRow };
{
  if (!turnRowOk(TURN_AT) || !rideRowOk(RIDE)) throw new Error('the sub lines row needs where its turns fall and its hand\'s ride over a section line');
  const pair = (x: unknown) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite);
  for (const [id, r] of Object.entries(L) as Array<[string, Common]>) {
    if (!['rolling', 'pulse', 'held'].includes(r.kind) || (r.body?.control != null && !['cutoffMul', 'sweep'].includes(r.body.control))) throw new Error(`the sub lines row ${id} needs its kind (rolling, pulse or held) and its hand's control`);
    if (!(r.move?.chance >= 0) || !r.move.tones?.length || !(r.body?.closed > 0) || !pair(r.body?.open) || !r.body.shapes || !Number.isFinite(r.levelDb) || !(r.levelAt > 0) || !pair(r.register) || !pair(r.gate) || !pair(r.vel) || !pair(r.answerEvery) || !pair(r.mutations) || !Array.isArray(r.turns) || !r.turns.length
      || r.turns.some((t) => !(t.w > 0) || t.notes.some((n) => !pair(n) || n[0] < 0 || n[0] > 15)) || !r.answerTones?.length)
      throw new Error(`the sub lines row ${id} needs its level, its register, gate, velocities, turns, answers and mutations`);
  }
  for (const [id, r] of Object.entries(L)) {
    if (r.kind === 'rolling' && (!r.figures?.length || !(r.secondBeat >= 0) || r.figures.some((f) => !f.steps.length || f.steps.some((s) => s < 1 || s > 3))))
      throw new Error(`the rolling line ${id} needs its figures, the steps after a kick`);
    if (r.kind === 'pulse' && (!r.steps?.length || r.steps.some((x) => !(x.w > 0) || !x.steps.length || x.steps.some((s) => s % 4 === 0)) || (r.pops != null && !pair(r.pops))))
      throw new Error(`the pulse ${id} needs its steps, off the kicks`);
    if (r.kind === 'held' && (!r.shapes?.length || r.shapes.some((x) => !(x.w > 0) || !x.steps.length || x.steps.some((s) => s < 0 || s > 15)) || !pair(r.pickup) || !(r.gap >= 0)))
      throw new Error(`the held line ${id} needs its shapes, the steps its notes are struck on`);
  }
}
export const SUB_LINES: readonly string[] = Object.freeze(Object.keys(L));

type Birds = Readonly<{ spark: number; ember: number; veil: number; tide: number; zephyr: number; loom?: number }>;
type Note = { step: number; semis: number; len: number; first: boolean };
type Key = { root: number; scale: readonly number[] };
const lerp = (r: readonly [number, number], x: number) => r[0] + (r[1] - r[0]) * Math.max(0, Math.min(1, x));
const mod12 = (x: number) => ((x % 12) + 12) % 12;
function inScale(semis: number, home: number, key: Key): number {
  for (const d of [0, -1, 1, -2, 2]) if (key.scale.includes(mod12(home + semis + d - key.root))) return semis + d;
  return semis;
}

/**
 * One bar of the rolling line: a figure a beat, the fourth sometimes its own, octaves popped on the last of a group. With
 * `two` (the theme's own stream for it), the second beat may take another figure, so the bar goes figure, answer, figure.
 */
function rollingBar(r: Rng, R: Rolling, b: Birds, two?: Rng): Note[] {
  const figs = R.figures.map((f) => ({ v: f.steps, w: f.w * Math.exp(f.spark * (b.spark - 0.5)) }));
  const main = r.weighted(figs);
  const last = r.chance(R.lastBeat) ? r.weighted(figs) : main;
  const second = two && two.chance(R.secondBeat) ? two.weighted(figs.filter((f) => f.v !== main)) : main;
  const pops = Math.round(lerp(R.pops, b.ember) + r.float(-0.5, 0.5));
  const popAt = new Set([1, 3, 2, 0].slice(0, Math.max(0, Math.min(4, pops))));
  const len = lerp(R.gate, b.tide);
  const out: Note[] = [];
  for (let beat = 0; beat < 4; beat++) {
    const steps = beat === 3 ? last : beat === 1 ? second : main;
    steps.forEach((s, j) => out.push({ step: beat * 4 + s, semis: popAt.has(beat) && j === steps.length - 1 && steps.length > 1 ? 12 : 0, len, first: j === 0 }));
  }
  return out;
}

/** A rolling note rings to the next, the last before a kick stopped `gap` short of it, so the kick's own sub stands alone. */
function rollLengths(notes: Note[], R: Rolling, b: Birds): Note[] {
  const most = lerp(R.gate, b.tide);
  return notes.map((n, j) => {
    const kick = (Math.floor(n.step / 4) + 1) * 4, next = notes[j + 1]?.step ?? 16;
    return { ...n, len: Math.max(0.5, Math.min(most, next - n.step, kick - n.step - R.gap)) };
  });
}

/** The struck chord's steps between the kicks in the first main, where it strikes a few times a bar (its commonest bar). */
function stabSteps(track: Track): number[] {
  const bs = track.barSeconds, st = bs / 16;
  const main = track.arrangement.sections.find((x) => x.kind === 'main' || x.kind === 'groove');
  if (!main) return [];
  const bars = new Map<number, Set<number>>();
  for (const e of track.events) {
    if (e.layer !== 'keys' || typeof e.p?.midi !== 'number') continue;
    const bar = Math.floor(e.t / bs + 1e-6);
    if (bar < main.startBar || bar >= main.startBar + main.bars) continue;
    const s = Math.round((e.t - bar * bs) / st);
    if (s < 0 || s > 15) continue;
    if (!bars.has(bar)) bars.set(bar, new Set());
    bars.get(bar)!.add(s);
  }
  const count = new Map<string, number>();
  for (const set of bars.values()) {
    if (set.size < 2 || set.size > 5) continue;
    const k = [...set].sort((a, c) => a - c).join(',');
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const best = [...count].sort((a, c) => c[1] - a[1])[0];
  if (!best || best[1] < 2) return [];
  return best[0].split(',').map(Number).filter((s) => s % 4 !== 0);
}

/** One bar of the offbeat pulse: the offbeats, moved under the struck chord, a pickup by chance; each note rings to the gap. */
function pulseBar(r: Rng, R: Pulse, b: Birds, stab: number[], pickup: boolean, shape: number[]): Note[] {
  const out = pulseSteps(r, R, b, stab, pickup, shape);
  if (!R.pops) return out;
  // the octave notes: on the bar's second and fourth offbeats first (the pickup's own octave kept)
  // (which of the bar's notes, drawn with the cell: the theme's own octave figure, repeated with the cell)
  const pops = Math.round(lerp(R.pops, b.ember) + r.float(-0.5, 0.5));
  const free = out.filter((n) => n.step !== 15 && n.semis === 0);
  const at: Note[] = [];
  for (let k = 0; k < Math.min(pops, free.length); k++) at.push(free.splice(r.int(0, free.length), 1)[0]);
  return out.map((n) => (at.includes(n) ? { ...n, semis: 12 } : n));
}
function pulseSteps(r: Rng, R: Pulse, b: Birds, stab: number[], pickup: boolean, shape: number[]): Note[] {
  const steps = new Set(shape);
  for (const s of stab.slice(0, R.stab.most)) {
    // the pulse moves under the chord: the offbeat of its beat goes where the chord strikes, or the chord's note is added
    const own = shape.find((x) => Math.floor(x / 4) === Math.floor(s / 4));
    if (own !== undefined && own !== s) steps.delete(own);
    steps.add(s);
  }
  if (pickup) steps.add(15);
  return lengths([...steps].sort((a, c) => a - c).map((step, j) => ({ step, semis: step === 15 && pickup && r.chance(0.5) ? 12 : 0, len: 0, first: j === 0 })), R, b);
}

/** One bar of the held line: its long notes on the drawn shape, a pickup by chance; each rings to the gap before the next. */
function heldBar(R: Held, b: Birds, shape: number[], pickup: boolean): Note[] {
  const steps = new Set(shape);
  if (pickup) steps.add(14);
  return heldLengths([...steps].sort((a, c) => a - c).map((step, j) => ({ step, semis: 0, len: 0, first: j === 0 })), R, b);
}
/** A held note rings to `gap` before the next note (the bar's end, where the next bar strikes again), never past the row's gate. */
function heldLengths(notes: Note[], R: Held, b: Birds): Note[] {
  const most = lerp(R.gate, b.tide);
  return notes.map((n, j) => ({ ...n, len: Math.max(0.5, Math.min(most, (notes[j + 1]?.step ?? 16) - n.step - R.gap)) }));
}
/** A pulse's notes ring to `gap` before the next note or kick, never past the row's gate. */
function lengths(notes: Note[], R: Pulse, b: Birds): Note[] {
  const most = lerp(R.gate, b.tide);
  return notes.map((n, j) => {
    const next = Math.min(notes[j + 1]?.step ?? 16, (Math.floor(n.step / 4) + 1) * 4);
    return { ...n, len: Math.max(0.5, Math.min(most, next - n.step - R.gap)) };
  });
}

/** A small thing moved: a note's pitch to a scale tone or back home, or a note dropped or added off the kick. */
function mutate(r: Rng, bar: Note[], tones: Pair[]): Note[] {
  const out = bar.map((n) => ({ ...n }));
  if (out.length < 3) return out;
  const kind = r.int(0, 3);
  const i = 1 + r.int(0, out.length - 1);
  if (kind === 0) out[i].semis = out[i].semis === 0 ? r.weighted(tones.map(([v, w]) => ({ v, w }))) : 0;
  else if (kind === 1 && out.length > 4) out.splice(i, 1);
  else {
    const free = Array.from({ length: 16 }, (_, s) => s).filter((s) => s % 4 !== 0 && !out.some((n) => n.step === s));
    if (free.length) out.push({ step: r.pick(free), semis: 0, len: out[i].len, first: false });
    out.sort((a, c) => a.step - c.step);
  }
  return out;
}

export interface SubLineOpts { seed: string | number; line: string; voice: string; birds: Birds }
export interface SubLineRead { row: string; line: string; cellBars: number; notesPerBar: number; rideDb: number; stab: number; bars: number; written: number; turnHabit: number; turns: number[] }

/** The pass: the lane's bars written again as the drawn sub line, in place on `track.events`. */
export function subLine(track: Track, opts: SubLineOpts): SubLineRead | null {
  const R = L[opts.line];
  if (!R) return null;
  const rolling = R.kind === 'rolling', held = R.kind === 'held';
  const bs = track.barSeconds, st = bs / 16;
  const key: Key = { root: Number(track.key?.root ?? 0), scale: (track.key as { scale?: number[] } | undefined)?.scale ?? [0, 2, 3, 5, 7, 8, 10] };
  const isLine = (e: PlanEvent) => e.layer === 'bass' && e.voice === opts.voice && typeof e.p?.midi === 'number';
  const line = track.events.filter(isLine);
  if (!line.length) return null;
  const barOf = (t: number) => Math.floor(t / bs + 1e-6);
  const byBar = new Map<number, PlanEvent[]>();
  for (const e of line) { const b = barOf(e.t); if (!byBar.has(b)) byBar.set(b, []); byBar.get(b)!.push(e); }
  const fold = (m: number) => { while (m < R.register[0]) m += 12; while (m > R.register[1]) m -= 12; return m; };
  const prog = (track as { progression?: Parameters<typeof chordAtBar>[0] }).progression;
  const homeOf = (bar: number, olds: PlanEvent[]): number => {
    const low = Math.min(...olds.map((e) => Number(e.p.midi)));
    if (!prog) return fold(low);
    const pc = mod12(chordAtBar(prog, bar).rootMidi);
    return fold(pc + 12 * Math.round((low - pc) / 12));
  };

  const r = new Rng(`${opts.seed}::sub-line:${opts.line}`);
  const b = opts.birds;
  const P = R as Pulse, H = R as Held;
  /** a bar's notes rung out as the line's kind rings them */
  const fit = (notes: Note[]): Note[] => (rolling ? rollLengths(notes, R as Rolling, b) : held ? heldLengths(notes, H, b) : lengths(notes, P, b));
  const stab = R.kind === 'pulse' && r.chance(P.stab.follow) ? stabSteps(track) : [];
  const pulseBars = rolling ? 1 : r.chance((R as Pulse | Held).twoBar) ? 2 : 1;
  const shape = rolling ? [] : held ? r.weighted(H.shapes.map((x) => ({ v: x.steps, w: x.w * Math.exp((x.loom ?? 0) * ((b.loom ?? 0.5) - 0.5)) })))
    : r.weighted(P.steps.map((x) => ({ v: x.steps, w: x.w * (x.spark ? Math.exp(x.spark * (b.spark - 0.5)) : 1) })));
  const pick = (i: number) => (i === pulseBars - 1 ? r.chance(lerp((R as Pulse | Held).pickup, b.spark)) || pulseBars === 2 : r.chance(lerp((R as Pulse | Held).pickup, b.spark) * 0.5));
  const cell: Note[][] = rolling ? [rollLengths(rollingBar(r, R as Rolling, b, new Rng(`${opts.seed}::sub-line:${opts.line}:second`)), R as Rolling, b)]
    : held ? Array.from({ length: pulseBars }, (_, i) => heldBar(H, b, shape, pick(i)))
    : Array.from({ length: pulseBars }, (_, i) => pulseBar(r, P, b, stab, pick(i), shape));
  // the move: the cell two bars, the second's last half bar on one scale tone (its octave pops kept over it)
  if (r.chance(R.move.chance)) {
    const tone = r.weighted(R.move.tones.map(([v, w]) => ({ v, w })));
    const last = cell[cell.length - 1];
    const moved = last.map((n) => (n.step >= 8 ? { ...n, semis: n.semis + tone } : n));
    if (cell.length === 2) cell[1] = moved; else cell.push(moved);
  }
  const cellBars = cell.length;
  const answerEvery = b.veil >= 0.5 ? R.answerEvery[1] : R.answerEvery[0];
  // the level ridden to the cell: a cell that sounds less than the row's `levelAt` is raised, never past 6 dB
  const sounding = cell.reduce((x, bar) => x + fit(bar).reduce((y, n) => y + n.len, 0), 0) / cellBars;
  const rideDb = Math.min(6, Math.max(0, 10 * Math.log10(R.levelAt / Math.max(0.5, sounding))));
  const turnOf = (seedKey: string): Note[] => {
    const t = new Rng(seedKey).weighted(R.turns.map((x) => ({ v: x.notes, w: x.w })));
    return t.map(([step, semis]) => ({ step, semis, len: 0, first: false }));
  };

  const written: PlanEvent[] = [];
  const replaced = new Set<PlanEvent>();
  const secs = track.arrangement.sections;
  const stream = `${opts.seed}::sub-line:${opts.line}`;
  const habit = turnHabit(stream, TURN_AT);
  const turned: number[] = [];
  // each section the line plays: its cell (a small thing or two moved after the first), its body's shape, its breath
  const laid: Array<{ sec: (typeof secs)[number]; bars: number[]; own: Note[][]; shape: HandShape; breathe: boolean }> = [];
  secs.forEach((sec, si) => {
    const bars = Array.from({ length: sec.bars }, (_, i) => sec.startBar + i).filter((x) => byBar.has(x));
    if (!bars.length) return;
    const rs = new Rng(`${opts.seed}::sub-line:${opts.line}:${sec.startBar}`);
    const moves = laid.length === 0 ? 0 : laid.length === 1 ? R.mutations[0] : R.mutations[1];
    const own = cell.map((bar) => { let x = bar; for (let m = 0; m < moves; m++) x = mutate(rs, x, R.answerTones); return x; });
    const nextKind = secs[si + 1]?.kind;
    const shape = rs.weighted(Object.entries(R.body.shapes).map(([v, w]) => ({ v: v as HandShape, w })));
    const breathe = (nextKind === 'breakdown' || nextKind === 'build') && rs.chance(R.breath);
    laid.push({ sec, bars, own, shape, breathe });
  });
  // the body's hand, bar by bar, carried over every section line the line plays through
  const hand = handPath(stream, laid.map(({ sec, shape }): HandSection => ({ kind: sec.kind, startBar: sec.startBar, bars: sec.bars, shape })), (bar) => byBar.has(bar), R.body.breakdownTop, RIDE);
  const open = lerp(R.body.open, b.zephyr);
  for (const { sec, bars, own, breathe } of laid) {
    const turns = turnBars(stream, sec.startBar, sec.bars, answerEvery, b.veil, habit, TURN_AT);
    for (const bar of bars) {
      const i = bar - sec.startBar;
      const olds = byBar.get(bar)!;
      const home = homeOf(bar, olds);
      let notes = own[i % cellBars];
      const at = `${opts.seed}::sub-line:${opts.line}:${sec.startBar}:${i}`;
      if (breathe && i === sec.bars - 1) notes = notes.filter((n) => n.step < 8);
      else if ((i + 1) % answerEvery === 0) {
        // the bigger answer: the second half drawn again, its last note reaching for a scale tone
        const ra = new Rng(at);
        const ans = rolling ? rollingBar(ra, R as Rolling, b) : held ? heldBar(H, b, shape, true) : pulseBar(ra, P, b, stab, true, shape);
        const back = ans.filter((n) => n.step >= 8);
        if (back.length) back[back.length - 1] = { ...back[back.length - 1], semis: ra.weighted(R.answerTones.map(([v, w]) => ({ v, w }))) };
        notes = [...notes.filter((n) => n.step < 8), ...back];
      } else if (turns.has(i)) {
        // the turn, on the bar the theme's habit and the phrase's draw gave it (an empty one a breath)
        turned.push(bar);
        const turn = turnOf(at);
        const from = turn.length ? turn[0].step : 12;
        notes = [...notes.filter((n) => n.step < from), ...turn.map((n) => ({ ...n, len: rolling ? lerp(R.gate, b.tide) : 0 }))];
      }
      notes = fit(notes);
      // the bar's window: where the theme's line sounds, its entry and its drop-out kept
      const t0 = bar * bs;
      const prevOn = byBar.has(bar - 1), nextOn = byBar.has(bar + 1);
      const from = prevOn ? 0 : Math.max(0, Math.round((Math.min(...olds.map((e) => e.t)) - t0) / st));
      const to = nextOn ? 16 : Math.min(16, Math.round((Math.max(...olds.map((e) => e.t + Number(e.p.dur ?? 0))) - t0) / st) + 1);
      const tpl = olds[0];
      const { midi: _m, dur: _d, vel: _v, slideFrom: _s, glideFrom: _gf, gain: g0, ...rest } = tpl.p as Record<string, unknown>;
      const gain = +((typeof g0 === 'number' ? g0 : 1) * 10 ** ((R.levelDb + rideDb) / 20)).toFixed(4);
      const cutoffMul = +(R.body.closed + (open - R.body.closed) * (hand.get(bar) ?? 0)).toFixed(4);
      for (const n of notes) {
        if (n.step < from || n.step >= to) continue;
        let midi = home + inScale(n.semis, home, key);
        // never past the octave over home (a pop on a moved half bar folds down), never under the row's floor
        while (midi > home + 12) midi -= 12;
        if (midi < R.register[0]) midi += 12;
        const p: Record<string, unknown> = { ...rest, midi, dur: +(n.len * st).toFixed(6), vel: n.first ? R.vel[0] : R.vel[1], ...(gain !== 1 ? { gain } : {}), [R.body.control ?? 'cutoffMul']: cutoffMul };
        written.push({ ...tpl, t: t0 + n.step * st, bar, step: n.step, note: noteName(midi), p } as PlanEvent);
      }
      for (const e of olds) replaced.add(e);
    }
  }
  track.events = [...track.events.filter((e) => !replaced.has(e)), ...written].sort((a, c) => a.t - c.t);
  const read: SubLineRead = { row: (ROW as { id: string }).id, line: opts.line, cellBars, notesPerBar: +(cell.reduce((s, x) => s + x.length, 0) / cellBars).toFixed(2), rideDb: +rideDb.toFixed(2), stab: stab.length, bars: byBar.size, written: written.length, turnHabit: habit, turns: turned };
  (track as Track & { subLine?: SubLineRead }).subLine = read;
  return read;
}
