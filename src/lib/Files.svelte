<script lang="ts">
  import { store } from './store.svelte';
  import { formatSize } from './model';
  import { tick } from 'svelte';

  let { subjectId }: { subjectId: string } = $props();

  const items = $derived(store.attachments.filter((a) => a.subjectId === subjectId).toSorted((a, b) => b.added - a.added));

  let adding = $state(false);
  let linkName = $state('');
  let linkUrl = $state('');
  let linkError = $state('');

  async function startLink() {
    adding = true;
    linkError = '';
    await tick();
    document.querySelector<HTMLInputElement>('.link-url')?.focus();
  }
  function submitLink(e: SubmitEvent) {
    e.preventDefault();
    if (store.addLink(subjectId, linkName, linkUrl)) {
      linkName = ''; linkUrl = ''; adding = false; linkError = '';
    } else {
      linkError = "That doesn't look like a web address.";
    }
  }
  const host = (url: string) => {
    try { return new URL(url).host || url; } catch { return url; }
  };
  const when = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
</script>

<section class="panel">
  <h2 class="thead">
    Files &amp; links
    <span class="hbtns">
      <button onclick={startLink}>＋ Add link</button>
      <button class="primary addbtn" onclick={() => store.pickFiles(subjectId)}>＋ Add files</button>
    </span>
  </h2>

  {#if adding}
    <form class="linkform" onsubmit={submitLink}>
      <input class="link-url" placeholder="Web address (https://…)" aria-label="Web address" bind:value={linkUrl} />
      <input placeholder="Name (optional)" aria-label="Link name" bind:value={linkName} />
      <button type="button" onclick={() => { adding = false; linkError = ''; }}>Cancel</button>
      <button class="primary" disabled={!linkUrl.trim()}>Add</button>
      {#if linkError}<p class="warn" role="alert">{linkError}</p>{/if}
    </form>
  {/if}

  <ul class="list files">
    {#each items as a (a.id)}
      <li class="file">
        <button class="fmain" onclick={() => store.openAttachment(a)} title={a.kind === 'file' ? 'Open with your default app' : a.url}>
          <span class="ficon2" aria-hidden="true">
            {#if a.kind === 'file'}
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" /></svg>
            {:else}
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" /></svg>
            {/if}
          </span>
          <span class="fname">
            <span class="title">{a.name}</span>
            <span class="subtitle">{a.kind === 'file' ? `${formatSize(a.size)} · added ${when(a.added)}` : `${host(a.url)} · added ${when(a.added)}`}</span>
          </span>
        </button>
        <button class="x" onclick={() => store.removeAttachment(a.id)} aria-label="Remove {a.name}">✕</button>
      </li>
    {:else}
      <li class="empty">No files or links yet. Add a syllabus, slides, or the course page.</li>
    {/each}
  </ul>
</section>
