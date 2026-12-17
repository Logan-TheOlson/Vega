<script lang="ts">
  import { clock } from './clock.svelte';
  import { store, ymd } from './store.svelte';
  import { layoutStore } from './layout.svelte';
  import { nav } from './nav.svelte';
  import Dock from './Dock.svelte';
  import DatesPanel from './DatesPanel.svelte';
  import Tasks from './Tasks.svelte';
  import Notes from './Notes.svelte';
  import Files from './Files.svelte';
  import DayLine from './DayLine.svelte';
  import Skyline from './Skyline.svelte';
  import { nextEventDate } from './model';
  import { PANEL_LABELS as LABELS, type PanelId } from './layout';

  /** A subject's page: the header and add bar on top, and below them the panels in the user's own layout. */
  let { subjectId }: { subjectId: string } = $props();

  const subject = $derived(store.subject(subjectId));
  const today = $derived(clock.today);

  const openTasks = $derived(store.tasks.filter((t) => t.subjectId === subjectId && !t.done));
  const events = $derived(store.events.filter((e) => e.subjectId === subjectId));

  // Search and Today can ask for one task or note of this subject: bring its panel to the front.
  $effect(() => {
    const r = nav.reveal;
    if (!r) return;
    const owner = r.kind === 'task' ? store.tasks.find((t) => t.id === r.id) : r.kind === 'event' ? store.events.find((e) => e.id === r.id) : store.notes.find((n) => n.id === r.id);
    if (owner?.subjectId !== subjectId) return;
    const panel: PanelId = r.kind === 'task' ? 'tasks' : r.kind === 'event' ? 'dates' : 'notes';
    if (layoutStore.isHidden(panel)) layoutStore.toggle(panel);
    const group = layoutStore.layout.columns.flatMap((c) => c.groups).find((g) => g.panels.includes(panel));
    if (group) layoutStore.activate(group.id, panel);
  });

  /** The day line is as wide as the column holding Tasks, however that column is currently folded or not. */
  const dayWidth = $derived.by(() => {
    const cols = layoutStore.layout.columns;
    const col = cols.find((c) => c.groups.some((g) => g.panels.includes('tasks')));
    const total = cols.reduce((a, c) => a + c.size, 0);
    return col && total ? `calc((100% - ${12 * (cols.length - 1)}px) * ${col.size / total})` : null;
  });

  const badges = $derived<Partial<Record<PanelId, number>>>({
    notes: store.notes.filter((n) => n.subjectId === subjectId).length,
    tasks: openTasks.length,
    dates: events.filter((e) => nextEventDate(e, today) !== null).length,
    files: store.attachments.filter((a) => a.subjectId === subjectId).length
  });
</script>

{#if subject}
  <div class="sp">
    <header class="hub-head sp-head" style:--dl-w={dayWidth}>
      <span class="dot" style:background={subject.color}></span>
      <h1>{subject.name}</h1>
      <Skyline />
      <DayLine {events} color={subject.color} {today} onopen={(id) => (nav.reveal = { kind: 'event', id })} />
    </header>

    <Dock labels={LABELS} {badges}>
      {#snippet panel(id)}
        {#if id === 'notes'}
          <Notes {subjectId} keys={false} />
        {:else if id === 'tasks'}
          <Tasks {subjectId} embedded />
        {:else if id === 'dates'}
          <DatesPanel {subjectId} />
        {:else}
          <Files {subjectId} />
        {/if}
      {/snippet}
    </Dock>
  </div>
{/if}
