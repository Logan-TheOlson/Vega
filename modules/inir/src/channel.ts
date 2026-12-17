/**
 * The two files Vega and the iNiR widgets share (see docs/adr/0003-inir-file-channel.md), in the module's own folder:
 * a Snapshot Vega writes, and an Inbox the widgets append to. Written against the host's file functions so it can be tested.
 */
import type { ModuleFiles } from '../../../src/lib/modules/files';
import type { Snapshot } from '../../../src/lib/snapshot';

export type Files = Pick<ModuleFiles, 'read' | 'write' | 'remove' | 'rename' | 'list'>;

const SNAPSHOT = 'snapshot.json';
const INBOX = 'inbox.jsonl';
/** An inbox being applied. It stays until it is done, so a crash in between loses no tick. */
const TAKING = 'inbox.taking';

export const writeSnapshot = (f: Files, snap: Snapshot) => f.write('own', SNAPSHOT, JSON.stringify(snap));

/** What the widgets have recorded since the last time (and anything an interrupted run left). Call `inboxDone` once applied. */
export async function takeInbox(f: Files): Promise<string> {
  let text = (await f.read('own', TAKING)) ?? '';
  if ((await f.list('own', '')).includes(INBOX)) {
    // A rename claims the file whole: the widgets append to a fresh inbox from then on.
    await f.rename('own', INBOX, `${INBOX}.claimed`);
    const claimed = (await f.read('own', `${INBOX}.claimed`)) ?? '';
    if (text && !text.endsWith('\n')) text += '\n';
    text += claimed;
    await f.write('own', TAKING, text);
    await f.remove('own', `${INBOX}.claimed`);
  }
  return text;
}

export const inboxDone = (f: Files) => f.remove('own', TAKING);

/** Switching off: nothing of the channel is left behind. */
export async function clear(f: Files) {
  for (const n of [SNAPSHOT, INBOX, TAKING, `${INBOX}.claimed`]) await f.remove('own', n);
}
