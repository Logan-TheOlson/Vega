import type { Host } from '../../../src/lib/modules/host';
import { DATES_WINDOW_DAYS } from '../../../src/lib/snapshot';
import type { Inir } from './inir';

/** The module's part of Settings → Modules: install or remove the widgets in iNiR, and how far ahead the dates reach. */
export function mountPanel(host: Host, inir: Inir) {
  return (root: HTMLElement) => {
    const draw = () => {
      root.replaceChildren();
      const p = (text: string, cls = 'muted set-note') => Object.assign(host.el('p', cls, root), { textContent: text });
      p('Sharing your open tasks and next dates with iNiR while this module is on. Switch it off to stop and delete what was shared.');
      if (!inir.status.found) p('iNiR was not found on this computer (no ~/.config/inir folder).');
      const row = host.el('div', 'set-actions', root);
      const button = (label: string, disabled: boolean, go: () => void) => {
        const b = Object.assign(host.el('button', '', row), { textContent: label, disabled });
        b.onclick = go;
      };
      // Once the widgets are in iNiR, Remove takes the place of Install (Update stays beside it).
      if (inir.status.installed) {
        button('Remove widgets', false, () => void inir.remove());
        button('Update widgets', !inir.status.found, () => void inir.install());
      } else button('Install widgets', !inir.status.found, () => void inir.install());
      const label = host.el('label', 'lrow', root);
      label.append('Dates shown: the next ');
      const select = host.el('select', '', label) as HTMLSelectElement;
      for (const d of DATES_WINDOW_DAYS) select.append(Object.assign(new Option(`${d} days`, String(d)), { selected: d === inir.days }));
      select.onchange = () => inir.setDays(Number(select.value));
      if (inir.error) p(inir.error, 'set-note');
    };
    inir.onChange = draw;
    draw();
    return () => { inir.onChange = () => {}; };
  };
}
