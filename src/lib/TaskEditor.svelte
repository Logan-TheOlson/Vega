<script lang="ts">
  import { store } from './store.svelte';
  import DatePicker from './DatePicker.svelte';
  import RepeatPicker from './RepeatPicker.svelte';
  import { firstOccurrence, ymd, type Repeat } from './model';

  /** Pass taskId to view/edit an existing task, or draft to create a new one. */
  let {
    taskId = null,
    draft = null,
    onclose
  }: { taskId?: string | null; draft?: { subjectId: string | null; due: string | null } | null; onclose: () => void } = $props();

  const task = $derived(taskId ? store.tasks.find((t) => t.id === taskId) : undefined);
  const isNew = $derived(!taskId);

  // Draft values for a new task (nothing is saved until "Add task").
  let nTitle = $state('');
  let nDesc = $state('');
  // Defaults are read once on open (a new editor is created for each new task).
  // svelte-ignore state_referenced_locally
  let nSubject = $state<string | null>(draft?.subjectId ?? null);
  // svelte-ignore state_referenced_locally
  let nDue = $state<string | null>(draft?.due ?? null);

  let nRepeat = $state<Repeat | null>(null);

  const repeat = $derived(task ? task.repeat : nRepeat);

  function setRepeat(next: Repeat | null) {
    // A repeating task needs a due date to repeat from.
    if (task) {
      task.repeat = next;
      if (next && !task.due) task.due = firstOccurrence(next, ymd(new Date()));
      store.touchTask();
    } else {
      nRepeat = next;
      if (next && !nDue) nDue = firstOccurrence(next, ymd(new Date()));
    }
  }

  let confirmDelete = $state(false);
  $effect(() => { taskId; confirmDelete = false; });

  const subjectId = $derived(task ? task.subjectId : nSubject);
  const dotColor = $derived(store.subject(subjectId)?.color ?? 'var(--line)');

  const created = $derived(
    task ? new Date(task.created).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : ''
  );

  function add() {
    const t = nTitle.trim();
    if (!t) return;
    store.addTask(t, nDue, nSubject, nDesc.trim(), nRepeat);
    onclose();
  }
  function remove() {
    if (!task) return;
    if (!confirmDelete) { confirmDelete = true; return; }
    store.removeTask(task.id);
    onclose();
  }
</script>

{#if isNew || task}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="ecard" role="group" aria-label={isNew ? 'New task' : 'Edit task'}
    onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), onclose())}>
    <div class="e-inner">
      <div class="m-top">
        {#if task}
          <input type="checkbox" checked={task.done} onchange={() => store.toggleTask(task)}
            aria-label={task.done ? 'Mark incomplete' : 'Mark complete'} />
          <!-- svelte-ignore a11y_autofocus -->
          <input class="m-title" class:done={task.done} autofocus aria-label="Title" bind:value={task.title} oninput={() => store.touchTask()}
            onkeydown={(e) => e.key === 'Enter' && onclose()}
            onblur={() => { if (!task.title.trim()) { task.title = 'Untitled task'; store.touchTask(); } }} />
        {:else}
          <!-- svelte-ignore a11y_autofocus -->
          <input class="m-title" autofocus placeholder="Task name" aria-label="Title" bind:value={nTitle}
            onkeydown={(e) => e.key === 'Enter' && add()} />
        {/if}
        <label class="pill pill-subject" aria-label="Subject">
        <span class="dot" style:background={dotColor}></span>
        {#if task}
          <select bind:value={task.subjectId} onchange={() => store.touchTask()}>
            <option value={null}>No subject</option>
            {#each store.subjects as sub (sub.id)}<option value={sub.id}>{sub.name}</option>{/each}
          </select>
        {:else}
          <select bind:value={nSubject}>
            <option value={null}>No subject</option>
            {#each store.subjects as sub (sub.id)}<option value={sub.id}>{sub.name}</option>{/each}
          </select>
        {/if}
      </label>
        <button class="x" onclick={onclose} aria-label="Close">✕</button>
      </div>

      <div class="m-chips">
        {#if task}
          <DatePicker value={task.due} onchange={(v) => { task.due = v; store.touchTask(); }} />
        {:else}
          <DatePicker value={nDue} onchange={(v) => (nDue = v)} />
        {/if}
        <RepeatPicker value={repeat} due={task ? task.due : nDue} onchange={setRepeat} />
      </div>

      {#if task}
        <textarea class="m-desc" rows="2" placeholder="Add a description"  aria-label="Description"
          bind:value={task.description} oninput={() => store.touchTask()}></textarea>
      {:else}
        <textarea class="m-desc" rows="2" placeholder="Add a description"  aria-label="Description" bind:value={nDesc}></textarea>
      {/if}


      <footer class="m-foot">
        {#if task}
          <span class="muted">Created {created}</span>
          <button class="danger" onclick={remove} onblur={() => (confirmDelete = false)}>
            {confirmDelete ? 'Click again to confirm' : 'Delete task'}
          </button>
        {:else}
          <button onclick={onclose}>Cancel</button>
          <button class="primary" disabled={!nTitle.trim()} onclick={add}>Add task</button>
        {/if}
      </footer>
    </div>
  </div>
{/if}
