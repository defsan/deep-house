// A dirty voice as a computed body: a source and the gritty stages a row asks for, worked out once a pitch and played
// as a buffer under a lid and an envelope. Round bigbeat-grit-voices (11-11).
//
// The arithmetic is `grit-stages.ts` (a plucked string, a saw stack, drawbars, a throat, noise; the wander, the breath
// in front of the drives, the pushed filter, the amplifier, the cabinet, the swept band, the converter, the tape, the
// hand). This file is the instrument round it: the row's contract, the cache, and the note.
//
//   the body     one a pitch (or one every `every` semitones, the ones between re-pitched the way a sampler plays a
//                key it has no sample for: the cabinet and the mouth move with the key, a little, as a sampler's do),
//                cached by the row's own numbers. A string row keeps a second, palm-muted body, played by a note
//                shorter than `muteUnder` seconds (a palm mute is a short note) or one that asks (`p.mute`).
//   the takes    `takes` bodies a pitch, each off its own die (another pick, another walk, another breath), played in
//                turn: the same note struck twice is not the same samples twice, which is what gives a sampler away.
//   the note     the body twice, `detuneCents` apart and `spread` to the sides (once, in the middle, where both are
//                nought: a bass), the second copy `offset` seconds on where the body loops, the pair never panned
//                past `WIDEST` of the stage's spread; a floor at `hpHz` and a
//                lid at `lpHz` (struck `lpEnvMul` over it and falling onto it in `lpEnvTime`) that velocity opens (`veloOpen`), the composer's `cutoffMul`, `p.light` (Gleam's
//                upper part, by `lightOpen`) and `p.edge` (Spark, by `edgeOpen`), closing across a held note where the
//                composer asks (`p.close`); the level an attack, a fall to
//                `sustain` over `decay`, a release.
//   the ground   a row may keep a second, ground body (`ground`: the same body saturated, held and rounded, in grains,
//                under a band's lid) and a note walks from the plain one into it (`grind`, the row's, or the note's own
//                `p.grind`): the colour moves across the note and, written by the composer, across a phrase; never the
//                pitch.
//   the fall     a note may strike `fallSemis` over its pitch and fall onto it in `fallTime` (a struck bass falling
//                into its note): the buffer's own speed, so every partial falls together.
//   the fit      `fit`: the body stretched to the note's length (a gesture written two bars long plays its whole
//                sweep in two bars).
//
// What it costs: a note is one or two buffer sources, two filters and a gain (the class is `mid`); the body is
// arithmetic before the note is due (`prepare`), a body at a time with the thread given back between them.

import { midiToHz, route, panner, startTime, MIN_RELEASE, GAIN_FLOOR } from '../dsp.ts';
import type { VoiceOut } from '../dsp.ts';
import { insert } from './treat.ts';
import type { NoteParams, PrepareOptions, VoiceRenderer } from './descriptor.ts';
import type { ProgramEvent } from '../program.ts';
import type { Settings } from '../settings.ts';
import { patchOf } from './sound.ts';
import type { SoundRow, Topology } from './sound.ts';
import { contract, bool, int, list, num, optional, pos, table, CENTS, DB, HZ, LEVEL, LFO_HZ, SECONDS, SEND, UNIT } from './schema.ts';
import type { PatchOf } from './schema.ts';
import { gritBody } from './grit-stages.ts';
import type { GritSpec } from './grit-stages.ts';

const BELL = list(num(-48, 20000), 3);

