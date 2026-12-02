// riff-nu-lab.ts — round riff-nu's switch for the node tools (11-24): a lab preload, in no gate.
//
//   RIFF_NU_LAB=chug NODE_OPTIONS="--import <this file>" node tools/bless.ts      (bless's children inherit it)
//
// Sets `globalThis.__riffNuLab` (src/riff-phrase.ts) to the grammar named, so a lock check reads what a build of that
// grammar plays. Nothing in src reads the environment.
const g = process.env.RIFF_NU_LAB;
if (g) (globalThis as { __riffNuLab?: string }).__riffNuLab = g;
