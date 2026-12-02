// **The kick's drop is a grade the theme draws** (round kick-and-air, 11-12; `recipes/arrangement/kick-drop.json`).
//
// His word on the mix review's three kicks (the flat one, the half drop and the full one): *"all three are interesting
// in its own way … I could see how current kick could be on less busy, more ambient like deep house tracks, as it gives
// quiet lowest sub movement, but bright kicks could be on more dynamic (in terms of composition and voices motifs) so it
// plays more vivid role in the mix"*. So the drop's height and its time are one control with the three as its points,
// and the theme's own plan sets it:
//
//   - **the voices' motion**: the distinct onsets the front and the bass line strike a second over the bars the kick
//     plays (the keys layer carries the front, the motif, the stab and the lead; the bass its line), so a dense motif
//     or a walking bass is busy and a sparse chord a bar over a held sub is calm;
//   - **a driving form**: the tempo past a relaxed pulse, so a four at 130-140 BPM drives whatever its front does. It is
//     the tempo the drums are felt at (`feltPulseOf`), never the written one: his word 11-12, *"faster bpm doesn't mean
//     faster music, as in dnb or dub"*, and chillstep the case in point. A kick on every beat feels its written tempo at
//     any speed; a half-time groove at 140 is felt at 70 and drives no more than a slow one.
//
// Measured on the featured tracks and the tiles (notes/rounds/kick-and-air.md), no bird follows the voices' motion: it
// is the seed's draw at every spell (the Deep House tile's six seeds alone run 1.5 to 3.4 onsets a second), and Tide,
// the room bird, reads +0.13 against it. Ember reaches the grade through the tempo; every other bird through what it
// draws. Nothing here knows a genre or a place: a place that plays a kick of its own (the knock, the punch, the break
// kicks) plays no hit of the voice the row grades, and keeps its kick.
//
// **The kick is gone by the offbeat** (round trance-break-gap, his ear 11-12 on the Trance tile's seed 1: *"very boomy
// groove segment"*, and on the tempo term the same day: *"too deep kick on fast bpm might look boomy"*). A room's kick
// is measured off a minute at its own tempo: the sub room's at 103 BPM rings to -34 dB at 270 ms, 46 % of that beat.
// Played under a four at 139 the same ring runs through 63 % of the beat, over the offbeat where the bass and the open
// hat strike, and the band under 56 Hz never empties: through the master the tile's groove carried 1.6 dB more of its
// power there than Drive - Magnetar's (whose room kick is gone by 146 ms) and 3.7 dB more at 40 Hz, the kick most of it
// (its sub 3.2 dB over Magnetar's kick, the bass's 2.6 dB under Magnetar's bass). The trance records' kicks, read the
// same way off their drums, are gone (-34 dB) by 0.34-0.37 of the beat at 136-137 BPM and by 0.47 at 120: a driving
// form's kick is short in the beat. So the ring has a most share of the felt beat, the offbeat (`ring.relaxed`) at a
// relaxed pulse and a third of the beat (`ring.driving`) at a driving one, along the row's tempo term (the drop's own
// `tempo`, the felt tempo); where the room's ring (`t34`) runs past it, its three decay times shrink by the one factor
// that lands it there, the kick's shape and its pitch kept. A room at its own tempo and every slow or half-time groove
// is never touched (the sub room reaches the line only past 111 BPM), nor a short room (Drive - Magnetar's).
//
// **The kick yields its ring to the bass** (the same round): the tail crowds the bass's sub, so the kick gives it up as
// the bass weighs (Root, as it plays): the whole of the cut at the house's Root and over (`ring.root`), none at Root
// nought, where the kick is the theme's whole low end (Drive - Static Charge: its sub 13 dB under the mix, the lightest
// of all, would have fallen to 22, past every record).

import type { PlanEvent, Track } from './generator.ts';
import { feltPulseOf } from './beat-reading.ts';
import ROW_FILE from '../recipes/arrangement/kick-drop.json' with { type: 'json' };

interface Ends { from: number; to: number }
export interface KickDropRow {
  voice: string;
  motion: Ends & { layers: readonly string[] };
  tempo: Ends;
  full: { startHz: number; pitchTime: number };
  /** the kick's ring (its -34 dB point) at most this share of the felt beat: `relaxed` under the tempo term, `driving` at its top; the cut whole from Root `root` up */
  ring: { relaxed: number; driving: number; root: number };
}
export const KICK_DROP_ROW: Readonly<KickDropRow> = Object.freeze({
  voice: ROW_FILE.voice,
  motion: Object.freeze({ layers: Object.freeze([...ROW_FILE.motion.layers]), from: ROW_FILE.motion.from, to: ROW_FILE.motion.to }),
  tempo: Object.freeze({ from: ROW_FILE.tempo.from, to: ROW_FILE.tempo.to }),
  full: Object.freeze({ startHz: ROW_FILE.full.startHz, pitchTime: ROW_FILE.full.pitchTime }),
  ring: Object.freeze({ relaxed: ROW_FILE.ring.relaxed, driving: ROW_FILE.ring.driving, root: ROW_FILE.ring.root }),
});

/** What the pass read and wrote, beside the plan. */
export interface KickDropRead {
  /** the grade, nought (the room's own flat kick) to one (the full drop) */
  grade: number;
  /** the front's and the bass's distinct onsets a second where the kick plays */
  motion: number;
  bpm: number;
  /** the tempo the drums are felt at, which the grade reads: the written one, or half where the groove is half-time */
  felt: number;
  /** the room's own start and time, and what plays */
  from: { startHz: number; pitchTime: number };
  startHz: number;
  pitchTime: number;
  /** where the room's ring ran past the offbeat: the factor its decay times took, and the ring it plays (`t34`, s) */
  ring?: { factor: number; t34: number };
}

