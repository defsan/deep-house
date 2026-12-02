// **The two-tone line over a broken kit, as a long curve** (round siren, 11-27; his ear on seed 8 at the Breaks place:
// "that supersaw pad motifs is not great … always felt like a bit orthogonal to dep house app"; "stab siren it is, pretty
// annoying technics … let's model a few alternative variants for that siren, some ideas how to make that voice balancing
// the low grits but also not be so imperative"; of the eight ways and the ninth, 11-30: "between B and I I actually like
// I tracks").
//
// The line is the stab-and-siren row's second figure (`recipes/genres/bigbeat/stab-siren.json`): two held tones a step
// apart (the chord's fifth and sixth), a half bar each, two bars of every four, on a held ensemble, drawn where the row is
// the theme's library turn or by the rule `stab-and-two-tone` (`src/styles/deep-house-parts.ts`) on a broken kit over
// 115 BPM. Played as the row writes it, that is a clock: the same two-on two-off through both mains. So the figure
// performer marks its notes (`twoTone: 'line'`) and the pass below plays them again, last of all on the finished plan,
// as the dark-fronts call's cameo: once a section, a held tone swelling in, a step and a fall back, a long section
// answered once. The voice stays the one the line was drawn on (the saw, the formant pad, the wave pad), its own sound;
// only the shape and the placement move. The numbers are a row (`recipes/arrangement/two-tone.json`). Nothing names a
// seed, a theme, a place or a genre.
import FILE from '../recipes/arrangement/two-tone.json' with { type: 'json' };
import STAB_SIREN from '../recipes/genres/bigbeat/stab-siren.json' with { type: 'json' };
import { noteName } from './theory.ts';
import { BY_NAME } from '@deep-house/engine/voices';

/** The row's second figure, the two-tone, by what it plays: its path (the degrees, the beats, the holds, the accents). */
const TWO_TONE_PATHS = JSON.stringify((STAB_SIREN as unknown as { wants: { figures: { figure: Array<{ motif: { paths: unknown } }> } } }).wants.figures.figure[1].motif.paths);
/** Whether a requested part is the two-tone line (either route draws the same figure). */
export function isTwoTone(want: { articulation?: string; motif?: { paths?: unknown } }): boolean {
  return want.articulation === 'sustained' && JSON.stringify(want.motif?.paths) === TWO_TONE_PATHS;
}

type P = Record<string, unknown> & { midi?: number; dur?: number; vel?: number; gain?: number; reverb?: number; delay?: number };
/** `line`: a note as the row wrote it, still to be played again; `call`, `answer`: what the pass made of them. */
export type ToneMark = 'line' | 'call' | 'answer';
export interface ToneEvent { t: number; voice: string; p: P; bar?: number; step?: number; layer: string; note?: string; frontDb?: number; twoTone?: ToneMark; [k: string]: unknown }
interface Sec { kind: string; startBar: number; bars: number }
export interface ToneTrack { events: ToneEvent[]; barSeconds: number; bars: number; arrangement: { sections: Sec[] } }

interface Curve { octave: number; hold: number; step: number; land: number; from: number; apart: number; answerFrom: number; swell: number; db: number }
const R = (FILE as unknown as { curve: Curve }).curve;
const dbGain = (db: number) => Math.pow(10, db / 20);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const layerOf = (voice: string): string => BY_NAME[voice]?.layer ?? 'keys';
/** A note's own sound: everything but its pitch, length, touch and level, and the swell and fade the curve sets. */
const soundOf = (p: P): P => Object.fromEntries(Object.entries(p).filter(([k]) => !['midi', 'dur', 'vel', 'gain', 'ts', 'attack', 'release'].includes(k)));

/** A statement: the notes of one two-bar run, in order, and the two tones it alternates (the first and the other). */
interface Statement { notes: ToneEvent[]; t0: number; t1: number; bar: number; lo: number; hi: number; vel: number[]; answer?: boolean }

/**
 * **The pass** (round siren): the line's notes on the finished plan played again as a long curve. Every other event stays
 * as it was; a plan with no line is left alone.
 */
