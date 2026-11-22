<script lang="ts">
  import { store, ymd, type Task } from './store.svelte';
  import TaskEditor from './TaskEditor.svelte';
  import { formatDue, repeatLabel } from './model';
  import { hasModifier, inside, isTyping } from './keys';
  import { tick } from 'svelte';
  
  /** subjectId: show only this subject's tasks (null = all). filterDate: show only tasks due that day. */
  let {
    subjectId = null,
    filterDate = null,
    onclearDate,
    embedded = false
  }: {
    /** Inside a subject hub the heading just says "Tasks": the hub already shows the subject. */
    embedded?: boolean;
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
  type SortBy = 'subject' | 'due' | 'added' | 'name';
  const SHOW: [Show, string][] = [['active', 'Active'], ['all', 'All'], ['done', 'Done']];
  type GroupBy = 'none' | 'subject' | 'due';
  const GROUP: [GroupBy, string][] = [['none', 'None'], ['subject', 'Subject'], ['due', 'Due date']];
  const SORT: [SortBy, string][] = [['subject', 'Subject'], ['due', 'Due date'], ['added', 'Date added'], ['name', 'Name']];

  // View preferences, remembered across launches.
  const prefs = (() => {
    try { return JSON.parse(localStorage.getItem('vega.view.v2') ?? '{}'); } catch { return {}; }
  })();
  let show = $state<Show>(SHOW.some(([v]) => v === prefs.show) ? prefs.show : 'active');
  let sortBy = $state<SortBy>(SORT.some(([v]) => v === prefs.sortBy) ? prefs.sortBy : 'subject');
  let desc = $state<boolean>(prefs.desc === true);
  let groupBy = $state<GroupBy>(GROUP.some(([v]) => v === prefs.groupBy) ? prefs.groupBy : 'none');
  let subjFilter = $state<string>(typeof prefs.subjFilter === 'string' ? prefs.subjFilter : ''); // '' = any, '__none' = unassigned
  let menuOpen = $state(false);
  let query = $state('');
  let searching = $state(false);
  const q = $derived(query.trim().toLowerCase());

  // Which groups are folded away (key: "<groupBy>:<group>"), remembered across launches.
  let collapsed = $state<Record<string, boolean>>(
    (() => { try { return JSON.parse(localStorage.getItem('vega.collapsed') ?? '{}'); } catch { return {}; } })()
  );

  $effect(() => {
    const v = JSON.stringify({ show, sortBy, desc, subjFilter, groupBy });
    try { localStorage.setItem('vega.view.v2', v); } catch {}
  });
  $effect(() => {
    const v = JSON.stringify(collapsed);
    try { localStorage.setItem('vega.collapsed', v); } catch {}
  });

  const today = ymd(new Date());
  const subject = $derived(store.subject(subjectId));
  // A saved subject filter may point at a subject that was deleted.
  const activeSubjFilter = $derived(subjFilter === '__none' || store.subject(subjFilter) ? subjFilter : '');
  const doneCount = $derived(store.tasks.filter((t) => t.done).length);
  // Sorting by subject means nothing inside a single subject, so that view falls back to due date.
  const effSort = $derived<SortBy>(subject && sortBy === 'subject' ? 'due' : sortBy);
  const defaultSort = $derived<SortBy>(subject ? 'due' : 'subject');
  // Grouping by subject means nothing inside a single subject.
  const effGroup = $derived<GroupBy>(subject && groupBy === 'subject' ? 'none' : groupBy);
  const changed = $derived(show !== 'active' || effSort !== defaultSort || desc || effGroup !== 'none' || (!subject && activeSubjFilter !== ''));

  function cmp(a: Task, b: Task): number {
    // Completed tasks always sink to the bottom; tasks without a due date go last when sorting by date.
    const base = Number(a.done) - Number(b.done);
    if (base) return base;
    let r = 0;
    if (effSort === 'subject') {
      // Subjects in sidebar order, unassigned tasks last; within a subject, soonest due date first.
      const rank = (t: Task) => { const i = store.subjects.findIndex((x) => x.id === t.subjectId); return i < 0 ? store.subjects.length : i; };
      const d = rank(a) - rank(b);
      if (d) return desc ? -d : d;
      if (!a.due && !b.due) return b.created - a.created;
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due.localeCompare(b.due) || b.created - a.created;
    }
    if (effSort === 'due') {
      if (!a.due && !b.due) r = b.created - a.created;
      else if (!a.due) return 1;
      else if (!b.due) return -1;
      else r = a.due.localeCompare(b.due) || b.created - a.created;
    } else if (effSort === 'added') r = b.created - a.created;
    else r = a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
    return desc ? -r : r;
  }

  const visible = $derived(
    store.tasks
      // The task being edited stays visible even if an edit (e.g. completing it) would filter it out.
      .filter(
        (t) =>
          t.id === openId ||
          ((show === 'all' ? true : show === 'done' ? t.done : !t.done) &&
            (!subject || t.subjectId === subject.id) &&
            (subject || !activeSubjFilter || (activeSubjFilter === '__none' ? !t.subjectId : t.subjectId === activeSubjFilter)) &&
            (!filterDate || t.due === filterDate) &&
            (!q || `${t.title}\n${t.description}`.toLowerCase().includes(q)))
      )
      .toSorted(cmp)
  );

  type Group = { key: string; label: string; color?: string; overdue: boolean; tasks: Task[] };
  const NONE = '__none';
  const groups = $derived.by<Group[] | null>(() => {
    if (effGroup === 'none') return null;
    const map = new Map<string, Group>();
    for (const t of visible) {
      const sub = effGroup === 'subject' ? store.subject(t.subjectId) : undefined;
      const key = effGroup === 'subject' ? (sub?.id ?? NONE) : (t.due ?? NONE);
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          label: effGroup === 'subject' ? (sub?.name ?? 'No subject') : t.due ? formatDue(t.due) : 'No due date',
          color: sub?.color,
          overdue: false,
          tasks: []
        };
        map.set(key, g);
      }
      g.tasks.push(t);
    }
    const all = [...map.values()];
    for (const g of all) g.overdue = effGroup === 'due' && g.key !== NONE && g.key < today && g.tasks.some((t) => !t.done);
    // Groups follow the sidebar order (subjects) or the calendar (dates); "none" always goes last.
    const idx = (g: Group) => store.subjects.findIndex((x) => x.id === g.key);
    const rest = all.filter((g) => g.key !== NONE).sort(effGroup === 'subject' ? (a, b) => idx(a) - idx(b) : (a, b) => a.key.localeCompare(b.key));
    if (desc) rest.reverse();
    return [...rest, ...all.filter((g) => g.key === NONE)];
  });

  const groupKey = (g: Group) => `${effGroup}:${g.key}`;
  // A group holding the task you're editing never folds away under you.
  const isClosed = (g: Group) => !!collapsed[groupKey(g)] && !g.tasks.some((t) => t.id === openId);
  function toggleGroup(g: Group) {
    const k = groupKey(g);
    if (collapsed[k]) delete collapsed[k];
    else collapsed[k] = true;
  }

  function closeSearch() { query = ''; searching = false; }

  function reset() { show = 'active'; sortBy = 'subject'; desc = false; subjFilter = ''; groupBy = 'none'; }
  const label = (t: Task) => (t.due ? formatDue(t.due) : '');
  const overdue = (t: Task) => !t.done && !!t.due && t.due < today;

  // ---- Completing a task: the title is struck through, then the row slides away ----
  // The task is only really completed once the animation ends, so it can be cancelled by ticking again.
  const STRIKE_MS = 420; // time for the line to draw (and a short pause)
  const LEAVE_MS = 460; // slide-out and collapse
  let phase = $state<Record<string, 'strike' | 'leave' | 'arrive'>>({});
  const animating = (id: string) => phase[id] === 'strike' || phase[id] === 'leave';
  const timers = new Map<string, ReturnType<typeof setTimeout>[]>();
  const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rowEl = (id: string) => document.querySelector<HTMLElement>(`.list li.task[data-id="${CSS.escape(id)}"]`);

  function cancelCheck(id: string) {
    timers.get(id)?.forEach(clearTimeout);
    timers.delete(id);
    delete phase[id];
    const el = rowEl(id);
    if (el) el.style.height = '';
  }

  /**
   * `neighbor`: the row to focus afterwards when this one leaves the list.
   * The row always strikes through and slides away. In views that keep completed tasks (like "All")
   * it then reappears in its new place with a short fade-in.
   */
  function check(t: Task, neighbor: string | null = null) {
    if (animating(t.id)) return cancelCheck(t.id); // ticked again mid-animation: change of mind
    // Unticking, or a row being edited: the strike-through simply animates by itself.
    if (t.done || t.id === openId || reduceMotion()) return store.toggleTask(t);

    const el = rowEl(t.id);
    const hadFocus = !!el?.contains(document.activeElement);
    phase[t.id] = 'strike';
    const first = setTimeout(() => {
      const row = rowEl(t.id);
      if (row) { row.style.height = `${row.offsetHeight}px`; void row.offsetHeight; } // fix the height so it can animate to 0
      phase[t.id] = 'leave';
      const second = setTimeout(async () => {
        store.toggleTask(t);
        timers.delete(t.id);
        delete phase[t.id];
        await tick();
        const back = rowEl(t.id); // still listed (e.g. the "All" view): bring it back in at its new place
        if (back) {
          back.style.height = '';
          phase[t.id] = 'arrive';
          timers.set(t.id, [setTimeout(() => { delete phase[t.id]; timers.delete(t.id); }, 450)]);
        }
        if (hadFocus) focusRow(back ? t.id : neighbor);
      }, LEAVE_MS);
      timers.set(t.id, [second]);
    }, STRIKE_MS);
    timers.set(t.id, [first]);
  }

  // ---- Keyboard shortcuts (n new, / search, f filter, j/k move, x complete, e open, Delete remove) ----
  const rowButtons = () => [...document.querySelectorAll<HTMLElement>('.list li.task:not(.editing) .tmain')];
  const idOf = (el: Element | null | undefined) => el?.closest('li.task')?.getAttribute('data-id') ?? null;
  /** The row to focus when this one disappears: the one after it, or the one before. */
  const neighborOf = (id: string) => {
    const rows = rowButtons();
    const i = rows.findIndex((b) => idOf(b) === id);
    return idOf(rows[i + 1] ?? rows[i - 1]);
  };
  const focusRow = async (id: string | null) => {
    await tick();
    if (id) document.querySelector<HTMLElement>(`.list li.task[data-id="${CSS.escape(id)}"] .tmain`)?.focus();
  };

  function onKey(e: KeyboardEvent) {
    if (hasModifier(e) || isTyping(e)) return;
    const target = e.target as Element;
    if (target.closest('.fmenu, .dp, .backup, .subrow')) return; // popovers handle their own keys

    const rows = rowButtons();
    const cur = target.closest('.tmain') as HTMLElement | null;
    const i = cur ? rows.indexOf(cur) : -1;
    const move = (d: number) => {
      const next = rows[i < 0 ? (d > 0 ? 0 : rows.length - 1) : Math.min(Math.max(i + d, 0), rows.length - 1)];
      next?.focus();
      next?.scrollIntoView({ block: 'nearest' });
    };

    switch (e.key) {
      case 'n': startNew(); break;
      case '/': searching = true; break;
      case 'f': menuOpen = !menuOpen; break;
      case 'j': move(1); break;
      case 'k': move(-1); break;
      case 'ArrowDown': if (!cur) return; move(1); break;
      case 'ArrowUp': if (!cur) return; move(-1); break;
      case 'e': if (!cur) return; cur.click(); break;
      case 'x':
      case 'Delete':
      case 'Backspace':
      case '#': {
        if (!cur) return;
        const id = idOf(cur);
        const task = store.tasks.find((t) => t.id === id);
        if (!task) return;
        const neighbor = idOf(rows[i + 1] ?? rows[i - 1]);
        if (e.key === 'x') {
          check(task, neighbor);
          focusRow(task.id); // stays on this row until it slides away
        } else {
          store.removeTask(task.id);
          focusRow(neighbor);
        }
        break;
      }
      default: return;
    }
    e.preventDefault();
  }

  function onWindowClick(e: MouseEvent) {
    if (menuOpen && !inside(e, '.fwrap')) menuOpen = false;
  }
