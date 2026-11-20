<script lang="ts">
  import { store, ymd, type Task } from './store.svelte';
  import TaskEditor from './TaskEditor.svelte';
  import { formatDue } from './model';
  
  /** subjectId: show only this subject's tasks (null = all). filterDate: show only tasks due that day. */
  let {
    subjectId = null,
    filterDate = null,
    onclearDate
  }: {
    subjectId?: string | null;
    filterDate?: string | null;
    onclearDate?: () => void;
  } = $props();

  // Inline editing: one existing task open, or a new-task card at the top of the list.
  let openId = $state<string | null>(null);
  let draft = $state<{ subjectId: string | null; due: string | null } | null>(null);
  const openTask = (id: string) => { draft = null; openId = id; };
  const startNew = () => { openId = null; draft = { subjectId: subject?.id ?? null, due: filterDate }; };

  type Show = 'active' | 'all' | 'done';
  type SortBy = 'due' | 'added' | 'name';
  const SHOW: [Show, string][] = [['active', 'Active'], ['all', 'All'], ['done', 'Done']];
  const SORT: [SortBy, string][] = [['due', 'Due date'], ['added', 'Date added'], ['name', 'Name']];

  // View preferences, remembered across launches.
  const prefs = (() => {
    try { return JSON.parse(localStorage.getItem('vega.view') ?? '{}'); } catch { return {}; }
  })();
  let show = $state<Show>(SHOW.some(([v]) => v === prefs.show) ? prefs.show : 'active');
  let sortBy = $state<SortBy>(SORT.some(([v]) => v === prefs.sortBy) ? prefs.sortBy : 'due');
  let desc = $state<boolean>(prefs.desc === true);
  let subjFilter = $state<string>(typeof prefs.subjFilter === 'string' ? prefs.subjFilter : ''); // '' = any, '__none' = unassigned
  let menuOpen = $state(false);

  $effect(() => {
    const v = JSON.stringify({ show, sortBy, desc, subjFilter });
    try { localStorage.setItem('vega.view', v); } catch {}
  });

  const today = ymd(new Date());
  const subject = $derived(store.subject(subjectId));
  // A saved subject filter may point at a subject that was deleted.
  const activeSubjFilter = $derived(subjFilter === '__none' || store.subject(subjFilter) ? subjFilter : '');
  const doneCount = $derived(store.tasks.filter((t) => t.done).length);
  const changed = $derived(show !== 'active' || sortBy !== 'due' || desc || (!subject && activeSubjFilter !== ''));

  function cmp(a: Task, b: Task): number {
    // Completed tasks always sink to the bottom; tasks without a due date go last when sorting by date.
    const base = Number(a.done) - Number(b.done);
    if (base) return base;
    let r = 0;
    if (sortBy === 'due') {
      if (!a.due && !b.due) r = b.created - a.created;
      else if (!a.due) return 1;
      else if (!b.due) return -1;
      else r = a.due.localeCompare(b.due) || b.created - a.created;
    } else if (sortBy === 'added') r = b.created - a.created;
    else r = a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
    return desc ? -r : r;
  }

  const visible = $derived(
    store.tasks
      // The task being edited stays visible even if an edit (e.g. completing it) would filter it out.
      .filter((t) => t.id === openId || (show === 'all' ? true : show === 'done' ? t.done : !t.done))
      .filter((t) => !subject || t.subjectId === subject.id)
      .filter((t) => subject || !activeSubjFilter || (activeSubjFilter === '__none' ? !t.subjectId : t.subjectId === activeSubjFilter))
      .filter((t) => !filterDate || t.due === filterDate)
      .toSorted(cmp)
  );

  function reset() { show = 'active'; sortBy = 'due'; desc = false; subjFilter = ''; }
  const label = (t: Task) => (t.due ? formatDue(t.due) : '');
  const overdue = (t: Task) => !t.done && !!t.due && t.due < today;

  function onWindowClick(e: MouseEvent) {
    if (menuOpen && !(e.target as Element).closest('.fwrap')) menuOpen = false;
  }
</script>

<svelte:window onclick={onWindowClick} />

