<script lang="ts">
  import { clock } from './clock.svelte';
  import { slide } from 'svelte/transition';
  import { repeatLabel, ymd, type Repeat } from './model';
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
  const UNITS: { unit: Unit; one: string; many: string }[] = [
    { unit: 'day', one: 'day', many: 'days' }, { unit: 'week', one: 'week', many: 'weeks' }, { unit: 'month', one: 'month', many: 'months' }
  ];
  const label = $derived(value ? repeatLabel(value) : 'Repeat');
  const every = $derived(value?.every ?? 1);
  const bump = (d: number) => setEvery(String(every + d));

  const base = () => {
    const [y, m, d] = (due ?? clock.today).split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  /** The one-tap patterns, starting from the due date where that matters. */
  const presets = $derived.by((): { name: string; rule: Repeat | null }[] => {
    const d = base();
    return [
      { name: "Doesn't repeat", rule: null },
      { name: 'Daily', rule: { unit: 'day', every: 1 } },
      { name: 'Weekdays', rule: { unit: 'week', every: 1, days: [1, 2, 3, 4, 5] } },
      { name: 'Weekly', rule: { unit: 'week', every: 1, days: [d.getDay()] } },
      { name: 'Monthly', rule: { unit: 'month', every: 1, days: [d.getDate()] } }
    ];
  });
  const same = (a: Repeat | null, b: Repeat | null) => (!a || !b ? a === b : a.unit === b.unit && a.every === b.every && JSON.stringify(a.days ?? null) === JSON.stringify(b.days ?? null));
  /** A preset keeps the end date that was already chosen. */
  const pick = (rule: Repeat | null) => onchange(rule && value?.until ? { ...rule, until: value.until } : rule);

  /** Switching the unit keeps the number and starts a sensible pattern from the due date. */
  function setUnit(unit: Unit) {
    const n = value?.every ?? 1;
    const d = base();
    const until = value?.until ? { until: value.until } : {}; // the end date survives a change of pattern
    if (unit === 'day') onchange({ unit: 'day', every: n, ...until });
    else if (unit === 'week') onchange({ unit: 'week', every: n, days: [d.getDay()], ...until });
    else onchange({ unit: 'month', every: n, days: [d.getDate()], ...until });
  }
  function setEvery(raw: string) {
    if (!value) return;
    const n = Math.min(99, Math.max(1, Math.floor(Number(raw)) || 1));
    onchange({ ...value, every: n });
  }
  /** "Ends: Never" or "On a date" (which starts a month on). */
  function setEnds(on: boolean) {
    if (!value) return;
    const { until: _drop, ...rest } = value;
    if (!on) return onchange(rest);
    const d = base();
    d.setMonth(d.getMonth() + 1);
    onchange({ ...rest, until: ymd(d) });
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
      <div class="rp-presets" role="group" aria-label="Quick patterns">
        {#each presets as p (p.name)}
          <button type="button" class="rp-chip" class:on={same(value, p.rule)} aria-pressed={same(value, p.rule)} onclick={() => pick(p.rule)}>{p.name}</button>
        {/each}
      </div>

      {#if value}
        <div class="rp-sub" transition:slide={{ duration: 120 }}>
          <div class="rp-row">
            <span class="rp-title">Every</span>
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
            <div class="rp-seg" role="group" aria-label="Repeat unit">
              {#each UNITS as u (u.unit)}
                <button type="button" class:on={value.unit === u.unit} aria-pressed={value.unit === u.unit} onclick={() => setUnit(u.unit)}>{every === 1 ? u.one : u.many}</button>
              {/each}
            </div>
          </div>

          {#if value.unit === 'week'}
            <div class="rp-days" transition:slide={{ duration: 120 }}>
              {#each DAYS as d (d.i)}
                <button type="button" class="wd" class:on={value.days?.includes(d.i)} aria-pressed={!!value.days?.includes(d.i)}
                  title={d.full} aria-label={d.full} onclick={() => toggleWeekday(d.i)}>{d.short}</button>
              {/each}
            </div>
          {:else if value.unit === 'month'}
            <div class="rp-mdays" transition:slide={{ duration: 120 }}>
              {#each MONTH_DAYS as n (n)}
                <button type="button" class="md" class:on={value.days?.includes(n)} aria-pressed={!!value.days?.includes(n)} onclick={() => toggleMonthDay(n)}>{n}</button>
              {/each}
            </div>
            <p class="muted rp-hint">Pick as many days as you like. Shorter months use their last day.</p>
          {/if}
        </div>

        <div class="rp-end">
          <span class="rp-title">Ends</span>
          <div class="rp-seg" role="group" aria-label="When it ends">
            <button type="button" class:on={!value.until} aria-pressed={!value.until} onclick={() => setEnds(false)}>Never</button>
            <button type="button" class:on={!!value.until} aria-pressed={!!value.until} onclick={() => setEnds(true)}>On</button>
          </div>
          {#if value.until}
            <DatePicker value={value.until} placeholder="Pick a date" min={due}
              onchange={(v) => { if (!v) return setEnds(false); onchange({ ...value, until: v }); }} />
          {/if}
        </div>

        <p class="rp-summary">{repeatLabel(value)}</p>
      {/if}
    </div>
  {/if}
</div>
