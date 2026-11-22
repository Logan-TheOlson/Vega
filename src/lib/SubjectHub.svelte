<script lang="ts">
  import { store, ymd } from './store.svelte';
  import Tasks from './Tasks.svelte';
  import Notes from './Notes.svelte';
  import Files from './Files.svelte';
  import Events from './Events.svelte';
  import { eventOccurrences, formatDue, formatSize, formatTime, nextEventDate, type SubjectEvent } from './model';

  let { subjectId }: { subjectId: string } = $props();

  const TABS = ['overview', 'tasks', 'notes', 'files', 'dates'] as const;
  type HubTab = (typeof TABS)[number];
  const LABELS: Record<HubTab, string> = { overview: 'Overview', tasks: 'Tasks', notes: 'Notes', files: 'Files & links', dates: 'Dates' };

  const saved = (() => { try { return localStorage.getItem('vega.hubtab'); } catch { return null; } })();
  let tab = $state<HubTab>(TABS.includes(saved as HubTab) ? (saved as HubTab) : 'overview');
  function go(t: HubTab) {
    tab = t;
    try { localStorage.setItem('vega.hubtab', t); } catch {}
  }

  const subject = $derived(store.subject(subjectId));
  const today = ymd(new Date());
  const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };

  // ---- numbers for the tab badges and the overview ----
  const openTasks = $derived(
    store.tasks.filter((t) => t.subjectId === subjectId && !t.done)
      .toSorted((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.created - a.created)
  );
  const overdue = $derived(openTasks.filter((t) => t.due && t.due < today).length);
  const notes = $derived(store.notes.filter((n) => n.subjectId === subjectId).toSorted((a, b) => b.updated - a.updated));
  const files = $derived(store.attachments.filter((a) => a.subjectId === subjectId).toSorted((a, b) => b.added - a.added));
  const events = $derived(store.events.filter((e) => e.subjectId === subjectId));

  type Coming = { e: SubjectEvent; date: string };
  /** The next few dated things in the coming month, class meetings included. */
  const coming = $derived(
    events
      .flatMap((e) => eventOccurrences(e, today, inDays(30)).map((date) => ({ e, date })))
      .toSorted((a: Coming, b: Coming) => a.date.localeCompare(b.date) || (a.e.time ?? '').localeCompare(b.e.time ?? ''))
  );
  const comingCount = $derived(events.filter((e) => nextEventDate(e, today) !== null).length);
  const nextUp = $derived(coming[0]);

  const counts = $derived<Partial<Record<HubTab, number>>>({ tasks: openTasks.length, notes: notes.length, files: files.length, dates: comingCount });
</script>

{#if subject}
  <div class="hub">
    <header class="hub-head">
      <span class="dot-lg" style:background={subject.color}></span>
      <h1>{subject.name}</h1>
      <div class="hub-stats">
        <span><b>{openTasks.length}</b> open {openTasks.length === 1 ? 'task' : 'tasks'}</span>
        {#if overdue}<span class="bad"><b>{overdue}</b> overdue</span>{/if}
        {#if nextUp}<span>Next: <b>{nextUp.e.title}</b>, {formatDue(nextUp.date)}</span>{/if}
      </div>
    </header>

    <div class="hub-tabs" role="tablist" aria-label="{subject.name} sections">
      {#each TABS as t (t)}
        <button role="tab" class="hub-tab" class:active={tab === t} aria-selected={tab === t} onclick={() => go(t)}>
          {LABELS[t]}{#if counts[t]}<span class="badge">{counts[t]}</span>{/if}
        </button>
      {/each}
    </div>

    <div class="hub-body" role="tabpanel">
      {#if tab === 'overview'}
        <div class="hub-grid">
          <section class="hcard">
            <h3>Due soon</h3>
            <ul class="hlist">
              {#each openTasks.slice(0, 5) as t (t.id)}
                <li><button onclick={() => go('tasks')}>
                  <span class="title">{t.title}</span>
                  {#if t.due}<span class="due" class:overdue={t.due < today}>{formatDue(t.due)}</span>{/if}
                </button></li>
              {:else}
                <li class="hempty">No open tasks.</li>
              {/each}
            </ul>
            <button class="hmore" onclick={() => go('tasks')}>All tasks →</button>
          </section>

          <section class="hcard">
            <h3>Coming up</h3>
            <ul class="hlist">
              {#each coming.slice(0, 5) as c (c.e.id + c.date)}
                <li><button onclick={() => go('dates')}>
                  <span class="title">{c.e.title}</span>
                  <span class="due">{formatDue(c.date)}{c.e.time ? ` · ${formatTime(c.e.time)}` : ''}</span>
                </button></li>
              {:else}
                <li class="hempty">Nothing in the next 30 days.</li>
              {/each}
            </ul>
            <button class="hmore" onclick={() => go('dates')}>{events.length ? 'All dates →' : 'Add a date →'}</button>
          </section>

          <section class="hcard">
            <h3>Notes</h3>
            <ul class="hlist">
              {#each notes.slice(0, 4) as n (n.id)}
                <li><button onclick={() => go('notes')}><span class="title">{n.title || 'Untitled'}</span></button></li>
              {:else}
                <li class="hempty">No notes for this subject yet.</li>
              {/each}
            </ul>
            <button class="hmore" onclick={() => go('notes')}>{notes.length ? 'All notes →' : 'Write a note →'}</button>
          </section>

          <section class="hcard">
            <h3>Files &amp; links</h3>
            <ul class="hlist">
              {#each files.slice(0, 4) as a (a.id)}
                <li><button onclick={() => store.openAttachment(a)} title="Open">
                  <span class="title">{a.name}</span>
                  <span class="due">{a.kind === 'file' ? formatSize(a.size) : 'link'}</span>
                </button></li>
              {:else}
                <li class="hempty">No files or links yet.</li>
              {/each}
            </ul>
            <button class="hmore" onclick={() => go('files')}>{files.length ? 'All files →' : 'Add files →'}</button>
          </section>
        </div>
      {:else if tab === 'tasks'}
        <Tasks {subjectId} embedded />
      {:else if tab === 'notes'}
        <Notes {subjectId} />
      {:else if tab === 'files'}
        <Files {subjectId} />
      {:else}
        <Events {subjectId} />
      {/if}
    </div>
  </div>
{/if}
