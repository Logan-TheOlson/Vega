<script lang="ts">
  import { ask } from '@tauri-apps/plugin-dialog';
  import { tick, untrack } from 'svelte';
  import { slide } from 'svelte/transition';
  import { buildRows, canMoveFolder, folderPath, rootKey, type Row, type Target } from './folders';
  import { store } from './store.svelte';

  /**
   * The notes as a file manager: subjects are the top folders (plus Unfiled), folders nest inside them.
   * Click to open or expand, drag to move, right-click (or F2, Delete) to rename and delete.
   * With `scope` (a subject id) only that subject's folders and notes are shown.
   */
  let { scope = null, activeId, onopen }: { scope?: string | null; activeId: string | null; onopen: (id: string) => void } = $props();

  /** Folders slide open and shut (not for people who ask for less motion). */
  const slideMs = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170;

  // ---------- what is open ----------
  const KEY = 'vega.notes.tree.v1';
  type Saved = { open: string[]; collapsed: string[] };
  function load(): Saved {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? '');
      return { open: Array.isArray(s.open) ? s.open : [], collapsed: Array.isArray(s.collapsed) ? s.collapsed : [] };
    } catch { return { open: [], collapsed: [] }; }
  }
  const saved = load();
  /** Folders opened by the user. Subject rows are open unless collapsed, so a new subject starts open. */
  let open = $state(new Set<string>(saved.open));
  let collapsed = $state(new Set<string>(saved.collapsed));
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify({ open: [...open], collapsed: [...collapsed] })); } catch { /* not remembered */ } };

  const expanded = $derived.by(() => {
    const e = new Set(open);
    for (const k of [...store.subjects.map((s) => rootKey(s.id)), rootKey(null)]) if (!collapsed.has(k)) e.add(k);
    return e;
  });
  const rows = $derived(buildRows(store.subjects, store.folders, store.notes, expanded, scope));
  const isRoot = (k: string) => k.startsWith('root:');

  function setOpen(key: string, value: boolean) {
    if (isRoot(key)) { value ? collapsed.delete(key) : collapsed.add(key); collapsed = new Set(collapsed); }
    else { value ? open.add(key) : open.delete(key); open = new Set(open); }
    persist();
  }
  const toggle = (r: Row) => setOpen(r.key, !r.expanded);

  // open the folders around the note that is open, so it is visible (only when a different note is opened)
  $effect(() => {
    const id = activeId;
    untrack(() => {
      const n = store.notes.find((x) => x.id === id);
      if (!n) return;
      const keys = [...folderPath(store.folders, n.folderId).map((f) => f.id), ...(scope ? [] : [rootKey(n.subjectId)])];
      for (const k of keys) if (!(isRoot(k) ? !collapsed.has(k) : open.has(k))) setOpen(k, true);
    });
  });

  // ---------- selection ----------
  let selected = $state<string | null>(null);
  let treeEl = $state<HTMLElement>();

  const rowOf = (key: string | null) => rows.find((r) => r.key === key);
  /** Where a new note or folder goes: inside the selected folder or subject, beside the selected note, or at the top. */
  function targetOf(r: Row | undefined): Target {
    if (!r) return { kind: 'root', subjectId: scope };
    if (r.kind === 'root') return { kind: 'root', subjectId: r.id };
    if (r.kind === 'folder') return { kind: 'folder', id: r.id! };
    const n = store.notes.find((x) => x.id === r.id);
    return n?.folderId ? { kind: 'folder', id: n.folderId } : { kind: 'root', subjectId: n ? n.subjectId : scope };
  }
  const targetKey = (t: Target) => (t.kind === 'folder' ? t.id : rootKey(t.subjectId));

  export function newNote() {
    const t = targetOf(rowOf(selected));
    const id = t.kind === 'folder' ? store.addNote(null, t.id) : store.addNote(t.subjectId);
    setOpen(targetKey(t), true);
    selected = id;
    onopen(id);
  }
  export async function newFolder() {
    const t = targetOf(rowOf(selected));
    const id = store.addFolder('New folder', t);
    if (!id) return;
    setOpen(targetKey(t), true);
    selected = id;
    await tick();
    startRename(id);
  }

  // ---------- renaming ----------
  let renaming = $state<string | null>(null);
  let renameValue = $state('');
  function startRename(key: string) {
    const r = rowOf(key);
    if (!r || r.kind === 'root') return;
    renaming = key;
    renameValue = r.kind === 'note' ? store.notes.find((n) => n.id === key)?.title ?? '' : r.name;
    tick().then(() => { const el = treeEl?.querySelector<HTMLInputElement>('.tree-rename'); el?.focus(); el?.select(); });
  }
  function commitRename() {
    if (renaming === null) return;
    const key = renaming;
    renaming = null;
    const r = rowOf(key);
    if (r?.kind === 'folder') store.renameFolder(key, renameValue);
    else if (r?.kind === 'note') {
      const n = store.notes.find((x) => x.id === key);
      if (n && n.title !== renameValue.trim()) { n.title = renameValue.trim(); store.touchNote(n); }
    }
    treeEl?.focus();
  }
  function renameKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
    else if (e.key === 'Escape') { e.preventDefault(); renaming = null; treeEl?.focus(); }
  }

  // ---------- deleting ----------
  async function remove(key: string) {
    const r = rowOf(key);
    if (!r) return;
    if (r.kind === 'note') {
      store.removeNote(key);
    } else if (r.kind === 'folder') {
      const c = store.folderContents(key);
      if (c.notes.length || c.folders.length > 1) {
        const parts = [c.folders.length > 1 ? `${c.folders.length - 1} folder${c.folders.length > 2 ? 's' : ''}` : '', c.notes.length ? `${c.notes.length} note${c.notes.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
        const ok = await ask(`Delete “${r.name}” and the ${parts} inside it?\n\nYou can undo this right after.`, { title: 'Delete folder', kind: 'warning', okLabel: 'Delete', cancelLabel: 'Cancel' });
        if (!ok) return;
      }
      store.removeFolder(key);
    }
    if (selected === key) selected = null;
  }

  // ---------- the right-click menu ----------
  let menu = $state<{ x: number; y: number; row: Row } | null>(null);
  function openMenu(e: MouseEvent, r: Row) {
    e.preventDefault();
    selected = r.key;
    menu = { x: Math.min(e.clientX, window.innerWidth - 190), y: Math.min(e.clientY, window.innerHeight - 190), row: r };
  }
  function pick(action: 'note' | 'folder' | 'rename' | 'delete') {
    const r = menu?.row;
    menu = null;
    if (!r) return;
    selected = r.key;
    if (action === 'note') newNote();
    else if (action === 'folder') newFolder();
    else if (action === 'rename') startRename(r.key);
    else remove(r.key);
  }
  function onWindowDown(e: MouseEvent) {
    if (menu && !(e.target as Element).closest('.tree-menu')) menu = null;
  }

  // ---------- dragging ----------
  type Drag = { row: Row; x: number; y: number; startX: number; startY: number; moving: boolean };
  let drag = $state<Drag | null>(null);
  let dropKey = $state<string | null>(null);
  let dropTarget: Target | null = null;
  let suppressClick = false;
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;

  function rowDown(e: PointerEvent, r: Row) {
    if (e.button !== 0 || r.kind === 'root' || renaming) return;
    drag = { row: r, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moving: false };
    window.addEventListener('pointermove', dragMove);
    window.addEventListener('pointerup', dragUp);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('keydown', dragEsc);
  }
  /** What a drop at this point would do: into the folder or subject under the pointer, or beside the note under it. */
  function hit(x: number, y: number, d: Row): { key: string; target: Target } | null {
    const el = document.elementsFromPoint(x, y).map((n) => n.closest<HTMLElement>('[data-row]')).find(Boolean);
    let key: string | null = el?.dataset.row ?? null;
    let row = key ? rowOf(key) : undefined;
    if (!row) {
      if (scope && treeEl?.contains(document.elementFromPoint(x, y))) return { key: rootKey(scope), target: { kind: 'root', subjectId: scope } };
      return null;
    }
    const target = targetOf(row);
    if (scope && target.kind === 'root' && target.subjectId !== scope) return null;
    if (d.kind === 'folder' && !canMoveFolder(store.folders, d.id!, target)) return null;
    return { key: targetKey(target), target };
  }
  function dragMove(e: PointerEvent) {
    if (!drag) return;
    if (e.buttons === 0) return dragUp();
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moving && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 6) { drag.moving = true; document.body.classList.add('tree-dragging'); }
    if (!drag.moving) return;
    const h = hit(drag.x, drag.y, drag.row);
    dropTarget = h?.target ?? null;
    if (dropKey !== (h?.key ?? null)) {
      dropKey = h?.key ?? null;
      clearTimeout(hoverTimer);
      // hovering over a closed folder opens it
      const r = rowOf(dropKey);
      if (r && r.kind !== 'note' && !r.expanded && r.hasChildren) hoverTimer = setTimeout(() => setOpen(r.key, true), 650);
    }
  }
  function dragUp() {
    try {
      if (drag?.moving) {
        suppressClick = true;
        setTimeout(() => (suppressClick = false), 0);
        if (dropTarget) {
          const ok = drag.row.kind === 'folder' ? store.moveFolderTo(drag.row.id!, dropTarget) : store.moveNoteTo(drag.row.id!, dropTarget);
          if (ok) setOpen(targetKey(dropTarget), true);
        }
      }
    } finally { endDrag(); }
  }
  function dragEsc(e: KeyboardEvent) { if (e.key === 'Escape') endDrag(); }
  function endDrag() {
    drag = null; dropKey = null; dropTarget = null;
    clearTimeout(hoverTimer);
    document.body.classList.remove('tree-dragging');
    window.removeEventListener('pointermove', dragMove);
    window.removeEventListener('pointerup', dragUp);
    window.removeEventListener('pointercancel', endDrag);
    window.removeEventListener('keydown', dragEsc);
  }

  // ---------- clicking and keys ----------
  function click(r: Row) {
    if (suppressClick) return;
    selected = r.key;
    if (r.kind === 'note') onopen(r.id!);
    else toggle(r);
  }
  function onKey(e: KeyboardEvent) {
    if (renaming !== null || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = rows.findIndex((r) => r.key === selected);
    const r = rows[i];
    const select = (j: number) => { const t = rows[Math.max(0, Math.min(rows.length - 1, j))]; if (t) { selected = t.key; treeEl?.querySelector(`[data-row="${CSS.escape(t.key)}"]`)?.scrollIntoView({ block: 'nearest' }); } };
    switch (e.key) {
      case 'ArrowDown': select(i + 1); break;
      case 'ArrowUp': select(i < 0 ? 0 : i - 1); break;
      case 'ArrowRight': if (r && r.kind !== 'note') { if (!r.expanded) setOpen(r.key, true); else select(i + 1); } break;
      case 'ArrowLeft': {
        if (!r) break;
        if (r.kind !== 'note' && r.expanded) { setOpen(r.key, false); break; }
        for (let j = i - 1; j >= 0; j--) if (rows[j].depth < r.depth) { select(j); break; }
        break;
      }
      case 'Enter': if (r) click(r); break;
      case 'F2': if (r) startRename(r.key); break;
      case 'Delete': if (r && r.kind !== 'root') remove(r.key); break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  const menuItems = $derived(
    menu
      ? ([
          { id: 'note', label: 'New note here', show: true },
          { id: 'folder', label: 'New subfolder', show: menu.row.kind !== 'note' },
          { id: 'rename', label: 'Rename', show: menu.row.kind !== 'root' },
          { id: 'delete', label: menu.row.kind === 'folder' ? 'Delete folder…' : 'Delete note', show: menu.row.kind !== 'root', danger: true }
        ] as const).filter((m) => m.show)
      : []
  );
</script>

<svelte:window onmousedown={onWindowDown} />

<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
<div class="ntree" role="tree" tabindex="0" aria-label="Notes" bind:this={treeEl} onkeydown={onKey} onfocus={() => { if (!selected && rows.length) selected = activeId ?? rows[0].key; }}>
  {#each rows as r (r.key)}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="nrow {r.kind}" class:sel={selected === r.key} class:active={r.kind === 'note' && r.id === activeId}
      class:drop={dropKey === r.key && drag?.moving} class:dragged={drag?.moving && drag.row.key === r.key}
      transition:slide|local={{ duration: slideMs }}
      role="treeitem" tabindex="-1" aria-selected={selected === r.key} aria-expanded={r.kind === 'note' ? undefined : r.expanded} aria-level={r.depth + 1}
      data-row={r.key} style:padding-left="{6 + r.depth * 14}px"
      onclick={() => click(r)} onpointerdown={(e) => rowDown(e, r)} oncontextmenu={(e) => openMenu(e, r)} ondblclick={() => r.kind !== 'root' && startRename(r.key)}>
      {#if r.kind === 'note'}
        <span class="tchev"></span>
        <svg class="ticon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z M14 3v4h4" /></svg>
      {:else}
        <svg class="tchev" class:open={r.expanded} class:none={!r.hasChildren} viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2l4 4-4 4" /></svg>
        {#if r.kind === 'root'}
          <span class="dot" style:background={r.color ?? 'var(--line)'}></span>
        {:else}
          <svg class="ticon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
        {/if}
      {/if}
      {#if renaming === r.key}
        <input class="tree-rename" bind:value={renameValue} onkeydown={renameKey} onblur={commitRename} onclick={(e) => e.stopPropagation()} onpointerdown={(e) => e.stopPropagation()} aria-label="Name" />
      {:else}
        <span class="tlabel">{r.name}</span>
        {#if r.kind !== 'note' && r.count}<span class="tcount">{r.count}</span>{/if}
      {/if}
    </div>
  {:else}
    <p class="empty">No notes yet</p>
  {/each}
</div>

{#if drag?.moving}
  <div class="drag-ghost" style:left="{drag.x + 12}px" style:top="{drag.y + 12}px" aria-hidden="true">{drag.row.name}</div>
{/if}

{#if menu}
  <div class="tree-menu" role="menu" style:left="{menu.x}px" style:top="{menu.y}px">
    {#each menuItems as m (m.id)}
      <button role="menuitem" class:danger={'danger' in m && m.danger} onclick={() => pick(m.id)}>{m.label}</button>
    {/each}
  </div>
{/if}
