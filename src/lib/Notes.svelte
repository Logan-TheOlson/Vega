<script lang="ts">
  import { store } from './store.svelte';
  import { hasModifier, isTyping } from './keys';
  import Select from './Select.svelte';
  import NoteEditor from './NoteEditor.svelte';
  import SnippetsEditor from './SnippetsEditor.svelte';
  import { snippetStore } from './latex/snippetStore.svelte';
  import { tick } from 'svelte';

  /** With a subject, only that subject's notes are listed and new notes belong to it (used inside a subject hub). */
  let { subjectId = null, keys = true }: { subjectId?: string | null; keys?: boolean } = $props();

  let activeId = $state<string | null>(null);
  let showSnippets = $state(false);
  const sorted = $derived(
    store.notes.filter((n) => !subjectId || n.subjectId === subjectId).toSorted((a, b) => b.updated - a.updated)
  );
  const active = $derived(sorted.find((n) => n.id === activeId) ?? null);
  const subjectOptions = $derived([
    { value: null, label: 'No subject' },
    ...store.subjects.map((s) => ({ value: s.id, label: s.name, color: s.color }))
  ]);

  async function newNote() {
    activeId = store.addNote(subjectId);
    await tick();
    document.querySelector<HTMLInputElement>('.ntitle')?.focus();
  }
  function onKey(e: KeyboardEvent) {
    if (keys && e.key === 'n' && !hasModifier(e) && !isTyping(e) && !(e.target as Element).closest('.backup')) {
      e.preventDefault();
      newNote();
    }
  }
  function remove() {
    if (active) { store.removeNote(active.id); activeId = null; }
  }
</script>

<svelte:window onkeydown={onKey} />

<section class="panel notes">
  <h2 class="thead">
    Notes
    <span class="hbtns">
      <button class="snipbtn" onclick={() => (showSnippets = true)} title="Math snippets: shortcuts that expand as you type in math" aria-label="Math snippets">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 7V5H6l6 7-6 7h12v-2" /></svg>
        Snippets
      </button>
      <button class="primary addbtn" onclick={newNote}>＋ New note</button>
    </span>
  </h2>
  <div class="notes-body">
    <ul class="list nlist">
      {#each sorted as n (n.id)}
        {@const s = store.subject(n.subjectId)}
        <li><button class="nitem" class:on={n.id === activeId} onclick={() => (activeId = n.id)}>
          {#if s && !subjectId}<span class="dot" style:background={s.color} title={s.name}></span>{/if}
          <span class="sel-label">{n.title || 'Untitled'}</span>
        </button></li>
      {:else}
        <li class="empty">No notes yet</li>
      {/each}
    </ul>
    {#if active}
      <div class="editor">
        <input class="ntitle" placeholder="Untitled" aria-label="Title" bind:value={active.title} oninput={() => store.touchNote(active)} />
        <div class="nmeta">
          {#if !subjectId}
            <Select variant="pill" align="left" label="Subject" value={active.subjectId} options={subjectOptions}
              onchange={(v) => { active.subjectId = v; store.touchNote(active); }} />
          {:else}
            {@const sub = store.subject(subjectId)}
            {#if sub}<span class="chip"><span class="dot" style:background={sub.color}></span>{sub.name}</span>{/if}
          {/if}
          <span class="chip muted" title={new Date(active.updated).toLocaleString()}>Edited {new Date(active.updated).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
        </div>
        {#key active.id}
          <NoteEditor value={active.body} snippets={() => snippetStore.compiled}
            onchange={(doc) => { active.body = doc; store.touchNote(active); }}
            onerror={(m) => store.showToast(m)} />
        {/key}
        <button class="danger" onclick={remove}>Delete note</button>
      </div>
    {:else}
      <div class="editor empty">Select or create a note</div>
    {/if}
  </div>
</section>

{#if showSnippets}
  <SnippetsEditor onclose={() => (showSnippets = false)} />
{/if}
