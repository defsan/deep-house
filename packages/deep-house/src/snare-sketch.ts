// **The broken kit's candidates on one build** (round snare-real, his word 11-05: *"our snare sound is pretty fake, so
// it makes the drums cheap"*; round bigbeat-sound, his word 11-05: *"we can follow up on snare sound by tuning it to
// [the big beat benchmark] … This will be our benchmark not only for snare sound, but for the beat itself"*). The house
// snare stays as it was (*"the existing sounds there is fine, I wouldn't touch it"*); the broken kit plays its own
// snare (`snareBreak`, `BROKEN_KIT_SOUNDS` in `catalogue-v2.ts`), refit to the benchmark. Two switches play the others
// in its place for his A/B:
//   - `snare=a`      the break snare's first revision (round snare-real), before the refit;
//   - `snare=house`  the house snare at the broken kit too (no break snare: what local plays);
//   - `snare=squash` the refit squashed harder, its wires held longer (the snare as it sits in the benchmark's drops);
//   - `snare=low`    the refit tuned low with a longer body (where the catalog's source 12 c pulls);
// (The kick and the hats fitted to the benchmark are the kit in front's own by default since round breaks-kit,
// `src/break-kit.ts`; `kit=house` there plays the kit before it.)
// A sound swap only: every hit keeps its step, its velocity and its gain. Private-tier switches, read by `readBypass`
// in a dev or preview build only; a release reads nothing.

import type { PlanEvent, Track } from './generator.ts';

export type SnareAsk = 'a' | 'house' | 'squash' | 'low';
const SWAPS: Record<SnareAsk, Record<string, string>> = {
  a: { snareBreak: 'snareBreakA' },
  house: { snareBreak: 'snare' },
  squash: { snareBreak: 'snareBreakSquash' },
  low: { snareBreak: 'snareBreakLow' },
};
export const readSnare = (raw: string | null): SnareAsk | null => (raw && Object.prototype.hasOwnProperty.call(SWAPS, raw) ? raw as SnareAsk : null);
export function snareSketch<T extends Track>(track: T, ask: SnareAsk | null): T {
  const swap: Record<string, string> = { ...(ask ? SWAPS[ask] : {}) };
  if (!Object.keys(swap).length) return track;
  track.events = track.events.map((e) => (swap[e.voice] ? { ...e, voice: swap[e.voice] } as PlanEvent : e));
  return track;
}
