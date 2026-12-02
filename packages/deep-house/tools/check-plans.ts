// **Every theme plans** (round plan-crash-fix, 11-11): a link a listener can reach plans without a throw, and where a
// place's roles held the low line, the hold's record still fits the events, so `roles=classic` lays the line back where
// it was drawn. The hold names the notes it took by their place in the events; tables written after it that dropped,
// added or re-sorted events round it put them back in the wrong places, and where enough was dropped, past the end:
// the Dubstep tile with Zephyr at 0.9 or 1.0 on seed 6 threw in `classicRoles`, another spell in `buildBack`
// (`relayEvents`), on public 2.5 too. `keepHeld` (`src/roles.ts`) writes the record again after each such run of edits.
//
//   (a) the links that failed, each planned and its record read: the four that threw, and one of each kind of record
//       that had come apart (a taken note past the end; a held note's place naming a hat, a pad, a key, a kick, a
//       clap or another bass);
//   (b) every tile and the centre, each bird at 0, 0.1, 0.9 and 1, on two seeds, the first two themes (every twelfth at
//       the gate, all of them at night: `DEEP_HOUSE_SWEEP=full`).
//
//   node --test tools/check-plans.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { played } from './link-digest.ts';
import { programOf } from '../src/mix.ts';
import { classicRoles } from '../src/roles.ts';
import { linkWrite } from '../src/link.ts';
import { BIRDS } from '../src/spell.ts';
import { DEEP_HOUSE, TILES, presetSpell } from '../src/genres/genre-table.ts';
import { sweep } from './sweep.ts';

type Ev = { t: number; voice: string; layer?: string; p: Record<string, unknown> };
type Plan = ReturnType<typeof played>['plan'];

/** Where the hold's record no longer fits the events, in words; `null` where it fits or there is none. */
function heldMisfit(plan: Plan): string | null {
  const R = (plan.sound as { roles?: { swapped: Record<string, string>; ride?: number; held?: { gone: Array<[number, Ev]>; was: Array<[number, Record<string, unknown>]> } } } | undefined)?.roles;
  if (!R?.held) return null;
  const lines = new Set(Object.keys(R.swapped));
  const events = plan.events as unknown as Ev[];
  const kept = R.ride ? events.filter((e) => !(e.layer === 'bass' && lines.has(e.voice) && e.p.ride === 1)) : events;
  const n = kept.length + R.held.gone.length;
  const drawn: Ev[] = [];
  let k = 0, g = 0;
  for (let i = 0; i < n; i++) drawn.push(g < R.held.gone.length && R.held.gone[g][0] === i ? R.held.gone[g++][1] : kept[k++]);
  if (g < R.held.gone.length) return `${R.held.gone.length - g} taken notes past the end of the events`;
  for (const [, e] of R.held.gone) if (e.layer !== 'bass' || !lines.has(e.voice)) return `a taken note is ${e.layer}/${e.voice}`;
  for (const [i, p] of R.held.was) {
    const e = drawn[i];
    if (!e || e.layer !== 'bass' || !lines.has(e.voice) || e.p.midi !== p.midi) return `the held note at ${i} is ${e ? `${e.layer}/${e.voice}` : 'missing'}`;
  }
  return null;
}

/** A link planned as the page plans it, compiled, and its roles put back: what failed, in words, or `null`. */
function fails(link: string, theme: number): string | null {
  const say = console.log, warn = console.warn;
  console.log = () => {}; console.warn = () => {};
  try {
    const { plan } = played(link, theme);
    programOf(plan);
    const misfit = heldMisfit(plan);
    if (misfit) return misfit;
    const back = classicRoles(plan as never) as { events: Array<Ev | undefined> };
    const hole = back.events.findIndex((e) => !e || typeof e.voice !== 'string');
    return hole >= 0 ? `classic roles: no event at ${hole}` : null;
  } catch (e) {
    return `threw: ${(e as Error).message}`;
  } finally {
    console.log = say; console.warn = warn;
  }
}

const FAILED: ReadonlyArray<[string, number]> = [
  // threw in classicRoles: the Dubstep tile, Zephyr at 0.9 and at 1
  ['seed=6&v=2&spell=em:0.92,ti:0.90,ze:0.90,ro:0.85,ve:0.15,sp:0.10,lo:0.80', 0],
  ['seed=6&v=2&spell=em:0.92,ti:0.90,ze:1.00,ro:0.85,ve:0.15,sp:0.10,lo:0.80', 0],
  // threw in buildBack (relayEvents)
  ['seed=6&v=2&spell=em:0.91,ti:0.81,ze:0.70,ro:0.87,gl:0.30,ve:0.24,sp:0.35,lo:0.84', 0],
  ['seed=6&v=2&spell=em:0.82,ti:0.99,ze:0.78,ro:0.43,gl:0.44,ve:0.23,sp:0.33,lo:0.94', 0],
  // planned, with the record come apart
  ['seed=6&v=2&spell=em:0.96,ti:0.63,ze:0.07,ro:0.81,gl:0.94,ve:0.10,sp:0.54,lo:0.65', 1],
  ['seed=1&v=2&spell=em:0.90,ti:0.90,ze:0.25,ro:0.85,ve:0.15,sp:0.10,lo:0.80', 1],
  ['seed=93738&v=2&spell=em:0.93,ti:0.61,ze:0.40,ro:0.89,gl:0.27,ve:0.04,sp:0.40,lo:0.40', 1],
  ['seed=1&v=2&spell=em:0.93,ti:0.61,ze:0.40,ro:0.89,gl:0.27,ve:0.04,sp:0.40,lo:0.40', 1],
  ['seed=6&v=2&spell=em:0.97,ti:0.59,ze:0.36,ro:0.78,gl:0.98,ve:0.00,sp:0.31,lo:0.24', 0],
  ['seed=23244&v=2&spell=em:0.97,ti:0.90,ze:0.03,ro:0.73,gl:0.54,ve:0.26,sp:0.60,lo:0.65', 1],
  ['seed=77365&v=2&spell=em:0.82,ti:0.92,ze:0.08,ro:0.95,gl:0.05,ve:0.18,sp:0.62,lo:0.94', 0],
];

test('the links that failed to plan, or planned with the held record come apart, plan whole', () => {
  const bad = FAILED.map(([link, theme]) => [link, theme, fails(link, theme)] as const).filter(([, , why]) => why);
  assert.deepEqual(bad.map(([link, theme, why]) => `${link} theme ${theme + 1}: ${why}`), []);
});

test('every tile, each bird at its ends, plans whole', () => {
  const jobs: Array<[string, number]> = [];
  for (const t of [DEEP_HOUSE, ...TILES]) if (t) for (const b of BIRDS) for (const v of [0, 0.1, 0.9, 1]) for (const seed of ['1', '6']) for (const theme of [0, 1])
    jobs.push([linkWrite({ seed, theme: 0, strategy: 'house-v2', spell: { ...presetSpell(t), [b]: v } }), theme]);
  const walked = sweep(jobs, 12);
  const bad = walked.map(([link, theme]) => [link, theme, fails(link, theme)] as const).filter(([, , why]) => why);
  assert.deepEqual(bad.map(([link, theme, why]) => `${link} theme ${theme + 1}: ${why}`), []);
  assert.ok(walked.length >= jobs.length / 12);
});
