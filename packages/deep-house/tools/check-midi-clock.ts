// The MIDI clock's scheduler on a made-up set (round machine-midi): a grid that glides, a seam's swap onto the
// theme arriving, a Pause, a Play mid-theme, a seek. `node --test tools/check-midi-clock.ts`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { makeSetClock } from '@deep-house/engine/set-clock';
import { PPQ, bytesOf, makeClockRun } from '../src/midi/clock.ts';
import type { BeatOwner, ClockEvent } from '../src/midi/clock.ts';

/** A deck on the grid: its theme's first beat on grid beat `startBeat`, a theme beat `beat` seconds at its own tempo. */
function deckOn(clock: ReturnType<typeof makeSetClock>, startBeat: number, beat: number, track: object): BeatOwner {
  return { beat, track, at: (s) => clock.timeAt(startBeat + s / beat), themeAt: (t) => (clock.beatAt(t) - startBeat) * beat };
}

/** Drive the run every 25 ms from `from` to `to`, `who(t)` the deck owning the beat then (null: paused). */
function drive(run: ReturnType<typeof makeClockRun>, from: number, to: number, who: (t: number) => BeatOwner | null): ClockEvent[] {
  const out: ClockEvent[] = [];
  for (let t = from; t < to; t += 0.025) { const o = who(t); out.push(...run.pump(t, !!o, o)); }
  return out;
}

const ticks = (es: ClockEvent[]) => es.filter((e) => e.kind === 'clock').map((e) => e.t);

test('Start on the first beat, 24 ticks a beat at the grid\'s tempo, through a glide', () => {
  const clock = makeSetClock(60 / 104, 1);
  // sixteen bars in, the grid glides to 122 over sixteen bars (a seam's glide after the blend)
  clock.glide(64, 60 / 122, 64);
  const A = deckOn(clock, 0, 60 / 104, {});
  const run = makeClockRun();
  const es = drive(run, 0.5, clock.timeAt(160), () => A);
  assert.equal(es[0].kind, 'start');
  const t = ticks(es);
  assert.ok(Math.abs(t[0] - clock.timeAt(0)) < 1e-9, 'the first tick on the first beat');
  assert.ok(t[0] - es[0].t > 0 && t[0] - es[0].t < 0.01, 'Start just before it');
  // every tick where the grid puts it
  for (let j = 0; j < t.length; j++) assert.ok(Math.abs(t[j] - clock.timeAt(j / PPQ)) < 1e-9, `tick ${j}`);
  const bpm = (j: number) => 60 / ((t[j + PPQ] - t[j]));
  assert.ok(Math.abs(bpm(10) - 104) < 0.01);
  assert.ok(Math.abs(bpm(140 * PPQ) - 122) < 0.01, `glided to ${bpm(140 * PPQ)}`);
  const mid = bpm(96 * PPQ);
  assert.ok(mid > 104.5 && mid < 121.5, `mid-glide ${mid}`);
});

test('a seam\'s swap: the arriving theme owns the beat with no tick lost or doubled', () => {
  const clock = makeSetClock(60 / 104, 0);
  const A = deckOn(clock, 0, 60 / 104, {});
  // the arriving theme laid on grid beat 32, its own beat at 122 (it plays on the grid's tempo through the blend)
  const B = deckOn(clock, 32, 60 / 122, {});
  clock.glide(48, 60 / 122, 32);
  const swap = clock.timeAt(48.3);
  const run = makeClockRun();
  const es = drive(run, 0, clock.timeAt(100), (t) => (t < swap ? A : B));
  assert.equal(es.filter((e) => e.kind !== 'clock').map((e) => e.kind).join(), 'start', 'no Stop or Start at the seam');
  const t = ticks(es);
  const gaps = t.slice(1).map((x, i) => x - t[i]);
  for (let i = 1; i < gaps.length; i++) assert.ok(Math.abs(gaps[i] / gaps[i - 1] - 1) < 0.02, `interval ${i}: ${gaps[i - 1]} → ${gaps[i]}`);
});

test('Pause sends Stop after the last tick; Play mid-theme sends the pointer then Continue on that sixteenth', () => {
  const clock = makeSetClock(0.5, 0);
  const A = deckOn(clock, 0, 0.5, {});
  const run = makeClockRun();
  const first = drive(run, 0, 10.01, () => A);
  const stop = run.pump(10.02, false, null);
  assert.equal(stop.length, 1);
  assert.equal(stop[0].kind, 'stop');
  assert.ok(stop[0].t > Math.max(...ticks(first)));
  // played again from second 13.1: a new deck on the same grid, the theme's place moved on
  const A2 = deckOn(clock, 0, 0.5, {});
  const again = drive(run, 13.1, 15, () => A2);
  assert.equal(again[0].kind, 'spp');
  assert.equal(again[1].kind, 'continue');
  const n = (again[0] as { sixteenths: number }).sixteenths;
  assert.ok(n * 0.125 >= 13.1 && n * 0.125 < 13.1 + 0.25, `the pointer on the next sixteenth, ${n}`);
  const t = ticks(again);
  assert.ok(Math.abs(t[0] - n * 0.125) < 1e-9, 'the first tick on the pointer\'s sixteenth');
  assert.deepEqual(bytesOf(again[0]), [0xf2, n & 0x7f, n >> 7]);
});

