// A snare, and the rim beside it — the backbeat this record has never had.
//
// Round K3 of PLAN-KITCHEN. The catalogue's backbeat is a **clap**: three
// noise bursts a few milliseconds apart in a short bright room, which is a
// room of hands and not a drum. A snare is the other thing entirely, and the
// difference is the one piece a clap has no way to make — a **tuned shell**
// under the noise. Two sines a fifth apart, dropping a little as the head lets
// go, is why a snare has a note in it and a clap does not; the wires under the
// head are the noise, and they ring on after the shell has stopped.
//
// The shape:
//
//   the shell   two sines, 180 and 270 Hz, with a small drop over twenty
//               milliseconds. They are a transient inside the body: the shell
//               is gone in a tenth of a second and the wires are not, which is
//               a snare's whole envelope in one sentence.
//   the wires   noise through a highpass — a snare with its bottom left in is
//               a box — and a broad bandpass about 1.9 kHz, at a constant
//               level, so the overall decay can be the hit's and velocity's.
//   the crack   a second, much narrower and much brighter burst where the
//               stick meets the head, gone in twelve milliseconds. It is what
//               makes a snare audible over a kick, and it is the reason the
//               declared click bound of this instrument is the largest in the
//               kitchen.
//
// The rim is the same builder with three numbers changed and it is a
// different instrument: a stick on the hoop is nearly all crack and a twentieth
// of the shell, so it reads as a *click with a pitch* — a cross-stick, the
// quiet backbeat a house record uses when a snare would be too much.
//
// Registered and reachable by nothing: no candidate list of any style names
// either, `plays` is null, and the level is the clap's own, which the table
// already has.

import { kitTopology, kitNoise, filter, tuned, transient, KIT } from './drumkit.ts';
import { contract, list, optional, table, HZ, LEVEL, Q, RATIO, SECONDS, UNIT } from './schema.ts';
import type { PatchOf } from './schema.ts';
import type { DrumSpec } from './drumkit.ts';
import type { NoteParams } from './descriptor.ts';

/**
 * The two blocks this builder is given. They are one shape with different
 * numbers in it, which is the module's own sentence about the rim: the same
 * builder, three numbers changed, and a different instrument out of it.
 */
const PARAMETERS = contract({
  shellHz: HZ, shellFifth: RATIO, shellLevel: LEVEL, shellDecay: SECONDS, drop: RATIO, dropTime: SECONDS,
  wireHp: HZ, wireHz: HZ, wireQ: Q, wireLevel: LEVEL, crackHz: HZ, crackQ: Q, crackDecay: SECONDS, crackLevel: LEVEL,
  lidHz: HZ, t10: KIT.t10, seconds: KIT.seconds, variants: KIT.variants, variantCents: KIT.variantCents,
  attack: KIT.attack, trim: KIT.trim, rateSpread: KIT.rateSpread, gainSpread: KIT.gainSpread,
  decaySpread: KIT.decaySpread, panSpread: KIT.panSpread, velBright: KIT.velBright, velDecay: KIT.velDecay,
  pan: KIT.pan, room: KIT.room,
  // **The head** (round snare-real, 11-05): a drum where the two partials were a tuned shell. Absent, the body is the
  // two-partial shell, the constant wires and the crack it always was, to the sample (the DnB rows and the rim).
  head: optional(table({
    // the membrane's modes over `shellHz`: each its own ratio, level and fall to -20 dB, struck at `drop` and bending
    // down with the head over `dropTime`; a strike off the centre (the variant) moves the upper ones' balance
    modes: list(table({ ratio: RATIO, level: LEVEL, t20: SECONDS }), 1, 8),
    // the wires: the stick's burst falling to -20 dB in `wireT20` onto a tail at `wireTail` of it, which falls in
    // `wireTailT20`; `buzz` of their level follows the head's own motion, so they rattle at its pitch and die with it
    wireT20: SECONDS, wireTail: UNIT, wireTailT20: SECONDS, buzz: UNIT,
    // how long the wires take to reach their buzz (absent, 6 ms: they lift off the head and slap back); a sampled
    // break's snare is bright from the first millisecond (round bigbeat-sound: 4.5-6.6 kHz in its first 5 ms)
    wireRise: optional(SECONDS),
    // a brighter band of the wires above the main one (the wires' sizzle), its level against the band's
    sizzleHz: HZ, sizzle: LEVEL,
    // the head and wires into a lean even-order drive (`drive` 0 is none) and a short room of three reflections
    drive: UNIT, earlyMs: SECONDS, early: UNIT,
  })),
});
type SnareSettings = PatchOf<typeof PARAMETERS.fields>;

