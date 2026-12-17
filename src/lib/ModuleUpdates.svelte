<script lang="ts">
  import { modules } from './modules/modules.svelte';
  import { updater } from './update.svelte';

  /** Newer modules, offered on their own at the bottom right. They install in place (no restart). When an app update is on offer it brings them along instead. */
  let hiddenFor = $state('');
  const key = $derived(modules.updates.map((e) => `${e.id}@${e.version}`).join(','));
  const appBusy = $derived(['available', 'downloading', 'ready'].includes(updater.status) && !updater.hidden);
  const show = $derived(!!key && hiddenFor !== key && !appBusy);
</script>

{#if show}
  <aside class="update" role="status" aria-live="polite">
    <b>{modules.updates.length === 1 ? `${modules.updates[0].name} ${modules.updates[0].version}` : `${modules.updates.length} module updates`} {modules.updates.length === 1 ? 'is' : 'are'} available</b>
    {#if modules.updates.length > 1}<p class="muted">{modules.updates.map((e) => `${e.name} ${e.version}`).join(', ')}</p>{/if}
    {#if modules.updating}<p class="muted">Updating…</p>
    {:else}<p class="muted">No restart needed.</p>{/if}
    {#if modules.late.length}<p class="update-err">Could not update {modules.late.join(', ')}.</p>{/if}
    <div class="update-actions">
      <button class="primary" onclick={() => void modules.updateNow()} disabled={modules.updating}>Update</button>
      {#if !modules.updating}<button onclick={() => (hiddenFor = key)}>Later</button>{/if}
    </div>
  </aside>
{/if}
