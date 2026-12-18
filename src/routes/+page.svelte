<script lang="ts">
  import { clock } from '$lib/clock.svelte';
  import { onMount, tick } from 'svelte';
  import { freezeTextWhileResizing } from '$lib/resizeFreeze';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { invoke } from '@tauri-apps/api/core';
  import { MISC_ID, store } from '$lib/store.svelte';
  import { history } from '$lib/undo.svelte';
  import { modules } from '$lib/modules/modules.svelte';
  import { glossaries, panel } from '$lib/modules/panels.svelte';
  import { settingsSync } from '$lib/settingsSync.svelte';
  import '$lib/autosave.svelte';
  import FullCalendar from '$lib/FullCalendar.svelte';
  import SubjectPage from '$lib/SubjectPage.svelte';
  import Settings from '$lib/Settings.svelte';
  import '$lib/themes.svelte'; // applies the saved color theme
  import Today from '$lib/Today.svelte';
  import UpdateBanner from '$lib/UpdateBanner.svelte';
  import ModuleUpdates from '$lib/ModuleUpdates.svelte';
  import { cloud } from '$lib/cloud.svelte';
  import WhatsNewDialog from '$lib/WhatsNewDialog.svelte';
  import Logo from '$lib/Logo.svelte';
  import Gutter from '$lib/Gutter.svelte';
  import { watchIdle } from '$lib/idle';
  import TitleBar from '$lib/TitleBar.svelte';
  import { titlebar } from '$lib/windowbar.svelte';
  import { togglePinchDebug } from '$lib/format/pinchdebug';
  import Search from '$lib/Search.svelte';
  import QuickAdd from '$lib/QuickAdd.svelte';
  import { nav, type RevealKind } from '$lib/nav.svelte';
  import { focus } from '$lib/focus.svelte';
  import type { Hit } from '$lib/search';
  import { hasModifier, inside, isTyping } from '$lib/keys';
  import { SUBJECT_COLORS } from '$lib/model';
  import { ask } from '@tauri-apps/plugin-dialog';
  /** The module reference page that is open (its module's id) and where its button is, so the page opens beside it. */
  let gloss = $state<{ id: string; left: number; bottom: number } | null>(null);
  const glossList = $derived(Object.entries(glossaries.entries));
  function toggleGloss(id: string, e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    gloss = gloss?.id === id ? null : { id, left: r.right + 10, bottom: Math.max(10, innerHeight - r.bottom - 6) };
  }
  $effect(() => { if (gloss && !glossaries.entries[gloss.id]) gloss = null; });
  const openLink = (url: string) => invoke('open_link', { url }).catch(() => {});

  const tabs = [
    { id: 'today', label: 'Today', icon: 'M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' },
    { id: 'calendar', label: 'Calendar', icon: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' }
  ] as const;
  /** 'subject' is a subject's hub; it has no item of its own in the list above, the subjects listed under Subjects open it. */
  type TabId = (typeof tabs)[number]['id'] | 'subject' | 'settings';

  const saved = (() => {
    try { return localStorage.getItem('vega.tab'); } catch { return null; }
  })();
  let tab = $state<TabId>(tabs.some((t) => t.id === saved) || saved === 'subject' ? (saved as TabId) : 'today');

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
  // The sidebar can shrink to icons. Remembered across launches.
  let sbCollapsed = $state((() => { try { return localStorage.getItem('vega.sidebar') === 'collapsed'; } catch { return false; } })());
  // In a narrow window (about half a screen) it is icons only, whatever was chosen, until opened with the button.
  let narrow = $state(typeof matchMedia === 'function' && matchMedia('(max-width: 1000px)').matches);
  let peek = $state(false);
  onMount(() => {
    clock.start();
    void modules.start(); // (downloaded modules start in the background; the editor picks them up as they arrive)
    const q = matchMedia('(max-width: 1000px)');
    const on = () => { narrow = q.matches; peek = false; };
    q.addEventListener('change', on);
    const unfreeze = freezeTextWhileResizing();
    const stopIdle = watchIdle();
    return () => { q.removeEventListener('change', on); unfreeze(); stopIdle(); };
  });
  /** Shown as icons only: by choice, because the window is narrow, or because focus mode is on. */
  const sbShrunk = $derived(focus.active || focus.rail || (narrow ? !peek : sbCollapsed));
  function toggleSidebar() {
    if (narrow && !focus.active) { peek = !peek; return; }
    if (focus.rail) { focus.rail = false; sbCollapsed = false; } else if (focus.active) { focus.off(); sbCollapsed = false; } else sbCollapsed = !sbCollapsed;
    try { localStorage.setItem('vega.sidebar', sbCollapsed ? 'collapsed' : 'open'); } catch {}
  }
  // ---- drag a subject to reorder (Miscellaneous always stays last) ----
  let subDrag = $state<{ id: string; x: number; y: number; x0: number; y0: number; moved: boolean; before: string | null } | null>(null);
  let subJustDragged = false;
  function subDown(e: PointerEvent, id: string) {
    if (e.button !== 0 || id === MISC_ID) return;
    subDrag = { id, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, before: null };
    window.addEventListener('pointermove', subMove);
    window.addEventListener('pointerup', subUp);
    window.addEventListener('pointercancel', subEnd);
    window.addEventListener('keydown', subEsc);
  }
  function subMove(e: PointerEvent) {
    const d = subDrag;
    if (!d) return;
    if (e.buttons === 0) return subUp();
    d.x = e.clientX; d.y = e.clientY;
    if (!d.moved && Math.hypot(d.x - d.x0, d.y - d.y0) < 5) return;
    d.moved = true;
    document.body.classList.add('sub-dragging');
    // the row whose middle the pointer is above is the one we'd land before
    const rows = [...document.querySelectorAll<HTMLElement>('.subrow[data-sub]')].filter((r) => r.dataset.sub !== MISC_ID && r.dataset.sub !== d.id);
    d.before = rows.find((r) => e.clientY < r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2)?.dataset.sub ?? null;
  }
  function subUp() {
    const d = subDrag;
    if (d?.moved) {
      subJustDragged = true;
      setTimeout(() => (subJustDragged = false), 0);
      store.moveSubject(d.id, d.before);
    }
    subEnd();
  }
  const subEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') subEnd(); };
  function subEnd() {
    subDrag = null;
    document.body.classList.remove('sub-dragging');
    window.removeEventListener('pointermove', subMove);
    window.removeEventListener('pointerup', subUp);
    window.removeEventListener('pointercancel', subEnd);
    window.removeEventListener('keydown', subEsc);
  }
  /** The last row that isn't Miscellaneous, where a drop "at the end" shows its line. */
  const lastMovable = $derived([...subjectList].reverse().find((x) => x.id !== MISC_ID)?.id);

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
  let deleteAll = $state(false); // also delete the subject's tasks, notes and folders (instead of moving them to Miscellaneous)
  const menuSubject = $derived(store.subject(menuId));
  function openMenu(id: string) {
    confirmDelete = false;
    deleteAll = false;
    menuId = menuId === id ? null : id;
  }
  function deleteSubject(id: string) {
    if (!confirmDelete) { confirmDelete = true; return; }
    store.removeSubject(id, deleteAll);
    menuId = null;
    if (subjectPick === id) pickSubject(null);
  }
  function onWindowClick(e: MouseEvent) {
    if (menuId && !inside(e, '.subrow')) menuId = null;
    if (gloss && !inside(e, '.gloss-pop, [data-gloss]')) gloss = null;
  }
  function onWindowKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { menuId = null; gloss = null; }
    // Single-key shortcuts (ignored while typing, or when Ctrl/Cmd/Alt is held).
    if (!hasModifier(e) && !isTyping(e) && !(e.target as Element).closest('.fmenu, .dp')) {
      const dest = ({ '1': 'today', '2': 'calendar' } as const)[e.key as '1' | '2'];
      if (dest) { e.preventDefault(); go(dest); }
      else if (e.key === '?') { e.preventDefault(); go('settings'); }
      else if (e.key === 'a') { e.preventDefault(); startAdd(); }
    }
    // Ctrl/Cmd+Shift+A adds something, from anywhere (even while typing).
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); startAdd(); }
    // Ctrl+Shift+Alt+P shows the raw touchpad events (for tracking down a pinch that does nothing).
    if (e.ctrlKey && e.shiftKey && e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); togglePinchDebug(); }
    // Ctrl/Cmd+Shift+F searches everything.
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); searching ? (searching = false) : startSearch(); }
    // Ctrl/Cmd+Z undoes the last delete, tick or move anywhere in the app, unless you're typing (where it undoes text as usual).
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      const el = e.target as HTMLElement;
      if (el.closest('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable="true"]')) return; // (a tick box that was just clicked still has the focus)
      if (history.undo()) e.preventDefault();
    }
  }

  /** The quick-add dialog, and the subject it starts on: the one on screen, else the first. */
  let quickAdding = $state<string | null>(null);
  function startAdd(subject?: string) { quickAdding = subject ?? subjectId ?? store.subjects[0]?.id ?? MISC_ID; }
  let searching = $state(false);
  /** A subject to search within (from its right-click menu); null searches everything. */
  let searchIn = $state<string | null>(null);
  function startSearch(subject: string | null = null) { searchIn = subject; searching = true; }
  /** Goes to a subject and puts the cursor in its Add box. */
  function newTaskIn(id: string) { pickSubject(id); startAdd(id); }

  /** Jumps to what a search result (or a Today row) points at. */
  function reveal(kind: RevealKind, id: string) {
    const subject = nav.show(kind, id);
    if (subject) pickSubject(subject);
  }
  function openHit(h: Hit) {
    searching = false;
    if (h.kind === 'task' || h.kind === 'note' || h.kind === 'date') reveal(h.kind, h.id);
    else if (h.subjectId) pickSubject(h.subjectId);
  }

  let refreshing = $state(false);
  /** Reads the workspace folder again, for changes made outside the app. */
  async function refreshNow() {
    if (refreshing) return;
    refreshing = true;
    const [result] = await Promise.all([store.workspace.refresh().then(async (r) => { await settingsSync.load(true); return r; }), new Promise((r) => setTimeout(r, 600))]);
    refreshing = false;
    const say = { same: 'Already up to date', updated: 'Updated from the folder', busy: 'You were editing, so nothing was replaced. Try again', failed: store.workspace.error || '' }[result];
    if (say) history.notify(say, result === 'same' ? 1800 : 3500);
  }
  const openTotal = $derived(store.tasks.filter((t) => !t.done).length);
  const openIn = (id: string) => store.tasks.filter((t) => !t.done && t.subjectId === id).length;

  function select(id: TabId) {
    tab = id;
    try { localStorage.setItem('vega.tab', id); } catch {}
  }
  $effect(() => { if (nav.modulesRequest) go('settings'); }); // (a dormant widget's card asked to see Modules)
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
    store.init().then(() => settingsSync.load(true)).then(() => { cloud.start(); });

    // Flush pending edits when the window is closed or hidden.
    let unlisten: (() => void) | undefined;
    getCurrentWindow()
      .onCloseRequested(async (e) => {
        e.preventDefault();
        await settingsSync.flush();
        if (!(await store.workspace.flush())) {
          const quit = await ask(`Vega couldn't save your latest changes (${store.workspace.error}).\n\nClose anyway and lose them?`, {
            title: 'Unsaved changes', kind: 'warning', okLabel: 'Close anyway', cancelLabel: 'Keep open'
          });
          if (!quit) return;
        }
        if (await invoke<boolean>('desktop_hide_main')) return; // kept running in the tray for the desktop widgets
        await getCurrentWindow().destroy();
      })
      .then((u) => (unlisten = u));
    const onHide = () => document.visibilityState === 'hidden' && store.workspace.flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      unlisten?.();
      document.removeEventListener('visibilitychange', onHide);
    };
  });
