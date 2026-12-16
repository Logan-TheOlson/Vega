<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { history } from './undo.svelte';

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

  const describe = (r: { uploaded: number; removed: number; unchanged: number; tooLarge: string[] }) =>
    `Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${r.uploaded} sent, ${r.removed} removed, ${r.unchanged} unchanged.` +
    (r.tooLarge.length ? ` Left out as too large (over 100 MB): ${r.tooLarge.join(', ')}.` : '');
  async function sync(d: Drive) {
    syncing = d.provider; progress = null;
    try { result[d.provider] = describe(await invoke('cloud_sync', { provider: d.provider })); }
    catch (e) { result[d.provider] = `Sync stopped: ${e}. Run it again to carry on.`; }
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
  <p class="muted set-note">Sign in to a drive in your browser. Vega keeps the sign-in in your system keychain, never in the workspace folder. Sync now makes a hidden-named <code>.Vega</code> folder on the drive an exact copy of the workspace. Files you delete here go to the drive's trash, where Google keeps them for 30 days.</p>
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