/** A room's kick as the pass reads it: its drop, and its decay times where the room states them. */
export interface RoomKick { startHz: number; pitchTime: number; t6?: number; t20?: number; t34?: number }

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const r3 = (x: number): number => +x.toFixed(3) + 0;
const r4 = (x: number): number => +x.toFixed(4) + 0;

/** The voices' motion: the row's layers' distinct onsets a second over the bars the graded kick plays (nought where it plays none). */
export function motionOf(events: readonly PlanEvent[], barSeconds: number, row: KickDropRow = KICK_DROP_ROW): number {
  const bars = new Set<number>();
  for (const e of events) if (e.layer === 'kick' && e.voice === row.voice && typeof e.bar === 'number') bars.add(e.bar);
  if (!bars.size || !(barSeconds > 0)) return 0;
  const layers = new Set(row.motion.layers);
  const onsets = new Set<string>();
  for (const e of events) if (layers.has(e.layer) && typeof e.bar === 'number' && bars.has(e.bar)) onsets.add(`${e.layer}:${e.t.toFixed(3)}`);
  return onsets.size / (bars.size * barSeconds);
}

/** The grade off the motion and the tempo: each term from nought at its `from` to one at its `to`, their sum held to one. */
export function gradeOf(motion: number, bpm: number, row: KickDropRow = KICK_DROP_ROW): number {
  const m = clamp01((motion - row.motion.from) / (row.motion.to - row.motion.from));
  const t = clamp01((bpm - row.tempo.from) / (row.tempo.to - row.tempo.from));
  return clamp01(m + t);
}

/**
 * The pass: on a theme whose plan plays the graded kick, the room's kick block takes the drop the grade asks (its start
 * and its time on the line from the room's own to the row's full drop); a hit that names its own start (a slow theme's
 * room table may) takes the same start. Null, and nothing written, where the kick does not play.
 */
/** The most share of the felt beat a kick rings: the offbeat at a relaxed pulse, a third of the beat at a driving one. */
export function ringShare(felt: number, row: KickDropRow = KICK_DROP_ROW): number {
  const t = clamp01((felt - row.tempo.from) / (row.tempo.to - row.tempo.from));
  return row.ring.relaxed + t * (row.ring.driving - row.ring.relaxed);
}

/**
 * The factor a room's decay times take so its ring (`t34`) ends inside its share of the felt beat (one where it already
 * does), as much of that cut as the bass weighs: all of it from the row's Root up, none at Root nought (`root` left out:
 * all of it).
 */
export function ringFactor(t34: number | undefined, felt: number, row: KickDropRow = KICK_DROP_ROW, root?: number): number {
  if (!(typeof t34 === 'number' && t34 > 0) || !(felt > 0)) return 1;
  const most = ringShare(felt, row) * (60 / felt);
  if (t34 <= most + 1e-9) return 1;
  const weighs = root == null ? 1 : clamp01(root / row.ring.root);
  return 1 - weighs * (1 - most / t34);
}

export function kickDrop<T extends Track>(track: T, room: RoomKick, row: KickDropRow = KICK_DROP_ROW,
  /** Root as it plays (the bass's weight): how much of the ring's cut the kick takes */
  root?: number): KickDropRead | null {
  const events = track.events as PlanEvent[];
  if (!events.some((e) => e.layer === 'kick' && e.voice === row.voice)) return null;
  const motion = motionOf(events, track.barSeconds, row);
  const felt = feltPulseOf({ barSeconds: track.barSeconds, arrangement: track.arrangement }, events as never, track.bpm).felt;
  const grade = gradeOf(motion, felt, row);
  const startHz = r3(room.startHz + grade * (row.full.startHz - room.startHz));
  const pitchTime = r4(room.pitchTime + grade * (row.full.pitchTime - room.pitchTime));
  if (grade > 0) {
    const po = (track.paramOverrides ?? {}) as Record<string, unknown>;
    track.paramOverrides = { ...po, kick: { ...((po.kick ?? {}) as Record<string, number>), startHz, pitchTime } } as T['paramOverrides'];
    track.events = events.map((e) => (e.layer === 'kick' && e.voice === row.voice && typeof e.p?.startHz === 'number'
      ? { ...e, p: { ...e.p, startHz } } : e)) as T['events'];
  }
  const factor = ringFactor(room.t34, felt, row, root);
  if (factor < 1 - 1e-6) {
    const po = (track.paramOverrides ?? {}) as Record<string, unknown>;
    const ring = Object.fromEntries((['t6', 't20', 't34'] as const).filter((k) => typeof room[k] === 'number').map((k) => [k, r4(room[k]! * factor)]));
    track.paramOverrides = { ...po, kick: { ...((po.kick ?? {}) as Record<string, number>), ...ring } } as T['paramOverrides'];
  }
  const read: KickDropRead = { grade: r3(grade), motion: r3(motion), bpm: track.bpm, felt, from: { startHz: room.startHz, pitchTime: room.pitchTime }, startHz, pitchTime,
    ...(factor < 1 - 1e-6 ? { ring: { factor: r3(factor), t34: r4(room.t34! * factor) } } : {}) };
  (track as T & { kickDrop?: KickDropRead }).kickDrop = read;
  return read;
}
