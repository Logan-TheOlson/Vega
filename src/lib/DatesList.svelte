<script lang="ts">
  import { clock } from './clock.svelte';
  import { store, ymd } from './store.svelte';
  import DateEditor from './DateEditor.svelte';
  import { formatDue, formatTime, nextDateOccurrence, repeatLabel, type SubjectDate } from './model';

  let { subjectId, focus = null }: { subjectId: string; focus?: { id: string } | null } = $props();

  let openId = $state<string | null>(null);
  let creating = $state(false);
  const today = $derived(clock.today);

  const mine = $derived(store.events.filter((e) => e.subjectId === subjectId));
  // Dates that still have an occurrence coming up, soonest first; finished ones go underneath.
  const upcoming = $derived(
    mine
      .map((e) => ({ e, next: nextDateOccurrence(e, today) }))
      .filter((x): x is { e: SubjectDate; next: string } => x.next !== null)
      .toSorted((a, b) => a.next.localeCompare(b.next) || (a.e.time ?? '').localeCompare(b.e.time ?? ''))
  );
  const past = $derived(
    mine.filter((e) => nextDateOccurrence(e, today) === null).toSorted((a, b) => b.date.localeCompare(a.date))
  );
  let showPast = $state(false);

  const open = (id: string) => { creating = false; openId = id; };
  $effect(() => { if (focus) open(focus.id); });
</script>

{#snippet row(e: SubjectDate, next: string | null)}
  <li class="task event" class:editing={openId === e.id} class:open={openId === e.id}>
    {#if openId === e.id}
      <DateEditor dateId={e.id} onclose={() => (openId = null)} />
    {:else}
      <div class="trow">
        <button class="tmain" onclick={() => open(e.id)}>
          <span class="title">{e.title}</span>
          <span class="subtitle">
            {next ? formatDue(next) : formatDue(e.date)}{e.time ? ` · ${formatTime(e.time)}` : ''}{e.repeat ? ` · ${repeatLabel(e.repeat)}` : ''}
          </span>
          {#if e.description}<span class="subtitle">{e.description}</span>{/if}
        </button>
        {#if e.repeat}<span class="rep" title={repeatLabel(e.repeat)} role="img" aria-label={repeatLabel(e.repeat)}>↻</span>{/if}
        <button class="x" onclick={() => store.removeDate(e.id)} aria-label="Delete {e.title}">✕</button>
      </div>
    {/if}
  </li>
{/snippet}

<section class="panel">
  <h2 class="thead">
    Dates
    <button class="primary addbtn" onclick={() => { openId = null; creating = true; }}>＋ Add date</button>
  </h2>

  <ul class="list">
    {#if creating}
      <li class="task open editing"><DateEditor {subjectId} onclose={() => (creating = false)} /></li>
    {/if}
    {#each upcoming as { e, next } (e.id)}{@render row(e, next)}{/each}
    {#if !upcoming.length && !creating}
      <li class="empty">Nothing coming up. Add exams, deadlines, or your class times.</li>
    {/if}
  </ul>

  {#if past.length}
    <button class="pasttoggle" onclick={() => (showPast = !showPast)} aria-expanded={showPast}>
      {showPast ? '▾' : '▸'} Past ({past.length})
    </button>
    {#if showPast}
      <ul class="list pastlist">
        {#each past as e (e.id)}{@render row(e, null)}{/each}
      </ul>
    {/if}
  {/if}
</section>
