// **A theme's graph lets go of every node it built** (the phone review of
// 10-12: on an iPhone the page was killed after a while of Drum & Bass).
//
// A deck's teardown has always disconnected the deck's fader and the graph's
// out, stopped its LFOs and let go of its notes and its lazy spaces. Everything
// else the graph built — the buses, the sends, the reverb and the clap room
// (each a ConvolverNode with seconds of impulse), the hall, the dotted-eighth
// echo, the sweeps — stayed wired to each other behind the cut. Chromium does
// not mind: an island no destination pulls is collected with the page's
// references to it. WebKit frees a node only when its wrapper has been
// collected and nothing is connected into it, so an island like that lives
// until a full collection reaches it, and one with a loop in it (the echo's
// delay and its feedback gain feed each other) may never go. Headless WebKit
// measured what that costs: a six-second stereo ConvolverNode is about 37 MB
// of footprint there, a theme builds four or five, and each seam of the Drum &
// Bass tile left 70-90 MB behind (473 to 952 MB over seven seams). With the
// impulses cut to 256 frames the footprint stayed flat, so the rooms were it.
//
// So the graph keeps a list of the nodes it builds — while `buildGraph` runs,
// and while each of its lazy builders (the hall, the spaces, the echo, the
// sweep, the struck and clean paths, the shared returns) runs on a later note
// — and its `dispose` disconnects every one of them, and hands each convolver
// one frame of silence in place of its impulse (`letGoOfAll`), which WebKit
// frees at once where a disconnect waits for the collector. Over seven seams
// the footprint then went from 537 to 375 MB. The deck is off the sum before
// any of this happens, so nothing that is heard changes; and a render, or the
// node stand-in, collects nothing and is exactly what it was.

/** The list the nodes built now go into, if a graph is building. */
let into: AudioNode[] | null = null;
/** ...and, when no graph is building, the note being built on this context (`noteNodes`, `note-scope.ts`). */
let noteInto: { ctx: BaseAudioContext; list: AudioNode[] } | null = null;
let patched = false;

/** Is this a context whose graphs collect: a playing context in a browser (a render never tears a graph down). */
const collects = (ctx: BaseAudioContext): boolean =>
  typeof AudioNode !== 'undefined' && typeof (ctx as Partial<OfflineAudioContext>).startRendering !== 'function';

function patchCreates(): void {
  if (patched) return;
  patched = true;
  const proto = BaseAudioContext.prototype as unknown as Record<string, unknown>;
  for (const name of Object.getOwnPropertyNames(BaseAudioContext.prototype)) {
    if (!name.startsWith('create') || name === 'createBuffer' || name === 'createPeriodicWave') continue;
    const make = proto[name];
    if (typeof make !== 'function') continue;
    proto[name] = function (this: BaseAudioContext, ...args: unknown[]) {
      const node = (make as (...a: unknown[]) => unknown).apply(this, args);
      if (node instanceof AudioNode) {
        if (into) into.push(node);
        // a node an offline render makes inside a note (a string, a drum body) is that render's, never the note's
        else if (noteInto && node.context === noteInto.ctx) noteInto.list.push(node);
      }
      return node;
    };
  }
}

/** Run `build`, every node it makes on `ctx` going into `list`. */
export function owning<T>(ctx: BaseAudioContext, list: AudioNode[], build: () => T): T {
  if (!collects(ctx)) return build();
  patchCreates();
  const outer = into;
  into = list;
  try {
    return build();
  } finally {
    into = outer;
  }
}

/**
 * Run `build`, the nodes it makes on `ctx` outside any graph's builder going into `list`: a note's own chain (its
 * sources, envelopes, filters, panners, its LFOs and their depths), which the note lets go of whole when it has
 * finished (`note-scope.ts`). A lazy return the note happens to build first is the graph's (`owning` inside it).
 */
export function noteNodes<T>(ctx: BaseAudioContext, list: AudioNode[], build: () => T): T {
  if (!collects(ctx)) return build();
  patchCreates();
  const outer = noteInto;
  noteInto = { ctx, list };
  try {
    return build();
  } finally {
    noteInto = outer;
  }
}

/** A lazy builder of a graph, whose nodes go into the graph's `list` whenever it runs. A render's is the builder itself. */
export function ownedBy<A extends unknown[], R>(ctx: BaseAudioContext, list: AudioNode[], build: (...args: A) => R): (...args: A) => R {
  if (!collects(ctx)) return build;
  return (...args: A): R => owning(ctx, list, () => build(...args));
}

/** One frame of silence a context's convolvers are handed back, by channel count. */
const blanks = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();
function blankFor(node: ConvolverNode, channels: number): AudioBuffer {
  let per = blanks.get(node.context);
  if (!per) blanks.set(node.context, (per = new Map()));
  let b = per.get(channels);
  if (!b) per.set(channels, (b = node.context.createBuffer(channels, 1, node.context.sampleRate)));
  return b;
}

