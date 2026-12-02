// Lab tool (round root-ladder): where Root acts today, read off the plans. For a set of links (the featured tracks, the
// digest's rows past the house's Root, the tiles at seeds 1-3) and a Root sweep at a few tiles, what each theme writes
// that Root moves: the bass lane's voices, the bass bus's driven copy (`bass.parallel`), the harmonic bus's edge, the
// clean door, the sub's level, the ensemble drawn, the place each lane read. And the exemption candidates: for every
// place table, whether its nearest entry would move under a Root held at the house for the reading.
//
//   node tools/root-ladder-measure.ts --out tmp/analysis/root-ladder/measure.json [--seeds 3]
//
// A debug tool: it changes no sound and writes only into --out.
import fs from 'node:fs';
import path from 'node:path';
import { planTheme, programOf, recipesFor } from '../src/mix.ts';
import { linkRead } from '../src/link.ts';
import { HOUSE, BIRDS, derive, type Spell } from '../src/spell.ts';
import { nearestEntry, legacyTable } from '../src/places.ts';
import { placeReadsOf } from '../src/generator.ts';
import FEATURED from '../src/featured.json' with { type: 'json' };
import DIGEST from './link-digest.json' with { type: 'json' };
import GENRES from '../src/genres/genres.json' with { type: 'json' };

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const OUT = arg('out', 'tmp/analysis/root-ladder/measure.json');
const SEEDS = Number(arg('seeds', '3'));
const quiet = <T,>(fn: () => T): T => { const k = [console.log, console.info, console.warn]; console.log = console.info = console.warn = () => {}; try { return fn(); } finally { [console.log, console.info, console.warn] = k; } };

