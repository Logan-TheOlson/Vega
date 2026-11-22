import { describe, expect, it } from 'vitest';
import { describeQuick, parseQuickAdd } from './quickadd';

// 2026-11-20 is a Friday.
const T = '2026-11-20';
const p = (s: string) => parseQuickAdd(s, T)!;

describe('parseQuickAdd: kinds', () => {
  it('ignores empty input', () => {
    expect(parseQuickAdd('', T)).toBeNull();
    expect(parseQuickAdd('   ', T)).toBeNull();
  });
  it('plain text is a task without a date', () => {
    expect(p('Read chapter 7')).toMatchObject({ kind: 'task', title: 'Read chapter 7', date: null, time: null });
  });
  it('a date makes it a task due that day', () => {
    expect(p('Read ch 7 tomorrow')).toMatchObject({ kind: 'task', title: 'Read ch 7', date: '2026-11-21' });
    expect(p('Problem set 8 due dec 4')).toMatchObject({ kind: 'task', title: 'Problem set 8', date: '2026-12-04' });
  });
  it('a time makes it a dated event', () => {
    expect(p('Midterm Dec 10 9:30')).toMatchObject({ kind: 'date', title: 'Midterm', date: '2026-12-10', time: '09:30' });
    expect(p('Office hours tomorrow 3pm')).toMatchObject({ kind: 'date', title: 'Office hours', date: '2026-11-21', time: '15:00' });
  });
  it('an event word at the start of the title makes it a date even without a time', () => {
    expect(p('Midterm Dec 10')).toMatchObject({ kind: 'date', title: 'Midterm', date: '2026-12-10', time: null });
    expect(p('Quiz 3 friday')).toMatchObject({ kind: 'date', title: 'Quiz 3', date: '2026-11-27' });
  });
  it('but studying for one is still a task', () => {
    expect(p('Study for midterm friday')).toMatchObject({ kind: 'task', title: 'Study for midterm', date: '2026-11-27' });
  });
  it('an event word with no date stays a task', () => {
    expect(p('Midterm review')).toMatchObject({ kind: 'task', title: 'Midterm review', date: null });
  });
  it('pasted addresses are links', () => {
    expect(p('https://canvas.example.edu/course/1')).toMatchObject({ kind: 'link', url: 'https://canvas.example.edu/course/1', title: '' });
    expect(p('canvas.example.edu/physics')).toMatchObject({ kind: 'link', url: 'canvas.example.edu/physics' });
    expect(p('Course page https://physics.example.edu')).toMatchObject({ kind: 'link', title: 'Course page', url: 'https://physics.example.edu' });
    expect(p('mailto:prof@school.edu')).toMatchObject({ kind: 'link' });
  });
  it('words with dots are not mistaken for links', () => {
    expect(p('Read ch.7 notes').kind).toBe('task');
    expect(p('e.g.').kind).toBe('task');
  });
  it('"note:" starts a note', () => {
    expect(p('note: ask about the lab report')).toMatchObject({ kind: 'note', title: 'ask about the lab report' });
    expect(p('n: ideas')).toMatchObject({ kind: 'note', title: 'ideas' });
  });
});

describe('parseQuickAdd: dates', () => {
  const d = (s: string) => p(s).date;
  it('today and tomorrow', () => {
    expect(d('x today')).toBe('2026-11-20');
    expect(d('x tonight')).toBe('2026-11-20');
    expect(d('x tmrw')).toBe('2026-11-21');
  });
  it('weekday names mean the next one, never today', () => {
    expect(d('x mon')).toBe('2026-11-23');
    expect(d('x Wednesday')).toBe('2026-11-25');
    expect(d('x next tue')).toBe('2026-11-24');
    expect(d('x fri')).toBe('2026-11-27'); // today is Friday
  });
  it('month and day, either order, with or without suffixes', () => {
    expect(d('x Dec 10')).toBe('2026-12-10');
    expect(d('x december 3rd')).toBe('2026-12-03');
    expect(d('x 10 dec')).toBe('2026-12-10');
    expect(d('x 12/10')).toBe('2026-12-10');
    expect(d('x 2026-12-10')).toBe('2026-12-10');
    expect(d('x 12/10/27')).toBe('2027-12-10');
  });
  it('a month and day that has gone by means next year', () => {
    expect(d('x Nov 5')).toBe('2027-11-05');
    expect(d('x Nov 20')).toBe('2026-11-20'); // today still counts
  });
  it('ignores impossible dates', () => {
    expect(d('x Feb 30')).toBeNull();
    expect(d('x 13/45')).toBeNull();
  });
  it('words that are not dates stay in the title', () => {
    expect(p('Monitor the lab').date).toBeNull(); // not "mon"
    expect(p('Monitor the lab').title).toBe('Monitor the lab');
    expect(p('Market research').date).toBeNull(); // not "mar"
    expect(p('Decode the paper').date).toBeNull(); // not "dec"
    expect(p('Summary of the month').title).toBe('Summary of the month'); // not "mon"
    expect(p('Sundry items').date).toBeNull(); // not "sun"
  });
});

