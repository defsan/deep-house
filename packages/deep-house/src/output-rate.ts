// **One rate on the element path** (round one-rate, the owner 11-23 in his car, the app over Bluetooth: "crackle
// sound ... it's high frequency noisily slowly appear in the tracks").
//
// On the element path the context renders into a stream and WebKit's media element plays it. WebKit's player for a
// stream (`AudioMediaStreamTrackRendererCocoa`) converts every render quantum from the context's rate to its own
// output rate and keeps the frames in line by a test done on floats (`AudioSampleDataSource::pushSamplesInternal`).
// Where the two rates are one nothing is converted and the test always holds; where they part, from 2^24 frames after
// the element last started (349.5 s at 48 kHz, 380 s at 44.1 kHz) the test fails a few dozen to 150 times a second,
// and each failure drops a frame or puts one in: a fizz that rides on the music's top
// (`tools/hiss-webkit-push.c`, `notes/rounds/one-rate.md`).
//
// The two rates come from different places at different times:
// - **the stream output's** is the system audio session's rate at the moment the page's process first plays a stream,
//   and it stays that for the life of the process (WebKit's renderer unit keeps its format once it has one);
// - **a context's** is fixed when the context is made, from the page process's own copy of the session's rate, which
//   on iOS WebKit refreshes only when the page's audio session turns on or off, never on a route change.
//
// So a context made on a route other than the one the stream output was born on, or made from a stale copy, runs at
// another rate: an app opened at home on the phone's speaker (48 kHz) and played first in the car over Bluetooth
// (often 44.1 kHz), or a context the sound check builds again after the route changed.
//
// The page therefore builds every element-path context at one rate:
// - **the rate its own stream output was born at**, once it has played one;
// - before that, **the rate the Apple app says** (`rate` on the shell's pipe): the rate the content process's stream
//   output already has, where an earlier page in it played one, or else the session's rate as the app reads it now,
//   live, which is the rate the stream output will take when this page plays first;
// - and in a browser, which says nothing, the context's own default, as before.
// The direct path (the Mac app, `?out=direct`) and the checks' silent one have no stream and are unchanged.

/** The lowest and highest rates taken from the app: anything else is not a rate a context should be built at. */
const LOWEST = 8000;
const HIGHEST = 192000;

let fromShell = 0;
let listening = false;

/** A rate a context may be built at. */
export function saneRate(r: unknown): r is number {
  return typeof r === 'number' && Number.isFinite(r) && r >= LOWEST && r <= HIGHEST;
}

type Pipe = { send?: (m: { ev: string; [k: string]: unknown }) => void; on?: (kind: string, fn: (m: { kind: string; [k: string]: unknown }) => void) => void };
function pipe(): Pipe | null {
  try {
    const s = (typeof window !== 'undefined' ? window.deepHouseShell : undefined) as Pipe | undefined;
    return s && typeof s.on === 'function' ? s : null;
  } catch (e) { return null; }
}

/** Hear the app's rate (idempotent; before the page says it is ready, so the first word is not missed). */
export function hearShellRate(): void {
  if (listening) return;
  const s = pipe();
  if (!s || !s.on) return;
  listening = true;
  s.on('rate', (m) => { fromShell = saneRate(m.rate) ? m.rate : 0; });
}

/** The rate the app last said, or 0. */
export function shellRate(): number { return fromShell; }

/** Tell the app the rate the page's stream output was born at, so a page loaded again into the same process keeps it. */
export function sayStreamRate(rate: number): void {
  const s = pipe();
  if (s && typeof s.send === 'function' && saneRate(rate)) s.send({ ev: 'stream-rate', rate });
}

/**
 * The rate an element-path context is built at: the page's own stream output's where it has one, else the app's,
 * else none (the context's default).
 */
export function contextRate(streamRate: number, shell: number): number | undefined {
  if (saneRate(streamRate)) return streamRate;
  if (saneRate(shell)) return shell;
  return undefined;
}
