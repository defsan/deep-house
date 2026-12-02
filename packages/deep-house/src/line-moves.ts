// **Where a struck line turns, and its hand across the section lines** (round acid-leftovers, 11-11). The written bass
// lines (`src/acid-line.ts`, `src/bass-lines.ts`) turned at the end of every fourth bar of every section, in every theme,
// and started the filter's (or the sub body's) shape again at every section's start, so a rise that ended open snapped
// shut on the section line even where the line played straight through it.
//
// - `turnBars`: each theme draws a habit (the bar of a four-bar phrase its turn mostly falls on); each phrase then turns
//   on the habit's bar, on another bar, or not at all, by the theme's own stream. Veil leans it: a low Veil keeps to the
//   habit and skips more, a high one wanders and skips less. A phrase that ends in the line's bigger answer keeps the
//   answer only, and a section's last phrase turns on its last bar (the way out).
// - `handPath`: the hand's position bar by bar. Sections the line plays straight through are one run: the hand starts
//   each next shape from where the last one left it (a rise met open comes down, an arch met open dips and returns, a
//   wave goes on from its phase), and between two grooves its shape changes a few drawn bars off the section line, not on
//   it. Where the line stops (a bar without it) the hand starts closed again, as before.
//
// Nothing here names a genre, a place, a seed or a record.
import { Rng } from './rng.ts';

export type HandShape = 'rise' | 'wave' | 'arch';
/** A row's turn placement: the habit's bars (0-3 in the phrase) by weight; the chance a phrase keeps to the habit and the chance it skips its turn, each Veil at nought to Veil at one. */
export interface TurnRow { habit: Array<[number, number]>; stay: [number, number]; skip: [number, number] }
/** A row's hand across a section line the line plays through: the bars the change of shape sits off the line, by weight, and the bars a carried hand takes to meet a shape it cannot bend (an intro, an outro, a breakdown, a build). */
export interface RideRow { offsets: Array<[number, number]>; meet: number; least: number }

const lerp = (r: readonly [number, number], x: number) => r[0] + (r[1] - r[0]) * Math.max(0, Math.min(1, x));

export function turnRowOk(t: TurnRow | undefined): boolean {
  const pair = (x: unknown) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite);
  return !!t && Array.isArray(t.habit) && t.habit.length > 0 && t.habit.every((h) => pair(h) && Number.isInteger(h[0]) && h[0] >= 0 && h[0] <= 3 && h[1] > 0) && pair(t.stay) && pair(t.skip);
}
export function rideRowOk(r: RideRow | undefined): boolean {
  return !!r && Array.isArray(r.offsets) && r.offsets.length > 0 && r.offsets.every((o) => Array.isArray(o) && o.length === 2 && Number.isInteger(o[0]) && o[1] > 0) && r.meet > 0 && r.least > 0;
}

/** The theme's habit: the bar of the phrase (0-3) its turn mostly falls on. */
export function turnHabit(stream: string, T: TurnRow): number {
  return new Rng(`${stream}:turn`).weighted(T.habit.map(([v, w]) => ({ v, w })));
}

/**
 * The bars of a section (counted from its first) that take a turn: one a four-bar phrase at most, on the habit's bar, on
 * another, or skipped; never in a phrase whose last bar answers (`answerEvery`); the section's last phrase on its last bar.
 */
export function turnBars(stream: string, startBar: number, bars: number, answerEvery: number, veil: number, habit: number, T: TurnRow): Set<number> {
  const out = new Set<number>();
  const r = new Rng(`${stream}:turn:${startBar}`);
  const skip = lerp(T.skip, veil), stay = lerp(T.stay, veil);
  for (let p = 0; p * 4 + 3 < bars; p++) {
    const last = p * 4 + 3;
    const u = r.next(), v = r.next();
    const other = r.weighted(T.habit.map(([b, w]) => ({ v: b, w: b === habit ? 0 : w })).filter((x) => x.w > 0).concat(T.habit.length > 1 ? [] : [{ v: habit, w: 1 }]));
    if ((last + 1) % answerEvery === 0) continue;
    if (last === bars - 1) { out.add(last); continue; }
    if (u < skip) continue;
    out.add(p * 4 + (v < stay ? habit : other));
  }
  return out;
}

