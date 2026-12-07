import { listen } from '@tauri-apps/api/event';

/**
 * Touchpad pinches, from one place. On Linux the app reports them (see `pinch_to_app` in lib.rs; the page itself is never
 * told); elsewhere (Windows) the browser sends a pinch as a wheel turn with Ctrl held, which is turned back into the same
 * thing here. `phase`: 0 fingers down, 1 moving, 2 and 3 up; `scale`: how far they have spread since the start; x and y are
 * window pixels.
 */
export type PinchHandler = (scale: number, phase: number, x: number, y: number) => void;
const handlers = new Set<PinchHandler>();
let started = false;
const emit: PinchHandler = (...a) => handlers.forEach((h) => h(...a));

function start() {
  if (started) return;
  started = true;
  listen<[number, number, number, number]>('pinch', (e) => emit(...e.payload)).catch(() => {}); // (no app around it in a plain browser)
  if (typeof window === 'undefined' || /Linux/.test(navigator.userAgent)) return; // (Linux is told of pinches by the app)
  let scale = 1, end: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault(); // (the page itself is not to zoom)
    e.stopPropagation();
    if (end === undefined) { scale = 1; emit(1, 0, e.clientX, e.clientY); }
    scale *= Math.exp(-e.deltaY * 0.01);
    emit(scale, 1, e.clientX, e.clientY);
    clearTimeout(end);
    end = setTimeout(() => { end = undefined; emit(scale, 2, e.clientX, e.clientY); }, 120);
  }, { capture: true, passive: false });
}

/** Calls `handler` for every pinch while it is wanted; the returned function stops that. */
export function onPinch(handler: PinchHandler): () => void {
  start();
  handlers.add(handler);
  return () => { handlers.delete(handler); };
}

/** The sketch or figure under the fingers is the one pinched (`hit` says whether a point is on it). */
export type PinchTarget = { hit(x: number, y: number): boolean; pinchBy(phase: number, scale: number, x: number, y: number): void };
const targets = new Set<PinchTarget>();
let pinching: PinchTarget | undefined;
let listening: (() => void) | undefined;

/** Starts sending pinches to `target` while it is on screen; the returned function stops that. */
export function addPinchTarget(target: PinchTarget): () => void {
  targets.add(target);
  listening ??= onPinch((scale, phase, x, y) => {
    if (phase === 0) pinching = [...targets].find((t) => t.hit(x, y));
    pinching?.pinchBy(phase, scale, x, y);
    if (phase >= 2) pinching = undefined;
  });
  return () => { targets.delete(target); };
}