<section class="panel">
  <h2 class="thead">
    {#if subject}
      <span class="dot-lg" style:background={subject.color}></span>
      {subject.name}
    {:else}
      Tasks
    {/if}
    {#if filterDate}<button class="chip" onclick={onclearDate}>{filterDate} ✕</button>{/if}
    <button class="primary addbtn" onclick={startNew}>＋ Add task</button>
  </h2>

  <div class="toolbar">
    <span class="muted">{visible.length} {visible.length === 1 ? 'task' : 'tasks'}</span>
    <div class="fwrap">
      <button class="fbtn" class:changed aria-haspopup="menu" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
          stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        Filter
        {#if changed}<span class="fdot" aria-label="Filters active"></span>{/if}
      </button>
      {#if menuOpen}
        <div class="fmenu" role="menu" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (menuOpen = false)}>
          <div class="fgroup" role="group" aria-label="Show">
            <span class="fhead">Show</span>
            {#each SHOW as [v, l]}
              <button role="menuitemradio" aria-checked={show === v} class="fopt" class:on={show === v} onclick={() => (show = v)}>{l}</button>
            {/each}
          </div>
          {#if !subject && store.subjects.length}
            <div class="fgroup" role="group" aria-label="Subject">
              <span class="fhead">Subject</span>
              <button role="menuitemradio" aria-checked={activeSubjFilter === ''} class="fopt" class:on={activeSubjFilter === ''} onclick={() => (subjFilter = '')}>Any</button>
              {#each store.subjects as sub (sub.id)}
                <button role="menuitemradio" aria-checked={activeSubjFilter === sub.id} class="fopt" class:on={activeSubjFilter === sub.id} onclick={() => (subjFilter = sub.id)}>
                  <span class="dot" style:background={sub.color}></span>{sub.name}
                </button>
              {/each}
              <button role="menuitemradio" aria-checked={activeSubjFilter === '__none'} class="fopt" class:on={activeSubjFilter === '__none'} onclick={() => (subjFilter = '__none')}>No subject</button>
            </div>
          {/if}
          <div class="fgroup" role="group" aria-label="Sort by">
            <span class="fhead">Sort by</span>
            {#each SORT as [v, l]}
              <button role="menuitemradio" aria-checked={sortBy === v} class="fopt" class:on={sortBy === v} onclick={() => (sortBy = v)}>{l}</button>
            {/each}
            <button role="menuitemcheckbox" aria-checked={desc} class="fopt" class:on={desc} onclick={() => (desc = !desc)}>Reverse order</button>
          </div>
          <div class="fgroup factions">
            <button class="fopt" disabled={!changed} onclick={reset}>Reset view</button>
            <button class="fopt" disabled={!doneCount} onclick={() => store.clearDone()}>Clear completed{doneCount ? ` (${doneCount})` : ''}</button>
          </div>
        </div>
      {/if}
    </div>
  </div>
  <ul class="list">
    {#if draft}
      <li class="task open editing"><TaskEditor {draft} onclose={() => (draft = null)} /></li>
    {/if}
    {#each visible as t (t.id)}
      {@const s = store.subject(t.subjectId)}
      {@const isOpen = openId === t.id}
      <li class="task" class:done={t.done} class:open={isOpen} class:editing={isOpen}>
        {#if isOpen}
          <TaskEditor taskId={t.id} onclose={() => (openId = null)} />
        {:else}
          <div class="trow">
            <input type="checkbox" checked={t.done} onchange={() => store.toggleTask(t)} aria-label="Done" />
            <button class="tmain" onclick={() => openTask(t.id)}>
              <span class="title">{t.title}</span>
              {#if t.description}<span class="subtitle">{t.description}</span>{/if}
            </button>
            {#if s && !subject}<span class="tag" style:--c={s.color}>{s.name}</span>{/if}
            {#if t.due}<span class="due" class:overdue={overdue(t)}>{label(t)}</span>{/if}
            <button class="x" onclick={() => store.removeTask(t.id)} aria-label="Delete task">✕</button>
          </div>
        {/if}
      </li>
    {:else}
      <li class="empty">Nothing here. Clear skies ✦</li>
    {/each}
  </ul>
</section>
