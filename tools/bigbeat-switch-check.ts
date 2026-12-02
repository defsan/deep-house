// bigbeat-sound (11-05), scratch: what a pair's "after" link plays at its t=, with the private switches as a preview
// build reads them (`snare=`, `kit=house`, `bus=`): the kit's voices and hit counts over the 4 bars from t.
//   node tools/bigbeat-switch-check.ts '<link without t>' <t> ['kit=house' 'bus=a' ...]
(globalThis as any).__PRIVATE_TOOLS__ = true;
const W = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const { played } = await import(`${W}/packages/deep-house/tools/link-digest.ts`);
const { readBypass, applyBypass } = await import(`${W}/packages/deep-house/src/set-plan.ts`);
const { programOf } = await import(`${W}/packages/deep-house/src/performance.ts`);
const quiet = <T>(fn: () => T): T => { const a = console.log, b = console.warn; console.log = () => {}; console.warn = () => {}; try { return fn(); } finally { console.log = a; console.warn = b; } };
const [link, t] = [process.argv[2], +process.argv[3]];
for (const sw of ['', ...process.argv.slice(4)]) {
  const { plan } = quiet(() => played(link)) as any;
  const by = readBypass(`?${link}${sw ? '&' + sw : ''}`);
  const tr = quiet(() => applyBypass({ ...plan, events: plan.events.map((e: any) => ({ ...e })) }, by));
  const pr: any = quiet(() => programOf(tr));
  const bs = pr.barSeconds;
  const ev = pr.events.filter((e: any) => e.t >= t && e.t < t + 4 * bs && ['kick', 'clap', 'hats'].includes(e.layer));
  const n: Record<string, number> = {};
  for (const e of ev) n[e.voice] = (n[e.voice] ?? 0) + 1;
  console.log(`${sw || '(none)'}: ${by?.label ?? 'no switch'} | ${Object.entries(n).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}
