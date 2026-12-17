<script lang="ts">
  import { clock } from './clock.svelte';
  import { store, ymd, MISC_ID } from './store.svelte';
  import Select from './Select.svelte';
  import DatePicker from './DatePicker.svelte';
  import RepeatPicker from './RepeatPicker.svelte';
  import { SUBJECT_COLORS, type Repeat } from './model';
  import type { Scope } from './eventedit';

  /** Pass eventId to edit an existing date, or subjectId (and optional date) to create one. */
  let { eventId = null, subjectId = null, date = null, occurrence = null, proposed = null, time: startTime = null, endTime: startEnd = null, chooseSubject = false, onclose }: {
    eventId?: string | null;
    subjectId?: string | null;
    date?: string | null;
    /** Which occurrence of a repeating date was opened; edits then wait for Save and ask what they apply to. */
    occurrence?: string | null;
    /** For a repeating date: changes already made (by dragging), shown as the draft and asked about straight away. */
    proposed?: { date: string; time: string | null; endTime: string | null } | null;
    time?: string | null;
    endTime?: string | null;
    /** Show a subject picker (used when adding from the calendar, where no subject is open). */
    chooseSubject?: boolean;
    onclose: () => void;
  } = $props();

  const ev = $derived(eventId ? store.events.find((e) => e.id === eventId) : undefined);
  const isNew = $derived(!eventId);

  // A repeating date opened at one of its occurrences is edited as a draft, then saved for this one, the rest, or all.
  // svelte-ignore state_referenced_locally
  const src = eventId && occurrence ? store.events.find((e) => e.id === eventId) : undefined;
  const draftMode = !!src?.repeat;
  const live = $derived(draftMode ? undefined : ev);

  // Values for a new date (or the draft); nothing is saved until "Add date" / "Save".
  // svelte-ignore state_referenced_locally
  let nTitle = $state(draftMode ? src!.title : '');
  // svelte-ignore state_referenced_locally
  let nDate = $state<string>(draftMode ? (proposed?.date ?? occurrence!) : (date ?? clock.today));
  // svelte-ignore state_referenced_locally
  let nTime = $state<string | null>(draftMode ? (proposed ? proposed.time : src!.time) : startTime);
  // svelte-ignore state_referenced_locally
  let nEnd = $state<string | null>(draftMode ? (proposed ? proposed.endTime : (src!.endTime ?? null)) : startEnd);
  // svelte-ignore state_referenced_locally
  let nSubject = $state<string | null>(subjectId ?? MISC_ID);
  // svelte-ignore state_referenced_locally
  let nRepeat = $state<Repeat | null>(draftMode ? JSON.parse(JSON.stringify(src!.repeat)) : null);
  // svelte-ignore state_referenced_locally
  // svelte-ignore state_referenced_locally
  let nDesc = $state(draftMode ? (src!.description ?? '') : '');
  // svelte-ignore state_referenced_locally
  let nColor = $state<string | null>(draftMode ? (src!.color ?? null) : null);
  // svelte-ignore state_referenced_locally
  let asking = $state<'save' | 'delete' | null>(draftMode && proposed ? 'save' : null);

  const dirty = $derived(
    draftMode && !!src && (nTitle !== src.title || nDate !== occurrence || nTime !== src.time || (nEnd ?? null) !== (src.endTime ?? null) || JSON.stringify(nRepeat) !== JSON.stringify(src.repeat) || nDesc !== (src.description ?? '') || nColor !== (src.color ?? null))
  );
  function apply(scope: Scope) {
    if (!src || !occurrence) return;
    if (asking === 'delete') store.editEventScope(src.id, scope, occurrence, null);
    else store.editEventScope(src.id, scope, occurrence, { title: nTitle.trim() || 'Untitled', date: nDate, time: nTime, endTime: nEnd, repeat: nRepeat, description: nDesc, color: nColor });
    onclose();
  }

  const title = $derived(live ? live.title : nTitle);
  const when = $derived(live ? live.date : nDate);
  const time = $derived(live ? live.time : nTime);
  const endT = $derived(live ? (live.endTime ?? null) : nEnd);
  const repeat = $derived(live ? live.repeat : nRepeat);
  const desc = $derived(live ? (live.description ?? '') : nDesc);
  const color = $derived(live ? (live.color ?? null) : nColor);
  const subjColor = $derived(store.subject(ev?.subjectId ?? subjectId ?? nSubject)?.color ?? 'var(--accent)');
  function setDesc(v: string) {
    if (live) { if (v.trim()) live.description = v; else delete live.description; store.touchEvent(); } else nDesc = v;
  }
  function setColor(c: string | null) {
    if (live) { if (c) live.color = c; else delete live.color; store.touchEvent(); } else nColor = c;
  }

  let confirmDelete = $state(false);

  function setDate(v: string | null) {
    if (!v) return; // a date is required
    if (live) { live.date = v; store.touchEvent(); } else nDate = v;
  }
  function setTime(v: string) {
    const t = v || null;
    if (live) { live.time = t; if (!t || (live.endTime && live.endTime <= t)) delete live.endTime; store.touchEvent(); } else { nTime = t; if (!t || (nEnd && nEnd <= t)) nEnd = null; }
  }
  function setEnd(v: string) {
    const t = v && time && v > time ? v : null; // the end has to come after the start
    if (live) { if (t) live.endTime = t; else delete live.endTime; store.touchEvent(); } else nEnd = t;
  }
  function setRepeat(r: Repeat | null) {
    if (live) { live.repeat = r; store.touchEvent(); } else nRepeat = r;
  }
  function add() {
    const t = nTitle.trim();
    const sid = subjectId ?? nSubject;
    if (!t || !sid) return;
    store.addEvent(sid, t, nDate, nTime, nRepeat, nEnd, nDesc, nColor);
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
          oninput={(e) => { if (live) { live.title = e.currentTarget.value; store.touchEvent(); } else nTitle = e.currentTarget.value; }}
          onblur={() => { if (live && !live.title.trim()) { live.title = 'Untitled'; store.touchEvent(); } }}
          onkeydown={(e) => e.key === 'Enter' && (live ? onclose() : draftMode ? (dirty && nTitle.trim() && (asking = 'save')) : add())} />
        <button class="x" onclick={onclose} aria-label="Close">✕</button>
      </div>

      <div class="m-chips">
        <DatePicker value={when} placeholder="Pick a date" onchange={setDate} />
        <label class="timefield" title="Time (optional)">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <input type="time" value={time ?? ''} aria-label="Time" onchange={(e) => setTime(e.currentTarget.value)} />
          {#if time}<button type="button" class="x" aria-label="Clear time" onclick={() => setTime('')}>✕</button>{/if}
        </label>
        {#if time}
          <label class="timefield" title="Ends (optional)">
            <span class="to">to</span>
            <input type="time" value={endT ?? ''} min={time} aria-label="End time" onchange={(e) => setEnd(e.currentTarget.value)} />
            {#if endT}<button type="button" class="x" aria-label="Clear end time" onclick={() => setEnd('')}>✕</button>{/if}
          </label>
        {/if}
        <RepeatPicker value={repeat} due={when} onchange={setRepeat} />
      </div>

      <textarea class="m-desc" rows="2" placeholder="Add a description" aria-label="Description" value={desc}
        oninput={(e) => setDesc(e.currentTarget.value)}></textarea>
      <div class="swatches ev-colors" role="radiogroup" aria-label="Color">
        <button type="button" class="swatch auto" class:on={!color} style:--c={subjColor} role="radio" aria-checked={!color} aria-label="Subject color" title="Subject color" onclick={() => setColor(null)}></button>
        {#each SUBJECT_COLORS as c (c)}
          <button type="button" class="swatch" class:on={color === c} style:background={c} role="radio" aria-checked={color === c} aria-label={c} onclick={() => setColor(c)}></button>
        {/each}
      </div>

      {#if isNew && chooseSubject && !subjectId}
        <Select label="Subject" value={nSubject} onchange={(v) => (nSubject = v)}
          options={store.subjects.map((x) => ({ value: x.id, label: x.name, color: x.color }))} />
      {/if}

      <footer class="m-foot">
        {#if draftMode && asking}
          <div class="scope" role="group" aria-label={asking === 'delete' ? 'Delete which dates?' : 'Apply the change to which dates?'}>
            <span class="scope-q">{asking === 'delete' ? 'Delete' : 'Save changes to'}</span>
            <button onclick={() => apply('this')}>This date</button>
            <button onclick={() => apply('following')}>This and following</button>
            <button onclick={() => apply('all')}>All dates</button>
            <button class="x" onclick={() => (asking = null)} aria-label="Back">✕</button>
          </div>
        {:else if draftMode}
          <button class="danger" onclick={() => (asking = 'delete')}>Delete</button>
          <button class="primary" disabled={!dirty || !nTitle.trim()} onclick={() => (asking = 'save')}>Save</button>
        {:else if ev}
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
