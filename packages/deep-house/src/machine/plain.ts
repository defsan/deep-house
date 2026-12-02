// **The strips in plain words** (round machine-mute-names, his word 11-11: *"also hard to recognize instrument, for
// example track 7 is on the picture, what is even front voice? Figure?"*).
//
// The machine view's sources were the style's lanes by their internal names (GLUEIMPACT, OFFBEATOPEN), each naming
// the instrument by its code id (BASSGROWL, WALLAMP), the empty lanes as tall as the playing ones, the four glue
// lanes each listing the same two instruments, and the voice in front nowhere to be found. Now the strips are the
// parts as they play: one strip a part, named by its role where it plays (kick, hats, bass, pad, fills), the voice
// in front its own strip (`front`, the ring's own voice in front: the keys that play, else the held voice), each
// instrument by what it is (`names.json`, English and Japanese), never a code id. The lanes a part is made of are one
// strip. The part, then the instrument, in the four frames; a frame's parts that play nothing this theme are one dim
// line at its foot.
//
// **A stable tool** (his pick of the three looks, 11-11: *"for panel rather a, removing voice that's not playing is
// not great UX as it keeps flickering throughout the track which brings unwanted attention, this is a tool that
// should be stable"*). Everything here is read off the theme's whole plan, never the bar: a theme's strips, their
// words, their lines and the front's mark stand still from its first bar to its last, and change only with the theme.
// The two looks that left the idle parts out and the instrument-first one are gone, and so is their switch.
//
// A strip's key is its part (`part:<key>`): its Mute, Solo and sends-off follow the part into the next theme
// (`stripPlays`, `Desk.follow`), whichever instruments play it there.

import NAMES from './names.json' with { type: 'json' };
import { BY_NAME } from '@deep-house/engine/voices';
import { lang } from '../words.ts';
import type { Lang } from '../words.ts';
import type { LaneRow } from './model.ts';

type Said = { readonly [L in Lang]?: string } & { readonly en: string };
const say = (row: Said | undefined, l: Lang): string | null => (row ? row[l] ?? row.en : null);
const VOICES = NAMES.voices as Record<string, Said>;
const TIMBRES = NAMES.timbres as Record<string, Said>;
const PARTS = NAMES.parts as Record<string, Said>;
const GROUP_WORDS = NAMES.groups as Record<string, Said>;
const WORDS = NAMES.words as Record<string, Said>;

/** A voice's name in words, where the table has none: its id's words, lower case (never shipped; the check holds every voice named). */
const spelt = (id: string) => id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();

/** **An instrument by what it is**: a dispatching voice by the timbres it plays this theme, any other by its own row. */
export function voiceName(voice: string, timbres: readonly string[] | undefined, l: Lang = lang()): string {
  const by = (timbres ?? []).map((t) => say(TIMBRES[t], l) ?? say(VOICES[t], l)).filter((x): x is string => !!x);
  if (by.length && !(timbres!.length === 1 && timbres![0] === voice)) return by.join(' / ');
  return say(VOICES[voice], l) ?? spelt(voice);
}

/** The parts, in the order a column reads them, each in the frame it stands in. */
export const PART_ORDER = ['front', 'kick', 'snare', 'hats', 'openHats', 'percussion', 'bass', 'keys', 'lead', 'pad', 'voice', 'fills', 'top', 'air', 'texture', 'part'] as const;
export type PartKey = typeof PART_ORDER[number];
const FRAME: Record<PartKey, string> = {
  front: 'mid', kick: 'drums', snare: 'drums', hats: 'drums', openHats: 'drums', percussion: 'drums', bass: 'bass',
  keys: 'mid', lead: 'mid', pad: 'mid', voice: 'mid', fills: 'high', top: 'high', air: 'high', texture: 'high', part: 'other',
};
const BY_LANE: Record<string, PartKey> = {
  kick: 'kick', offbeat: 'hats', offbeatOpen: 'openHats', sixteenth: 'percussion', backbeat: 'snare', bassline: 'bass',
  figure: 'keys', drone: 'pad', top: 'top', air: 'air',
};
const BY_ROLE: Record<string, PartKey> = {
  kick: 'kick', offbeat: 'hats', sixteenth: 'percussion', backbeat: 'snare', bassline: 'bass', sustained: 'pad',
  figure: 'keys', melody: 'lead', texture: 'fills',
};

