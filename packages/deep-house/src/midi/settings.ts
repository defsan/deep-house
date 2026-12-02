// **MIDI clock out: the listener's settings** (round machine-midi). The switch, the destinations turned off, and the
// offset by ear: kept in this browser with the machine view's other setup, written on each change, never in a link.
// Small and pure, so the ring's page reads it at boot and loads the clock's chunk only where the switch is on.

export const MIDI_KEY = 'deep-house.midi';
/** How far the offset reaches either way (ms): a device lined up by ear. */
export const OFFSET_MAX = 50;

export interface MidiSettings {
  /** send the clock */
  on: boolean;
  /** the destinations turned off, by id (every one is on until turned off) */
  off: string[];
  /** ms added to every message: + later, − earlier */
  offsetMs: number;
}

export const DEFAULT_MIDI: MidiSettings = { on: false, off: [], offsetMs: 0 };

export function readMidi(): MidiSettings {
  try {
    const raw = localStorage.getItem(MIDI_KEY);
    const t = raw ? JSON.parse(raw) as Partial<MidiSettings> : null;
    if (!t || typeof t !== 'object') return { ...DEFAULT_MIDI };
    return {
      on: t.on === true,
      off: Array.isArray(t.off) ? t.off.filter((x): x is string => typeof x === 'string') : [],
      offsetMs: typeof t.offsetMs === 'number' && Number.isFinite(t.offsetMs) ? Math.max(-OFFSET_MAX, Math.min(OFFSET_MAX, Math.round(t.offsetMs))) : 0,
    };
  } catch (e) { return { ...DEFAULT_MIDI }; }
}

export function writeMidi(s: MidiSettings): void {
  try {
    if (!s.on && !s.off.length && !s.offsetMs) localStorage.removeItem(MIDI_KEY);
    else localStorage.setItem(MIDI_KEY, JSON.stringify(s));
  } catch (e) { /* nothing kept: the switch is off after a reload */ }
}

/** Where the clock can go out from this page: the browser's Web MIDI, the app's CoreMIDI, or nowhere. */
export function midiWay(): 'web' | 'shell' | null {
  if (typeof window === 'undefined') return null;
  const shell = (window as unknown as { deepHouseShell?: { platform?: string; tv?: boolean } }).deepHouseShell;
  if (shell && !shell.tv && typeof shell.platform === 'string') return 'shell';
  if (typeof navigator !== 'undefined' && typeof (navigator as Navigator & { requestMIDIAccess?: unknown }).requestMIDIAccess === 'function') return 'web';
  return null;
}
