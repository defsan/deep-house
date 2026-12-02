// **Root as one scale past the house** (rounds root-scale, root-scale-house and root-scale-default, 11-10). His words: on
// two kick sketches, *"a and b sound alright, i wonder if we could merge them so Root between 100-130% goes between sub to
// overdrive, so we can use tool for one sound or another"*; on Root at the top away from Breaks, *"bass was affected in
// liquid dnb, it became more pronounced, but interestingly also a lot louder so mix of dnb was unbalanced"*; his design
// of 11-06, *"bass goes from 0 light to regular to sub then to drive then overdrive at 1"*; on one kick whose body moves,
// *"sound like evolution and not fork"*; and on making it what Root plays, *"this is the decision we decided to go and
// approved through listening"*.
//
// At and under the house's Root nothing here reads. Past it, on a theme with drums, by Root's own position (the row:
// `recipes/arrangement/root-scale.json`, every number a line through points [Root, value]):
//
//   the rungs   the clean sub to the ring's 100 % (Root 0.77), the drive to 115 % (0.885), the overdrive to 130 % (1):
//               each a change of character at one level, so the mix keeps its balance at any Root
//   the kick    where a sampled break plays: one kick, its body voiced by the theme's room (the engine's `kitKick`
//               voicing of `kickBreakRoot`): a still sub under the punch, then a longer and longer driven fall onto
//               55 Hz. Never a second kick under the first. The kit's bus with it: clean to 100 %, then the sampler, the
//               drive, the glue and the grit layer growing, the top held open; the backbeat keeps its snare
//   the bass    every theme's: no drive to 100 % (the voice's own body and Root's own lifts reading Root as they did, the
//               voice stepping out of the kick's way where the kick's body takes the sub); then the driven copy by what
//               the bass is, over the body of a bass that has one; the level Root's own rules lift the bass by past
//               100 % given back, and the bass bus moved by the decibels measured to hold the bass's perceived level
//               against the mix. A sine alone held as a line takes no copy: past 100 % it grows heavier on its own
//               body, its sub never under what it is there (his ear on the house: *"c is a better fit"*)
//   the voices  the struck voices' edge, the held layers' clean door, the rawer letters: one table, one die
//
//   the dice    past 100 % the draw lists and the library's turn read Root as it stands there (`spell.ts` `drawSpellOf`,
//               `measuredWeights`): the drive and the overdrive are the same track driven
//
// With it, Root's own from the rounds before: the timbre lists hold Root at the place's own and lean toward the voices
// that take drive (`spell.ts` `rootHoldOf`, `driveLeaned`, `voice-drive.json`), and the sound tables read Root at the
// house past it (`places.ts`). Rules on the birds and the plan's facts (drums, the kit pass, the bass voice's family,
// which bars the bass holds), never a place, a genre, a theme or a seed. What it did is written on the track (`rootScale`).

import type { PlanEvent, Track } from './generator.ts';
import { mergeParams } from '@deep-house/engine/params';
import { BY_NAME } from '@deep-house/engine/voices';
import { voiceClass } from './lane-level.ts';
import { kitRideAs } from './break-kit.ts';
import { Rng } from './rng.ts';
import ROW from '../recipes/arrangement/root-scale.json' with { type: 'json' };