</script>

{#snippet row(t: Task)}
  {@const s = store.subject(t.subjectId)}
  {@const isOpen = openId === t.id}
  <li class="task" data-id={t.id} class:done={t.done} class:completing={animating(t.id)} class:leaving={phase[t.id] === 'leave'} class:arriving={phase[t.id] === 'arrive'}
    class:open={isOpen} class:editing={isOpen}>
    {#if isOpen}
      <TaskEditor taskId={t.id} onclose={() => (openId = null)} />
    {:else}
      <div class="trow">
        <input type="checkbox" checked={t.done || animating(t.id)} onchange={() => check(t, neighborOf(t.id))} aria-label="Done" />
        <button class="tmain" onclick={() => openTask(t.id)}>
          <span class="title">{t.title}</span>
          {#if t.description}<span class="subtitle">{t.description}</span>{/if}
        </button>
        {#if s && !subject && effGroup !== 'subject'}<span class="tag" style:--c={s.color}>{s.name}</span>{/if}
        {#if t.repeat}<span class="rep" title={repeatLabel(t.repeat)} role="img" aria-label={repeatLabel(t.repeat)}>↻</span>{/if}
        {#if t.due && effGroup !== 'due'}<span class="due" class:overdue={overdue(t)}>{label(t)}</span>{/if}
        <button class="x" onclick={() => store.removeTask(t.id)} aria-label="Delete task">✕</button>
      </div>
    {/if}
  </li>
{/snippet}

<svelte:window onclick={onWindowClick} onkeydown={onKey} />

<section class="panel">
  <h2 class="thead">
    {#if subject && !embedded}
      <span class="dot-lg" style:background={subject.color}></span>
      {subject.name}
    {:else}
      Tasks
    {/if}
    {#if filterDate}<button class="chip" onclick={onclearDate}>{filterDate} ✕</button>{/if}
    <button class="primary addbtn" onclick={startNew}>＋ Add task</button>
  </h2>

  <div class="toolbar">
    <div class="tleft">
      <span class="muted">{visible.length} {visible.length === 1 ? 'task' : 'tasks'}</span>
      {#if searching}
        <div class="sbox">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3" /></svg>
          <!-- svelte-ignore a11y_autofocus -->
          <input autofocus type="text" placeholder="Search tasks" aria-label="Search tasks" bind:value={query}
            onkeydown={(e) => e.key === 'Escape' && closeSearch()} onblur={() => !query && (searching = false)} />
          {#if query}<button class="x" aria-label="Clear search" onclick={closeSearch}>✕</button>{/if}
        </div>
      {:else}
        <button class="sbtn" aria-label="Search tasks" title="Search" onclick={() => (searching = true)}>
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3" /></svg>
        </button>
      {/if}
    </div>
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
            {#each SORT.filter(([v]) => !(subject && v === 'subject')) as [v, l]}
              <button role="menuitemradio" aria-checked={effSort === v} class="fopt" class:on={effSort === v} onclick={() => (sortBy = v)}>{l}</button>
            {/each}
            <button role="menuitemcheckbox" aria-checked={desc} class="fopt" class:on={desc} onclick={() => (desc = !desc)}>Reverse order</button>
          </div>
          <div class="fgroup" role="group" aria-label="Group by">
            <span class="fhead">Group by</span>
            {#each GROUP.filter(([v]) => !(subject && v === 'subject')) as [v, l]}
              <button role="menuitemradio" aria-checked={effGroup === v} class="fopt" class:on={effGroup === v} onclick={() => (groupBy = v)}>{l}</button>
            {/each}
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
    {#if groups}
      {#each groups as g (g.key)}
        {@const closed = isClosed(g)}
        <li class="ghead">
          <button aria-expanded={!closed} onclick={() => toggleGroup(g)}>
            <svg class="chev" class:closed viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            {#if g.color}<span class="dot" style:background={g.color}></span>{/if}
            <span class="gname" class:od={g.overdue}>{g.label}</span>
            <span class="gcount">{g.tasks.length}</span>
          </button>
        </li>
        {#if !closed}
          {#each g.tasks as t (t.id)}{@render row(t)}{/each}
        {/if}
      {:else}
        <li class="empty">{q ? `No tasks match “${query.trim()}”` : 'Nothing here. Clear skies ✦'}</li>
      {/each}
    {:else}
      {#each visible as t (t.id)}
        {@render row(t)}
      {:else}
        <li class="empty">{q ? `No tasks match “${query.trim()}”` : 'Nothing here. Clear skies ✦'}</li>
      {/each}
    {/if}
  </ul>
</section>
