/**
 * A small panel listing the raw wheel, gesture and touch events the page receives, for finding out why a touchpad pinch does
 * nothing on some machine (does the page get a Ctrl+wheel at all?). Toggle it with Ctrl+Shift+Alt+P, then pinch.
 */
const TYPES = ['wheel', 'gesturestart', 'gesturechange', 'gestureend', 'pointerdown', 'touchstart'];
const lines: string[] = [];
let box: HTMLPreElement | undefined;

function log(e: Event) {
  const w = e as WheelEvent, p = e as PointerEvent;
  const what = e.type === 'wheel' ? `ctrl=${w.ctrlKey} dx=${w.deltaX.toFixed(1)} dy=${w.deltaY.toFixed(1)} mode=${w.deltaMode}` : e.type === 'pointerdown' ? p.pointerType : '';
  const t = new Date();
  lines.push(`${String(t.getSeconds()).padStart(2, '0')}.${String(t.getMilliseconds()).padStart(3, '0')} ${e.type} ${what}`);
  if (lines.length > 16) lines.shift();
  if (box) box.textContent = lines.join('\n');
}

export function togglePinchDebug() {
  if (box) { TYPES.forEach((t) => window.removeEventListener(t, log, true)); box.remove(); box = undefined; return; }
  box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;margin:0;padding:8px 10px;max-width:90vw;border-radius:8px;background:rgba(0,0,0,.8);color:#9f9;font:11px/1.35 monospace;pointer-events:none;white-space:pre';
  box.textContent = 'Pinch on the touchpad: events the page receives will list here.\nCtrl+Shift+Alt+P closes this.';
  document.body.appendChild(box);
  TYPES.forEach((t) => window.addEventListener(t, log, { capture: true, passive: true }));
}