const PARAMETERS = contract({
  trim: LEVEL,
  /** the body: its length, the level its ring is set to, the strike's ceiling, and where the ring is read (seconds in) */
  seconds: pos(8),
  level: LEVEL,
  ceiling: LEVEL,
  ring: num(0, 4),
  /** the sources: a row names one or more */
  string: optional(table({ pick: UNIT, bright: UNIT, damp: UNIT, decay: SECONDS, muteDecay: SECONDS, muteDamp: UNIT, fifth: UNIT, octave: UNIT, strum: num(0, 0.1) })),
  stack: optional(table({ saws: int(1, 7), detuneCents: num(0, 100), pulse: UNIT, width: num(0.02, 0.5), sub: num(0, 4), fifth: UNIT, octave: UNIT, drift: num(0, 60) })),
  organ: optional(table({ bars: list(list(num(0, 32), 2), 1, 9), click: num(0, 4), leak: UNIT })),
  vox: optional(table({ fall: num(0, 24), rough: UNIT, air: UNIT })),
  noise: optional(num(0, 4)),
  /** the tone's unrest */
  wander: optional(table({ cents: num(0, 100), hz: LFO_HZ, walkCents: num(0, 100), jitterCents: num(0, 100) })),
  breath: optional(list(num(0, 4), 2)),
  /** the stages */
  mouth: optional(list(BELL, 1, 4)),
  scrub: optional(table({ strokes: int(1, 16), travel: pos(4), uneven: UNIT })),
  push: optional(table({ driveDb: DB, cutoffHz: HZ, keyTrack: UNIT, resonance: UNIT, envMul: num(1, 16), envTime: SECONDS, wobbleHz: LFO_HZ, wobbleOct: num(0, 3) })),
  amp: optional(table({ hpHz: HZ, midHz: HZ, midDb: DB, gainDb: DB, stages: int(1, 3), bias: UNIT, toneHz: HZ })),
  cabinet: optional(table({ lowHz: HZ, lowQ: pos(8), highHz: HZ, bells: list(BELL, 0, 4) })),
  sweep: optional(table({ fromHz: HZ, midHz: HZ, toHz: HZ, q: pos(40), under: UNIT })),
  sampler: optional(table({ rateHz: num(500, 48000), bits: num(2, 16), mix: UNIT, lpHz: num(0, 24000) })),
  tape: optional(table({ wowCents: num(0, 100), wowHz: LFO_HZ, flutterCents: num(0, 100), drive: UNIT, lpHz: HZ, hiss: UNIT })),
  /** the note's own fundamental lifted after the stages, in decibels */
  under: optional(num(0, 12)),
  loop: optional(table({ start: SECONDS, len: SECONDS, fade: SECONDS })),
  /** the ground body (saturated, held and rounded, in grains, under a band's lid) and the walk a note makes into it: its share at the note's start and at its end */
  ground: optional(table({ rateHz: num(500, 48000), bits: num(2, 16), grains: UNIT, grainTime: SECONDS, back: num(0, 1), drive: UNIT, lpHz: HZ })),
  grind: optional(list(UNIT, 2)),
  /** the play */
  /** how many takes of each body the row keeps, played in turn (a struck string is never the same strike twice) */
  takes: int(1, 4),
  every: int(1, 12),
  muteUnder: num(0, 2),
  fit: bool(),
  fixedMidi: optional(num(0, 127)),
  attack: SECONDS,
  decay: SECONDS,
  sustain: UNIT,
  release: SECONDS,
  lpHz: HZ,
  /** the strike's lid: where it starts, as a multiple of `lpHz`, and how long it takes to fall onto it (a bright strike over a dark body) */
  lpEnvMul: num(1, 32),
  lpEnvTime: SECONDS,
  /** the lid four poles deep (a dark body under the strike) where a row asks; two else */
  lpSteep: bool(),
  veloOpen: num(0, 8),
  lightOpen: num(1, 4),
  edgeOpen: num(1, 4),
  hpHz: HZ,
  detuneCents: CENTS,
  spread: UNIT,
  offset: num(0, 4),
  fallSemis: num(0, 24),
  fallTime: SECONDS,
  cacheLimit: int(1, 512),
  reverb: SEND,
  delay: SEND,
}, (K) => {
  const out: string[] = [];
  if (!K.string && !K.stack && !K.organ && !K.vox && !K.noise) out.push('a body needs a source: a string, a stack, an organ, a throat or noise');
  if (K.loop && K.loop.fade > Math.min(K.loop.start, K.loop.len)) out.push('a loop\'s fade fits before its start and inside its length');
  if (!K.loop && K.ring + 0.1 > K.seconds) out.push('the ring is read inside the body');
  if (K.grind && !K.ground) out.push('a walk into the ground body needs one');
  return out;
});

