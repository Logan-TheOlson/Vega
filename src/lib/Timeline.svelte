<script lang="ts">
  import { clock } from './clock.svelte';
  import { store, ymd } from './store.svelte';
  import TaskEditor from './TaskEditor.svelte';
  import EventEditor from './EventEditor.svelte';
  import { Completion } from './completion.svelte';
  import { buildTimeline } from './timeline';
  import { formatDue, formatTime, repeatLabel } from './model';

  /** Everything coming up for a subject, tasks and dates together, soonest first. */
  let { subjectId }: { subjectId: string } = $props();

  const today = $derived(clock.today);
  let days = $state(14);
  let openTask = $state<string | null>(null);
  let openEvent = $state<string | null>(null);

  const groups = $derived(
    buildTimeline(
      store.tasks.filter((t) => t.subjectId === subjectId),
      store.events.filter((e) => e.subjectId === subjectId),
      today,
      days
    )
  );
  const total = $derived(groups.reduce((n, g) => n + g.items.length, 0));

  const rowButtons = () => [...document.querySelectorAll<HTMLElement>('.timeline li.task:not(.editing) .tmain')];
  const idOf = (el: Element | null | undefined) => el?.closest('li.task')?.getAttribute('data-id') ?? null;
  const focusRow = async (id: string | null) => {
    await Promise.resolve();
    if (id) document.querySelector<HTMLElement>(`.timeline li.task[data-id="${CSS.escape(id)}"] .tmain`)?.focus();
  };
  const neighborOf = (id: string) => {
    const rows = rowButtons();
    const i = rows.findIndex((b) => idOf(b) === id);
    return idOf(rows[i + 1] ?? rows[i - 1]);
  };
  const completion = new Completion('.timeline', (id) => id === openTask, (id) => focusRow(id));

  const showTask = (id: string) => { openEvent = null; openTask = id; };
  const showEvent = (id: string) => { openTask = null; openEvent = id; };
</script>

<section class="panel timeline">
  <h2 class="thead">
    Coming up
    <span class="muted tl-count">{total} {total === 1 ? 'item' : 'items'}</span>
  </h2>

  <div class="tl">
    {#each groups as g (g.key)}
      <h3 class="tl-day" class:overdue={g.overdue}>{g.overdue ? 'Overdue' : formatDue(g.key)}</h3>
      <ul class="list">
        {#each g.items as item (item.kind === 'task' ? item.task.id : `${item.event.id}@${item.date}`)}
          {#if item.kind === 'task'}
            {@const t = item.task}
            {@const isOpen = openTask === t.id}
            <li class="task" data-id={t.id} class:done={t.done} class:completing={completion.animating(t.id)}
              class:leaving={completion.leaving(t.id)} class:arriving={completion.arriving(t.id)} class:open={isOpen} class:editing={isOpen}>
              {#if isOpen}
                <TaskEditor taskId={t.id} onclose={() => (openTask = null)} />
              {:else}
                <div class="trow">
                  <input type="checkbox" checked={t.done || completion.animating(t.id)}
                    onchange={() => completion.check(t, neighborOf(t.id))} aria-label="Done" />
                  <button class="tmain" onclick={() => showTask(t.id)}>
                    <span class="title">{t.title}</span>
                    {#if t.description}<span class="subtitle">{t.description}</span>{/if}
                  </button>
                  {#if t.repeat}<span class="rep" title={repeatLabel(t.repeat)} role="img" aria-label={repeatLabel(t.repeat)}>↻</span>{/if}
                </div>
              {/if}
            </li>
          {:else}
            {@const e = item.event}
            {@const isOpen = openEvent === e.id}
            <li class="task event" class:open={isOpen} class:editing={isOpen}>
              {#if isOpen}
                <EventEditor eventId={e.id} occurrence={item.date} onclose={() => (openEvent = null)} />
              {:else}
                <div class="trow">
                  <span class="evicon" aria-hidden="true" title="Date">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
                  </span>
                  <button class="tmain" onclick={() => showEvent(e.id)}>
                    <span class="title">{e.title}</span>
                    <span class="subtitle">{e.time ? formatTime(e.time) : 'All day'}{e.repeat ? ` · ${repeatLabel(e.repeat)}` : ''}</span>
                    {#if e.description}<span class="subtitle">{e.description}</span>{/if}
                  </button>
                  {#if e.repeat}<span class="rep" title={repeatLabel(e.repeat)} role="img" aria-label={repeatLabel(e.repeat)}>↻</span>{/if}
                </div>
              {/if}
            </li>
          {/if}
        {/each}
      </ul>
    {:else}
      <p class="empty tl-empty">Nothing coming up in the next {days} days.</p>
    {/each}
  </div>

  <div class="tl-foot">
    {#if days === 14}
      <button onclick={() => (days = 60)}>Show the next 60 days</button>
    {:else}
      <button onclick={() => (days = 14)}>Show only the next 14 days</button>
    {/if}
  </div>
</section>
