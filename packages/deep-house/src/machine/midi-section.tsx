// **The MIDI section** (round machine-midi, `notes/plans/PLAN-MIDI.md`): the clock out, and only what it needs —
// the switch, the destinations each with its own on and off, the tempo being sent, and an offset by ear. Off by
// default; kept per viewer with the rest of the setup (`midi/settings.ts`). Where the page has no way out (Safari, a
// browser on iOS), one line says so.

import { useEffect, useSyncExternalStore } from 'react';
import type { Control } from '../control.ts';
import type { MachineSnapshot } from './model.ts';
import { midiState, setMidi, startMidi, watchMidi } from '../midi/run.ts';
import { OFFSET_MAX } from '../midi/settings.ts';
import { w } from '../words.ts';
import { INK } from './look.ts';

function Lamp({ on }: { on: boolean }) {
  return (
    <svg width={9} height={9} aria-hidden="true" className="midi-lamp">
      <circle cx={4.5} cy={4.5} r={3.5} fill={on ? INK.green : INK.line} />
    </svg>
  );
}

export function MidiSection({ control }: { control: Control; snap: MachineSnapshot }) {
  useEffect(() => { startMidi(control); }, [control]);
  const m = useSyncExternalStore(watchMidi, midiState, midiState);
  if (!m.way) return <div className="midi-line" role="status">{w('midi.none')}</div>;
  const s = m.settings;
  const nameOf = (id: string, name: string) => (id === 'virtual' ? w('midi.virtual') : name);
  const offset = `${s.offsetMs > 0 ? '+' : s.offsetMs < 0 ? '−' : ''}${Math.abs(s.offsetMs)} ms`;
  return (
    <div className="midi" data-midi={m.status}>
      <div className="midi-row">
        <span className="midi-k">{w('midi.send')}</span>
        {/* the About's switch (the error reports'), square as the machine view draws (his word 11-14: "On" read as a
            key, not a state) */}
        <button type="button" role="switch" className={`midi-switch${s.on ? ' on' : ''}`} aria-checked={s.on} aria-label={w('midi.send')}
          onClick={() => setMidi({ on: !s.on })}>
          <span className="midi-track" aria-hidden="true"><span className="midi-knob" /></span>
          <span className="midi-state">{s.on ? w('about.on') : w('about.off')}</span>
        </button>
      </div>
      {s.on && m.status === 'asking' ? <div className="midi-line" role="status">{w('midi.asking')}</div> : null}
      {s.on && m.status === 'refused' ? <div className="midi-line warn" role="status">{w('midi.refused')}</div> : null}
      {s.on && m.status === 'on' ? (
        <>
          {m.ports.length ? (
            <ul className="midi-ports" aria-label="MIDI destinations">
              {m.ports.map((p) => {
                const on = !s.off.includes(p.id);
                return (
                  <li key={p.id}>
                    <button type="button" className={`midi-port${on ? ' on' : ''}`} aria-pressed={on} data-port={p.id} title={nameOf(p.id, p.name)}
                      onClick={() => setMidi({ off: on ? [...s.off, p.id] : s.off.filter((x) => x !== p.id) })}>
                      <Lamp on={on} />
                      <span className="midi-name">{nameOf(p.id, p.name)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <div className="midi-line" role="status">{w('midi.noPorts')}</div>}
          <div className="midi-row">
            <span className="midi-k">bpm</span>
            <span className="midi-v" data-midi-bpm="">{m.bpm != null ? m.bpm.toFixed(1) : '—'}</span>
            <span className="midi-k midi-gap">{w('midi.offset')}</span>
            <button type="button" className="pane-key midi-step" aria-label={w('midi.earlier')} disabled={s.offsetMs <= -OFFSET_MAX}
              onClick={() => setMidi({ offsetMs: s.offsetMs - 1 })}>−</button>
            <span className="midi-v midi-offset" data-midi-offset="">{offset}</span>
            <button type="button" className="pane-key midi-step" aria-label={w('midi.later')} disabled={s.offsetMs >= OFFSET_MAX}
              onClick={() => setMidi({ offsetMs: s.offsetMs + 1 })}>+</button>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default MidiSection;
