import { addDays, parseKey } from './calendar';
import type { Repeat, SubjectEvent } from './model';

/** A date's end time is kept only when it comes after its start; otherwise it is dropped. */
export const endAfterStart = (time: string | null, endTime: string | null | undefined): string | null => (time && endTime && endTime > time ? endTime : null);

/** Which occurrences of a repeating date an edit or delete applies to. */
export type Scope = 'this' | 'following' | 'all';
export type Draft = { title: string; date: string; time: string | null; endTime: string | null; repeat: Repeat | null; description: string; color: string | null };

const days = (a: string, b: string) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86_400_000);
const copy = (e: SubjectEvent): SubjectEvent => JSON.parse(JSON.stringify(e));

function fields(d: Draft): Pick<SubjectEvent, 'title' | 'date' | 'time' | 'repeat'> & { endTime?: string; description?: string; color?: string } {
  return {
    title: d.title, date: d.date, time: d.time,
    ...(endAfterStart(d.time, d.endTime) && { endTime: d.endTime! }),
    ...(d.description.trim() && { description: d.description }),
    ...(d.color && { color: d.color }),
    repeat: d.repeat ? { ...d.repeat, ...(d.repeat.days && { days: [...d.repeat.days] }) } : null
  };
}

/**
 * Applies an edit (a `draft` of the occurrence on `occurrence`) or a delete (`draft` null) to a date, for this
 * occurrence only, this one and all after it, or the whole series. Returns a new list.
 * - this: the occurrence is skipped in the series and, when editing, becomes its own one-off date.
 * - following: the series ends the day before, and an edit starts a new series from the occurrence.
 * - all: the series itself changes (moving the occurrence's day moves the whole series by the same amount).
 */
export function applyScope(events: SubjectEvent[], id: string, scope: Scope, occurrence: string, draft: Draft | null, newId: () => string): SubjectEvent[] {
  const i = events.findIndex((e) => e.id === id);
  if (i < 0) return events;
  const out = events.map(copy);
  const cur = out[i];
  if (!cur.repeat) scope = 'all';
  if (scope === 'following' && occurrence <= cur.date) scope = 'all'; // nothing comes before the first one
  const subjectId = cur.subjectId;

  if (scope === 'all') {
    if (!draft) { out.splice(i, 1); return out; }
    const shift = days(occurrence, draft.date);
    const next: SubjectEvent = { id, subjectId, ...fields(draft), date: addDays(cur.date, shift) };
    if (cur.exdates?.length && next.repeat) next.exdates = cur.exdates.map((d) => addDays(d, shift));
    out[i] = next;
    return out;
  }

  if (scope === 'this') {
    cur.exdates = [...new Set([...(cur.exdates ?? []), occurrence])].sort();
    if (draft) out.splice(i + 1, 0, { id: newId(), subjectId, ...fields({ ...draft, repeat: null }) });
    return out;
  }

  // following
  const later = (cur.exdates ?? []).filter((d) => d >= occurrence);
  const earlier = (cur.exdates ?? []).filter((d) => d < occurrence);
  cur.repeat = { ...cur.repeat!, until: addDays(occurrence, -1) };
  if (earlier.length) cur.exdates = earlier; else delete cur.exdates;
  if (draft) {
    const shift = days(occurrence, draft.date);
    const next: SubjectEvent = { id: newId(), subjectId, ...fields(draft) };
    if (later.length && next.repeat) next.exdates = later.map((d) => addDays(d, shift));
    out.splice(i + 1, 0, next);
  }
  return out;
}
