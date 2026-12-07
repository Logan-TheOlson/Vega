<script lang="ts">
  import { store, ymd, MISC_ID, type Task } from './store.svelte';
  import { formatDue, formatTime, type SubjectEvent } from './model';
  import { ago, dayChip, dayItems, recentNotes, todayView, weekStrip } from './today';
  import { isProject, nextStep, progress, status, STATUS_LABEL } from './project';
  import QuickAdd from './QuickAdd.svelte';
  import Select from './Select.svelte';
  import DayRow from './DayRow.svelte';
  import type { DayItem } from './today';
  import type { StepRef } from './project';
  import { Completion } from './completion.svelte';

  /** One page for what needs attention now: overdue tasks, today's tasks and dates, and the coming week. */
  let { onopen, onnote, oncalendar }: { onopen: (subjectId: string | null, taskId?: string) => void; onnote: (id: string) => void; oncalendar: () => void } = $props();

  const today = ymd(new Date());
  const completion = new Completion('.today', () => false, () => {}); // ticking a task off: struck through, then the row slides away
  const view = $derived(todayView(store.tasks, store.events, today));
  const heading = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const allDay = $derived(view.today.events.filter((e) => !e.time));
  const week = $derived(weekStrip(view, today));
  const projects = $derived(store.tasks.filter((t) => !t.done && isProject(t) && t.steps!.length && t.steps!.some((x) => !x.done)).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')).slice(0, 3));
  const recent = $derived(recentNotes(store.notes, 3));
  let addTo = $state(MISC_ID);
  const addOptions = $derived(store.subjects.map((s) => ({ value: s.id, label: s.name, color: s.color })));
  const addTarget = $derived(store.subjects.some((s) => s.id === addTo) ? addTo : (store.subjects[0]?.id ?? MISC_ID));
  const empty = $derived(!view.overdue.length && !view.overdueSteps.length && !view.today.tasks.length && !view.today.events.length && !view.today.steps.length);
</script>

{#snippet taskRow(t: Task, showDue: boolean)}
  {@const s = store.subject(t.subjectId)}
  <li class="task" data-id={t.id} class:done={t.done} class:completing={completion.animating(t.id)} class:leaving={completion.leaving(t.id)} class:arriving={completion.arriving(t.id)}>
    <div class="trow">
      <input type="checkbox" checked={t.done || completion.animating(t.id)} onchange={() => completion.check(t)} aria-label="Done" />
      <button class="tmain" onclick={() => onopen(t.subjectId, t.id)}>
        <span class="title">{t.title}</span>
        {#if t.description}<span class="subtitle">{t.description}</span>{/if}
      </button>
      {#if s}<span class="tag" style:--c={s.color}>{s.name}</span>{/if}
      {#if showDue && t.due}<span class="due overdue">{formatDue(t.due)}{t.dueTime ? ` · ${formatTime(t.dueTime)}` : ''}</span>{:else if t.dueTime}<span class="due">{formatTime(t.dueTime)}</span>{/if}
    </div>
  </li>
{/snippet}

{#snippet stepRow(r: StepRef, showDue: boolean)}
  {@const s = store.subject(r.task.subjectId)}
  <li class="task" data-id={r.step.id} class:done={r.step.done} class:completing={completion.animating(r.step.id)} class:leaving={completion.leaving(r.step.id)} class:arriving={completion.arriving(r.step.id)}>
    <div class="trow">
      <input type="checkbox" checked={r.step.done || completion.animating(r.step.id)} onchange={() => completion.checkStep(r.task, r.step)} aria-label="Step done" />
      <button class="tmain" onclick={() => onopen(r.task.subjectId, r.task.id)}>
        <span class="title">{r.step.title}</span>
        <span class="subtitle">Step of {r.task.title}</span>
      </button>
      {#if s}<span class="tag" style:--c={s.color}>{s.name}</span>{/if}
      {#if showDue && r.step.due}<span class="due overdue">{formatDue(r.step.due)}</span>{/if}
    </div>
  </li>
{/snippet}

{#snippet eventRow(e: SubjectEvent)}
  {@const s = store.subject(e.subjectId)}
  <button class="dayev" style:--c={e.color ?? s?.color ?? 'var(--accent)'} onclick={() => onopen(e.subjectId)} title="Open {s?.name ?? 'subject'}">
    <span class="evbar"></span>
    <span class="evtext">
      <span class="title">{e.title}</span>
      <span class="subtitle">{s?.name ?? ''}{e.time ? ` · ${formatTime(e.time)}` : ''}{e.description ? ` · ${e.description}` : ''}</span>
    </span>
  </button>
{/snippet}

{#snippet soonRow(it: DayItem)}
  {@const sub = store.subject(it.subjectId)}
  {#if it.kind === 'event'}
    <button class="soon-row event" style:--c={it.color ?? sub?.color ?? 'var(--accent)'} onclick={() => onopen(it.subjectId)} title="Open {sub?.name ?? 'subject'}">
      <span class="soon-bar"></span><span class="soon-title">{it.title}</span><span class="soon-meta">{it.time ? formatTime(it.time) : 'all day'}</span>
    </button>
  {:else}
    <button class="soon-row task" style:--c={sub?.color ?? 'var(--muted)'} onclick={() => onopen(it.subjectId, it.taskId)} title="Open {sub?.name ?? 'subject'}">
      <span class="soon-box"></span><span class="soon-title">{it.title}</span><span class="soon-meta">{it.time ? formatTime(it.time) : it.step ? 'step' : 'due'}</span>
    </button>
  {/if}
{/snippet}

<section class="today">
  <header class="hub-head">
    <h1>Today <span class="today-date">{heading}</span></h1>
    <QuickAdd subjectId={addTarget} />
    <Select value={addTarget} options={addOptions} onchange={(v) => v && (addTo = v)} label="Subject to add to" variant="pill" align="right" float />
  </header>

  <div class="today-grid">
    <div class="today-main today-group">
    <div class="today-card today-line">
      <h3 class="today-h">Timeline</h3>
      {#if allDay.length}
        <div class="today-allday">
          {#each allDay as e (e.id)}
            <button class="allday-chip" style:--c={e.color ?? store.subject(e.subjectId)?.color ?? 'var(--accent)'} onclick={() => onopen(e.subjectId)} title="Open {store.subject(e.subjectId)?.name ?? 'subject'}">
              <i></i>{e.title}<span>{store.subject(e.subjectId)?.name ?? ''}</span>
            </button>
          {/each}
        </div>
      {/if}
      <DayRow events={store.events} tasks={store.tasks} {today} colorOf={(id) => store.subject(id)?.color ?? 'var(--accent)'} nameOf={(id) => store.subject(id)?.name ?? ''} onopen={(id) => onopen(id)} />
    </div>

      {#if view.overdue.length || view.overdueSteps.length}
        <div class="today-card overdue">
          <h3 class="today-h bad">Overdue</h3>
          <ul class="list">
            {#each view.overdue as t (t.id)}{@render taskRow(t, true)}{/each}
            {#each view.overdueSteps as r (r.step.id)}{@render stepRow(r, true)}{/each}
          </ul>
        </div>
      {/if}

      <div class="today-card grow">
        <h3 class="today-h">Due today</h3>
        {#if view.today.tasks.length || view.today.steps.length}
          <ul class="list">
            {#each view.today.tasks as t (t.id)}{@render taskRow(t, false)}{/each}
            {#each view.today.steps as r (r.step.id)}{@render stepRow(r, false)}{/each}
          </ul>
        {:else}
          <p class="muted today-empty">{empty ? 'Nothing due today. Enjoy the space.' : 'Nothing else due today.'}</p>
        {/if}
      </div>

      {#if projects.length || recent.length}
        <div class="today-card keep">
          {#if projects.length}
            <h3 class="today-h">Projects in progress</h3>
            {#each projects as p (p.id)}
              {@const pr = progress(p)}
              {@const st = status(p, today)}
              {@const nx = nextStep(p)}
              {@const sub = store.subject(p.subjectId)}
              <button class="proj" style:--c={sub?.color ?? 'var(--accent)'} onclick={() => onopen(p.subjectId, p.id)}>
                <span class="proj-top"><b>{p.title}</b><span class="proj-n">{pr.done}/{pr.total}</span>{#if st && st !== 'ok'}<span class="proj-st {st}">{STATUS_LABEL[st]}</span>{/if}</span>
                <span class="proj-bar"><i style:width="{pr.pct}%"></i></span>
                <span class="proj-next muted">{nx ? `Next: ${nx.title}${nx.due ? ` · ${formatDue(nx.due)}` : ''}` : ''}{sub ? ` · ${sub.name}` : ''}</span>
              </button>
            {/each}
          {/if}
          {#if recent.length}
            <h3 class="today-h">Jump back in</h3>
            {#each recent as n (n.id)}
              {@const sub = store.subject(n.subjectId)}
              <button class="recent" style:--c={sub?.color ?? 'var(--muted)'} onclick={() => onnote(n.id)}>
                <i></i><span class="recent-title">{n.title || 'Untitled'}</span><span class="recent-meta">{sub?.name ?? ''} · {ago(n.updated, Date.now())}</span>
              </button>
            {/each}
          {/if}
        </div>
      {/if}
    </div>

    <aside class="today-soon today-group" aria-label="Coming up">
        <h3 class="today-h">Ahead</h3>
        <div class="weekstrip">
          {#each week as d (d.date)}
            <button class="wday" class:now={d.today} onclick={oncalendar} title="Open the calendar" aria-label="{d.weekday} {d.n}: {d.events} dates, {d.tasks} tasks">
              <span>{d.weekday}</span><b>{d.n}</b>
              <i class="dots">{#if d.events}<em class="ev"></em>{/if}{#if d.tasks}<em class="tk"></em>{/if}</i>
            </button>
          {/each}
        </div>
        <h3 class="today-h sub">Coming up</h3>
        {#each view.upcoming as day (day.date)}
          {@const chip = dayChip(day.date, today)}
          <div class="soon-day">
            <div class="soon-chip"><span>{chip.weekday}</span><b>{chip.n}</b></div>
            <div class="soon-items">
              <div class="soon-name">{chip.name}</div>
              {#each dayItems(day) as it (it.kind + it.id)}{@render soonRow(it)}{/each}
            </div>
          </div>
        {:else}
          <p class="muted today-empty">Nothing in the next week.</p>
        {/each}
    </aside>
  </div>
</section>