type Line = number[][];
const u = (x: number) => Math.max(0, Math.min(1, x));
/** A line through points [Root, value], held at its ends. */
export const along = (pts: Line, at: number): number => {
  if (at <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (at <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (at - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
  return pts[pts.length - 1][1];
};
const alongAll = (lines: Record<string, Line>, at: number, digits = 4): Record<string, number> =>
  Object.fromEntries(Object.entries(lines).map(([k, pts]) => [k, +along(pts, at).toFixed(digits)]));

const RUNGS = ROW.rungs.at;
/** The rung a Root stands on: none at or under the house. */
export const rungOf = (root: number): 'sub' | 'drive' | 'overdrive' | null =>
  (!(root > ROW.house) ? null : root <= RUNGS.sub ? 'sub' : root <= RUNGS.drive ? 'drive' : 'overdrive');

const FAMILY_SETS: Array<[string, ReadonlySet<string>]> = Object.keys(ROW.bass.copy.families).map((f) => [f, voiceClass(f as 'bassSine')]);
/** The family of a bass voice (`voice-classes.json`): a sine, a saw-bodied reese, or a bass with its own grit; an unlisted bass reads as a saw. */
export function bassFamilyOf(voice: string): string {
  for (const [f, set] of FAMILY_SETS) if (set.has(voice)) return f;
  return 'bassSaw';
}

/** The share of the bars the bass sounds in that it holds through (`through` of the bar or more on one note): one for a held line, nought for a struck one. */
export function heldShare(events: PlanEvent[], bs: number, through: number): number {
  const secs = new Map<number, number>();
  for (const e of events) {
    if (e.layer !== 'bass' || typeof e.p?.midi !== 'number') continue;
    const end = e.t + Math.max(0.01, Number(e.p?.dur ?? 0));
    // (the longest one note sounds in the bar: three short strikes that fill a bar between them are not a held bar)
    for (let b = Math.floor(e.t / bs + 1e-6); b * bs < end - 1e-6; b++) secs.set(b, Math.max(secs.get(b) ?? 0, Math.min(end, (b + 1) * bs) - Math.max(e.t, b * bs)));
  }
  if (!secs.size) return 0;
  let held = 0;
  for (const v of secs.values()) if (v >= through * bs) held++;
  return held / secs.size;
}

/** The share of the bars the bass plays in that a note of it sounds through: near one for a line held note to note, under a half for a struck line with gaps between its notes. */
export function soundingShare(events: PlanEvent[], bs: number): number {
  const iv: Array<[number, number]> = [];
  const bars = new Set<number>();
  for (const e of events) {
    if (e.layer !== 'bass' || typeof e.p?.midi !== 'number') continue;
    iv.push([e.t, e.t + Math.max(0.01, Number(e.p?.dur ?? 0))]);
    bars.add(Math.floor(e.t / bs + 1e-6));
  }
  if (!bars.size) return 0;
  iv.sort((a, b) => a[0] - b[0]);
  let sounding = 0, end = -Infinity;
  for (const [a, b] of iv) { if (b <= end) continue; sounding += b - Math.max(a, end); end = b; }
  return Math.min(1, sounding / (bars.size * bs));
}

export interface RootScaleRead {
  at: number; rung: string;
  /** the kick where a sampled break plays: the hits that took the voiced row, the body the room voices, the share of its weight (the bass's held bars), the bass's dip */
  kick: { voice: string; hits: number; body: Record<string, number>; share: number; heldShare: number; duckDb: number } | null;
  /** the kit's bus as written, where the kit pass played */
  kit: Record<string, unknown> | null;
  /** the backbeat lane's hits that took the break's snare, by the voice drawn */
  backbeat: Record<string, number>;
  /** the bass: its voice and family, the copy written, the `mass` knob as it was and as set, the level given back and the match */
  bass: { voice: string; family: string; kind: string; copy: Record<string, number> | null; mass: Record<string, [number, number]>; liftDb: number; matchDb: number; sub: [number, number];
    /** a sine alone: the share of its bars a note sounds through, and whether it took its weight on itself */
    sounding?: number; heavy?: boolean } | null;
  edge: Record<string, number> | null;
  clean: string[] | null;
  letters: { swap: Record<string, string>; share: number; die: number; on: boolean };
  /** the decibels given back on the trim after the model's (`rootScaleTrim`) */
  giveBackDb: number;
}

export interface ScaleInput {
  spell: { root?: number; ember?: number };
  seed: string | number;
  /** whether the theme has a grid of drums (`derive().drumsOn`): a drumless bass is the room, and climbs nothing */
  drumsOn: boolean;
  /** the dB the plan's own Root rules lift the bass by at a Root, past what they lift at the house's (an ensemble's sub, a fast place's line lift and low shelf) */
  rootLiftAt: (root: number) => number;
  /** the gain a hit takes playing `to` in the place of `from` (the generator's `offShift` over the room's levels) */
  shift?: (from: string, to: string) => number;
  /** a voice's `mass` knob as its row declares it, where it has one */
  massSpec?: (voice: string) => { min: number; max: number; default: number } | undefined;
  /** the knob settings the theme's voices take at another Root (the generator's own chain) */
  knobsAt?: (root: number) => Record<string, Record<string, number>>;
}

type KitRead = { held?: boolean; emberDb?: number };
/** `bass.heavy` in the row: a letter's copy band, the Root its body reads, the bass bus's line */
type Band = { blend: Line; drive: Line; floorHz: Line; toneHz: Line; preHz?: number };
type HeavyRow = { line: number; copy: Band; bodyAt: Line; match: Line };

/**
 * The scale on a theme with drums, where Root stands past the house; null (and nothing written) elsewhere. After the
 * kit pass and its held rule, before the trim.
 */
export function rootScale<T extends Track>(track: T, input: ScaleInput): RootScaleRead | null {
  const root = Math.min(1, Number(input.spell.root ?? 0));
  if (!(root > ROW.house) || !input.drumsOn) return null;
  const shift = input.shift ?? (() => 1);
  const kitRead = (track as T & { breakKit?: KitRead }).breakKit ?? null;
  const po: Record<string, any> = { ...((track.paramOverrides ?? {}) as Record<string, any>) };
  let events = track.events as PlanEvent[];
  const bs = track.barSeconds;

  // --- where a sampled break plays: the backbeat, the kit's bus, the kick ------------------------------------------
  const backbeat: Record<string, number> = {};
  let kick: RootScaleRead['kick'] = null;
  let kit: RootScaleRead['kit'] = null;
  let giveBackDb = 0;
  if (kitRead) {
    const BB = ROW.backbeat, bbSwap = BB.swap as Record<string, string>;
    const shifts: Record<string, number> = {};
    events = events.map((e) => {
      const to = e.layer === BB.lane ? bbSwap[e.voice] : undefined;
      if (!to) return e;
      backbeat[e.voice] = (backbeat[e.voice] ?? 0) + 1;
      const g = (shifts[e.voice] ??= shift(e.voice, to));
      return { ...e, voice: to, drawn: e.drawn ?? e.voice, p: g !== 1 ? { ...e.p, gain: +(Number(e.p?.gain ?? 1) * g).toFixed(6) } : e.p } as PlanEvent;
    });

    // the bus: the kick in the group; past the clean sub the sampler, the drive, the glue, the grit grown
    const K = ROW.kit;
    const kb: Record<string, any> = { ...((po.master?.kitBus ?? {}) as Record<string, any>), kick: true };
    if (root > RUNGS.sub) {
      const nudge = Number(kitRead.emberDb ?? 0) * u((root - RUNGS.sub) / (1 - RUNGS.sub));
      const s = alongAll(K.sampler, root, 0);
      kb.sampler = { inDb: 0, rateHz: s.rateHz, bits: s.bits, lpHz: s.lpHz };
      const d = alongAll(K.drive, root, 3);
      if (d.driveDb > 0.05) kb.drive = { driveDb: +(d.driveDb + nudge).toFixed(2), k: d.k, asym: d.asym, outDb: +(d.outDb - nudge).toFixed(2) };
      const g = alongAll(K.glue, root, 4);
      if (!kitRead.held && g.ratio > 1.01) kb.glue = g;
      kb.grit = { bits: K.grit.bits, driveDb: K.grit.driveDb, hpHz: Math.round(along(K.grit.hpHz, root)), mixDb: +along(K.grit.mixDb, root).toFixed(2) };
      kitRideAs(track, +along(K.easeDb, root).toFixed(3));
    }
    po.master = { ...(po.master ?? {}), kitBus: kb };
    po.space = { ...(po.space ?? {}), kitRoom: Math.max(Number(po.space?.kitRoom ?? 0), K.kitRoom) };
    kit = kb;

    // the kick: each break kick hit plays the voiced row; its body off Root, its weight by the share of held bars
    const KK = ROW.kick;
    const held = heldShare(events, bs, KK.heldThrough);
    const share = KK.struckShare + (1 - KK.struckShare) * held;
    const levels = new Set(KK.levels);
    const body: Record<string, number> = {};
    for (const [k, pts] of Object.entries(KK.body as Record<string, Line>)) {
      const v0 = pts[0][1], v = along(pts, root);
      body[k] = +(levels.has(k) ? v0 + (v - v0) * share : v).toFixed(4);
    }
    // the punch stays where it was: the click and the skin against the row's trim as it moved
    const trim0 = (KK.body.trim as Line)[0][1];
    for (const [k, v0] of Object.entries(KK.punch as Record<string, number>)) body[k] = +(v0 * trim0 / (body.trim || trim0)).toFixed(4);
    const duckDb = +along(KK.duckDb, root).toFixed(2);
    const g = shift(KK.from, KK.voice);
    let hits = 0;
    events = events.map((e) => {
      if (e.layer !== 'kick' || e.voice !== KK.from) return e;
      hits++;
      return { ...e, voice: KK.voice, kitKick: KK.from, p: { ...e.p, ...(g !== 1 ? { gain: +(Number(e.p?.gain ?? 1) * g).toFixed(6) } : {}), duckLowDb: duckDb } } as PlanEvent;
    });
    if (hits) {
      po[KK.voicing] = body;
      kick = { voice: KK.voice, hits, body, share: +share.toFixed(3), heldShare: +held.toFixed(3), duckDb };
      giveBackDb = +(along(KK.giveBackDb, root) * share).toFixed(3);
    }
  }

  // --- the bass: the copy by family, the voice's own body, the level given back and matched --------------------------
  const count = new Map<string, number>();
  for (const e of events) if (e.layer === 'bass') count.set(e.voice, (count.get(e.voice) ?? 0) + 1);
  let bass: RootScaleRead['bass'] = null;
  if (count.size) {
    const lead = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const family = bassFamilyOf(lead);
    const C = ROW.bass.copy;
    // (a bass that is a sine alone, by its topology, takes the copy lighter: the copy is the whole of what the ear hears of it)
    const topology = (BY_NAME as Record<string, { row?: { topology?: string } }>)[lead]?.row?.topology ?? '';
    const kind: 'pure' | 'sine' | 'bodied' = C.pureTopologies.includes(topology) ? 'pure' : (C.families as Record<string, 'sine' | 'bodied'>)[family] ?? 'bodied';
    // a sine alone held as a line takes its weight past 100 % on itself, its own body (`heavy`)
    const HV = ROW.bass.heavy as unknown as HeavyRow;
    const sounding = kind === 'pure' ? soundingShare(events, bs) : 0;
    const heavy = root > RUNGS.sub && kind === 'pure' && sounding >= HV.line ? HV : null;
    const band = heavy?.copy ?? C[kind];
    // a kind already over the benchmark's heaviest holds its copy's blend past `copyHold`, its drive rising (`bass.match`)
    const hold = (ROW.bass.match as { copyHold?: Record<string, number> }).copyHold?.[kind];
    const part = along(band.blend, hold != null ? Math.min(root, hold) : root) * ((C.share as Record<string, number>)[family] ?? 1);
    const p0 = (po.bass?.parallel ?? null) as Record<string, number> | null;
    let copy: Record<string, number> | null = null;
    if (part > 0.005) {
      const drive = +along(band.drive, root).toFixed(4);
      copy = p0
        ? { ...p0, blend: +(p0.blend + (1 - p0.blend) * part).toFixed(4), drive: +Math.max(p0.drive ?? 0, drive).toFixed(4) }
        : { blend: +part.toFixed(4), drive, preHz: heavy?.copy.preHz ?? C.preHz, floorHz: Math.round(along(band.floorHz, root)), toneHz: Math.round(along(band.toneHz, root)) };
      po.bass = { ...(po.bass ?? {}), parallel: copy };
    }
    // the voice's own body: Root's reading to the top of the clean sub and no further; under the kick's body, the
    // house's reading stepping down
    const mass: Record<string, [number, number]> = {};
    if (input.knobsAt && input.massSpec) {
      // (`heavy`: the body reads Root on past 100 %, to the Root its line names)
      // (`ownSub`: a sub that is a layer of its own under the body reads Root on to the rim, round techno-acid-line)
      const ownSub = ((ROW.bass.mass as { ownSub?: { topologies: string[] } }).ownSub?.topologies ?? []).includes(topology);
      const ref = input.knobsAt(kick ? ROW.house : heavy ? +along(heavy.bodyAt, root).toFixed(4) : ownSub ? root : Math.min(root, RUNGS.sub));
      const mul = kick ? along(ROW.bass.mass.underKick, root) : 1;
      const knobs = { ...((track as T & { knobs?: Record<string, Record<string, number>> }).knobs ?? {}) };
      for (const v of count.keys()) {
        const spec = input.massSpec(v);
        if (!spec) continue;
        // (a knob the plan does not write is the voice's own default)
        const now = knobs[v]?.mass ?? spec.default;
        const set = +Math.max(spec.min, Math.min(spec.max, (ref[v]?.mass ?? spec.default) * mul)).toFixed(4);
        if (set === +now.toFixed(4)) continue;
        const row = { ...(knobs[v] ?? {}) };
        if (set !== spec.default) row.mass = set; else delete row.mass;
        if (Object.keys(row).length) knobs[v] = row; else delete knobs[v];
        mass[v] = [+now.toFixed(4), set];
      }
      if (Object.keys(mass).length) (track as T & { knobs?: unknown }).knobs = knobs;
    }
    // the level: Root's own lift past the top of the clean sub given back (to it Root lifts the sub as it always did),
    // and the measured match as the copy comes in (the lines fitted on the bass's loudness inside the mix, masking counted)
    const M = ROW.bass.match;
    const line = heavy?.match ?? (kick ? (M.underKick as Record<string, Line>)[kind] : undefined) ?? (M.free as Record<string, Line>)[kind];
    const matchDb = +Math.max(M.mostDb, line ? along(line, root) : 0).toFixed(3);
    const liftDb = +(-Math.max(0, input.rootLiftAt(root) - input.rootLiftAt(Math.min(root, RUNGS.sub))) * ROW.bass.lift).toFixed(3);
    const subBefore = (mergeParams(structuredClone(track.style.base) as unknown as Record<string, unknown>, po) as { levels: Record<string, number> }).levels.sub;
    const subNow = +(subBefore + matchDb + liftDb).toFixed(4);
    if (subNow !== subBefore) po.levels = { ...(po.levels ?? {}), sub: subNow };
    bass = { voice: lead, family, kind, copy, mass, liftDb, matchDb, sub: [+subBefore.toFixed(4), subNow], ...(kind === 'pure' ? { sounding: +sounding.toFixed(3), heavy: !!heavy } : {}) };
  }

  // --- the voices: the struck voices' edge, the held layers' clean door, the letters ---------------------------------
  const E = ROW.edge;
  let edge: Record<string, number> | null = null;
  let clean: string[] | null = null;
  if (root > RUNGS.sub) {
    const e0 = (po.harmonicEdge ?? null) as Record<string, number> | null;
    const scale = along(E.blend, root) / E.blend[0][1];
    const base = e0 ? e0.blend : E.blend[0][1] * u((root - RUNGS.sub) / (E.fadeTo - RUNGS.sub));
    const blend = +(base * scale).toFixed(4), drive = +Math.max(e0?.drive ?? 0, along(E.drive, root)).toFixed(4);
    if (blend > 0.005 && (!e0 || blend !== e0.blend || drive !== e0.drive)) {
      edge = e0 ? { ...e0, blend, drive } : { blend, drive, preHz: E.preHz, floorHz: E.floorHz, toneHz: E.toneHz };
      po.harmonicEdge = edge;
    }
    const cleanLanes = new Set(E.cleanLanes), cleanFamilies = new Set(E.cleanFamilies);
    const familyOf = (v: string) => ((BY_NAME as Record<string, { family?: string }>)[v]?.family ?? '');
    const held = [...new Set(events.filter((e) => cleanLanes.has(e.layer) || cleanFamilies.has(familyOf(e.voice))).map((e) => e.voice))].sort();
    if (root >= E.cleanFrom && held.length && (edge ?? e0) != null) {
      clean = [...new Set([...((po.cleanKeys ?? []) as string[]), ...held])];
      po.cleanKeys = clean;
    }
  }
  const LT = ROW.letters;
  const playing = new Set(events.map((e) => e.voice));
  const swap: Record<string, string> = {}, lshift: Record<string, number> = {};
  for (const [from, to] of Object.entries(LT.swap)) if (playing.has(from) && (BY_NAME as Record<string, unknown>)[to]) { swap[from] = to; lshift[from] = shift(from, to); }
  const letterShare = u((root - LT.from) / (LT.to - LT.from));
  const die = new Rng(`${input.seed}::root-letters`).next();
  const lettersOn = Object.keys(swap).length > 0 && die < letterShare;
  if (lettersOn) events = events.map((e) => (swap[e.voice]
    ? { ...e, rootLettered: e.voice, voice: swap[e.voice], p: lshift[e.voice] !== 1 ? { ...e.p, gain: +(Number(e.p?.gain ?? 1) * lshift[e.voice]).toFixed(6) } : e.p } as PlanEvent
    : e));

  track.events = events as T['events'];
  track.paramOverrides = po as T['paramOverrides'];
  const read: RootScaleRead = { at: +root.toFixed(3), rung: rungOf(root) ?? 'sub', kick, kit, backbeat, bass, edge, clean,
    letters: { swap, share: +letterShare.toFixed(3), die: +die.toFixed(4), on: lettersOn }, giveBackDb };
  (track as T & { rootScale?: RootScaleRead }).rootScale = read;
  return read;
}

/** After the trim (`set-plan.ts`, beside the kit pass's own): the measured decibels of the heavier kick given back. */
export function rootScaleTrim<T extends Track>(track: T): void {
  const k = (track as T & { rootScale?: RootScaleRead }).rootScale;
  if (k?.giveBackDb) track.trimDb = +((track.trimDb ?? 0) + k.giveBackDb).toFixed(3);
}
