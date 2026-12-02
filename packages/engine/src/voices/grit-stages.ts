// The gritty tools, as arithmetic on a buffer: the sources a dirty voice starts from and the stages it is put through.
// Round bigbeat-grit-voices (11-11).
//
// **Why arithmetic, and why none of the kitchen's effects fits.** The kitchen's drives (`effects/overdrive.ts`,
// `distortion.ts`, `fuzz.ts`, `crush.ts`) are node inserts on a finished note: a `WaveShaper` after the voice's filter,
// one a note, with no rate reduction (a hold has no node; the worklet's `sample-hold` serves the kit's bus and a worklet
// a voice is a worklet's cost on a phone), no cabinet (a convolver a note is dear) and nothing inside the tone (the
// shaper bends clean partials into more clean partials: lines on the picture, never grain). What the measured parts
// have is the other order and the other place: the dirt in front of the lid (a string, a breath and its own wander
// driven together, then the cabinet's low lid), an asymmetric stage that makes even harmonics, the converter's held
// rate and its images, and a tone that is never still. All of that is the same few hundred thousand samples every time
// a pitch plays, so it is computed once a pitch and cached, as the plucked string and the crushed pluck are
// (`karplus-pluck.ts`, `crush-pluck.ts`); a note at play is a buffer, a lid and an envelope.
//
// Every function here is pure: numbers in, a `Float32Array` out, a fixed die (no `Math.random`), no audio context.
// `grit-body.ts` is the topology that reads a row and plays the result.
//
//   sources   `stringSource` a plucked string (a noise burst round a damped loop: the pick's place, the string's
//             brightness, an open or a palm-muted decay, a fifth and an octave strummed beside it);
//             `stackSource` saws and a pulse with a sub (each oscillator on its own slow walk);
//             `organSource` drawbars with a key click and the neighbouring wheels leaking;
//             `noiseSource` plain noise for a gesture; `voxSource` a pulse train through a mouth (a shout's vowel).
//   stages    `wander` the pitch never still (a slow sine, a slower walk and a fast jitter, read off a moving line);
//             `rideNoise` noise riding the tone's own level, in front of every drive, so the drive smears it between
//             the partials; `push` a drive into a four-pole resonant low-pass that saturates in its own loop (the
//             filter pushed, the corner struck and falling, or wobbling); `amp` a pre-emphasis, one to three
//             asymmetric gain stages with the direct current taken out between them, and a tone; `cabinet` a
//             computed speaker response (a resonant floor, a few bells, a steep lid); `sampler` the converter (held
//             at a rate, rounded to bits, its images kept); `tape` wow, flutter, saturation, a hiss riding the level;
//             `sweep` a resonant band walked across the body; `scrub` the body re-read by a hand moving back and
//             forth (a scratch); `mouth` two or three fixed formants; `grains` the body re-read in short windows from
//             a little earlier (and, with a tape and the converter, the ground body a note may walk into).

const TAU = 2 * Math.PI;

/** A fixed die in -1..1. */
export function die(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
/** A cheap tanh (a rational one, exact at nought and flat past three). */
const sat = (x: number): number => (x < -3 ? -1 : x > 3 ? 1 : (x * (27 + x * x)) / (27 + 9 * x * x));

// --- filters --------------------------------------------------------------------------------------------------------

/** A biquad's five numbers (the cookbook's), normalised. */
export interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }
type BiquadKind = 'lowpass' | 'highpass' | 'peaking' | 'bandpass' | 'lowshelf' | 'highshelf';
export function biquad(kind: BiquadKind, sr: number, hz: number, q: number, db = 0): Biquad {
  const w = TAU * clamp(hz, 10, sr * 0.45) / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * Math.max(0.05, q));
  const A = Math.pow(10, db / 40);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (kind === 'lowpass') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (kind === 'highpass') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (kind === 'bandpass') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (kind === 'peaking') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  else {
    const s = 2 * Math.sqrt(A) * al, up = kind === 'highshelf' ? 1 : -1;
    b0 = A * ((A + 1) + up * (A - 1) * cs + s); b1 = -up * 2 * A * ((A - 1) + up * (A + 1) * cs); b2 = A * ((A + 1) + up * (A - 1) * cs - s);
    a0 = (A + 1) - up * (A - 1) * cs + s; a1 = up * 2 * ((A - 1) - up * (A + 1) * cs); a2 = (A + 1) - up * (A - 1) * cs - s;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}
