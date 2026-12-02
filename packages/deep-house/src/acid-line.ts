// **The resonant line as an acid line** (round techno-acid-line, 11-11). His ear on the Techno tile: *"techno on it's own
// has horrible bass"* (a held G1 buzzing 14 sixteenths a bar, bar after bar) and *"bass is non existant, just some bubling
// lightwight noise"*. The place handed the resonant voice whatever line the theme wrote: the house's held bass (most tile
// themes held one or two pitches for most of every bar), never an accent, and its slides written where the voice did not
// read them, so the voice's whole idiom (the accent that throws the filter, the slide that ties two notes into one
// envelope, the filter's movement) never sounded.
//
// Where the nearest bass row names a line (`BassEntry.line`), this pass writes the lane's bars again as the row's grammar
// (`recipes/arrangement/acid-line.json`): a one- or two-bar cell of sixteenths with rests, its two half bars alike with a
// step or two moved; most notes on the bar's home (the root the theme's line sat on), an octave jump and a few scale tones;
// accents; slides; a short gate. Repeated with small things: a turn in most four-bar phrases, on a bar the theme and the
// phrase draw (`src/line-moves.ts`: a habit, a wander, a skip; Veil leans them), a bigger answer every eighth or sixteenth,
// the cell moved a step or a pitch from section to section, a longer slide into a held note now and then (Loom). The
// filter moves across each section (the voice's `sweep` control, under the corner the birds set), and where the line
// plays straight through a section line the hand rides across it: the next shape from where the last left the filter,
// the change of shape a few drawn bars off the line. Each theme draws its own cell off its own stream; the
// birds lean it (Spark the notes and accents, Ember the octave, Loom the slides, Veil the answers, Zephyr the opening).
// Root is not read: it is the weight (the voice's sub, `mass`), so the line is the same at every Root.
//
// Only the bars the lane already plays are written, and only inside them: an entry or a drop-out the theme laid (a bar
// whose line starts late or ends early beside a bar without it) keeps its silence. Nothing here names a genre, a place,
// a seed or a record.
import { Rng } from './rng.ts';
import type { PlanEvent, Track } from './generator.ts';
import { noteName, chordAtBar } from './theory.ts';
import { turnHabit, turnBars, handPath, turnRowOk, rideRowOk, type TurnRow, type RideRow, type HandShape, type HandSection } from './line-moves.ts';
import ROW from '../recipes/arrangement/acid-line.json' with { type: 'json' };

type Note = { step: number; semis: number; accent: boolean; slide: boolean };
type Cell = Note[][];   // a cell: its bars, each its notes by step
type Birds = Readonly<{ spark: number; ember: number; loom: number; veil: number; zephyr: number }>;
interface Row {
  id: string;
  register: [number, number];
  notes: [number, number];
  stance: Record<'straight' | 'rolling', number>;
  positions: Record<'straight' | 'rolling', [number, number, number, number]>;
  pitch: { home: number; octave: [number, number]; tones: Array<[number, number]> };
  accents: [number, number];
  slides: [number, number];
  gate: number;
  overlap: number;
  vel: [number, number];
  twoBar: number;
  mutations: [number, number];
  turns: Array<{ w: number; notes: Array<[number, number, number, number]> }>;
  turnAt: TurnRow;
  answerEvery: [number, number];
  portamento: { bars: [number, number]; glide: [number, number]; hold: number; least: number };
  sweep: { closed: number; open: [number, number]; shapes: Record<HandShape, number>; breakdownTop: number; ride: RideRow };
}
const R = ROW as unknown as Row;
{
  const pair = (x: unknown) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite);
  if (!pair(R.register) || !pair(R.notes) || !pair(R.accents) || !pair(R.slides) || !pair(R.vel) || !pair(R.mutations) || !pair(R.answerEvery)
    || !pair(R.pitch?.octave) || !pair(R.sweep?.open) || !Array.isArray(R.turns) || !R.turns.length
    || R.turns.some((t) => !(t.w > 0) || !t.notes.length || t.notes.some((n) => n.length !== 4 || n[0] < 0 || n[0] > 15))
    || !(R.gate > 0 && R.gate <= 1) || !Array.isArray(R.pitch.tones) || !R.pitch.tones.length
    || !turnRowOk(R.turnAt) || !rideRowOk(R.sweep.ride) || !pair(R.portamento?.bars) || !pair(R.portamento?.glide) || !(R.portamento.hold >= R.portamento.least) || !(R.portamento.least > 1))
    throw new Error('the acid line row needs its register, notes, accents, slides, velocities, mutations, answers, pitch, sweep and its ride, gate, portamento, turns and where they fall');
}

