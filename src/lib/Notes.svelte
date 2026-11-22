<script lang="ts">
  import { store } from './store.svelte';
  import { hasModifier, isTyping } from './keys';
  import Select from './Select.svelte';
  import { tick } from 'svelte';

  /** With a subject, only that subject's notes are listed and new notes belong to it (used inside a subject hub). */
  let { subjectId = null, keys = true }: { subjectId?: string | null; keys?: boolean } = $props();

  let activeId = $state<string | null>(null);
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
    <button class="primary addbtn" onclick={newNote}>＋ New note</button>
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
        <div class="nhead">
          <input class="ntitle" placeholder="Title" bind:value={active.title} oninput={() => store.touchNote(active)} />
          {#if !subjectId}
            <Select variant="pill" align="right" label="Subject" value={active.subjectId} options={subjectOptions}
              onchange={(v) => { active.subjectId = v; store.touchNote(active); }} />
          {/if}
        </div>
        <textarea placeholder="Write something…" bind:value={active.body} oninput={() => store.touchNote(active)}></textarea>
        <button class="danger" onclick={remove}>Delete note</button>
      </div>
    {:else}
      <div class="editor empty">Select or create a note</div>
    {/if}
  </div>
</section>