type Job = { name: string; group: string; link: string };
const jobs: Job[] = [];
for (const p of (FEATURED as { playlists: Array<{ name: string; links: string[]; labels?: Record<string, string> }> }).playlists)
  p.links.forEach((l, i) => jobs.push({ name: `${p.name} - ${p.labels?.[l] ?? `#${i + 1}`}`, group: 'featured', link: l }));
const ro = (l: string) => { const m = /ro:([0-9.]+)/.exec(l); return m ? Number(m[1]) : HOUSE.root; };
for (const r of (DIGEST as { rows: Array<{ group: string; link: string }> }).rows)
  if (r.group !== 'featured' && ro(r.link) > 0.72 && !r.link.includes('v=1')) jobs.push({ name: `${r.group} ${r.link.slice(0, 60)}`, group: 'digest', link: r.link });
// the tiles (the lit stars' spells), seeds 1-n
const tiles: Array<[string, Record<string, number>]> = [];
const walk = (x: unknown) => {
  if (Array.isArray(x)) { x.forEach(walk); return; }
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    if (o.spell && typeof o.spell === 'object' && (o.label || o.name) && Object.keys(o.spell as object).length) tiles.push([String(o.label ?? o.name), o.spell as Record<string, number>]);
    Object.values(o).forEach(walk);
  }
};
walk(GENRES);
const CODE: Record<string, string> = { ember: 'em', tide: 'ti', zephyr: 'ze', root: 'ro', gleam: 'gl', veil: 've', spark: 'sp', loom: 'lo' };
const spellLink = (s: Record<string, number>) => Object.entries(s).map(([b, v]) => `${CODE[b]}:${v.toFixed(2)}`).join(',');
for (const [name, sp] of tiles) for (let s = 1; s <= SEEDS; s++) jobs.push({ name: `tile ${name} seed ${s}`, group: 'tile', link: `seed=${s}&v=2&spell=${spellLink(sp)}` });
// the sweep: Root alone moved at five tiles
const SWEEP = [0.717, 0.78, 0.86, 0.93, 1];
const sweepAt = ['Liquid', 'Chillstep', 'Techno', 'Deep House', 'Trance', 'Trip Hop', 'Downtempo'];
const breaks = { ember: 0.72, spark: 0.7, tide: 0.45, zephyr: 0.65 };
const sweepTiles: Array<[string, Record<string, number>]> = [...tiles.filter(([n]) => sweepAt.includes(n)), ['Breaks', breaks]];
for (const [name, sp] of sweepTiles) for (let s = 1; s <= SEEDS; s++) for (const r of SWEEP)
  jobs.push({ name: `sweep ${name} seed ${s} root ${r}`, group: 'sweep', link: `seed=${s}&v=2&spell=${spellLink({ ...sp, root: r })}` });

function planOf(link: string) {
  const search = link.startsWith('?') ? link : `?${link}`;
  const read = linkRead(search, { trial: false }).link;
  const seed = String(read.seed ?? '1');
  const cast = quiet(() => recipesFor({ masterSeed: seed, strategy: read.strategy, search }));
  const track = quiet(() => planTheme(seed, read.theme, { strategy: read.strategy, search, spell: cast.spell, recipe: cast.track } as never));
  const spell = { ...HOUSE, ...(cast.spell ?? {}) } as Spell;
  return { track, spell, program: programOf(track) };
}

const rows: Record<string, unknown>[] = [];
for (const j of jobs) {
  let r: Record<string, unknown>;
  try {
    const { track, spell, program } = planOf(j.link);
    const t = track as typeof track & { breakKit?: { character?: unknown; bus?: string }; dice?: Record<string, unknown>; sound?: Record<string, unknown>; trimDb?: number };
    const po = (t.paramOverrides ?? {}) as Record<string, any>;
    const base = (t.style.base as { levels: Record<string, number> }).levels;
    const byLayer: Record<string, Set<string>> = {};
    for (const e of t.events as Array<{ layer: string; voice: string }>) (byLayer[e.layer] ??= new Set()).add(e.voice);
    const voices = Object.fromEntries(Object.entries(byLayer).map(([k, v]) => [k, [...v].sort()]));
    const reads = Object.fromEntries((placeReadsOf(t) ?? []).map((p) => [p.lane, `${p.how}:${p.id ?? '-'}`]));
    r = { ...j, bpm: program.bpm, root: +spell.root.toFixed(3), drums: derive(spell).drumsOn, kit: derive(spell).kit,
      bass: voices.bass ?? [], pad: voices.pad ?? [], keys: voices.keys ?? [], stab: voices.stab ?? [], lead: voices.lead ?? [],
      parallel: po.bass?.parallel ?? null, edge: po.harmonicEdge ?? null, clean: po.cleanKeys ?? null,
      sub: +((po.levels?.sub ?? base.sub)).toFixed(2), kickDb: +((po.levels?.kick ?? base.kick)).toFixed(2), subStep: t.sound?.subDb ?? null,
      lowShelf: po.master?.lowShelfDb ?? null, ensemble: t.dice?.ensemble ?? null, recipe: (t as { recipe?: { id?: string } }).recipe?.id ?? t.dice?.recipe ?? null,
      character: t.breakKit?.character ?? null, bus: t.breakKit?.bus ?? null, trimDb: t.trimDb ?? null, reads };
  } catch (e) { r = { ...j, error: String((e as Error).message ?? e).slice(0, 200) }; }
  rows.push(r);
  process.stderr.write(`${rows.length}/${jobs.length} ${j.name}\n`);
}

// --- the exemption candidates: a Root held for the reading, table by table ----------------------------------------------
const style = (planOf('seed=1&v=2').track as { style: any }).style;
const P = style.places as Record<string, unknown> & { zones?: unknown[] };
const TABLES = ['bassSound', 'laneSound', 'grain', 'treatments', 'glueSound', 'drums', 'eq', 'bassDrive', 'form', 'harmony', 'bed', 'roles', 'riff', 'glide', 'walk', 'keys', 'support', 'development', 'sections', 'breaks', 'subSections', 'drumGrain', 'time', 'hook', 'conversation', 'journey', 'ambientVoices', 'ensemble'];
const cap = (s: Spell): Spell => ({ ...s, root: Math.min(s.root, HOUSE.root) });
const flips: Record<string, Array<{ at: string; table: string; today: string | null; capped: string | null }>> = { cap: [] };
const spellsSeen = new Map<string, { spell: Spell; bpm: number }>();
for (const r of rows) {
  if (r.error) continue;
  const { spell } = planOf(String(r.link));
  if (spell.root <= HOUSE.root) continue;
  spellsSeen.set(String(r.name), { spell, bpm: Number(r.bpm) });
}
for (const [at, { spell, bpm }] of spellsSeen) for (const table of TABLES) {
  const t = legacyTable(P as never, table as never) as Array<{ id: string }> | undefined;
  if (!t?.length) continue;
  const today = nearestEntry(t as never, spell, bpm)?.id ?? null, capped = nearestEntry(t as never, cap(spell), bpm)?.id ?? null;
  if (today !== capped) flips.cap.push({ at, table, today, capped });
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ rows, flips, tiles: Object.fromEntries(tiles) }, null, 1));
// a short table on stdout
const pick = (r: Record<string, unknown>) => `${r.name} | root ${r.root} | ${r.bpm} | bass ${(r.bass as string[])?.join('+') ?? '?'} | par ${r.parallel ? `${(r.parallel as any).blend}/${(r.parallel as any).drive}` : '-'} | edge ${r.edge ? (r.edge as any).blend : '-'} | sub ${r.sub} (${r.subStep}) | ens ${r.ensemble ?? '-'} | ${r.character ? `char ${(r.character as any).rung}` : ''}${r.error ? ` ERROR ${r.error}` : ''}`;
for (const r of rows) console.log(pick(r));
console.log(`\nflips under the cap: ${flips.cap.length}`);
for (const f of flips.cap) console.log(`  ${f.at} | ${f.table}: ${f.today} -> ${f.capped}`);
