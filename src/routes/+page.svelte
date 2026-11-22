<script lang="ts">
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { store } from '$lib/store.svelte';
  import Tasks from '$lib/Tasks.svelte';
  import Calendar from '$lib/Calendar.svelte';
  import Notes from '$lib/Notes.svelte';
  import Shortcuts from '$lib/Shortcuts.svelte';
  import { hasModifier, isTyping } from '$lib/keys';
  import { SUBJECT_COLORS } from '$lib/model';
  import { invoke } from '@tauri-apps/api/core';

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

  // Subject shown on the Tasks page (null = all tasks). Remembered across launches.
  const savedSubject = (() => {
    try { return localStorage.getItem('vega.subject'); } catch { return null; }
  })();
  let subjectPick = $state<string | null>(savedSubject);
  const subjectId = $derived(store.subject(subjectPick) ? subjectPick : null);
  let adding = $state(false);
  let newName = $state('');

  function pickSubject(id: string | null) {
    subjectPick = id;
    select('tasks');
    try { id ? localStorage.setItem('vega.subject', id) : localStorage.removeItem('vega.subject'); } catch {}
  }
  function createSubject(e: SubmitEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (name) pickSubject(store.addSubject(name));
    newName = '';
    adding = false;
  }

  // Per-subject menu (rename, color, delete), opened from the ⋯ button or right-click.
  let menuId = $state<string | null>(null);
  let confirmDelete = $state(false);
  const menuSubject = $derived(store.subject(menuId));
  function openMenu(id: string) {
    confirmDelete = false;
    menuId = menuId === id ? null : id;
  }
  function deleteSubject(id: string) {
    if (!confirmDelete) { confirmDelete = true; return; }
    store.removeSubject(id);
    menuId = null;
    if (subjectPick === id) pickSubject(null);
  }
  function onWindowClick(e: MouseEvent) {
    if (menuId && !(e.target as Element).closest('.subrow')) menuId = null;
    if (backupOpen && !(e.target as Element).closest('.backup')) backupOpen = false;
  }
  function onWindowKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { menuId = null; backupOpen = false; }
    // Single-key shortcuts (ignored while typing, or when Ctrl/Cmd/Alt is held).
    if (!hasModifier(e) && !isTyping(e) && !help && !(e.target as Element).closest('.fmenu, .dp, .backup')) {
      const dest = ({ '1': 'tasks', '2': 'calendar', '3': 'notes' } as const)[e.key as '1' | '2' | '3'];
      if (dest) { e.preventDefault(); go(dest); }
      else if (e.key === '?') { e.preventDefault(); help = true; }
    }
    // Ctrl/Cmd+Z undoes the last delete, unless you're typing (where it undoes text as usual).
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (store.undo()) e.preventDefault();
    }
  }

  let help = $state(false);

  // Backup menu at the bottom of the sidebar.
  let backupOpen = $state(false);
  let backupPath = $state('');
  async function toggleBackup() {
    backupOpen = !backupOpen;
    if (backupOpen && !backupPath) {
      try { backupPath = await invoke<string>('backup_dir'); } catch {}
    }
  }
  const openIn = (id: string) => store.tasks.filter((t) => !t.done && t.subjectId === id).length;
  const openCount = $derived(store.tasks.filter((t) => !t.done).length);

  function select(id: TabId) {
    tab = id;
    try { localStorage.setItem('vega.tab', id); } catch {}
  }
  /** The Tasks item shows all tasks, so it clears any selected subject. */
  function go(id: TabId) {
    if (id === 'tasks') pickSubject(null);
    else select(id);
  }
  function onKey(e: KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === tab);
    const n = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1 : -1;
    if (n < 0) return;
    e.preventDefault();
    const next = tabs[(n + tabs.length) % tabs.length].id;
    go(next);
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

