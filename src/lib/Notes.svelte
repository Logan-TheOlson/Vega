<script lang="ts">
  import { store } from './store.svelte';
  import { history } from './undo.svelte';
  import { hasModifier, isTyping } from './keys';
  import Select from './Select.svelte';
  import NoteEditor from './NoteEditor.svelte';
  import { prepareImage } from './format/image';
  import NotesTree from './NotesTree.svelte';
  import { snippetStore } from './latex/snippetStore.svelte';
  import { tick, untrack } from 'svelte';
  import { toTabBar } from './tabbar';
  import { nav } from './nav.svelte';
  import { focus } from './focus.svelte';

  /** With a subject, only that subject's notes are listed and new notes belong to it (used inside a subject hub). */
  let { subjectId = null, keys = true }: { subjectId?: string | null; keys?: boolean } = $props();

  let activeId = $state<string | null>(null);
  let tree = $state<NotesTree>();
  const OPEN_KEY = 'vega.notes.listOpen';
  let listOpen = $state((() => { try { return localStorage.getItem(OPEN_KEY) !== '0'; } catch { return true; } })());
  /** The list is shown unless it was hidden, or focus mode is on. */
  const open = $derived(listOpen && !focus.active);
  /** The list's own button, and anything that needs the list: ends focus mode, since that hides it. */
  function showList(v: boolean) {
    if (focus.active) { focus.openPanel(); setListOpen(v || listOpen); return; }
    setListOpen(v);
  }
  function setListOpen(v: boolean) {
    listOpen = v;
    try { localStorage.setItem(OPEN_KEY, v ? '1' : '0'); } catch { /* not remembered */ }
  }
  // Each subject remembers the note it last had open, and opens it again next time.
  const LAST_KEY = 'vega.lastNote';
  const lastNotes = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}'); } catch { return {}; } };
  $effect(() => {
    const sid = subjectId;
    if (!sid) return;
    const id = untrack(() => lastNotes()[sid]);
    activeId = id && store.notes.some((n) => n.id === id && n.subjectId === sid) ? id : null;
  });
  $effect(() => {
    const id = activeId, sid = subjectId;
    if (!sid || !id || store.notes.find((n) => n.id === id)?.subjectId !== sid) return;
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ ...lastNotes(), [sid]: id })); } catch { /* not remembered */ }
  });
  // Closing a note (opening another, leaving Notes) saves it.
  $effect(() => { activeId; return () => void store.flush(); });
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
  /** Deleting takes two clicks: the first arms the button for a few seconds, the second deletes. */
  let armed = $state(false);
  let armTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => { activeId; armed = false; clearTimeout(armTimer); });
  function remove() {
    if (!active) return;
    if (!armed) { armed = true; clearTimeout(armTimer); armTimer = setTimeout(() => (armed = false), 3000); return; }
    clearTimeout(armTimer);
    armed = false;
    store.removeNote(active.id);
    activeId = null;
  }
</script>

<svelte:window onkeydown={onKey} />

<section class="panel notes">
  <h2 class="thead">
    <button class="listtoggle" use:toTabBar={'start'} onclick={() => showList(!open)} aria-expanded={open} aria-label={open ? 'Hide the file list' : 'Show the file list'} title={open ? 'Hide the file list' : 'Show the file list'}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />{#if open}<path d="M16 10l-2 2 2 2" />{:else}<path d="M14 10l2 2-2 2" />{/if}</svg>
    </button>
    Notes
    <span class="hbtns" use:toTabBar>
      <button onclick={() => { showList(true); tick().then(() => tree?.newFolder()); }} title="New folder" aria-label="New folder">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 10v6 M9 13h6" /></svg>
        Folder
      </button>
      <button class="primary addbtn" onclick={newNote}>＋ New note</button>
      <button class="focusbtn" class:on={focus.active} onclick={() => focus.toggle()} aria-pressed={focus.active}
        aria-label={focus.active ? 'Show everything again' : 'Collapse everything to focus on the note'} title={focus.active ? 'Show everything again' : 'Collapse everything to focus on the note'}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          {#if focus.active}<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />{:else}<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />{/if}
        </svg>
      </button>
    </span>
  </h2>
  <div class="notes-body" class:list-closed={!open}>
    <div class="nlist-wrap" inert={!open}>
      <div class="nlist-body">
        <NotesTree bind:this={tree} scope={subjectId} activeId={activeId} onopen={(id) => (activeId = id)} />
      </div>
    </div>
    {#if active}
      <div class="editor">
        <div class="nhead">
          <input class="ntitle" placeholder="Untitled" aria-label="Title" bind:value={active.title} oninput={() => store.touchNote(active)} />
          <button class="trashbtn" class:armed onclick={remove} onblur={() => (armed = false)} aria-label={armed ? 'Click again to delete this note' : 'Delete note'} title={armed ? 'Click again to delete this note' : 'Delete note'}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
            {#if armed}<span>Delete?</span>{/if}
          </button>
        </div>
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
            onerror={(m) => history.notify(m)}
            attachSource={active.subjectId ? async (p) => { await store.addFiles(active.subjectId!, [p]); } : undefined}
            ink={active.ink}
            oninkchange={(s) => { if (s) active.ink = s; else delete active.ink; store.touchNote(active); }}
            images={{
              save: async (file) => {
                if (!active?.subjectId) throw new Error('Put this note in a subject to add pictures.');
                const { bytes, mime } = await prepareImage(file);
                return store.saveImage(active.subjectId, bytes, mime);
              },
              url: async (src) => (active?.subjectId ? store.imageUrl(active.subjectId, src) : null)
            }} />
        {/key}
      </div>
    {:else}
      <div class="editor empty">Select or create a note</div>
    {/if}
  </div>
  {#if active}
    <div class="save-state" aria-live="polite"><span class:err={store.saveStatus === 'error'} class:busy={store.saveStatus === 'saving' || (store.saveStatus === 'pending' && store.saveNotesAtOnce)}>{store.saveStatus === 'error' ? 'Not saved' : store.saveStatus === 'saved' ? 'Saved' : store.saveStatus === 'pending' && !store.saveNotesAtOnce ? 'Not saved yet' : 'Saving…'}</span></div>
  {/if}
</section>
