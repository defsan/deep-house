// riff-birds.ts — which riff the birds draw for the driven string, and where the break riff plays (round riff-birds,
// 11-26): a lab tool, in no gate.
//
//   node tools/riff-birds.ts --links <file> --out <rows.json>
//        every theme of the file (`name<TAB>link` a line) planned as the `breaks` build plays it: the main grammar and
//        its odds where the birds stand, the break grammar, the lane's runs and its switches
//   node tools/riff-birds.ts --sweep <grid.json> --seeds 1-12 --out <rows.json> [--shard i/n]
//        the same over a grid of bird stands (`{ "base": "ve:0.50,sp:0.80,lo:0.60", "axes": { "em": [...], ... } }`),
//        every seed whose first theme plays the driven string's phrase
//   node tools/riff-birds.ts --md <rows.json>[,<rows.json>...] [--first] > table.md
//        the roll table (`--first`: one theme a stand, the first seed) and each grammar's share
//
// The theme is planned with `globalThis.__riffNuLab = 'breaks'` (src/riff-phrase.ts): the main riff is the one the
// `birds` build plays too (the same die); `birds` plays it in every bar the lane plays.
import fs from 'node:fs';
import { BIRDS, HOUSE, birdOfName } from '../src/spell.ts';

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const has = (k: string) => process.argv.includes(`--${k}`);

type Part = [number, number, string];
interface Row { name: string; link: string; bpm: number; barSeconds: number; birds: Record<string, number>; stab: string; grammar: string; break: string | null;
  odds: Record<string, number>; breakOdds: Record<string, number> | null; parts: Part[]; mainBars: number; breakBars: number; switches: Array<{ bar: number; t: number; into: string }> }

async function rowsOf(links: Array<{ name: string; link: string }>): Promise<Row[]> {
  (globalThis as { __riffNuLab?: string }).__riffNuLab = 'breaks';
  const { played } = await import('./link-digest.ts');
  const out: Row[] = [];
  for (const { name, link } of links) {
    let plan: any;
    try { plan = played(link).plan; } catch { continue; }
    const r = plan.placeVoices?.riff;
    if (!r?.grammar || !r.parts) continue;
    const parts = r.parts as Part[];
    const main = parts.filter((p) => p[2] === r.grammar);
    const isBreak = (p: Part): boolean => !!r.break && r.break !== r.grammar && p[2] === r.break;
    const switches: Row['switches'] = [];
    parts.forEach((p, i) => { if (i > 0 && parts[i - 1][2] !== p[2]) switches.push({ bar: p[0] + 1, t: +(p[0] * plan.barSeconds).toFixed(1), into: isBreak(p) ? 'break' : 'main' }); });
    const bars = (ps: Part[]): number => ps.reduce((n, p) => n + p[1] - p[0], 0);
    // (the link's birds, the house where it names none)
    const named = Object.fromEntries((new URLSearchParams(link).get('spell') ?? '').split(',').filter(Boolean).map((x) => x.split(':')).map(([k, v]) => [birdOfName(k), Number(v)]));
    const birds = Object.fromEntries(BIRDS.map((b) => [b, +(named[b] ?? HOUSE[b]).toFixed(3)]));
    out.push({ name, link, bpm: plan.bpm, barSeconds: plan.barSeconds, birds, stab: String(plan.placeVoices.stab), grammar: r.grammar, break: r.break ?? null, odds: r.odds, breakOdds: r.breakOdds ?? null,
      parts, mainBars: bars(main), breakBars: bars(parts.filter(isBreak)), switches });
  }
  return out;
}

