// **MIDI clock out: the page's half** (round machine-midi, `notes/plans/PLAN-MIDI.md`).
//
// The scheduler (`clock.ts`) makes the ticks off the deck that owns the beat; this file feeds it, a worker's tick
// every 25 ms (a hidden tab keeps its rate), and hands what it makes to the way out:
//   - **the web**: Web MIDI, asked for only when the switch goes on (no sysex); every output it lists is a
//     destination, followed as it comes and goes, each with its own on and off; a message goes out with
//     `MIDIOutput.send(bytes, timestamp)` at the moment it is heard;
//   - **the apps**: the shell's CoreMIDI (`apple/Sources/MidiClock.swift`), which has a virtual source named "Deep
//     House" for an app on the same device; the page posts each pump's messages as one batch, stamped on its own
//     clock, and Swift schedules them on the host's.
//
// **When a message is heard.** The ticks are made on the context's clock; the moment one is heard is read off the
// context's output timestamp (the second of its clock the output plays now, and when), smoothed so a timestamp's own
// jitter never reaches the ticks, plus the listener's offset. The apps add what the route says on top where the page
// cannot know it (a Bluetooth route's delay on iOS): the page says how far ahead of its clock it already put them.
//
// **Each destination hears a whole story.** One turned on while the clock runs joins with the pointer and Continue on
// a sixteenth of its own; one turned off (or a page going away) hears Stop; the readings of the output's timestamp
// start again after a Stop, as at the first Play, since a paused context is suspended and its first readings wander.

import type { Control } from '../control.ts';
import { deckContextTime, deckThemeTime } from '@deep-house/engine/deck';
import type { DeckTime } from '@deep-house/engine/deck';
import { startClock } from '@deep-house/engine/clock';
import { AHEAD_S, bytesOf, makeClockRun } from './clock.ts';
import type { BeatOwner, ClockEvent } from './clock.ts';
import { OFFSET_MAX, midiWay, readMidi, writeMidi } from './settings.ts';
import type { MidiSettings } from './settings.ts';
import { note } from '../ledger.ts';

/** A destination, as the section lists it. */
export interface MidiPort { id: string; name: string }

/** What the section draws. One value until something changes. */
export interface MidiState {
  way: 'web' | 'shell' | null;
  settings: MidiSettings;
  /** `off`: the switch is off; `asking`: the browser is asked; `refused`: it said no; `on`: sending (or ready to) */
  status: 'off' | 'asking' | 'refused' | 'on';
  ports: MidiPort[];
  /** the tempo being sent (bpm), or `null` while nothing plays */
  bpm: number | null;
  running: boolean;
}

/** How far ahead the ticks are made with the page hidden (s): a hidden page's timers come later. */
const AHEAD_HIDDEN_S = 0.4;
/** And in the apps (s): Swift sends each on time, and a Pause takes back what is queued. */
const AHEAD_SHELL_S = 0.4;

type WebAccess = { outputs: { values(): IterableIterator<{ id: string; name?: string | null; state?: string; send(data: number[], ts?: number): void }> }; onstatechange: ((e: never) => void) | null };
type Shell = { send(m: unknown): void; on(kind: string, fn: (m: Record<string, unknown>) => void): void };

let control: Control | null = null;
let state: MidiState = { way: midiWay(), settings: readMidi(), status: 'off', ports: [], bpm: null, running: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<MidiState>) => { state = { ...state, ...patch }; for (const fn of listeners) fn(); };

// the apps' shell takes back what is queued at a Stop, so a Stop goes now there; a browser cannot take a tick back
const run = makeClockRun({ cut: state.way === 'shell' });
let stopClock: (() => void) | null = null;
let access: WebAccess | null = null;
let shellReady = false;
const owners = new WeakMap<object, BeatOwner>();
/** The destinations the running clock has told it runs (a Start or a Continue each), by id: the others have not. */
let fed = new Set<string>();
/** The context the readings below were read off: another one is read afresh. */
let readOf: AudioContext | null = null;