/** One biquad over a buffer, in place. */
export function run(x: Float32Array, c: Biquad): Float32Array {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let n = 0; n < x.length; n++) {
    const v = x[n], y = c.b0 * v + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[n] = y;
  }
  return x;
}
/** A fourth-order Butterworth, low or high, in place. */
export function butter4(x: Float32Array, kind: 'lowpass' | 'highpass', sr: number, hz: number): Float32Array {
  run(x, biquad(kind, sr, hz, 0.5412));
  return run(x, biquad(kind, sr, hz, 1.3066));
}
/** The level of a stretch, root mean square. */
export function rms(x: Float32Array, from = 0, to = x.length): number {
  let s = 0;
  const a = Math.max(0, from), b = Math.min(x.length, to);
  for (let n = a; n < b; n++) s += x[n] * x[n];
  return Math.sqrt(s / Math.max(1, b - a));
}
export function peakOf(x: Float32Array): number {
  let p = 0;
  for (let n = 0; n < x.length; n++) { const a = x[n] < 0 ? -x[n] : x[n]; if (a > p) p = a; }
  return p;
}
function scale(x: Float32Array, k: number): Float32Array { for (let n = 0; n < x.length; n++) x[n] *= k; return x; }

// --- sources --------------------------------------------------------------------------------------------------------

export interface StringSpec {
  /** where along the string the pick lands (a share of its length: a comb in the strike) */
  pick: number;
  /** the strike's brightness (the burst's low-pass, 0 dark to 1 open) */
  bright: number;
  /** the loop's damping (0 a steel string ringing bright, 1 a dull one) */
  damp: number;
  /** seconds to sixty decibels down, open */
  decay: number;
  /** the same under the palm, and the damping there */
  muteDecay: number;
  muteDamp: number;
  /** a second string a fifth over and a third an octave over, their levels, and the strum between them in seconds */
  fifth: number;
  octave: number;
  strum: number;
}
/** One string: a burst of noise round a delay with a damped, slightly lossy loop. */
function oneString(sr: number, hz: number, len: number, S: StringSpec, mute: boolean, seed: number, at: number, level: number, out: Float32Array): void {
  const L = sr / hz, N = Math.max(2, Math.floor(L - 0.5)), frac = L - 0.5 - N;
  const ap = (1 - frac) / (1 + frac);
  const line = new Float32Array(N);
  const rnd = die(seed);
  // the strike: noise darkened by `bright`, combed by the pick's place
  let lp = 0;
  const k = 0.08 + 0.92 * clamp(S.bright, 0, 1) * (mute ? 0.55 : 1);
  for (let i = 0; i < N; i++) { lp += k * (rnd() - lp); line[i] = lp; }
  const comb = Math.max(1, Math.round(clamp(S.pick, 0.02, 0.5) * N));
  const picked = new Float32Array(N);
  for (let i = 0; i < N; i++) picked[i] = line[i] - line[(i - comb + N) % N];
  let mean = 0;
  for (let i = 0; i < N; i++) mean += picked[i];
  mean /= N;
  for (let i = 0; i < N; i++) line[i] = picked[i] - mean;
  const decay = mute ? S.muteDecay : S.decay, damp = clamp(mute ? S.muteDamp : S.damp, 0, 1);
  const g = Math.pow(0.001, 1 / Math.max(1, decay * hz));
  const s = 0.5 * damp;
  let idx = 0, prev = 0, apx = 0, apy = 0;
  const start = Math.round(at * sr);
  for (let n = start; n < len; n++) {
    const y = line[idx];
    // the loop: a two-point average weighted by the damping, the loss, and an allpass for the fraction of a sample
    const f = g * ((1 - s) * y + s * prev);
    prev = y;
    const a = ap * f + apx - ap * apy;
    apx = f; apy = a;
    line[idx] = a;
    idx = idx + 1 === N ? 0 : idx + 1;
    out[n] += level * y;
  }
}
export function stringSource(sr: number, hz: number, len: number, S: StringSpec, mute: boolean, seed: number): Float32Array {
  const out = new Float32Array(len);
  oneString(sr, hz, len, S, mute, seed, 0, 1, out);
  if (S.fifth > 0.001) oneString(sr, hz * 1.4983, len, S, mute, seed + 7, S.strum, S.fifth, out);
  if (S.octave > 0.001) oneString(sr, hz * 2.003, len, S, mute, seed + 12, S.strum * 2, S.octave, out);
  return out;
}

