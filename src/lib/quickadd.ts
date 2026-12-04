import { firstOccurrence, formatDue, formatTime, ymd, type Repeat } from './model';

/** `project` is only ever picked by hand, never guessed from the text. */
export type QuickKind = 'task' | 'project' | 'date' | 'link' | 'note';

export type QuickParse = {
  /** What the text looks like. The user can still pick another kind before adding. */
  kind: QuickKind;
  title: string;
  /** yyyy-mm-dd, when the text mentions one ("tomorrow", "Dec 10", "fri"). */
  date: string | null;
  /** HH:MM, when the text mentions one ("9:30", "3pm"). */
  time: string | null;
  repeat: Repeat | null;
  /** The address, for links. */
  url: string | null;
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// Whole words only, so "Monitor" is not Monday and "Market" is not March.
const WD = '(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday|s)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)';
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

/** A title that starts like this is a dated event (an exam, a class), not something to do. */
const EVENT_START = /^(?:exam|midterm|final|quiz|test|lecture|lab|class|seminar|office hours|meeting|presentation|discussion|review session)\b/i;

const parseKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (key: string, n: number) => { const d = parseKey(key); d.setDate(d.getDate() + n); return ymd(d); };
const wdIndex = (word: string) => WEEKDAYS.indexOf(word.slice(0, 3).toLowerCase());
const monIndex = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase());
const validDay = (y: number, m: number, d: number) => { const t = new Date(y, m, d); return t.getFullYear() === y && t.getMonth() === m && t.getDate() === d; };

/** A month and day with no year: this year, or next year if it has already gone by. */
function monthDay(m: number, d: number, today: string): string | null {
  const y = parseKey(today).getFullYear();
  if (!validDay(y, m, d)) return null;
  const key = ymd(new Date(y, m, d));
  return key < today ? (validDay(y + 1, m, d) ? ymd(new Date(y + 1, m, d)) : null) : key;
}

/** Removes the first match of `re` from `text` and returns what it captured. */
function take(text: string, re: RegExp): { rest: string; m: RegExpMatchArray | null } {
  const m = text.match(re);
  return m && m.index !== undefined ? { rest: (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)), m } : { rest: text, m: null };
}

const looksLikeAddress = (token: string) =>
  /^(https?:\/\/|mailto:)\S+$/i.test(token) || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(token);