export interface AcidLineOpts {
  seed: string | number;
  /** the voice the place's bass row resolves to: only its notes on the bass lane are written */
  voice: string;
  /** the composition's spell (Root is not read) */
  birds: Birds;
}
/** What the pass drew, written on the plan (`track.acidLine`) for the readouts and the lab. */
export interface AcidLineRead { row: string; stance: string; cellBars: number; notesPerBar: number; bars: number; written: number; turnHabit: number; turns: number[]; answers: number[]; longSlides: number[] }

const lerp = (r: readonly [number, number], x: number) => r[0] + (r[1] - r[0]) * Math.max(0, Math.min(1, x));
const mod12 = (x: number) => ((x % 12) + 12) % 12;

/** The nearest semitone over home that sits in the key's scale (down first on a tie), home's own pitch class being the key's or not. */
function inScale(semis: number, home: number, key: { root: number; scale: readonly number[] }): number {
  for (const d of [0, -1, 1, -2, 2]) if (key.scale.includes(mod12(home + semis + d - key.root))) return semis + d;
  return semis;
}

/** Weighted draw of `k` distinct steps from `cands` (steps with weights). */
function drawSteps(r: Rng, cands: Array<[number, number]>, k: number): number[] {
  const pool = cands.filter(([, w]) => w > 0).map(([s, w]) => ({ v: s, w }));
  const out: number[] = [];
  while (out.length < k && pool.length) {
    const s = r.weighted(pool);
    out.push(s);
    pool.splice(pool.findIndex((p) => p.v === s), 1);
  }
  return out.sort((a, b) => a - b);
}