/**
 * Disconnect every node in `list`, once, and forget them. A convolver gives
 * its impulse back too: WebKit frees a node only when its wrapper has been
 * collected, and JavaScriptCore does not know that a ConvolverNode carries its
 * impulse partitioned many times over (about 37 MB for six seconds of stereo,
 * measured headless), so a disconnected room waited for a full collection that
 * a steady page seldom runs. Setting `buffer` to null does not free it in
 * WebKit; handing it one frame of silence does, at once.
 */
export function letGoOfAll(list: AudioNode[]): void {
  const drained: AudioNode[] = [];
  for (const node of list) {
    try { node.disconnect(); } catch (e) { /* already gone */ }
    if (typeof ConvolverNode !== 'undefined' && node instanceof ConvolverNode && node.buffer && node.buffer.length > 1) {
      try { node.buffer = blankFor(node, node.buffer.numberOfChannels); } catch (e) { /* a browser that will not take it */ }
    }
    giveCurveBack(node);
    if (drain(node)) drained.push(node);
  }
  holdAWhile(list.slice(), drained);
  list.length = 0;
}

// **A shaper or a filter let go leaves WebKit's list of nodes still ringing** (review iphone-hiss, the owner's iPhone
// 11-23: *"after 2-3 tracks played in the playlist the sound starts be filled in with light high frequence fizz/hiss
// noise, which slowly increasing ... I restart the app and it's all good"*).
//
// WebKit puts a node that has lost the wires into it on a list (`BaseAudioContext::m_tailProcessingNodes`), holds it
// there by a reference of its own, and walks the whole list on the audio thread after every render quantum, 375
// times a second, asking each node whether it is silent yet (`updateTailProcessingNodes`, `propagatesSilence`). A
// node leaves when it says yes, and is never freed while it is on the list. Two kinds the engine cuts never say yes:
//
// - **a WaveShaperNode that still carries its curve** (`WaveShaperNode::propagatesSilence`: a curve may answer
//   silence with sound, so only a shaper with no curve is silent);
// - **a BiquadFilterNode that carried two channels when its input was cut.** With no wire into it the filter is
//   one channel wide, so WebKit makes its two kernels again as one, and a new kernel's tail time is infinite until
//   its first render (`BiquadDSPKernel::m_tailTime`). The engine has cut the filter's own wires by then, so no
//   render ever comes.
//
// So every shaper and every stereo filter the engine had ever let go of stayed on that list for as long as the
// context lived, a few hundred more with each minute of a set, and the walk grew with them. MEASURED in headless
// WebKit (`packages/deep-house/tools/hiss-tail.ts`, 20 000 nodes of a kind cut and sampled ten seconds later): of
// the audio thread's render samples, 215 of 227 were the walk for shapers with a curve and 1145 of 1181 for stereo
// filters, a third of a core; none for a mono filter, a delay, a compressor, a convolver, a panner or a gain. And on
// the featured Vibe playlist (`tools/hiss-probe.ts`): the walk was 7 % of the audio thread's render samples at the
// end of the first track, 13 % after four, 33 % after seven and 53 % after eleven (34 minutes), and that thread ran
// at 54-57 % of a core over the last four tracks where the same tracks cost 31-38 % without the walk; Chromium's
// load stayed level. On a phone the walk outgrows the render quantum, the render falls behind its device, and the
// dropouts are what is heard; a new context (a restart) starts the list again.
//
// So, at the cut:
//
// - a shaper is handed no curve (`giveCurveBack`): it answers silent at the next quantum and leaves;
// - a filter is wired into a gain of nought that stands on the context's destination (`drain`) for `DRAIN_MS`: it
//   is rendered there as it now is, its tail time becomes a number, and it leaves when that has passed; then it is
//   cut from the drain and held as every cut node is, from that cut (`holdAWhile`).
//
// With both, in the same measures: none of the render's samples in the walk, at any track of the eleven. Nothing
// heard changes: a node is cut from every wire before either is done, and the drain adds nought to the destination.
// A render collects nothing (`collects`) and has no drain.
function giveCurveBack(node: unknown): void {
  if (typeof WaveShaperNode === 'undefined' || !(node instanceof WaveShaperNode) || !node.curve) return;
  try { node.curve = null; } catch (e) { /* a browser that will not take it */ }
}

