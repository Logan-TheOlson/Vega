<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { cloud } from './cloud.svelte';
  import { SYNC_LEGEND } from './cloudsync';

  /** The drive whose sign-in page is open in the browser. */
  let signingIn = $state<string | null>(null);
  onMount(() => cloud.load());

  async function connect(d: (typeof cloud.drives)[number]) {
    signingIn = d.provider;
    await cloud.connect(d);
    signingIn = null;
  }
</script>

<div class="set-block">
  <h3>Cloud accounts</h3>
  <p class="muted set-note">Keep your workspace in step with a drive, both ways. Vega only sees the files it makes there.</p>
  {#each cloud.drives as d (d.provider)}
    <div class="drive">
      <div class="drive-name">
        <b>{d.label}</b>
        {#if d.account}<span class="muted">{d.account}</span>{/if}
      </div>
      <div class="drive-actions">
        {#if d.account}
          {#if d.syncable}<button onclick={() => cloud.sync(d)} disabled={!!cloud.syncing}>{cloud.syncing === d.provider ? (cloud.progress?.total ? `Syncing ${cloud.progress.done} of ${cloud.progress.total}…` : 'Syncing…') : 'Sync now'}</button>{/if}
          <button onclick={() => cloud.disconnect(d)} disabled={cloud.syncing === d.provider}>Disconnect</button>
        {:else if signingIn === d.provider}
          <button onclick={() => invoke('cloud_cancel')}>Cancel</button>
        {:else}
          <button onclick={() => connect(d)} disabled={!d.configured || !!signingIn} title={d.configured ? '' : 'This build of Vega has no sign-in set up for this drive'}>Connect</button>
        {/if}
      </div>
    </div>
    {#if cloud.results[d.provider]}<p class="muted drive-result">{cloud.results[d.provider]}</p>{/if}
  {/each}
  {#if cloud.connected}
    <label class="lrow" title="Syncs when Vega starts, a little after you save, and every few minutes. This setting is for this computer only."><input type="checkbox" checked={cloud.auto} onchange={(e) => cloud.setAuto(e.currentTarget.checked)} />Sync automatically</label>
    <p class="set-sub">The dot beside the refresh button</p>
    <ul class="legend">
      {#each SYNC_LEGEND as l (l.kind)}
        <li><span class="syncdot {l.kind}" aria-hidden="true"></span><span><b>{l.label}.</b> <span class="muted">{l.meaning}</span></span></li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .drive { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
  .drive-name { display: grid; line-height: 1.3; min-width: 0; overflow-wrap: anywhere; }
  .drive-name .muted { font-size: .85em; }
  .drive-actions { display: flex; gap: 8px; }
  .legend { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; font-size: .85rem; }
  .legend li { display: flex; align-items: center; gap: 10px; }
  .legend .syncdot { flex: none; }
  .drive-result { margin: 4px 0 0; font-size: .85em; }
</style>
