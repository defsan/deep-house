// **The desk keeps going with the view closed** (round machine-midi, his word 11-14).
//
// Two jobs, for a page whose desk is set, whether the machine view is up or not:
//
//   - **put the kept desk back** once a set is planned (a reload, a crash, the app's crash resume): the strips are on
//     the first set already (`control.ts` reads them at boot), and the master's leans, the instruments' and the
//     stage's moved lines and the presses the strips follow are put back here, through the desk's own setters;
//   - **follow the set** as the view's store does while it is up (`store.ts`): a pressed strip's Mute, Solo and
//     sends-off go on to what the strip plays in the theme arriving, and the master's leans go back to the room before
//     a cast and are leant again after it. A few times a second, and only while the desk sets anything: off the frames
//     while the page is drawn, and off the mix's own tick while it is hidden (`control.whileHidden`, the 11-18 review:
//     a locked phone or a background tab draws no frame, and a playlist's next theme played the hats unmuted). The
//     mix's tick is a worker's clock, the one that keeps the lock-screen card current; WebKit throttles a page's
//     timers when it is hidden, so a timer here would not be.
//   - **take another tab's RESET** (the 11-18 review): the desk is this browser's, and a RESET in one tab was undone by
//     the other's next move writing its own desk back. Another tab's RESET cleans this desk too (`desk-store.ts`).
//
// The ring's page loads this chunk only where the browser keeps a desk, or once the view has opened: a listener who
// never touched the desk loads none of it.

import type { Control } from '../control.ts';
import { deskFor } from './desk.ts';
import { stripPlays } from './model.ts';
import { cleanDesk, deskSets, keptDesk, watchDesk } from '../desk-store.ts';

/** How often the desk follows the set with the view closed (ms): a seam's arriving theme is heard within a beat. */
const FOLLOW_MS = 200;

const kept = new WeakSet<Control>();

/** Keep the desk for this control: put back what is kept, then follow the set. Once a control; a second call does nothing. */
export function keepDesk(control: Control): void {
  if (kept.has(control)) return;
  kept.add(control);
  const desk = deskFor(control);
  let restored = false;
  let last = 0;
  const tryRestore = () => {
    if (restored || !control.readout()) return;
    restored = true;
    const k = keptDesk();
    if (deskSets(k)) desk.restore(k!);
  };
  tryRestore();
  const follow = () => {
    if (!restored) tryRestore();
    const now = performance.now();
    if (now - last < FOLLOW_MS) return;
    last = now;
    // a clean desk has nothing to follow
    const s = desk.state();
    const p = desk.presses();
    if (!control.sourceMixOn && !Object.keys(s.bands).length && !Object.keys(s.waits).length
      && !Object.keys(p.mute).length && !Object.keys(p.solo).length && !Object.keys(p.dry).length) return;
    desk.follow(stripPlays(control));
  };
  control.subscribe(follow);
  control.whileHidden(follow);
  watchDesk((tab) => {
    if (!tab || !restored || !deskSets(desk.kept())) return;
    desk.restore(cleanDesk(), true);
  });
}

export default keepDesk;
