<script lang="ts">
  import { store, MISC_ID } from './store.svelte';
  import { SUBJECT_COLORS, type Repeat } from './model';
  import Select from './Select.svelte';
  import DatePicker from './DatePicker.svelte';
  import RepeatPicker from './RepeatPicker.svelte';
  import Popover, { type Anchor } from './Popover.svelte';

  /** A small window for adding a date, placed just under the stretch of time that was picked. Everything about the date is set here. */
  let { date: startDate, time: startTime, endTime: startEnd, anchor, onclose, closeOnScroll = false }: {
    date: string; time: string | null; endTime: string | null; anchor: Anchor; onclose: () => void; closeOnScroll?: boolean;
  } = $props();

  // svelte-ignore state_referenced_locally
  let date = $state(startDate);
  // svelte-ignore state_referenced_locally
  let time = $state<string | null>(startTime);
  // svelte-ignore state_referenced_locally
  let end = $state<string | null>(startEnd);
  let title = $state('');
  let desc = $state('');
  let repeat = $state<Repeat | null>(null);
  let color = $state<string | null>(null);
  let subject = $state<string | null>(MISC_ID);
  const subjColor = $derived(store.subject(subject ?? MISC_ID)?.color ?? 'var(--accent)');

  function setTime(v: string) {
    time = v || null;
    if (!time || (end && end <= time)) end = null;
  }
  function setEnd(v: string) { end = v && time && v > time ? v : null; } // the end has to come after the start
  function add() {
    const t = title.trim();
    if (!t || !subject || !date) return;
    store.addEvent(subject, t, date, time, repeat, end, desc, color);
    onclose();
  }
</script>

<Popover {anchor} width={340} label="New date" {onclose} {closeOnScroll}>
  <!-- svelte-ignore a11y_autofocus -->
  <input class="qd-title" autofocus placeholder="Add a title" aria-label="Title" bind:value={title} onkeydown={(e) => e.key === 'Enter' && add()} />
  <div class="m-chips">
    <DatePicker value={date} placeholder="Pick a date" onchange={(v) => v && (date = v)} />
    <label class="timefield" title="Time (optional)">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      <input type="time" value={time ?? ''} aria-label="Time" onchange={(e) => setTime(e.currentTarget.value)} />
      {#if time}<button type="button" class="x" aria-label="Clear time" onclick={() => setTime('')}>✕</button>{/if}
    </label>
    {#if time}
      <label class="timefield" title="Ends (optional)">
        <span class="to">to</span>
        <input type="time" value={end ?? ''} min={time} aria-label="End time" onchange={(e) => setEnd(e.currentTarget.value)} />
        {#if end}<button type="button" class="x" aria-label="Clear end time" onclick={() => setEnd('')}>✕</button>{/if}
      </label>
    {/if}
    <RepeatPicker value={repeat} due={date} onchange={(r) => (repeat = r)} />
  </div>
  <textarea class="m-desc" rows="2" placeholder="Add a description" aria-label="Description" bind:value={desc}></textarea>
  <div class="swatches ev-colors" role="radiogroup" aria-label="Color">
    <button type="button" class="swatch auto" class:on={!color} style:--c={subjColor} role="radio" aria-checked={!color} aria-label="Subject color" title="Subject color" onclick={() => (color = null)}></button>
    {#each SUBJECT_COLORS as c (c)}
      <button type="button" class="swatch" class:on={color === c} style:background={c} role="radio" aria-checked={color === c} aria-label={c} onclick={() => (color = c)}></button>
    {/each}
  </div>
  <div class="qd-foot">
    <Select variant="pill" align="left" label="Subject" value={subject} onchange={(v) => (subject = v)}
      options={store.subjects.map((s) => ({ value: s.id, label: s.name, color: s.color }))} />
    <span class="qd-gap"></span>
    <button onclick={onclose}>Cancel</button>
    <button class="primary" disabled={!title.trim()} onclick={add}>Add</button>
  </div>
</Popover>