test('a seek (the same theme built again under the needle) sends Stop, the pointer and Continue', () => {
  const clock = makeSetClock(0.5, 0);
  const track = {};
  const A = deckOn(clock, 0, 0.5, track);
  const run = makeClockRun();
  drive(run, 0, 5, () => A);
  // the seek: the same theme, its first beat moved so second 5 of the context is second 40 of the theme
  const S = { beat: 0.5, track, at: (s: number) => s - 35, themeAt: (t: number) => t + 35 };
  const es = drive(run, 5, 6, () => S);
  assert.deepEqual(es.filter((e) => e.kind !== 'clock').map((e) => e.kind), ['stop', 'spp', 'continue']);
  const n = (es[1] as { sixteenths: number }).sixteenths;
  assert.ok(n >= 40 / 0.125 && n <= 40 / 0.125 + 2);
});

// ---- the far end (round review-fix-midi): what a drum machine makes of the wire ----

/** The messages in the order the wire carries them: by their time (Web MIDI and CoreMIDI deliver by timestamp), equal
 *  times in the order they were handed out. */
const byTime = (es: ClockEvent[]) => es.map((e, i) => [e, i] as const).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]).map((x) => x[0]);

/** A receiver that counts ticks: Start puts it at 0, the pointer (honoured only while stopped, as the spec sends it)
 *  at its sixteenth, Continue and Start run it, Stop halts it; each tick while running plays the place it stands on
 *  and moves it on. `heard` is each tick it played, with the place it played it as. */
function receive(es: ClockEvent[]) {
  let running = false, pos = 0;
  const heard: Array<{ e: ClockEvent; t: number; pos: number }> = [];
  for (const e of byTime(es)) {
    if (e.kind === 'start') { running = true; pos = 0; }
    else if (e.kind === 'continue') running = true;
    else if (e.kind === 'stop') running = false;
    else if (e.kind === 'spp') { if (!running) pos = e.sixteenths * (PPQ / 4); }
    else if (running) { heard.push({ e, t: e.t, pos }); pos++; }
  }
  return { running, heard };
}

/** The deck each tick was made off, by the pump that made it. */
const madeBy = new WeakMap<ClockEvent, BeatOwner>();
/** Every tick the far end played was played as the place the deck it was made off puts it (to 1/1000 of a tick). */
function inPlace(heard: Array<{ e: ClockEvent; t: number; pos: number }>) {
  for (const h of heard) {
    const o = madeBy.get(h.e)!;
    const want = o.themeAt(h.t) / (o.beat / PPQ);
    assert.ok(Math.abs(want - h.pos) < 1e-3, `a tick at ${h.t.toFixed(4)} played as ${h.pos}, the grid's ${want.toFixed(3)}`);
  }
}

/** As `drive`, at pump times of its own, and with `cut`: a sink that takes back what is queued at a Stop (the apps'). */
function driveAt(run: ReturnType<typeof makeClockRun>, times: number[], who: (t: number) => BeatOwner | null, cut = false): ClockEvent[] {
  let out: ClockEvent[] = [];
  for (const t of times) {
    const o = who(t);
    const es = run.pump(t, !!o, o);
    if (o) for (const e of es) madeBy.set(e, o);
    const stop = es.find((e) => e.kind === 'stop');
    if (cut && stop) out = out.filter((e) => e.t <= t);
    out.push(...es);
  }
  return out;
}
const every = (from: number, to: number, step = 0.025) => { const ts: number[] = []; for (let t = from; t < to; t += step) ts.push(t); return ts; };

test('a seek in a browser: the far end is running at the new place, with no tick played as the old one', () => {
  const clock = makeSetClock(0.5, 0);
  const track = {};
  const A = deckOn(clock, 0, 0.5, track);
  const S = { beat: 0.5, track, at: (s: number) => s - 35, themeAt: (t: number) => t + 35 };
  for (const cut of [false, true]) {
    const run = makeClockRun({ cut });
    const es = driveAt(run, every(0, 8), (t) => (t < 5 ? A : S), cut);
    const r = receive(es);
    assert.ok(r.running, `${cut ? 'the apps' : 'a browser'}: the far end is left stopped after the seek`);
    inPlace(r.heard);
    // a Stop, then the pointer, then Continue, in the wire's order
    const said = byTime(es).filter((e) => e.kind !== 'clock').map((e) => e.kind);
    assert.deepEqual(said, ['start', 'stop', 'spp', 'continue'], `${cut ? 'the apps' : 'a browser'}: ${said}`);
  }
});

