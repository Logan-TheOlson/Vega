import { describe, expect, it } from 'vitest';
import { CURRENT_VERSION, dateOccurrences, formatSize, formatTime, nextDateOccurrence, firstOccurrence, formatDue, nextOccurrence, normRepeat, parseData, repeatLabel, ymd, type Repeat, type SubjectDate } from './model';

describe('parseData', () => {
  it('returns empty data for a first run', () => {
    expect(parseData('')).toEqual({ version: CURRENT_VERSION, subjects: [], tasks: [], notes: [], folders: [], events: [], attachments: [] });
  });
  it('migrates unversioned files', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1 };
    const d = parseData(JSON.stringify({ tasks: [t] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.tasks).toEqual([{ ...t, subjectId: null, description: '', repeat: null }]);
    expect(d.notes).toEqual([]);
  });
  it('migrates v1 files by adding subjects', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1 };
    const d = parseData(JSON.stringify({ version: 1, tasks: [t], notes: [] }));
    expect(d.subjects).toEqual([]);
    expect(d.tasks[0].subjectId).toBeNull();
  });
  it('clears task references to missing subjects', () => {
    const subj = { id: 's1', name: 'Physics', color: '#fff', created: 1 };
    const mk = (id: string, subjectId: string) => ({ id, title: id, due: null, done: false, created: 1, subjectId, description: '', repeat: null });
    const d = parseData(JSON.stringify({ version: 5, subjects: [subj], tasks: [mk('a', 's1'), mk('b', 'gone')], notes: [] }));
    expect(d.tasks.map((t) => t.subjectId)).toEqual(['s1', null]);
  });
  it('migrates v2 files by adding task descriptions', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1, subjectId: null };
    const d = parseData(JSON.stringify({ version: 2, subjects: [], tasks: [t], notes: [] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.tasks[0].description).toBe('');
  });
  it('rejects data from a newer version', () => {
    expect(() => parseData(JSON.stringify({ version: CURRENT_VERSION + 1 }))).toThrow(/newer/);
  });
  it('rejects corrupt json', () => {
    expect(() => parseData('{nope')).toThrow();
    expect(() => parseData('42')).toThrow();
  });
});

