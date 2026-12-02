// **The kit in front: the figure and the kit drive, the pad glues** (round breaks-review, passes 4-5; his ear 11-05 on
// Drive - Eli's Ignition: *"before, this track had its cool drive due to pronounced piano rhythmical patterns, drums
// section, and the pad was there for gluing … now it feels like it's drowning in the synth pads, and drums, hats and
// piano somewhere far"*; and on pass 4's numbers at one place: *"we try to avoid having hardcode in the engine"*).
// Measured on the track's stems (`tools/breaks-mix-render.ts`), v2.4.1 against `local`: the pad had not moved (+0.3 dB,
// the room's stereo), the drivers had: the hats 5.5 dB down against the mix (the house's hat level and ceiling, the floor
// giving 2.5 back), the bright piano's strike 7.9 dB down under its aftersound (its pluck put back as a row of its own, `brightPianoBreak`,
// played where the kit is in front: `KIT_IN_FRONT_SOUNDS`, `src/catalogue-v2.ts`).
//
// **The rule, not a place's number:** a theme whose kit is broken (it plays a break figure, `breakRow`: the kick off the
// grid is the groove's voice) and drawn forward (Spark, the kit's edge, at 0.6 or over: the Breaks place stands at 0.7),
// at the house's pace (the top form's window, where the house's hat ceiling and the strings' opened corner are laid), has
// its kit and its figure in front. A broken kit laid back (the trip hop and downtempo grooves, Spark low: Vibe - Deep
// Dive and Vibe - Drizzle at 0.45) keeps the house's. Two moves follow from it, each the house's own number moved:
//   hatLiftDb  the kit's hats' ceiling against the mix that much over the house's (-21, the deep house window's top):
//              a broken kit's hats are its motor. Eli's hats were drawn at -13.9 against the mix; at -14 they play so
//   stringsHz  the strings' corner where the house's opened it to 2200: 1800 since pass 7 (1500 in passes 4-6 took the
//              pad's 1-2 kHz 1.7-4.5 dB down; his ear: it lost a little spark), so the figure's strike and the snare's
//              crack speak over it and the pad still fills the space
// The fast broken places play no top form and take none.
//
// His ear on pass 5 (11-05): "the mix sounds good".
import TOP_FORM_ROW from '../recipes/arrangement/top-form.json' with { type: 'json' };
import BIG_BEAT_ROW from '../recipes/arrangement/big-beat.json' with { type: 'json' };

// `carveDb`: what the carve takes off the mix, measured on Eli's first main (pass 5 at 1500 Hz: -0.8 dB; pass 7, his ear on
// pass 6, "the lighter one was filling the space a little more": the lighter carve at 1800 Hz, about half of it), given
// back on the trim, which reads no corner
export const KIT_IN_FRONT = Object.freeze({ hatLiftDb: 7, stringsHz: 1800, spark: 0.6, carveDb: 0.4 });
/**
 * Whether a theme's kit is in front: a broken kit at the house's pace (the top form's window), drawn forward by Spark (the
 * kit's edge) at `spark` or over, and no slower than the Breaks place's own window starts (the big beat form's, 100 BPM;
 * round breaks-merge-check, 11-09: at 88-99 BPM the rule reached a house recipe's broken kit, seed 3's sub room at 90).
 */
export const kitInFront = (broken: boolean, bpm: number, spark: number): boolean =>
  broken && spark >= KIT_IN_FRONT.spark && bpm >= Math.max(TOP_FORM_ROW.tempo.bpm[0], BIG_BEAT_ROW.fits.bpm[0]) && bpm <= TOP_FORM_ROW.tempo.bpm[1];
