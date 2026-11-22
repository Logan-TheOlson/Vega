<script lang="ts">
  import { store } from './store.svelte';
  import { eventOccurrences, formatTime } from './model';

  /** The dates (exams, class meetings, …) from every subject that fall on one day. */
  let { date, onopen }: { date: string; onopen?: (subjectId: string) => void } = $props();

  const items = $derived(
    store.events
      .filter((e) => eventOccurrences(e, date, date).length > 0)
      .toSorted((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title))
  );
</script>

{#if items.length}
  <section class="dayevents" aria-label="Dates on this day">
    {#each items as e (e.id)}
      {@const s = store.subject(e.subjectId)}
      <button class="dayev" style:--c={s?.color ?? 'var(--accent)'} onclick={() => onopen?.(e.subjectId)} title="Open {s?.name ?? 'subject'}">
        <span class="evbar"></span>
        <span class="evtext">
          <span class="title">{e.title}</span>
          <span class="subtitle">{s?.name ?? ''}{e.time ? ` · ${formatTime(e.time)}` : ''}</span>
        </span>
      </button>
    {/each}
  </section>
{/if}
