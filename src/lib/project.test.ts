import { describe, expect, it } from 'vitest';
import { normSteps, parseData, type Step, type Task } from './model';
import { datedSteps, isProject, nextStep, progress, spreadDates, spreadSteps, status } from './project';

const step = (title: string, done = false, due: string | null = null): Step => ({ id: title, title, done, due });
const task = (over: Partial<Task> = {}): Task => ({ id: 't', title: 'Paper', due: '2026-12-20', done: false, created: 0, subjectId: null, description: '', repeat: null, ...over });
const TODAY = '2026-12-10';

describe('isProject and progress', () => {
  it('is a project when it has a step list, even an empty one', () => {
    expect(isProject(task())).toBe(false);
    expect(isProject(task({ steps: [] }))).toBe(true);
  });
  it('counts finished steps', () => {
    expect(progress(task({ steps: [step('a', true), step('b'), step('c', true), step('d')] }))).toEqual({ done: 2, total: 4, pct: 50 });
    expect(progress(task({ steps: [] }))).toEqual({ done: 0, total: 0, pct: 0 });
    expect(progress(task())).toEqual({ done: 0, total: 0, pct: 0 });
  });
  it('finds the next unfinished step in order', () => {
    expect(nextStep(task({ steps: [step('a', true), step('b'), step('c')] }))?.title).toBe('b');
    expect(nextStep(task({ steps: [step('a', true)] }))).toBeUndefined();
  });
});

describe('status', () => {
  const steps = (n: number, due: string | null = null) => Array.from({ length: n }, (_, i) => step(`s${i}`, false, due));
  it('is on track with plenty of time', () => {
    expect(status(task({ steps: steps(3) }), TODAY)).toBe('ok');
  });
  it('is tight when there are fewer days than steps left', () => {
    expect(status(task({ due: '2026-12-12', steps: steps(4) }), TODAY)).toBe('tight'); // 3 days (10, 11, 12) for 4 steps
    expect(status(task({ due: '2026-12-12', steps: steps(3) }), TODAY)).toBe('ok');
  });
  it('is behind when a step date has passed', () => {
    expect(status(task({ steps: [step('a', false, '2026-12-09'), step('b')] }), TODAY)).toBe('behind');
    expect(status(task({ steps: [step('a', true, '2026-12-09'), step('b')] }), TODAY)).toBe('ok');
  });
  it('is overdue after the deadline', () => {
    expect(status(task({ due: '2026-12-09', steps: steps(2) }), TODAY)).toBe('overdue');
  });
  it('has no status when finished, empty, or without a deadline to measure', () => {
    expect(status(task({ done: true, steps: steps(2) }), TODAY)).toBeNull();
    expect(status(task({ steps: [] }), TODAY)).toBeNull();
    expect(status(task({ steps: [step('a', true)] }), TODAY)).toBeNull();
    expect(status(task({ due: null, steps: steps(2) }), TODAY)).toBeNull();
  });
});

describe('datedSteps', () => {
  it('lists unfinished steps that have a date, skipping finished projects', () => {
    const a = task({ id: 'a', steps: [step('x', false, '2026-12-11'), step('y', true, '2026-12-12'), step('z')] });
    const b = task({ id: 'b', done: true, steps: [step('w', false, '2026-12-11')] });
    expect(datedSteps([a, b]).map((r) => r.step.title)).toEqual(['x']);
  });
});

describe('stored projects', () => {
  const load = (tasks: unknown[]) => parseData(JSON.stringify({ version: 6, subjects: [], tasks, notes: [], folders: [], events: [], attachments: [] })).tasks;
  it('keeps and cleans steps, and does not repeat', () => {
    const [t] = load([{ id: 'p', title: 'P', repeat: { unit: 'day', every: 1 }, steps: [{ id: 's1', title: 'A', done: true, due: '2026-12-11' }, { id: 's2', done: 'yes', due: 'soon' }, 5] }]);
    expect(t.steps).toEqual([{ id: 's1', title: 'A', done: true, due: '2026-12-11' }, { id: 's2', title: '', done: false, due: null }]);
    expect(t.repeat).toBeNull();
  });
  it('leaves ordinary tasks without steps', () => {
    const [t] = load([{ id: 'p', title: 'P' }, ]);
    expect('steps' in t).toBe(false);
  });
});

