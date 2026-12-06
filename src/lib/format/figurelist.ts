import { appendLine, rowsOf, setRow as setLine, toggleHidden } from '../figuretools';
import type { Problem } from '../figure';

/**
 * The list beside a figure (a Desmos-style panel): one editable row for each command, with its colour, a hide/show toggle
 * and a remove button, and an empty row at the bottom to add one. It only shows and edits lines of the figure's text; what
 * a change means for the text is the owner's to say (`change`).
 */
export type TextChange = (change: (body: string) => string) => void;

const row = (cls: string, parent: HTMLElement) => { const e = document.createElement('div'); e.className = cls; parent.append(e); return e; };
const button = (cls: string, title: string, parent: HTMLElement, html = '') => {
  const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = html; parent.append(b); return b;
};
const field = (parent: HTMLElement) => { const i = document.createElement('input'); i.className = 'cm-figure-row-text'; i.spellcheck = false; i.autocomplete = 'off'; parent.append(i); return i; };

export class FigureList {
  readonly dom = document.createElement('div');
  private rows: { el: HTMLElement; input: HTMLInputElement; dot: HTMLButtonElement; n: number; timer?: ReturnType<typeof setTimeout> }[] = [];
  private add: HTMLInputElement;

  constructor(private change: TextChange) {
    this.dom.className = 'cm-figure-side';
    this.dom.addEventListener('keydown', (e) => e.stopPropagation()); // (typing here is not typing in the note)
    this.add = field(row('cm-figure-row cm-figure-row-add', this.dom));
    this.add.placeholder = 'add: f(x) = sin(x), A = (1, 2), Circle(A, B)';
    const commit = () => { const v = this.add.value.trim(); if (v) { this.add.value = ''; this.change((b) => appendLine(b, v)); } };
    this.add.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
    this.add.addEventListener('blur', commit);
  }

  /** Shows the figure's current lines; a row being typed in keeps what is typed. */
  update(body: string, colours: Map<number, string>, problems: Problem[]) {
    const lines = body.split('\n'), items = rowsOf(body);
    while (this.rows.length > items.length) { const r = this.rows.pop()!; clearTimeout(r.timer); r.el.remove(); }
    items.forEach(({ n, text }, i) => {
      const r = this.rows[i] ?? this.make();
      r.n = n;
      if (document.activeElement !== r.input) r.input.value = text;
      const hidden = /\{[^{}]*\bhidden\b[^{}]*\}\s*$/.test(lines[n - 1]), bad = problems.find((p) => p.n === n);
      r.dot.style.setProperty('--c', colours.get(n) ?? 'var(--muted)');
      r.dot.classList.toggle('off', hidden);
      r.el.classList.toggle('bad', !!bad);
      r.el.title = bad ? bad.message : '';
    });
  }

  private make() {
    const el = row('cm-figure-row', this.dom);
    this.dom.insertBefore(el, this.add.parentElement);
    const dot = button('cm-figure-dot', 'Show or hide', el), input = field(el), drop = button('cm-figure-drop', 'Remove', el, '×');
    const r = { el, input, dot, n: 0 } as FigureList['rows'][number];
    input.addEventListener('input', () => { clearTimeout(r.timer); r.timer = setTimeout(save, 300); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    input.addEventListener('blur', () => { if (r.timer) save(); });
    const save = () => { clearTimeout(r.timer); r.timer = undefined; const v = input.value, n = r.n; this.change((b) => setLine(b, n, v)); };
    dot.addEventListener('mousedown', (e) => { e.preventDefault(); this.change((b) => setLine(b, r.n, toggleHidden(b.split('\n')[r.n - 1] ?? ''))); });
    drop.addEventListener('mousedown', (e) => { e.preventDefault(); clearTimeout(r.timer); r.timer = undefined; this.change((b) => setLine(b, r.n, '')); });
    this.rows.push(r);
    return r;
  }
}
