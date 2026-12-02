// Review iphone-hiss (11-23): which kinds of node WebKit keeps walking after they are cut. WebKit puts a node that
// has lost the connections into it on a list (`BaseAudioContext::m_tailProcessingNodes`), holds it there by a
// reference of its own, and walks the list on the audio thread after every render quantum
// (`updateTailProcessingNodes`), until the node says it is silent (`propagatesSilence`). A node that never says so
// is walked, and kept, for as long as the context lives.
//
// For each kind this makes `--count` nodes on a playing context (silent: everything ends in a gain of nought), each
// fed for a second and a half, cuts every wire the way the engine does (`disconnect()` on each), waits `--wait`
// seconds for any tail to pass, and samples the content process for three seconds (`sample`): the samples under the
// render call, and how many of them are the walk. The cases beside the plain kinds:
//
// - `stereo`: fed two channels (the oscillator through a panner), as a voice behind its pan is. A filter cut while
//   it carries two channels has its kernels made again as one, with an infinite tail time until a render that never
//   comes;
// - `never pulled`: fed, and wired on into a gain that goes nowhere, so no render quantum ever reached the node;
// - `drained`: after the cut, wired into the silent sink for half a second and cut again, so it is rendered once as
//   it now is (the engine's `drain`, `graph-scope.ts`);
// - `curve handed back`: a shaper's `curve = null` after the cut (the engine's `giveCurveBack`).
//
// MEASURED 11-23, playwright's WebKit, 20 000 nodes, 10 s: the walk was 215 of 227 render samples for a shaper with a
// curve, 1145 of 1181 for a stereo filter and 1133 of 1195 for a filter never pulled; 0 for every other kind and for
// the three cures.
//
//   node tools/hiss-tail.ts [--count 20000] [--wait 10] [--engine webkit] [--only "biquad, stereo;shaper"]

import { execFileSync } from 'node:child_process';
import { playwright, launchOptions, renice } from '../../engine/tools/harness.ts';

