<script lang="ts">
  import { store } from './store.svelte';
  import { searchAll, type Hit, type HitKind } from './search';

  /** Search across tasks, notes, dates, files, links and subjects. */
  let { onpick, onclose, subjectId = null }: { onpick: (hit: Hit) => void; onclose: () => void; /** Only look inside this subject. */ subjectId?: string | null } = $props();

  const LABEL: Record<HitKind, string> = { task: 'Task', note: 'Note', date: 'Date', file: 'File', link: 'Link', subject: 'Subject' };

  let query = $state('');
  let index = $state(0);
  let input = $state<HTMLInputElement>();
  let list = $state<HTMLElement>();
  const scope = $derived(store.subject(subjectId));
  const hits = $derived(scope ? searchAll(store, query, 400).filter((h) => h.subjectId === scope.id).slice(0, 40) : searchAll(store, query));
  $effect(() => { query; index = 0; });
  $effect(() => input?.focus());
  $effect(() => { list?.querySelector('.sr.on')?.scrollIntoView({ block: 'nearest' }); index; });

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onclose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (hits.length) index = (index + 1) % hits.length; }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) index = (index - 1 + hits.length) % hits.length; }
    else if (e.key === 'Enter' && hits[index]) { e.preventDefault(); onpick(hits[index]); }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay search-overlay" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
  <div class="search" role="dialog" aria-modal="true" aria-label="Search everything" tabindex="-1" onkeydown={onKey}>
    <input bind:this={input} bind:value={query} placeholder={scope ? `Search in ${scope.name}` : 'Search tasks, notes, dates, files and links'} aria-label="Search" autocomplete="off" />
    <ul bind:this={list} class="sresults" role="listbox" hidden={!hits.length && !query.trim()}>
      {#each hits as h, i (h.kind + h.id)}
        {@const s = store.subject(h.subjectId)}
        <li role="option" aria-selected={i === index}>
          <button class="sr" class:on={i === index} onmousemove={() => (index = i)} onclick={() => onpick(h)}>
            <span class="skind">{LABEL[h.kind]}</span>
            <span class="stext"><span class="title">{h.title}</span><span class="subtitle">{h.detail}</span></span>
            {#if s && h.kind !== 'subject'}<span class="tag" style:--c={s.color}>{s.name}</span>{/if}
          </button>
        </li>
      {:else}
        {#if query.trim()}<li class="sempty muted">No matches.</li>{/if}
      {/each}
    </ul>
    <p class="shint muted"><kbd>↑</kbd><kbd>↓</kbd> move <span class="sep">·</span> <kbd>Enter</kbd> open <span class="sep">·</span> <kbd>Esc</kbd> close</p>
  </div>
</div>
