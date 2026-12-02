// **The form's phrase lines** (the big beat form's seams and layers read them, `src/big-beat.ts`). Pass 7 of the Breaks
// review moved a held layer's restrikes onto these lines and seated the kit on each; his ear on Drive - Eli's Ignition
// (11-10: "it turned out to generate more boring sound, and it didn't add any beat heavy vibe as thought it would")
// retired it, so only the lines stay.
import type { Arrangement } from './arrangement.ts';

/** The form's phrase lines: each section's first bar and every eight bars inside it. */
export function waveLines(sections: Arrangement['sections']): number[] {
  const out: number[] = [];
  for (const s of sections) for (let b = s.startBar; b < s.startBar + s.bars; b += 8) out.push(b);
  return [...new Set(out)].sort((a, b) => a - b);
}
