<script lang="ts">
  import { slide } from 'svelte/transition';
  import { repeatLabel, ymd, type Repeat } from './model';
  import Select from './Select.svelte';
  import DatePicker from './DatePicker.svelte';
  import { inside } from './keys';

  /** `due` is the task's due date; new weekly and monthly rules start from its weekday or day of the month. */
  let { value = null, due = null, onchange }: {
    value?: Repeat | null;
    due?: string | null;
    onchange: (r: Repeat | null) => void;
  } = $props();

  let open = $state(false);

  // Sunday first, like the calendar. Full names are used for tooltips.
  const DAYS = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = new Date(2024, 0, 7 + i); // 2024-01-07 was a Sunday
    return { i, short: d.toLocaleDateString(undefined, { weekday: 'narrow' }), full: d.toLocaleDateString(undefined, { weekday: 'long' }) };
  });
  const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

  type Unit = 'day' | 'week' | 'month';
  const label = $derived(value ? repeatLabel(value) : 'Repeat');
  const every = $derived(value?.every ?? 1);
  const unitValue = $derived(value ? (value.unit === 'year' ? 'year' : value.unit) : 'none');

  const unitOptions = $derived([
    { value: 'none', label: "Doesn't repeat" },
    { value: 'day', label: every === 1 ? 'day' : 'days' },
    { value: 'week', label: every === 1 ? 'week' : 'weeks' },
    { value: 'month', label: every === 1 ? 'month' : 'months' },
    ...(value?.unit === 'year' ? [{ value: 'year', label: every === 1 ? 'year' : 'years' }] : [])
  ]);
  const bump = (d: number) => setEvery(String(every + d));

  const base = () => {
    const [y, m, d] = (due ?? ymd(new Date())).split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  /** Switching the unit keeps the number and starts a sensible pattern from the due date. */
  function setUnit(unit: string) {
    if (unit === 'none') return onchange(null);
    const n = value?.every ?? 1;
    const d = base();
    const until = value?.until ? { until: value.until } : {}; // the end date survives a change of pattern
    if (unit === 'day') onchange({ unit: 'day', every: n, ...until });
    else if (unit === 'week') onchange({ unit: 'week', every: n, days: [d.getDay()], ...until });
    else if (unit === 'month') onchange({ unit: 'month', every: n, days: [d.getDate()], ...until });
  }
  function setEvery(raw: string) {
    if (!value) return;
    const n = Math.min(99, Math.max(1, Math.floor(Number(raw)) || 1));
    onchange({ ...value, every: n });
  }
  function toggleWeekday(i: number) {
    if (value?.unit !== 'week') return;
    const cur = value.days ?? [];
    const days = cur.includes(i) ? cur.filter((d) => d !== i) : [...cur, i].sort((a, b) => a - b);
    if (days.length) onchange({ ...value, days }); // at least one day stays selected
  }
  function toggleMonthDay(n: number) {
    if (value?.unit !== 'month') return;
    const cur = value.days ?? [];
    const days = cur.includes(n) ? cur.filter((d) => d !== n) : [...cur, n].sort((a, b) => a - b);
    if (days.length) onchange({ ...value, days }); // at least one day stays selected
  }
  function onWindowClick(e: MouseEvent) {
    if (open && !inside(e, '.rpwrap')) open = false;
  }
</script>

<svelte:window onclick={onWindowClick} />

<div class="rpwrap">
  <button type="button" class="rpbtn" class:set={!!value} title={label} aria-label={label}
    aria-haspopup="dialog" aria-expanded={open} onclick={() => (open = !open)}>
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" />
    </svg>
  </button>

  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="rp" role="dialog" aria-label="Repeat" tabindex="-1" transition:slide={{ duration: 150 }}
      onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (open = false))}>
      <div class="rp-row">
        <span class="rp-title">Repeat every</span>
        {#if value}
          <div class="stepper">
            <input class="rp-num" type="number" min="1" max="99" value={every} aria-label="Repeat every how many"
              onchange={(e) => setEvery(e.currentTarget.value)} />
            <div class="stepper-btns">
              <button type="button" tabindex="-1" aria-label="Increase" onclick={() => bump(1)}>
                <svg viewBox="0 0 10 6" width="8" height="5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 5l4-4 4 4" /></svg>
              </button>
              <button type="button" tabindex="-1" aria-label="Decrease" onclick={() => bump(-1)}>
                <svg viewBox="0 0 10 6" width="8" height="5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
              </button>
            </div>
          </div>
        {/if}
        <div class="rp-unit">
          <Select label="Repeat unit" value={unitValue} options={unitOptions} onchange={(v) => setUnit(v ?? 'none')} />
        </div>
      </div>

      {#if value?.unit === 'week'}
        <div class="rp-sub" transition:slide={{ duration: 120 }}>
          <div class="rp-head">On these days</div>
          <div class="rp-days">
            {#each DAYS as d (d.i)}
              <button type="button" class="wd" class:on={value.days?.includes(d.i)} aria-pressed={!!value.days?.includes(d.i)}
                title={d.full} aria-label={d.full} onclick={() => toggleWeekday(d.i)}>{d.short}</button>
            {/each}
          </div>
        </div>
      {:else if value?.unit === 'month'}
        <div class="rp-sub" transition:slide={{ duration: 120 }}>
          <div class="rp-head">On these days of the month</div>
          <div class="rp-mdays">
            {#each MONTH_DAYS as n (n)}
              <button type="button" class="md" class:on={value.days?.includes(n)} aria-pressed={!!value.days?.includes(n)} onclick={() => toggleMonthDay(n)}>{n}</button>
            {/each}
          </div>
          <p class="muted rp-hint">Pick as many as you like. Shorter months use their last day.</p>
        </div>
      {/if}

      {#if value}
        <div class="rp-end">
          <span class="rp-title">Ends</span>
          <DatePicker value={value.until ?? null} placeholder="Never" min={due}
            onchange={(v) => { const { until: _drop, ...rest } = value; onchange(v ? { ...rest, until: v } : rest); }} />
        </div>
      {/if}

      {#if value}<p class="rp-summary">{repeatLabel(value)}</p>{/if}
    </div>
  {/if}
</div>
