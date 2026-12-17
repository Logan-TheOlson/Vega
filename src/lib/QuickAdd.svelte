<script lang="ts">
  import { clock } from './clock.svelte';
  import { store, ymd } from './store.svelte';
  import { history } from './undo.svelte';
  import { describeQuick, parseQuickAdd, type QuickKind } from './quickadd';
  import Select from './Select.svelte';

  /** One box for everything, opened with a shortcut: Vega works out whether you typed a task, a date, a link or a note. */
  let { subjectId: initial, onclose }: { subjectId: string; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let subjectId = $state(initial);
  const subjectOptions = $derived(store.subjects.map((x) => ({ value: x.id, label: x.name, color: x.color })));

  const KINDS: [QuickKind, string][] = [['task', 'Task'], ['project', 'Project'], ['date', 'Date'], ['link', 'Link'], ['note', 'Note']];
  const today = $derived(clock.today);

  let text = $state('');
  let override = $state<QuickKind | null>(null); // the user picked a kind, instead of the guess
  let error = $state('');
  let input = $state<HTMLInputElement>();

  const parsed = $derived(parseQuickAdd(text, today));
  const kind = $derived<QuickKind>(override ?? parsed?.kind ?? 'task');
  // What is highlighted: the type you picked, else Vega's guess; nothing until there is something to guess from.
  const active = $derived<QuickKind | null>(override ?? parsed?.kind ?? null);
  const summary = $derived(parsed ? describeQuick(parsed, kind, today) : '');

  function add() {
    const p = parsed;
    if (!p) return;
    error = '';
    const title = p.title || text.trim();
    if (kind === 'task') {
      const id = store.addTask(title, p.date, subjectId, '', p.repeat);
      done('task', id, title);
    } else if (kind === 'project') {
      const id = store.addTask(title, p.date, subjectId, '', null, []);
      done('project', id, title);
    } else if (kind === 'date') {
      const id = store.addEvent(subjectId, title, p.date ?? today, p.time, p.repeat);
      done('date', id, title);
    } else if (kind === 'link') {
      if (!store.addLink(subjectId, p.url ? p.title : '', p.url ?? text.trim())) { error = "That doesn't look like a web address."; return; }
      done('link', store.attachments[store.attachments.length - 1].id, p.url ? p.title || p.url : text.trim());
    } else {
      const id = store.addNote(subjectId);
      const n = store.notes.find((x) => x.id === id);
      if (n) { n.title = title; store.touchNote(n); }
      done('note', id, title);
    }
  }
  function done(what: QuickKind, id: string, title: string) {
    history.record(() => store.discard(what, id), `Added ${what === 'date' ? 'a date' : `a ${what}`}: ${title}`);
    onclose();
  }
  $effect(() => input?.focus());
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay search-overlay" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
  <!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
  <form class="search qa" role="dialog" aria-modal="true" aria-label="Add something" onsubmit={(e) => { e.preventDefault(); add(); }}
    onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onclose(); } }}>
    <input data-quickadd bind:this={input} bind:value={text} oninput={() => { error = ''; }} placeholder="Add a task, date, link or note…"
      aria-label="Add a task, date, link or note" autocomplete="off" />
    <div class="qa-row">
      <span class="qa-kinds" role="radiogroup" aria-label="Add as">
        {#each KINDS as [k, label]}
          <button type="button" role="radio" aria-checked={active === k} class="qa-kind" class:on={active === k}
            title={override === k ? 'Click again to let Vega decide' : `Add as a ${label.toLowerCase()}`}
            onclick={() => (override = override === k ? null : k)}>{label}</button>
        {/each}
      </span>
      <Select value={subjectId} options={subjectOptions} onchange={(v) => v && (subjectId = v)} label="Subject to add to" variant="pill" align="right" float />
      <button class="primary" disabled={!parsed}>Add</button>
    </div>
    <p class="shint muted" role="status">{#if parsed}{error || summary}{:else}Try “Read chapter 3 friday”, “Exam 14 june 9am”, or paste a link <span class="sep">·</span> <kbd>Enter</kbd> add <span class="sep">·</span> <kbd>Esc</kbd> close{/if}</p>
  </form>
</div>
