/**
 * The kinds of widget and what can be set on each. One list drives the settings form, the defaults and the check of saved
 * values, so a new setting is one line here.
 */
export type Option =
  | { key: string; label: string; type: 'range'; default: number; min: number; max: number; step: number; unit?: string }
  | { key: string; label: string; type: 'switch'; default: boolean }
  | { key: string; label: string; type: 'choice'; default: string; choices: [value: string, label: string][] };

export type Values = Record<string, number | boolean | string>;
export type KindId = 'tasks' | 'dates' | 'day';
export type Kind = { id: KindId; name: string; options: Option[] };

const range = (key: string, label: string, def: number, min: number, max: number, step = 1, unit = ''): Option => ({ key, label, type: 'range', default: def, min, max, step, unit });
const sw = (key: string, label: string, def = true): Option => ({ key, label, type: 'switch', default: def });

/** What every kind has: its room and its look. */
const COMMON: Option[] = [
  { key: 'size', label: 'Size', type: 'choice', default: 'medium', choices: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']] },
  range('scale', 'Scale', 100, 70, 160, 5, ' %'),
  range('fontScale', 'Text size', 100, 70, 160, 5, ' %'),
  { key: 'colorMode', label: 'Colors', type: 'choice', default: 'theme', choices: [['theme', 'Vega theme'], ['auto', 'Follow Windows'], ['dark', 'Dark'], ['light', 'Light']] },
  range('plate', 'Background', 60, 0, 100, 5, ' %'),
  range('radius', 'Corner radius', 16, 0, 40, 1, ' px'),
  range('border', 'Border', 1, 0, 4, 1, ' px')
];

export const KINDS: Kind[] = [
  { id: 'tasks', name: 'Tasks', options: [range('maxItems', 'Tasks shown', 6, 3, 12), range('undo', 'Undo time', 4, 0, 10, 1, ' s'), sw('header', 'Show title'), sw('openButton', 'Show Open Vega button'), sw('dot', 'Show subject color'), sw('details', 'Show project and due day'), ...COMMON] },
  { id: 'dates', name: 'Dates', options: [{ key: 'days', label: 'Look ahead', type: 'choice', default: '14', choices: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']] }, range('maxItems', 'Dates shown', 6, 3, 12), sw('header', 'Show title'), sw('openButton', 'Show Open Vega button'), sw('dot', 'Show subject color'), sw('details', 'Show subject and time'), ...COMMON] },
  { id: 'day', name: 'Day', options: [range('maxItems', 'Items shown', 5, 3, 10), sw('header', 'Show title'), sw('openButton', 'Show Open Vega button'), sw('dot', 'Show subject color'), ...COMMON] }
];

export const kind = (id: string) => KINDS.find((k) => k.id === id);

/** Every option of the kind with a valid value: what was saved if it still fits, else the default. Unknown keys are dropped. */
export function values(k: Kind, raw: unknown): Values {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Values = {};
  for (const o of k.options) {
    const v = src[o.key];
    if (o.type === 'range') out[o.key] = typeof v === 'number' && Number.isFinite(v) ? Math.min(o.max, Math.max(o.min, Math.round(v / o.step) * o.step)) : o.default;
    else if (o.type === 'switch') out[o.key] = typeof v === 'boolean' ? v : o.default;
    else out[o.key] = o.choices.some(([c]) => c === v) ? (v as string) : o.default;
  }
  return out;
}
