import { nativeFiles } from './nativeFiles';
import { parseData, type Data } from './model';
import { uniqueAttachmentNames } from './workspace';
import type { Workspace } from './workspace.svelte';
import type { Pictures } from './pictures';
import { settingsSync } from './settingsSync.svelte';
import { history } from './undo.svelte';
import { clock } from './clock.svelte';
import { plural } from './plural';

/** What a backup needs from the store: the workspace, the pictures, the data as it is, and a way to replace all of it. */
export interface BackupContext {
  workspace: Workspace;
  pictures: Pictures;
  snapshot(): Data;
  replaceAll(d: Data): void;
}

/** The data for a backup: one file, so pictures are put back into the note text. */
const backupSnapshot = async (c: BackupContext, snap: Data = c.snapshot()): Promise<Data> => ({ ...snap, notes: await c.pictures.inlineNotes(snap.notes) });

/** A one-time copy of the whole workspace (notes, settings, files, pictures) as a zip file, wherever the user puts it. */
export async function backupWorkspace(c: BackupContext) {
  try {
    await c.workspace.flush();
    await settingsSync.flush();
    const path = await nativeFiles.pickZipPath(`vega-workspace-${clock.today}.zip`);
    if (!path) return;
    await c.workspace.serial(() => nativeFiles.backupWorkspace(path));
    history.notify('Workspace saved as a zip');
  } catch (e) {
    history.notify(`Could not save the zip: ${e}`, 10000);
  }
}

/** Replaces everything with an old `.json` backup, after asking; the previous data is kept for undo and on disk. */
export async function importBackup(c: BackupContext) {
  const { workspace, pictures } = c;
  if (!workspace.writable) {
    history.notify("Vega couldn't read your data file, so importing is turned off to protect it.", 10000);
    return;
  }
  try {
    const path = await nativeFiles.pickBackupPath();
    if (!path) return;
    const incoming = parseData(await nativeFiles.readBackup(path));
    const summary = `${plural(incoming.tasks.length, 'task')}, ${plural(incoming.subjects.length, 'subject')}, ${plural(incoming.notes.length, 'note')}, ${plural(incoming.attachments.length, 'file or link')}`;
    if (!(await nativeFiles.confirmReplace(summary))) return;
    await workspace.flush();
    const prev = c.snapshot();
    await nativeFiles.savePreImport(JSON.stringify(await backupSnapshot(c, prev)));
    // The files of a subject share one folder, so their names must not clash.
    uniqueAttachmentNames(incoming);
    const dirs = workspace.planDirs(incoming.subjects);
    const items = incoming.attachments.filter((a) => a.kind === 'file').map((a) => ({ id: a.id, dir: dirs.get(a.subjectId)!, name: a.name }));
    let missing: string[] = [];
    if (items.length) missing = await workspace.serial(() => nativeFiles.importBackupFiles(path, items));
    workspace.adoptDirs(dirs);
    await pictures.externalize(incoming.notes, (id) => dirs.get(id));
    // Files that came with neither the backup nor this computer can't be opened, so their entries are dropped.
    if (missing.length) incoming.attachments = incoming.attachments.filter((a) => !missing.includes(a.id));
    c.replaceAll(incoming);
    const lost = missing.length ? `; ${plural(missing.length, 'file')} not found beside the backup, so left out` : '';
    history.record(() => c.replaceAll(prev), `Backup imported (${summary})${lost}`, 10000);
  } catch (e) {
    history.notify(`Could not import backup: ${e}`, 10000);
  }
}
