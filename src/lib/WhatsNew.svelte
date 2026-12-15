<script lang="ts">
  import { onMount } from 'svelte';
  import { getVersion } from '@tauri-apps/api/app';
  import { invoke } from '@tauri-apps/api/core';
  import { whatsNew } from './whatsnew.svelte';

  /** What changed, in a window of its own: after Vega updates, from the update box, and from Settings → About. */
  onMount(() => { getVersion().then((v) => whatsNew.afterUpdate(v)).catch(() => {}); });
  let dialog = $state<HTMLElement>();
  $effect(() => { if (whatsNew.shown) dialog?.focus(); });
  const all = () => invoke('open_link', { url: 'https://github.com/Logan-TheOlson/Vega/releases' }).catch(() => {});
</script>

{#if whatsNew.shown}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="overlay" onmousedown={(e) => e.target === e.currentTarget && whatsNew.close()}>
    <div bind:this={dialog} class="whatsnew" role="dialog" aria-modal="true" aria-label={whatsNew.shown.title} tabindex="-1" onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); whatsNew.close(); } }}>
      <h3>{whatsNew.shown.title}</h3>
      <div class="wn-body">
        {#each whatsNew.shown.entries as e (e.version)}
          {#if whatsNew.shown.entries.length > 1}<h4>{e.version}</h4>{/if}
          <ul>{#each e.items as item}<li>{item}</li>{/each}</ul>
        {/each}
      </div>
      <div class="wn-actions">
        <button class="update-news" onclick={all}>All releases</button>
        <button class="primary" onclick={() => whatsNew.close()}>Close</button>
      </div>
    </div>
  </div>
{/if}
