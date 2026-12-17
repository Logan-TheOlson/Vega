import { invoke } from '@tauri-apps/api/core';

/** "own": the module's folder in the app's data. "config": the user's config folder, only the folders its manifest asked for (`access.config`). */
export type Root = 'own' | 'config';

/** A module's way to the disk (see `module_files.rs` for what is allowed). Paths are relative and plain: no `..`. */
export function moduleFiles(id: string) {
  const call = <T>(op: string, root: Root, path: string, extra: { text?: string; to?: string } = {}) => invoke<T>('module_files', { id, op, root, path, ...extra });
  return {
    /** The text of a file, or null when there is none. */
    read: (root: Root, path: string) => call<string | null>('read', root, path),
    write: (root: Root, path: string, text: string) => call<null>('write', root, path, { text }),
    /** Removes a file or a folder; fine when it is not there. */
    remove: (root: Root, path: string) => call<null>('remove', root, path),
    rename: (root: Root, from: string, to: string) => call<null>('rename', root, from, { to }),
    list: (root: Root, path: string) => call<string[]>('list', root, path),
    isDir: (root: Root, path: string) => call<boolean>('dir', root, path),
    /** The full path, for a program that is not Vega to find the file by. */
    path: (root: Root, path: string) => call<string>('path', root, path)
  };
}

export type ModuleFiles = ReturnType<typeof moduleFiles>;
