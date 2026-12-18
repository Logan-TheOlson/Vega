import { host } from './host';
import { rowTex } from './figuretex';
import { addables, appendLine, findAddables, withColor, type Addable, fieldsOf, fromFields, helpFor, hintsOf, isHeader, isPointPart, layoutOf, moveBlock, rowsOf, setRow as setLine, suggest, template, toggleHidden, type Fields } from './figuretools';
import type { Problem } from './figure';
import { SERIES } from './figurelib';

/**
 * The list beside a figure (a Desmos-style panel): one editable row for each command, with its color, a hide/show toggle
 * and a remove button, and an empty row at the bottom to add one. It only shows and edits lines of the figure's text; what
 * a change means for the text is the owner's to say (`change`).
 */
/** A little picture for each kind of command, drawn in the row's own color. */
const D = (body: string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const DOT = (x: number, y: number, r = 1.8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`;
const WAVE = '<path d="M3 12c3-9 6-9 9 0s6 9 9 0"/>', POLY = '<path d="M5 18l3-12 11 4-3 9z"/>', BARS = '<path d="M5 20V12M10 20V6M15 20V10M20 20V15" stroke-width="3"/>';
const ICONS: Record<string, string> = {
  point: D(DOT(12, 12, 3)), midpoint: D(`<path d="M4 18L20 6"/>${DOT(12, 12, 2.4)}`), intersect: D(`<path d="M4 6l16 12M4 18L20 6"/>${DOT(12, 12, 2.4)}`), glider: D(`<circle cx="12" cy="12" r="8"/>${DOT(18, 7, 2.4)}`),
  segment: D(`${DOT(5, 18)}${DOT(19, 6)}<path d="M6.4 16.6L17.6 7.4"/>`), line: D('<path d="M3 19L21 5"/>'), ray: D(`${DOT(5, 18)}<path d="M6.4 16.6L21 4.5"/>`), vector: D('<path d="M4 19L19 6M13 6h6v6"/>'),
  circle: D('<circle cx="12" cy="12" r="8"/>'), ellipse: D('<ellipse cx="12" cy="12" rx="9" ry="5.5"/>'), polygon: D(POLY), angle: D('<path d="M4 19h16M4 19L16 7M11 19a7 7 0 0 0-2-5"/>'), arc: D('<path d="M5 17a8 8 0 0 1 14 0"/>'),
  perpendicular: D('<path d="M4 18h16M12 18V4"/>'), parallel: D('<path d="M4 9h16M4 15h16"/>'), bisector: D('<path d="M4 19h16M4 19L18 6M4 19L18 13"/>'),
  functiongraph: D(WAVE), curve: D('<path d="M5 18c0-9 6-13 14-12"/>'), surface: D(WAVE + '<path d="M3 17c3-5 6-5 9 0s6 5 9 0" opacity=".5"/>'), curve3: D('<path d="M5 18c0-9 6-13 14-12"/>'), psurface: D('<ellipse cx="12" cy="12" rx="8" ry="4"/><path d="M4 12c0 6 16 6 16 0" opacity=".5"/>'),
  scatter: D(DOT(6, 16) + DOT(12, 9) + DOT(18, 14)), plot: D('<path d="M3 17l6-7 5 4 7-9"/>'), bars: D(BARS), fill: D('<path d="M4 18v-6c4-6 12-6 16 0v6z" fill="currentColor" fill-opacity=".3"/>'), riemann: D(BARS),
  slider: D(`<path d="M3 12h18"/>${DOT(9, 12, 3)}`), text: D('<path d="M6 7h12M12 7v11"/>'), sphere: D('<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="8" ry="3" opacity=".5"/>'), plane: D(POLY)
};
/** A slider's filled part runs up to its thumb (the page's own styles read this). */
const fillRange = (i: HTMLInputElement) => { const lo = Number(i.min), hi = Number(i.max); i.style.setProperty('--p', String(hi > lo ? (Number(i.value) - lo) / (hi - lo) : 0)); };
const size = (a: HTMLInputElement) => { a.style.width = `calc(${Math.max(1, Math.min(a.value.length || a.placeholder.length, 12))}ch + 10px)`; };
const OTHER = D('<rect x="6" y="6" width="12" height="12" rx="2"/>');

const FORMULA = /^\s*([A-Za-z]\w*\s*\(\s*x(?:\s*,\s*y)?\s*\)|[yz])\s*=/;
/** A snippet's replacement with its blanks taken out, and where the cursor goes (the first blank, `$0`). */
function fill(replacement: string, groups: string[]): { text: string; cursor: number } {
  const t = replacement.replace(/\[\[(\d+)\]\]/g, (_, i) => groups[Number(i)] ?? '').replaceAll('${VISUAL}', '');
  const stop = /\$(\d+)|\$\{(\d+):([^}]*)\}/g, stops: { n: number; at: number }[] = [];
  let out = '', last = 0, m: RegExpExecArray | null;
  while ((m = stop.exec(t))) { out += t.slice(last, m.index); stops.push({ n: Number(m[1] ?? m[2]), at: out.length }); out += m[3] ?? ''; last = stop.lastIndex; }
  out += t.slice(last);
  return { text: out, cursor: (stops.find((s) => s.n === 0) ?? stops[0])?.at ?? out.length };
}
/** Typing in an equation: a snippet whose trigger was just typed becomes its LaTeX. */
function expandSnippet(input: HTMLInputElement) {
  const pos = input.selectionStart ?? 0;
  if (pos !== input.selectionEnd || !FORMULA.test(input.value)) return;
  const m = host.snippets.find(host.snippets.current(), input.value.slice(0, pos), 'inline', true);
  if (!m) return;
  const { text, cursor } = fill(m.snippet.replacement, m.groups);
  input.setRangeText(text, m.start, pos, 'end');
  input.setSelectionRange(m.start + cursor, m.start + cursor);
}

export type SliderDef = { n: number; name: string; lo: number; hi: number; step: number; value: number };
export type TextChange = (change: (body: string) => string) => void;

const row = (cls: string, parent: HTMLElement) => { const e = document.createElement('div'); e.className = cls; parent.append(e); return e; };
const button = (cls: string, title: string, parent: HTMLElement, html = '') => {
  const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = html; parent.append(b); return b;
};
/** The names of commands offered under a row as it is typed (Tab or Enter completes the chosen one and opens its brackets; ↑ ↓ choose; Esc closes). */
function offerCommands(input: HTMLInputElement, done: (templated: boolean) => void) {
  const box = document.createElement('div'); box.className = 'cm-figure-suggest'; box.hidden = true;
  let items: { name: string; sig: string }[] = [], from = 0, at = 0;
  const close = () => { box.hidden = true; items = []; };
  const paint = () => { box.replaceChildren(...items.map((c, i) => { const o = document.createElement('div'); o.className = i === at ? 'on' : ''; o.innerHTML = `<b></b><span></span>`; o.firstElementChild!.textContent = c.name; o.lastElementChild!.textContent = `(${c.sig})`; o.addEventListener('mousedown', (e) => { e.preventDefault(); accept(i); }); return o; })); };
  const accept = (i: number) => {
    const pos = input.selectionStart ?? input.value.length, name = items[i].name;
    close();
    const t = template(name); // (a shape's arguments become empty fields, with tab between them)
    input.setRangeText(t ?? `${name}()`, from, pos, 'end');
    input.setSelectionRange(from + name.length + 1, from + name.length + 1);
    input.dispatchEvent(new Event('input'));
    done(!!t);
  };
  input.addEventListener('input', () => {
    const s = input.selectionStart === input.selectionEnd ? suggest(input.value, input.selectionStart ?? 0) : null;
    if (!s) return close();
    items = s.items; from = s.from; at = 0; paint();
    if (!box.parentElement) input.parentElement!.append(box);
    box.hidden = false;
  });
  input.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; paint(); }
    else if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); accept(at); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  });
  input.addEventListener('blur', close);
}
/** The figure's point names offered under a field that takes a point (a datalist left such fields blank in the app's webview, so this is a small menu of our own). */
function offerPoints(input: HTMLInputElement, names: () => string[], row: HTMLElement, save: () => void) {
  const box = document.createElement('div'); box.className = 'cm-figure-suggest'; box.hidden = true;
  const show = () => {
    const q = input.value.trim().toLowerCase(), items = names().filter((n) => n.toLowerCase().startsWith(q) && n !== input.value.trim());
    box.replaceChildren(...items.map((n) => { const o = document.createElement('div'); o.textContent = n; o.addEventListener('mousedown', (e) => { e.preventDefault(); input.value = n; size(input); box.hidden = true; save(); }); return o; }));
    if (!box.parentElement) row.append(box);
    box.hidden = !items.length;
  };
  input.addEventListener('focus', show); input.addEventListener('input', show);
  input.addEventListener('blur', () => { box.hidden = true; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); e.stopPropagation(); box.hidden = true; } });
}
const field = (parent: HTMLElement, done: (templated: boolean) => void = () => {}) => { const i = document.createElement('input'); i.className = 'cm-figure-row-text'; i.spellcheck = false; i.autocomplete = 'off'; parent.append(i); offerCommands(i, done); return i; };

export class FigureList {
  readonly dom = document.createElement('div'); // the list at the left of the figure
  private body = row('cm-figure-rows', this.dom);
  private rows: { el: HTMLElement; input: HTMLInputElement; dot: HTMLButtonElement; color: HTMLButtonElement; n: number; shown?: string; fields?: Fields; kind?: string; math: HTMLElement; info: HTMLElement; warn: HTMLElement; help: HTMLElement; timer?: ReturnType<typeof setTimeout> }[] = [];
  private add: HTMLInputElement;
  private names: string[] = []; // the figure's points, offered in the fields that take one
  private heads: { el: HTMLElement; name: HTMLInputElement; count: HTMLElement; n: number }[] = []; // the group headings (`# Name` lines)
  private collapsed = new Set<string>(); // the groups folded away, by name (kept as the figure is drawn again)
  private drag?: { n: number; head: boolean }; // the line being dragged to another place
  private shown?: { all: { n: number; text: string }[]; heads: { n: number; text: string }[] };
  private text = ''; // the figure's lines, as last shown
  private total = 0; // how many lines the text has
  private newGroup = false; // a group was just made: its name takes the cursor

  constructor(private change: TextChange) {
    this.dom.className = 'cm-figure-side';
    this.dom.addEventListener('keydown', (e) => e.stopPropagation()); // (typing here is not typing in the note)
    this.add = Object.assign(document.createElement('input'), { className: 'cm-figure-row-text', spellcheck: false, autocomplete: 'off', placeholder: 'Add an Element' });
    row('cm-figure-row cm-figure-row-add', this.body).append(this.add);
    this.target(this.add.parentElement!, () => this.total + 1);
    button('cm-figure-newgroup', 'New group', this.add.parentElement!, '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/></svg>')
      .addEventListener('mousedown', (e) => { e.preventDefault(); this.newGroup = true; this.change((b) => appendLine(b, '# Group')); });
    this.pick(this.add);
  }

  /** The add box: focusing it lists what can be added; typing narrows the list; ↑ ↓ or Tab choose, Enter adds (a typed line with = or ( is added as it is). */
  private pick(input: HTMLInputElement) {
    const box = document.createElement('div'); box.className = 'cm-figure-menu'; box.hidden = true;
    input.parentElement!.append(box);
    let items: Addable[] = [], at = 0;
    const raw = () => /[=(]/.test(input.value);
    const paint = () => {
      box.replaceChildren(...items.map((c, i) => {
        const o = document.createElement('div'); o.className = i === at ? 'on' : ''; o.innerHTML = '<b></b><span></span>';
        o.firstElementChild!.textContent = c.label; o.lastElementChild!.textContent = c.hint;
        o.addEventListener('mousedown', (e) => { e.preventDefault(); accept(c.line); });
        return o;
      }));
      const o = box.children[at] as HTMLElement | undefined; // (only the menu scrolls to the chosen one: scrollIntoView would move the note too)
      if (o) { if (o.offsetTop < box.scrollTop) box.scrollTop = o.offsetTop; else if (o.offsetTop + o.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = o.offsetTop + o.offsetHeight - box.clientHeight; }
    };
    box.addEventListener('mousedown', (e) => e.preventDefault()); // (so dragging its scrollbar does not take the focus, and close it)
    const show = () => {
      items = raw() ? [] : findAddables(addables(this.text), input.value);
      at = 0; box.hidden = !items.length; if (items.length) { paint(); this.body.scrollTop = this.body.scrollHeight; } // (the list is under the box: bring it into view)
    };
    const accept = (line: string) => { input.value = ''; box.hidden = true; this.focusing = line; this.change((b) => appendLine(b, line)); };
    const commitRaw = () => { const v = input.value.trim(); if (v) accept(v); };
    input.addEventListener('focus', show);
    input.addEventListener('input', () => { expandSnippet(input); show(); });
    input.addEventListener('keydown', (e) => {
      const open = !box.hidden;
      if (e.key === 'Enter') { e.preventDefault(); if (open) accept(items[at].line); else if (raw()) commitRaw(); }
      else if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab')) { e.preventDefault(); at = (at + (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? items.length - 1 : 1)) % items.length; paint(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.hidden = true; input.blur(); }
    });
    input.addEventListener('blur', () => { box.hidden = true; if (raw()) commitRaw(); else input.value = ''; });
  }

  /** What each line's object works out to, by line number (shown under its text). */
  setInfo(info: Map<number, string>) { // (a point's own fields already say where it is, so it gets no line)
    for (const r of this.rows) { const t = r.kind === 'point' ? '' : info.get(r.n) ?? ''; if (r.info.textContent !== t) r.info.textContent = t; r.info.hidden = !t; }
  }

  private selectedN: number | null = null;
  /** Marks the row of line `n` as the selected one (and brings it into view in the list), or clears the selection. */
  select(n: number | null) {
    this.selectedN = n;
    this.markSelected();
    const r = this.rows.find((x) => x.n === n);
    if (r) { r.el.hidden = false; const top = r.el.offsetTop - this.body.offsetTop; if (top < this.body.scrollTop || top + r.el.offsetHeight > this.body.scrollTop + this.body.clientHeight) this.body.scrollTop = Math.max(0, top - 40); } // (only the list scrolls: scrollIntoView would move the note too)
  }
  private markSelected() { for (const r of this.rows) r.el.classList.toggle('selected', r.n === this.selectedN); }

  /** The line of a row just completed from a command name: its first field takes the cursor when it appears. */
  private focusing?: string;
  private focusBox?: HTMLInputElement; // (focused once the rows are in place: moving a row would take the cursor away)
  private sliders = new Map<number, SliderDef>();
  private slide: (name: string, value: number) => void = () => {};
  /** The sliders the figure has (by line), and who hears of them as they move. A slider's row shows the slider itself. */
  setSliders(items: SliderDef[], on: (name: string, value: number) => void) {
    this.sliders = new Map(items.map((i) => [i.n, i]));
    this.slide = on;
  }

  /** Shows the figure's current lines; a row being typed in keeps what is typed. */
  update(body: string, colors: Map<number, string>, problems: Problem[], kinds: Map<number, string>) {
    const lines = body.split('\n'), all = rowsOf(body), items = all.filter((r) => !isHeader(r.text));
    this.total = lines.length;
    this.text = body;
    const points = all.flatMap((r) => (['point', 'midpoint', 'intersect', 'glider'].includes(kinds.get(r.n) ?? '') ? [/^\s*([A-Za-z][\w']*)\s*=/.exec(r.text)?.[1] ?? ''] : [])).filter(Boolean);
    this.names = points;
    while (this.rows.length > items.length) { const r = this.rows.pop()!; clearTimeout(r.timer); r.el.remove(); }
    const heads = all.filter((r) => isHeader(r.text));
    while (this.heads.length > heads.length) this.heads.pop()!.el.remove();
    items.forEach(({ n, text }, i) => {
      const r = this.rows[i] ?? this.make();
      r.n = n;
      const kind = kinds.get(n) ?? '';
      if (r.kind !== kind) { r.kind = kind; r.dot.innerHTML = ICONS[kind] ?? OTHER; }
      if (document.activeElement !== r.input) r.input.value = text;
      const tex = !kind || kind === 'functiongraph' || kind === 'surface' ? rowTex(text) : null; // (an equation shows as math until clicked)
      const def = kind === 'slider' ? this.sliders.get(n) : undefined; // (a slider shows as one until its name is clicked)
      const f = !def && !tex ? fieldsOf(text, kind) : null; // (so does a shape: its arguments as fields)
      if (def) this.showSlider(r, def);
      else if (f) this.showFields(r, f);
      else if (tex) {
        if (r.shown !== `t:${tex}`) { r.shown = `t:${tex}`; r.math.innerHTML = host.katex.renderToString(tex, { throwOnError: false }); }
        if (this.focusing === text) { this.focusing = undefined; r.el.classList.add('editing'); this.focusBox = r.input; } // (a function just added: its text is ready to change)
      }
      else if (r.shown) { r.shown = undefined; r.math.replaceChildren(); }
      r.el.classList.toggle('math', !!(tex || def || f));
      r.el.classList.toggle('slider', !!def);
      const hidden = /\{[^{}]*\bhidden\b[^{}]*\}\s*$/.test(lines[n - 1]), bad = problems.find((p) => p.n === n);
      r.dot.style.setProperty('--c', colors.get(n) ?? 'var(--muted)');
      r.color.style.setProperty('--c', colors.get(n) ?? 'var(--muted)');
      r.color.hidden = kind === 'slider';
      r.dot.classList.toggle('off', hidden);
      r.el.classList.toggle('bad', !!bad);
      const head = /(?:^|=)\s*([A-Za-z]\w*)\s*\(/.exec(text)?.[1];
      r.warn.textContent = bad?.message ?? '';
      r.help.textContent = head ? helpFor(head) : '';
    });
    this.arrange((this.shown = { all, heads }).all, heads);
    this.markSelected();
    this.focusBox?.focus();
    this.focusBox = undefined;
  }

  /** Puts the group headings and the rows in the text's order (moving as little as possible, so a row being typed in is not disturbed). */
  private arrange(all: { n: number; text: string }[], heads: { n: number; text: string }[]) {
    const want: HTMLElement[] = [];
    let hi = 0, ri = 0, folded = false, group: { h: FigureList['heads'][number]; count: number } | undefined;
    const done = () => { if (group) group.h.count.textContent = String(group.count); };
    for (const item of all) {
      if (isHeader(item.text)) {
        done();
        const h = this.heads[hi++] ?? this.head(), name = item.text.replace(/^\s*#\s*/, '');
        h.n = item.n;
        if (document.activeElement !== h.name) h.name.value = name;
        folded = this.collapsed.has(name);
        h.el.classList.toggle('folded', folded);
        group = { h, count: 0 };
        want.push(h.el);
      } else {
        const r = this.rows[ri++];
        r.el.hidden = folded;
        if (group) group.count++;
        want.push(r.el);
      }
    }
    done();
    let at: ChildNode | null = this.body.firstChild;
    for (const el of want) { if (el === at) at = at.nextSibling; else this.body.insertBefore(el, at); }
    if (this.newGroup) { const h = this.heads.findLast((x) => x.name.value === 'Group'); if (h) { this.newGroup = false; this.focusBox = h.name; } }
  }

  /** Lets a line be dropped here: just before line `before()`. */
  private target(el: HTMLElement, before: () => number) {
    el.addEventListener('dragover', (e) => { if (this.drag) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', (e) => {
      e.preventDefault(); el.classList.remove('drop');
      const d = this.drag, to = before();
      this.drag = undefined;
      if (d) this.change((b) => moveBlock(b, d.n, to));
    });
  }
  /** A handle that drags its line (a heading takes its group along). */
  private grip(el: HTMLElement, line: () => number, head: boolean) {
    const g = document.createElement('span'); g.className = 'cm-figure-grip'; g.draggable = true; g.title = 'Drag to move';
    g.innerHTML = '<svg viewBox="0 0 24 24" width="10" height="14" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
    g.addEventListener('dragstart', (e) => { this.drag = { n: line(), head }; e.dataTransfer?.setData('text/plain', ' '); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; e.dataTransfer?.setDragImage(el, 0, 0); });
    g.addEventListener('dragend', () => { this.drag = undefined; this.body.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); });
    el.prepend(g);
  }
  private head() {
    const el = row('cm-figure-group', this.body);
    const fold = button('cm-figure-fold', 'Fold or unfold', el, '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
    const name = document.createElement('input'); name.className = 'cm-figure-gname'; name.spellcheck = false; name.title = 'Rename the group'; el.append(name);
    const count = document.createElement('span'); count.className = 'cm-figure-gcount'; el.append(count);
    const drop = button('cm-figure-drop', 'Remove the group (its lines stay)', el, '×');
    const h = { el, name, count, n: 0 };
    fold.addEventListener('mousedown', (e) => { e.preventDefault(); const k = name.value; if (this.collapsed.has(k)) this.collapsed.delete(k); else this.collapsed.add(k); if (this.shown) this.arrange(this.shown.all, this.shown.heads); });
    name.addEventListener('change', () => { const n = h.n, v = name.value.trim() || 'Group'; this.change((b) => setLine(b, n, `# ${v}`)); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    drop.addEventListener('mousedown', (e) => { e.preventDefault(); this.change((b) => setLine(b, h.n, '')); });
    this.grip(el, () => h.n, true);
    this.target(el, () => (this.drag?.head ? h.n : h.n + 1)); // (a row dropped on a heading goes first in its group)
    this.heads.push(h);
    return h;
  }

  /** The color choices, opened under `anchor`: the figure's usual colors, a color of your own, or none (the figure picks one). */
  private colors(anchor: HTMLElement, pick: (color: string | null) => void) {
    this.dom.querySelector('.cm-figure-colorpop')?.remove();
    const pop = document.createElement('div'); pop.className = 'cm-figure-colorpop';
    const done = (c: string | null) => { close(); pick(c); };
    for (const c of SERIES) { const b = button('cm-figure-swatch-opt', c, pop); b.style.background = c; b.addEventListener('mousedown', (e) => { e.preventDefault(); done(c); }); }
    const own = document.createElement('input'); own.type = 'color'; own.title = 'Pick another color'; own.className = 'cm-figure-swatch-own'; own.value = '#3e63dd';
    own.addEventListener('change', () => done(own.value)); pop.append(own);
    const auto = button('cm-figure-swatch-auto', 'Let the figure choose', pop, 'Auto'); auto.addEventListener('mousedown', (e) => { e.preventDefault(); done(null); });
    const outside = (e: Event) => { if (!pop.contains(e.target as Node)) close(); };
    const close = () => { pop.remove(); document.removeEventListener('pointerdown', outside, true); };
    this.dom.append(pop);
    // placed by hand just under the button, kept inside the figure (the list scrolls and clips, so the menu sits above it)
    const box = (this.dom.closest('.cm-figure') ?? this.dom).getBoundingClientRect(), a = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.position = 'fixed';
    const left = Math.max(box.left + 6, Math.min(a.right - w, box.right - w - 6)), top = Math.max(box.top + 6, Math.min(a.bottom + 4, box.bottom - h - 6));
    pop.style.left = `${left}px`; pop.style.top = `${top}px`;
    const got = pop.getBoundingClientRect(); // (an ancestor that holds "fixed" boxes inside itself shifts them: correct for it)
    if (Math.abs(got.left - left) > 1) pop.style.left = `${left - (got.left - left)}px`;
    if (Math.abs(got.top - top) > 1) pop.style.top = `${top - (got.top - top)}px`;
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
  }

  /** The row of a slider: its name (click to edit its line), the slider and its value. */
  private showSlider(r: FigureList['rows'][number], d: SliderDef) {
    const key = `${d.name}|${d.lo}|${d.hi}|${d.step}`;
    if (r.shown !== `s:${key}`) {
      r.shown = `s:${key}`;
      const wrap = document.createElement('div'); wrap.className = 'cm-figure-slider';
      const name = document.createElement('span'); name.className = 'cm-figure-slider-name'; name.textContent = d.name; name.title = 'Edit the slider';
      const input = document.createElement('input'); input.type = 'range'; input.min = String(d.lo); input.max = String(d.hi); input.step = d.step > 0 ? String(d.step) : 'any';
      const val = document.createElement('span'); val.className = 'cm-figure-slider-val';
      name.addEventListener('mousedown', (e) => { e.preventDefault(); r.el.classList.add('editing'); r.input.focus(); });
      input.addEventListener('input', () => { fillRange(input); const v = Number(input.value); val.textContent = String(Number(v.toFixed(2))); this.slide(this.sliders.get(r.n)?.name ?? d.name, v); });
      wrap.append(name, input, val);
      r.math.replaceChildren(wrap);
    }
    const input = r.math.querySelector('input')!, val = r.math.querySelector('.cm-figure-slider-val')!;
    if (document.activeElement !== input) { input.value = String(d.value); val.textContent = String(Number(d.value.toFixed(2))); }
    fillRange(input);
  }

  /** The row of a shape: its text with the arguments as little fields (a point's x and y, a circle's center and radius). */
  private showFields(r: FigureList['rows'][number], f: Fields) {
    r.fields = f;
    const key = `f:${f.pre}|${f.args.length}`;
    if (r.shown !== key) {
      r.shown = key;
      const wrap = document.createElement('div'); wrap.className = 'cm-figure-args';
      const word = /(?:^|=)\s*([A-Za-z]\w*)\s*$/.exec(f.pre.trim())?.[1] ?? '', named = /^\s*([A-Za-z][\w']*)\s*=/.exec(f.pre)?.[1];
      const title = document.createElement('span'); title.className = 'cm-figure-title'; title.textContent = named ?? word; // (the row's icon says what kind it is; the word only stands in for a missing name)
      wrap.append(title);
      const layout = layoutOf(word, f.args.length) ?? [['', ...f.args.map(() => '')]]; // (no known layout: the fields alone)
      for (const [label, ...hints] of layout) {
        const group = document.createElement('span'); group.className = 'cm-figure-field';
        if (label) { const l = document.createElement('span'); l.className = 'cm-figure-label'; l.textContent = label; group.append(l); }
        if (hints.length > 1) group.append('(');
        hints.forEach((hint, k) => {
          const a = document.createElement('input'); a.className = 'cm-figure-arg'; a.spellcheck = false; a.autocomplete = 'off';
          a.placeholder = hint; a.title = [label, hint].filter(Boolean).join(': ');
          if (isPointPart(hint)) offerPoints(a, () => this.names, r.el, () => save());
          a.addEventListener('input', () => { size(a); clearTimeout(timer); timer = setTimeout(save, 250); });
          a.addEventListener('blur', () => { if (timer) save(); });
          a.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') a.blur();
            else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && Number.isFinite(Number(a.value)) && a.value.trim()) { // (a number steps)
              e.preventDefault();
              a.value = String(Number((Number(a.value) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 0.1 : 1)).toFixed(6)));
              size(a); clearTimeout(timer); timer = setTimeout(save, 250);
            }
          });
          group.append(k ? ', ' : '', a);
        });
        if (hints.length > 1) group.append(')');
        wrap.append(group);
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const save = () => { clearTimeout(timer); timer = undefined; const n = r.n, line = fromFields(r.fields!, [...wrap.querySelectorAll('input')].map((a) => a.value.trim())); this.change((b) => setLine(b, n, line)); };
      r.math.replaceChildren(wrap);
    }
    const boxes = [...r.math.querySelectorAll('input')];
    boxes.forEach((a, i) => { if (document.activeElement !== a) { a.value = f.args[i]; size(a); } });
    if (this.focusing === (r.input.value)) { this.focusing = undefined; r.el.classList.remove('editing'); this.focusBox = boxes[0]; }
  }

  private make() {
    const el = row('cm-figure-row', this.body);
    this.body.insertBefore(el, this.add.parentElement);
    const dot = button('cm-figure-dot', 'Show or hide', el), input = field(el, (t) => { if (t) { this.focusing = input.value; save(); } }), color = button('cm-figure-color', 'Color', el, '<i></i>'), drop = button('cm-figure-drop', 'Remove', el, '×');
    const math = row('cm-figure-math', el);
    el.insertBefore(math, input);
    const info = row('cm-figure-info', el); // what the object works out to (see figureinfo.ts)
    info.hidden = true;
    const warn = row('cm-figure-warn', el); // what is wrong with the line
    const help = row('cm-figure-help', el); // how the command is written (a note beside the row while it is being edited)
    const r = { el, input, dot, color, math, info, warn, help, n: 0 } as FigureList['rows'][number];
    // The note sits to the right of the list, level with its row, so it never covers the rows or the add box. (It lives in the figure itself: the list clips what is inside it.)
    const place = () => {
      const fig = el.closest<HTMLElement>('.cm-figure');
      if (!fig) return;
      fig.querySelectorAll(':scope > .cm-figure-help').forEach((h) => { if (h !== help) h.remove(); });
      if (help.parentElement !== fig) fig.append(help);
      help.style.left = `${el.closest('.cm-figure-rows')!.getBoundingClientRect().right - fig.getBoundingClientRect().left + 8}px`;
      help.style.top = `${el.getBoundingClientRect().top - fig.getBoundingClientRect().top}px`;
      help.classList.add('on');
    };
    el.addEventListener('focusin', place);
    el.addEventListener('input', place);
    el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget as Node | null)) help.classList.remove('on'); });
    math.addEventListener('mousedown', (e) => { if ((e.target as HTMLElement).closest('input')) return; e.preventDefault(); el.classList.add('editing'); input.focus(); });
    input.addEventListener('blur', () => el.classList.remove('editing'));
    input.addEventListener('input', () => { expandSnippet(input); clearTimeout(r.timer); r.timer = setTimeout(save, 300); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    input.addEventListener('blur', () => { if (r.timer) save(); });
    const save = () => { clearTimeout(r.timer); r.timer = undefined; const v = input.value, n = r.n; this.change((b) => setLine(b, n, v)); };
    color.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); this.colors(color, (c) => this.change((b) => setLine(b, r.n, withColor(b.split('\n')[r.n - 1] ?? '', c)))); });
    dot.addEventListener('mousedown', (e) => { e.preventDefault(); this.change((b) => setLine(b, r.n, toggleHidden(b.split('\n')[r.n - 1] ?? ''))); });
    drop.addEventListener('mousedown', (e) => { e.preventDefault(); clearTimeout(r.timer); r.timer = undefined; this.change((b) => setLine(b, r.n, '')); });
    this.grip(el, () => r.n, false);
    this.target(el, () => r.n);
    this.rows.push(r);
    return r;
  }
}