/** How long a filter that was cut stays wired into the silent drain, in milliseconds: a few hundred render quanta. */
export const DRAIN_MS = 500;
/** A playing context's drain: a gain of nought into its destination, made once, the graph's and no note's. */
const drains = new WeakMap<BaseAudioContext, GainNode>();
function drainOf(ctx: BaseAudioContext): GainNode {
  let d = drains.get(ctx);
  if (!d) {
    // made outside any graph's or note's list: it lives as long as the context
    const outer = into, outerNote = noteInto;
    into = null; noteInto = null;
    try { d = ctx.createGain(); } finally { into = outer; noteInto = outerNote; }
    d.gain.value = 0;
    d.connect(ctx.destination);
    drains.set(ctx, d);
  }
  return d;
}
/** Wire a filter that has just been cut into its context's drain (the comment above); true where it was. */
function drain(node: unknown): boolean {
  if (typeof BiquadFilterNode === 'undefined' || !(node instanceof BiquadFilterNode) || !collects(node.context)) return false;
  try { node.connect(drainOf(node.context)); return true; } catch (e) { return false; }
}

// **A node let go is held a while after its last wire is cut** (round crash-resume, 11-03). His Mac app's WebKit
// content process aborted twice in five minutes of Vibe, on its audio thread: `AudioSummingJunction::
// updateRenderingState` from `handleDirtyAudioSummingJunctions`, before and after a render quantum, a pure virtual
// call: a node's input or AudioParam was on the context's list of junctions whose wiring changed, and was being
// destroyed while the render thread read it. The same abort is in his app on 10-27 and in Safari on 10-28.
//
// A junction goes on that list when a wire into it is made or cut, and comes off it at the next render quantum
// (a few milliseconds). WebKit destroys a node only once nothing holds it: its wrapper collected, and nothing wired
// into it. So two things feed the race:
//
// - **a cut, and the node's end, close together**: an AudioParam whose own node is gone lives on only in the wire
//   into it (an LFO's depth into a filter's frequency), so cutting that wire dirties the param and frees it in one
//   step; any node whose last holder goes in the same few milliseconds as its last wire is the same shape;
// - **a node let go still wired**: the collector takes a note's chain whole, and WebKit cuts its wires one node at
//   a time as it frees them, each cut dirtying a neighbour that is being freed beside it. Measured headless in
//   Chromium before this round: on Vibe - Solar Wind 88 nodes a second were collected still wired.
//
// So every node the engine lets go of is first cut from everything (`disconnect()`, each one, the whole chain and
// not only its door), and then held here for `HOLD_AFTER_CUT_MS` — hundreds of render quanta — before the page drops
// it. By the time WebKit can destroy it, the render thread has long read every junction the cuts dirtied, and the
// node has no wire left for its own end to cut. Nothing heard changes: what is cut is already silent and off the
// sum (a note's chain after its tail and margin, a deck after its fade, a grain after its window).
//
// What it holds is bounded by the rate things are let go: every node let go in the last two seconds, a few hundred
// on a busy theme (`heldAfterCut`), and a deck's graph for two seconds after its seam.

/** How long a node let go is held after its wires are cut, in milliseconds. */
export const HOLD_AFTER_CUT_MS = 2000;
const holding = new Set<unknown[]>();
let heldNow = 0;
let heldMost = 0;

/**
 * Hold `nodes`, already cut, for `HOLD_AFTER_CUT_MS`, then let the page drop them. `nodes` is the caller's to give.
 * `drained` are the filters among them wired into the drain (`drain`): cut from it after `DRAIN_MS`, and the hold
 * counted from that cut, their last.
 */
export function holdAWhile(nodes: unknown[], drained: AudioNode[] = []): void {
  if (!nodes.length || typeof setTimeout !== 'function') return;
  holding.add(nodes);
  heldNow += nodes.length;
  if (heldNow > heldMost) heldMost = heldNow;
  const drop = (): void => {
    holding.delete(nodes);
    heldNow -= nodes.length;
    nodes.length = 0;
  };
  const wait = (then: () => void, ms: number): void => {
    const t = setTimeout(then, ms);
    // never a reason for a node process to stay up
    (t as unknown as { unref?: () => void }).unref?.();
  };
  if (!drained.length) { wait(drop, HOLD_AFTER_CUT_MS); return; }
  wait(() => {
    for (const d of drained) { try { d.disconnect(); } catch (e) { /* already gone */ } }
    drained.length = 0;
    wait(drop, HOLD_AFTER_CUT_MS);
  }, DRAIN_MS);
}

/** Cut every wire of each of `nodes`, then hold them a while (`holdAWhile`). */
export function cutAndHold(nodes: Iterable<unknown>): void {
  const held: unknown[] = [];
  const drained: AudioNode[] = [];
  for (const n of nodes) {
    if (!n) continue;
    try { (n as { disconnect: () => void }).disconnect(); } catch (e) { /* already gone, or not a node */ }
    giveCurveBack(n);
    if (drain(n)) drained.push(n as AudioNode);
    held.push(n);
  }
  holdAWhile(held, drained);
}

/** What is held now and the most ever held at once, in nodes (a gate's and the churn tool's reading). */
export const heldAfterCut = (): { now: number; most: number } => ({ now: heldNow, most: heldMost });