// the context's clock to the page's (ms), smoothed
let offset: number | null = null;
let far = 0;
// when the context first ran without an output timestamp: a browser that never gives one is read by its latencies
let bareSince: number | null = null;
/** Whether the moment a sound is heard can be read yet: an output timestamp, or a context that has run a second without one. */
// and since when the output timestamp has been given: the first readings, as the output starts, wander
let validSince: number | null = null;
function heardReady(ctx: AudioContext): boolean {
  try {
    const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
    if (ts && ts.performanceTime && ts.contextTime) {
      if (validSince === null) validSince = performance.now();
      return performance.now() - validSince > 400;
    }
  } catch (e) { /* none */ }
  validSince = null;
  if (ctx.state !== 'running' || ctx.currentTime <= 0) { bareSince = null; return false; }
  if (bareSince === null) bareSince = performance.now();
  return performance.now() - bareSince > 1000;
}
/** Read the context's output timestamp once a pump, and follow the offset from its clock to the page's. */
function readOffset(ctx: AudioContext): void {
  let raw: number | null = null;
  try {
    const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
    const old = ts && ts.performanceTime ? performance.now() - ts.performanceTime : Infinity;
    if (ts && ts.contextTime != null && ts.performanceTime && old >= 0 && old < 1000) raw = ts.performanceTime - ts.contextTime * 1000;
  } catch (e) { /* read below */ }
  if (raw === null) {
    const c = ctx as AudioContext & { outputLatency?: number };
    raw = performance.now() - (ctx.currentTime - (c.outputLatency || 0) - (c.baseLatency || 0)) * 1000;
  }
  // a step of more than 20 ms that holds for a quarter second is a new route or a restart, taken at once; a single
  // reading that far out is the reading's own (a stalled render), left out; less is its jitter, smoothed
  // (while the output settles, its first second and a half, every reading is followed closely, a step included:
  // spread over a few pumps, never taken in one)
  if (offset === null || Math.abs(raw - offset) > 250) { offset = raw; far = 0; }
  else if (settling()) { far = 0; offset += (raw - offset) * 0.2; }
  else if (Math.abs(raw - offset) > 20) { if (++far >= 10) { offset = raw; far = 0; } }
  else { far = 0; offset += (raw - offset) * 0.05; }
}
/** The first second and a half of timestamps: they wander as the output starts, and are followed closely. */
const settling = (): boolean => validSince !== null && performance.now() - validSince < 1500;
/** Read the output's moment afresh: the clock halted (the context is suspended at a Pause, and may be replaced), or
 *  another context. The next Play waits for its timestamps to settle, as the first one does. */
function readAfresh(): void { offset = null; far = 0; validSince = null; bareSince = null; }
function heardMs(ctx: AudioContext, t: number): number {
  if (offset === null) readOffset(ctx);
  return offset! + t * 1000;
}

function ownerOf(deck: DeckTime & { track: unknown }): BeatOwner {
  let o = owners.get(deck);
  if (!o) {
    o = { beat: deck.program.beat, track: deck.track, at: (s) => deckContextTime(deck, s), themeAt: (t) => deckThemeTime(deck, t) };
    owners.set(deck, o);
  }
  return o;
}

function shell(): Shell | null {
  return (window as unknown as { deepHouseShell?: Shell }).deepHouseShell ?? null;
}