// `--band <rows.json>`: for every theme with a break riff, the two parts side by side (strokes a bar, the open share,
// the pitch classes they share, the sixteenths they share, each part's gain), the switch's risk of sounding like two bands
if (arg('band')) {
  (globalThis as { __riffNuLab?: string }).__riffNuLab = 'breaks';
  const { played } = await import('./link-digest.ts');
  const rows = (JSON.parse(fs.readFileSync(arg('band')!, 'utf8')) as Row[]).filter((r) => r.breakBars > 0);
  const jac = (a: Set<unknown>, b: Set<unknown>): number => { const u = new Set([...a, ...b]); return u.size ? [...a].filter((x) => b.has(x)).length / u.size : 1; };
  console.log('| theme | main / break | strokes a bar | open share | pitch classes shared | sixteenths shared | gain (dB) |');
  console.log('| --- | --- | --- | --- | --- | --- | --- |');
  for (const r of rows) {
    const plan: any = played(r.link).plan;
    const v = /:(riff\w+)/.exec(String(plan.placeVoices.stab))![1], bs = plan.barSeconds;
    const notes = plan.events.filter((e: any) => e.voice === v && typeof e.p?.midi === 'number');
    const side = (g: string) => {
      const bars = new Set(r.parts.filter((p) => p[2] === g).flatMap((p) => Array.from({ length: p[1] - p[0] }, (_, i) => p[0] + i)));
      const ns = notes.filter((e: any) => bars.has(Math.floor(e.t / bs + 1e-6)));
      const open = ns.filter((e: any) => !e.p.mute);
      return { n: ns.length / Math.max(1, bars.size), open: open.length / Math.max(1, ns.length), pcs: new Set(open.map((e: any) => e.p.midi % 12)),
        steps: new Set(ns.map((e: any) => Math.round((e.t / bs - Math.floor(e.t / bs + 1e-6)) * 16) % 16)), gain: ns.length ? 20 * Math.log10(Number(ns[0].p.gain ?? 1)) : 0 };
    };
    const m = side(r.grammar), b = side(r.break!);
    console.log(`| ${r.name} | ${r.grammar} / ${r.break} | ${m.n.toFixed(1)} / ${b.n.toFixed(1)} | ${Math.round(100 * m.open)} / ${Math.round(100 * b.open)} % | ${Math.round(100 * jac(m.pcs, b.pcs))} % | ${Math.round(100 * jac(m.steps, b.steps))} % | ${m.gain.toFixed(1)} / ${b.gain.toFixed(1)} |`);
  }
}

if (arg('links')) {
  const links = fs.readFileSync(arg('links')!, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => { const [name, link] = l.split('\t'); return { name, link }; });
  const rows = await rowsOf(links);
  fs.writeFileSync(arg('out')!, JSON.stringify(rows, null, 1));
  console.log(`${rows.length} of ${links.length} themes play the phrase`);
}

if (arg('sweep')) {
  const grid = JSON.parse(fs.readFileSync(arg('sweep')!, 'utf8')) as { base: string; axes: Record<string, number[]> };
  const [a, b] = arg('seeds', '1-12')!.split('-').map(Number);
  const [si, sn] = (arg('shard', '0/1')!).split('/').map(Number);
  let stands: string[][] = [[]];
  for (const [k, vs] of Object.entries(grid.axes)) stands = stands.flatMap((s) => vs.map((v) => [...s, `${k}:${v.toFixed(2)}`]));
  const links: Array<{ name: string; link: string }> = [];
  stands.forEach((s, i) => {
    if (i % sn !== si) return;
    const spell = [...s, grid.base].filter(Boolean).join(',');
    for (let seed = a; seed <= b; seed++) links.push({ name: s.join(' '), link: `seed=${seed}&v=2&spell=${spell}` });
  });
  const rows = await rowsOf(links);
  fs.writeFileSync(arg('out')!, JSON.stringify(rows, null, 1));
  console.log(`shard ${si}/${sn}: ${rows.length} of ${links.length} themes play the phrase`);
}

