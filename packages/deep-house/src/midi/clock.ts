// **MIDI clock out: the scheduler** (round machine-midi, `notes/plans/PLAN-MIDI.md`).
//
// One scheduler for the web and the apps. It reads the beat off the deck that owns it — the theme playing, whose
// seconds land on the context's clock through the set's grid (`deckContextTime`): a glide, a pin, a playlist's pull,
// a far seam's two clocks and a free theme's own seconds are all already in that one mapping — and makes the ticks a
// short window ahead, on the context's clock. The sink turns each into the moment it is heard (the output's latency,
// Bluetooth included where the system says it) and sends it: the web with `MIDIOutput.send(bytes, timestamp)`, the
// apps in batches that Swift schedules with CoreMIDI timestamps. No tick is ever posted at its own moment.
//
// What is sent:
//   - **clock**, 24 a beat of the theme that owns the beat, at its tempo as heard;
//   - **Start** before the first tick when a track plays from its first beat;
//   - **Song Position Pointer then Continue** when playing begins mid-track (a Play after Pause, a link at its `t=`,
//     a seek), the pointer on the next sixteenth, the first tick on it;
//   - **Stop** on Pause.
// The far end reads the wire in time order (Web MIDI and CoreMIDI deliver by timestamp), so the times keep the order:
// a pointer and its Continue land after the Stop before them and after every tick already handed out (a browser cannot
// take a tick back once sent), a destination turned on mid-run joins on a sixteenth of its own, and a tick a stall
// made late is sent late rather than lost (the far end counts them), past a few of them re-synced.
// Across a seam the clock does not stop: the ticks follow the theme arriving from the swap, on the same grid, so the
// tempo glides with the hand-over and a looper or a delay on the other end never restarts mid-blend.
//
// Pure: the deck, the context's clock and the sink are handed in, so a node check can drive it on a made-up grid.

/** What a deck must answer for the scheduler: its theme's beat, and its seconds on the context's clock and back. */
export interface BeatOwner {
  /** a beat of the theme, in its own seconds */
  beat: number;
  /** the theme itself, by identity: the same one again after a rebuild is a seek, another is a seam */
  track: unknown;
  /** the context instant a theme second falls on */
  at(themeSeconds: number): number;
  /** the theme second a context instant falls on (before the theme starts: negative) */
  themeAt(contextSeconds: number): number;
}

export type ClockEvent =
  | { kind: 'clock'; t: number }
  | { kind: 'start'; t: number }
  | { kind: 'continue'; t: number }
  | { kind: 'stop'; t: number }
  | { kind: 'spp'; t: number; sixteenths: number };

/** The bytes of an event, as the MIDI wire carries them. */
export function bytesOf(e: ClockEvent): number[] {
  switch (e.kind) {
    case 'clock': return [0xf8];
    case 'start': return [0xfa];
    case 'continue': return [0xfb];
    case 'stop': return [0xfc];
    // the pointer's 14 bits reach 16383 sixteenths (1024 bars, 34 minutes at 120 bpm); past that it wraps on 1024
    // bars, which keeps the bar and the beat for any loop of 1, 2, 4 … 1024 bars (the spec says nothing past it)
    case 'spp': { const n = Math.max(0, Math.round(e.sixteenths)) % 16384; return [0xf2, n & 0x7f, (n >> 7) & 0x7f]; }
  }
}

/** Ticks a beat, as the wire counts them. */
export const PPQ = 24;
/** How far ahead the ticks are made (s): enough to ride over a busy frame, short enough that a Pause is heard at once. */
export const AHEAD_S = 0.15;
/** The least time before the first tick for its Start to go first (s). */
const LEAD_S = 0.004;
/** How far past a tick may be and still be sent (s); a stall's ticks past it are late. */
const PAST_S = 0.002;
/** The most late ticks sent at once after a stall (a sixteenth's); more, and the far end is re-synced instead. */
const LATE_MAX = PPQ / 4;

export interface ClockRun {
  /** make the ticks up to `now + AHEAD_S`; `owner` is the deck that owns the beat, `null` with nothing playing */
  pump(now: number, playing: boolean, owner: BeatOwner | null, ahead?: number): ClockEvent[];
  /** whether the clock is running (a Start or a Continue sent, no Stop since) */
  readonly running: boolean;
  /** the tempo the last beat's ticks were made at, as heard (bpm), or `null` */
  readonly bpm: number | null;
  /** forget everything: the next pump starts again (a switch turned off and on) */
  reset(): void;
  /** for a destination turned on mid-run: the pointer and Continue on the first sixteenth not yet handed out (empty
   *  when not running); the ticks before it reach it stopped and move nothing */
  join(now: number): ClockEvent[];
  /** for a destination turned off mid-run: its Stop, after every tick it was handed (`null` when not running) */
  stopHere(now: number): ClockEvent | null;
}

export interface ClockOptions {
  /** the sink takes back what is still queued when a Stop is handed to it (the apps' shell): the Stop goes now */
  cut?: boolean;
}