describe('ymd', () => {
  it('pads month and day in local time', () => {
    expect(ymd(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('formatDue', () => {
  const now = new Date(2026, 10, 20); // Friday, Nov 20 2026
  const f = (due: string) => formatDue(due, now, 'en-US');
  it('uses Today and Tomorrow with the date', () => {
    expect(f('2026-11-20')).toBe('Today, Nov 20');
    expect(f('2026-11-21')).toBe('Tomorrow, Nov 21');
  });
  it('uses the day name and date within the next week', () => {
    expect(f('2026-11-22')).toBe('Sunday, Nov 22');
    expect(f('2026-11-26')).toBe('Thursday, Nov 26');
  });
  it('uses the plain date from a week away and for past dates', () => {
    expect(f('2026-11-27')).toBe('Nov 27');
    expect(f('2026-11-18')).toBe('Nov 18');
  });
  it('only shows the year when it is not the current year', () => {
    expect(f('2027-01-05')).toBe('Jan 5, 2027');
    expect(f('2025-12-31')).toBe('Dec 31, 2025');
    expect(f('2026-12-31')).toBe('Dec 31');
  });
  it('shows the day name across a year boundary', () => {
    expect(formatDue('2027-01-02', new Date(2026, 11, 30), 'en-US')).toBe('Saturday, Jan 2');
  });
});

describe('repeat rules', () => {
  const W = (...days: number[]): Repeat => ({ unit: 'week', every: 1, days });
  // 2026-11-20 is a Friday.
  it('weekly: next matching weekday after the due date', () => {
    expect(nextOccurrence(W(1, 3), '2026-11-30', '2026-11-20')).toBe('2026-12-02'); // Mon -> Wed
    expect(nextOccurrence(W(5), '2026-11-27', '2026-11-20')).toBe('2026-12-04');
    expect(nextOccurrence(W(0, 1, 2, 3, 4, 5, 6), '2026-11-25', '2026-11-20')).toBe('2026-11-26');
  });
  it('never schedules in the past when completed late', () => {
    expect(nextOccurrence(W(5), '2026-11-06', '2026-11-20')).toBe('2026-11-27');
    expect(nextOccurrence(W(1), null, '2026-11-20')).toBe('2026-11-23');
    expect(nextOccurrence({ unit: 'day', every: 3 }, '2026-11-01', '2026-11-20')).toBe('2026-11-22'); // keeps the 3-day rhythm
    expect(nextOccurrence({ unit: 'month', every: 1, days: [5] }, '2026-08-05', '2026-11-20')).toBe('2026-12-05');
  });
  it('daily and every-N-days', () => {
    expect(nextOccurrence({ unit: 'day', every: 1 }, '2026-11-20', '2026-11-20')).toBe('2026-11-21');
    expect(nextOccurrence({ unit: 'day', every: 3 }, '2026-11-25', '2026-11-20')).toBe('2026-11-28');
  });
  it('every other week stays on the same alternating weeks', () => {
    const r: Repeat = { unit: 'week', every: 2, days: [5] };
    expect(nextOccurrence(r, '2026-11-20', '2026-11-20')).toBe('2026-12-04');
    expect(nextOccurrence(r, '2026-12-04', '2026-11-20')).toBe('2026-12-18');
    const mwf: Repeat = { unit: 'week', every: 2, days: [1, 5] };
    expect(nextOccurrence(mwf, '2026-11-23', '2026-11-20')).toBe('2026-11-27'); // Mon -> Fri of the same week
    expect(nextOccurrence(mwf, '2026-11-27', '2026-11-20')).toBe('2026-12-07'); // skips the off week
  });
  it('monthly keeps its day and clamps in short months without drifting', () => {
    const r: Repeat = { unit: 'month', every: 1, days: [31] };
    expect(nextOccurrence(r, '2027-01-31', '2026-11-20')).toBe('2027-02-28');
    expect(nextOccurrence(r, '2027-02-28', '2026-11-20')).toBe('2027-03-31'); // back to the 31st
    expect(nextOccurrence({ unit: 'month', every: 1, days: [5] }, '2026-12-05', '2026-11-20')).toBe('2027-01-05');
    expect(nextOccurrence({ unit: 'month', every: 3, days: [15] }, '2026-11-15', '2026-11-20')).toBe('2027-02-15');
  });
  it('monthly with several days', () => {
    const r: Repeat = { unit: 'month', every: 1, days: [1, 15] };
    expect(nextOccurrence(r, '2026-12-01', '2026-11-20')).toBe('2026-12-15');
    expect(nextOccurrence(r, '2026-12-15', '2026-11-20')).toBe('2027-01-01');
    expect(nextOccurrence({ unit: 'month', every: 2, days: [10, 25] }, '2026-12-25', '2026-11-20')).toBe('2027-02-10');
    // days past a short month's end collapse onto its last day, without duplicates
    const end: Repeat = { unit: 'month', every: 1, days: [29, 30, 31] };
    expect(nextOccurrence(end, '2027-01-31', '2026-11-20')).toBe('2027-02-28');
    expect(nextOccurrence(end, '2027-02-28', '2026-11-20')).toBe('2027-03-29');
  });
  it('first occurrence of a multi-day monthly rule', () => {
    const r: Repeat = { unit: 'month', every: 1, days: [1, 15] };
    expect(firstOccurrence(r, '2026-11-20')).toBe('2026-12-01');
    expect(firstOccurrence(r, '2026-11-10')).toBe('2026-11-15');
    expect(firstOccurrence(r, '2026-11-15')).toBe('2026-11-15');
  });
  it('yearly handles leap days', () => {
    const r: Repeat = { unit: 'year', every: 1, month: 1, day: 29 };
    expect(nextOccurrence(r, '2028-02-29', '2026-11-20')).toBe('2029-02-28');
    expect(nextOccurrence(r, '2029-02-28', '2026-11-20')).toBe('2030-02-28');
    expect(nextOccurrence({ unit: 'year', every: 1, month: 10, day: 21 }, '2026-11-21', '2026-11-20')).toBe('2027-11-21');
  });
  it('wraps across year ends', () => {
    expect(nextOccurrence(W(4), '2026-12-31', '2026-12-01')).toBe('2027-01-07');
    expect(nextOccurrence({ unit: 'day', every: 2 }, '2026-12-31', '2026-12-01')).toBe('2027-01-02');
  });
  it('first occurrence of a monthly rule is the next such day', () => {
    expect(firstOccurrence({ unit: 'month', every: 1, days: [25] }, '2026-11-20')).toBe('2026-11-25');
    expect(firstOccurrence({ unit: 'month', every: 1, days: [20] }, '2026-11-20')).toBe('2026-11-20');
    expect(firstOccurrence({ unit: 'month', every: 1, days: [5] }, '2026-11-20')).toBe('2026-12-05');
    expect(firstOccurrence({ unit: 'month', every: 1, days: [31] }, '2026-11-20')).toBe('2026-11-30'); // short month
  });
  it('first occurrence includes today for weekly rules', () => {
    expect(firstOccurrence(W(5), '2026-11-20')).toBe('2026-11-20');
    expect(firstOccurrence(W(1), '2026-11-20')).toBe('2026-11-23');
  });
  it('labels repeats', () => {
    const L = (r: Repeat) => repeatLabel(r, 'en-US');
    expect(L(W(1, 3, 5))).toBe('Every Mon, Wed, Fri');
    expect(L(W(5, 3, 1))).toBe('Every Mon, Wed, Fri');
    expect(L(W(1, 2, 3, 4, 5))).toBe('Every weekday');
    expect(L(W(0, 1, 2, 3, 4, 5, 6))).toBe('Every day');
    expect(L(W(2))).toBe('Every Tuesday');
    expect(L({ unit: 'day', every: 1 })).toBe('Every day');
    expect(L({ unit: 'day', every: 3 })).toBe('Every 3 days');
    expect(L({ unit: 'week', every: 2, days: [5] })).toBe('Every 2 weeks on Fri');
    expect(L({ unit: 'month', every: 1, days: [21] })).toBe('Every month on the 21st');
    expect(L({ unit: 'month', every: 2, days: [2] })).toBe('Every 2 months on the 2nd');
    expect(L({ unit: 'month', every: 1, days: [13] })).toBe('Every month on the 13th');
    expect(L({ unit: 'year', every: 1, month: 10, day: 21 })).toBe('Every year on Nov 21');
  });
  it('keeps a valid end date and drops a bad one', () => {
    expect(normRepeat({ unit: 'week', every: 1, days: [1], until: '2026-12-31' })).toEqual({ unit: 'week', every: 1, days: [1], until: '2026-12-31' });
    expect(normRepeat({ unit: 'day', every: 2, until: '2026-12-31' })).toEqual({ unit: 'day', every: 2, until: '2026-12-31' });
    expect(normRepeat({ unit: 'day', every: 2, until: 'soon' })).toEqual({ unit: 'day', every: 2 });
    expect(normRepeat({ unit: 'week', every: 1, days: [], until: '2026-12-31' })).toBeNull();
  });
  it('labels an end date, with the year only when it is not this year', () => {
    const now = new Date(2026, 10, 20);
    expect(repeatLabel({ unit: 'week', every: 1, days: [3], until: '2026-12-31' }, 'en-US', now)).toBe('Every Wednesday until Dec 31');
    expect(repeatLabel({ unit: 'month', every: 1, days: [1], until: '2027-06-01' }, 'en-US', now)).toBe('Every month on the 1st until Jun 1, 2027');
  });
  it('reads old single-day monthly rules as a day list', () => {
    expect(normRepeat({ unit: 'month', every: 1, day: 21 })).toEqual({ unit: 'month', every: 1, days: [21] });
    expect(normRepeat({ unit: 'month', every: 1, days: [15, 1, 15, 40] })).toEqual({ unit: 'month', every: 1, days: [1, 15] });
  });
  it('cleans stored rules and upgrades old weekday lists', () => {
    expect(normRepeat([3, 1, 3, 9, -1, 'x'])).toEqual({ unit: 'week', every: 1, days: [1, 3] });
    expect(normRepeat([])).toBeNull();
    expect(normRepeat('Mon')).toBeNull();
    expect(normRepeat(null)).toBeNull();
    expect(normRepeat({ unit: 'week', every: 2, days: [] })).toBeNull();
    expect(normRepeat({ unit: 'month', every: 0, days: [40] })).toEqual({ unit: 'month', every: 1, days: undefined });
    expect(normRepeat({ unit: 'bogus' })).toBeNull();
  });
  it('migrates v3 files with no repeats', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1, subjectId: null, description: '' };
    const d = parseData(JSON.stringify({ version: 3, subjects: [], tasks: [t], notes: [] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.tasks[0].repeat).toBeNull();
  });
  it('reads v4 files that stored weekday lists', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1, subjectId: null, description: '', repeat: [1, 3] };
    const d = parseData(JSON.stringify({ version: 4, subjects: [], tasks: [t], notes: [] }));
    expect(d.tasks[0].repeat).toEqual({ unit: 'week', every: 1, days: [1, 3] });
  });
});

describe('subject hubs (data v5)', () => {
  it('migrates v4 files: notes get no subject, no events or attachments yet', () => {
    const note = { id: 'n', title: 't', body: 'b', updated: 1 };
    const d = parseData(JSON.stringify({ version: 4, subjects: [], tasks: [], notes: [note] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.notes).toEqual([{ ...note, subjectId: null, folderId: null }]);
    expect(d.folders).toEqual([]);
    expect(d.events).toEqual([]);
    expect(d.attachments).toEqual([]);
  });

  it('migrates v5 files: folders start empty and notes are not in one', () => {
    const note = { id: 'n', title: 't', body: 'b', updated: 1, subjectId: null };
    const d = parseData(JSON.stringify({ version: 5, subjects: [], tasks: [], notes: [note], events: [], attachments: [] }));
    expect(d.folders).toEqual([]);
    expect(d.notes[0].folderId).toBeNull();
  });
  it('repairs folders: unknown parents, a note in a folder of another subject', () => {
    const s = { id: 's1', name: 'Math', color: '#fff', created: 1 };
    const d = parseData(JSON.stringify({
      version: 6, subjects: [s], tasks: [], events: [], attachments: [],
      folders: [{ id: 'f', name: 'F', parentId: 'ghost', subjectId: 's1', created: 1 }],
      notes: [{ id: 'n', title: '', body: '', updated: 1, subjectId: null, folderId: 'f' }, { id: 'm', title: '', body: '', updated: 1, subjectId: 's1', folderId: 'nope' }]
    }));
    expect(d.folders[0].parentId).toBeNull();
    expect(d.notes.find((n) => n.id === 'n')).toMatchObject({ folderId: 'f', subjectId: 's1' });
    expect(d.notes.find((n) => n.id === 'm')!.folderId).toBeNull();
  });

  const subj = { id: 's1', name: 'Math', color: '#fff', created: 1 };
  it('keeps valid events and attachments, drops broken ones and ones without a subject', () => {
    const d = parseData(JSON.stringify({
      version: 5, subjects: [subj], tasks: [],
      notes: [{ id: 'n1', title: '', body: '', updated: 1, subjectId: 's1' }, { id: 'n2', title: '', body: '', updated: 1, subjectId: 'gone' }],
      events: [
        { id: 'e1', subjectId: 's1', title: 'Midterm', date: '2026-12-10', time: '09:30', repeat: null },
        { id: 'e2', subjectId: 's1', title: 'Lecture', date: '2026-12-01', time: '25:99', repeat: [1, 3] }, // bad time, old-style repeat list
        { id: 'e3', subjectId: 'gone', title: 'Orphan', date: '2026-12-10', time: null, repeat: null },
        { id: 'e4', subjectId: 's1', title: 'No date', date: 'soon', time: null, repeat: null }
      ],
      attachments: [
        { id: 'a1', subjectId: 's1', kind: 'file', name: 'syllabus.pdf', size: 1200, added: 1 },
        { id: 'a2', subjectId: 's1', kind: 'link', name: 'Canvas', url: 'https://example.com', added: 2 },
        { id: 'a3', subjectId: 's1', kind: 'file', name: 'no size', added: 3 },
        { id: 'a4', subjectId: 'gone', kind: 'link', name: 'Orphan', url: 'https://x.test', added: 4 }
      ]
    }));
    expect(d.notes.map((n) => n.subjectId)).toEqual(['s1', null]);
    expect(d.events.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(d.events[0].time).toBe('09:30');
    expect(d.events[1].time).toBeNull();
    expect(d.events[1].repeat).toEqual({ unit: 'week', every: 1, days: [1, 3] });
    expect(d.attachments.map((a) => a.id)).toEqual(['a1', 'a2']);
  });
});

describe('event dates', () => {
  // 2026-11-20 is a Friday
  const ev = (date: string, repeat: Repeat | null = null): SubjectDate => ({ id: 'e', subjectId: 's', title: 'x', date, time: null, repeat });
  const weekly = (...days: number[]): Repeat => ({ unit: 'week', every: 1, days });

  it('a one-off event has one date, until it is past', () => {
    expect(nextDateOccurrence(ev('2026-12-10'), '2026-11-20')).toBe('2026-12-10');
    expect(nextDateOccurrence(ev('2026-11-20'), '2026-11-20')).toBe('2026-11-20'); // today still counts
    expect(nextDateOccurrence(ev('2026-11-19'), '2026-11-20')).toBeNull();
    expect(dateOccurrences(ev('2026-12-10'), '2026-12-01', '2026-12-31')).toEqual(['2026-12-10']);
    expect(dateOccurrences(ev('2026-12-10'), '2026-12-11', '2026-12-31')).toEqual([]);
  });
  it('a repeating class meeting keeps coming up', () => {
    const lecture = ev('2026-09-07', weekly(1, 3)); // Mon/Wed since early September
    expect(nextDateOccurrence(lecture, '2026-11-20')).toBe('2026-11-23');
    expect(dateOccurrences(lecture, '2026-11-20', '2026-12-02')).toEqual(['2026-11-23', '2026-11-25', '2026-11-30', '2026-12-02']);
  });
  it('stops after the end date', () => {
    const ending = ev('2026-11-23', { ...weekly(1), until: '2026-12-07' });
    expect(dateOccurrences(ending, '2026-11-01', '2026-12-31')).toEqual(['2026-11-23', '2026-11-30', '2026-12-07']);
    expect(nextDateOccurrence(ending, '2026-12-08')).toBeNull();
    expect(nextDateOccurrence(ending, '2026-12-01')).toBe('2026-12-07');
  });
  it('starts counting from the first date, not before it', () => {
    expect(dateOccurrences(ev('2026-12-16', weekly(3)), '2026-12-01', '2026-12-31')).toEqual(['2026-12-16', '2026-12-23', '2026-12-30']);
  });
});

describe('formatting', () => {
  it('formats times', () => {
    expect(formatTime('09:30', 'en-US')).toBe('9:30 AM');
    expect(formatTime('13:05', 'en-US')).toBe('1:05 PM');
    expect(formatTime('00:00', 'en-US')).toBe('12:00 AM');
  });
  it('formats file sizes', () => {
    expect(formatSize(0)).toBe('0 B');
    expect(formatSize(900)).toBe('900 B');
    expect(formatSize(1536)).toBe('1.5 KB');
    expect(formatSize(2 * 1024 * 1024)).toBe('2 MB');
    expect(formatSize(15 * 1024 * 1024)).toBe('15 MB');
    expect(formatSize(3.2 * 1024 * 1024 * 1024)).toBe('3.2 GB');
  });
});

describe('review fixes', () => {
  it('starts a yearly rule on its own date', () => {
    expect(firstOccurrence({ unit: 'year', every: 1, month: 2, day: 5 }, '2026-11-25')).toBe('2027-03-05');
    expect(firstOccurrence({ unit: 'year', every: 1, month: 11, day: 30 }, '2026-11-25')).toBe('2026-12-30');
  });
  it('drops malformed tasks and notes instead of crashing', () => {
    const d = parseData(JSON.stringify({ version: 6, tasks: [null, { title: 'no id' }, { id: 't', title: 'ok' }], notes: [7, { id: 'n' }], subjects: [], folders: [], events: [], attachments: [] }));
    expect(d.tasks.map((t) => t.id)).toEqual(['t']);
    expect(d.notes.map((n) => n.id)).toEqual(['n']);
    expect(d.notes[0].body).toBe('');
  });
});

describe('a task\'s due time', () => {
  const task = (extra: object) => ({ id: 't', title: 'x', due: '2026-12-07', done: false, created: 1, subjectId: null, description: '', repeat: null, ...extra });
  it('is kept when it is a time and the task has a date', () => {
    expect(parseData(JSON.stringify({ tasks: [task({ dueTime: '15:30' })] })).tasks[0].dueTime).toBe('15:30');
  });
  it('is dropped when it is not a time, or there is no date', () => {
    expect(parseData(JSON.stringify({ tasks: [task({ dueTime: '25:99' })] })).tasks[0].dueTime).toBeUndefined();
    expect(parseData(JSON.stringify({ tasks: [task({ due: null, dueTime: '09:00' })] })).tasks[0].dueTime).toBeUndefined();
  });
});