/** One bar of a cell: the steps by the stance, the half bars alike, pitches, accents and slides. */
function drawBar(r: Rng, b: Birds, stance: 'straight' | 'rolling', key: { root: number; scale: readonly number[] }, home: number): Note[] {
  const pos = R.positions[stance];
  const k = Math.max(4, Math.min(15, Math.round(lerp(R.notes, b.spark) + r.int(-1, 2))));
  const half = Math.round(k / 2);
  // the half bar's steps spread evenly over the steps the stance plays (a line, not clusters and holes), turned by the
  // draw, then a few nudged a step toward the stronger places of the beat: no rest longer than the spread leaves
  // (the drawn notes sit between the kicks; a straight line gives one a half bar to the beat, the one always and the third
  // beat by its weight: measured on the tile, a line with half its notes under the kicks read half the sub's weight)
  const cands = Array.from({ length: 8 }, (_, s) => s).filter((s) => s % 4 !== 0);
  const n = Math.max(1, Math.min(cands.length, stance === 'straight' ? half - 1 : half));
  const turn = r.next();
  const first = new Set<number>();
  for (let j = 0; j < n; j++) first.add(cands[Math.floor(((j + turn) * cands.length) / n) % cands.length]);
  if (stance === 'straight') { first.add(0); if (r.chance(pos[0])) first.add(4); }
  for (const s of [...first]) {
    if (s === 0 && stance === 'straight' || !r.chance(0.35)) continue;
    const near = [s - 1, s + 1].filter((x) => x >= 0 && x < 8 && pos[x % 4] > 0 && !first.has(x));
    if (!near.length) continue;
    first.delete(s);
    first.add(r.weighted(near.map((x) => ({ v: x, w: pos[x % 4] }))));
  }
  const octave = lerp(R.pitch.octave, b.ember);
  const tones = R.pitch.tones.map(([v, w]) => ({ v, w }));
  const pitchOf = (step: number): number => {
    if (step === 0 || step === 1 && stance === 'rolling') return 0;
    const x = r.next();
    if (x < R.pitch.home) return 0;
    if (x < R.pitch.home + octave) return 12;
    return inScale(r.weighted(tones), home, key);
  };
  const notes = new Map<number, number>();
  for (const s of first) notes.set(s, pitchOf(s));
  // home is the line's centre: at least half the half bar's notes sit on it, whatever the draw
  for (const away = [...notes.keys()].filter((s) => notes.get(s) !== 0); away.length > notes.size / 2;) notes.set(away.splice(r.int(0, away.length), 1)[0], 0);
  // the second half bar answers the first: the same steps and pitches, then a step or two moved
  for (const [s, p] of [...notes]) notes.set(s + 8, p);
  const total = Math.max(k, notes.size);
  for (let m = 0, moves = 1 + (r.chance(0.5) ? 1 : 0); m < moves; m++) {
    const off = [...notes.keys()].filter((s) => s >= 8);
    const free = Array.from({ length: 8 }, (_, i) => i + 8).filter((s) => !notes.has(s) && pos[s % 4] > 0);
    if (off.length && free.length && (notes.size >= total || r.chance(0.5))) notes.delete(r.pick(off));
    if (free.length && notes.size < total + 1) { const s = r.pick(free); notes.set(s, pitchOf(s)); }
  }
  const steps = [...notes.keys()].sort((a, c) => a - c);
  // accents: on the offbeat sixteenths and the octave first
  const na = Math.max(1, Math.round(lerp(R.accents, b.spark)));
  const acc = new Set(drawSteps(r, steps.map((s) => [s, (s % 4 === 1 || s % 4 === 3 ? 1.5 : s % 4 === 2 ? 1 : 0.6) * (notes.get(s) === 12 ? 1.5 : 1)]), na));
  // slides: onto a note on the very next step, a pitch change twice as likely as a tie
  const ns = Math.round(lerp(R.slides, b.loom));
  const slideable = steps.filter((s) => notes.has(s + 1)).map((s) => [s, notes.get(s) !== notes.get(s + 1) ? 2 : 1] as [number, number]);
  const sl = new Set(drawSteps(r, slideable, ns));
  return steps.map((s) => ({ step: s, semis: notes.get(s)!, accent: acc.has(s), slide: sl.has(s) }));
}

/** A small thing moved in a bar: a pitch swapped, an accent moved or a step shifted. */
function mutate(r: Rng, bar: Note[], key: { root: number; scale: readonly number[] }, home: number): Note[] {
  const out = bar.map((n) => ({ ...n }));
  if (out.length < 3) return out;
  const i = 1 + r.int(0, out.length - 1);
  const kind = r.int(0, 3);
  if (kind === 0) out[i].semis = out[i].semis === 0 ? (r.chance(0.5) ? 12 : inScale(r.pick([3, 7, 10]), home, key)) : 0;
  else if (kind === 1) { const j = out.findIndex((n) => n.accent); if (j >= 0) out[j].accent = false; out[i].accent = true; }
  else {
    const s = out[i].step + (r.chance(0.5) ? 1 : -1);
    if (s > 0 && s < 16 && !out.some((n) => n.step === s)) out[i].step = s;
    out.sort((a, c) => a.step - c.step);
  }
  return out;
}