export interface StackSpec {
  /** how many saws, and the outermost one's offset in cents */
  saws: number;
  detuneCents: number;
  /** the pulse's share against the saws, and its width (0.5 a square) */
  pulse: number;
  width: number;
  /** a sine an octave under, its level */
  sub: number;
  /** a fifth and an octave over, their levels */
  fifth: number;
  octave: number;
  /** each oscillator's own slow walk, in cents */
  drift: number;
}
/** The band-limited step's correction (two samples round a discontinuity). */
function blep(t: number, dt: number): number {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
export function stackSource(sr: number, hz: number, len: number, S: StackSpec, seed: number): Float32Array {
  const out = new Float32Array(len);
  const rnd = die(seed);
  const count = Math.max(1, Math.round(S.saws));
  const voices: Array<{ ratio: number; level: number; pulse: boolean }> = [];
  for (let i = 0; i < count; i++) {
    const off = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
    // the uneven curve: the outer pair furthest, the inner ones close
    const cents = S.detuneCents * Math.sign(off) * Math.pow(Math.abs(off), 1.6);
    voices.push({ ratio: Math.pow(2, cents / 1200), level: (1 - S.pulse) / Math.sqrt(count), pulse: false });
  }
  if (S.pulse > 0.001) voices.push({ ratio: 1, level: S.pulse, pulse: true });
  if (S.fifth > 0.001) voices.push({ ratio: 1.4983, level: S.fifth, pulse: false });
  if (S.octave > 0.001) voices.push({ ratio: 2.004, level: S.octave, pulse: false });
  for (const v of voices) {
    let ph = (rnd() + 1) / 2, walk = 0, target = 0;
    const base = (hz * v.ratio) / sr;
    const w = clamp(S.width, 0.02, 0.5);
    for (let n = 0; n < len; n++) {
      // the walk: a new place to drift toward every twentieth of a second
      if (S.drift > 0 && n % 2205 === 0) target = rnd() * S.drift;
      walk += (target - walk) * 0.0006;
      const dt = base * (1 + walk * 0.0005776);
      ph += dt;
      if (ph >= 1) ph -= 1;
      let y: number;
      if (v.pulse) {
        y = (ph < w ? 1 : -1) + blep(ph, dt);
        const t2 = ph - w < 0 ? ph - w + 1 : ph - w;
        y -= blep(t2, dt);
      } else y = 2 * ph - 1 - blep(ph, dt);
      out[n] += v.level * y;
    }
  }
  if (S.sub > 0.001) {
    const d = (TAU * hz * 0.5) / sr;
    for (let n = 0; n < len; n++) out[n] += S.sub * Math.sin(d * n);
  }
  return out;
}

export interface OrganSpec {
  /** the drawbars, each `[ratio, level]` */
  bars: ReadonlyArray<readonly number[]>;
  /** the key's click (a few milliseconds of noise), its level */
  click: number;
  /** the neighbouring wheels leaking in, their level against the bars */
  leak: number;
}
export function organSource(sr: number, hz: number, len: number, S: OrganSpec, seed: number): Float32Array {
  const out = new Float32Array(len);
  const rnd = die(seed);
  for (const [ratio, level] of S.bars) {
    if (ratio * hz > sr * 0.45) continue;
    const d = (TAU * ratio * hz) / sr, ph = (rnd() + 1) * Math.PI;
    // a sine a wheel, by a rotation (two multiplies a sample, no sine in the loop); the wheel a semitone under leaks in
    const turn = (dd: number, p0: number, lvl: number) => {
      const c = Math.cos(dd), sn = Math.sin(dd);
      let re = Math.cos(p0), im = Math.sin(p0);
      for (let n = 0; n < len; n++) { out[n] += lvl * im; const r2 = re * c - im * sn; im = re * sn + im * c; re = r2; }
    };
    turn(d, ph, level);
    if (S.leak > 0) turn(d * Math.pow(2, -1 / 12), (rnd() + 1) * Math.PI, level * S.leak);
  }
  if (S.click > 0) {
    const n1 = Math.min(len, Math.round(0.006 * sr));
    let lp = 0;
    for (let n = 0; n < n1; n++) { lp += 0.5 * (rnd() - lp); out[n] += S.click * lp * (1 - n / n1); }
  }
  return out;
}

export function noiseSource(len: number, seed: number): Float32Array {
  const out = new Float32Array(len), rnd = die(seed);
  for (let n = 0; n < len; n++) out[n] = rnd();
  return out;
}

export interface VoxSpec {
  /** how far the pitch falls across the body, in semitones (a shout falls), and the roughness of the throat (0..1) */
  fall: number;
  rough: number;
  /** the breath beside the pulses */
  air: number;
}
/** A throat: a train of pulses at the note, falling, each a little off its time and level, with breath between. */
export function voxSource(sr: number, hz: number, len: number, S: VoxSpec, seed: number): Float32Array {
  const out = new Float32Array(len), rnd = die(seed);
  let ph = 0, amp = 1;
  for (let n = 0; n < len; n++) {
    const f = hz * Math.pow(2, (-S.fall * n) / (12 * len));
    ph += (f / sr) * (1 + 0.04 * S.rough * rnd());
    if (ph >= 1) { ph -= 1; amp = 1 + 0.5 * S.rough * rnd(); }
    // a glottal pulse: open for the first two fifths of the period, shut after
    const open = ph < 0.4 ? Math.sin((Math.PI * ph) / 0.4) : 0;
    out[n] = amp * open * open - 0.2 + S.air * rnd() * (0.3 + open);
  }
  return run(out, biquad('highpass', sr, 60, 0.7));
}

// --- stages ---------------------------------------------------------------------------------------------------------

export interface WanderSpec { cents: number; hz: number; walkCents: number; jitterCents: number }
/** The pitch never still: the body re-read at a speed a slow sine, a slower walk and a fast jitter move. */
export function wander(x: Float32Array, sr: number, W: WanderSpec, seed: number): Float32Array {
  const len = x.length, out = new Float32Array(len), rnd = die(seed);
  let pos = 0, walk = 0, wt = 0, jit = 0;
  const ph0 = (rnd() + 1) * Math.PI;
  for (let n = 0; n < len; n++) {
    if (n % 4410 === 0) wt = rnd() * W.walkCents;
    walk += (wt - walk) * 0.0003;
    jit += 0.02 * (rnd() * W.jitterCents - jit);
    const cents = W.cents * Math.sin((TAU * W.hz * n) / sr + ph0) + walk + jit;
    const i = Math.floor(pos), f = pos - i;
    out[n] = i + 1 < len ? x[i] + f * (x[i + 1] - x[i]) : 0;
    pos += 1 + cents * 0.0005776;
  }
  return out;
}

/** Noise riding the tone's own level (a follower with a 5 ms rise and a 40 ms fall), added in front of the drives. */
export function rideNoise(x: Float32Array, sr: number, amount: number, tone: number, seed: number): Float32Array {
  if (amount <= 0) return x;
  const rnd = die(seed);
  const up = 1 - Math.exp(-1 / (0.005 * sr)), down = 1 - Math.exp(-1 / (0.04 * sr));
  let env = 0, lp = 0;
  const k = 0.05 + 0.95 * clamp(tone, 0, 1);
  for (let n = 0; n < x.length; n++) {
    const a = x[n] < 0 ? -x[n] : x[n];
    env += (a > env ? up : down) * (a - env);
    lp += k * (rnd() - lp);
    x[n] += amount * env * lp * 1.6;
  }
  return x;
}

export interface PushSpec {
  /** the drive into the filter, in decibels */
  driveDb: number;
  /** the corner the filter falls onto, and how far it tracks the note (0 fixed, 1 a multiple of the note at A1) */
  cutoffHz: number;
  keyTrack: number;
  /** the resonance, 0 none to 1 at the edge of singing */
  resonance: number;
  /** where the strike starts, as a multiple of the corner, and how long the fall takes */
  envMul: number;
  envTime: number;
  /** a wobble of the corner: its rate and its depth in octaves either way */
  wobbleHz: number;
  wobbleOct: number;
}
/** A drive into a four-pole low-pass that saturates in its own loop, twice a sample. */
export function push(x: Float32Array, sr: number, hz: number, P: PushSpec): Float32Array {
  const len = x.length, out = new Float32Array(len);
  const drive = Math.pow(10, P.driveDb / 20), res = 4 * clamp(P.resonance, 0, 0.98);
  const base = P.cutoffHz * Math.pow(hz / 55, clamp(P.keyTrack, 0, 1));
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0;
  const os = 2, fall = Math.exp(-1 / (Math.max(0.005, P.envTime) * sr));
  let env = P.envMul - 1;
  for (let n = 0; n < len; n++) {
    const wob = P.wobbleOct > 0 ? Math.pow(2, P.wobbleOct * Math.sin((TAU * P.wobbleHz * n) / sr)) : 1;
    const fc = clamp(base * (1 + env) * wob, 30, sr * 0.45);
    env *= fall;
    const g = 1 - Math.exp((-TAU * fc) / (sr * os));
    const u = drive * x[n];
    for (let k = 0; k < os; k++) {
      const inp = sat(u - res * s4);
      s1 += g * (inp - sat(s1));
      s2 += g * (sat(s1) - sat(s2));
      s3 += g * (sat(s2) - sat(s3));
      s4 += g * (sat(s3) - sat(s4));
    }
    out[n] = s4;
  }
  return out;
}

export interface AmpSpec {
  /** the floor in front (a tight bottom drives cleaner) and a bell before the drive (what the stage bites on) */
  hpHz: number;
  midHz: number;
  midDb: number;
  /** the gain into each stage in decibels, how many stages, and the stage's asymmetry (0 even, 1 lopsided) */
  gainDb: number;
  stages: number;
  bias: number;
  /** the tone after the stages */
  toneHz: number;
}
/** ln cosh, safe for large arguments. */
const lncosh = (x: number): number => { const a = x < 0 ? -x : x; return a > 12 ? a - 0.6931471805599453 : Math.log(Math.cosh(a)); };
/**
 * One asymmetric stage, anti-aliased by its antiderivative: `f(x) = tanh(x + b) - tanh(b)`, read as the mean of `f`
 * between this sample and the last (so the corners a hard drive makes fold back far less than a plain table's).
 */
function stage(x: Float32Array, gain: number, b: number): void {
  const tb = Math.tanh(b);
  const F = (v: number) => lncosh(v + b) - v * tb;
  let x1 = 0, F1 = F(0);
  for (let n = 0; n < x.length; n++) {
    const v = gain * x[n], Fv = F(v), d = v - x1;
    x[n] = (d > 1e-5 || d < -1e-5) ? (Fv - F1) / d : Math.tanh(0.5 * (v + x1) + b) - tb;
    x1 = v; F1 = Fv;
  }
}
export function amp(x: Float32Array, sr: number, A: AmpSpec): Float32Array {
  run(x, biquad('highpass', sr, A.hpHz, 0.7));
  if (Math.abs(A.midDb) > 0.1) run(x, biquad('peaking', sr, A.midHz, 0.8, A.midDb));
  // the drive reads the body at one level whatever the source's
  const lvl = rms(x) || 1;
  scale(x, 0.25 / lvl);
  const g = Math.pow(10, A.gainDb / 20), stages = clamp(Math.round(A.stages), 1, 3);
  for (let k = 0; k < stages; k++) {
    // a valve inverts: the lopsided side swaps every stage, and the first stage takes the whole gain
    stage(x, k === 0 ? g : Math.max(1.5, Math.sqrt(g)), (k % 2 ? -1 : 1) * 0.6 * clamp(A.bias, 0, 1));
    run(x, biquad('highpass', sr, 30, 0.7));
    if (k + 1 < stages) run(x, biquad('lowpass', sr, 7000, 0.7));
  }
  return run(x, biquad('lowpass', sr, A.toneHz, 0.7));
}

export interface CabinetSpec {
  /** the box's floor (resonant) and its lid (steep) */
  lowHz: number;
  lowQ: number;
  highHz: number;
  /** the cone's bells, each `[hz, db, q]` */
  bells: ReadonlyArray<readonly number[]>;
}
/** A speaker in a box, as a computed response: a resonant floor, the cone's bells, a fourth-order lid. */
export function cabinet(x: Float32Array, sr: number, C: CabinetSpec): Float32Array {
  run(x, biquad('highpass', sr, C.lowHz, Math.max(0.5, C.lowQ)));
  for (const [hz, db, q] of C.bells) run(x, biquad('peaking', sr, hz, q, db));
  return butter4(x, 'lowpass', sr, C.highHz);
}

export interface SamplerSpec {
  /** the converter's rate and bits, how much of it over the clean body, and the smoothing after it (nought none) */
  rateHz: number;
  bits: number;
  mix: number;
  lpHz: number;
}
/** The converter: the body held at a rate (no filter in front, so its images stay) and rounded to bits. */
export function sampler(x: Float32Array, sr: number, S: SamplerSpec): Float32Array {
  const len = x.length, wet = new Float32Array(len);
  const pk = peakOf(x) || 1, steps = Math.pow(2, clamp(S.bits, 2, 16) - 1), inc = clamp(S.rateHz, 500, sr) / sr;
  let ph = 1, held = 0;
  for (let n = 0; n < len; n++) {
    ph += inc;
    if (ph >= 1) { ph -= 1; held = (Math.round((x[n] / pk) * steps) / steps) * pk; }
    wet[n] = held;
  }
  if (S.lpHz > 0) butter4(wet, 'lowpass', sr, S.lpHz);
  const m = clamp(S.mix, 0, 1);
  for (let n = 0; n < len; n++) x[n] = (1 - m) * x[n] + m * wet[n];
  return x;
}

export interface TapeSpec {
  wowCents: number;
  wowHz: number;
  flutterCents: number;
  /** the saturation (0 none to 1 hot), the head's lid, and the hiss riding the level (a share of it) */
  drive: number;
  lpHz: number;
  hiss: number;
}
export function tape(x: Float32Array, sr: number, T: TapeSpec, seed: number): Float32Array {
  let y: Float32Array = wander(x, sr, { cents: T.wowCents, hz: T.wowHz, walkCents: T.wowCents * 0.5, jitterCents: T.flutterCents }, seed);
  if (T.drive > 0) {
    const lvl = rms(y) || 1, k = 1 + 5 * clamp(T.drive, 0, 1);
    scale(y, 0.3 / lvl);
    stage(y, k, 0.15);
    run(y, biquad('highpass', sr, 25, 0.7));
  }
  y = rideNoise(y, sr, T.hiss, 1, seed + 3);
  return run(y, biquad('lowpass', sr, T.lpHz, 0.7));
}

export interface SweepSpec {
  /** the band's centre from, through and to (hertz), its sharpness, and how much of the plain body stays under it */
  fromHz: number;
  midHz: number;
  toHz: number;
  q: number;
  under: number;
}
/** A resonant band walked across the body: from, through (at the middle of the body) and to, on a smooth line. */
export function sweep(x: Float32Array, sr: number, S: SweepSpec): Float32Array {
  const len = x.length, out = new Float32Array(len);
  let lo = 0, bp = 0;
  const damp = 1 / Math.max(0.5, S.q);
  for (let n = 0; n < len; n++) {
    const u = n / Math.max(1, len - 1);
    const a = u < 0.5 ? Math.log(S.fromHz) + (Math.log(S.midHz) - Math.log(S.fromHz)) * (0.5 - 0.5 * Math.cos(TAU * u))
      : Math.log(S.midHz) + (Math.log(S.toHz) - Math.log(S.midHz)) * (0.5 - 0.5 * Math.cos(TAU * (u - 0.5)));
    const f = 2 * Math.sin((Math.PI * clamp(Math.exp(a), 40, sr * 0.22)) / sr);
    // a state-variable band-pass, twice a sample for its own stability
    for (let k = 0; k < 2; k++) {
      const hi = x[n] - lo - damp * bp;
      bp += 0.5 * f * hi;
      lo += 0.5 * f * bp;
    }
    out[n] = bp + S.under * x[n];
  }
  return out;
}

export interface ScrubSpec {
  /** how many strokes (a push and a pull each) across the body, how far the hand travels in seconds of sound, and how uneven the strokes are (0..1) */
  strokes: number;
  travel: number;
  uneven: number;
}
/** A hand on the record: the body re-read by a place that goes forward and comes back, silent where the hand turns. */
export function scrub(x: Float32Array, sr: number, S: ScrubSpec, seed: number): Float32Array {
  const len = x.length, out = new Float32Array(len), rnd = die(seed);
  const strokes = Math.max(1, Math.round(S.strokes));
  // each stroke its own length (a hand is never a metronome), the last one the longest
  const w: number[] = [];
  for (let i = 0; i < strokes; i++) w.push(1 + S.uneven * rnd() * 0.6 + (i === strokes - 1 ? 0.5 : 0));
  const total = w.reduce((a, b) => a + b, 0);
  let n0 = 0;
  for (let i = 0; i < strokes; i++) {
    const n1 = i === strokes - 1 ? len : Math.min(len, n0 + Math.round((w[i] / total) * len)), span = Math.max(2, n1 - n0);
    const reach = S.travel * sr * (0.7 + 0.3 * ((rnd() + 1) / 2));
    for (let n = n0; n < n1; n++) {
      const u = (n - n0) / span;
      // out and back: the place a half cosine, the speed its slope (nought at the turns, so the turns are silent)
      const place = reach * (0.5 - 0.5 * Math.cos(TAU * u));
      const speed = Math.abs(Math.sin(TAU * u));
      const j = Math.floor(place), f = place - j;
      const v = j + 1 < len ? x[j] + f * (x[j + 1] - x[j]) : 0;
      out[n] = v * Math.min(1, speed * 1.8);
    }
    n0 = n1;
  }
  return out;
}

/**
 * Grains: the body re-read in short overlapping windows, a third of a grain apart, each from a place up to `back`
 * seconds earlier (a fixed die), mixed over the body at `share`: the strike recurs, fading, through its own tail, and a
 * held tone turns to a grain of itself. No pitch moves: every grain is read at the body's own speed.
 */
export function grains(x: Float32Array, sr: number, share: number, grainTime: number, back: number, seed: number): Float32Array {
  if (share <= 0) return x;
  const len = x.length, G = Math.max(16, Math.round(grainTime * sr)), hop = Math.max(1, Math.round(G / 3)), reach = Math.round(back * sr);
  const rnd = die(seed), out = new Float32Array(len), win = new Float32Array(G);
  for (let i = 0; i < G; i++) win[i] = 0.5 - 0.5 * Math.cos((TAU * i) / G);
  for (let c = 0; c < len; c += hop) {
    const from = Math.max(0, c - Math.round(((rnd() + 1) / 2) * reach));
    for (let i = 0; i < G && c + i < len; i++) out[c + i] += (win[i] * x[Math.min(len - 1, from + i)]) / 1.5;
  }
  const m = clamp(share, 0, 1);
  for (let n = 0; n < len; n++) out[n] = (1 - m) * x[n] + m * out[n];
  return out;
}

export interface GroundSpec {
  /** the converter the ground body is held at and rounded to */
  rateHz: number;
  bits: number;
  /** the grains' share, their length and how far back one may read, in seconds */
  grains: number;
  grainTime: number;
  back: number;
  /** a tape's saturation in front of the converter (0 none to 1 hot) and the band's lid after it */
  drive: number;
  lpHz: number;
}

/** A mouth: fixed formants `[hz, db, q]` as bells over a floor, the body's own level kept. */
export function mouth(x: Float32Array, sr: number, formants: ReadonlyArray<readonly number[]>): Float32Array {
  const dry = rms(x) || 1;
  for (const [hz, db, q] of formants) run(x, biquad('peaking', sr, hz, q, db));
  const now = rms(x) || 1;
  return scale(x, dry / now);
}

/** The ends of a loop faded into each other, so `[start, start + len)` plays round with no step. */
export function loopBake(x: Float32Array, start: number, len: number, fade: number): Float32Array {
  const out = x.slice(0, start + len);
  const f = Math.min(fade, start, len);
  for (let i = 0; i < f; i++) {
    const u = i / f, a = Math.cos(0.5 * Math.PI * u), b = Math.sin(0.5 * Math.PI * u);
    // the loop's last `f` samples fade out as the samples just before its start fade in
    out[start + len - f + i] = a * x[start + len - f + i] + b * x[start - f + i];
  }
  return out;
}

// --- the chain ------------------------------------------------------------------------------------------------------

/** What a row asks: a source and the stages it wants, each absent where the row does not ask for it. */
export interface GritSpec {
  /** the body's length in seconds, and the level its ring is set to (the stretch `ring` seconds in, a tenth long) and the strike's ceiling */
  seconds: number;
  level: number;
  ceiling: number;
  ring: number;
  string?: StringSpec | null;
  stack?: StackSpec | null;
  organ?: OrganSpec | null;
  vox?: VoxSpec | null;
  /** plain noise as the source, at this level (a gesture's) */
  noise?: number | null;
  wander?: WanderSpec | null;
  /** noise riding the tone in front of the drives: `[amount, tone]` */
  breath?: readonly number[] | null;
  mouth?: ReadonlyArray<readonly number[]> | null;
  scrub?: ScrubSpec | null;
  push?: PushSpec | null;
  amp?: AmpSpec | null;
  cabinet?: CabinetSpec | null;
  sweep?: SweepSpec | null;
  sampler?: SamplerSpec | null;
  tape?: TapeSpec | null;
  /**
   * the note's own fundamental lifted after the stages, in decibels (a bell at the note, an octave wide): a bass whose
   * weight is its own body's (a drive turns a fundamental into harmonics and gives none of it back; a sine laid beside a
   * body whose pitch walks would beat against it)
   */
  under?: number | null;
  /** the body ground: a second body of the same source and stages, saturated, held and rounded, in grains, under a band's lid; a note walks between the two */
  ground?: GroundSpec | null;
  /** a loop baked into the body: where it starts, how long it is and the fade between its ends, in seconds */
  loop?: { start: number; len: number; fade: number } | null;
}

/**
 * One body: the row's source through the row's stages, in the one order (the tone and its wander, the mouth, the hand,
 * the pushed filter, the breath, the amplifier, the cabinet, the swept band, the converter, the tape), set to the row's level.
 * `mute` asks a string for its palm-muted body; `take` another take of the same body (its own die: another pick, another
 * walk of the pitch, another breath), so a note struck twice need not be the same samples twice. Deterministic: the same
 * numbers give the same samples. `ground` asks for the row's ground body (`K.ground`), set to the same ring level as the
 * plain one, so a note that walks between the two moves its colour and not its level.
 */
export function gritBody(sr: number, hz: number, K: GritSpec, mute = false, take = 0, ground = false): Float32Array {
  const whole = K.loop ? K.loop.start + K.loop.len : K.seconds;
  const len = Math.max(64, Math.ceil(whole * sr));
  const seed = 20261111 + Math.round(hz * 16) + take * 7919;
  let x: Float32Array = new Float32Array(len);
  const add = (y: Float32Array, k = 1) => { for (let n = 0; n < len; n++) x[n] += k * y[n]; };
  if (K.string) add(stringSource(sr, hz, len, K.string, mute, seed));
  if (K.stack) add(stackSource(sr, hz, len, K.stack, seed + 1));
  if (K.organ) add(organSource(sr, hz, len, K.organ, seed + 2));
  if (K.vox) add(voxSource(sr, hz, len, K.vox, seed + 3));
  if (K.noise) add(noiseSource(len, seed + 4), K.noise);
  if (K.wander) x = wander(x, sr, K.wander, seed + 5);
  if (K.mouth) mouth(x, sr, K.mouth);
  if (K.scrub) x = scrub(x, sr, K.scrub, seed + 7);
  if (K.push) x = push(x, sr, hz, K.push);
  // the breath in front of the amplifier and behind the pushed filter (which would have taken it out again)
  if (K.breath) rideNoise(x, sr, K.breath[0], K.breath[1], seed + 6);
  if (K.amp) amp(x, sr, K.amp);
  if (K.cabinet) cabinet(x, sr, K.cabinet);
  if (K.sweep) x = sweep(x, sr, K.sweep);
  if (K.sampler) sampler(x, sr, K.sampler);
  if (K.tape) x = tape(x, sr, K.tape, seed + 8);
  // the ground body: the same body through a tape's saturation, the converter and the grains, under its band's lid
  if (ground && K.ground) {
    const Gd = K.ground;
    if (Gd.drive > 0) { scale(x, 0.3 / (rms(x) || 1)); stage(x, 1 + 5 * clamp(Gd.drive, 0, 1), 0.2); run(x, biquad('highpass', sr, 25, 0.7)); }
    sampler(x, sr, { rateHz: Gd.rateHz, bits: Gd.bits, mix: 1, lpHz: 0 });
    x = grains(x, sr, Gd.grains, Gd.grainTime, Gd.back, seed + 9);
    butter4(x, 'lowpass', sr, Gd.lpHz);
  }
  // the ring sets the level; the strike may stand `ceiling` over it and no further
  const a0 = Math.min(len - 1, Math.round(K.ring * sr)), a1 = Math.min(len, a0 + Math.round(0.1 * sr));
  if (K.under) run(x, biquad('peaking', sr, hz, 1.4, K.under));
  const ring = rms(x, a0, a1);
  let k = ring > 1e-7 ? K.level / ring : 0;
  const pk = peakOf(x);
  if (pk * k > K.ceiling) k = K.ceiling / Math.max(1e-7, pk);
  scale(x, k);
  // two milliseconds in from nought, and out to it where the body ends unlooped
  const fin = Math.min(len, Math.round(0.002 * sr));
  for (let n = 0; n < fin; n++) x[n] *= n / fin;
  if (K.loop) return loopBake(x, Math.round(K.loop.start * sr), Math.round(K.loop.len * sr), Math.round(K.loop.fade * sr));
  const fout = Math.min(len, Math.round(0.02 * sr));
  for (let n = 0; n < fout; n++) x[len - 1 - n] *= n / fout;
  return x;
}
