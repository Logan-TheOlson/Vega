<script lang="ts">
  import { store } from './store.svelte';
  import { hasModifier, isTyping } from './keys';
  import Select from './Select.svelte';
  import NoteEditor from './NoteEditor.svelte';
  import NotesTree from './NotesTree.svelte';
  import SnippetsEditor from './SnippetsEditor.svelte';
  import { snippetStore } from './latex/snippetStore.svelte';
  import { tick } from 'svelte';
  import { toTabBar } from './tabbar';
  import { nav } from './nav.svelte';

  /** With a subject, only that subject's notes are listed and new notes belong to it (used inside a subject hub). */
  let { subjectId = null, keys = true }: { subjectId?: string | null; keys?: boolean } = $props();

  let activeId = $state<string | null>(null);
  let showSnippets = $state(false);
  let tree = $state<NotesTree>();
  const OPEN_KEY = 'vega.notes.listOpen';
  let listOpen = $state((() => { try { return localStorage.getItem(OPEN_KEY) !== '0'; } catch { return true; } })());
  function setListOpen(v: boolean) {
    listOpen = v;
    try { localStorage.setItem(OPEN_KEY, v ? '1' : '0'); } catch { /* not remembered */ }
  }
  const active = $derived(store.notes.find((n) => n.id === activeId && (!subjectId || n.subjectId === subjectId)) ?? null);
  const subjectOptions = $derived([
    ...store.subjects.map((s) => ({ value: s.id, label: s.name, color: s.color }))
  ]);

  async function newNote() {
    tree?.newNote();
    await tick();
    document.querySelector<HTMLInputElement>('.ntitle')?.focus();
  }
  function onKey(e: KeyboardEvent) {
    if (keys && e.key === 'n' && !hasModifier(e) && !isTyping(e) && !(e.target as Element).closest('.backup')) {
      e.preventDefault();
      newNote();
    }
  }
  // Search and Today can ask for one of this subject's notes to be opened.
  $effect(() => {
    const r = nav.reveal;
    if (r?.kind !== 'note' || !subjectId || store.notes.find((n) => n.id === r.id)?.subjectId !== subjectId) return;
    nav.reveal = null;
    setListOpen(true);
    activeId = r.id;
  });
  function remove() {
    if (active) { store.removeNote(active.id); activeId = null; }
  }
</script>

<svelte:window onkeydown={onKey} />

<section class="panel notes">
  <h2 class="thead">
    <button class="listtoggle" use:toTabBar={'start'} onclick={() => setListOpen(!listOpen)} aria-expanded={listOpen} aria-label={listOpen ? 'Hide the file list' : 'Show the file list'} title={listOpen ? 'Hide the file list' : 'Show the file list'}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />{#if listOpen}<path d="M16 10l-2 2 2 2" />{:else}<path d="M14 10l2 2-2 2" />{/if}</svg>
    </button>
    Notes
    <span class="hbtns" use:toTabBar>
      <button class="snipbtn" onclick={() => (showSnippets = true)} title="Math snippets: shortcuts that expand as you type in math" aria-label="Math snippets">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 7V5H6l6 7-6 7h12v-2" /></svg>
        Snippets
      </button>
      <button onclick={() => { setListOpen(true); tick().then(() => tree?.newFolder()); }} title="New folder" aria-label="New folder">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 10v6 M9 13h6" /></svg>
        Folder
      </button>
      <button class="primary addbtn" onclick={newNote}>＋ New note</button>
    </span>
  </h2>
  <div class="notes-body" class:list-closed={!listOpen}>
    <div class="nlist-wrap" hidden={!listOpen}>
      <div class="nlist-body">
        <NotesTree bind:this={tree} scope={subjectId} activeId={activeId} onopen={(id) => (activeId = id)} />
      </div>
    </div>
    {#if active}
      <div class="editor">
        <input class="ntitle" placeholder="Untitled" aria-label="Title" bind:value={active.title} oninput={() => store.touchNote(active)} />
        <div class="nmeta">
          {#if !subjectId}
            <Select variant="pill" align="left" label="Subject" value={active.subjectId} options={subjectOptions}
              onchange={(v) => store.moveNoteTo(active.id, { kind: 'root', subjectId: v })} />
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
