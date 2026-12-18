<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { cloud } from './cloud.svelte';
  import { SYNC_LEGEND, SYNC_LEVELS } from './cloudsync';
  import ProviderIcon from './ProviderIcon.svelte';
  import StepSlider from './StepSlider.svelte';

  /** The drive whose sign-in page is open in the browser. */
  let signingIn = $state<string | null>(null);
  onMount(() => cloud.load());

  /** WebDAV has no sign-in page: its address, name and password are asked for here and tried before they are kept. */
  let dav = $state({ open: false, url: '', user: '', pass: '', busy: false });
  async function connectDav() {
    dav.busy = true;
    if (await cloud.connectWebdav(dav.url, dav.user, dav.pass)) dav = { open: false, url: '', user: '', pass: '', busy: false };
    dav.busy = false;
  }

  async function connect(d: (typeof cloud.drives)[number]) {
    signingIn = d.provider;
    await cloud.connect(d);
    signingIn = null;
  }
</script>

<div class="set-block">
  <h3>Cloud accounts</h3>
  <p class="muted set-note">Keep your workspace in step with a drive, both ways. Vega only sees the files it makes there.</p>
  <div class="cols">
   <div class="list">
  <div class="drives">
  {#each cloud.drives as d (d.provider)}
   <div class="card">
    <div class="drive">
      <ProviderIcon provider={d.provider} />
      <div class="drive-name">
        <b>{d.label}</b>
        {#if d.account}<span class="muted">{d.account}</span>{/if}
      </div>
      {#if cloud.results[d.provider]}{@const r = cloud.results[d.provider]}<span class="drive-result muted" class:failed={r.failed} title={r.full}>{r.short}</span>{/if}
      <div class="drive-actions">
        {#if d.account}
          {#if d.syncable}<button onclick={() => cloud.sync(d)} disabled={!!cloud.syncing}>{cloud.syncing === d.provider ? (cloud.progress?.total ? `Syncing ${cloud.progress.done} of ${cloud.progress.total}…` : 'Syncing…') : 'Sync now'}</button>{/if}
          <button onclick={() => cloud.disconnect(d)} disabled={cloud.syncing === d.provider}>Disconnect</button>
        {:else if signingIn === d.provider}
          <button onclick={() => invoke('cloud_cancel')}>Cancel</button>
        {:else if d.provider === 'webdav'}
          <button onclick={() => (dav.open = !dav.open)}>{dav.open ? 'Cancel' : 'Connect'}</button>
        {:else}
          <button onclick={() => connect(d)} disabled={!d.configured || !!signingIn} title={d.configured ? '' : 'This build of Vega has no sign-in set up for this drive'}>Connect</button>
        {/if}
      </div>
    </div>
    {#if d.provider === 'webdav' && dav.open && !d.account}
      <form class="dav" onsubmit={(e) => { e.preventDefault(); connectDav(); }}>
        <input type="url" placeholder="Folder address, e.g. https://cloud.example.com/remote.php/dav/files/you/" bind:value={dav.url} required autocomplete="off" />
        <input type="text" placeholder="User name" bind:value={dav.user} required autocomplete="off" />
        <input type="password" placeholder="Password (an app password, if the server has them)" bind:value={dav.pass} required autocomplete="off" />
        <p class="muted set-note">Vega keeps a folder called Vega there. The password is kept in your system keychain, not in the workspace. Deleted files go to a folder called Vega trash.</p>
        <button disabled={dav.busy}>{dav.busy ? 'Trying…' : 'Connect'}</button>
      </form>
    {/if}
   </div>
  {/each}
  </div>
   </div>
  {#if cloud.connected}
   <div class="status">
    <div>
    <p class="set-sub" title="How soon Vega syncs by itself. It also syncs when it starts and when you come back online. This setting is for this computer only.">Sync automatically</p>
    <StepSlider horizontal label="Sync automatically" steps={SYNC_LEVELS.map((l) => l.label)} value={cloud.level} onchange={(i) => cloud.setLevel(i)} />
    </div>
    <div>
    <p class="set-sub status-title">Sync status</p>
    <ul class="legend">
      {#each SYNC_LEGEND as l (l.kind)}
        <li><span class="syncdot {l.kind}" aria-hidden="true"></span><span><b>{l.label}.</b> <span class="muted">{l.meaning}</span></span></li>
      {/each}
    </ul>
    </div>
   </div>
  {/if}
  </div>
</div>

<style>
  .list { display: flex; flex-direction: column; }
  .list .drives { flex: 1; align-content: stretch; }
  .cols { display: grid; grid-template-columns: minmax(0, 860px) minmax(220px, 1fr); gap: 28px; align-items: stretch; }
  @media (max-width: 1100px) { .cols { grid-template-columns: minmax(0, 1fr); } }
  .status { display: flex; flex-direction: column; justify-content: space-between; gap: 16px; }
  .status { margin-top: 12px; }
  .drives { display: grid; gap: 8px; margin-top: 12px; max-width: 860px; padding: 8px; border-radius: 14px; background: rgba(127, 127, 127, .09); }
  .card { display: flex; flex-direction: column; justify-content: center; padding: 12px 14px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line); }
  .drive { display: flex; align-items: center; gap: 12px; }
  .drive-actions { flex: none; }
  .drive-result { text-align: right; font-size: .85em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .drive-result.failed { color: var(--danger, #c0392b); }
  .drive-name { display: grid; line-height: 1.3; min-width: 0; flex: 1 1 auto; overflow-wrap: anywhere; }
  .drive-name .muted { font-size: .85em; }
  .drive-actions { display: flex; gap: 8px; }
  .card .dav { margin-top: 12px; }
  .dav { display: grid; gap: 8px; margin-top: 8px; max-width: 480px; }
  .dav button { justify-self: start; }
  .legend { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; font-size: .85rem; }
  .legend li { display: grid; grid-template-columns: 24px minmax(0, 1fr); align-items: center; column-gap: 8px; white-space: nowrap; }
  .legend .syncdot { justify-self: center; }
  .legend li > span:last-child { overflow: hidden; text-overflow: ellipsis; }
  .legend .syncdot { flex: none; }
</style>
