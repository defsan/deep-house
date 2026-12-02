// **A bird's travel, step by step** (round review-birds, 11-11): what a plan and its program change as one bird walks
// from 0 to 1 in steps of 0.05 with the others held, from a set of starting points. No render, no audio. A scratch
// tool; nothing reads it.
//
//   node tools/bird-travel.ts --starts                       print the starting points (featured, tiles, random spells)
//   node tools/bird-travel.ts --out <dir> [--slice i/n]      walk every bird from every start; one JSON a start
//   node tools/bird-travel.ts --out <dir> --links "name|link;name|link"
//
// Per step it keeps a signature: the tempo, the form, the room and the dice, the parts drawn, and per lane the voices,
// the note count, a hash of the notes (bar, step, pitch), the mean level, pitch, length and sends; and the settings'
// numeric leaves, as the list of those that differ from the step before.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { played } from './link-digest.ts';
import { programOf } from '../src/performance.ts';
import { placeReadsOf } from '../src/generator.ts';
import { derive, asSpell } from '../src/spell.ts';
import { HOUSE, BIRDS, BIRD_CODE, type Bird, type Spell } from '../src/spell.ts';
import { percentOf } from '../src/bird-percent.ts';
import { FEATURED } from '../src/featured.ts';
import { CELLS, presetSpell } from '../src/genres/genre-table.ts';
import { VOICE_KNOBS } from '@deep-house/engine/voices';

const argv = process.argv.slice(2);
const arg = (k: string, d: string | null = null) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const has = (k: string) => argv.includes(`--${k}`);
const sha = (s: string) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);
const quiet = <T,>(fn: () => T): T => { const k = [console.log, console.info, console.warn]; console.log = console.info = console.warn = () => {}; try { return fn(); } finally { [console.log, console.info, console.warn] = k; } };

export const STEPS = Array.from({ length: 21 }, (_, i) => +(i * 0.05).toFixed(2));

export interface Start { name: string; group: string; seed: string; theme: number | null; spell: Spell }

const spellText = (s: Spell) => BIRDS.map((b) => `${BIRD_CODE[b]}:${s[b].toFixed(3).replace(/0$/, '')}`).join(',');
export const linkOfStart = (s: Start, spell: Spell = s.spell) => `seed=${s.seed}&v=2${s.theme ? `&theme=${s.theme}` : ''}&spell=${spellText(spell)}`;