/** **A lane's part, by its role where it plays**: the style's lane by what it is for, a part outside the lanes by its instrument's role. */
export function partOf(lane: Pick<LaneRow, 'id' | 'role' | 'figure' | 'family' | 'playing'>): PartKey {
  if (lane.figure !== 'part') return BY_LANE[lane.id] ?? (lane.id.startsWith('glue') ? 'fills' : BY_ROLE[lane.role] ?? 'part');
  if (lane.family === 'vocal') return 'voice';
  // a part outside the lanes: its instrument's role (the place's growling bass is the bass, its break hats the hats)
  const d = BY_NAME[lane.playing[0]];
  const role = d ? d.roles[0] : lane.role;
  return BY_ROLE[role] ?? 'part';
}

/**
 * **The voice in front**, as the ring's own cell reads it (`frontOf`, bird-labels.ts): the keys that play (the voice
 * on the keys layer with the most notes), else the held voice (the most notes on the pad layer); none where neither.
 */
const fronts = new WeakMap<object, string | null>();
export function frontVoice(events: ArrayLike<{ voice: string; layer: string }>): string | null {
  const had = fronts.get(events as object);
  if (had !== undefined) return had;
  const most = (layer: string) => {
    const n = new Map<string, number>();
    for (let i = 0; i < events.length; i++) { const e = events[i]; if (e.layer === layer) n.set(e.voice, (n.get(e.voice) ?? 0) + 1); }
    let out: string | null = null, best = 0;
    for (const [v, c] of n) if (c > best) { best = c; out = v; }
    return out;
  };
  const out = most('keys') ?? most('pad');
  fronts.set(events as object, out);
  return out;
}

/** A strip of parts: the lanes it stands for, in plain words. */
export interface PlainRow extends LaneRow {
  /** the part's key (`front`, `bass`, …), which names it */
  part: PartKey;
  /** the parts it stands for, which its presses follow (`part:<key>+<key>`): its own, and any playing the same instruments */
  parts: PartKey[];
  /** the lanes it stands for */
  lanes: string[];
  /** the buses its instruments land on, every one */
  buses: string[];
  /** the part in words, and the instruments in words */
  partWords: string;
  madeWords: string;
  front: boolean;
  /** a frame's one line of the parts not playing, no strip */
  rest?: boolean;
}