function snareSpec(S: SnareSettings, p: NoteParams): DrumSpec {
  const soft = p.hit === 'ghost';
  return {
    key: soft ? 'ghost' : 'hit',
    seconds: S.seconds,
    channels: 1,
    variants: S.variants,
    variantCents: S.variantCents,
    shellHz: S.shellHz,
    shellFifth: S.shellFifth,
    shellLevel: soft ? S.shellLevel * 0.6 : S.shellLevel,
    shellDecay: S.shellDecay,
    drop: S.drop,
    dropTime: S.dropTime,
    wireHz: S.wireHz,
    wireQ: S.wireQ,
    wireHp: S.wireHp,
    wireLevel: S.wireLevel,
    crackHz: S.crackHz,
    crackQ: S.crackQ,
    crackDecay: S.crackDecay,
    crackLevel: soft ? S.crackLevel * 0.5 : S.crackLevel,
    lidHz: S.lidHz,
    t10: soft ? S.t10 * 0.45 : S.t10,
    attack: S.attack,
    trim: S.trim,
    rateSpread: S.rateSpread,
    gainSpread: S.gainSpread,
    decaySpread: S.decaySpread,
    panSpread: S.panSpread,
    velBright: S.velBright,
    velDecay: S.velDecay,
    pan: S.pan,
    room: S.room,
    head: S.head ?? null,
  };
}

function snareVariant(spec: DrumSpec, k: number): DrumSpec {
  if (!k) return spec;
  const m = Math.pow(2, (spec.variantCents * k) / 1200);
  return {
    ...spec,
    key: `${spec.key}#${k}`,
    shellHz: spec.shellHz * m,
    // The fifth moves the other way, so the two partials of one variant beat
    // against each other differently from the next one's. A shell detuned as a
    // whole is the same drum played back at another speed, which the per-hit
    // rate spread is already doing.
    shellFifth: spec.shellFifth * (1 - 0.02 * k),
    wireHz: spec.wireHz * (1 + 0.07 * k),
    crackHz: spec.crackHz * (1 + 0.05 * k),
    // the head struck a little off the centre: the upper modes a touch sharp or flat against each other and their
    // balance tipped (odd ones up where even ones go down), the wires' tail a little longer or shorter
    ...(spec.head ? { head: {
      ...spec.head,
      modes: spec.head.modes.map((m: HeadMode, i: number) => ({ ...m,
        ratio: i ? m.ratio * (1 + 0.011 * k * (i % 2 ? 1 : -0.7)) : m.ratio,
        level: m.level * Math.max(0.2, 1 + 0.16 * k * (i % 2 ? 1 : -1) * Math.min(1, i / 2)) })),
      wireTailT20: spec.head.wireTailT20 * (1 + 0.06 * k),
      sizzleHz: spec.head.sizzleHz * (1 - 0.04 * k),
    } } : {}),
  };
}

interface HeadMode { ratio: number; level: number; t20: number }

/** A fall to -20 dB in `t20` from `level`, as a target the gain heads for. */
function fall(g: AudioParam, at: number, level: number, t20: number): void {
  g.setValueAtTime(level, at);
  g.setTargetAtTime(0, at, Math.max(0.0005, t20) / Math.LN10);
}

