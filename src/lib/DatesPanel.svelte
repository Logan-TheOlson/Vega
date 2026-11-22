<script lang="ts">
  import Timeline from './Timeline.svelte';
  import Events from './Events.svelte';
  import { store } from './store.svelte';

  /** Important dates: what's coming up (tasks and dates together), with the full list of dates under it. */
  let { subjectId }: { subjectId: string } = $props();

  let showAll = $state(false);
  const count = $derived(store.events.filter((e) => e.subjectId === subjectId).length);
</script>

<div class="dates-panel">
  <Timeline {subjectId} />
  <button class="alldates" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>
    {showAll ? '▾' : '▸'} All dates ({count})
  </button>
  {#if showAll}<Events {subjectId} />{/if}
</div>
