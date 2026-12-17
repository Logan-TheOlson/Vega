import { describe, expect, it } from 'vitest';
import { inkOn, monthAt, nearestMonthStart, rangeTitle, addDays, addMonths, eventSpan, formatSpan, slotSpan, fromMinutes, itemsByDay, layoutColumns, monthOf, monthStartFor, snap, startOfWeek, toMinutes, weekDays, weeksFrom } from './calendar';
import { formatTime, type SubjectEvent, type Task } from './model';

const ev = (o: Partial<SubjectEvent>): SubjectEvent => ({ id: 'e', subjectId: 's', title: 'E', date: '2026-12-07', time: null, repeat: null, ...o });
const task = (o: Partial<Task>): Task => ({ id: 't', title: 'T', due: null, done: false, created: 0, subjectId: null, description: '', repeat: null, ...o });

describe('dates', () => {
  it('adds days and months across boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-01');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01');
  });
  it('finds the start of the week for either first day', () => {
    expect(startOfWeek('2026-12-04', 0)).toBe('2026-11-29'); // a Friday
    expect(startOfWeek('2026-12-04', 1)).toBe('2026-11-30');
    expect(startOfWeek('2026-11-29', 0)).toBe('2026-11-29');
  });
  it('shows the week from yesterday: the day before through five days after', () => {
    expect(weekDays('2026-12-05')).toEqual(['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
    expect(weekDays('2027-01-01')[0]).toBe('2026-12-31'); // across a year
    expect(weekDays('2026-03-01')[0]).toBe('2026-02-28');
  });
});

describe('times', () => {
  it('converts and snaps', () => {
    expect(toMinutes('09:30')).toBe(570);
    expect(fromMinutes(570)).toBe('09:30');
    expect(fromMinutes(5000)).toBe('23:59');
    expect(fromMinutes(-5)).toBe('00:00');
    expect(snap(52)).toBe(45);
    expect(snap(53)).toBe(60);
  });
  it('gives a timed date an hour unless it has an end', () => {
    expect(eventSpan({ time: null })).toBeNull();
    expect(eventSpan({ time: '10:00' })).toEqual({ start: 600, end: 660 });
    expect(eventSpan({ time: '10:00', endTime: '10:30' })).toEqual({ start: 600, end: 630 });
    expect(eventSpan({ time: '23:30' })).toEqual({ start: 1410, end: 1440 });
  });
});

describe('layoutColumns', () => {
  it('puts overlapping blocks side by side and leaves others full width', () => {
    const m = layoutColumns([
      { id: 'a', start: 600, end: 700 }, { id: 'b', start: 630, end: 690 }, { id: 'c', start: 700, end: 760 }, { id: 'd', start: 900, end: 960 }
    ]);
    expect(m.get('a')).toEqual({ col: 0, cols: 2 });
    expect(m.get('b')).toEqual({ col: 1, cols: 2 });
    expect(m.get('c')).toEqual({ col: 0, cols: 1 });
    expect(m.get('d')).toEqual({ col: 0, cols: 1 });
  });
  it('reuses a free column inside a cluster', () => {
    const m = layoutColumns([{ id: 'a', start: 0, end: 100 }, { id: 'b', start: 50, end: 150 }, { id: 'c', start: 100, end: 200 }]);
    expect(m.get('c')?.col).toBe(0);
    expect(m.get('a')?.cols).toBe(2);
  });
});