let lastSaid = '';
function pump(): void {
  const c = control;
  if (!c) return;
  const ctx = c.state.ctx as AudioContext | null;
  const mix = c.state.mix;
  const deck = mix && mix.record ? mix.record as unknown as DeckTime & { track: unknown } : null;
  // (nothing begins before the moment a sound is heard can be read: the first ticks would land a lead early)
  // (a theme's first beat about to pass begins it on the first timestamps there are, so a Play from the top still
  // sends Start; the offset then settles over the first second)
  const firstDue = (): boolean => {
    if (!deck || validSince === null) return false;
    const pos = deckThemeTime(deck, ctx!.currentTime + AHEAD_S);
    return pos >= 0 && pos < deck.program.beat;
  };
  const playing = !!(c.state.playing && ctx && deck && state.status === 'on' && (run.running || heardReady(ctx) || firstDue()));
  if (!ctx) { if (run.running) { send(run.pump(performance.now() / 1000, false, null), null); fed.clear(); } return; }
  if (ctx !== readOf) { readOf = ctx; readAfresh(); }
  if (playing) readOffset(ctx);
  // a destination turned on or off (or come and gone) while the clock runs
  if (playing && run.running) follow(ctx);
  const wasRunning = run.running;
  // the apps' shell schedules each message itself and can drop what a Pause leaves queued, so the page may run
  // further ahead there, over a busy page's longer frames
  const ahead = state.way === 'shell' ? AHEAD_SHELL_S : typeof document !== 'undefined' && document.hidden ? AHEAD_HIDDEN_S : AHEAD_S;
  const events = run.pump(ctx.currentTime, playing, playing ? ownerOf(deck!) : null, ahead);
  if (events.length) send(events, ctx);
  // a Start or a Continue went to every destination on; a Stop to all of them
  if (events.some((e) => e.kind === 'start' || e.kind === 'continue')) fed = new Set(wanted());
  if (!run.running) fed.clear();
  if (wasRunning && !run.running) readAfresh();
  const bpm = run.bpm != null ? +run.bpm.toFixed(1) : null;
  if (bpm !== state.bpm || run.running !== state.running) set({ bpm, running: run.running });
  const said = events.filter((e) => e.kind !== 'clock').map((e) => e.kind).join('+');
  if (said && said !== lastSaid) note('transport', `MIDI clock: ${said}`, { bpm: bpm ?? '—' });
  if (said) lastSaid = said;
}

/** The destinations on: listed (connected) and not turned off. */
function wanted(): string[] {
  const off = new Set(state.settings.off);
  const ids = state.way === 'web' ? (access ? portsOfWeb(access) : []).map((p) => p.id) : state.ports.map((p) => p.id);
  return ids.filter((id) => !off.has(id));
}

/** The destinations on now against those the clock has told it runs: Stop to each one gone off, after every tick it was
 *  handed; the pointer and Continue to each one come on, on the first sixteenth not handed out yet (the ticks before
 *  it reach it stopped and move nothing). */
function follow(ctx: AudioContext): void {
  const want = new Set(wanted());
  const gone = [...fed].filter((id) => !want.has(id));
  const come = [...want].filter((id) => !fed.has(id));
  if (gone.length) { const stop = run.stopHere(ctx.currentTime); if (stop) send([stop], ctx, gone); }
  if (come.length) send(run.join(ctx.currentTime), ctx, come);
  if (gone.length || come.length) note('transport', 'MIDI clock: a destination joined or left', { joined: come.length, left: gone.length });
  fed = want;
}

/** `to`: only these destinations, turned off or not (a Stop to one just turned off); else every one on. */
function send(events: ClockEvent[], ctx: AudioContext | null, to?: string[]): void {
  if (!events.length) return;
  const shift = state.settings.offsetMs;
  const stamped = events.map((e) => ({ bytes: bytesOf(e), ms: (ctx ? heardMs(ctx, e.t) : performance.now()) + shift }));
  if (state.way === 'web' && access) {
    const off = new Set(state.settings.off);
    const only = to ? new Set(to) : null;
    for (const out of access.outputs.values()) {
      if ((only ? !only.has(out.id) : off.has(out.id)) || (out.state && out.state !== 'connected')) continue;
      for (const m of stamped) { try { out.send(m.bytes, m.ms); } catch (err) { /* a port gone between the list and the send */ } }
    }
  } else if (state.way === 'shell' && shellReady) {
    const s = shell();
    const now = performance.now();
    // how far past the page's clock its own reading already put the ticks: the shell adds the route's delay beyond it
    const lag = ctx ? heardMs(ctx, ctx.currentTime) - now : 0;
    // a Stop to every destination takes back every tick still queued in the shell (the scheduler stamped it now: a
    // Pause is heard at once); one to a destination just turned off goes after what it was handed
    const cut = !to && events.some((e) => e.kind === 'stop');
    const out = stamped.map((m) => [+m.ms.toFixed(3), ...m.bytes]);
    if (s) s.send({ ev: 'midi', now, lag: +lag.toFixed(2), off: state.settings.off, ...(to ? { to } : {}), ...(cut ? { cut: true } : {}), events: out });
  }
  // what a loopback check reads: every message as it was handed out, on the page's clock
  const log = (window as unknown as { __midiSent?: Array<[number, ...number[]]> }).__midiSent;
  if (log) for (const m of stamped) log.push([m.ms, ...m.bytes]);
}

