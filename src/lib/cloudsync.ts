/** What a sync run reports (see `Summary` in `sync.rs`). */
export type SyncSummary = {
  uploaded: number;
  downloaded: number;
  removed: number;
  removedHere: number;
  conflicts: number;
  unchanged: number;
  tooLarge: string[];
};

/** Did the run change files in the workspace, so the open notes need reading again? */
export const pulledAnything = (r: SyncSummary) => r.downloaded + r.removedHere + r.conflicts > 0;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One line for Settings: only what happened is listed. */
export function describeSync(r: SyncSummary, at: Date): string {
  const parts = [
    r.uploaded && `${r.uploaded} sent`,
    r.downloaded && `${r.downloaded} received`,
    r.removed && `${r.removed} removed from the drive`,
    r.removedHere && `${r.removedHere} removed here (kept in Deleted by sync)`,
    r.conflicts && `${plural(r.conflicts, 'conflict')} (the drive's version is kept as a conflicted copy)`
  ].filter(Boolean);
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  let line = `Synced ${time}: ${parts.length ? parts.join(', ') : 'nothing to do'}; ${r.unchanged} unchanged.`;
  if (r.tooLarge.length) line += ` Left out as too large (over 100 MB): ${r.tooLarge.join(', ')}.`;
  return line;
}