export function twoTonePass(track: ToneTrack): void {
  const marked = track.events.filter((e) => e.twoTone === 'line');
  if (!marked.length) return;
  const bs = track.barSeconds, sixteenth = bs / 16;
  const secs = track.arrangement.sections;
  const sorted = [...marked].sort((a, b) => a.t - b.t);
  const statements: Statement[] = [];
  for (const e of sorted) {
    const last = statements[statements.length - 1];
    const end = last ? last.t1 : -Infinity;
    if (last && e.t - end < bs * 0.75) { last.notes.push(e); last.t1 = Math.max(last.t1, e.t + Number(e.p.dur ?? 0)); }
    else statements.push({ notes: [e], t0: e.t, t1: e.t + Number(e.p.dur ?? 0), bar: Math.round(e.t / bs), lo: 0, hi: 0, vel: [] });
  }
  for (const s of statements) {
    s.lo = Number(s.notes[0].p.midi);
    s.hi = Number((s.notes.find((n) => Number(n.p.midi) !== s.lo) ?? s.notes[0]).p.midi);
    s.vel = s.notes.map((n) => Number(n.p.vel ?? 0.5));
  }
  // the curve's level against the line's, where it plays (`db`)
  const G = Number(marked[0].p.gain ?? 1) * dbGain(R.db);
  const out: ToneEvent[] = [];
  /** One note of the curve, in the voice and the sound of the statement's first note (`like`). */
  const note = (like: ToneEvent, mark: ToneMark, t: number, midi: number, dur: number, vel: number, curve: { attack: number; release?: number }): void => {
    const bar = Math.floor(t / bs + 1e-6);
    out.push({ t, voice: like.voice, p: { midi, dur, vel: +clamp01(vel).toFixed(4), gain: +G.toFixed(6), delay: Number(like.p.delay ?? 0.08), reverb: Number(like.p.reverb ?? 0.3), ...soundOf(like.p), ...curve },
      bar, step: Math.round((t - bar * bs) / sixteenth), layer: layerOf(like.voice), note: noteName(midi),
      ...(like.frontDb != null ? { frontDb: like.frontDb } : {}), twoTone: mark });
  };
  const sectionAt = (bar: number) => secs.find((s) => bar >= s.startBar && bar < s.startBar + s.bars) ?? null;
  let lastAt = -Infinity;
  const used = new Set<Sec>();
  for (const s of statements) {
    const sec = sectionAt(s.bar);
    if (!sec) continue;
    const into = s.bar - sec.startBar;
    const first = !used.has(sec);
    // the call: the first statement `from` bars into its section (or the section's last, where none is), `apart` from the last
    const lastInSec = statements.filter((x) => sectionAt(x.bar) === sec).pop();
    // at the line's own loudest touch in the statement
    const like = s.notes[0], v = Math.max(...s.vel);
    const lo = s.lo + 12 * R.octave, hi = s.hi + 12 * R.octave;
    if (first && (into >= R.from || s === lastInSec) && s.bar - lastAt >= R.apart) {
      used.add(sec); lastAt = s.bar;
      // the low tone swelling in over `hold` bars, the step for `step` sixteenths, the low one again fading over `land`
      // bars (a held pad neither slides nor bends: the step is a plain note, the land a fade)
      const holdS = R.hold * bs, stepS = R.step * sixteenth, landS = R.land * bs;
      note(like, 'call', s.t0, lo, holdS, v, { attack: holdS * R.swell });
      note(like, 'call', s.t0 + holdS, hi, stepS, v * 0.95, { attack: 0.04 });
      note(like, 'call', s.t0 + holdS + stepS, lo, landS, v * 0.85, { attack: 0.04, release: landS * 0.6 });
    } else if (!first && sec.bars >= R.answerFrom && s.bar - lastAt >= R.apart && s.bar + 2 <= sec.startBar + sec.bars
      && !statements.some((x) => x.answer && sectionAt(x.bar) === sec)) {
      // a long section's answer, once: the high tone a bar swelling in, the low one a bar fading
      lastAt = s.bar;
      s.answer = true;
      note(like, 'answer', s.t0, hi, bs, v * 0.8, { attack: bs * R.swell });
      note(like, 'answer', s.t0 + bs, lo, bs, v * 0.7, { attack: 0.04, release: bs * 0.9 });
    }
  }
  const gone = new Set(marked);
  track.events = [...track.events.filter((e) => !gone.has(e)), ...out].sort((a, b) => a.t - b.t);
}
