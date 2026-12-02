// Lab tool (round bigbeat, pass 2): the form's draw counted over random themes at a spell (the tripwire: no technique in
// more than about 40 % of the place's themes). Plans each theme as the page would and reads `track.bigBeat`.
//
//   node tools/bigbeat-share.ts --spell "em:0.72,ti:0.45,ze:0.65,sp:0.70" --n 60 [--seed 1]
import { planOf, coordinateOf } from './like/features.ts';
import { Rng } from '../src/rng.ts';

const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const quiet = <T,>(f: () => T): T => { const k = [console.log, console.info, console.warn]; console.log = console.info = console.warn = () => {}; try { return f(); } finally { [console.log, console.info, console.warn] = k; } };
const spell = arg('spell', 'em:0.72,ti:0.45,ze:0.65,sp:0.70')!, n = +arg('n', '60')!;
const r = new Rng(`bigbeat-share:${arg('seed', '1')}`);
const count: Record<string, number> = {}; let fits = 0; const rigs: Record<string, number> = {}; const draws: string[] = [];
for (let i = 0; i < n; i++) {
  const seed = r.int(1, 99999), theme = r.int(1, 8);
  const link = `https://x/?seed=${seed}&v=2&theme=${theme}&spell=${spell}`;
  const { track } = quiet(() => planOf(coordinateOf(link)));
  const bb = (track as { bigBeat?: { drawn: string[]; rig: string; corner: boolean } }).bigBeat;
  if (!bb) { draws.push(`${seed} t${theme}: not drawn (${(track as { bpm?: number }).bpm ?? '?'} BPM)`); continue; }
  fits++;
  for (const f of bb.drawn) count[f] = (count[f] ?? 0) + 1;
  rigs[bb.rig] = (rigs[bb.rig] ?? 0) + 1;
  draws.push(`${seed} t${theme}: ${bb.drawn.join(' ')} | bass ${bb.rig}${bb.corner ? ' (corner)' : ''}`);
}
console.log(draws.join('\n'));
console.log(`\n${fits} of ${n} themes fit the form; shares of the themes that fit:`);
for (const [f, c] of Object.entries(count).sort()) console.log(`  ${f.padEnd(12)} ${(100 * c / Math.max(1, fits)).toFixed(0)} %`);
console.log(`  the bass: ${Object.entries(rigs).map(([k, v]) => `${k} ${(100 * v / Math.max(1, fits)).toFixed(0)} %`).join(', ')}`);
