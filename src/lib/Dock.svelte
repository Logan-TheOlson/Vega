<script lang="ts">
  import { focus } from './focus.svelte';
  import type { Snippet } from 'svelte';
  import { layoutStore } from './layout.svelte';
  import { narrowBelow } from './narrow';
  import { resizePair, type DropTarget, type PanelId } from './layout';

  /** Draws the layout: columns of groups, each group a set of tabs. Tabs can be dragged to rearrange, and the lines between panels resized. */
  let { panel, labels, badges = {} }: {
    panel: Snippet<[PanelId]>;
    labels: Record<PanelId, string>;
    badges?: Partial<Record<PanelId, number>>;
  } = $props();

  const layout = $derived(layoutStore.layout);
  let dockEl = $state<HTMLElement>();

  // ---------- dragging a tab ----------
  type Drag = { panel: PanelId; groupId: string; x: number; y: number; startX: number; startY: number; moving: boolean };
  let drag = $state<Drag | null>(null);
  let drop = $state<DropTarget | null>(null);
  let suppressClick = false;
  const EDGE = 0.28; // how close to a side counts as dropping beside the group

  /** Works out what a drop at this point would do. */
  function hitTest(x: number, y: number, dragged: PanelId): DropTarget | null {
    const groupEl = document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>('[data-group]')).find(Boolean);
    if (!groupEl) return null;
    const groupId = groupEl.dataset.group!;
    const g = layout.columns.flatMap((c) => c.groups).find((x) => x.id === groupId);
    if (!g) return null;
    if (g.panels.length === 1 && g.panels[0] === dragged) return null; // nothing to do with a lone panel and itself

    const strip = groupEl.querySelector<HTMLElement>('.dock-tabs')!.getBoundingClientRect();
    if (y <= strip.bottom) {
      const tabs = [...groupEl.querySelectorAll<HTMLElement>('.dock-tab')];
      const index = tabs.filter((t) => { const r = t.getBoundingClientRect(); return x > r.left + r.width / 2; }).length;
      return { kind: 'tab', groupId, index };
    }
    const r = groupEl.getBoundingClientRect();
    const fx = (x - r.left) / r.width;
    const fy = (y - strip.bottom) / (r.bottom - strip.bottom);
    const edges: [number, 'left' | 'right' | 'top' | 'bottom'][] = [[fx, 'left'], [1 - fx, 'right'], [fy, 'top'], [1 - fy, 'bottom']];
    const [dist, edge] = edges.reduce((a, b) => (b[0] < a[0] ? b : a));
    if (dist < EDGE) return { kind: 'split', groupId, edge };
    return { kind: 'tab', groupId, index: g.panels.length };
  }

  function tabDown(e: PointerEvent, p: PanelId, groupId: string) {
    if (e.button !== 0 || layoutStore.locked) return;
    drag = { panel: p, groupId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moving: false };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endDrag);
    window.addEventListener('keydown', onEsc);
  }
  function onMove(e: PointerEvent) {
    if (!drag) return;
    if (e.buttons === 0) return onUp(); // the release was missed (e.g. the pointer left the window)
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.moving && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 6) {
      drag.moving = true;
      document.body.classList.add('dock-dragging');
    }
    if (drag.moving) drop = hitTest(drag.x, drag.y, drag.panel);
  }
  function onUp() {
    try {
      if (drag?.moving) {
        suppressClick = true; // the click that follows a drag must not also switch tabs
        setTimeout(() => (suppressClick = false), 0);
        if (drop) layoutStore.move(drag.panel, drop);
      }
    } finally {
      endDrag();
    }
  }
  function onEsc(e: KeyboardEvent) {
    if (e.key === 'Escape') endDrag();
  }
  function endDrag() {
    drag = null;
    drop = null;
    document.body.classList.remove('dock-dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', endDrag);
    window.removeEventListener('blur', endDrag);
    window.removeEventListener('keydown', onEsc);
  }

  function tabKey(e: KeyboardEvent, groupId: string, panels: PanelId[], i: number) {
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
    if (n < 0) return;
    e.preventDefault();
    const next = panels[(n + panels.length) % panels.length];
    layoutStore.activate(groupId, next);
    queueMicrotask(() => dockEl?.querySelector<HTMLElement>(`[data-group="${groupId}"] .dock-tab[data-panel="${next}"]`)?.focus());
  }

  // ---------- dragging a divider ----------
  type Resize = { axis: 'x' | 'y'; index: number; columnId?: string; start: number; sizes: number[]; unitsPerPx: number; minUnits: number };
  let resize: Resize | null = null;

  function startResize(e: PointerEvent, axis: 'x' | 'y', index: number, columnId?: string) {
    if (e.button !== 0 || layoutStore.locked) return;
    e.preventDefault();
    const sizes = axis === 'x' ? layout.columns.map((c) => c.size) : layout.columns.find((c) => c.id === columnId)!.groups.map((g) => g.size);
    const box = axis === 'x' ? dockEl!.getBoundingClientRect().width : (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect().height;
    const total = sizes.reduce((a, b) => a + b, 0);
    resize = { axis, index, columnId, start: axis === 'x' ? e.clientX : e.clientY, sizes, unitsPerPx: total / box, minUnits: (total / box) * (axis === 'x' ? 220 : 120) };
    document.body.classList.add(axis === 'x' ? 'dock-resizing-x' : 'dock-resizing-y');
    window.addEventListener('pointermove', onResize);
    window.addEventListener('pointerup', endResize);
  }
  function onResize(e: PointerEvent) {
    if (!resize) return;
    const delta = ((resize.axis === 'x' ? e.clientX : e.clientY) - resize.start) * resize.unitsPerPx;
    const sizes = resizePair(resize.sizes, resize.index, delta, resize.minUnits);
    if (resize.axis === 'x') layoutStore.liveColumns(sizes);
    else layoutStore.liveGroups(resize.columnId!, sizes);
  }
  function endResize() {
    resize = null;
    layoutStore.commit();
    document.body.classList.remove('dock-resizing-x', 'dock-resizing-y');
    window.removeEventListener('pointermove', onResize);
    window.removeEventListener('pointerup', endResize);
  }
  /** Arrow keys on a focused divider nudge it, so resizing doesn't need a mouse. */
  function dividerKey(e: KeyboardEvent, axis: 'x' | 'y', index: number, columnId?: string) {
    if (layoutStore.locked) return;
    const keys = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    const dir = e.key === keys[0] ? -1 : e.key === keys[1] ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    const sizes = axis === 'x' ? layout.columns.map((c) => c.size) : layout.columns.find((c) => c.id === columnId)!.groups.map((g) => g.size);
    const total = sizes.reduce((a, b) => a + b, 0);
    const next = resizePair(sizes, index, dir * total * 0.04, total * 0.1);
    if (axis === 'x') layoutStore.liveColumns(next); else layoutStore.liveGroups(columnId!, next);
    layoutStore.commit();
  }

  /** Notes is always open: it can't be collapsed. */
  const canFold = (g: { panels: PanelId[] }) => !g.panels.includes('notes');
  /** Folded by its own button, or because focus mode is on. */
  const isFolded = (g: { id: string; panels: PanelId[] }) => canFold(g) && (focus.active || layoutStore.isCollapsed(g.id));
  const isRail = (col: { groups: { id: string; panels: PanelId[] }[] }) => col.groups.length > 0 && col.groups.every(isFolded);
  /** Folding or unfolding a panel by hand. In focus mode that ends focus first, and the panel opens. */
  function toggleFold(id: string) {
    if (focus.active) { focus.openPanel(); if (layoutStore.isCollapsed(id)) layoutStore.toggleCollapse(id); return; }
    layoutStore.toggleCollapse(id);
  }

  const ghostLabel = $derived(drag?.moving ? labels[drag.panel] : '');
</script>

<div class="dock" class:locked={layoutStore.locked} bind:this={dockEl}>
  {#each layout.columns as col, ci (col.id)}
    {#if ci > 0}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div class="vdiv" class:inert={isRail(col) || isRail(layout.columns[ci - 1])} role="separator" aria-orientation="vertical" aria-label="Resize columns" tabindex={layoutStore.locked ? -1 : 0}
        onpointerdown={(e) => startResize(e, 'x', ci - 1)} onkeydown={(e) => dividerKey(e, 'x', ci - 1)}></div>
    {/if}
    {@const rail = isRail(col)}
    <div class="dock-col" class:rail style:flex={rail ? '0 0 40px' : `${col.size} 1 0`}>
      {#if rail}
        {@const g = col.groups[0]}
        <button class="rail-btn" onclick={() => toggleFold(g.id)}
          aria-label="Expand {labels[g.active]}" aria-expanded="false" title="Expand">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          <span class="rail-label">{col.groups.map((x) => x.panels.map((p) => labels[p]).join(' · ')).join(' · ')}</span>
        </button>
      {/if}
      {#each col.groups as g, gi (g.id)}
        {#if gi > 0}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
          <div class="hdiv" class:inert={isFolded(g) || isFolded(col.groups[gi - 1])} role="separator" aria-orientation="horizontal" aria-label="Resize panels" tabindex={layoutStore.locked ? -1 : 0}
            onpointerdown={(e) => startResize(e, 'y', gi - 1, col.id)} onkeydown={(e) => dividerKey(e, 'y', gi - 1, col.id)}></div>
        {/if}
        {@const folded = isFolded(g)}
        <section class="dock-group" class:folded data-group={g.id} data-lone={g.panels.length === 1 && g.panels[0] === 'notes' ? '' : undefined} style:flex={folded ? '0 0 41px' : `${g.size} 1 0`}>
          <div class="dock-tabs" role="tablist">
            <div class="dock-lead"></div>
            {#each g.panels as p, i (p)}
              <button role="tab" class="dock-tab" class:active={g.active === p} class:dragged={drag?.moving && drag.panel === p}
                data-panel={p} aria-selected={g.active === p} tabindex={g.active === p ? 0 : -1}
                title={layoutStore.locked ? 'Layout is locked' : 'Click to open, drag to move'}
                onpointerdown={(e) => tabDown(e, p, g.id)}
                onclick={() => { if (!suppressClick) layoutStore.activate(g.id, p); }}
                onkeydown={(e) => tabKey(e, g.id, g.panels, i)}>
                {labels[p]}{#if badges[p]}<span class="badge">{badges[p]}</span>{/if}
              </button>
            {/each}
            <div class="dock-actions">
              {#if canFold(g)}
              <button class="collapse-btn" onclick={() => toggleFold(g.id)} aria-expanded={!folded}
                aria-label={folded ? 'Expand' : 'Collapse'} title={folded ? 'Expand' : 'Collapse'}>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  {#if folded}<path d="M6 9l6 6 6-6" />{:else}<path d="M9 6l6 6-6 6" />{/if}
                </svg>
              </button>
              {/if}
            </div>
          </div>
          <div class="dock-body" role="tabpanel" inert={folded} use:narrowBelow={300}>
            {#key g.panels.length}{@render panel(g.active)}{/key}
          </div>

          {#if drop && drop.groupId === g.id}
            <div class="dropzone dz-{drop.kind === 'tab' ? 'tab' : drop.edge}" aria-hidden="true">
              <span>{drop.kind === 'tab' ? 'Add as a tab' : 'Place here'}</span>
            </div>
          {/if}
        </section>
      {/each}
    </div>
  {/each}

  {#if !layout.columns.length}
    <p class="dock-empty">Every panel is hidden. Turn some back on from the Layout menu.</p>
  {/if}
</div>

{#if drag?.moving}
  <div class="drag-ghost" style:left="{drag.x + 12}px" style:top="{drag.y + 12}px" aria-hidden="true">{ghostLabel}</div>
{/if}
