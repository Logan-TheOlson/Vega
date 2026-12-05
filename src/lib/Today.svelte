<script lang="ts">
  import { store, ymd, type Task } from './store.svelte';
  import { formatDue, formatTime, type SubjectEvent } from './model';
  import { todayView } from './today';
  import type { StepRef } from './project';

  /** One page for what needs attention now: overdue tasks, today's tasks and dates, and the coming week. */
  let { onopen }: { onopen: (subjectId: string | null, taskId?: string) => void } = $props();

  const today = ymd(new Date());
  const view = $derived(todayView(store.tasks, store.events, today));
  const heading = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const empty = $derived(!view.overdue.length && !view.overdueSteps.length && !view.today.tasks.length && !view.today.events.length && !view.today.steps.length);
</script>

{#snippet taskRow(t: Task, showDue: boolean)}
  {@const s = store.subject(t.subjectId)}
  <li class="task" class:done={t.done}>
    <div class="trow">
      <input type="checkbox" checked={t.done} onchange={() => store.toggleTask(t)} aria-label="Done" />
      <button class="tmain" onclick={() => onopen(t.subjectId, t.id)}>
        <span class="title">{t.title}</span>
        {#if t.description}<span class="subtitle">{t.description}</span>{/if}
      </button>
      {#if s}<span class="tag" style:--c={s.color}>{s.name}</span>{/if}
      {#if showDue && t.due}<span class="due overdue">{formatDue(t.due)}</span>{/if}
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

<section class="panel today">
  <h2 class="thead">Today <span class="today-date">{heading}</span></h2>

  {#if view.overdue.length || view.overdueSteps.length}
    <h3 class="today-h bad">Overdue</h3>
    <ul class="list">
      {#each view.overdue as t (t.id)}{@render taskRow(t, true)}{/each}
      {#each view.overdueSteps as r (r.step.id)}{@render stepRow(r, true)}{/each}
    </ul>
  {/if}

  <h3 class="today-h">Today</h3>
  {#if view.today.events.length}
    <div class="dayevents">{#each view.today.events as e (e.id)}{@render eventRow(e)}{/each}</div>
  {/if}
  {#if view.today.tasks.length || view.today.steps.length}
    <ul class="list">
      {#each view.today.tasks as t (t.id)}{@render taskRow(t, false)}{/each}
      {#each view.today.steps as r (r.step.id)}{@render stepRow(r, false)}{/each}
    </ul>
  {:else if !view.today.events.length}
    <p class="muted today-empty">{empty ? 'Nothing due today. Enjoy the space.' : 'Nothing else due today.'}</p>
  {/if}

  {#if view.upcoming.length}
    <h3 class="today-h">Coming up</h3>
    {#each view.upcoming as day (day.date)}
      <h4 class="today-day">{formatDue(day.date)}</h4>
      {#if day.events.length}<div class="dayevents">{#each day.events as e (e.id)}{@render eventRow(e)}{/each}</div>{/if}
      {#if day.tasks.length || day.steps.length}
        <ul class="list">
          {#each day.tasks as t (t.id)}{@render taskRow(t, false)}{/each}
          {#each day.steps as r (r.step.id)}{@render stepRow(r, false)}{/each}
        </ul>
      {/if}
    {/each}
  {/if}
</section>
