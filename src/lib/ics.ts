// Reading and writing iCalendar (.ics) files. Pure: text in, plain objects out; the app code decides what to do with them.
// Vega keeps one local timezone, so times are converted to local time on the way in and written as floating local times on the way out.
import { addDays, nextOccurrence, parseKey, ymd, type Repeat, type SubjectEvent, type Task } from './model';

export type IcsEvent = Omit<SubjectEvent, 'id' | 'subjectId' | 'uid'> & { uid: string };
export type IcsTask = { uid: string; title: string; due: string | null; dueTime?: string; done: boolean; description: string; repeat: Repeat | null };
export type IcsParsed = { events: IcsEvent[]; tasks: IcsTask[]; warnings: string[] };

// ---------- Reading ----------

type Line = { name: string; params: Record<string, string>; value: string };
type Stamp = { date: string; time: string | null };

const pad = (n: number) => String(n).padStart(2, '0');
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Splits unfolded text into content lines: NAME;PARAM=x:value. */
function lines(text: string): Line[] {
  const out: Line[] = [];
  for (const raw of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (!raw) continue;
    let quoted = false, colon = -1;
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === '"') quoted = !quoted;
      else if (raw[i] === ':' && !quoted) { colon = i; break; }
    }
    if (colon < 0) continue;
    const [name, ...ps] = raw.slice(0, colon).split(';');
    const params: Record<string, string> = {};
    for (const p of ps) { const eq = p.indexOf('='); if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/"/g, ''); }
    out.push({ name: name.toUpperCase(), params, value: raw.slice(colon + 1) });
  }
  return out;
}

const unescape = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

/** Milliseconds a timezone is ahead of UTC at the given instant. */
function zoneOffset(ms: number, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(new Date(ms)).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

const local = (d: Date): Stamp => ({ date: ymd(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });

/** A DATE or DATE-TIME value as a local day and time (time is null for a whole day), or null if unreadable. */
function stamp(value: string, tz?: string): Stamp | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (m[4] === undefined) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: null };
  const wall = Date.UTC(y, mo - 1, d, +m[4], +m[5], +(m[6] ?? 0));
  if (m[7]) return local(new Date(wall));
  if (tz) {
    try {
      let inst = wall - zoneOffset(wall, tz);
      inst = wall - zoneOffset(inst, tz);
      return local(new Date(inst));
    } catch { /* unknown timezone name: treat as local */ }
  }
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}

/** A simple duration (P1D, PT1H30M) in minutes, or null. */
function minutes(v: string): number | null {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(v);
  return m ? (+(m[1] ?? 0) * 7 + +(m[2] ?? 0)) * 1440 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0) : null;
}

type Rule = { repeat: Repeat | null; ok: boolean };

/** Turns an RRULE into one of Vega's repeat rules; `ok` is false when it says more than Vega can hold. */
function rule(value: string, start: Stamp, tz?: string): Rule {
  const p: Record<string, string> = {};
  for (const part of value.split(';')) { const eq = part.indexOf('='); if (eq > 0) p[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1); }
  const none: Rule = { repeat: null, ok: false };
  const every = p.INTERVAL ? +p.INTERVAL : 1;
  if (!Number.isInteger(every) || every < 1 || every > 99 || p.BYSETPOS || p.BYWEEKNO || p.BYYEARDAY || p.BYHOUR || p.BYMINUTE) return none;
  const byDay = p.BYDAY ? p.BYDAY.split(',') : null;
  const weekdays = byDay && byDay.every((d) => DAYS.includes(d)) ? [...new Set(byDay.map((d) => DAYS.indexOf(d)))].sort() : null;
  if (byDay && !weekdays && p.FREQ !== 'MONTHLY') return none; // "second Tuesday" and the like
  if (byDay && p.FREQ === 'MONTHLY') return none;
  const monthDays = p.BYMONTHDAY ? p.BYMONTHDAY.split(',').map(Number) : null;
  if (monthDays && !monthDays.every((n) => Number.isInteger(n) && n >= 1 && n <= 31)) return none;
  let r: Repeat;
  switch (p.FREQ) {
    case 'DAILY':
      if (weekdays) { if (every !== 1) return none; r = { unit: 'week', every: 1, days: weekdays }; } else r = { unit: 'day', every };
      break;
    case 'WEEKLY': r = { unit: 'week', every, days: weekdays ?? [parseKey(start.date).getDay()] }; break;
    case 'MONTHLY': r = { unit: 'month', every, ...(monthDays && { days: [...new Set(monthDays)].sort((a, b) => a - b) }) }; break;
    case 'YEARLY': {
      if (p.BYMONTH?.includes(',') || monthDays?.length! > 1 || weekdays) return none;
      r = { unit: 'year', every, ...(p.BYMONTH && { month: +p.BYMONTH - 1 }), ...(monthDays && { day: monthDays[0] }) };
      break;
    }
    default: return none;
  }
  if (p.UNTIL) {
    const u = stamp(p.UNTIL, tz);
    if (!u) return none;
    r.until = u.date;
  } else if (p.COUNT) {
    const n = +p.COUNT;
    if (!Number.isInteger(n) || n < 1) return none;
    let d = start.date;
    for (let i = 1; i < Math.min(n, 1000); i++) d = nextOccurrence(r, d, d);
    if (n > 1) r.until = d;
  }
  return { repeat: r, ok: true };
}