type Grit = PatchOf<typeof PARAMETERS.fields>;

/** The widest the two copies of a body are panned, as a share of the stage's spread. */
const WIDEST = 0.6;

/** The rows of this topology, by event name, as the registry admitted them. */
const ROWS = new Map<string, SoundRow>();

const bodies = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
const turnsOf = new WeakMap<BaseAudioContext, Map<string, number>>();
const clamp01 = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

/** The pitch a note's body is computed at: the note's own, or the nearest one the row keeps a body for. */
const anchorOf = (K: Grit, midi: number): number => (K.every <= 1 ? midi : Math.round(midi / K.every) * K.every);
const mutes = (K: Grit, p: NoteParams): boolean => !!K.string && (p.mute === true || p.mute === 1 || (K.muteUnder > 0 && (p.dur ?? 1) < K.muteUnder));

/** One body as a buffer: deterministic, one channel, cached by the row and what it is computed from. */
export function gritBuffer(ctx: BaseAudioContext, row: SoundRow, K: Grit, midi: number, mute: boolean, take = 0, ground = false): AudioBuffer {
  let per = bodies.get(ctx);
  if (!per) { per = new Map(); bodies.set(ctx, per); }
  const key = `${row.id}:${row.revision}:${midi}:${mute ? 'm' : 'o'}:${take}:${ground ? 'g' : 'p'}:${ctx.sampleRate}`;
  const had = per.get(key);
  if (had) return had;
  const x = gritBody(ctx.sampleRate, midiToHz(midi), K as unknown as GritSpec, mute, take, ground);
  const buf = ctx.createBuffer(1, x.length, ctx.sampleRate);
  buf.getChannelData(0).set(x);
  if (per.size >= K.cacheLimit) per.delete(per.keys().next().value as string);
  per.set(key, buf);
  return buf;
}

/** The thread given back between two bodies (a body is some milliseconds of arithmetic; a theme asks for a handful). */
const yieldThread = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** The pre-render hook: the bodies this theme's notes want, before the first is due, one at a time. */
export async function prepareGritBody(ctx: BaseAudioContext, settings: Settings, events: ProgramEvent[], opts: PrepareOptions = {}): Promise<void> {
  const from = opts.from ?? 0;
  const seen = new Set<string>();
  for (const e of events ?? []) {
    if (!e.p || (e.t ?? 0) < from) continue;
    const row = ROWS.get(e.voice);
    if (!row) continue;
    const K = patchOf(settings, row, PARAMETERS);
    const midi = K.fixedMidi ?? e.p.midi;
    if (midi == null) continue;
    const a = anchorOf(K, midi), m = mutes(K, e.p);
    const id = `${row.id}:${a}:${m}`;
    if (seen.has(id)) continue;
    seen.add(id);
    for (let take = 0; take < K.takes; take++) for (const ground of K.ground ? [false, true] : [false]) {
      gritBuffer(ctx, row, K, a, m, take, ground);
      if (!opts.all) await yieldThread();
    }
  }
}

