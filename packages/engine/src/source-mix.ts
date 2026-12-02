// Diagnostic instrument channels before shared buses. The score and its
// sidechain keep running; muting stops new input to shared effect returns,
// whose existing tails decay naturally.
//
// **No node is in the record until a control has moved.** A clean state —
// nothing muted, soloed or dry, every level at unity — installs nothing, and a
// state that returns to clean stops handing out channels, so the next note goes
// straight to its bus again. This is measured and not a nicety: a unity gain
// node in the path is not bit-transparent, because the notes then sum at the
// node and again at the bus in another order, and Firefox, which renders the
// same program the same way twice, read 448,395 of 3,609,416 samples different
// (worst 3.6e-7) with a clean mixer installed (the page review of 09-22,
// finding 1). The machine view's controls are for listening; opening the view
// must not be a different record.
import { line } from './ramp.ts';
import type { Line } from './ramp.ts';
import { SEND_NAMES } from './dsp.ts';
import type { VoiceOut } from './dsp.ts';
import type { Bus, Buses } from './master.ts';
import { cutAndHold, owning } from './graph-scope.ts';
import type { NoteDoors } from './note-scope.ts';

export interface SourceMix {
  mute: string[];
  solo: string[];
  dry: string[];
  /** Linear instrument gain, 0..2. Missing instruments retain unity gain. */
  gain?: Record<string, number>;
}
export const cleanSourceMix = (): SourceMix => ({ mute: [], solo: [], dry: [] });
export function sourceLevel(state: SourceMix, source: string): number {
  const value = state.gain?.[source] ?? 1;
  return Number.isFinite(value) ? Math.max(0, Math.min(2, value)) : 1;
}
export function sourceGain(state: SourceMix, source: string, send: string): number {
  return state.mute.includes(source) || (state.solo.length > 0 && !state.solo.includes(source))
    || (send !== 'dry' && state.dry.includes(source)) ? 0 : sourceLevel(state, source);
}
/** Whether a state changes nothing: every source on every send at unity. */
export function isCleanSourceMix(state: SourceMix | null | undefined): boolean {
  if (!state) return true;
  if (state.mute.length || state.solo.length || state.dry.length) return false;
  return Object.keys(state.gain ?? {}).every((source) => sourceLevel(state, source) === 1);
}

/** How long a control change takes to land, so a mute is not a click. */
const RAMP = 0.012;

export function makeSourceMixer(ctx: BaseAudioContext, buses: Buses, initial: SourceMix) {
  let state = initial;
  const channels = new Map<string, VoiceOut>();
  // Each gain is moved through the one ramp line (src/ramp.ts): a change made
  // while the last one is still ramping starts from where that had got to,
  // and nothing here needs `cancelAndHoldAtTime`, which Firefox does not have
  // — the second change on a deck used to throw there (engine review, #6).
  const gains: Array<{ source: string; send: string; node: GainNode; line: Line }> = [];
  // **A channel's gains are the mixer's, never a note's** (round machine-mute-names, 11-11: *"hard time to use Mute
  // or Solo tools, it's not always working"*). A channel's gain into a send is made the first time a note asks for
  // that send, which is while the note is being built (`playScoped`), and every node made then was counted as the
  // note's own (`noteNodes`): when that first note had finished, four seconds on, its letting go disconnected the
  // channel with it, and every later note of the instrument went into a gain wired to nothing. So a strip soloed
  // went silent a few seconds after the press, and stayed silent through RESET and every press after it. Made under
  // the mixer's own list here, they are cut only at its `dispose`.
  const owned: AudioNode[] = [];
  // the notes' own doors this mixer has taken over (`adopt`), by the note's send table, until each note lets go
  const strays = new Set<{ source: string; send: string; node: GainNode; line: Line }>();
  const adopted = new WeakSet<object>();
  const gainOf = (): GainNode => owning(ctx as BaseAudioContext, owned, () => ctx.createGain());
  return {
    /**
     * `door` is the bus's struck door where the note is struck (round PIANO-2),
     * or a clean door (round HF-NOISE), named by `doorName`; else the bus itself
     */
    output(source: string, bus: string, door: Bus | null = null, doorName = 'struck'): VoiceOut {
      const key = door ? `${source}:${bus}:${doorName}` : `${source}:${bus}`;
      if (channels.has(key)) return channels.get(key)!;
      const target = door ?? buses[bus];
      if (!target) throw new Error(`Unknown source bus ${bus}`);
      const out: VoiceOut = {};
      // Getters preserve lazy halls/background spaces. Merely drawing the
      // controls must never instantiate a convolver no instrument uses.
      for (const send of SEND_NAMES) {
        let node: GainNode | undefined;
        Object.defineProperty(out, send, { get() {
          if (!node) {
            // a send the bus does not offer (a theme with no part space) is no door at all
            const dest = target[send];
            if (!dest) return undefined;
            node = gainOf();
            const value = sourceGain(state, source, send);
            node.gain.value = value;
            node.connect(dest);
            gains.push({ source, send, node, line: line(ctx, node.gain, value) });
          }
          return node;
        } });
      }
      // The bass drive's side door (round DUB-4), where the bus has one: at the
      // source's dry level, so a muted bass mutes what it drives.
      const ride = (target as Bus & { ride?: AudioNode }).ride;
      if (ride) {
        let node: GainNode | undefined;
        Object.defineProperty(out, 'ride', { get() {
          if (!node) {
            node = gainOf();
            const value = sourceGain(state, source, 'dry');
            node.gain.value = value;
            node.connect(ride);
            gains.push({ source, send: 'dry', node, line: line(ctx, node.gain, value) });
          }
          return node;
        } });
      }
      channels.set(key, out);
      return out;
    },
    /**
     * **A sounding note's own doors, taken over** (`NoteDoors`): the doors of a note fired before this mixer was in
     * the graph, which open onto the buses themselves, and every note's doors into the theme's shared returns, which
     * no channel stands before. Each is ramped to the instrument's gain on its send (a return is a send: dry is the
     * one that stays) and moved with every state after it, until the note lets go.
     */
    adopt(note: NoteDoors) {
      if (adopted.has(note.sends)) return;
      const doors: Array<[string, GainNode]> = [...(note.direct ? note.sends : []), ...note.returns.map((d): [string, GainNode] => ['return', d])];
      if (!doors.length) return;
      const at = ctx.currentTime;
      const mine = doors.map(([send, node]) => {
        const g = { source: note.source, send, node, line: line(ctx, node.gain, node.gain.value) };
        g.line.to(sourceGain(state, g.source, g.send), at, RAMP);
        return g;
      });
      if (!note.onGone(() => { for (const g of mine) strays.delete(g); })) return;
      adopted.add(note.sends);
      for (const g of mine) strays.add(g);
    },
    set(next: SourceMix) {
      state = next;
      const at = ctx.currentTime;
      for (const g of gains) g.line.to(sourceGain(state, g.source, g.send), at, RAMP);
      for (const g of strays) g.line.to(sourceGain(state, g.source, g.send), at, RAMP);
    },
    dispose() {
      // cut, then held a while (round crash-resume, `graph-scope.ts`)
      cutAndHold(gains.map((g) => g.node));
      gains.length = 0;
      owned.length = 0;
      // the notes' doors are the notes': left as they stand, and let go with them
      strays.clear();
      channels.clear();
    },
  };
}