function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function starts(): Start[] {
  const out: Start[] = [];
  for (const p of (FEATURED as any[])) {
    p.links.forEach((link: string, i: number) => {
      const { request, read } = quiet(() => played(link));
      const th = new URLSearchParams(link).get('theme');
      out.push({ name: `${p.name} - ${p.labels?.[i] || i}`, group: `featured ${p.name}`, seed: String((read.link as any).seed ?? 1), theme: th ? Number(th) : null, spell: { ...HOUSE, ...(request.spell ?? {}) } as Spell });
    });
  }
  for (const c of CELLS) {
    if (!c) continue;
    for (const seed of ['1', '2']) out.push({ name: `tile ${c.label} seed ${seed}`, group: 'tile', seed, theme: null, spell: presetSpell(c) });
  }
  const rnd = mulberry(20261111);
  for (let i = 0; i < 6; i++) {
    const spell = Object.fromEntries(BIRDS.map((b) => [b, +rnd().toFixed(2)])) as Spell;
    out.push({ name: `random ${i + 1}`, group: 'random', seed: String(100 + Math.floor(rnd() * 90000)), theme: null, spell });
  }
  return out;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r4 = (x: number | null) => (x == null ? null : +x.toFixed(4));
const db = (x: number | null) => (x == null || x <= 0 ? null : +(20 * Math.log10(x)).toFixed(2));

function flat(o: any, pre: string, out: Record<string, number | string>) {
  if (o == null) return;
  if (typeof o === 'number' || typeof o === 'string' || typeof o === 'boolean') { out[pre] = typeof o === 'boolean' ? String(o) : o; return; }
  if (Array.isArray(o)) { if (o.length <= 16 && o.every((x) => typeof x !== 'object' || x == null)) out[pre] = o.join(','); else out[pre] = `#${sha(JSON.stringify(o))}`; return; }
  if (typeof o === 'object') for (const k of Object.keys(o)) flat(o[k], pre ? `${pre}.${k}` : k, out);
}

const SENDS = ['reverb', 'hall', 'delay', 'room', 'background', 'partSpace', 'echo', 'spread', 'cutoffMul', 'vel', 'dur', 'midi', 'release', 'drive'];

export function signature(link: string) {
  const { plan, request } = quiet(() => played(link));
  const places: Record<string, string> = {};
  for (const r of (placeReadsOf(plan) ?? []) as any[]) places[r.lane] = String(r.entry ?? r.id ?? 'house');
  const dv = derive(asSpell(request.spell as any));
  const t: any = plan;
  const program: any = quiet(() => programOf(plan));
  const trace = (() => { try { return JSON.parse(t.dice.composition || '{}'); } catch { return {}; } })();
  const dice: Record<string, string> = {};
  for (const [k, v] of Object.entries(t.dice)) if (k !== 'composition' && k !== 'key') dice[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  const by = new Map<string, any[]>();
  for (const e of program.events as any[]) { let l = by.get(e.layer); if (!l) by.set(e.layer, (l = [])); l.push(e); }
  const layers: Record<string, any> = {};
  for (const [layer, list] of by) {
    const voices = new Map<string, number>();
    for (const e of list) { const v = `${e.voice}${e.p?.timbre ? `:${e.p.timbre}` : ''}`; voices.set(v, (voices.get(v) ?? 0) + 1); }
    const nums: Record<string, number | null> = {};
    for (const k of SENDS) { const xs = list.map((e) => e.p?.[k]).filter((x: any) => typeof x === 'number'); nums[k] = r4(mean(xs)); }
    const lp = list.map((e) => (Array.isArray(e.p?.lpMul) ? (e.p.lpMul[0] + e.p.lpMul[1]) / 2 : null)).filter((x: any) => x != null) as number[];
    const pans = list.map((e) => e.p?.pan ?? e.p?.seat).filter((x: any) => typeof x === 'number') as number[];
    const pk = new Set<string>(); for (const e of list) for (const k of Object.keys(e.p ?? {})) pk.add(k);
    // the birds' seasoning as the events carry it (`p.knobs`): each knob's mean over the lane's seasoned notes, and
    // the share of the lane's notes whose voice declares a knob on each bird (whether or not the spell moved it)
    const knobs: Record<string, number | null> = {};
    const kn = new Set<string>(); for (const e of list) for (const k of Object.keys(e.p?.knobs ?? {})) kn.add(k);
    for (const k of kn) knobs[k] = r4(mean(list.map((e) => e.p?.knobs?.[k]).filter((x: any) => typeof x === 'number')));
    const reach: Record<string, number> = {};
    for (const e of list) for (const b of new Set(Object.values((VOICE_KNOBS as any)[e.voice] ?? {}).map((k: any) => k.bird as string))) reach[b] = (reach[b] ?? 0) + 1;
    for (const b of Object.keys(reach)) reach[b] = +(reach[b] / list.length).toFixed(3);
    layers[layer] = {
      knobs, reach,
      n: list.length,
      voices: [...voices.keys()].sort(),
      share: Object.fromEntries([...voices].map(([v, c]) => [v, +(c / list.length).toFixed(3)])),
      parts: [...new Set(list.map((e) => e.part).filter(Boolean))].sort(),
      notes: sha(list.map((e) => `${e.bar}.${e.step}.${e.p?.midi ?? ''}.${e.voice}`).join('|')),
      rhythm: sha(list.map((e) => `${e.bar}.${e.step}`).join('|')),
      gainDb: db(Math.sqrt(mean(list.map((e) => (e.p?.gain ?? 0) ** 2)) ?? 0)),
      lp: r4(mean(lp)), panAbs: r4(mean(pans.map(Math.abs))),
      keys: [...pk].sort().join(','),
      ...nums,
    };
  }
  const settings: Record<string, number | string> = {};
  flat(program.settings, '', settings);
  flat({ levels: program.levels, routing: program.routing, duck: program.duck, duckShape: program.duckShape }, 'program', settings);
  flat({ sound: t.sound, trimDb: t.trimDb, aimLufs: t.aimLufs, themeGain: program.themeGain, filterMove: t.filterMove, blendBars: t.blendBars }, 'plan', settings);
  return {
    bpm: program.bpm, bars: program.bars, seconds: +program.duration.toFixed(1), key: t.key?.name, room: t.presetLabel, preset: t.preset,
    form: (t.arrangement.sections as any[]).map((s) => `${s.kind}${s.bars}`).join(' '),
    places, derived: { drumsOn: dv.drumsOn, kit: dv.kit, band: dv.tempoBand, centre: dv.tempoCentre },
    selected: trace.selected ?? null, scene: trace.scene ?? null, dice, layers,
    automation: sha(JSON.stringify(program.automation ?? null)),
    whole: sha(JSON.stringify([program.events.map((e: any) => [e.voice, e.layer, e.bar, e.step, e.p]), program.settings, program.automation, program.levels, program.bpm])),
    settings,
  };
}

function walk(s: Start) {
  const birds: Record<string, any[]> = {};
  for (const b of BIRDS) {
    const rows: any[] = [];
    let prev: Record<string, number | string> | null = null;
    for (const v of STEPS) {
      const link = linkOfStart(s, { ...s.spell, [b]: v });
      let sig: any;
      try { sig = signature(link); } catch (e) { rows.push({ v, pct: Math.round(percentOf(b as Bird, v)), link, error: String((e as Error).message).slice(0, 200) }); prev = null; continue; }
      const cur = sig.settings as Record<string, number | string>;
      const moved: Record<string, [any, any]> = {};
      if (prev) { for (const k of new Set([...Object.keys(prev), ...Object.keys(cur)])) if (prev[k] !== cur[k]) moved[k] = [prev[k] ?? null, cur[k] ?? null]; }
      delete sig.settings;
      rows.push({ v, pct: Math.round(percentOf(b as Bird, v)), link, ...sig, settingsN: Object.keys(cur).length, moved: prev ? moved : null });
      prev = cur;
    }
    birds[b] = rows;
  }
  return { ...s, link: linkOfStart(s), birds };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let list = starts();
  const links = arg('links');
  if (links) {
    list = links.split(';').map((x) => { const [name, link] = x.split('|'); const { request, read } = quiet(() => played(link)); const th = new URLSearchParams(link).get('theme'); return { name, group: 'link', seed: String((read.link as any).seed ?? 1), theme: th ? Number(th) : null, spell: { ...HOUSE, ...(request.spell ?? {}) } as Spell }; });
  }
  if (has('starts')) { for (const s of list) console.log(`${s.group}\t${s.name}\t${linkOfStart(s)}`); process.exit(0); }
  const out = arg('out')!;
  fs.mkdirSync(out, { recursive: true });
  const [i, n] = (arg('slice', '0/1')!).split('/').map(Number);
  list.forEach((s, k) => {
    if (k % n !== i) return;
    const t0 = Date.now();
    const w = walk(s);
    fs.writeFileSync(path.join(out, `${String(k).padStart(2, '0')}-${s.name.replace(/[^a-z0-9]+/gi, '-')}.json`), JSON.stringify(w));
    console.log(`${k} ${s.name} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  });
}
