// Round one-rate (11-23): does every audio context the element path builds come out at the rate of the stream output
// it plays through? The owner's report, in his car, the iPhone app over Bluetooth: "crackle sound ... it's high
// frequency noisily slowly appear in the tracks". WebKit converts the page's stream from the context's rate to the
// rate its stream output was born at, and past 2^24 frames a float test in that conversion drops and adds frames
// wherever the two differ (`tools/hiss-webkit-push.c`). The stream output is born at the session's rate when the
// page's process first plays a stream and keeps it; so every context after it must be built at that rate, and the
// first one at the rate the stream output is about to take.
//
// This plays a built site in headless Chromium, muted (`--mute-audio`), on the element path, with a stand-in for the
// Apple app's shell (`window.deepHouseShell`, platform `ios`) that says a rate on the pipe (`rate`) the way
// AudioSession.swift does, keeps the rate the page says its stream was born at (`stream-rate`) across page loads, and
// records every AudioContext made and the rate it runs at. The walk:
//
//   1. the app opened at home: the session says 48 kHz; the phone then goes to the car and the route says 44.1 kHz
//      before the first press (the app says it on the route change); the first Play;
//   2. a route change while it plays: the app says 48 kHz (on its own, the page must keep 44.1: the stream's);
//   3. a pause, the output gone dead (a resume that never settles, as WebKit's after a long while in the
//      background), a press that fails, and the next press, which builds a new context (control.ts `outputDead`);
//   4. a link opened in the app: the page loaded again into the same process; the app hands it the stream's rate.
//
// Each step prints the context's rate against the stream output's (the rate the shell's session said at the first
// Play). Chromium's own device runs at its own rate (48 kHz on this Mac), which is what a context without an asked
// rate takes, so a build without the rule shows where the two would part.
//
//   node tools/one-rate-probe.ts <port> --site <built site>

import { playwright, launchOptions, renice } from '../../engine/tools/harness.ts';
import { serveSite } from './imprint/render.ts';

const argv = process.argv.slice(2);
const arg = (k: string): string | undefined => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
const port = +argv[0];
const SITE = arg('--site');
if (!port || !SITE) throw new Error('usage: node tools/one-rate-probe.ts <port> --site <built site>');

// The stand-in shell, at document start, as the app's ShellScript is. The app's memory (`AudioSession.bornAt`) lives
// in sessionStorage here, so it outlasts a page load in this tab as the app's outlasts one in its web view.
const SHELL = `(() => {
  const mem = () => { try { return JSON.parse(sessionStorage.getItem('probe-shell') || '{}'); } catch (e) { return {}; } };
  const keep = (m) => { try { sessionStorage.setItem('probe-shell', JSON.stringify(m)); } catch (e) {} };
  const handlers = {};
  const made = [];
  window.__made = made;
  const Real = window.AudioContext;
  window.AudioContext = function (opts) {
    const c = new Real(opts);
    made.push({ asked: opts && opts.sampleRate || 0, rate: c.sampleRate, ctx: c });
    return c;
  };
  window.AudioContext.prototype = Real.prototype;
  const say = () => {
    const m = mem();
    const rate = m.bornAt || m.session || 0;
    if (rate && handlers.rate) handlers.rate({ kind: 'rate', rate });
  };
  window.__route = (rate) => { const m = mem(); m.session = rate; keep(m); say(); };
  window.__sent = [];
  const shell = { platform: 'ios' };
  Object.defineProperty(shell, 'send', { value: (m) => {
    window.__sent.push(m);
    if (m.ev === 'ready') say();
    if (m.ev === 'stream-rate') { const k = mem(); if (!k.bornAt) { k.bornAt = m.rate; keep(k); } }
  } });
  Object.defineProperty(shell, 'on', { value: (kind, fn) => { handlers[kind] = fn; } });
  Object.defineProperty(shell, 'receive', { value: (m) => { const fn = handlers[m.kind]; if (fn) fn(m); return !!fn; } });
  Object.defineProperty(shell, 'act', { value: () => false });
  Object.defineProperty(window, 'deepHouseShell', { value: Object.freeze(shell), enumerable: false });
})();`;

