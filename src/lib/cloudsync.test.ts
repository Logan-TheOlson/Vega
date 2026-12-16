import { describe, expect, it } from 'vitest';
import { describeSync, pulledAnything, type SyncSummary } from './cloudsync';

const run = (over: Partial<SyncSummary> = {}): SyncSummary => ({ uploaded: 0, downloaded: 0, removed: 0, removedHere: 0, conflicts: 0, unchanged: 0, tooLarge: [], ...over });
const at = new Date(2026, 11, 15, 9, 5);

describe('cloud sync summary', () => {
  it('asks for a reload only when files here changed', () => {
    expect(pulledAnything(run({ uploaded: 3, removed: 1 }))).toBe(false);
    expect(pulledAnything(run({ downloaded: 1 }))).toBe(true);
    expect(pulledAnything(run({ removedHere: 1 }))).toBe(true);
    expect(pulledAnything(run({ conflicts: 1 }))).toBe(true);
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
