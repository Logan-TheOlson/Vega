<script lang="ts">
  import { store, ymd } from './store.svelte';
  import QuickAdd from './QuickAdd.svelte';
  import Dock from './Dock.svelte';
  import LayoutMenu from './LayoutMenu.svelte';
  import DatesPanel from './DatesPanel.svelte';
  import Tasks from './Tasks.svelte';
  import Notes from './Notes.svelte';
  import Files from './Files.svelte';
  import { formatDue, nextEventDate } from './model';
  import type { PanelId } from './layout';

  /** A subject's page: the header and add bar on top, and below them the panels in the user's own layout. */
  let { subjectId }: { subjectId: string } = $props();

  const LABELS: Record<PanelId, string> = { notes: 'Notes', tasks: 'Tasks', dates: 'Dates', files: 'Files & links' };

  const subject = $derived(store.subject(subjectId));
  const today = ymd(new Date());

  const openTasks = $derived(store.tasks.filter((t) => t.subjectId === subjectId && !t.done));
  const overdue = $derived(openTasks.filter((t) => t.due && t.due < today).length);
  const events = $derived(store.events.filter((e) => e.subjectId === subjectId));
  const nextUp = $derived(
    events
      .flatMap((e) => { const d = nextEventDate(e, today); return d ? [{ e, d }] : []; })
      .toSorted((a, b) => a.d.localeCompare(b.d))[0]
  );

  const badges = $derived<Partial<Record<PanelId, number>>>({
    notes: store.notes.filter((n) => n.subjectId === subjectId).length,
    tasks: openTasks.length,
    dates: events.filter((e) => nextEventDate(e, today) !== null).length,
    files: store.attachments.filter((a) => a.subjectId === subjectId).length
  });
</script>

{#if subject}
  <div class="sp">
    <header class="hub-head">
      <span class="dot-lg" style:background={subject.color}></span>
      <h1>{subject.name}</h1>
      <QuickAdd {subjectId} />
      <div class="hub-stats">
        <span><b>{openTasks.length}</b> open {openTasks.length === 1 ? 'task' : 'tasks'}</span>
        {#if overdue}<span class="bad"><b>{overdue}</b> overdue</span>{/if}
        {#if nextUp}<span>Next: <b>{nextUp.e.title}</b>, {formatDue(nextUp.d)}</span>{/if}
        <LayoutMenu labels={LABELS} />
      </div>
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
