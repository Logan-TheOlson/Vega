import { describe, expect, it } from 'vitest';
import { describeSync, pulledAnything, shortSync, type SyncSummary } from './cloudsync';

const run = (over: Partial<SyncSummary> = {}): SyncSummary => ({ uploaded: 0, downloaded: 0, removed: 0, removedHere: 0, conflicts: 0, unchanged: 0, tooLarge: [], ...over });
const at = new Date(2026, 11, 15, 9, 5);

describe('cloud sync summary', () => {
  it('asks for a reload only when files here changed', () => {
    expect(pulledAnything(run({ uploaded: 3, removed: 1 }))).toBe(false);
    expect(pulledAnything(run({ downloaded: 1 }))).toBe(true);
    expect(pulledAnything(run({ removedHere: 1 }))).toBe(true);
    expect(pulledAnything(run({ conflicts: 1 }))).toBe(true);
  });
  it('has a short form that fits one line', () => {
    expect(shortSync(run({ unchanged: 5 }), at)).toMatch(/^Synced \S+( \S+)?$/);
    expect(shortSync(run({ uploaded: 2, downloaded: 1, conflicts: 2 }), at)).toContain('3 changed · 2 conflicts');
    expect(shortSync(run({ tooLarge: ['a', 'b'] }), at)).toContain('2 too large');
  });
  it('lists only what happened', () => {
    expect(describeSync(run({ unchanged: 5 }), at)).toContain('nothing to do; 5 unchanged.');
    const line = describeSync(run({ uploaded: 2, downloaded: 1, conflicts: 2, unchanged: 7 }), at);
    expect(line).toContain('2 sent, 1 received, 2 conflicts');
    expect(line).not.toContain('removed');
  });
  it('names files that were left out', () => {
    expect(describeSync(run({ tooLarge: ['big.mov'] }), at)).toContain('big.mov');
  });
});

import { SYNC_LEGEND, Scheduler, isOffline, syncStatus, type Timers } from './cloudsync';

/** Timers that only move when told to. */
function fakeTimers() {
  let now = 0, next = 1;
  const pending = new Map<number, { at: number; fn: () => void }>();
  const timers: Timers = { set: (fn, ms) => { pending.set(next, { at: now + ms, fn }); return next++; }, clear: (h) => void pending.delete(h as number) };
  const advance = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = [...pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      now = due[1].at; pending.delete(due[0]); due[1].fn();
      await Promise.resolve();
    }
    now = end;
    await new Promise((r) => setTimeout(r, 0));
  };
  return { timers, advance };
}

function scheduler(over: Partial<ConstructorParameters<typeof Scheduler>[0]> = {}) {
  const t = fakeTimers();
  const log = { runs: 0, active: true, online: true, finish: [] as (() => void)[] };
  const s = new Scheduler({ run: () => new Promise<void>((r) => { log.runs++; log.finish.push(r); }), active: () => log.active, online: () => log.online, timers: t.timers, debounceMs: 1000, intervalMs: 10_000, startMs: 500, ...over });
  const finishAll = async () => { log.finish.splice(0).forEach((f) => f()); await new Promise((r) => setTimeout(r, 0)); };
  return { s, t, log, finishAll };
}

describe('scheduler', () => {
  it('syncs shortly after launch and then on a timer', async () => {
    const { s, t, log, finishAll } = scheduler();
    s.start();
    await t.advance(499); expect(log.runs).toBe(0);
    await t.advance(1); expect(log.runs).toBe(1);
    await finishAll();
    await t.advance(10_000); expect(log.runs).toBe(2);
  });
  it('waits for saving to go quiet before syncing', async () => {
    const { s, t, log } = scheduler();
    s.saved(); await t.advance(800);
    s.saved(); await t.advance(800); expect(log.runs).toBe(0);
    await t.advance(200); expect(log.runs).toBe(1);
  });
  it('can be set so that saving starts nothing, and to look for changes at another pace', async () => {
    const { s, t, log, finishAll } = scheduler();
    s.start(); s.setTiming(0, 2_000);
    s.saved(); await t.advance(1_900); expect(log.runs).toBe(1); // (the launch sync only: saving started nothing)
    await finishAll();
    await t.advance(2_000); expect(log.runs).toBe(2);
    s.setTiming(500, 2_000); await finishAll();
    s.saved(); await t.advance(500); expect(log.runs).toBe(3);
  });
  it('never runs two syncs at once, but goes once more if asked meanwhile', async () => {
    const { s, log, finishAll } = scheduler();
    s.request(); s.request(); s.request();
    expect(log.runs).toBe(1);
    await finishAll();
    expect(log.runs).toBe(2);
    await finishAll();
    expect(log.runs).toBe(2);
  });
  it('does nothing while offline or switched off, and resumes when asked again', async () => {
    const { s, log } = scheduler();
    log.online = false; s.request(); expect(log.runs).toBe(0);
    log.online = true; log.active = false; s.request(); expect(log.runs).toBe(0);
    log.active = true; s.request(); expect(log.runs).toBe(1);
  });
  it('stops all timers', async () => {
    const { s, t, log } = scheduler();
    s.start(); s.saved(); s.stop();
    await t.advance(60_000);
    expect(log.runs).toBe(0);
  });
  it('keeps going after a run throws', async () => {
    const { s, log } = scheduler({ run: async () => { throw new Error('x'); } });
    expect(() => { s.request(); s.request(); }).not.toThrow();
    expect(log.runs).toBe(0);
  });
});

describe('sync status', () => {
  const base = { connected: true, auto: true, syncing: false, offline: false, error: '', last: new Date(2026, 11, 15, 9, 5) };
  it('shows nothing without an account', () => expect(syncStatus({ ...base, connected: false }).kind).toBe('none'));
  it('ranks syncing over errors over offline over off', () => {
    expect(syncStatus({ ...base, syncing: true, error: 'x' }).kind).toBe('syncing');
    expect(syncStatus({ ...base, error: 'x', offline: true }).kind).toBe('error');
    expect(syncStatus({ ...base, offline: true, auto: false }).kind).toBe('offline');
    expect(syncStatus({ ...base, auto: false }).kind).toBe('off');
    expect(syncStatus(base)).toMatchObject({ kind: 'idle', label: 'Synced' });
  });
  it('says what the error was', () => expect(syncStatus({ ...base, error: 'disk full' }).detail).toContain('disk full'));
  it('knows the offline message', () => {
    expect(isOffline('Could not reach Google Drive. Are you online?')).toBe(true);
    expect(isOffline('Google Drive refused (403).')).toBe(false);
  });
});

describe('sync legend', () => {
  it('explains every state the dot can show, once', () => {
    const kinds = SYNC_LEGEND.map((l) => l.kind).sort();
    expect(kinds).toEqual(['error', 'idle', 'off', 'offline', 'syncing']);
  });
});