function portsOfWeb(a: WebAccess): MidiPort[] {
  return [...a.outputs.values()].filter((o) => !o.state || o.state === 'connected').map((o) => ({ id: o.id, name: o.name || o.id }));
}

async function openWeb(): Promise<void> {
  set({ status: 'asking' });
  try {
    const nav = navigator as Navigator & { requestMIDIAccess(o?: { sysex?: boolean }): Promise<WebAccess> };
    access = await nav.requestMIDIAccess({ sysex: false }) as unknown as WebAccess;
  } catch (e) {
    access = null;
    note('transport', 'MIDI clock: the browser refused MIDI', { why: String((e as Error)?.name ?? e).slice(0, 40) });
    set({ status: 'refused' });
    return;
  }
  if (!state.settings.on || !access) return;
  const a = access;
  a.onstatechange = () => { if (access) set({ ports: portsOfWeb(access) }); };
  set({ status: 'on', ports: portsOfWeb(a) });
  begin();
}

function openShell(): void {
  const s = shell();
  if (!s) return;
  if (!shellReady) {
    s.on('midi', (m) => {
      const ports = Array.isArray(m.ports) ? (m.ports as Array<{ id?: unknown; name?: unknown }>).filter((p) => typeof p.id === 'string').map((p) => ({ id: p.id as string, name: typeof p.name === 'string' ? p.name : p.id as string })) : [];
      set({ ports });
    });
    shellReady = true;
  }
  s.send({ ev: 'midi-on' });
  set({ status: 'on' });
  begin();
}

function begin(): void {
  run.reset();
  fed.clear();
  readAfresh();
  if (!stopClock) stopClock = startClock(pump, 25);
}

/** A clock running is stopped: the far end hears Stop, not silence (the switch off, the page going away). */
function halt(): void {
  const ctx = control?.state.ctx as AudioContext | null | undefined;
  if (run.running) send(run.pump(ctx ? ctx.currentTime : 0, false, null), ctx ?? null);
  fed.clear();
  readAfresh();
}

function end(): void {
  halt();
  if (stopClock) { stopClock(); stopClock = null; }
  run.reset();
  if (state.way === 'shell' && shellReady) shell()?.send({ ev: 'midi-off' });
  if (access) { access.onstatechange = null; access = null; }
  set({ status: 'off', bpm: null, running: false, ports: state.way === 'shell' ? state.ports : [] });
}

function apply(): void {
  if (!state.settings.on) { if (state.status !== 'off') end(); return; }
  if (state.status === 'on' || state.status === 'asking') return;
  if (state.way === 'web') void openWeb();
  else if (state.way === 'shell') openShell();
}

/** Start the clock's half for this page: where the switch is on, it goes on at once. Once a page. */
export function startMidi(c: Control): void {
  if (control) return;
  control = c;
  // the page going away (a reload, a link, the tab closed) with the clock running: Stop, so the gear is not left
  // running; a page kept for the back button and shown again plays on from the pointer and Continue
  addEventListener('pagehide', () => { if (run.running) { halt(); note('transport', 'MIDI clock: Stop as the page went away'); } });
  apply();
}

export function midiState(): MidiState { return state; }
export function watchMidi(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** Change the settings: kept at once, and the clock follows. */
export function setMidi(patch: Partial<MidiSettings>): void {
  const next: MidiSettings = { ...state.settings, ...patch };
  next.offsetMs = Math.max(-OFFSET_MAX, Math.min(OFFSET_MAX, Math.round(next.offsetMs)));
  writeMidi(next);
  const was = state.settings;
  set({ settings: next });
  if (was.on !== next.on) note('transport', next.on ? 'MIDI clock was turned on' : 'MIDI clock was turned off');
  apply();
}
