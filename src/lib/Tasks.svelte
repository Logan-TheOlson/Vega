<script lang="ts">
  import { store, ymd, type Task } from './store.svelte';
  
  /** subjectId: show only this subject's tasks (null = all). filterDate: show only tasks due that day. */
  let {
    subjectId = null,
    filterDate = null,
    onclearDate
  }: { subjectId?: string | null; filterDate?: string | null; onclearDate?: () => void } = $props();

  let title = $state('');
  let due = $state('');
  let pick = $state(''); // subject chosen in the add form (only used in the All view)
  let show = $state<'active' | 'all' | 'done'>('active');
  const today = ymd(new Date());

  const subject = $derived(store.subject(subjectId));
  const visible = $derived(
    store.tasks
      .filter((t) => (show === 'all' ? true : show === 'done' ? t.done : !t.done))
      .filter((t) => !subject || t.subjectId === subject.id)
      .filter((t) => !filterDate || t.due === filterDate)
      .toSorted((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.created - a.created)
  );

  function add(e: SubmitEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    store.addTask(t, due || filterDate || null, subject?.id ?? (pick || null));
    title = '';
  }
  const label = (t: Task) => (!t.due ? '' : t.due === today ? 'Today' : t.due);
  const overdue = (t: Task) => !t.done && !!t.due && t.due < today;

</script>

<section class="panel">
  <h2>
    {#if subject}
      <span class="dot-lg" style:background={subject.color}></span>
      {subject.name}
    {:else}
      Tasks
    {/if}
    {#if filterDate}<button class="chip" onclick={onclearDate}>{filterDate} ✕</button>{/if}
  </h2>

  <form onsubmit={add} class="row">
    <input placeholder={subject ? `New ${subject.name} task…` : 'New task…'} bind:value={title} />
    {#if !subject && store.subjects.length}
      <select bind:value={pick} aria-label="Subject">
        <option value="">No subject</option>
        {#each store.subjects as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select>
    {/if}
    <input type="date" bind:value={due} aria-label="Due date" />
    <button class="primary">Add</button>
  </form>
  <div class="tabs">
    {#each ['active', 'all', 'done'] as const as s}
      <button class:on={show === s} onclick={() => (show = s)}>{s}</button>
    {/each}
    <span class="spacer"></span>
    <button onclick={() => store.clearDone()}>Clear done</button>
  </div>
  <ul class="list">
    {#each visible as t (t.id)}
      {@const s = store.subject(t.subjectId)}
      <li class:done={t.done}>
        <input type="checkbox" checked={t.done} onchange={() => store.toggleTask(t)} aria-label="Done" />
        <span class="title">{t.title}</span>
        {#if s && !subject}<span class="tag" style:--c={s.color}>{s.name}</span>{/if}
        {#if t.due}<span class="due" class:overdue={overdue(t)}>{label(t)}</span>{/if}
        <button class="x" onclick={() => store.removeTask(t.id)} aria-label="Delete task">✕</button>
      </li>
    {:else}
      <li class="empty">Nothing here. Clear skies ✦</li>
    {/each}
  </ul>
</section>
