// snare-real (11-05), scratch: where a link's snare is exposed. Per 4-bar block: the snare-family hits, the layers
// that sound, and the held/harmonic layers' events; the blocks with the snare and the least around it first.
//   node tools/snare-real-moments.ts <link> [n]
const W = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const { played } = await import(`${W}/packages/deep-house/tools/link-digest.ts`);
const { programOf } = await import(`${W}/packages/deep-house/src/performance.ts`);
const quiet = <T>(fn: () => T): T => { const a = console.log, b = console.warn; console.log = () => {}; console.warn = () => {}; try { return fn(); } finally { console.log = a; console.warn = b; } };
const link = process.argv[2], n = +(process.argv[3] ?? 6);
const { plan } = quiet(() => played(link)) as any;
const pr: any = quiet(() => programOf(plan));
const bs = pr.barSeconds, SN = /^snare/;
const sec = plan.arrangement.sections.map((s: any) => `${s.kind}@${s.startBar}+${s.bars}`).join(' ');
console.log(link, `${pr.bpm.toFixed(1)} BPM, bar ${bs.toFixed(3)} s`, sec);
const blocks: any[] = [];
for (let b0 = 0; b0 < plan.bars; b0 += 4) {
  const ev = pr.events.filter((e: any) => e.t >= b0 * bs && e.t < (b0 + 4) * bs);
  const sn = ev.filter((e: any) => SN.test(e.voice) && e.p?.hit !== 'ghost');
  const layers = [...new Set(ev.map((e: any) => e.layer))];
  const busy = ev.filter((e: any) => !['kick', 'clap', 'hats', 'shaker', 'perc'].includes(e.layer)).length;
  blocks.push({ bar: b0, t: +(b0 * bs).toFixed(1), snares: sn.length, voices: [...new Set(sn.map((e: any) => e.voice))].join(','), layers: layers.join(' '), busy });
}
for (const b of blocks.filter((b) => b.snares >= 4).sort((a, b) => a.busy - b.busy).slice(0, n)) console.log(`bar ${b.bar} t=${b.t}: ${b.snares} ${b.voices}, others ${b.busy} | ${b.layers}`);