describe('itemsByDay', () => {
  it('splits timed from all-day and adds tasks and steps', () => {
    const m = itemsByDay(
      [task({ id: 'a', due: '2026-12-07' }), task({ id: 'done', due: '2026-12-07', done: true }), task({ id: 'p', due: '2026-12-20', steps: [{ id: 's', title: 'S', done: false, due: '2026-12-08' }, { id: 'x', title: 'X', done: true, due: '2026-12-08' }] })],
      [ev({ id: 'allday' }), ev({ id: 'timed', time: '09:00' })],
      '2026-12-01', '2026-12-31'
    );
    const d = m.get('2026-12-07')!;
    expect(d.timed.map((i) => i.event.id)).toEqual(['timed']);
    expect(d.allDay.map((i) => i.kind)).toEqual(['event', 'task']);
    expect(m.get('2026-12-08')!.allDay.map((i) => i.kind)).toEqual(['step']);
    expect(m.get('2026-12-20')!.allDay).toHaveLength(1);
  });
  it('expands repeating dates and ignores things outside the range', () => {
    const m = itemsByDay([task({ due: '2027-01-01' })], [ev({ date: '2026-12-01', repeat: { unit: 'week', every: 1, days: [2] } })], '2026-12-01', '2026-12-31');
    expect([...m.keys()].filter((k) => m.get(k)!.allDay.length)).toHaveLength(5);
    expect(m.has('2027-01-01')).toBe(false);
  });
});

describe('rangeTitle', () => {
  it('titles the week from yesterday', () => {
    expect(rangeTitle('week', '2026-12-05', 'en-US')).toBe('Dec 4 – 10, 2026');
    expect(rangeTitle('week', '2026-12-28', 'en-US')).toBe('Dec 27 – Jan 2, 2027');
  });
  it('spans three days from the start day', () => {
    expect(rangeTitle('3day', '2026-12-04', 'en-US')).toBe('Dec 4 – 6, 2026');
    expect(rangeTitle('3day', '2026-12-30', 'en-US')).toBe('Dec 30 – Jan 1, 2027');
  });
});

describe('month grid positions', () => {
  it('starts on the week that holds the 1st, and counts weeks from any start', () => {
    expect(monthStartFor('2026-12-15')).toBe('2026-11-29'); // Dec 1 2026 is a Tuesday
    expect(weeksFrom('2026-11-29', 2)).toHaveLength(14);
    expect(weeksFrom('2026-11-29', 1)[6]).toBe('2026-12-05');
  });
  it('names the month a slid grid shows by a day well inside it', () => {
    for (const k of ['2026-12-01', '2027-02-01', '2026-05-31']) {
      const start = monthStartFor(k);
      expect(monthOf(start).slice(0, 7)).toBe(k.slice(0, 7));
    }
    expect(monthOf(addDays(monthStartFor('2026-12-15'), 21)).slice(0, 7)).toBe('2027-01'); // slid three weeks on
  });
});

describe('inkOn', () => {
  it('picks dark text on light colors and white on dark ones', () => {
    expect(inkOn('#ffffff')).toBe('#14161f');
    expect(inkOn('#fc0')).toBe('#14161f');
    expect(inkOn('#1d2a6b')).toBe('#ffffff');
  });
  it('has no opinion about colors that are not hex', () => {
    expect(inkOn('var(--accent)')).toBeNull();
  });
});

describe('nearestMonthStart', () => {
  const dec = monthStartFor('2026-12-10');
  it('stays on the month in the middle of the view', () => {
    expect(nearestMonthStart(dec, 0)).toBe(dec);
    expect(nearestMonthStart(dec, 1)).toBe(dec);
  });
  it('goes on to the next month once that is in the middle', () => {
    expect(nearestMonthStart(dec, 3)).toBe(monthStartFor('2027-01-10'));
    expect(nearestMonthStart(dec, -5)).toBe(monthStartFor('2026-11-10'));
  });
  it('agrees with the month in focus', () => {
    for (const w of [-4.5, -1, 0, 0.4, 2, 3.2, 6]) expect(monthStartFor(monthAt(dec, w))).toBe(nearestMonthStart(dec, w));
  });
});

describe('formatSpan and slotSpan', () => {
  it('writes a stretch of a day, with midnight read as the last minute', () => {
    expect(formatSpan(9 * 60, 10 * 60 + 30)).toBe(`${formatTime('09:00')} – ${formatTime('10:30')}`);
    expect(formatSpan(23 * 60, 24 * 60)).toBe(`${formatTime('23:00')} – ${formatTime('23:59')}`);
  });
  it('a new date with no end covers an hour', () => {
    expect(slotSpan('09:30', null)).toEqual({ start: 570, end: 630 });
    expect(slotSpan('09:30', '11:00')).toEqual({ start: 570, end: 660 });
  });
});
