<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { cloud } from './cloud.svelte';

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
  <p class="muted set-note">Sign in to a drive in your browser. Vega keeps the sign-in in your system keychain, never in the workspace folder. Sync keeps a <code>Vega</code> folder on the drive and this workspace in step, both ways. A file deleted on one side goes to a trash on the other (the drive's own, or <b>Deleted by sync</b> in the workspace). If both sides changed the same file, the drive's version is kept beside yours as a <i>conflicted copy</i>. Files added by hand in Google Drive's website are not seen.</p>
  {#each cloud.drives as d (d.provider)}
    <div class="set-actions">
      <span>{d.label}{d.account ? `: ${d.account}` : ''}</span>
      {#if d.account}
        {#if d.syncable}<button onclick={() => cloud.sync(d)} disabled={!!cloud.syncing}>{cloud.syncing === d.provider ? (cloud.progress?.total ? `Syncing ${cloud.progress.done} of ${cloud.progress.total}…` : 'Syncing…') : 'Sync now'}</button>{/if}
        <button onclick={() => cloud.disconnect(d)} disabled={cloud.syncing === d.provider}>Disconnect</button>
      {:else if signingIn === d.provider}
        <button onclick={() => invoke('cloud_cancel')}>Cancel sign-in</button>
      {:else}
        <button onclick={() => connect(d)} disabled={!d.configured || !!signingIn} title={d.configured ? '' : 'This build of Vega has no sign-in set up for this drive'}>Connect {d.label}</button>
      {/if}
    </div>
    {#if d.account && !d.syncable}<p class="muted set-path">Signed in. Syncing with {d.label} is coming.</p>{/if}
    {#if cloud.results[d.provider]}<p class="muted set-path">{cloud.results[d.provider]}</p>{/if}
  {/each}
  {#if cloud.connected}
    <label class="lrow"><input type="checkbox" checked={cloud.auto} onchange={(e) => cloud.setAuto(e.currentTarget.checked)} /> Sync automatically (when you start Vega, a little after you save, and every few minutes) <span class="muted">· this computer only</span></label>
  {/if}
</div>