/** An even-order drive: a bias before the curve and taken off after it, so the second harmonic leads (the kick's lesson). */
function evenCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 2048, c = new Float32Array(n), k = 1 + 6 * drive, b = 0.25 * drive;
  const off = Math.tanh(k * b), norm = Math.tanh(k * (1 + b)) - off;
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = (Math.tanh(k * (x + b)) - off) / norm; }
  return c;
}

/**
 * The body with a head (round snare-real): a membrane of several modes bending down as the head lets go, wires that
 * burst with the stick and buzz with the head, the stick itself, an optional lean drive and a short room.
 */
function headBody(ac: BaseAudioContext, spec: DrumSpec, dest: AudioNode, at: number): void {
  const H = spec.head;
  const lid = filter(ac, 'lowpass', spec.lidHz, 0.6);
  lid.connect(dest);
  // the sum the drive and the room take: the head, the wires and the stick
  const sum = ac.createGain();
  if (H.drive > 0) {
    const pre = ac.createGain(); pre.gain.value = 1 + 2 * H.drive;
    const sh = ac.createWaveShaper(); sh.curve = evenCurve(H.drive); sh.oversample = '2x';
    const post = ac.createGain(); post.gain.value = 1 / (1 + 1.2 * H.drive);
    sum.connect(pre); pre.connect(sh); sh.connect(post); post.connect(lid);
  } else sum.connect(lid);
  if (H.early > 0 && H.earlyMs > 0) {
    // three reflections off near walls, darker each time
    const dark = filter(ac, 'lowpass', 5200, 0.5);
    sum.connect(dark);
    for (const [m, g] of [[1, 1], [1.63, 0.7], [2.41, 0.5]] as const) {
      const d = ac.createDelay(0.2); d.delayTime.value = H.earlyMs * m;
      const lv = ac.createGain(); lv.gain.value = H.early * g;
      dark.connect(d); d.connect(lv); lv.connect(lid);
    }
  }
  // the head: every mode its own sine, the whole head bending from `drop` to its pitch over `dropTime`
  const head = ac.createGain();
  head.gain.value = spec.shellLevel;
  head.connect(sum);
  for (const m of H.modes as HeadMode[]) {
    const g = ac.createGain();
    fall(g.gain, at, m.level, m.t20);
    const o = ac.createOscillator();
    o.frequency.setValueAtTime(spec.shellHz * m.ratio * spec.drop, at);
    o.frequency.exponentialRampToValueAtTime(spec.shellHz * m.ratio, at + spec.dropTime);
    o.connect(g); g.connect(head);
    o.start(at); o.stop(at + spec.seconds);
  }
  // the wires: highpassed, banded, a burst onto a tail, a share of them moved by the head
  const hp = filter(ac, 'highpass', spec.wireHp, 0.707);
  const band = filter(ac, 'bandpass', spec.wireHz, spec.wireQ);
  const top = filter(ac, 'bandpass', H.sizzleHz, 0.9);
  const topLv = ac.createGain(); topLv.gain.value = H.sizzle;
  hp.connect(band); hp.connect(top); top.connect(topLv);
  const shaped = ac.createGain();
  band.connect(shaped); topLv.connect(shaped);
  const am = ac.createGain();
  am.gain.value = 1 - H.buzz;
  if (H.buzz > 0) {
    // the head's motion, rectified: the wires slap the bottom head once a cycle
    const rect = ac.createWaveShaper();
    const c = new Float32Array(1025); for (let i = 0; i < c.length; i++) c[i] = Math.abs((i / 512) - 1);
    rect.curve = c;
    const depth = ac.createGain(); depth.gain.value = H.buzz * 2.2 / Math.max(0.05, spec.shellLevel);
    head.connect(rect); rect.connect(depth); depth.connect(am.gain);
  }
  shaped.connect(am);
  const env = ac.createGain();
  // the burst onto the tail: two falls summed (a target from the burst's level, and the tail's own)
  const burst = ac.createGain(), tail = ac.createGain();
  // the wires take a few milliseconds to reach their buzz (they lift off the head and slap back), the burst and the
  // tail alike
  const RISE = H.wireRise ?? 0.006;
  for (const [g, lv, t20] of [[burst.gain, spec.wireLevel * (1 - H.wireTail), H.wireT20], [tail.gain, spec.wireLevel * H.wireTail, H.wireTailT20]] as const) {
    g.setValueAtTime(0, at);
    g.linearRampToValueAtTime(lv, at + RISE);
    g.setTargetAtTime(0, at + RISE, Math.max(0.0005, t20) / Math.LN10);
  }
  am.connect(burst); am.connect(tail); burst.connect(env); tail.connect(env);
  // ...a breath after the stick: the bottom head moves once the top one has pushed the air between them
  const late = ac.createDelay(0.01); late.delayTime.value = 0.002;
  env.connect(late); late.connect(sum);
  // the stick, where it lands
  const crack = filter(ac, 'bandpass', spec.crackHz, spec.crackQ);
  transient(ac, crack, spec.crackDecay, sum, at, spec.crackLevel);

  const n = kitNoise(ac, spec, spec.seconds + 0.05, 7919 + Math.round(spec.wireHz));
  n.connect(hp);
  n.connect(crack);
  n.start(at);
  n.stop(at + spec.seconds);
}

