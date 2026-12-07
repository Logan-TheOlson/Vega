<script lang="ts">
  import { store, ymd, type Task } from './store.svelte';
  import { formatDue, formatTime, type SubjectEvent } from './model';
  import { dayChip, dayItems, todayView } from './today';
  import DayRail from './DayRail.svelte';
  import type { DayItem } from './today';
  import type { StepRef } from './project';
  import { Completion } from './completion.svelte';

  /** One page for what needs attention now: overdue tasks, today's tasks and dates, and the coming week. */
  let { onopen }: { onopen: (subjectId: string | null, taskId?: string) => void } = $props();

  const today = ymd(new Date());
  const completion = new Completion('.today', () => false, () => {}); // ticking a task off: struck through, then the row slides away
  const view = $derived(todayView(store.tasks, store.events, today));
  const heading = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const allDay = $derived(view.today.events.filter((e) => !e.time));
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
  <li class="task" class:done={r.step.done}>
    <div class="trow">
      <input type="checkbox" checked={r.step.done} onchange={() => store.toggleStep(r.task, r.step)} aria-label="Step done" />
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

<section class="panel today">
  <h2 class="thead">Today <span class="today-date">{heading}</span></h2>

  <div class="today-grid">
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
      <DayRail events={store.events} tasks={store.tasks} {today} px={46} colorOf={(id) => store.subject(id)?.color ?? 'var(--accent)'} nameOf={(id) => store.subject(id)?.name ?? ''} onopen={(id) => onopen(id)} />
    </div>

    <div class="today-main">
      {#if view.overdue.length || view.overdueSteps.length}
        <div class="today-card overdue">
          <h3 class="today-h bad">Overdue</h3>
          <ul class="list">
            {#each view.overdue as t (t.id)}{@render taskRow(t, true)}{/each}
            {#each view.overdueSteps as r (r.step.id)}{@render stepRow(r, true)}{/each}
          </ul>
        </div>
      {/if}

      <div class="today-card">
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

    </div>

    <aside class="today-soon today-card" aria-label="Coming up">
        <h3 class="today-h">Coming up</h3>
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
