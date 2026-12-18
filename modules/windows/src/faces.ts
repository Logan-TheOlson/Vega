/** What a widget looks like: pure functions from the Snapshot and the widget's settings to HTML and CSS. */
import type { Snapshot, SnapDate, SnapTask } from '../../../src/lib/modules/host';
import type { Values } from './catalog';

export type Drawn = { w: number; h: number; html: string; css: string };
/** The colors of Vega's theme as the app has them (CSS values; `bg` and `acc` are "r, g, b"). */
export type Theme = { bg: string; ink: string; sub: string; line: string; acc: string; danger: string };
const DARK: Theme = { bg: '24, 24, 32', ink: '#f2f2f7', sub: '#a8a8b8', line: 'rgba(255,255,255,.16)', acc: '138, 180, 255', danger: '#ff6b6b' };
const LIGHT: Theme = { bg: '250, 250, 252', ink: '#1c1c28', sub: '#60607a', line: 'rgba(0,0,0,.16)', acc: '40, 90, 200', danger: '#d6334d' };
/** A theme value goes into a stylesheet, so only plain color text is let through. */
const plain = (v: string, fallback: string) => (/^[#0-9a-zA-Z(),.%\s-]{1,60}$/.test(v.trim()) ? v.trim() : fallback);
export const cleanTheme = (t: Partial<Theme>): Theme => ({ bg: plain(t.bg ?? '', DARK.bg), ink: plain(t.ink ?? '', DARK.ink), sub: plain(t.sub ?? '', DARK.sub), line: plain(t.line ?? '', DARK.line), acc: plain(t.acc ?? '', DARK.acc), danger: plain(t.danger ?? '', DARK.danger) });

export type Scene = { snap: Snapshot; options: Values; kind: string; /** Vega's colors now, for the "Vega theme" setting. */ theme?: Theme; pinned: boolean; /** Ticks waiting out their undo time, as `tickKey`. */ pending: ReadonlySet<string>; today: string };

const BASE: Record<string, [number, number]> = { small: [240, 180], medium: [320, 240], large: [400, 320] };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A subject color is ours to draw only when it is plainly a color. */
const color = (c: string | null) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#8b8fa8');

/** The action a tick box sends back, and the key of its waiting tick. */
export const tickKey = (t: Pick<SnapTask, 'id' | 'stepId'>) => `${t.id}:${t.stepId ?? ''}`;

const day = (d: string, today: string) => {
  const a = Date.parse(d + 'T00:00:00Z'), b = Date.parse(today + 'T00:00:00Z');
  const n = Math.round((a - b) / 86400000);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${-n} days ago`;
  return new Date(a).toLocaleDateString(undefined, { weekday: n < 7 ? 'long' : 'short', month: n < 7 ? undefined : 'short', day: n < 7 ? undefined : 'numeric', timeZone: 'UTC' });
};
const time = (a: string | null, b: string | null) => (a ? (b ? `${a}–${b}` : a) : '');
const join = (...p: (string | null | undefined | false)[]) => p.filter(Boolean).join(' · ');

type Row = { key?: string; done?: boolean; color: string | null; title: string; sub: string; over?: boolean };

const taskRow = (t: SnapTask, s: Scene): Row => {
  const done = s.pending.has(tickKey(t));
  const when = t.due ? join(day(t.due, s.today), t.dueTime) : '';
  return { key: tickKey(t), done, color: t.color, title: t.title, sub: join(t.project, when), over: !!t.due && t.due < s.today };
};
const dateRow = (d: SnapDate, s: Scene, withDay: boolean): Row => ({ color: d.color, title: d.title, sub: join(withDay && day(d.date, s.today), time(d.time, d.endTime), d.subject) });

function rows(s: Scene): { title: string; rows: Row[]; empty: string } {
  const days = Number(s.options.days) || 14;
  const to = new Date(Date.parse(s.today + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  if (s.kind === 'tasks') return { title: 'Tasks', rows: s.snap.tasks.map((t) => taskRow(t, s)), empty: 'Nothing to do' };
  if (s.kind === 'dates') return { title: 'Dates', rows: s.snap.dates.filter((d) => d.date < to).map((d) => dateRow(d, s, true)), empty: 'No dates coming up' };
  // The day: today's dates, then today's and overdue tasks.
  const dates = s.snap.dates.filter((d) => d.date === s.today).map((d) => dateRow(d, s, false));
  const tasks = s.snap.tasks.filter((t) => t.due && t.due <= s.today).map((t) => taskRow(t, s));
  return { title: new Date(s.today + 'T00:00:00Z').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }), rows: [...dates, ...tasks], empty: 'A clear day' };
}

/** Draws one widget. Rows that do not fit are left out, and the last line says how many. */
export function draw(s: Scene): Drawn {
  const o = s.options;
  const [bw, bh] = BASE[String(o.size)] ?? BASE.medium;
  const scale = Number(o.scale) / 100, font = 13 * (Number(o.fontScale) / 100);
  const w = Math.round(bw * scale), h = Math.round(bh * scale);
  const pad = Math.round(14 * scale), showSub = o.details !== false && s.kind !== 'day';
  const rowH = Math.round(font * 1.5 + (showSub ? font * 1.1 : 0) + 8);
  const head = Math.round(font * 1.9); // (always there: the pin is in it)
  const room = Math.max(1, Math.floor((h - pad * 2 - head) / rowH));
  const { title, rows: all, empty } = rows(s);
  const cap = Math.min(Number(o.maxItems), all.length <= Math.min(Number(o.maxItems), room) ? room : room - 1);
  const shown = all.slice(0, Math.max(1, cap));
  const more = all.length - shown.length;

  const row = (r: Row) => `<div class="row${r.done ? ' done' : ''}${r.over ? ' over' : ''}"${r.key ? ` data-act="tick:${esc(r.key)}"` : ''}>`
    + (r.key ? '<span class="box"></span>' : '')
    + (o.dot ? `<span class="dot" style="background:${color(r.color)}"></span>` : '')
    + `<span class="txt"><span class="t">${esc(r.title)}</span>${showSub && r.sub ? `<span class="s">${esc(r.sub)}</span>` : s.kind === 'day' && r.sub ? `<span class="s">${esc(r.sub)}</span>` : ''}</span></div>`;
  const pin = `<span class="pin${s.pinned ? ' on' : ''}" data-act="pin" title="${s.pinned ? 'Unpin: allow moving' : 'Pin: keep in place'}"><svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="${s.pinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/></svg></span>`;
  const html = `<div class="plate"${s.pinned ? '' : ' data-drag'}>`
    + `<div class="head"><span class="title">${o.header ? esc(title) : ''}</span>${o.openButton ? '<span class="open" data-act="open">Open Vega</span>' : ''}${pin}</div>`
    + (shown.length ? shown.map(row).join('') : `<div class="empty">${esc(empty)}</div>`)
    + (more > 0 ? `<div class="more">+${more} more in Vega</div>` : '') + '</div>';

  const vars = (c: Theme) => `--bg:${c.bg};--ink:${c.ink};--sub:${c.sub};--line:${c.line};--acc:${c.acc};--danger:${c.danger}`;
  const mode = o.colorMode === 'light' ? `:root{${vars(LIGHT)}}` : o.colorMode === 'dark' ? `:root{${vars(DARK)}}`
    : o.colorMode === 'auto' ? `:root{${vars(DARK)}}@media (prefers-color-scheme:light){:root{${vars(LIGHT)}}}` : `:root{${vars(s.theme ?? DARK)}}`;
  const css = `${mode}
html,body{margin:0;background:transparent;font:${font}px/1.3 "Segoe UI Variable","Segoe UI",system-ui,sans-serif;color:var(--ink);user-select:none;cursor:default}
.plate{box-sizing:border-box;width:100vw;height:100vh;padding:${pad}px;overflow:hidden;border-radius:${Number(o.radius)}px;background:rgba(var(--bg),${Number(o.plate) / 100});border:${Number(o.border)}px solid var(--line)}
.head{display:flex;align-items:center;height:${head}px;margin-bottom:2px}
.title{font-weight:600;font-size:1.1em;flex:1;min-width:0}
.open{font-size:.85em;color:var(--sub);padding:2px 8px;margin-right:4px;border-radius:99px;border:1px solid var(--line);cursor:pointer}.open:hover{background:rgba(var(--acc),.14);color:var(--ink)}\n.pin{display:grid;place-items:center;padding:3px;border-radius:6px;color:var(--sub);opacity:.35;cursor:pointer}.plate:hover .pin,.pin.on{opacity:1}.pin:hover{background:rgba(var(--acc),.14);color:var(--ink)}.pin.on{color:rgb(var(--acc))}
.row{display:flex;align-items:center;gap:8px;height:${rowH - 4}px;margin-bottom:4px;border-radius:8px;padding:0 4px}
.row[data-act]{cursor:pointer}.row[data-act]:hover{background:rgba(var(--acc),.1)}
.box{flex:none;width:1.15em;height:1.15em;border-radius:50%;border:2px solid var(--sub);box-sizing:border-box}
.done .box{background:rgb(var(--acc));border-color:rgb(var(--acc))}.done .t{text-decoration:line-through;opacity:.5}
.dot{flex:none;width:.6em;height:.6em;border-radius:50%}
.txt{display:flex;flex-direction:column;min-width:0}
.t,.s{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{font-size:.85em;color:var(--sub)}.over .s{color:var(--danger)}
.empty{color:var(--sub);padding:12px 4px}.more{color:var(--sub);font-size:.85em;padding:0 4px}`;
  return { w, h, html, css };
}