/** Reads an .ics file's events and to-dos. Anything it had to simplify or skip is described in `warnings`. */
export function parseIcs(text: string): IcsParsed {
  const events: IcsEvent[] = [], tasks: IcsTask[] = [];
  let simplified = 0, spanning = 0, edited = 0, unreadable = 0;
  let kind: 'VEVENT' | 'VTODO' | null = null, skip = 0, props: Line[] = [];

  const first = (n: string) => props.find((l) => l.name === n);
  const when = (l?: Line) => (l ? stamp(l.value, l.params.TZID) : null);

  function finish() {
    const isEvent = kind === 'VEVENT';
    const title = unescape(first('SUMMARY')?.value ?? '').trim() || 'Untitled';
    const description = unescape(first('DESCRIPTION')?.value ?? '').trim();
    if (first('RECURRENCE-ID')) { edited++; return; }
    const startLine = isEvent ? first('DTSTART') : first('DUE') ?? first('DTSTART');
    const start = when(startLine);
    if (!start && isEvent) { unreadable++; return; }
    let repeat: Repeat | null = null, exdates: string[] = [];
    const rr = first('RRULE');
    if (rr && start) {
      const r = rule(rr.value, start, startLine?.params.TZID);
      repeat = r.repeat;
      if (!r.ok) simplified++;
      if (repeat) exdates = props.filter((l) => l.name === 'EXDATE').flatMap((l) => l.value.split(',').map((v) => stamp(v, l.params.TZID)?.date ?? '')).filter(Boolean);
    }
    const uid = first('UID')?.value.trim() || `${title}|${start?.date ?? ''}|${start?.time ?? ''}`;
    if (!isEvent) {
      const status = first('STATUS')?.value.toUpperCase();
      const done = status === 'COMPLETED' || !!first('COMPLETED') || first('PERCENT-COMPLETE')?.value === '100';
      tasks.push({ uid, title, due: start?.date ?? null, ...(start?.time && { dueTime: start.time }), done, description, repeat });
      return;
    }
    let endTime: string | null = null;
    if (start!.time) {
      const end = when(first('DTEND'));
      const len = first('DURATION') ? minutes(first('DURATION')!.value) : null;
      const e = end ?? (len ? local(new Date(parseKey(start!.date).getTime() + (+start!.time.slice(0, 2) * 60 + +start!.time.slice(3) + len) * 60000)) : null);
      if (e?.time && e.date === start!.date && e.time > start!.time) endTime = e.time;
      else if (e && e.date !== start!.date) spanning++;
    } else {
      const end = when(first('DTEND'));
      if (end && end.date > addDays(start!.date, 1)) spanning++;
    }
    events.push({ uid, title, date: start!.date, time: start!.time, ...(endTime && { endTime }), repeat,
      ...(exdates.length && repeat && { exdates }), ...(description && { description }) });
  }

  for (const l of lines(text)) {
    if (l.name === 'BEGIN') {
      if (kind && l.value.toUpperCase() !== kind) skip++; // an alarm or other part inside an event
      else if (!kind && (l.value.toUpperCase() === 'VEVENT' || l.value.toUpperCase() === 'VTODO')) { kind = l.value.toUpperCase() === 'VEVENT' ? 'VEVENT' : 'VTODO'; props = []; }
    } else if (l.name === 'END') {
      if (skip) skip--;
      else if (kind && l.value.toUpperCase() === kind) { finish(); kind = null; }
    } else if (kind && !skip) props.push(l);
  }

  const warnings: string[] = [];
  const note = (n: number, what: string) => n && warnings.push(`${n} ${what}`);
  note(simplified, "repeating dates use a pattern Vega can't hold, so only their first date was kept");
  note(spanning, 'dates span several days and were kept on their first day');
  note(edited, 'edited single occurrences of repeating dates were skipped');
  note(unreadable, 'items had no readable start and were skipped');
  return { events, tasks, warnings };
}