if (arg('md')) {
  let rows: Row[] = arg('md')!.split(',').flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as Row[]);
  if (has('first')) { const seen = new Set<string>(); rows = rows.filter((r) => !seen.has(r.name) && !!seen.add(r.name)); }
  // `--each n`: for each grammar, the n themes that roll it (as the main riff, else as the break's) where the birds pull
  // it the most, one a stand
  if (arg('each')) {
    const n = Number(arg('each')), out: Row[] = [];
    for (const g of ['strokes', 'chug', 'dark', 'walk', 'bounce', 'hits', 'grind', 'stops']) for (const k of ['main', 'break'] as const) {
      const seen = new Set<string>();
      const fit = rows.filter((r) => (k === 'main' ? r.grammar === g : r.break === g && r.breakBars > 0)).sort((x, y) => ((k === 'main' ? y.odds : y.breakOdds!)[g] - (k === 'main' ? x.odds : x.breakOdds!)[g]))
        .filter((r) => !seen.has(r.name) && !!seen.add(r.name)).slice(0, n);
      for (const r of fit) if (!out.includes(r)) out.push(r);
    }
    rows = out;
  }
  const L = { strokes: '0 today', chug: 'a chug', dark: 'b dark', walk: 'c walk', pop: 'd pop', bounce: 'e bounce', hits: 'f hits', grind: 'g grind', stops: 'h stops' } as Record<string, string>;
  const pct = (x: number): string => `${Math.round(100 * x)} %`;
  const runs = (r: Row): string => r.parts.map((p) => `${p[0] + 1}-${p[1]} ${p[2]}`).join(', ');
  console.log('| theme | link | birds (em ro gl ti) | main | odds | break | bars main / break | runs | switches (bar, t) |');
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of rows) {
    const q = new URLSearchParams(r.link);
    console.log(`| ${r.name} | \`seed=${q.get('seed')}\` | ${[r.birds.ember, r.birds.root, r.birds.gleam, r.birds.tide].map((x) => x.toFixed(2)).join(' ')} | ${L[r.grammar]} | ${pct(r.odds[r.grammar])} | ${r.break ? `${L[r.break]}${r.break === r.grammar ? ' (= main)' : ''}` : '-'} | ${r.mainBars} / ${r.breakBars} | ${runs(r)} | ${r.switches.map((s) => `${s.bar} (${s.t} s, into ${s.into})`).join('; ') || '-'} |`);
  }
  const n = rows.length, count = (f: (r: Row) => string | null): Record<string, number> => { const c: Record<string, number> = {}; for (const r of rows) { const k = f(r); if (k) c[k] = (c[k] ?? 0) + 1; } return c; };
  const main = count((r) => r.grammar), brk = count((r) => (r.breakBars ? r.break : null));
  const barsBy: Record<string, number> = {};
  for (const r of rows) for (const p of r.parts) barsBy[p[2]] = (barsBy[p[2]] ?? 0) + p[1] - p[0];
  const allBars = Object.values(barsBy).reduce((a, b) => a + b, 0);
  console.log(`\n${n} themes. Main grammar (the \`birds\` and \`breaks\` builds alike), the break grammar where a break riff plays (\`breaks\`), and each grammar's share of all the riff's bars in \`breaks\`:\n`);
  // (the odds' mean over the themes: the share the die gives on the average, without its luck)
  const mean = (f: (r: Row) => Record<string, number> | null, g: string): number => rows.reduce((s, r) => s + (f(r)?.[g] ?? 0), 0) / Math.max(1, rows.filter((r) => f(r)).length);
  console.log('| grammar | main: themes | main: share | main: the odds\' mean | break: themes | break: the odds\' mean | bars in `breaks` |');
  console.log('| --- | --- | --- | --- | --- | --- | --- |');
  for (const g of Object.keys(L)) if (g !== 'pop') console.log(`| ${L[g]} | ${main[g] ?? 0} | ${pct((main[g] ?? 0) / n)} | ${pct(mean((r) => r.odds, g))} | ${brk[g] ?? 0} | ${['walk', 'hits', 'stops'].includes(g) ? pct(mean((r) => r.breakOdds, g)) : '-'} | ${pct((barsBy[g] ?? 0) / Math.max(1, allBars))} |`);
  const withBreak = rows.filter((r) => r.breakBars).length, same = rows.filter((r) => r.break && r.break === r.grammar && !r.breakBars).length;
  console.log(`\nA break riff plays in ${withBreak} of ${n} themes (${pct(withBreak / n)}); in ${same} more the sparse phrases drew the main riff's own grammar; in the rest no phrase the riff plays is sparse.`);
}