describe('spreadDates', () => {
  it('spreads steps evenly, the last on the deadline', () => {
    expect(spreadDates(5, '2026-12-10', '2026-12-20')).toEqual(['2026-12-12', '2026-12-14', '2026-12-16', '2026-12-18', '2026-12-20']);
    expect(spreadDates(1, '2026-12-10', '2026-12-20')).toEqual(['2026-12-20']);
  });
  it('puts steps on the same day when there are more steps than days', () => {
    expect(spreadDates(4, '2026-12-10', '2026-12-11')).toEqual(['2026-12-10', '2026-12-11', '2026-12-11', '2026-12-11']);
  });
  it('is null with no steps or a passed deadline, and works on the deadline day itself', () => {
    expect(spreadDates(0, '2026-12-10', '2026-12-20')).toBeNull();
    expect(spreadDates(3, '2026-12-10', '2026-12-09')).toBeNull();
    expect(spreadDates(2, '2026-12-10', '2026-12-10')).toEqual(['2026-12-10', '2026-12-10']);
  });
  it('crosses a month and a year', () => {
    expect(spreadDates(2, '2026-12-28', '2027-01-04')).toEqual(['2027-01-01', '2027-01-04']);
  });
});

describe('spreadSteps', () => {
  it('spreads the steps without a hand-set date, leaving finished and hand-set ones alone', () => {
    const steps = [step('a', true, '2026-12-01'), step('b'), step('c', false, '2026-12-30'), step('d')];
    expect(spreadSteps(steps, '2026-12-10', '2026-12-20')).toBe(true);
    expect(steps.map((s) => s.due)).toEqual(['2026-12-01', '2026-12-15', '2026-12-30', '2026-12-20']);
    expect(steps.map((s) => !!s.auto)).toEqual([false, true, false, true]);
  });
  it('moves dates it set before when spread again', () => {
    const steps = [step('a'), step('b')];
    spreadSteps(steps, '2026-12-10', '2026-12-20');
    expect(steps.map((s) => s.due)).toEqual(['2026-12-15', '2026-12-20']);
    steps[0].done = true;
    spreadSteps(steps, '2026-12-12', '2026-12-20');
    expect(steps.map((s) => s.due)).toEqual(['2026-12-15', '2026-12-20']);
    steps.push(step('c'));
    spreadSteps(steps, '2026-12-12', '2026-12-20');
    expect(steps.map((s) => s.due)).toEqual(['2026-12-15', '2026-12-16', '2026-12-20']);
  });
  it('with force gives every unfinished step a date', () => {
    const steps = [step('a', true, '2026-12-01'), step('b', false, '2026-12-30'), step('c')];
    spreadSteps(steps, '2026-12-10', '2026-12-19', true);
    expect(steps.map((s) => s.due)).toEqual(['2026-12-01', '2026-12-15', '2026-12-19']);
  });
  it('changes nothing without a deadline or when it has passed', () => {
    const steps = [step('a')];
    expect(spreadSteps(steps, '2026-12-10', null)).toBe(false);
    expect(spreadSteps(steps, '2026-12-10', '2026-12-01')).toBe(false);
    expect(steps[0].due).toBeNull();
  });
});

describe('stored steps', () => {
  it('keep the mark of a date Vega spread, only while they have one', () => {
    expect(normSteps([{ id: 'a', title: 'x', done: false, due: '2026-12-15', auto: true }, { id: 'b', title: 'y', done: false, due: null, auto: true }, { id: 'c', title: 'z', done: false, due: '2026-12-16' }]))
      .toEqual([{ id: 'a', title: 'x', done: false, due: '2026-12-15', auto: true }, { id: 'b', title: 'y', done: false, due: null }, { id: 'c', title: 'z', done: false, due: '2026-12-16' }]);
  });
});
