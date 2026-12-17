<script lang="ts">
  import { clock } from './clock.svelte';
  import { store } from './store.svelte';
  import DatePicker from './DatePicker.svelte';
  import StepTimeline from './StepTimeline.svelte';
  import RepeatPicker from './RepeatPicker.svelte';
  import Select from './Select.svelte';
  import { firstOccurrence, ymd, type Repeat, type Step } from './model';
  import { progress, spreadSteps } from './project';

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
  let nTime = $state<string | null>(null);

  let nRepeat = $state<Repeat | null>(null);

  const repeat = $derived(task ? task.repeat : nRepeat);

  // A project is a task with a list of steps. For a new task the steps live here until it is added.
  let nSteps = $state<Step[] | undefined>(undefined);
  let newStep = $state('');
  let confirmStop = $state(false);
  const steps = $derived(task ? task.steps : nSteps);
  const prog = $derived(progress({ steps } as never));

  function makeProject() {
    if (task) store.setProject(task, true);
    else { nSteps = []; nRepeat = null; }
  }
  function stopProject() {
    if (!confirmStop && steps?.length) { confirmStop = true; return; }
    confirmStop = false;
    if (task) store.setProject(task, false);
    else nSteps = undefined;
  }
  function addStep() {
    const title = newStep.trim();
    if (!title) return;
    if (task) store.addStep(task, title);
    else { nSteps = [...(nSteps ?? []), { id: crypto.randomUUID(), title, done: false, due: null }]; spreadDraft(); }
    newStep = '';
  }
  function toggleStep(st: Step) {
    if (task) store.toggleStep(task, st);
    else st.done = !st.done;
  }
  function removeStep(st: Step) {
    if (task) store.removeStep(task, st.id);
    else { nSteps = nSteps?.filter((x) => x.id !== st.id); spreadDraft(); }
  }
  /** Steps of a task not added yet get dates the same way (see store.respread). */
  const spreadDraft = () => { if (nSteps) spreadSteps(nSteps, clock.today, nDue); };
  const touchStep = () => task && store.touchTask();
  const dueDate = $derived(task ? task.due : nDue);
  const canSpread = $derived(!!dueDate && dueDate >= clock.today && !!steps?.some((s) => !s.done));
  /** Gives the steps still to do dates, evenly from today to the deadline (each date can still be changed). */
  function spread() { if (steps && spreadSteps(steps, clock.today, dueDate, true)) touchStep(); }

  /** A marker dragged on the timeline is a date set by hand, like one picked in the date field. */
  function moveStep(st: Step, day: string) { st.due = day; delete st.auto; touchStep(); }
  const showTimeline = $derived(!!dueDate && dueDate >= clock.today && !!steps?.length);

  function setRepeat(next: Repeat | null) {
    // A repeating task needs a due date to repeat from.
    if (task) {
      task.repeat = next;
      if (next && !task.due) task.due = firstOccurrence(next, clock.today);
      store.touchTask();
    } else {
      nRepeat = next;
      if (next && !nDue) nDue = firstOccurrence(next, clock.today);
    }
  }

  let confirmDelete = $state(false);
  $effect(() => { taskId; confirmDelete = false; confirmStop = false; });

  const subjectId = $derived(task ? task.subjectId : nSubject);
  const subjectOptions = $derived([
    ...store.subjects.map((x) => ({ value: x.id, label: x.name, color: x.color }))
  ]);

  const created = $derived(
    task ? new Date(task.created).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : ''
  );

  function add() {
    const t = nTitle.trim();
    if (!t) return;
    store.addTask(t, nDue, nSubject, nDesc.trim(), nRepeat, nSteps, nTime);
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
        <Select variant="pill" align="right" label="Subject" value={subjectId} options={subjectOptions}
          onchange={(v) => { if (task) { task.subjectId = v; store.touchTask(); } else nSubject = v; }} />
        <button class="x" onclick={onclose} aria-label="Close">✕</button>
      </div>

      {#snippet timeField(time: string | null, set: (t: string | null) => void)}
        <label class="timefield" title="Time due (optional)">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <input type="time" value={time ?? ''} aria-label="Time due" onchange={(e) => set(e.currentTarget.value || null)} />
          {#if time}<button type="button" class="x" aria-label="Clear time" onclick={() => set(null)}>✕</button>{/if}
        </label>
      {/snippet}

      <div class="m-chips">
        {#if task}
          <DatePicker value={task.due} onchange={(v) => { task.due = v; if (!v) delete task.dueTime; store.respread(task); store.touchTask(); }} />
          {#if task.due}{@render timeField(task.dueTime ?? null, (t) => { if (t) task.dueTime = t; else delete task.dueTime; store.touchTask(); })}{/if}
        {:else}
          <DatePicker value={nDue} onchange={(v) => { nDue = v; if (!v) nTime = null; spreadDraft(); }} />
          {#if nDue}{@render timeField(nTime, (t) => (nTime = t))}{/if}
        {/if}
        {#if steps}
          <span class="chip muted" title="Tick steps off as you go; the project finishes with the last one">Project</span>
        {:else}
          <RepeatPicker value={repeat} due={task ? task.due : nDue} onchange={setRepeat} />
          <button type="button" class="chip" onclick={makeProject} title="A big job with a deadline, done in steps">Break into steps</button>
        {/if}
      </div>

      {#if task}
        <textarea class="m-desc" rows="2" placeholder="Add a description"  aria-label="Description"
          bind:value={task.description} oninput={() => store.touchTask()}></textarea>
      {:else}
        <textarea class="m-desc" rows="2" placeholder="Add a description"  aria-label="Description" bind:value={nDesc}></textarea>
      {/if}


      {#if steps}
        <div class="steps">
          <div class="steps-head">
            <span class="muted">{prog.total ? `${prog.done} of ${prog.total} steps done` : 'Add the steps it takes to finish'}</span>
            {#if prog.total > prog.done}<button type="button" class="link" disabled={!canSpread} onclick={spread} title={canSpread ? 'Give every step still to do a date again, evenly from today to the deadline (this replaces dates you set). You can change any of them after.' : 'Set a deadline that has not passed first'}>Spread all again</button>{/if}
            <button type="button" class="link" onclick={stopProject} onblur={() => (confirmStop = false)}>{confirmStop ? 'Click again to remove all steps' : 'Remove steps'}</button>
          </div>
          {#if prog.total}<div class="pbar" role="progressbar" aria-valuenow={prog.pct} aria-valuemin="0" aria-valuemax="100"><span style:width="{prog.pct}%"></span></div>{/if}
          {#if showTimeline && steps && dueDate}<StepTimeline {steps} from={clock.today} due={dueDate} onmove={moveStep} />{:else if steps.length && !dueDate}<span class="muted tl-hint">Set a due date to arrange the steps on a timeline.</span>{/if}
          <ul class="steplist">
            {#each steps as st (st.id)}
              <li class="step" class:done={st.done}>
                <input type="checkbox" checked={st.done} onchange={() => toggleStep(st)} aria-label="Step done" />
                <input class="step-title" aria-label="Step" bind:value={st.title} oninput={touchStep} />
                <DatePicker value={st.due} placeholder="Date" onchange={(v) => { st.due = v; delete st.auto; touchStep(); }} />
                <button class="x" onclick={() => removeStep(st)} aria-label="Delete step">✕</button>
              </li>
            {/each}
          </ul>
          <!-- svelte-ignore a11y_autofocus -->
          <input class="step-add" placeholder="Add a step, then press Enter" aria-label="New step" bind:value={newStep}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addStep(); } }} />
        </div>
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