export function makeClockRun(opts: ClockOptions = {}): ClockRun {
  const cut = !!opts.cut;
  let running = false;
  let owner: BeatOwner | null = null;
  let next = 0;            // the next tick of the owner, by index (PPQ a beat)
  let lastT = -Infinity;   // the context instant of the last tick made
  let stopT = -Infinity;   // the context instant of the last Stop: nothing that runs the far end again lands before it
  const recent: number[] = [];
  let bpm: number | null = null;

  const tickSec = (o: BeatOwner) => o.beat / PPQ;
  const mark = (t: number) => {
    recent.push(t);
    if (recent.length > PPQ + 1) recent.shift();
    if (recent.length === PPQ + 1) bpm = 60 / (recent[PPQ] - recent[0]);
  };

  /** The pointer and Continue on sixteenth `k` or the first after it whose tick is far enough past `floor` for both
   *  to land between (the first tick of that sixteenth is `k * PPQ / 4`). */
  function pointer(o: BeatOwner, k: number, floor: number, out: ClockEvent[]): number {
    while (o.at(k * (o.beat / 4)) < floor + LEAD_S * 2) k++;
    const t0 = o.at(k * (o.beat / 4));
    out.push({ kind: 'spp', t: t0 - LEAD_S, sixteenths: k });
    out.push({ kind: 'continue', t: t0 - LEAD_S / 2 });
    return k * (PPQ / 4);
  }

  // playing begins: Start on the theme's first beat, else the pointer on the next sixteenth and Continue. Nothing of
  // it lands before the last Stop: in a browser that Stop is after every tick already handed out, which a seek, a
  // jump or a quick Play after Pause would otherwise land among
  function begin(now: number, o: BeatOwner, out: ClockEvent[], ahead: number): boolean {
    const tick = tickSec(o);
    const floor = Math.max(now, stopT + 1e-4);
    const pos = Math.max(0, o.themeAt(now + LEAD_S));
    let j: number;
    if (pos < tick * 0.5 && o.at(0) >= floor) {
      // the theme's first beat is still out of the window (a start's lead): wait for it, so the Start and the first
      // ticks are read off one mapping, a short moment apart
      if (o.at(0) > now + ahead) return false;
      j = 0;
      out.push({ kind: 'start', t: Math.max(floor, o.at(0) - LEAD_S) });
    } else {
      // (a first beat already past, by a few ms or behind a Stop still to come, is played from the pointer: a Start
      // with its first tick lost leaves the far end a tick late)
      j = pointer(o, Math.ceil(pos / (o.beat / 4) - 1e-9), floor, out);
    }
    owner = o;
    next = j;
    lastT = -Infinity;
    recent.length = 0;
    running = true;
    return true;
  }

  /** Where a Stop goes: now where the sink takes back what is queued, else after the last tick handed out. */
  const stopAt = (now: number) => cut || lastT === -Infinity ? now : Math.max(now, lastT + 1e-4);

  function halt(now: number, out: ClockEvent[]): void {
    stopT = stopAt(now);
    out.push({ kind: 'stop', t: stopT });
    running = false;
    owner = null;
    bpm = null;
    recent.length = 0;
  }

  return {
    pump(now, playing, o, ahead = AHEAD_S) {
      const out: ClockEvent[] = [];
      if (!playing || !o || !(o.beat > 0)) {
        if (running) halt(now, out);
        return out;
      }
      if (!running && !begin(now, o, out, ahead)) return out;
      else if (o !== owner) {
        if (o.track === owner!.track) {
          // the same theme built again under the needle: a seek. Stop, the pointer, Continue.
          halt(now, out);
          if (!begin(now, o, out, ahead)) return out;
        } else {
          // a seam's swap: the arriving theme owns the beat from here, its first tick after the last one made
          const tick = tickSec(o);
          // (before any tick is made, after now)
          const from = lastT > -Infinity ? lastT : now;
          let j = Math.floor(o.themeAt(from) / tick + 1e-6) + 1;
          while (o.at(j * tick) - from < tick * 0.5) j++;
          owner = o;
          next = j;
        }
      } else if (lastT > -Infinity) {
        // a jump inside the same deck (its grid jumped): more than two ticks off where it stood is a seek
        const tick = tickSec(o);
        const drift = o.themeAt(lastT) / tick - (next - 1);
        if (Math.abs(drift) > 2) { halt(now, out); if (!begin(now, o, out, ahead)) return out; }
      }
      // a stall (a main thread held past the window) leaves ticks already past: the far end counts ticks, so a few
      // are sent late, at once, and more than a sixteenth's of them re-sync it on the place playing now
      let late = 0;
      for (let j = next; late <= LATE_MAX && j < next + 512; j++) {
        const t = owner!.at(j * tickSec(owner!));
        if (t >= now - PAST_S) break;
        if (t > lastT) late++;
      }
      if (late > LATE_MAX) {
        const o2 = owner!;
        halt(now, out);
        if (!begin(now, o2, out, ahead)) return out;
      }
      const tick = tickSec(owner!);
      for (let guard = 0; guard < 512; guard++) {
        const t = owner!.at(next * tick);
        if (t > now + ahead) break;
        next++;
        if (t <= lastT) continue;   // made already (a seam's swap onto a tick the last one covered)
        out.push({ kind: 'clock', t });
        lastT = t;
        mark(t);
      }
      return out;
    },
    get running() { return running; },
    get bpm() { return bpm; },
    reset() { running = false; owner = null; next = 0; lastT = -Infinity; stopT = -Infinity; recent.length = 0; bpm = null; },
    join(now) {
      const out: ClockEvent[] = [];
      if (!running || !owner) return out;
      // the first sixteenth whose first tick is not handed out yet, and far enough ahead to be pointed at
      pointer(owner, Math.ceil(next / (PPQ / 4)), Math.max(now, lastT), out);
      return out;
    },
    stopHere(now) {
      return running ? { kind: 'stop', t: lastT === -Infinity ? now : Math.max(now, lastT + 1e-4) } : null;
    },
  };
}