/** Drops what is already in the workspace (matched by UID) and what repeats inside the file, so re-importing never doubles anything. */
export function planImport(p: IcsParsed, have: Set<string>) {
  const seen = new Set(have);
  const fresh = <T extends { uid: string }>(xs: T[]) => xs.filter((x) => !seen.has(x.uid) && seen.add(x.uid));
  const events = fresh(p.events), tasks = fresh(p.tasks);
  return { events, tasks, skipped: p.events.length + p.tasks.length - events.length - tasks.length };
}

// ---------- Writing ----------

const esc = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const day = (key: string) => key.replace(/-/g, '');
const stampOf = (date: string, time: string | null) => (time ? `${day(date)}T${time.replace(':', '')}00` : day(date));

/** Folds a line to 75 bytes, never splitting a character. */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

function rrule(r: Repeat, startKey: string, timed: boolean): string {
  const parts: string[] = [];
  const start = parseKey(startKey);
  switch (r.unit) {
    case 'day': parts.push('FREQ=DAILY'); break;
    case 'week': parts.push('FREQ=WEEKLY'); parts.push(`BYDAY=${(r.days?.length ? r.days : [start.getDay()]).map((d) => DAYS[d]).join(',')}`); break;
    case 'month': parts.push('FREQ=MONTHLY'); parts.push(`BYMONTHDAY=${(r.days?.length ? r.days : [start.getDate()]).join(',')}`); break;
    case 'year': parts.push('FREQ=YEARLY'); parts.push(`BYMONTH=${(r.month ?? start.getMonth()) + 1}`); parts.push(`BYMONTHDAY=${r.day ?? start.getDate()}`); break;
  }
  if (r.every > 1) parts.splice(1, 0, `INTERVAL=${r.every}`);
  if (r.until) parts.push(`UNTIL=${day(r.until)}${timed ? 'T235959' : ''}`);
  return parts.join(';');
}

/** Builds an .ics file. Tasks without a due date are left out. */
export function toIcs(events: SubjectEvent[], tasks: Task[], subjectName: (id: string | null) => string | undefined, now = new Date()): string {
  const out: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vega//Calendar//EN', 'CALSCALE:GREGORIAN'];
  const dtstamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const common = (uid: string, title: string, description: string | undefined, subject: string | undefined) => {
    out.push(`UID:${uid}`, `DTSTAMP:${dtstamp}`, `SUMMARY:${esc(title)}`);
    if (description?.trim()) out.push(`DESCRIPTION:${esc(description)}`);
    if (subject) out.push(`CATEGORIES:${esc(subject)}`);
  };
  const dated = (name: string, date: string, time: string | null) => (time ? `${name}:${stampOf(date, time)}` : `${name};VALUE=DATE:${day(date)}`);

  for (const e of events) {
    out.push('BEGIN:VEVENT');
    common(e.uid ?? `${e.id}@vega`, e.title, e.description, subjectName(e.subjectId));
    out.push(dated('DTSTART', e.date, e.time));
    if (e.time) {
      const end = e.endTime ?? (() => { const m = +e.time!.slice(0, 2) * 60 + +e.time!.slice(3) + 60; return m >= 1440 ? '23:59' : `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; })();
      out.push(`DTEND:${stampOf(e.date, end)}`);
    } else out.push(`DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`);
    if (e.repeat) {
      out.push(`RRULE:${rrule(e.repeat, e.date, !!e.time)}`);
      for (const x of e.exdates ?? []) out.push(dated('EXDATE', x, e.time));
    }
    out.push('END:VEVENT');
  }
  for (const t of tasks) {
    if (!t.due) continue;
    out.push('BEGIN:VTODO');
    common(t.uid ?? `${t.id}@vega`, t.title, t.description, subjectName(t.subjectId));
    out.push(dated('DUE', t.due, t.dueTime ?? null), `STATUS:${t.done ? 'COMPLETED' : 'NEEDS-ACTION'}`);
    if (t.repeat) out.push(`RRULE:${rrule(t.repeat, t.due, !!t.dueTime)}`);
    out.push('END:VTODO');
  }
  out.push('END:VCALENDAR');
  return out.map(fold).join('\r\n') + '\r\n';
}
