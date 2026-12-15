/** The release notes: `CHANGELOG.md` read into versions and their lines. Pure, so it is easy to test (the dialog is `WhatsNew.svelte`). */
export type Entry = { version: string; items: string[] };

const nums = (v: string) => v.split('.').map((n) => parseInt(n, 10) || 0);
/** Negative when version `a` is older than `b`, positive when newer (three numbers each). */
export function compare(a: string, b: string): number {
  const [x, y] = [nums(a), nums(b)];
  for (let i = 0; i < 3; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; }
  return 0;
}

/** The lines of a list: what follows `- ` or `* ` at the start of a line. */
export const bullets = (md: string): string[] => md.split('\n').map((l) => /^\s*[-*]\s+(.+?)\s*$/.exec(l)?.[1]).filter((l): l is string => !!l);

/** The versions in the changelog (a `## 0.2.1` heading starts each), in the order written. */
export function parseChangelog(md: string): Entry[] {
  const out: Entry[] = [];
  let body: string[] = [];
  let version: string | null = null;
  const close = () => { if (version) out.push({ version, items: bullets(body.join('\n')) }); };
  for (const line of md.split('\n')) {
    const h = /^##\s+v?(\d+\.\d+\.\d+)\b/.exec(line);
    if (h) { close(); version = h[1]; body = []; } else body.push(line);
  }
  close();
  return out.filter((e) => e.items.length);
}

/** What changed after `from` up to and including `to`, newest first (everything up to `to` when `from` is not known). */
export function entriesBetween(entries: Entry[], from: string | null, to: string): Entry[] {
  return entries.filter((e) => compare(e.version, to) <= 0 && (from === null || compare(e.version, from) > 0)).sort((a, b) => compare(b.version, a.version));
}
