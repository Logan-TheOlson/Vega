<script lang="ts">
  import { store, ymd } from './store.svelte';
  import DatePicker from './DatePicker.svelte';
  import RepeatPicker from './RepeatPicker.svelte';
  import type { Repeat } from './model';

  /** Pass eventId to edit an existing date, or subjectId (and optional date) to create one. */
  let { eventId = null, subjectId = null, date = null, onclose }: {
    eventId?: string | null;
    subjectId?: string | null;
    date?: string | null;
    onclose: () => void;
  } = $props();

  const ev = $derived(eventId ? store.events.find((e) => e.id === eventId) : undefined);
  const isNew = $derived(!eventId);

  // Values for a new date; nothing is saved until "Add date".
  let nTitle = $state('');
  // svelte-ignore state_referenced_locally
  let nDate = $state<string>(date ?? ymd(new Date()));
  let nTime = $state<string | null>(null);
  let nRepeat = $state<Repeat | null>(null);

  const title = $derived(ev ? ev.title : nTitle);
  const when = $derived(ev ? ev.date : nDate);
  const time = $derived(ev ? ev.time : nTime);
  const repeat = $derived(ev ? ev.repeat : nRepeat);

  let confirmDelete = $state(false);

  function setDate(v: string | null) {
    if (!v) return; // a date is required
    if (ev) { ev.date = v; store.touchEvent(); } else nDate = v;
  }
  function setTime(v: string) {
    const t = v || null;
    if (ev) { ev.time = t; store.touchEvent(); } else nTime = t;
  }
  function setRepeat(r: Repeat | null) {
    if (ev) { ev.repeat = r; store.touchEvent(); } else nRepeat = r;
  }
  function add() {
    const t = nTitle.trim();
    if (!t || !subjectId) return;
    store.addEvent(subjectId, t, nDate, nTime, nRepeat);
    onclose();
  }
  function remove() {
    if (!ev) return;
    if (!confirmDelete) { confirmDelete = true; return; }
    store.removeEvent(ev.id);
    onclose();
  }
</script>

{#if isNew || ev}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="ecard" role="group" aria-label={isNew ? 'New date' : 'Edit date'}
    onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), onclose())}>
    <div class="e-inner">
      <div class="m-top">
        <!-- svelte-ignore a11y_autofocus -->
        <input class="m-title" autofocus placeholder="What is it? (exam, lecture, due date…)" aria-label="Title" value={title}
          oninput={(e) => { if (ev) { ev.title = e.currentTarget.value; store.touchEvent(); } else nTitle = e.currentTarget.value; }}
          onblur={() => { if (ev && !ev.title.trim()) { ev.title = 'Untitled'; store.touchEvent(); } }}
          onkeydown={(e) => e.key === 'Enter' && (ev ? onclose() : add())} />
        <button class="x" onclick={onclose} aria-label="Close">✕</button>
      </div>

      <div class="m-chips">
        <DatePicker value={when} placeholder="Pick a date" onchange={setDate} />
        <label class="timefield" title="Time (optional)">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <input type="time" value={time ?? ''} aria-label="Time" onchange={(e) => setTime(e.currentTarget.value)} />
          {#if time}<button type="button" class="x" aria-label="Clear time" onclick={() => setTime('')}>✕</button>{/if}
        </label>
        <RepeatPicker value={repeat} due={when} onchange={setRepeat} />
      </div>

      <footer class="m-foot">
        {#if ev}
          <button class="danger" onclick={remove} onblur={() => (confirmDelete = false)}>
            {confirmDelete ? 'Click again to confirm' : 'Delete'}
          </button>
        {:else}
          <button onclick={onclose}>Cancel</button>
          <button class="primary" disabled={!nTitle.trim()} onclick={add}>Add date</button>
        {/if}
      </footer>
    </div>
  </div>
{/if}