/** A groove's shape from where the hand stands (`v0`, nought closed to one open) at `pos` through it; from closed it is the shape as written. */
function grooveAt(shape: HandShape, v0: number, pos: number, bars: number): number {
  if (shape === 'rise') {
    const x = Math.min(1, pos * 1.15);
    // met open, the hand comes down; met closed or half way, it goes on up
    return v0 > 0.5 ? v0 * (1 - x) : v0 + (1 - v0) * x;
  }
  if (shape === 'arch') return v0 + ((v0 > 0.5 ? 0 : 1) - v0) * Math.sin(Math.PI * pos);
  const cycles = Math.max(1, Math.round(bars / 16));
  return 0.5 - 0.5 * Math.cos(2 * Math.PI * cycles * pos + Math.acos(1 - 2 * Math.max(0, Math.min(1, v0))));
}
/** A section the hand cannot bend, by its kind (nought closed to one open), or null for a groove. */
function fixedAt(kind: string, pos: number, breakdownTop: number): number | null {
  if (kind === 'intro') return pos * 0.6;
  if (kind === 'outro') return (1 - pos) * 0.6;
  if (kind === 'breakdown') return breakdownTop * Math.sin(Math.PI * pos);
  if (kind === 'build') return pos;
  return null;
}

export interface HandSection { kind: string; startBar: number; bars: number; shape: HandShape }
/**
 * The hand's position (nought closed, one open) for every bar of `sections` the line plays. `plays(bar)` says where the
 * line sounds; a section whose first bar and the bar before it both play carries the hand over its line.
 */
export function handPath(stream: string, sections: readonly HandSection[], plays: (bar: number) => boolean, breakdownTop: number, ride: RideRow): Map<number, number> {
  const out = new Map<number, number>();
  // the spans of the hand's shapes: a section's own bars, its line moved where the hand rides across it between two grooves
  const spans = sections.map((s) => ({ ...s, from: s.startBar, to: s.startBar + s.bars, carried: false }));
  const groove = (k: string) => fixedAt(k, 0, breakdownTop) === null;
  for (let j = 1; j < spans.length; j++) {
    const a = spans[j - 1], b = spans[j];
    if (b.startBar !== a.startBar + a.bars || !plays(b.startBar) || !plays(b.startBar - 1)) continue;
    b.carried = true;
    if (!groove(a.kind) || !groove(b.kind)) continue;
    const r = new Rng(`${stream}:hand:${b.startBar}`);
    const fits = ride.offsets.filter(([d]) => b.startBar + d - a.from >= ride.least && b.to - (b.startBar + d) >= ride.least);
    const d = fits.length ? r.weighted(fits.map(([v, w]) => ({ v, w }))) : 0;
    a.to = b.from = b.startBar + d;
  }
  let v = 0;   // where the hand stands as a span begins
  for (const s of spans) {
    const n = s.to - s.from;
    if (n <= 0) continue;
    const v0 = s.carried ? v : 0;
    const at = (pos: number): number => {
      const fixed = fixedAt(s.kind, pos, breakdownTop);
      if (fixed === null) return grooveAt(s.shape, v0, pos, n);
      if (!s.carried) return fixed;
      // a shape the hand cannot bend: the carried hand meets it over the row's few bars
      const x = Math.min(1, (pos * n) / Math.min(ride.meet, n)), ease = x * x * (3 - 2 * x);
      return fixed + (v0 - (fixedAt(s.kind, 0, breakdownTop) ?? 0)) * (1 - ease);
    };
    for (let bar = s.from; bar < s.to; bar++) if (plays(bar)) out.set(bar, Math.max(0, Math.min(1, at((bar - s.from + 0.5) / n))));
    v = Math.max(0, Math.min(1, at(1)));
  }
  return out;
}
