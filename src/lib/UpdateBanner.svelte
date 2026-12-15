<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { updater } from './update.svelte';
  import { whatsNew } from './whatsnew.svelte';
  import { bullets } from './whatsnew';
  /** What's new in the version on offer, from its release notes: in the app when it came with some, else on its page. */
  function news() {
    const items = bullets(updater.notes);
    if (items.length) whatsNew.show(`Vega ${updater.version}`, [{ version: updater.version, items }]);
    else invoke('open_link', { url: `https://github.com/Logan-TheOlson/Vega/releases/tag/v${updater.version}` }).catch(() => {});
  }

  /** A new version, offered at the bottom right: Update downloads it, then you choose when to restart. */
  onMount(() => updater.start());
  const show = $derived(!updater.hidden && !!updater.version && ['available', 'downloading', 'ready', 'error'].includes(updater.status));
</script>

{#if show}
  <aside class="update" role="status" aria-live="polite">
    <b>{updater.status === 'ready' ? `${updater.modulesOnly ? '' : 'Vega '}${updater.version} is ready` : `${updater.modulesOnly ? '' : 'Vega '}${updater.version} is available`}</b>
    {#if updater.status === 'downloading'}
      <div class="pbar" role="progressbar" aria-valuenow={Math.round(updater.progress * 100)} aria-valuemin="0" aria-valuemax="100"><span style:width="{Math.max(4, updater.progress * 100)}%"></span></div>
      <p class="muted">Downloading…</p>
    {:else if updater.status === 'ready'}
      <p class="muted">Restart to finish updating. Your notes are saved first.</p>
    {:else if updater.status === 'error'}
      <p class="update-err">{updater.error}</p>
    {/if}
    <div class="update-actions">
      {#if updater.status === 'available'}<button class="primary" onclick={() => updater.download()}>Update</button>
      {:else if updater.status === 'ready'}<button class="primary" onclick={() => updater.restart()}>Restart now</button>{/if}
      {#if updater.status !== 'downloading'}<button onclick={() => updater.later()}>Later</button>{/if}
      {#if !updater.modulesOnly}<button class="update-news" onclick={news}>What's new</button>{/if}
    </div>
  </aside>
{/if}
