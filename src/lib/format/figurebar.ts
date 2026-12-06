import { TOOLS, type ToolId } from '../figuretools';
import { el } from './dom';

/** The buttons over a figure: the drawing tools (top left) and the zoom and lock (bottom right). */
export const LOCK = ['<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'];

/** The tools along the top: pick one, then click the board; what you draw is written into the figure's text. */
export function palette(parent: HTMLElement, on: { tool(id: ToolId | null): void; toggleList(): void }) {
  let current: ToolId | null = null;
  const bar = el('div', 'cm-figure-tools', parent);
  const icon = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const PATHS: Record<ToolId, string> = {
    point: '<circle cx="12" cy="12" r="2.5" fill="currentColor"/>', segment: '<circle cx="5" cy="18" r="1.6"/><circle cx="19" cy="6" r="1.6"/><path d="M6.2 16.8L17.8 7.2"/>',
    line: '<path d="M3 19L21 5"/>', circle: '<circle cx="12" cy="12" r="8"/>', polygon: '<path d="M5 18l3-12 11 4-3 9z"/>',
    midpoint: '<path d="M4 18L20 6"/><circle cx="12" cy="12" r="2" fill="currentColor"/>'
  };
  const buttons = new Map<string, HTMLButtonElement>();
  const button = (id: string, title: string, svg: string, run: () => void) => {
    const b = el('button', 'cm-figure-tool', bar);
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = svg;
    b.addEventListener('mousedown', (e) => { e.preventDefault(); run(); });
    buttons.set(id, b);
  };
  for (const t of TOOLS) button(t.id, t.title, icon(PATHS[t.id]), () => on.tool(current === t.id ? null : t.id));
  const hint = el('span', 'cm-figure-hint', bar);
  button('list', 'Show or hide the list', icon('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), on.toggleList);
  /** Shows which tool is in hand. */
  const mark = (tool: ToolId | null) => {
    current = tool;
    for (const [id, b] of buttons) b.classList.toggle('on', id === tool);
    hint.textContent = tool ? (tool === 'point' ? 'click to place' : 'drag to draw') : '';
  };
  return { bar, mark };
}

/** The zoom, bottom right: in, out, and back to the view the text asks for; and the lock. */
export function zoomBar(parent: HTMLElement, on: { center(): void; zoomOut(): void; fitAll(): void; home(): void; zoomIn(): void; lock(): void }) {
  const bar = el('div', 'cm-figure-zoom', parent);
  const add = (title: string, html: string, run: () => void) => {
    const b = el('button', 'cm-figure-tool', bar);
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = html;
    b.addEventListener('mousedown', (e) => { e.preventDefault(); run(); });
  };
  add('Center the view on the origin', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>', on.center);
  add('Zoom out', '−', on.zoomOut);
  add('Fit everything in the view', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>', on.fitAll);
  add('Back to the original view', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/></svg>', on.home);
  add('Zoom in', '+', on.zoomIn);
  const lock = el('button', 'cm-figure-tool cm-figure-lock', bar);
  lock.type = 'button'; lock.title = 'Lock the figure';
  lock.addEventListener('mousedown', (e) => { e.preventDefault(); on.lock(); });
  return { bar, lock };
}