const argv = process.argv.slice(2);
const take = (k: string, d: string) => { const i = argv.indexOf(`--${k}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const COUNT = +take('count', '20000');
const WAIT = +take('wait', '10');
const ENGINE = take('engine', 'webkit');

const PAGE = `
window.build = async (kind, count) => {
  const ctx = window.ctx = new AudioContext();
  await ctx.resume();
  const sink = ctx.createGain(); sink.gain.value = 0; sink.connect(ctx.destination);
  const osc = ctx.createOscillator(); osc.frequency.value = 220; osc.start(); osc.connect(sink);
  const curve = new Float32Array(257); for (let i = 0; i < 257; i++) curve[i] = Math.tanh(2 * (i / 128 - 1));
  const ir = ctx.createBuffer(1, 256, ctx.sampleRate); ir.getChannelData(0)[0] = 1;
  const make = {
    'none': () => null,
    'gain': () => ctx.createGain(),
    'biquad': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800; return f; },
    'biquad, never fed': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800; return f; },
    'delay': () => ctx.createDelay(0.5),
    'compressor': () => ctx.createDynamicsCompressor(),
    'convolver': () => { const c = ctx.createConvolver(); c.normalize = false; c.buffer = ir; return c; },
    'stereo panner': () => ctx.createStereoPanner(),
    'biquad, stereo': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800; return f; },
    'biquad, stereo, drained': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800; return f; },
    'delay, stereo': () => ctx.createDelay(0.5),
    'shaper, stereo, curve handed back': () => { const w = ctx.createWaveShaper(); w.curve = curve; return w; },
    'biquad, never pulled': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800; return f; },
    'biquad, never pulled, drained': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800; return f; },
    'delay, never pulled': () => ctx.createDelay(0.5),
    'compressor, never pulled': () => ctx.createDynamicsCompressor(),
    'convolver, never pulled': () => { const c = ctx.createConvolver(); c.normalize = false; c.buffer = ir; return c; },
    'shaper, no curve': () => ctx.createWaveShaper(),
    'shaper': () => { const w = ctx.createWaveShaper(); w.curve = curve; return w; },
    'shaper, curve handed back': () => { const w = ctx.createWaveShaper(); w.curve = curve; return w; },
  }[kind];
  const n = /compressor|convolver/.test(kind) ? Math.min(count, 2000) : count;
  const nodes = [];
  // "never pulled": fed, and wired on into a gain that goes nowhere, so no render quantum ever reaches the node
  const nowhere = ctx.createGain();
  // "stereo": fed two channels (the oscillator through a panner), as a voice behind its pan is
  const wide = ctx.createStereoPanner(); wide.pan.value = 0.3; osc.connect(wide);
  const from = /stereo,|stereo$/.test(kind) && kind !== 'stereo panner' ? wide : osc;
  for (let i = 0; i < n; i++) { const node = make(); if (!node) break; if (kind !== 'biquad, never fed') from.connect(node); node.connect(/never pulled/.test(kind) ? nowhere : sink); nodes.push(node); }
  await new Promise((r) => setTimeout(r, kind === 'none' ? 100 : 1500));
  // the engine's letting go (graph-scope.ts cutAndHold): every wire of each node cut; the wrappers stay
  for (const node of nodes) { try { from.disconnect(node); } catch (e) {} node.disconnect(); if (/curve handed back/.test(kind)) node.curve = null; }
  // "drained": once cut, each node is wired into the silent sink for a moment, so it is rendered once, and cut again
  if (/drained/.test(kind)) { for (const node of nodes) node.connect(sink); await new Promise((r) => setTimeout(r, 500)); for (const node of nodes) node.disconnect(); }
  window.kept = nodes;
  return nodes.length;
};
`;

const pidsNow = (): Set<number> => new Set(execFileSync('ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' }).split('\n')
  .map((l) => l.match(/^\s*(\d+)\s+.*ms-playwright.*WebContent/)).filter(Boolean).map((m) => +m![1]));
const sampled = (pid: number): { render: number; walk: number } => {
  const text = execFileSync('sample', [String(pid), '3', '-mayDie'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  const count = (re: RegExp) => text.split('\n').reduce((s, l) => { const m = l.match(re); return m ? s + Number(m[1]) : s; }, 0);
  return { render: count(/^[\s+!:|]*(\d+) WebCore::\w*AudioDestinationNode::render\(/), walk: count(/^[\s+!:|]*(\d+) WebCore::BaseAudioContext::updateTailProcessingNodes\(\)/) };
};

const { pw, label } = await playwright();
console.log(`${label}, ${ENGINE}; ${COUNT} nodes a kind (2000 of the dear ones), cut, and sampled ${WAIT} s later`);
console.log('  kind                          nodes   render samples   in the walk');
const ALL = ['none', 'gain', 'biquad', 'biquad, stereo', 'biquad, stereo, drained', 'delay, stereo', 'shaper, stereo, curve handed back', 'biquad, never fed', 'biquad, never pulled', 'biquad, never pulled, drained', 'delay', 'delay, never pulled', 'compressor', 'compressor, never pulled',
  'convolver', 'convolver, never pulled', 'stereo panner', 'shaper, no curve', 'shaper', 'shaper, curve handed back'];
const only = take('only', '');
const KINDS = only ? ALL.filter((k) => only.split(';').includes(k)) : ALL;
for (const kind of KINDS) {
  const before = pidsNow();
  const browser = await pw[ENGINE].launch(launchOptions(ENGINE));
  renice(browser);
  try {
    const page = await browser.newPage();
    await page.goto('about:blank');
    await page.addScriptTag({ content: PAGE });
    const n = await page.evaluate(`window.build(${JSON.stringify(kind)}, ${COUNT})`) as number;
    await page.waitForTimeout(WAIT * 1000);
    const pid = [...pidsNow()].find((p) => !before.has(p));
    const got = pid ? sampled(pid) : { render: -1, walk: -1 };
    const state = await page.evaluate('window.ctx.state + " at " + window.ctx.currentTime.toFixed(1) + " s"');
    console.log(`  ${kind.padEnd(28)} ${String(n).padStart(6)}   ${String(got.render).padStart(8)}        ${String(got.walk).padStart(6)}     (${state})`);
  } finally {
    await browser.close();
  }
}