<svelte:window onclick={onWindowClick} onkeydown={onWindowKey} />
<div class="stars" aria-hidden="true"></div>
{#if store.loaded}
  <div class="shell">
    <aside class="sidebar">
      <div class="brand"><span class="logo">✦</span> Vega</div>
      <div class="navlist" role="tablist" aria-orientation="vertical" tabindex="-1" onkeydown={onKey}>
        {#each tabs as t (t.id)}
          <button role="tab" id="tab-{t.id}" class="navitem" class:active={tab === t.id && !(t.id === 'tasks' && subjectId)}
            class:within={t.id === 'tasks' && tab === 'tasks' && !!subjectId}
            aria-selected={tab === t.id} aria-controls="panel-{t.id}" tabindex={tab === t.id ? 0 : -1}
            onclick={() => go(t.id)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
            {t.label}
            {#if t.id === 'tasks' && openCount}<span class="badge">{openCount}</span>{/if}
          </button>
          {#if t.id === 'tasks'}
            <div class="subnav" role="group" aria-label="Subjects">
              {#each store.subjects as sub (sub.id)}
                <div class="subrow" oncontextmenu={(e) => { e.preventDefault(); openMenu(sub.id); }} role="presentation">
                  <button class="subitem" class:active={tab === 'tasks' && subjectId === sub.id}
                    onclick={() => pickSubject(sub.id)}>
                    <span class="dot" style:background={sub.color}></span>
                    <span class="sname">{sub.name}</span>
                    {#if openIn(sub.id)}<span class="badge">{openIn(sub.id)}</span>{/if}
                  </button>
                  <button class="more" class:open={menuId === sub.id} aria-label="Edit {sub.name}"
                    aria-haspopup="menu" aria-expanded={menuId === sub.id} onclick={() => openMenu(sub.id)}>⋯</button>
                  {#if menuSubject && menuId === sub.id}
                    <div class="menu" role="menu">
                      <label class="menu-label" for="rename-{sub.id}">Name</label>
                      <!-- svelte-ignore a11y_autofocus -->
                      <input id="rename-{sub.id}" autofocus value={sub.name}
                        onchange={(e) => store.updateSubject(sub, { name: e.currentTarget.value.trim() || sub.name })}
                        onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                      <span class="menu-label">Color</span>
                      <div class="swatches" role="radiogroup" aria-label="Subject color">
                        {#each SUBJECT_COLORS as c}
                          <button class="swatch" class:on={sub.color === c} style:background={c} role="radio"
                            aria-checked={sub.color === c} aria-label={c} onclick={() => store.updateSubject(sub, { color: c })}></button>
                        {/each}
                      </div>
                      <button class="danger menu-del" onclick={() => deleteSubject(sub.id)}>
                        {confirmDelete ? 'Click again to confirm' : 'Delete subject'}
                      </button>
                      {#if confirmDelete}<span class="menu-note">Its tasks are kept, unassigned.</span>{/if}
                    </div>
                  {/if}
                </div>
              {/each}
              {#if adding}
                <form onsubmit={createSubject} class="subadd">
                  <!-- svelte-ignore a11y_autofocus -->
                  <input autofocus placeholder="Subject name" bind:value={newName} onblur={() => (adding = false)}
                    onkeydown={(e) => e.key === 'Escape' && (adding = false)} />
                </form>
              {:else}
                <button class="subitem add" onclick={() => (adding = true)}>＋ Add subject</button>
              {/if}
            </div>
          {/if}
        {/each}
      </div>
      <button class="navitem helpbtn" onclick={() => (help = true)} aria-label="Keyboard shortcuts">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></svg>
        Shortcuts <kbd class="hint">?</kbd>
      </button>
      <div class="backup">
        <button class="navitem" aria-haspopup="menu" aria-expanded={backupOpen} onclick={toggleBackup}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
          Backup
        </button>
        {#if backupOpen}
          <div class="bmenu" role="menu">
            <button role="menuitem" class="fopt" onclick={() => { backupOpen = false; store.exportBackup(); }}>Export backup…</button>
            <button role="menuitem" class="fopt" onclick={() => { backupOpen = false; store.importBackup(); }}>Import backup…</button>
            <p class="bnote">Vega also saves a backup automatically once a day and keeps the last 7.</p>
            {#if backupPath}<p class="bpath">{backupPath}</p>{/if}
          </div>
        {/if}
      </div>
    </aside>
    <main>
      {#if store.error}<p class="err">{store.error}</p>{/if}
      <div role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}" tabindex="-1">
      {#if tab === 'tasks'}
        <Tasks {subjectId} />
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

{#if help}
  <Shortcuts onclose={() => (help = false)} />
{/if}

{#if store.toast}
  {#key store.toast.id}
    <div class="toast" role="status" aria-live="polite">
      <span>{store.toast.message}</span>
      {#if store.toast.action}<button class="toast-act" onclick={() => store.undo()}>{store.toast.action.label}</button>{/if}
      <button class="x" aria-label="Dismiss" onclick={() => store.dismissToast()}>✕</button>
    </div>
  {/key}
{/if}

