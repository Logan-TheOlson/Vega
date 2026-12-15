import { describe, expect, it } from 'vitest';
import { addDays, monthAt, monthOf, nearestMonthStart, parseKey } from './calendar';
import { FLING_MIN_SPEED, Flick, flingStep, landDays, landMonth, slideDays, slideMonth, WHEEL_GAIN, wheelSlide } from './calmotion';

// The arithmetic as it was written in FullCalendar.svelte, on plain variables: what the new functions must agree with.
const oldMoveDays = (cursor: string, panX: number, px: number, colW: number) => {
  panX += px;
  const whole = Math.trunc(panX / colW);
  if (whole) { cursor = addDays(cursor, -whole); panX -= whole * colW; }
  return { cursor, pan: panX };
};
const oldLandX = (base: string, panX: number, colW: number) => {
  const shift = Math.round(panX / colW);
  return { cursor: addDays(base, -shift), pan: panX - shift * colW };
};
const oldMoveMonth = (monthStart: string, cursor: string, panY: number, px: number, rowH: number, extra: number) => {
  panY = Math.max(-extra * rowH, Math.min(extra * rowH, panY + px));
  const whole = Math.trunc(panY / rowH);
  if (whole) { monthStart = addDays(monthStart, -whole * 7); cursor = monthOf(monthStart); panY -= whole * rowH; }
  return { monthStart, cursor, pan: panY, focus: monthAt(monthStart, -panY / rowH).slice(0, 7) };
};
const oldLandY = (base: string, panY: number, rowH: number) => {
  const monthStart = nearestMonthStart(base, -panY / rowH);
  const weeks = Math.round((parseKey(monthStart).getTime() - parseKey(base).getTime()) / (7 * 86_400_000));
  return { monthStart, cursor: monthOf(monthStart), pan: panY + weeks * rowH };
};

const pans = [-640, -333.3, -100, -49.9, -0.1, 0, 0.1, 49.9, 50, 100, 333.3, 640];
const pxs = [-900, -250, -37.5, -1, 0, 1, 37.5, 250, 900];

describe('sliding through the days', () => {
  it('keeps the part of a day it has not reached yet as the slide', () => {
    expect(slideDays('2026-12-10', 0, 30, 100)).toEqual({ cursor: '2026-12-10', pan: 30 });
  });
  it('moves the view by whole days once the slide is a whole day or more, either way', () => {
    expect(slideDays('2026-12-10', 80, 250, 100)).toEqual({ cursor: '2026-12-07', pan: 30 });
    expect(slideDays('2026-12-10', -80, -250, 100)).toEqual({ cursor: '2026-12-13', pan: -30 });
  });
  it('agrees with the old arithmetic', () => {
    for (const pan of pans) for (const px of pxs) expect(slideDays('2026-12-10', pan, px, 91)).toEqual(oldMoveDays('2026-12-10', pan, px, 91));
  });
});

describe('landing on a day', () => {
  it('goes to the nearest day and keeps what is left as a slide to ease out', () => {
    expect(landDays('2026-12-10', 40, 100)).toEqual({ cursor: '2026-12-10', pan: 40 });
    expect(landDays('2026-12-10', 60, 100)).toEqual({ cursor: '2026-12-09', pan: -40 });
    expect(landDays('2026-12-10', -160, 100)).toEqual({ cursor: '2026-12-12', pan: 40 });
  });
  it('agrees with the old arithmetic', () => {
    for (const pan of pans) expect(landDays('2026-12-10', pan, 91)).toEqual(oldLandX('2026-12-10', pan, 91));
  });
});

describe('sliding through the weeks of the month', () => {
  const at = { monthStart: '2026-11-29', cursor: '2026-12-10' };
  it('moves by whole weeks and names the month in the middle', () => {
    expect(slideMonth(at.monthStart, 0, -250, 100, 6)).toMatchObject({ monthStart: '2026-12-13', cursor: '2026-12-30', pan: -50 });
  });
  it('leaves the cursor alone while it has not gone a whole week', () => {
    expect(slideMonth(at.monthStart, 0, -40, 100, 6)).toMatchObject({ monthStart: '2026-11-29', cursor: null, pan: -40 });
  });
  it('never slides further than the rows that are drawn', () => {
    expect(slideMonth(at.monthStart, 0, -9000, 100, 6).pan).toBeGreaterThanOrEqual(-100);
    const far = slideMonth('2026-11-29', 590, 9000, 100, 6);
    expect(far.monthStart).toBe(addDays('2026-11-29', -6 * 7));
  });
  it('agrees with the old arithmetic', () => {
    for (const pan of pans) for (const px of pxs) {
      const old = oldMoveMonth(at.monthStart, at.cursor, pan, px, 100, 6);
      const now = slideMonth(at.monthStart, pan, px, 100, 6);
      expect(now.monthStart).toBe(old.monthStart);
      expect(now.pan).toBe(old.pan);
      expect(now.focus).toBe(old.focus);
      expect(now.cursor ?? at.cursor).toBe(old.cursor);
    }
  });
});

