import type { Change, Entry, WorkspaceDisk } from './workspacedisk';

/** For tests: a workspace folder in memory, with the same rules for renames, deletes and writes as the Rust side. */
export class MemoryWorkspace implements WorkspaceDisk {
  files = new Map<string, string>();
  legacy = '';
  async read(): Promise<Entry[]> { return [...this.files].map(([path, content]) => ({ path, content })); }
  async write(renames: [string, string][], changes: Change[]) {
    for (const [from, to] of renames) for (const [k, v] of [...this.files]) if (k.startsWith(`${from}/`)) { this.files.delete(k); this.files.set(`${to}/${k.slice(from.length + 1)}`, v); }
    for (const c of changes) { if (c.content === null) this.files.delete(c.path); else this.files.set(c.path, c.content); }
  }
  async readLegacy() { return this.legacy; }
  async migrateFiles(items: { id: string }[]): Promise<[string, string][]> { return items.map((i) => [i.id, `moved-${i.id}.pdf`]); }
  async finishMigration() { this.legacy = ''; }
  async setLocation() {}
}
