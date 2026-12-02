// **The ring's track circles say when the machine view has a voice off or changed** (round machine-midi, his words
// 11-14: *"we can maybe add a decoration for ring track circles that are off, or at least some mark on a track little
// letter. So it will be obvious that one voice is done"*, and *"same can go if there is an overridden parameter on a
// voice we can mark it on the ring too"*).
//
// Two kinds of mark, read off the kept desk (`desk-store.ts`) and the theme playing:
//   - **off**: every instrument the lane plays this theme is muted, silenced by another strip's Solo, or at level 0
//     (a bus's Mute is its instruments' Mute, so it marks every lane on that bus);
//   - **changed**: the lane plays, but the desk has moved something of it: a level, sends off, one of its instruments
//     muted while another plays, a moved line of one of its instruments, a stage block on its bus. A move on the
//     whole mix (the master's bands, the glue, the width, the macro) marks no single lane.
// Both go with RESET. Pure: the ring draws what this answers.

import type { KeptDesk } from './desk-store.ts';

export type LaneMark = 'off' | 'changed';

/** The stage blocks that sit on one bus, by the buses they act on (the rest act on the whole mix). */
const BOX_BUSES: Record<string, readonly string[]> = {
  duckLow: ['sub', 'bass'], bassDrive: ['sub', 'bass'], bassBody: ['sub', 'bass'], bassComp: ['sub', 'bass'],
  harmonicEdge: ['melodic', 'keys'], harmonicBell: ['melodic', 'keys'],
};

interface Ev { voice: string; layer: string; bus?: string; p?: { timbre?: unknown } }

/**
 * Each lane's mark, or none.
 *
 * @param lanes the ring's lanes, each with the layers its events carry
 * @param events the theme's events (the record's program where it plays, so each carries its bus)
 * @param rowOf the row an instrument's timbre plays through (a dispatcher's), for a moved line of that row
 * @param busOf an instrument's bus, for a plan's events, which carry none
 */
export function laneMarks(
  lanes: ReadonlyArray<{ id: string; events: readonly string[] }>,
  events: ReadonlyArray<Ev>,
  desk: KeptDesk | null,
  rowOf?: (voice: string, timbre: string) => string | null | undefined,
  /** an instrument's bus, where the events do not carry one (a plan's, with nothing playing) */
  busOf?: (voice: string) => string | null | undefined,
): Record<string, LaneMark> {
  const out: Record<string, LaneMark> = {};
  if (!desk) return out;
  const m = desk.mix;
  const solo = new Set(m.solo), mute = new Set(m.mute), dry = new Set(m.dry);
  const moved = new Set(Object.keys(desk.device));
  const buses = new Set<string>();
  for (const p of Object.keys(desk.stage)) for (const b of BOX_BUSES[desk.boxes[p] ?? ''] ?? []) buses.add(b);
  // a level of nought is as silent as a Mute (the 11-18 review): the strip's fader all the way down
  const silent = (v: string) => mute.has(v) || (solo.size > 0 && !solo.has(v)) || m.gain[v] === 0;
  for (const L of lanes) {
    const layers = new Set(L.events);
    const voices = new Set<string>();
    const rows = new Set<string>();
    const onBus = new Set<string>();
    for (const e of events) {
      if (!layers.has(e.layer)) continue;
      voices.add(e.voice);
      const bus = e.bus ?? (busOf ? busOf(e.voice) : null);
      if (bus) onBus.add(bus);
      const t = e.p && typeof e.p.timbre === 'string' ? e.p.timbre : null;
      if (t && rowOf) { const r = rowOf(e.voice, t); if (r) rows.add(r); }
    }
    if (!voices.size) continue;
    const vs = [...voices];
    if (vs.every(silent)) { out[L.id] = 'off'; continue; }
    const changed = vs.some((v) => silent(v) || dry.has(v) || (m.gain[v] ?? 1) !== 1 || moved.has(v))
      || [...rows].some((r) => moved.has(r))
      || [...onBus].some((b) => buses.has(b));
    if (changed) out[L.id] = 'changed';
  }
  return out;
}
