// snare-real (11-05), scratch: which backbeat row plays where. For every featured track and for every Map genre's
// spell over a handful of seeds and themes: the backbeat-family events by voice in the compiled program (after a
// place's sound swap), with their layer, velocity and share.
//   node tools/snare-real-who.ts [featured|genres|all]
const W = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const { played } = await import(`${W}/packages/deep-house/tools/link-digest.ts`);
const { programOf } = await import(`${W}/packages/deep-house/src/performance.ts`);
const { FEATURED } = await import(`${W}/packages/deep-house/src/featured.ts`);
const fs = await import('node:fs');
const quiet = <T>(fn: () => T): T => { const a = console.log, b = console.warn; console.log = () => {}; console.warn = () => {}; try { return fn(); } finally { console.log = a; console.warn = b; } };
const SN = new Set(['snare', 'snareDry', 'snareCrack', 'snareGhost', 'clap', 'rimshot', 'snareBreak', 'snareBreakB', 'snareBreakC']);
const what = process.argv[2] ?? 'all';
const count = (link: string) => {
  const { plan } = quiet(() => played(link)) as any;
  const pr: any = quiet(() => programOf(plan));
  const c: Record<string, number> = {};
  for (const e of pr.events) if (SN.has(e.voice)) { const k = `${e.voice}${e.p?.hit === 'ghost' ? '(ghost)' : ''}`; c[k] = (c[k] ?? 0) + 1; }
  return { bpm: pr.bpm, bars: plan.bars, c };
};
const fmt = (c: Record<string, number>) => Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || '-';
if (what !== 'genres') for (const p of FEATURED as any[]) p.links.forEach((link: string, i: number) => {
  const r = count(link);
  console.log(`${p.name} - ${p.labels[i]}`.padEnd(34), `${Math.round(r.bpm)} BPM`.padEnd(8), '|', fmt(r.c), '|', link);
});
if (what !== 'featured') {
  const G = JSON.parse(fs.readFileSync(`${W}/packages/deep-house/src/genres/genres.json`, 'utf8'));
  const { BIRDS } = await import(`${W}/packages/deep-house/src/spell.ts`);
  const AB: Record<string, string> = { ember: 'em', tide: 'ti', zephyr: 'ze', root: 'ro', gleam: 'gl', veil: 've', spark: 'sp', loom: 'lo' };
  for (const f of G.families) for (const s of [{ label: f.label, spell: f.spell, fam: true }, ...(f.subs ?? [])]) {
    const spell = { ...(f.spell ?? {}), ...(s.spell ?? {}) };
    if (!Object.keys(spell).length && s.label !== 'Deep House') continue;
    if (!s.fam && !s.tuned) continue;
    const sp = Object.entries(spell).map(([k, v]) => `${AB[k] ?? k}:${(+v).toFixed(2)}`).join(',');
    const tot: Record<string, number> = {}; let themes = 0, bpm = 0;
    for (let seed = 1; seed <= 6; seed++) for (let th = 0; th < 3; th++) {
      const r = count(`seed=${seed}&v=2&theme=${th}${sp ? `&spell=${sp}` : ''}`);
      for (const [k, v] of Object.entries(r.c)) tot[k] = (tot[k] ?? 0) + v; themes++; bpm += r.bpm;
    }
    console.log(`${f.label} / ${s.label}`.padEnd(42), `${Math.round(bpm / themes)} BPM`.padEnd(8), '|', fmt(tot), '|', sp);
  }
}
