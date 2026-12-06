import { listen } from '@tauri-apps/api/event';

/**
 * The touchpad pinch the app reports (see `pinch_to_app` in lib.rs; the page itself is never told), handed to whichever
 * sketch or figure is under the fingers. `phase`: 0 fingers down, 1 moving, 2 and 3 up; `scale`: how far they have spread
 * since the start; x and y are window pixels.
 */
export type PinchTarget = { hit(x: number, y: number): boolean; pinchBy(phase: number, scale: number, x: number, y: number): void };
const targets = new Set<PinchTarget>();
let pinching: PinchTarget | undefined;
let listening = false;

/** Starts sending pinches to `target` while it is on screen; the returned function stops that. */
export function addPinchTarget(target: PinchTarget): () => void {
  targets.add(target);
  if (!listening) {
    listening = true;
    listen<[number, number, number, number]>('pinch', (e) => {
      const [scale, phase, x, y] = e.payload;
      if (phase === 0) pinching = [...targets].find((t) => t.hit(x, y));
      pinching?.pinchBy(phase, scale, x, y);
      if (phase >= 2) pinching = undefined;
    }).catch(() => { listening = false; }); // (no app around it in a plain browser)
  }
  return () => { targets.delete(target); };
}