function snareBody(ac: BaseAudioContext, spec: DrumSpec, dest: AudioNode, at: number): void {
  if (spec.head) { headBody(ac, spec, dest, at); return; }
  const lid = filter(ac, 'lowpass', spec.lidHz, 0.6);
  lid.connect(dest);

  // The shell, and it is a transient: gone in a tenth of a second under wires
  // that are not.
  const shell = ac.createGain();
  shell.gain.value = 1;
  transient(ac, shell, spec.shellDecay, lid, at, spec.shellLevel);
  tuned(ac, { type: 'sine', hz: spec.shellHz, from: spec.drop, over: spec.dropTime, level: 0.7 }, shell, at, spec.seconds);
  tuned(ac, { type: 'sine', hz: spec.shellHz * spec.shellFifth, from: spec.drop, over: spec.dropTime * 0.8, level: 0.4 }, shell, at, spec.seconds);

  // The wires: a broad band with its bottom taken out, at a constant level.
  const hp = filter(ac, 'highpass', spec.wireHp, 0.707);
  const band = filter(ac, 'bandpass', spec.wireHz, spec.wireQ);
  const wires = ac.createGain();
  wires.gain.value = spec.wireLevel;
  hp.connect(band);
  band.connect(wires);
  wires.connect(lid);

  // The crack, where the stick lands.
  const crack = filter(ac, 'bandpass', spec.crackHz, spec.crackQ);
  transient(ac, crack, spec.crackDecay, lid, at, spec.crackLevel);

  const n = kitNoise(ac, spec, spec.seconds + 0.05, 7919 + Math.round(spec.wireHz));
  n.connect(hp);
  n.connect(crack);
  n.start(at);
  n.stop(at + spec.seconds);
}

/**
 * The snare topology: a shell, the wires and the crack, struck through the
 * kit (`sounds/drum/snare.json`, `rimshot.json` since round R2 — one builder,
 * a few numbers changed, a different instrument out of it). Both rows play the
 * backbeat on the clap layer, which is one decision and not two: the C lane is
 * the backbeat's and reads that layer, so a backbeat instrument on any other
 * layer would put it in two lanes.
 */
export const SNARE = kitTopology({
  id: 'snare',
  cost: 'cheap',
  parameters: PARAMETERS,
  spec: snareSpec,
  variant: snareVariant,
  build: snareBody,
  // the noise half's two ears (round stereo-room); the shell and the bell stay one channel, in the middle
  air: 0.5,
});

export default SNARE;
