// `mix=` (private, for his A/B; round review-mix, 11-11): the mix review's sketches, each one a rule the review proposes,
// played over the theme the link plans. Audio only, as every bypass row: the plan, its notes' rhythm and its trim are the
// link's; a release build reads nothing. Several are joined with a dot (`mix=kick.shelf`).
//
// - `kick`, `kicksoft`: the house kick with a pitch sweep (the mined sets' kicks fall from 200-400 Hz to their note;
//   the row's starts at 54 Hz), full and half;
// - `shelf`: the master's low shelf 3 dB further down (the theme's own shelf, whatever its place gave it);
// - `mid`: the master's mid bell 3.5 dB down;
// - `sublow`: the bass line a fourth down (the fast broken places' sub at the records' 40-49 Hz);
// - `bassup`: the bass line a fifth up (the driving four's bass off the kick's note).
// - `air`: the kit's short room longer and fuller (0.9 s, the hats' send 0.6), so the top does not fall to nothing
//   between its hits.
//
// What each measured is in notes/rounds/review-mix.md.
import type { PlainTable } from '@deep-house/engine/params';

export interface MixSketch {
  /** audio-level values merged over the theme's room */
  params?: PlainTable;
  /** decibels added to the theme's own master gains */
  eq?: Partial<Record<'lowShelfDb' | 'lowMidDb' | 'midDb' | 'presenceDb' | 'airDb', number>>;
  /** semitones every bass note moves by */
  bassSemis?: number;
}

export const MIX_SKETCHES: Readonly<Record<string, MixSketch>> = Object.freeze({
  kick: { params: { kick: { startHz: 105, pitchTime: 0.055 } } },
  kicksoft: { params: { kick: { startHz: 80, pitchTime: 0.045 } } },
  shelf: { eq: { lowShelfDb: -3 } },
  mid: { eq: { midDb: -3.5 } },
  sublow: { bassSemis: -5 },
  bassup: { bassSemis: 7 },
  air: { params: { sends: { hatReverb: 0.6, roomSeconds: 0.9, roomLevel: 1.1 }, space: { kitRoom: 0.4 } } },
});

export type MixAsk = string[];
/** The sketches a `mix=` value names, in its order; `null` where it names none. */
export function readMix(raw: string | null | undefined): MixAsk | null {
  if (!raw) return null;
  const names = raw.split('.').filter((n) => Object.hasOwn(MIX_SKETCHES, n));
  return names.length ? names : null;
}
