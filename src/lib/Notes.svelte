<script lang="ts">
  import { store } from './store.svelte';

  let activeId = $state<string | null>(null);
  const sorted = $derived(store.notes.toSorted((a, b) => b.updated - a.updated));
  const active = $derived(store.notes.find((n) => n.id === activeId) ?? null);

  const newNote = () => (activeId = store.addNote());
  function remove() {
    if (active) { store.removeNote(active.id); activeId = null; }
  }
</script>

<section class="panel notes">
  <h2>Notes <button class="primary small" onclick={newNote}>＋</button></h2>
  <div class="notes-body">
    <ul class="list nlist">
      {#each sorted as n (n.id)}
        <li><button class="nitem" class:on={n.id === activeId} onclick={() => (activeId = n.id)}>
          {n.title || 'Untitled'}
        </button></li>
      {:else}
        <li class="empty">No notes yet</li>
      {/each}
    </ul>
    {#if active}
      <div class="editor">
        <input class="ntitle" placeholder="Title" bind:value={active.title} oninput={() => store.touchNote(active)} />
        <textarea placeholder="Write something…" bind:value={active.body} oninput={() => store.touchNote(active)}></textarea>
        <button class="danger" onclick={remove}>Delete note</button>
      </div>
    {:else}
      <div class="editor empty">Select or create a note</div>
    {/if}
  </div>
</section>
