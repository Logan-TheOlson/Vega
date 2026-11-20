<script lang="ts">
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { store } from '$lib/store.svelte';
  import Tasks from '$lib/Tasks.svelte';
  import Calendar from '$lib/Calendar.svelte';
  import Notes from '$lib/Notes.svelte';

  const tabs = [
    { id: 'tasks', label: 'Tasks', icon: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9' },
    { id: 'calendar', label: 'Calendar', icon: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' },
    { id: 'notes', label: 'Notes', icon: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4' }
  ] as const;
  type TabId = (typeof tabs)[number]['id'];

  const saved = (() => {
    try { return localStorage.getItem('vega.tab'); } catch { return null; }
  })();
  let tab = $state<TabId>(tabs.some((t) => t.id === saved) ? (saved as TabId) : 'tasks');
  let selected = $state<string | null>(null);
  const openCount = $derived(store.tasks.filter((t) => !t.done).length);

  function select(id: TabId) {
    tab = id;
    try { localStorage.setItem('vega.tab', id); } catch {}
  }
  function onKey(e: KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === tab);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
    if (n < 0) return;
    e.preventDefault();
    const next = tabs[(n + tabs.length) % tabs.length].id;
    select(next);
    document.getElementById(`tab-${next}`)?.focus();
  }
  onMount(() => {
    store.init();

    // Flush pending edits when the window is closed or hidden.
    let unlisten: (() => void) | undefined;
    getCurrentWindow()
      .onCloseRequested(async (e) => {
        e.preventDefault();
        await store.flush();
        await getCurrentWindow().destroy();
      })
      .then((u) => (unlisten = u));
    const onHide = () => document.visibilityState === 'hidden' && store.flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      unlisten?.();
      document.removeEventListener('visibilitychange', onHide);
    };
  });
</script>

<div class="stars" aria-hidden="true"></div>
{#if store.loaded}
  <div class="shell">
    <aside class="sidebar">
      <div class="brand"><span class="logo">✦</span> Vega</div>
      <div class="navlist" role="tablist" aria-orientation="vertical" tabindex="-1" onkeydown={onKey}>
        {#each tabs as t (t.id)}
          <button role="tab" id="tab-{t.id}" class="navitem" class:active={tab === t.id}
            aria-selected={tab === t.id} aria-controls="panel-{t.id}" tabindex={tab === t.id ? 0 : -1}
            onclick={() => select(t.id)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
            {t.label}
            {#if t.id === 'tasks' && openCount}<span class="badge">{openCount}</span>{/if}
          </button>
        {/each}
      </div>
    </aside>
    <main>
      {#if store.error}<p class="err">{store.error}</p>{/if}
      <div role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}" tabindex="-1">
      {#if tab === 'tasks'}
        <Tasks />
      {:else if tab === 'calendar'}
        <div class="cal-split">
          <Calendar bind:selected />
          <Tasks filterDate={selected} onclearDate={() => (selected = null)} />
        </div>
      {:else}
        <Notes />
      {/if}
      </div>
    </main>
  </div>
{/if}
