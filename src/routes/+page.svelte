<script lang="ts">
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { store } from '$lib/store.svelte';
  import Tasks from '$lib/Tasks.svelte';
  import Calendar from '$lib/Calendar.svelte';
  import Notes from '$lib/Notes.svelte';

  let selected = $state<string | null>(null);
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
<main>
  <header><h1>Vega <span>✦</span></h1>
    {#if store.error}<p class="err">{store.error}</p>{/if}
  </header>
  {#if store.loaded}
    <div class="layout">
      <div class="left">
        <Calendar bind:selected />
        <Notes />
      </div>
      <Tasks filterDate={selected} onclearDate={() => (selected = null)} />
    </div>
  {/if}
</main>
