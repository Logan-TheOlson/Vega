import { el } from './host';

/** The buttons over a figure. */
export const LOCK = ['<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'];

/** The bar over a figure's top right: edit the code, the zoom (in, out, back to the view the text asks for) and the lock. */
export function topBar(parent: HTMLElement, on: { edit: (() => void) | null; center(): void; zoomOut(): void; fitAll(): void; home(): void; zoomIn(): void; lock(): void; heat(): void }) {
  const bar = el('div', 'cm-figure-bar', parent);
  const icon = (d: string) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const add = (cls: string, title: string, html: string, run: () => void) => {
    const b = el('button', `cm-figure-tool ${cls}`, bar);
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = html;
    b.addEventListener('mousedown', (e) => { e.preventDefault(); run(); });
    return b;
  };
  if (on.edit) add('cm-figure-edit', 'Edit the figure', icon('<path d="M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16"/>'), on.edit);
  add('', 'Center the view on the origin', icon('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>'), on.center);
  add('', 'Zoom out', '−', on.zoomOut);
  add('', 'Fit everything in the view', icon('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), on.fitAll);
  add('cm-figure-home', 'Back to the original view', icon('<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'), on.home);
  add('', 'Zoom in', '+', on.zoomIn);
  const lock = add('cm-figure-lock', 'Lock the figure', '', on.lock);
  const heat = add('cm-figure-heat-btn', 'Heatmap: see the surface from above, colored by height', icon('<rect x="4" y="4" width="7" height="7" rx="1" fill="currentColor" fill-opacity=".25"/><rect x="13" y="4" width="7" height="7" rx="1" fill="currentColor" fill-opacity=".7"/><rect x="4" y="13" width="7" height="7" rx="1" fill="currentColor" fill-opacity=".5"/><rect x="13" y="13" width="7" height="7" rx="1" fill="currentColor" fill-opacity=".9"/>'), on.heat);
  return { bar, lock, heat };
}

/** The button over the top left, above the list of elements: folds the list away. */
export function foldButton(parent: HTMLElement, run: () => void) {
  const b = el('button', 'cm-figure-foldall', parent);
  b.type = 'button'; b.title = 'Fold or unfold the elements'; b.setAttribute('aria-label', b.title);
  b.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg><span>Elements</span>';
  b.addEventListener('mousedown', (e) => { e.preventDefault(); run(); });
}
