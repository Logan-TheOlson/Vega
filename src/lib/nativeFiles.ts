import { invoke } from '@tauri-apps/api/core';
import { ask, open, save } from '@tauri-apps/plugin-dialog';

/**
 * Everything the store asks of the computer outside the app's data: the file commands, the system's file pickers and
 * its confirmation box. One place to see them, and one place to fake in a test. (Calls that touch the workspace folder
 * still go through `Workspace.serial`, which is the caller's job.)
 */
export const nativeFiles = {
  // commands
  backupWorkspace: (path: string) => invoke('backup_workspace', { path }),
  readBackup: (path: string) => invoke<string>('read_backup', { path }),
  savePreImport: (json: string) => invoke('save_pre_import', { json }),
  /** Copies the files a backup brought along into their folders; resolves to the ids it could not find. */
  importBackupFiles: (path: string, items: { id: string; dir: string; name: string }[]) => invoke<string[]>('import_backup_files', { path, items }),
  addFile: (dir: string, source: string) => invoke<{ name: string; size: number }>('add_file', { dir, source }),
  trashFile: (dir: string, name: string) => invoke('trash_file', { dir, name }),
  restoreFile: (dir: string, name: string) => invoke('restore_file', { dir, name }),
  openFile: (dir: string, name: string) => invoke('open_file', { dir, name }),
  openLink: (url: string) => invoke('open_link', { url }),
  openSubjectFolder: (dir: string) => invoke('open_subject_folder', { dir }),

  // dialogs
  /** Where to save a zip, or null if the user cancelled. */
  pickZipPath: (defaultPath: string) => save({ title: 'Save a zip of the workspace', defaultPath, filters: [{ name: 'Zip file', extensions: ['zip'] }] }),
  /** The backup file to import, or null. */
  pickBackupPath: async (): Promise<string | null> => {
    const path = await open({ title: 'Import Vega backup', multiple: false, directory: false, filters: [{ name: 'Vega backup', extensions: ['json'] }] });
    return !path || Array.isArray(path) ? null : path;
  },
  /** The files to attach, or null. */
  pickFiles: async (): Promise<string[] | null> => {
    const picked = await open({ title: 'Add files', multiple: true, directory: false });
    return !picked ? null : Array.isArray(picked) ? picked : [picked];
  },
  confirmReplace: (summary: string) => ask(`Replace your current data with this backup?\n\nThe backup contains ${summary}. A copy of your current data is kept, and you can undo this right after.`, {
    title: 'Import backup', kind: 'warning', okLabel: 'Replace', cancelLabel: 'Cancel'
  })
};