test('the grid jumped under the same deck: Stop, the pointer, Continue in the wire\'s order, running at the new place', () => {
  const clock = makeSetClock(0.5, 0);
  let shift = 0;
  const A = { beat: 0.5, track: {}, at: (s: number) => s - shift, themeAt: (t: number) => t + shift };
  const run = makeClockRun();
  const times = every(0, 8);
  const es: ClockEvent[] = [];
  const shifts: Array<[number, number]> = [];
  // (the jump is the grid's own, under the same deck: each tick is checked against the place it was made for)
  const made = new WeakMap<ClockEvent, number>();
  for (const t of times) {
    if (t >= 5 && shift === 0) shift = 20;
    const es1 = run.pump(t, true, A);
    for (const e of es1) made.set(e, shift);
    es.push(...es1);
  }
  void clock;
  const r = receive(es);
  assert.ok(r.running, 'the far end is left stopped after the jump');
  const said = byTime(es).filter((e) => e.kind !== 'clock').map((e) => e.kind);
  assert.deepEqual(said, ['start', 'stop', 'spp', 'continue']);
  for (const h of r.heard) assert.ok(Math.abs((h.t + made.get(h.e)!) / (0.5 / PPQ) - h.pos) < 1e-3, `a tick at ${h.t} played as ${h.pos}`);
});

test('a stall past the window: a few late ticks are sent late, never lost; a long one re-syncs (Stop, pointer, Continue)', () => {
  const clock = makeSetClock(0.5, 0);
  const A = deckOn(clock, 0, 0.5, {});
  for (const [gap, resync] of [[0.25, false], [0.8, true]] as const) {
    const run = makeClockRun();
    const times = [...every(0, 3), ...every(3 + gap, 6)];
    const es = driveAt(run, times, () => A);
    const r = receive(es);
    assert.ok(r.running, `a ${gap} s stall: the far end stopped`);
    inPlace(r.heard);
    const said = byTime(es).filter((e) => e.kind !== 'clock').map((e) => e.kind);
    assert.deepEqual(said, resync ? ['start', 'stop', 'spp', 'continue'] : ['start'], `a ${gap} s stall: ${said}`);
    // no tick handed out twice, and none before the one made before it
    const t = es.filter((e) => e.kind === 'clock').map((e) => e.t);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1], `tick ${i} not after the one before`);
  }
});

test('Pause then Play within the window: the pointer lands after the Stop in a browser', () => {
  const clock = makeSetClock(0.5, 0);
  const A = deckOn(clock, 0, 0.5, {});
  const run = makeClockRun();
  const A2 = deckOn(clock, 0, 0.5, {});
  const es = [...driveAt(run, every(0, 4), () => A), ...run.pump(4.0, false, null), ...driveAt(run, every(4.05, 6), () => A2)];
  const r = receive(es);
  assert.ok(r.running, 'the far end is left stopped');
  inPlace(r.heard);
});

test('a first beat a few ms past when the clock begins: the pointer, not a Start whose first tick is lost', () => {
  for (const late of [0.001, 0.003, 0.005]) {
    const A = { beat: 0.5, track: {}, at: (s: number) => 10 - late + s, themeAt: (t: number) => t - (10 - late) };
    const run = makeClockRun();
    const es = driveAt(run, every(10, 12), () => A);
    const r = receive(es);
    assert.ok(r.running);
    inPlace(r.heard);
  }
});

test('a destination turned on mid-run joins on a sixteenth with the pointer and Continue; one turned off hears Stop', () => {
  const clock = makeSetClock(0.5, 0);
  const A = deckOn(clock, 0, 0.5, {});
  for (const cut of [false, true]) {
    const run = makeClockRun({ cut });
    const before = driveAt(run, every(0, 3), () => A);
    // at 3 s the second destination is turned on and the first turned off
    const join = run.join(3);
    const leave = run.stopHere(3);
    const after = driveAt(run, every(3, 6), () => A);
    const b = receive([...join, ...after]);
    assert.ok(b.running, 'the one turned on does not run');
    assert.ok(b.heard.length > 100);
    inPlace(b.heard);
    const a = receive([...before, leave]);
    assert.ok(!a.running, 'the one turned off is left running');
    inPlace(a.heard);
  }
});

test('the pointer past its 14 bits wraps on 1024 bars, keeping the bar and the beat', () => {
  assert.deepEqual(bytesOf({ kind: 'spp', t: 0, sixteenths: 16384 + 4 * 16 + 5 }), [0xf2, 4 * 16 + 5, 0]);
  assert.deepEqual(bytesOf({ kind: 'spp', t: 0, sixteenths: 16383 }), [0xf2, 0x7f, 0x7f]);
});
