<script lang="ts">
  import { clock } from './clock.svelte';
  import { ymd } from './model';
  import { inside } from './keys';

  let { value = null, onchange, placeholder = 'Due date', min = null }: {
    value?: string | null;
    onchange: (v: string | null) => void;
    placeholder?: string;
    /** Days before this date can't be picked. */
    min?: string | null;
  } = $props();

  const parse = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = $derived(clock.today);

  let open = $state(false);
  let cursor = $state(startOfMonth(new Date())); // re-centered on the value each time the picker opens

  function startOfMonth(d: Date) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  const shift = (n: number) => (cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));

  const cells = $derived.by(() => {
    const start = new Date(cursor);
    start.setDate(1 - cursor.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { d, key: ymd(d), other: d.getMonth() !== cursor.getMonth() };
    });
  });

  const label = $derived(
    value ? parse(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : placeholder
  );

  function toggle() {
    if (!open) cursor = startOfMonth(value ? parse(value) : min && min > today ? parse(min) : new Date());
    open = !open;
  }
  function pick(v: string | null) {
    onchange(v);
    open = false;
  }
  function onWindowClick(e: MouseEvent) {
    if (open && !inside(e, '.dpwrap')) open = false;
  }
</script>

<svelte:window onclick={onWindowClick} />

<div class="dpwrap">
  <button type="button" class="dpbtn" class:set={!!value} aria-haspopup="dialog" aria-expanded={open} onclick={toggle}>
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
    </svg>
    {label}
  </button>

  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="dp" role="dialog" aria-label="Choose a date" tabindex="-1"
      onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (open = false))}>
      <div class="dp-head">
        <button type="button" onclick={() => shift(-1)} aria-label="Previous month">‹</button>
        <span>{cursor.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</span>
        <button type="button" onclick={() => shift(1)} aria-label="Next month">›</button>
      </div>
      <div class="dp-grid">
        {#each ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as d}<div class="dp-dow">{d}</div>{/each}
        {#each cells as c (c.key)}
          <button type="button" class="dp-day" class:other={c.other} class:today={c.key === today} class:sel={c.key === value}
            disabled={!!min && c.key < min} onclick={() => pick(c.key)}>{c.d.getDate()}</button>
        {/each}
      </div>
      <div class="dp-foot">
        <button type="button" disabled={!!min && today < min} onclick={() => pick(today)}>Today</button>
        <button type="button" disabled={!value} onclick={() => pick(null)}>Clear</button>
      </div>
    </div>
  {/if}
</div>
