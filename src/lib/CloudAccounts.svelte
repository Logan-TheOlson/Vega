<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { history } from './undo.svelte';

  type Drive = { provider: string; label: string; configured: boolean; account: string | null };
  let drives = $state<Drive[]>([]);
  /** The drive whose sign-in page is open in the browser. */
  let signingIn = $state<string | null>(null);

  const load = async () => { try { drives = await invoke<Drive[]>('cloud_status'); } catch { drives = []; } };
  onMount(load);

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
  <p class="muted set-note">Sign in to a drive in your browser. Vega keeps the sign-in in your system keychain, never in the workspace folder.</p>
  {#each drives as d (d.provider)}
    <div class="set-actions">
      <span>{d.label}{d.account ? `: ${d.account}` : ''}</span>
      {#if d.account}
        <button onclick={() => disconnect(d)}>Disconnect</button>
      {:else if signingIn === d.provider}
        <button onclick={() => invoke('cloud_cancel')}>Cancel sign-in</button>
      {:else}
        <button onclick={() => connect(d)} disabled={!d.configured || !!signingIn} title={d.configured ? '' : 'This build of Vega has no sign-in set up for this drive'}>Connect {d.label}</button>
      {/if}
    </div>
  {/each}
</div>
