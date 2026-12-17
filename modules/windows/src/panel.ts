import type { Host } from '../../../src/lib/modules/host';
import { KINDS, kind } from './catalog';
import type { Desk } from './desk';

/** The module's part of Settings → Modules: add and remove widgets, and every setting of each (made from the catalog). */
export function mountPanel(host: Host, desk: Desk) {
  return (root: HTMLElement) => {
    const draw = () => {
      root.replaceChildren();
      const text = (parent: HTMLElement, tag: keyof HTMLElementTagNameMap, cls: string, t: string) => Object.assign(host.el(tag, cls, parent), { textContent: t });
      text(root, 'p', 'muted set-note', 'Widgets sit behind your other windows. While any is shown, closing Vega keeps it running in the system tray.');
      const add = host.el('div', 'set-actions', root);
      // One button for each kind: Add while it is not on the desktop, Remove once it is.
      for (const k of KINDS) {
        const here = desk.layout.items.filter((i) => i.kind === k.id);
        const b = host.el('button', '', add);
        b.textContent = `${here.length ? 'Remove' : 'Add'} ${k.name.toLowerCase()} widget`;
        b.onclick = () => (here.length ? desk.remove(here[here.length - 1].id) : desk.add(k.id));
      }
      for (const item of desk.layout.items) {
        const k = kind(item.kind)!;
        const box = host.el('details', 'set-note', root) as HTMLDetailsElement;
        box.open = true;
        text(box, 'summary', '', k.name);
        const pinRow = host.el('label', 'lrow', box);
        pinRow.append('Pinned (cannot be moved) ');
        const pc = Object.assign(host.el('input', '', pinRow) as HTMLInputElement, { type: 'checkbox', checked: item.pinned });
        pc.onchange = () => desk.pin(item.id, pc.checked);
        for (const o of k.options) {
          const label = host.el('label', 'lrow', box);
          label.append(o.label + ' ');
          const v = item.options[o.key];
          if (o.type === 'switch') {
            const c = Object.assign(host.el('input', '', label) as HTMLInputElement, { type: 'checkbox', checked: v === true });
            c.onchange = () => desk.set(item.id, o.key, c.checked);
          } else if (o.type === 'range') {
            const r = Object.assign(host.el('input', '', label) as HTMLInputElement, { type: 'range', min: String(o.min), max: String(o.max), step: String(o.step), value: String(v) });
            const out = text(label, 'span', 'muted', `${v}${o.unit ?? ''}`);
            r.oninput = () => (out.textContent = `${r.value}${o.unit ?? ''}`);
            r.onchange = () => desk.set(item.id, o.key, Number(r.value));
          } else {
            const s = host.el('select', '', label) as HTMLSelectElement;
            for (const [val, name] of o.choices) s.append(Object.assign(new Option(name, val), { selected: val === v }));
            s.onchange = () => desk.set(item.id, o.key, s.value);
          }
        }
      }
      if (desk.error) text(root, 'p', 'set-note', desk.error);
    };
    desk.onChange = draw;
    draw();
    return () => { desk.onChange = () => {}; };
  };
}