</script>

{#snippet tools()}
  {#if cloud.status.kind !== 'none'}
    <button class="sbtoggle syncbtn" title={cloud.status.detail} onclick={() => go('settings')} aria-label="Cloud sync: {cloud.status.detail}">
      <span class="syncdot {cloud.status.kind}" aria-hidden="true"></span>
    </button>
  {/if}
  <button class="sbtoggle sbrefresh" class:spinning={refreshing} onclick={refreshNow} disabled={refreshing} aria-label="Refresh from the folder" title="Reload from the folder (picks up changes made outside Vega)">
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3M4 5v4h4" /><path d="M4 13a8 8 0 0 0 14.9 3M20 19v-4h-4" /></svg>
  </button>
  <button class="sbtoggle" onclick={toggleSidebar} aria-label={sbShrunk ? 'Expand the sidebar' : 'Collapse the sidebar'} aria-expanded={!sbShrunk}
    title={sbShrunk ? 'Expand the sidebar' : 'Collapse the sidebar'}>
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />{#if sbShrunk}<path d="M14 10l2 2-2 2" />{:else}<path d="M16 10l-2 2 2 2" />{/if}</svg>
  </button>
{/snippet}
<svelte:window onclick={onWindowClick} onkeydown={onWindowKey} />
<div class="stars" aria-hidden="true"></div>
<Gutter />
<TitleBar collapsed={sbShrunk} {tools} />
{#if store.workspace.loaded}
  <div class="shell" class:sb-collapsed={sbShrunk}>
    <aside class="sidebar">
      {#if !titlebar.custom}
      <div class="brand">
        <Logo size={26} /><span class="brandname">Vega</span>
        {@render tools()}
      </div>
      {/if}
      <div class="navlist" role="tablist" aria-orientation="vertical" tabindex="-1" onkeydown={onKey}>
        {#each tabs as t (t.id)}
          <button role="tab" id="tab-{t.id}" class="navitem" class:active={shownTab === t.id}
            aria-selected={shownTab === t.id} aria-controls="panel-{shownTab}" tabindex={shownTab === t.id ? 0 : -1}
            onclick={() => go(t.id)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
            <span class="lbl">{t.label}</span>
          </button>
        {/each}
        <div class="navhead"><span>Subjects</span>{#if openTotal}<span title="{openTotal} open {openTotal === 1 ? 'task' : 'tasks'}">{openTotal}</span>{/if}</div>
        <div class="subnav top" role="group" aria-label="Subjects">
          {#each subjectList as sub (sub.id)}
            <div class="subrow" data-sub={sub.id} class:dragging={subDrag?.moved && subDrag.id === sub.id}
              class:drop-before={subDrag?.moved && subDrag.before === sub.id}
              class:drop-after={subDrag?.moved && subDrag.before === null && lastMovable === sub.id && subDrag.id !== sub.id}
              oncontextmenu={(e) => { e.preventDefault(); openMenu(sub.id); }} role="presentation">
              <button class="subitem" title={sub.name} class:active={shownTab === 'subject' && subjectId === sub.id}
                onpointerdown={(e) => subDown(e, sub.id)} onclick={() => !subJustDragged && pickSubject(sub.id)}>
                <span class="dot" style:background={sub.color}></span>
                <span class="sname">{sub.name}</span>
                {#if openIn(sub.id)}<span class="badge">{openIn(sub.id)}</span>{/if}
              </button>
              <button class="more" class:open={menuId === sub.id} aria-label="Edit {sub.name}"
                aria-haspopup="menu" aria-expanded={menuId === sub.id} onclick={() => openMenu(sub.id)}>⋯</button>
              {#if menuSubject && menuId === sub.id}
                <div class="menu" role="menu">
                  <button class="menu-act" role="menuitem" onclick={() => { menuId = null; pickSubject(sub.id); }}>Open</button>
                  <button class="menu-act" role="menuitem" onclick={() => { menuId = null; newTaskIn(sub.id); }}>New task</button>
                  <button class="menu-act" role="menuitem" onclick={() => { menuId = null; reveal('note', store.addNote(sub.id)); }}>New note</button>
                  <button class="menu-act" role="menuitem" onclick={() => { menuId = null; startSearch(sub.id); }}>Search in {sub.name}</button>
                  <button class="menu-act" role="menuitem" onclick={() => { menuId = null; store.openSubjectFolder(sub.id); }}>Show in file manager</button>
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
                    <label class="menu-check"><input type="checkbox" bind:checked={deleteAll} onchange={() => (confirmDelete = false)} /> Also delete its tasks, notes and folders</label>
                    <button class="danger menu-del" onclick={() => deleteSubject(sub.id)}>
                      {confirmDelete ? 'Click again to confirm' : 'Delete subject'}
                    </button>
                    {#if confirmDelete}<span class="menu-note">{deleteAll ? 'Everything in it is deleted' : 'Tasks, notes and folders move to Miscellaneous. Its dates, files and links are deleted'} (you can undo).</span>{/if}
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
      {#each glossList as [id, g], i (id)}
        <button class="navitem syn" class:helpbtn={i === 0} class:active={gloss?.id === id} title={g.label} aria-expanded={gloss?.id === id} aria-label={g.label} data-gloss onclick={(e) => toggleGloss(id, e)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={g.icon} /></svg>
          <span class="lbl">{g.label}</span>
        </button>
      {/each}
      <button class="navitem syn" class:helpbtn={!glossList.length} title="Markdown syntax (opens in your browser)" onclick={() => openLink('https://www.markdownguide.org/basic-syntax/')} aria-label="Markdown syntax">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M6 15V9l3 3.5L12 9v6M16 9v6m0 0l-2-2m2 2l2-2" /></svg>
        <span class="lbl">Markdown syntax</span>
      </button>
      <button class="navitem syn" title="KaTeX syntax (opens in your browser)" onclick={() => openLink('https://katex.org/docs/supported.html')} aria-label="KaTeX syntax">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14l-8 7 8 7H5" /></svg>
        <span class="lbl">KaTeX syntax</span>
      </button>
      <button class="navitem" title="Add a task, date, link or note" onclick={() => startAdd()} aria-label="Add something">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        <span class="lbl">Add</span> <kbd class="hint">Ctrl+Shift+A</kbd>
      </button>
      <button class="navitem" title="Search" onclick={() => startSearch()} aria-label="Search everything">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
        <span class="lbl">Search</span> <kbd class="hint">Ctrl+Shift+F</kbd>
      </button>
      <button class="navitem" title="Settings" class:active={shownTab === 'settings'} onclick={() => go('settings')} aria-label="Settings">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        <span class="lbl">Settings</span> <kbd class="hint">?</kbd>
      </button>
    </aside>
    <main>
      {#if store.workspace.error}<p class="err">{store.workspace.error}</p>{/if}
      {#key shownTab === 'subject' ? subjectId : shownTab}
      <div role="tabpanel" id="panel-{shownTab}" tabindex="-1" class="view">
      {#if shownTab === 'today'}
        <Today onopen={(_subject, taskId) => taskId ? reveal('task', taskId) : _subject && pickSubject(_subject)} onnote={(id) => reveal('note', id)} oncalendar={() => go('calendar')} />
      {:else if shownTab === 'subject' && subjectId}
        {#key subjectId}<SubjectPage {subjectId} />{/key}
      {:else if shownTab === 'settings'}
        <Settings />
      {:else if shownTab === 'calendar'}
        <FullCalendar onopen={(id) => reveal('task', id)} />
      {/if}
      </div>
      {/key}
    </main>
  </div>
{/if}

{#if gloss && glossaries.entries[gloss.id]}
  {@const g = glossaries.entries[gloss.id]}
  <div class="gloss-pop" style:left="{gloss.left}px" style:bottom="{gloss.bottom}px" role="dialog" aria-label={g.label}>
    <div class="gloss-head"><span>{g.label}</span><button class="x" onclick={() => (gloss = null)} aria-label="Close">×</button></div>
    <div class="gloss-body" use:panel={g.mount}></div>
  </div>
{/if}

{#if quickAdding}
  <QuickAdd subjectId={quickAdding} onclose={() => (quickAdding = null)} />
{/if}

{#if searching}
  <Search subjectId={searchIn} onpick={openHit} onclose={() => (searching = false)} />
{/if}


<UpdateBanner />
<ModuleUpdates />
<WhatsNewDialog />

{#if history.toast}
  {#key history.toast.id}
    <div class="toast" role="status" aria-live="polite">
      <span>{history.toast.message}</span>
      {#if history.toast.undoable}<button class="toast-act" onclick={() => history.undo()}>Undo</button>{/if}
      <button class="x" aria-label="Dismiss" onclick={() => history.dismiss()}>✕</button>
    </div>
  {/key}
{/if}

