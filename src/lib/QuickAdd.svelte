<script lang="ts">
  import { store, ymd } from './store.svelte';
  import { history } from './undo.svelte';
  import { describeQuick, parseQuickAdd, type QuickKind } from './quickadd';
  import { hasModifier, isTyping } from './keys';

  /** One box for everything: Vega works out whether you typed a task, a date, a link or a note. */
  let { subjectId }: { subjectId: string } = $props();

  const KINDS: [QuickKind, string][] = [['task', 'Task'], ['project', 'Project'], ['date', 'Date'], ['link', 'Link'], ['note', 'Note']];
  const today = ymd(new Date());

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
    text = '';
    override = null;
    input?.focus();
  }

  // "A" jumps to the box from anywhere on the page, like the other single-key shortcuts.
  function onKey(e: KeyboardEvent) {
    if (e.key === 'a' && !hasModifier(e) && !isTyping(e)) { e.preventDefault(); input?.focus(); }
  }
</script>

<svelte:window onkeydown={onKey} />

<form class="qa" onsubmit={(e) => { e.preventDefault(); add(); }}>
  <div class="qa-bar">
    <span class="qa-plus" aria-hidden="true">＋</span>
    <input data-quickadd bind:this={input} bind:value={text} oninput={() => { error = ''; }} placeholder="Add anything"
      aria-label="Add a task, date, link or note to this subject" autocomplete="off"
      onkeydown={(e) => e.key === 'Escape' && (text = '', override = null, (e.currentTarget as HTMLInputElement).blur())} />
    <span class="qa-kinds" role="radiogroup" aria-label="Add as">
      {#each KINDS as [k, label]}
        <button type="button" role="radio" aria-checked={active === k} class="qa-kind" class:on={active === k}
          title={override === k ? 'Click again to let Vega decide' : `Add as a ${label.toLowerCase()}`}
          onclick={() => (override = override === k ? null : k)}>{label}</button>
      {/each}
    </span>
    <button class="primary" disabled={!parsed}>Add</button>
  </div>
  <div class="qa-preview">
    {#if parsed}<span class="muted" role="status">{error || summary}</span>{/if}
  </div>
</form>
