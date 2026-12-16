<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { history } from './undo.svelte';
  import { store } from './store.svelte';
  import { describeSync, pulledAnything, type SyncSummary } from './cloudsync';

  type Drive = { provider: string; label: string; configured: boolean; account: string | null };
  let drives = $state<Drive[]>([]);
  /** The drive whose sign-in page is open in the browser. */
  let signingIn = $state<string | null>(null);

  /** The drive being synced, how far it is, and what the last run did. */
  let syncing = $state<string | null>(null);
  let progress = $state<{ done: number; total: number } | null>(null);
  let result = $state<Record<string, string>>({});

  const load = async () => { try { drives = await invoke<Drive[]>('cloud_status'); } catch { drives = []; } };
  onMount(() => {
    load();
    const off = listen<{ done: number; total: number }>('cloud-sync-progress', (e) => (progress = e.payload));
    return () => { off.then((f) => f()); };
  });

  async function sync(d: Drive) {
    syncing = d.provider; progress = null;
    try {
      await store.flushToDisk();
      const r = await invoke<SyncSummary>('cloud_sync', { provider: d.provider });
      if (pulledAnything(r)) await store.reloadFromDisk();
      result[d.provider] = describeSync(r, new Date());
    } catch (e) { result[d.provider] = `Sync stopped: ${e}. Run it again to carry on.`; }
    syncing = null;
  }

  async function connect(d: Drive) {
    signingIn = d.provider;
    try { await invoke('cloud_connect', { provider: d.provider }); history.notify(`Connected to ${d.label}`); }
    catch (e) { history.notify(`${e}`, 10000); }
    signingIn = null;
    await load();
  }
  async function disconnect(d: Drive) {
    try { await invoke('cloud_disconnect', { provider: d.provider }); } catch (e) { history.notify(`${e}`, 10000); }
    await load();
  }
</script>

<div class="set-block">
  <h3>Cloud accounts</h3>
  <p class="muted set-note">Sign in to a drive in your browser. Vega keeps the sign-in in your system keychain, never in the workspace folder. Sync now keeps a <code>Vega</code> folder on the drive and this workspace in step, both ways. A file deleted on one side goes to a trash on the other (the drive's own, or <b>Deleted by sync</b> in the workspace). If both sides changed the same file, the drive's version is kept beside yours as a <i>conflicted copy</i>. Files added by hand in Google Drive's website are not seen.</p>
  {#each drives as d (d.provider)}
    <div class="set-actions">
      <span>{d.label}{d.account ? `: ${d.account}` : ''}</span>
      {#if d.account}
        <button onclick={() => sync(d)} disabled={!!syncing}>{syncing === d.provider ? (progress?.total ? `Syncing ${progress.done} of ${progress.total}…` : 'Syncing…') : 'Sync now'}</button>
        <button onclick={() => disconnect(d)} disabled={syncing === d.provider}>Disconnect</button>
      {:else if signingIn === d.provider}
        <button onclick={() => invoke('cloud_cancel')}>Cancel sign-in</button>
      {:else}
        <button onclick={() => connect(d)} disabled={!d.configured || !!signingIn} title={d.configured ? '' : 'This build of Vega has no sign-in set up for this drive'}>Connect {d.label}</button>
      {/if}
    </div>
    {#if result[d.provider]}<p class="muted set-path">{result[d.provider]}</p>{/if}
  {/each}
</div>