describe('parseQuickAdd: times', () => {
  const t = (s: string) => p(s).time;
  it('reads 12- and 24-hour times', () => {
    expect(t('x 3pm')).toBe('15:00');
    expect(t('x 3:30 pm')).toBe('15:30');
    expect(t('x 12am')).toBe('00:00');
    expect(t('x 12pm')).toBe('12:00');
    expect(t('x 9:30')).toBe('09:30');
    expect(t('x 15:45')).toBe('15:45');
  });
  it('leaves plain numbers alone', () => {
    expect(p('Read ch 7').time).toBeNull();
    expect(p('Problem set 8').time).toBeNull();
    expect(p('Chapter 12 questions').time).toBeNull();
  });
});

describe('parseQuickAdd: repeats', () => {
  it('every weekday list', () => {
    const r = p('Lecture every mon wed 10:00');
    expect(r).toMatchObject({ kind: 'date', title: 'Lecture', time: '10:00', repeat: { unit: 'week', every: 1, days: [1, 3] } });
    expect(r.date).toBe('2026-11-23'); // the first Monday
    expect(p('Lab every Thursday and Friday').repeat).toEqual({ unit: 'week', every: 1, days: [4, 5] });
  });
  it('weekdays and daily', () => {
    expect(p('Study every weekday').repeat).toEqual({ unit: 'week', every: 1, days: [1, 2, 3, 4, 5] });
    expect(p('Stretch daily').repeat).toEqual({ unit: 'day', every: 1 });
    expect(p('Stretch every day').repeat).toEqual({ unit: 'day', every: 1 });
  });
  it('every N days, weeks or months', () => {
    expect(p('Water plants every 3 days').repeat).toEqual({ unit: 'day', every: 3 });
    expect(p('Meeting every 2 weeks fri').repeat).toEqual({ unit: 'week', every: 2, days: [5] });
    expect(p('Pay rent every month dec 5')).toMatchObject({ title: 'Pay rent', repeat: { unit: 'month', every: 1, days: [5] } });
    expect(p('Pay rent monthly dec 5').repeat).toEqual({ unit: 'month', every: 1, days: [5] });
    expect(p('Review notes weekly fri').repeat).toEqual({ unit: 'week', every: 1, days: [5] });
    expect(p('Pay rent every 2 months dec 5').repeat).toEqual({ unit: 'month', every: 2, days: [5] });
  });
  it('a repeat without a date starts at its first matching day', () => {
    expect(p('Gym every fri').date).toBe('2026-11-20'); // today is a Friday
  });
});

describe('parseQuickAdd: titles', () => {
  it('drops the words that introduced the date', () => {
    expect(p('Essay draft due friday').title).toBe('Essay draft');
    expect(p('Call mom on tomorrow').title).toBe('Call mom');
    expect(p('Meeting at 3pm tomorrow').title).toBe('Meeting');
  });
  it('keeps the original text if nothing is left', () => {
    expect(p('tomorrow').title).toBe('tomorrow');
  });
});

describe('describeQuick', () => {
  it('describes each kind', () => {
    const now = parseQuickAdd('x', T)!;
    expect(describeQuick(p('Read ch 7 tomorrow'), 'task', T)).toBe('Task, due Tomorrow, Nov 21');
    expect(describeQuick(p('Read ch 7'), 'task', T)).toBe('Task, no due date');
    expect(describeQuick(p('Midterm Dec 10 9:30'), 'date', T)).toMatch(/^Date, Dec 10, 9:30/);
    expect(describeQuick(p('https://example.com/a/'), 'link', T)).toBe('Link to example.com/a');
    expect(describeQuick(now, 'note', T)).toBe('Note');
  });
});