const server = await serveSite(port, SITE) as { close: () => void };
const { pw } = await playwright();
const browser = await pw.chromium.launch(launchOptions('chromium'));
renice(browser);
const page = await browser.newPage();
await page.addInitScript(SHELL);
const url = `http://127.0.0.1:${port}/index.html?out=element&in=vibe`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const control = 'window.ring && window.ring.control';
async function ready(): Promise<void> {
  await page.waitForFunction(`!!(${control}) && window.__sent.some((m) => m.ev === 'ready')`, null, { timeout: 60000 });
}
async function lastMade(): Promise<{ asked: number; rate: number; count: number }> {
  return page.evaluate(() => {
    const m = (window as unknown as { __made: { asked: number; rate: number }[] }).__made;
    const l = m[m.length - 1];
    return { asked: l ? l.asked : 0, rate: l ? l.rate : 0, count: m.length };
  });
}
async function playing(): Promise<boolean> {
  return page.evaluate(`!!(${control}).state.playing`) as Promise<boolean>;
}
const rows: string[][] = [];
let stream = 0;
function row(step: string, m: { asked: number; rate: number; count: number }, extra = ''): void {
  rows.push([step, String(m.count), m.asked ? String(m.asked) : '-', String(m.rate), String(stream), m.rate === stream ? 'one' : 'TWO', extra]);
}

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await ready();
  // 1. opened at home (48 kHz), then in the car the route says 44.1 kHz; the first Play
  await page.evaluate(() => (window as unknown as { __route: (r: number) => void }).__route(48000));
  await page.evaluate(() => (window as unknown as { __route: (r: number) => void }).__route(44100));
  stream = 44100;   // the session's rate at the first Play: what WebKit's stream output is born at
  await page.evaluate(`(${control}).start()`);
  await page.waitForFunction(`(${control}).state.playing`, null, { timeout: 30000 });
  await wait(2000);
  const sent = await page.evaluate(() => (window as unknown as { __sent: { ev: string; rate?: number }[] }).__sent.filter((m) => m.ev === 'stream-rate').map((m) => m.rate));
  row('1. first Play in the car', await lastMade(), `page said its stream: ${sent.join(',') || 'nothing'}`);
  // 2. a route change while it plays: the app says the new route's 48 kHz
  await page.evaluate(() => (window as unknown as { __route: (r: number) => void }).__route(48000));
  await wait(500);
  row('2. route change while playing', await lastMade(), `playing: ${await playing()}`);
  // 3. a pause; the output dead (a resume that never settles); a press that fails; the next press builds anew
  await page.evaluate(`(${control}).stop('hand')`);
  await wait(800);
  await page.evaluate(() => {
    const w = window as unknown as { __made: { ctx: AudioContext }[]; __resume?: () => Promise<void> };
    const proto = Object.getPrototypeOf(w.__made[0].ctx) as { resume: () => Promise<void> };
    w.__resume = proto.resume;
    proto.resume = () => new Promise(() => {});
    void w.__made[w.__made.length - 1].ctx.suspend();
  });
  await wait(500);
  await page.evaluate(`(${control}).start()`);
  await wait(4500);
  const failed = !(await playing());
  await page.evaluate(() => {
    const w = window as unknown as { __made: { ctx: AudioContext }[]; __resume: () => Promise<void> };
    (Object.getPrototypeOf(w.__made[0].ctx) as { resume: () => Promise<void> }).resume = w.__resume;
  });
  await page.evaluate(`(${control}).start()`);
  await page.waitForFunction(`(${control}).state.playing`, null, { timeout: 30000 });
  await wait(1500);
  row('3. dead output, next press', await lastMade(), `the press before failed: ${failed}`);
  // 4. a link opened in the app: the page loaded again into the same process
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await page.evaluate(`(${control}).start()`);
  await page.waitForFunction(`(${control}).state.playing`, null, { timeout: 30000 });
  await wait(1500);
  row('4. a link opened (page loaded again)', await lastMade());
} finally {
  await browser.close();
  server.close();
}

const head = ['step', 'contexts', 'asked', 'context rate', 'stream rate', 'rates', ''];
const all = [head, ...rows];
const widths = head.map((_, i) => Math.max(...all.map((r) => (r[i] ?? '').length)));
for (const r of all) console.log(r.map((c, i) => (c ?? '').padEnd(widths[i])).join('  ').trimEnd());
