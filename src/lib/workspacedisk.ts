import { invoke } from '@tauri-apps/api/core';

/** One file's new text, or null to delete it. Paths are relative to the workspace folder. */
export type Change = { path: string; content: string | null };
export type Entry = { path: string; content: string };

/** What the workspace folder is read from and written to: the Rust commands, or (in tests) memory. */
export type WorkspaceDisk = {
  /** Every text file in the folder. */
  read(): Promise<Entry[]>;
  /** Renames folders, then applies the changes in the order given. */
  write(renames: [string, string][], changes: Change[]): Promise<void>;
  /** The old single-file data, or an empty string if there is none. */
  readLegacy(): Promise<string>;
  /** Moves attached files into their subjects' new folders; returns each one's new name. */
  migrateFiles(items: { id: string; dir: string; name: string }[]): Promise<[string, string][]>;
  /** Sets the old single file aside, once everything was written. */
  finishMigration(): Promise<void>;
  /** Points the app at another workspace folder. */
  setLocation(path: string): Promise<void>;
};

export const tauriWorkspaceDisk: WorkspaceDisk = {
  read: () => invoke<Entry[]>('read_workspace'),
  write: async (renames, changes) => { await invoke('write_workspace', { renames, changes }); },
  readLegacy: () => invoke<string>('read_legacy'),
  migrateFiles: (items) => invoke<[string, string][]>('migrate_files', { items }),
  finishMigration: async () => { await invoke('finish_migration'); },
  setLocation: async (path) => { await invoke('set_workspace_location', { path }); }
};
