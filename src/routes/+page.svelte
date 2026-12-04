<script lang="ts">
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { MISC_ID, store } from '$lib/store.svelte';
  import Tasks from '$lib/Tasks.svelte';
  import Calendar from '$lib/Calendar.svelte';
  import SubjectPage from '$lib/SubjectPage.svelte';
  import DayEvents from '$lib/DayEvents.svelte';
  import Shortcuts from '$lib/Shortcuts.svelte';
  import Today from '$lib/Today.svelte';
  import Search from '$lib/Search.svelte';
  import LayoutMenu from '$lib/LayoutMenu.svelte';
  import { PANEL_LABELS } from '$lib/layout';
  import { nav } from '$lib/nav.svelte';
  import type { Hit } from '$lib/search';
  import { hasModifier, inside, isTyping } from '$lib/keys';
  import { SUBJECT_COLORS } from '$lib/model';
  import { invoke } from '@tauri-apps/api/core';
  import { ask, open } from '@tauri-apps/plugin-dialog';

  const tabs = [
    { id: 'today', label: 'Today', icon: 'M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' },
    { id: 'calendar', label: 'Calendar', icon: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' }
  ] as const;
  /** 'subject' is a subject's hub; it has no item of its own in the list above, the subjects listed under Subjects open it. */
  type TabId = (typeof tabs)[number]['id'] | 'subject';

  const saved = (() => {
    try { return localStorage.getItem('vega.tab'); } catch { return null; }
  })();
  let tab = $state<TabId>(tabs.some((t) => t.id === saved) || saved === 'subject' ? (saved as TabId) : 'today');
  let selected = $state<string | null>(null);

  // The subject whose hub is open. Remembered across launches.
  const savedSubject = (() => {
    try { return localStorage.getItem('vega.subject'); } catch { return null; }
  })();
  let subjectPick = $state<string | null>(savedSubject);
  const subjectId = $derived(store.subject(subjectPick) ? subjectPick : null);
  // A hub for a subject that no longer exists falls back to Today.
  const shownTab = $derived<TabId>(tab === 'subject' && !subjectId ? 'today' : tab);
  /** The subjects in the sidebar, with Miscellaneous last. */
  const subjectList = $derived([...store.subjects.filter((x) => x.id !== MISC_ID), ...store.subjects.filter((x) => x.id === MISC_ID)]);
  let adding = $state(false);
  let newName = $state('');

  function pickSubject(id: string | null) {
    subjectPick = id;
    select(id ? 'subject' : 'today');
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
    if (menuId && !inside(e, '.subrow')) menuId = null;
    if (backupOpen && !inside(e, '.backup')) backupOpen = false;
  }
  function onWindowKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { menuId = null; backupOpen = false; }
    // Single-key shortcuts (ignored while typing, or when Ctrl/Cmd/Alt is held).
    if (!hasModifier(e) && !isTyping(e) && !help && !(e.target as Element).closest('.fmenu, .dp, .backup')) {
      const dest = ({ '1': 'today', '2': 'calendar' } as const)[e.key as '1' | '2'];
      if (dest) { e.preventDefault(); go(dest); }
      else if (e.key === '?') { e.preventDefault(); help = true; }
    }
    // Ctrl/Cmd+Shift+F searches everything.
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); searching = !searching; }
    // Ctrl/Cmd+Z undoes the last delete, unless you're typing (where it undoes text as usual).
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (store.undo()) e.preventDefault();
    }
  }

  let help = $state(false);
  let searching = $state(false);

  /** Jumps to what a search result (or a Today row) points at. */
  function reveal(kind: 'task' | 'note', id: string) {
    const owner = kind === 'task' ? store.tasks.find((t) => t.id === id) : store.notes.find((n) => n.id === id);
    if (!owner) return;
    pickSubject(owner.subjectId ?? MISC_ID);
    nav.reveal = { kind, id };
  }
  function openHit(h: Hit) {
    searching = false;
    if (h.kind === 'task' || h.kind === 'note') reveal(h.kind, h.id);
    else if (h.subjectId) pickSubject(h.subjectId);
  }

  // Backup menu at the bottom of the sidebar.
  let backupOpen = $state(false);
  let backupPath = $state('');
  let backupFolder = $state<string | null>(null);
  async function toggleBackup() {
    backupOpen = !backupOpen;
    if (!backupOpen) return;
    try { backupPath = await invoke<string>('backup_dir'); } catch {}
    try { backupFolder = await invoke<string | null>('get_backup_folder'); } catch {}
  }
  async function chooseBackupFolder() {
    try {
      const picked = await open({ title: 'Choose a folder for daily backups', directory: true, multiple: false });
      if (!picked || Array.isArray(picked)) return;
      await store.flush();
      await invoke('set_backup_folder', { folder: picked });
      backupFolder = picked;
      store.showToast('Daily backups will also go to that folder');
    } catch (e) { store.showToast(`${e}`, undefined, 10000); }
  }
  async function stopBackupFolder() {
    try { await invoke('set_backup_folder', { folder: null }); backupFolder = null; } catch (e) { store.showToast(`${e}`, undefined, 10000); }
  }
  /** Daily backups are made at startup; this covers a window left open past midnight. */
  async function dailyBackup() {
    try { await store.flush(); await invoke('run_daily_backup'); } catch (e) { store.showToast(`${e}`, undefined, 10000); }
  }
  const openTotal = $derived(store.tasks.filter((t) => !t.done).length);
  const openIn = (id: string) => store.tasks.filter((t) => !t.done && t.subjectId === id).length;

  function select(id: TabId) {
    tab = id;
    try { localStorage.setItem('vega.tab', id); } catch {}
  }
  function go(id: TabId) {
    select(id);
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
        if (!(await store.flush())) {
          const quit = await ask(`Vega couldn't save your latest changes (${store.error}).\n\nClose anyway and lose them?`, {
            title: 'Unsaved changes', kind: 'warning', okLabel: 'Close anyway', cancelLabel: 'Keep open'
          });
          if (!quit) return;
        }
        await getCurrentWindow().destroy();
      })
      .then((u) => (unlisten = u));
    const backupTimer = setInterval(dailyBackup, 60 * 60 * 1000);
    const onHide = () => document.visibilityState === 'hidden' && store.flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      unlisten?.();
      clearInterval(backupTimer);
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
          <button role="tab" id="tab-{t.id}" class="navitem" class:active={shownTab === t.id}
            aria-selected={shownTab === t.id} aria-controls="panel-{shownTab}" tabindex={shownTab === t.id ? 0 : -1}
            onclick={() => go(t.id)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
            {t.label}
          </button>
        {/each}
        <div class="navhead"><span>Subjects</span>{#if openTotal}<span title="{openTotal} open {openTotal === 1 ? 'task' : 'tasks'}">{openTotal}</span>{/if}</div>
        <div class="subnav top" role="group" aria-label="Subjects">
          {#each subjectList as sub (sub.id)}
            <div class="subrow" oncontextmenu={(e) => { e.preventDefault(); openMenu(sub.id); }} role="presentation">
              <button class="subitem" class:active={shownTab === 'subject' && subjectId === sub.id}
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
                  {#if sub.id !== MISC_ID}
                    <button class="danger menu-del" onclick={() => deleteSubject(sub.id)}>
                      {confirmDelete ? 'Click again to confirm' : 'Delete subject'}
                    </button>
                    {#if confirmDelete}<span class="menu-note">Tasks and notes move to Miscellaneous. Its dates, files and links are deleted (you can undo).</span>{/if}
                  {/if}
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
      </div>
      <button class="navitem helpbtn" onclick={() => (searching = true)} aria-label="Search everything">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
        Search <kbd class="hint">Ctrl+Shift+F</kbd>
      </button>
      <button class="navitem helpbtn" onclick={() => (help = true)} aria-label="Keyboard shortcuts">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></svg>
        Shortcuts <kbd class="hint">?</kbd>
      </button>
      <LayoutMenu labels={PANEL_LABELS} disabled={shownTab !== 'subject'} />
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
            <button role="menuitem" class="fopt" onclick={() => { backupOpen = false; chooseBackupFolder(); }}>{backupFolder ? 'Change daily backup folder…' : 'Also back up daily to a folder…'}</button>
            {#if backupFolder}
              <p class="bpath">{backupFolder}</p>
              <button role="menuitem" class="fopt" onclick={() => { backupOpen = false; stopBackupFolder(); }}>Stop backing up to that folder</button>
            {/if}
            <p class="bnote">Vega saves a backup automatically once a day and keeps the last 7{backupFolder ? ', and a copy in your folder (the last 30)' : ''}. Automatic backups cover your data, not attached files; a manual export includes them.</p>
            {#if backupPath}<p class="bpath">{backupPath}</p>{/if}
          </div>
        {/if}
      </div>
    </aside>
    <main>
      {#if store.error}<p class="err">{store.error}</p>{/if}
      <div role="tabpanel" id="panel-{shownTab}" tabindex="-1">
      {#if shownTab === 'today'}
        <Today onopen={(_subject, taskId) => taskId ? reveal('task', taskId) : _subject && pickSubject(_subject)} />
      {:else if shownTab === 'subject' && subjectId}
        {#key subjectId}<SubjectPage {subjectId} />{/key}
      {:else if shownTab === 'calendar'}
        <div class="cal-split">
          <Calendar bind:selected />
          <div class="cal-day">
            {#if selected}<DayEvents date={selected} onopen={pickSubject} />{/if}
            <Tasks filterDate={selected} onclearDate={() => (selected = null)} />
          </div>
        </div>
      {/if}
      </div>
    </main>
  </div>
{/if}

{#if searching}
  <Search onpick={openHit} onclose={() => (searching = false)} />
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

