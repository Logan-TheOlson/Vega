<script lang="ts">
  import Timeline from './Timeline.svelte';
  import DatesList from './DatesList.svelte';
  import { store } from './store.svelte';
  import { nav } from './nav.svelte';

  /** Important dates: what's coming up (tasks and dates together), with the full list of dates under it. */
  let { subjectId }: { subjectId: string } = $props();

  let showAll = $state(false);
  let focus = $state<{ id: string } | null>(null); // (a new object each time, so asking for the same date again works)
  // The day line can ask for one of this subject's dates to be opened.
  $effect(() => {
    const id = nav.take('date', subjectId);
    if (!id) return;
    showAll = true;
    focus = { id };
  });
  const count = $derived(store.events.filter((e) => e.subjectId === subjectId).length);
</script>

<div class="dates-panel">
  <Timeline {subjectId} />
  <button class="alldates" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>
    {showAll ? '▾' : '▸'} All dates ({count})
  </button>
  {#if showAll}<DatesList {subjectId} {focus} />{/if}
</div>