/** Reads what the user typed into the add bar. Returns null for empty input. */
export function parseQuickAdd(input: string, today: string): QuickParse | null {
  const text = input.trim();
  if (!text) return null;
  const blank = { date: null, time: null, repeat: null, url: null } as const;

  // A pasted address is a link. With words around it, "Course page https://…" names the link.
  const url = text.split(/\s+/).find((t) => /^(https?:\/\/|mailto:)\S+$/i.test(t));
  if (url) return { kind: 'link', title: text.replace(url, '').replace(/\s+/g, ' ').trim(), ...blank, url };
  if (!/\s/.test(text) && looksLikeAddress(text)) return { kind: 'link', title: '', ...blank, url: text };

  const note = text.match(/^(?:note|n)\s*:\s*(.*)$/i);
  if (note) return { kind: 'note', title: note[1].trim(), ...blank };

  let rest = ` ${text} `;
  let repeat: Repeat | null = null;
  let time: string | null = null;
  let date: string | null = null;

  // "every mon wed", "every weekday", "daily", "every 2 weeks"
  let r = take(rest, new RegExp(`\\bevery\\s+((?:${WD}\\b[\\s,&]*(?:and\\b\\s*)?)+)`, 'i'));
  if (r.m) {
    const days = [...new Set([...r.m[1].matchAll(new RegExp(WD, 'gi'))].map((x) => wdIndex(x[0])))].filter((i) => i >= 0).sort((a, b) => a - b);
    if (days.length) { repeat = { unit: 'week', every: 1, days }; rest = r.rest; }
  }
  if (!repeat) {
    r = take(rest, /\bevery\s+weekdays?\b/i);
    if (r.m) { repeat = { unit: 'week', every: 1, days: [1, 2, 3, 4, 5] }; rest = r.rest; }
  }
  // "every day", "daily", "every 3 days", "every 2 weeks", "weekly", "every month", "monthly"
  let interval: { unit: 'week' | 'month' | 'day'; every: number } | null = null;
  if (!repeat) {
    r = take(rest, /\b(?:every\s+(?:(\d{1,2})\s+)?(day|week|month)s?|(daily|weekly|monthly))\b/i);
    if (r.m) {
      const word = (r.m[2] ?? r.m[3]).toLowerCase();
      const unit = word.startsWith('da') ? 'day' : word.startsWith('we') ? 'week' : 'month'; // day/daily, week/weekly, month/monthly
      interval = { unit, every: Math.max(1, Number(r.m[1] ?? 1)) };
      rest = r.rest;
    }
  }

  // Time: "3pm", "3:30 pm", "15:00", "9:30"
  r = take(rest, /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (r.m) {
    let h = Number(r.m[1]) % 12;
    if (r.m[3].toLowerCase() === 'pm') h += 12;
    time = `${String(h).padStart(2, '0')}:${r.m[2] ?? '00'}`;
    rest = r.rest;
  } else {
    r = take(rest, /\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (r.m) { time = `${r.m[1].padStart(2, '0')}:${r.m[2]}`; rest = r.rest; }
  }

  // Date, most specific forms first.
  const tries: [RegExp, (m: RegExpMatchArray) => string | null][] = [
    [/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, (m) => (validDay(+m[1], +m[2] - 1, +m[3]) ? ymd(new Date(+m[1], +m[2] - 1, +m[3])) : null)],
    [/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
      if (m[3]) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return validDay(y, +m[1] - 1, +m[2]) ? ymd(new Date(y, +m[1] - 1, +m[2])) : null; }
      return monthDay(+m[1] - 1, +m[2], today);
    }],
    [new RegExp(`\\b(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (m) => monthDay(monIndex(m[1]), +m[2], today)],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON})\\b`, 'i'), (m) => monthDay(monIndex(m[2]), +m[1], today)],
    [/\b(?:today|tonight)\b/i, () => today],
    [/\b(?:tomorrow|tmrw|tmr)\b/i, () => addDays(today, 1)],
    [new RegExp(`\\b(?:next\\s+)?(${WD})\\b`, 'i'), (m) => {
      const target = wdIndex(m[1]);
      if (target < 0) return null;
      const diff = ((target - parseKey(today).getDay() + 6) % 7) + 1; // the next one, never today
      return addDays(today, diff);
    }]
  ];
  for (const [re, build] of tries) {
    const hit = take(rest, re);
    if (!hit.m) continue;
    const value = build(hit.m);
    if (value) { date = value; rest = hit.rest; break; }
  }

  if (interval) {
    const d = parseKey(date ?? today);
    repeat = interval.unit === 'day' ? { unit: 'day', every: interval.every }
      : interval.unit === 'week' ? { unit: 'week', every: interval.every, days: [d.getDay()] }
      : { unit: 'month', every: interval.every, days: [d.getDate()] };
  }
  if (repeat && !date) date = firstOccurrence(repeat, today);

  // Words that only introduced the date or time.
  let title = rest
    .replace(/\b(?:on|at|by|due|for|this)\s*$/i, ' ')
    .replace(/\s+(?:on|at|by|due|this)\s+(?=\s|$)/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, '');
  title = title.replace(/\s+(?:on|at|by|due)$/i, '').trim();
  if (!title) title = text;

  const dated = EVENT_START.test(title) && (date !== null || repeat !== null);
  const kind: QuickKind = (time !== null && (date !== null || repeat !== null)) || dated ? 'date' : 'task';
  return { kind, title, date, time, repeat, url: null };
}

/** A short description of what will be created, for the preview under the add bar. */
export function describeQuick(p: QuickParse, kind: QuickKind, today: string): string {
  const day = p.date ? formatDue(p.date, parseKey(today)) : null;
  const when = [day, p.time ? formatTime(p.time) : null].filter(Boolean).join(', ');
  switch (kind) {
    case 'task': return p.date ? `Task, due ${day}` : 'Task, no due date';
    case 'project': return p.date ? `Project, due ${day}` : 'Project, no deadline yet';
    case 'date': return `Date, ${when || 'today'}`;
    case 'link': return p.url ? `Link to ${p.url.replace(/^(https?:\/\/|mailto:)/i, '').replace(/\/$/, '')}` : 'Link';
    case 'note': return 'Note';
  }
}