describe('landing on a month', () => {
  it('goes to the nearest month and keeps the grid where it is on screen', () => {
    expect(landMonth('2026-11-29', 0, 100)).toEqual({ monthStart: '2026-11-29', cursor: '2026-12-16', pan: 0 });
    expect(landMonth('2026-11-29', -500, 100)).toEqual({ monthStart: '2026-12-27', cursor: '2027-01-13', pan: -100 });
  });
  it('agrees with the old arithmetic', () => {
    for (const base of ['2026-11-29', '2026-12-27', '2027-02-28']) for (const pan of [...pans, -700, 700]) expect(landMonth(base, pan, 100)).toEqual(oldLandY(base, pan, 100));
  });
});

describe('how fast the fingers were going', () => {
  it('is the distance over the time of the recent movement, in px per ms', () => {
    const f = new Flick();
    f.track(10, 1000); f.track(10, 1020); f.track(10, 1040);
    expect(f.speed(1050)).toBeCloseTo(20 / 40, 6); // the first sample only marks where the movement began
  });
  it('is zero when the fingers had already stopped, or there is only one sample', () => {
    const f = new Flick();
    f.track(10, 1000); f.track(10, 1020);
    expect(f.speed(1020 + 161)).toBe(0);
    f.track(10, 2000);
    expect(f.speed(2010)).toBe(0);
  });
  it('forgets samples older than 100 ms, and what it was asked about', () => {
    const f = new Flick();
    f.track(50, 1000); f.track(10, 1150); f.track(10, 1170);
    expect(f.speed(1175)).toBeCloseTo(10 / 40, 6);
    expect(f.speed(1176)).toBe(0);
  });
  it('divides by at least 40 ms', () => {
    const f = new Flick();
    f.track(5, 1000); f.track(8, 1010);
    expect(f.speed(1011)).toBeCloseTo(8 / 40, 6);
  });
});

describe('momentum', () => {
  it('moves by speed times the time (at most 32 ms a frame) and slows down', () => {
    const a = flingStep(1, 16);
    expect(a.px).toBeCloseTo(16, 6);
    expect(a.v).toBeCloseTo(Math.exp(-16 / 220), 6);
    expect(a.done).toBe(false);
    expect(flingStep(1, 500).px).toBeCloseTo(32, 6);
  });
  it('is over once it is slower than 0.05 px/ms, and starts only above 0.25', () => {
    expect(flingStep(0.0505, 32).done).toBe(true);
    expect(flingStep(-0.2, 16).done).toBe(false);
    expect(FLING_MIN_SPEED).toBe(0.25);
  });
});

describe('two-finger scrolling', () => {
  const ev = (deltaX: number, deltaY: number, extra: { deltaMode?: number; shiftKey?: boolean } = {}) => ({ deltaX, deltaY, deltaMode: 0, shiftKey: false, ...extra });
  it('in the month, slides by the bigger of the two directions', () => {
    expect(wheelSlide('month', ev(0, 30))).toBe(-30 * WHEEL_GAIN);
    expect(wheelSlide('month', ev(40, 30))).toBe(-40 * WHEEL_GAIN);
    expect(wheelSlide('month', ev(0, 0))).toBeNull();
  });
  it('in the day views, only a mostly sideways scroll slides; up and down scrolls the hours', () => {
    expect(wheelSlide('days', ev(30, 5))).toBe(-30 * WHEEL_GAIN);
    expect(wheelSlide('days', ev(5, 30))).toBeNull();
    expect(wheelSlide('days', ev(0, 30))).toBeNull();
  });
  it('with Shift, the wheel slides through the days', () => {
    expect(wheelSlide('days', ev(0, 30, { shiftKey: true }))).toBe(-30 * WHEEL_GAIN);
    expect(wheelSlide('days', ev(8, 30, { shiftKey: true }))).toBe(-8 * WHEEL_GAIN);
  });
  it('slides less than the fingers scrolled, so a light brush does not fly across the calendar', () => {
    expect(WHEEL_GAIN).toBeLessThan(1);
    expect(WHEEL_GAIN).toBeGreaterThan(0);
  });
  it('reads lines and pages as pixels', () => {
    expect(wheelSlide('month', ev(0, 2, { deltaMode: 1 }))).toBe(-32 * WHEEL_GAIN);
    expect(wheelSlide('month', ev(0, 1, { deltaMode: 2 }))).toBe(-400 * WHEEL_GAIN);
  });
});