/** **The parts a theme plays**: its lanes merged by part, the voice in front its own, by `PART_ORDER`. */
export function partsOf(lanes: readonly LaneRow[], front: string | null, l: Lang = lang()): PlainRow[] {
  const rows = new Map<PartKey, PlainRow>();
  const add = (key: PartKey, lane: LaneRow, voices: string[]) => {
    let row = rows.get(key);
    if (!row) {
      row = { ...lane, id: `part-${key}`, playing: [], timbres: {}, knobs: [], firing: 0, on: false, candidates: 0, treatment: null,
        part: key, parts: [key], lanes: [], buses: [], partWords: say(PARTS[key], l) ?? key, madeWords: '', front: key === 'front', group: FRAME[key] };
      rows.set(key, row);
    }
    if (!row.lanes.includes(lane.id)) row.lanes.push(lane.id);
    for (const v of voices) if (!row.playing.includes(v)) row.playing.push(v);
    for (const v of voices) if (lane.timbres[v]) row.timbres[v] = lane.timbres[v];
    for (const v of voices) { const bus = BY_NAME[v]?.bus ?? lane.bus; if (bus && !row.buses.includes(bus)) row.buses.push(bus); }
    if (!row.bus) row.bus = lane.bus;
    row.firing += voices.length ? lane.firing : 0;
    row.on = row.on || (voices.length > 0 && lane.on);
    row.candidates += lane.candidates;
    if (voices.length && voices.length === lane.playing.length) row.knobs.push(...lane.knobs);
    row.treatment = row.treatment ?? (voices.length ? lane.treatment : null);
    row.stage = row.stage ?? lane.stage;
  };
  for (const lane of lanes) {
    const key = partOf(lane);
    const mine = lane.playing.filter((v) => v !== front);
    if (front && lane.playing.includes(front)) add('front', lane, [front]);
    if (mine.length || !lane.playing.length) add(key, lane, mine);
  }
  // **Parts that play the same instruments are one strip** (the closed and the open hats' lanes both drawing the
  // closed and the open hat; the four glue lanes): named by the first, standing for each
  const out: PlainRow[] = [];
  for (const r of [...rows.values()].sort((a, b) => PART_ORDER.indexOf(a.part) - PART_ORDER.indexOf(b.part))) {
    const same = r.playing.length ? out.find((m) => m.playing.length === r.playing.length && m.playing.every((v) => r.playing.includes(v))) : undefined;
    if (!same) { out.push(r); continue; }
    same.parts.push(r.part);
    for (const id of r.lanes) if (!same.lanes.includes(id)) same.lanes.push(id);
    for (const b of r.buses) if (!same.buses.includes(b)) same.buses.push(b);
    same.firing = Math.max(same.firing, r.firing);
    same.on = same.on || r.on;
    same.treatment = same.treatment ?? r.treatment;
  }
  for (const r of out) r.madeWords = r.playing.map((v) => voiceName(v, r.timbres[v], l)).join(' · ');
  return out;
}

/** The frames of the column, in words. */
export function plainGroups(l: Lang = lang()): Array<{ id: string; label: string }> {
  return ['drums', 'bass', 'mid', 'high'].map((id) => ({ id, label: say(GROUP_WORDS[id], l) ?? id }));
}

/**
 * **The strips the view draws**: the parts that play, each its own, the voice in front among them; and a frame's
 * parts that play nothing as one dim line at its foot, so a part that falls idle stays in sight and the column keeps
 * its rows.
 */
export function plainRows(lanes: readonly LaneRow[], front: string | null, l: Lang = lang()): PlainRow[] {
  const parts = partsOf(lanes, front, l);
  const playing = parts.filter((p) => p.playing.length);
  const resting = parts.filter((p) => !p.playing.length && !playing.some((x) => x.parts.includes(p.part)));
  const out: PlainRow[] = [...playing];
  for (const frame of ['drums', 'bass', 'mid', 'high']) {
    const here = resting.filter((p) => p.group === frame);
    if (!here.length) continue;
    out.push({ ...here[0], id: `rest-${frame}`, part: 'part', parts: [], lanes: here.flatMap((p) => p.lanes), buses: [], playing: [], firing: 0, on: false,
      partWords: say(WORDS.resting, l) ?? 'not playing', madeWords: here.map((p) => p.partWords).join(' · '), front: false, rest: true, treatment: null });
  }
  return out;
}

/** The words a strip's keys and its ledger lines are called by: the part, and what plays it. */
export const stripWords = (r: PlainRow): string => (r.madeWords ? `${r.partWords} · ${r.madeWords}` : r.partWords);

/** What each part plays in one theme, by its key, for the presses that follow a part (`part:<key>`). */
const partsByLanes = new WeakMap<object, Map<string, string[]>>();
export function partVoices(lanes: readonly LaneRow[], events: ArrayLike<{ voice: string; layer: string }>): Map<string, string[]> {
  const had = partsByLanes.get(lanes);
  if (had) return had;
  const out = new Map<string, string[]>();
  for (const p of partsOf(lanes, frontVoice(events), 'en')) if (p.playing.length) for (const k of p.parts) out.set(k, p.playing);
  partsByLanes.set(lanes, out);
  return out;
}
