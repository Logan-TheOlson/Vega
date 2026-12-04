<script lang="ts">
  import { store, ymd } from './store.svelte';
  import { eventOccurrences } from './model';

  let { selected = $bindable<string | null>(null) } = $props();
  let cursor = $state(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const today = ymd(new Date());

  const cells = $derived.by(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { d, key: ymd(d), other: d.getMonth() !== cursor.getMonth() };
    });
  });
  const counts = $derived.by(() => {
    const m: Record<string, number> = {};
    for (const t of store.tasks) {
      if (t.due && !t.done) m[t.due] = (m[t.due] ?? 0) + 1;
      if (!t.done) for (const st of t.steps ?? []) if (st.due && !st.done) m[st.due] = (m[st.due] ?? 0) + 1;
    }
    return m;
  });
  // Days with a date (exam, class meeting, …) from any subject get a small marker.
  const eventDays = $derived.by(() => {
    const days = new Set<string>();
    const from = cells[0].key, to = cells[cells.length - 1].key;
    for (const e of store.events) for (const d of eventOccurrences(e, from, to)) days.add(d);
    return days;
  });
  const shift = (n: number) => (cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));
</script>

<section class="panel">
  <div class="cal-head">
    <button onclick={() => shift(-1)} aria-label="Previous month">‹</button>
    <h2>{cursor.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</h2>
    <button onclick={() => shift(1)} aria-label="Next month">›</button>
    <button onclick={() => { cursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1); selected = today; }}>Today</button>
  </div>
  <div class="grid">
    {#each ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as d}<div class="dow">{d}</div>{/each}
    {#each cells as c (c.key)}
      <button class="day" class:other={c.other} class:today={c.key === today} class:sel={c.key === selected}
        onclick={() => (selected = selected === c.key ? null : c.key)}>
        {c.d.getDate()}
        {#if eventDays.has(c.key)}<span class="day-ev" title="Has a date"></span>{/if}
        {#if counts[c.key]}<span class="day-count">{counts[c.key]}</span>{/if}
      </button>
    {/each}
  </div>
</section>
