import { describe, expect, it } from 'vitest';
import { parseIcs, planImport, toIcs } from './ics';
import type { SubjectEvent, Task } from './model';

const wrap = (...body: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...body, 'END:VCALENDAR'].join('\r\n');
const ev = (o: Partial<SubjectEvent>): SubjectEvent => ({ id: 'e1', subjectId: 's', title: 'Lecture', date: '2026-12-07', time: null, repeat: null, ...o });
const task = (o: Partial<Task>): Task => ({ id: 't1', title: 'Essay', due: null, done: false, created: 0, subjectId: 's', description: '', repeat: null, ...o });

describe('parseIcs', () => {
  it('reads timed and all-day events, unfolding lines and unescaping text', () => {
    const p = parseIcs(wrap(
      'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Maths\\, week 1', 'DTSTART:20261207T090000', 'DTEND:20261207T103000', 'DESCRIPTION:Room 4\\nBring a very long\r\n  line of notes', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261225', 'END:VEVENT'));
    expect(p.events[0]).toMatchObject({ uid: 'a', title: 'Maths, week 1', date: '2026-12-07', time: '09:00', endTime: '10:30', description: 'Room 4\nBring a very long line of notes' });
    expect(p.events[1]).toMatchObject({ uid: 'b', date: '2026-12-24', time: null });
    expect(p.warnings).toEqual([]);
  });

  it('ignores alarms inside an event', () => {
    const p = parseIcs(wrap('BEGIN:VEVENT', 'UID:a', 'SUMMARY:X', 'DTSTART:20261207T090000', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'SUMMARY:ring', 'END:VALARM', 'END:VEVENT'));
    expect(p.events).toHaveLength(1);
    expect(p.events[0].title).toBe('X');
  });

  it('converts UTC and zoned times to local time', () => {
    const utc = parseIcs(wrap('BEGIN:VEVENT', 'UID:a', 'SUMMARY:U', 'DTSTART:20261207T120000Z', 'END:VEVENT')).events[0];
    const d = new Date(Date.UTC(2026, 11, 7, 12));
    expect(utc.time).toBe(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    // 09:00 in New York in December is 14:00 UTC.
    const ny = parseIcs(wrap('BEGIN:VEVENT', 'UID:b', 'SUMMARY:N', 'DTSTART;TZID=America/New_York:20261207T090000', 'END:VEVENT')).events[0];
    const e = new Date(Date.UTC(2026, 11, 7, 14));
    expect(ny.time).toBe(`${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`);
  });

  it('reads repeat rules, counts and excluded dates', () => {
    const p = parseIcs(wrap(
      'BEGIN:VEVENT', 'UID:a', 'SUMMARY:W', 'DTSTART:20261207T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;INTERVAL=2', 'EXDATE:20261221T090000', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:b', 'SUMMARY:C', 'DTSTART;VALUE=DATE:20261207', 'RRULE:FREQ=DAILY;COUNT=3', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:c', 'SUMMARY:U', 'DTSTART;VALUE=DATE:20261207', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=7,21;UNTIL=20270601T000000Z', 'END:VEVENT'));
    expect(p.events[0].repeat).toEqual({ unit: 'week', every: 2, days: [1, 3] });
    expect(p.events[0].exdates).toEqual(['2026-12-21']);
    expect(p.events[1].repeat).toEqual({ unit: 'day', every: 1, until: '2026-12-09' });
    expect(p.events[2].repeat).toMatchObject({ unit: 'month', days: [7, 21] });
  });

  it('keeps only the first date of a pattern it cannot hold, and says so', () => {
    const p = parseIcs(wrap('BEGIN:VEVENT', 'UID:a', 'SUMMARY:T', 'DTSTART;VALUE=DATE:20261208', 'RRULE:FREQ=MONTHLY;BYDAY=2TU', 'END:VEVENT'));
    expect(p.events[0].repeat).toBeNull();
    expect(p.warnings[0]).toMatch(/^1 repeating/);
  });

  it('keeps multi-day dates on their first day and skips edited occurrences', () => {
    const p = parseIcs(wrap(
      'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Trip', 'DTSTART;VALUE=DATE:20261207', 'DTEND;VALUE=DATE:20261210', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:b', 'RECURRENCE-ID:20261214T090000', 'SUMMARY:Moved', 'DTSTART:20261214T100000', 'END:VEVENT'));
    expect(p.events).toHaveLength(1);
    expect(p.warnings).toHaveLength(2);
  });

  it('reads tasks with status and due time', () => {
    const t = parseIcs(wrap('BEGIN:VTODO', 'UID:t', 'SUMMARY:Essay', 'DUE:20261215T170000', 'STATUS:COMPLETED', 'END:VTODO')).tasks[0];
    expect(t).toMatchObject({ title: 'Essay', due: '2026-12-15', dueTime: '17:00', done: true });
  });
});

describe('planImport', () => {
  it('skips what the workspace already has and repeats inside the file', () => {
    const p = parseIcs(wrap(
      'BEGIN:VEVENT', 'UID:a', 'SUMMARY:A', 'DTSTART:20261207T090000', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:a', 'SUMMARY:A again', 'DTSTART:20261207T090000', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:b', 'SUMMARY:B', 'DTSTART:20261208T090000', 'END:VEVENT'));
    const plan = planImport(p, new Set(['b']));
    expect(plan.events.map((e) => e.uid)).toEqual(['a']);
    expect(plan.skipped).toBe(2);
  });
});

describe('toIcs', () => {
  const out = (events: SubjectEvent[], tasks: Task[] = []) => toIcs(events, tasks, () => 'Maths', new Date('2026-12-13T10:00:00Z'));

  it('writes events with CRLF endings, escaped text and an hour-long default end', () => {
    const s = out([ev({ title: 'A, B', time: '09:00', description: 'x\ny' })]);
    expect(s).toContain('\r\nSUMMARY:A\\, B\r\n');
    expect(s).toContain('DTSTART:20261207T090000');
    expect(s).toContain('DTEND:20261207T100000');
    expect(s).toContain('DESCRIPTION:x\\ny');
    expect(s).toContain('CATEGORIES:Maths');
    expect(s).toContain('DTSTAMP:20261213T100000Z');
    expect(s.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('writes all-day events with an exclusive end date, repeats and exclusions', () => {
    const s = out([ev({ repeat: { unit: 'week', every: 2, days: [1, 3], until: '2027-03-01' }, exdates: ['2026-12-21'] })]);
    expect(s).toContain('DTSTART;VALUE=DATE:20261207');
    expect(s).toContain('DTEND;VALUE=DATE:20261208');
    expect(s).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20270301');
    expect(s).toContain('EXDATE;VALUE=DATE:20261221');
  });

  it('writes dated tasks only, and folds long lines', () => {
    const s = out([], [task({ due: '2026-12-15', done: true }), task({ id: 't2', title: 'no date' }), task({ id: 't3', due: '2026-12-16', title: 'é'.repeat(60) })]);
    expect(s).toContain('DUE;VALUE=DATE:20261215');
    expect(s).toContain('STATUS:COMPLETED');
    expect(s).not.toContain('no date');
    for (const l of s.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });

  it('round-trips through the parser', () => {
    const events = [ev({ time: '09:00', endTime: '10:30', repeat: { unit: 'month', every: 1, days: [7] }, exdates: ['2027-01-07'], description: 'Room 4' }), ev({ id: 'e2', title: 'Day off', date: '2026-12-24' })];
    const back = parseIcs(out(events, [task({ due: '2026-12-15', dueTime: '17:00' })]));
    expect(back.warnings).toEqual([]);
    expect(back.events[0]).toMatchObject({ uid: 'e1@vega', title: 'Lecture', date: '2026-12-07', time: '09:00', endTime: '10:30', exdates: ['2027-01-07'], description: 'Room 4', repeat: { unit: 'month', every: 1, days: [7] } });
    expect(back.events[1]).toMatchObject({ title: 'Day off', date: '2026-12-24', time: null });
    expect(back.tasks[0]).toMatchObject({ due: '2026-12-15', dueTime: '17:00', done: false });
  });
});
