<script lang="ts">
  import { layoutStore } from './layout.svelte';
  import { inside } from './keys';
  import { PANELS, type PanelId } from './layout';

  let { labels, disabled = false }: { labels: Record<PanelId, string>; disabled?: boolean } = $props();
  let open = $state(false);
</script>

<svelte:window onclick={(e) => { if (open && !inside(e, '.layoutmenu')) open = false; }}
  onkeydown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); open = false; } }} />

<div class="layoutmenu">
  <button class="lbtn navitem" aria-haspopup="menu" aria-expanded={open && !disabled} {disabled} title={disabled ? 'Layout applies to subject pages' : ''} onclick={() => (open = !open)}>
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M14 4v16M14 12h7" />
    </svg>
    Layout
    {#if layoutStore.locked}<svg class="lockmark" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Locked"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>{/if}
  </button>
  {#if open && !disabled}
    <div class="lmenu" role="menu">
      <label class="lrow"><input type="checkbox" checked={layoutStore.locked} onchange={() => layoutStore.toggleLock()} />Lock layout</label>
      <p class="lhead">Show panels</p>
      {#each PANELS as p (p)}
        <label class="lrow">
          <input type="checkbox" checked={!layoutStore.isHidden(p)} disabled={layoutStore.locked} onchange={() => layoutStore.toggle(p)} />
          {labels[p]}
        </label>
      {/each}
      <p class="lnote">Drag a tab to move a panel: onto another panel's tabs to join it, or to a panel's edge to place it beside or below. Drag the lines between panels to resize.</p>
      <button class="fopt lreset" disabled={layoutStore.locked} onclick={() => { layoutStore.reset(); open = false; }}>Reset to default layout</button>
    </div>
  {/if}
</div>