/** The pass: the lane's bars written again as an acid line, in place on `track.events`. */
export function acidLine(track: Track, opts: AcidLineOpts): AcidLineRead | null {
  const bs = track.barSeconds, st = bs / 16;
  const key = { root: Number(track.key?.root ?? 0), scale: (track.key as { scale?: number[] } | undefined)?.scale ?? [0, 2, 3, 5, 7, 8, 10] };
  const isLine = (e: PlanEvent) => e.layer === 'bass' && e.voice === opts.voice && typeof e.p?.midi === 'number';
  const line = track.events.filter(isLine);
  if (!line.length) return null;
  const barOf = (t: number) => Math.floor(t / bs + 1e-6);
  const byBar = new Map<number, PlanEvent[]>();
  for (const e of line) { const b = barOf(e.t); if (!byBar.has(b)) byBar.set(b, []); byBar.get(b)!.push(e); }

  const r = new Rng(`${opts.seed}::acid-line`);
  const b = opts.birds;
  const stance = r.weighted([{ v: 'straight' as const, w: R.stance.straight }, { v: 'rolling' as const, w: R.stance.rolling }]);
  const cellBars = r.chance(R.twoBar) ? 2 : 1;
  // a bar's home: the chord's root, nearest the theme's own line in that bar, in the row's register
  const homeOf = (bar: number, olds: PlanEvent[]): number => {
    const low = Math.min(...olds.map((e) => Number(e.p.midi)));
    const prog = (track as { progression?: Parameters<typeof chordAtBar>[0] }).progression;
    if (!prog) return foldHome(low);
    const pc = mod12(chordAtBar(prog, bar).rootMidi);
    return foldHome(pc + 12 * Math.round((low - pc) / 12));
  };
  const firstHome = homeOf(barOf(line[0].t), byBar.get(barOf(line[0].t))!);
  const cell: Cell = [drawBar(r, b, stance, key, firstHome)];
  if (cellBars === 2) {
    // the second bar answers: the first half kept, the second redrawn
    const second = drawBar(r, b, stance, key, firstHome);
    cell.push([...cell[0].filter((n) => n.step < 8), ...second.filter((n) => n.step >= 8)]);
  }
  const answerEvery = b.veil >= 0.5 ? R.answerEvery[1] : R.answerEvery[0];
  const sweepClosed = R.sweep.closed, sweepOpen = lerp(R.sweep.open, b.zephyr);
  const shapes = Object.entries(R.sweep.shapes).map(([v, w]) => ({ v: v as HandShape, w }));
  // the filter's hand, bar by bar: a shape a section (drawn off the theme's stream, in the sections' order), carried over
  // every section line the line plays through
  const stream = `${opts.seed}::acid-line`;
  const played: HandSection[] = [];
  for (const sec of track.arrangement.sections) {
    if (!Array.from({ length: sec.bars }, (_, i) => sec.startBar + i).some((x) => byBar.has(x))) continue;
    played.push({ kind: sec.kind, startBar: sec.startBar, bars: sec.bars, shape: r.weighted(shapes) });
  }
  const hand = handPath(stream, played, (bar) => byBar.has(bar), R.sweep.breakdownTop, R.sweep.ride);
  const habit = turnHabit(stream, R.turnAt);
  const at = (x: Note, home: number) => { const m = home + inScale(x.semis, home, key); return m < R.register[0] ? m + 12 : m; };

  const written: PlanEvent[] = [];
  const replaced = new Set<PlanEvent>();
  const turned: number[] = [], answered: number[] = [], longSlides: number[] = [];
  let ordinal = 0;
  for (const sec of track.arrangement.sections) {
    const bars = Array.from({ length: sec.bars }, (_, i) => sec.startBar + i).filter((x) => byBar.has(x));
    if (!bars.length) continue;
    const rs = new Rng(`${opts.seed}::acid-line:${sec.startBar}`);
    const turns = turnBars(stream, sec.startBar, sec.bars, answerEvery, b.veil, habit, R.turnAt);
    // the section's cell: the theme's, with a small thing or two moved after the first section
    const moves = ordinal === 0 ? 0 : ordinal === 1 ? R.mutations[0] : R.mutations[1];
    const own: Cell = cell.map((bar) => { let x = bar; for (let m = 0; m < moves; m++) x = mutate(rs, x, key, firstHome); return x; });
    ordinal++;
    for (const bar of bars) {
      const i = bar - sec.startBar;
      const olds = byBar.get(bar)!;
      const home = homeOf(bar, olds);
      let notes = own[i % cellBars];
      // the bigger answer: the second half drawn again for the bar before a line
      if ((i + 1) % answerEvery === 0) {
        const ans = drawBar(new Rng(`${opts.seed}::acid-line:${sec.startBar}:${i}`), b, stance, key, home);
        notes = [...notes.filter((n) => n.step < 8), ...ans.filter((n) => n.step >= 8)];
        answered.push(bar);
      } else if (turns.has(i)) {
        // the turn, on the bar the theme's habit and the phrase's draw gave it
        turned.push(bar);
        const turn = new Rng(`${opts.seed}::acid-line:${sec.startBar}:${i}`).weighted(R.turns.map((t) => ({ v: t.notes, w: t.w })));
        const from = turn[0][0];
        notes = [...notes.filter((n) => n.step < from), ...turn.map(([step, semis, a, s]) => ({ step, semis: inScale(semis, home, key), accent: !!a, slide: !!s }))];
      }
      // the bar's window: where the theme's line sounds, its entry and its drop-out kept
      const t0 = bar * bs;
      const prevOn = byBar.has(bar - 1), nextOn = byBar.has(bar + 1);
      const from = prevOn ? 0 : Math.max(0, Math.round((Math.min(...olds.map((e) => e.t)) - t0) / st));
      const to = nextOn ? 16 : Math.min(16, Math.round((Math.max(...olds.map((e) => e.t + Number(e.p.dur ?? 0))) - t0) / st) + 1);
      const keep = notes.filter((n) => n.step >= from && n.step < to);
      const tpl = olds[0];
      const sweep = +Math.pow(2, sweepClosed + (sweepOpen - sweepClosed) * (hand.get(bar) ?? 0)).toFixed(4);
      // the longer slide, now and then: one slide of the bar onto another pitch with room after it bends slowly into a
      // held note (held short of the next note and of the next kick)
      const rl = new Rng(`${opts.seed}::acid-line:${sec.startBar}:${i}:slide`);
      const roomOf = (j: number) => Math.min((keep[j + 1]?.step ?? 16) - R.gate, (Math.floor(keep[j].step / 4) + 1) * 4 - 0.2) - keep[j].step;
      let longAt = -1;
      if (rl.chance(lerp(R.portamento.bars, b.loom))) {
        const cands = keep.map((_, j) => j).filter((j) => j > 0 && keep[j - 1].slide && keep[j - 1].step === keep[j].step - 1
          && at(keep[j - 1], home) !== at(keep[j], home) && roomOf(j) >= R.portamento.least);
        if (cands.length) { longAt = rl.pick(cands); longSlides.push(bar); }
      }
      keep.forEach((n, j) => {
        const next = keep[j + 1];
        const midi = at(n, home);
        const slid = j > 0 && keep[j - 1].slide && keep[j - 1].step === n.step - 1;
        const len = j === longAt ? Math.min(R.portamento.hold, roomOf(j)) : n.slide && next && next.step === n.step + 1 ? 1 + R.overlap : R.gate;
        const { midi: _m, dur: _d, vel: _v, slideFrom: _s, ...rest } = tpl.p as Record<string, unknown>;
        const p: Record<string, unknown> = { ...rest, midi, dur: +(len * st).toFixed(6), vel: n.accent ? R.vel[1] : R.vel[0], sweep };
        if (n.accent) p.accent = 1;
        if (slid) p.glideFrom = at(keep[j - 1], home);
        if (j === longAt) p.glideTime = +(Math.min(lerp(R.portamento.glide, rl.next()), len * 0.85) * st).toFixed(6);
        written.push({ ...tpl, t: t0 + n.step * st, bar, step: n.step, note: noteName(midi), p } as PlanEvent);
      });
      for (const e of olds) replaced.add(e);
    }
  }
  track.events = [...track.events.filter((e) => !replaced.has(e)), ...written].sort((a, c) => a.t - c.t);
  const read: AcidLineRead = { row: R.id, stance, cellBars, notesPerBar: +(cell.reduce((s, x) => s + x.length, 0) / cellBars).toFixed(2), bars: byBar.size, written: written.length, turnHabit: habit, turns: turned, answers: answered, longSlides };
  (track as Track & { acidLine?: AcidLineRead }).acidLine = read;
  return read;
}

/** The home folded into the row's register. */
function foldHome(midi: number): number {
  let m = midi;
  while (m < R.register[0]) m += 12;
  while (m > R.register[1]) m -= 12;
  return m;
}
