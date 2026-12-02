// **The bass that follows the kick, on a switch** (round bigbeat, pass 2). Pass 1's sketch (`beat=a|b|c|d`, `rig=1|2|3`)
// became the form the place draws (`src/big-beat.ts`); what stays on the private switch is the one taste call left,
// his picture of the bass: `rig=2` plays the bass on every kick, held to the next, the filter breathing once a bar,
// over whatever rig the theme drew. Read by `readBypass` in a dev or preview build only; a release reads nothing.
import type { Track } from './generator.ts';
import { followTheKick } from './big-beat.ts';

export type BigBeatAsk = { rig: 2 };
export const readBigBeat = (rig: string | null): BigBeatAsk | null => (rig === '2' ? { rig: 2 } : null);

export function bigBeatSketch<T extends Track>(track: T, ask: BigBeatAsk | null): T {
  if (!ask) return track;
  track.events = followTheKick(track.events, track.barSeconds);
  return track;
}