function gritNote(row: SoundRow, ctx: BaseAudioContext, out: VoiceOut, at: number, p: NoteParams = {}, settings: Settings): number {
  const time = startTime(ctx, at);
  const K = patchOf(settings, row, PARAMETERS);
  const midi = K.fixedMidi ?? p.midi ?? 45;
  const vel = p.vel ?? 0.8;
  const dur = Math.max(0.03, p.dur ?? 0.3);
  const anchor = anchorOf(K, midi);
  // the takes in turn, a count a row and a context (the scheduler fires a theme's notes in their order, so a theme plays
  // the same takes every time it is played from its start)
  let turns = turnsOf.get(ctx);
  if (!turns) { turns = new Map(); turnsOf.set(ctx, turns); }
  const turn = turns.get(row.id) ?? 0;
  turns.set(row.id, turn + 1);
  const muted = mutes(K, p), take = turn % K.takes;
  // the walk into the ground body: the note's own (`p.grind`, one share or `[start, end]`, the composer's: the processing
  // moving across a phrase is the grind of its notes), else the row's
  const walk = K.ground ? (Array.isArray(p.grind) ? p.grind : typeof p.grind === 'number' ? [p.grind, p.grind] : K.grind ?? [0, 0]) : null;
  const g0 = walk ? clamp01(Number(walk[0])) : 0, g1 = walk ? clamp01(Number(walk[walk.length - 1])) : 0;
  const key = Math.pow(2, (midi - anchor) / 12);
  const light = clamp01(p.light), edge = clamp01(p.edge);

  // the level: an attack, a fall to the sustain, a release
  const attack = Math.max(0.001, Math.min(p.attack ?? K.attack, dur * 0.5));
  const release = Math.max(MIN_RELEASE, p.release ?? K.release);
  const peak = Math.max(GAIN_FLOOR, vel * (p.gain ?? 1) * K.trim);
  const g = ctx.createGain();
  g.channelCount = 2;
  g.channelCountMode = 'explicit';
  g.channelInterpretation = 'speakers';
  g.gain.value = 0;
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(peak, time + attack);
  const decayEnd = time + attack + K.decay;
  // (the hold's level under its strike is the row's, or the note's own where the composer writes it: `p.sustain`)
  const sustain = typeof p.sustain === 'number' && p.sustain >= 0 && p.sustain <= 1 ? p.sustain : K.sustain;
  if (decayEnd < time + dur) {
    g.gain.linearRampToValueAtTime(Math.max(GAIN_FLOOR, peak * sustain), decayEnd);
    g.gain.setValueAtTime(Math.max(GAIN_FLOOR, peak * sustain), time + dur);
  } else {
    g.gain.linearRampToValueAtTime(Math.max(GAIN_FLOOR, peak * (1 - (1 - sustain) * (dur - attack) / Math.max(1e-3, K.decay))), time + dur);
  }
  const end = time + dur + release;
  g.gain.linearRampToValueAtTime(0, end);
  const stop = end + MIN_RELEASE;

  // the lid: one biquad, or the Butterworth pair where the row asks for it steep
  // (a biquad low-pass's Q is in decibels)
  const lps = (K.lpSteep ? [20 * Math.log10(0.5412), 20 * Math.log10(1.3066)] : [0.7]).map((q) => {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = q;
    return f;
  });
  const lid = Math.min(18000, K.lpHz * Math.max(0.2, 1 + K.veloOpen * (vel - 0.5)) * (p.cutoffMul ?? 1) * (1 + (K.lightOpen - 1) * light) * (1 + (K.edgeOpen - 1) * edge));
  for (const lp of lps) {
    lp.frequency.value = lid;
    if (K.lpEnvMul > 1.01) {
      lp.frequency.setValueAtTime(Math.min(18000, lid * K.lpEnvMul), time);
      lp.frequency.exponentialRampToValueAtTime(lid, time + Math.max(0.005, K.lpEnvTime));
    }
  }
  // the lid closing across a held note (`p.close`, the composer's: a share of the lid's place the note ends at): the
  // strike opens, the hold darkens, the next strike opens again
  const close = typeof p.close === 'number' && p.close > 0 && p.close < 1 ? p.close : 1;
  if (close < 1) for (const lp of lps) {
    const from = time + Math.min(dur * 0.5, Math.max(attack, K.lpEnvMul > 1.01 ? Math.max(0.005, K.lpEnvTime) : 0));
    lp.frequency.setValueAtTime(lid, from);
    lp.frequency.exponentialRampToValueAtTime(Math.max(40, lid * close), time + dur);
  }
  if (lps[1]) lps[0].connect(lps[1]);
  lps[lps.length - 1].connect(g);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.Q.value = 0.7;
  hp.frequency.value = K.hpHz;
  hp.connect(lps[0]);

  // (the two copies drift apart within a second and are then unrelated signals: panned whole to the sides they would be
  // as wide as noise, side level with mid; `WIDEST` is the place where the side stands 6 dB under the mid, MEASURED)
  const spread = Math.min(1, (p.spread ?? K.spread) * (p.spreadMul ?? 1)) * WIDEST;
  const one = spread <= 0.001 && Math.abs(K.detuneCents) < 0.01;
  const fit = K.fit ? Math.max(0.25, Math.min(4, K.seconds / dur)) : 1;
  const fall = K.fallSemis > 0 ? Math.pow(2, K.fallSemis / 12) : 1;
  // the sources: the body twice (or once), or, where the row has a ground body, the plain and the ground one, a little
  // to either side, the note walking from one to the other
  const sources: Array<{ side: number; ground: boolean; from: number; to: number }> = walk
    ? [{ side: -0.5, ground: false, from: 1 - g0, to: 1 - g1 }, { side: 0.5, ground: true, from: g0, to: g1 }].filter((x) => x.from > 1e-3 || x.to > 1e-3)
    : (one ? [0] : [-1, 1]).map((side) => ({ side, ground: false, from: one ? 1 : 0.7071, to: one ? 1 : 0.7071 }));
  for (const S of sources) {
    const buf = gritBuffer(ctx, row, K, anchor, muted, take, S.ground);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = key * fit * (walk ? 1 : Math.pow(2, (S.side * K.detuneCents * 0.5) / 1200));
    if (fall > 1) {
      src.playbackRate.setValueAtTime(rate * fall, time);
      src.playbackRate.exponentialRampToValueAtTime(rate, time + Math.max(0.005, K.fallTime));
    } else src.playbackRate.value = rate;
    if (K.loop) {
      src.loop = true;
      src.loopStart = K.loop.start;
      src.loopEnd = K.loop.start + K.loop.len;
    }
    const lvl = ctx.createGain();
    lvl.gain.value = S.from;
    if (S.to !== S.from) { lvl.gain.setValueAtTime(S.from, time); lvl.gain.linearRampToValueAtTime(S.to, time + dur + release * 0.5); }
    src.connect(lvl);
    if (spread <= 0.001 || S.side === 0) lvl.connect(hp);
    else { const pan = panner(ctx, S.side * spread); lvl.connect(pan); pan.connect(hp); }
    // the second copy starts further on where the body loops, so the two never read the same place
    const off = !walk && K.loop && S.side > 0 ? Math.min(K.offset, K.loop.start + K.loop.len - 0.01) : 0;
    src.start(time, off);
    src.stop(K.loop ? stop : Math.min(stop, time + (buf.duration - off) / Math.max(0.01, rate)));
  }
  const tail = insert(ctx, p, g, time, stop, settings);
  route(ctx, tail, out, { dry: 1, delay: p.delay ?? K.delay, reverb: p.reverb ?? K.reverb, sendLowHz: p.sendLowHz as number | undefined });
  return stop;
}

/** The computed gritty body (`sounds/*`, round bigbeat-grit-voices). */
export const GRIT_BODY: Topology = {
  id: 'grit-body',
  cost: 'mid',
  parameters: PARAMETERS,
  prepare: prepareGritBody,
  rows: ROWS,
  render: (row): VoiceRenderer => (ctx, out, time, p = {}, settings) => gritNote(row, ctx, out, time, p, settings),
};
