<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { store, ymd } from './store.svelte';
  import { formatTime, type SubjectEvent } from './model';
  import { hasModifier, isTyping } from './keys';
  import EventEditor from './EventEditor.svelte';
  import { settingsSync } from './settings.svelte';
  import {
    HOUR_PX, STEP_MIN, addDays, addMonths, fromMinutes, itemsByDay, layoutColumns, monthOf, monthStartFor, parseKey, rangeTitle, snap, toMinutes, weekDays, weeksFrom,
    type CalItem
  } from './calendar';

  /** Month, week and day views of everything dated: dates (timed and all-day), tasks and project steps. */
  let { onopen }: { onopen?: (taskId: string) => void } = $props();

  type View = 'month' | 'week' | '3day';
  const VIEWS: [View, string][] = [['month', 'Month'], ['week', 'Week'], ['3day', '3 days']];
  const VIEW_KEY = 'vega.calendar.view';
  const today = ymd(new Date());
  const asView = (v: unknown): View => (v === 'week' || v === '3day' ? v : 'month');
  let view = $state<View>((() => { try { return asView(localStorage.getItem(VIEW_KEY)); } catch { return 'month'; } })());
  let cursor = $state(today);
  /** What the body is keyed on. Navigating moves both; panning moves only `cursor`, so dragging does not redraw or rescroll the grid. */
  let anchor = $state(today);
  /** The first day of the month grid. Navigating puts the grid on a month; dragging slides it by whole weeks. */
  let monthStart = $state(monthStartFor(today));
  /** Month view: how far the weeks are slid vertically, and how many extra weeks are drawn each side while that is going on. */
  let panY = $state(0);
  let extra = $state(0);
  const EXTRA_ROWS = 6;
  function navigate(c: string) { cursor = c; anchor = c; monthStart = monthStartFor(c); }
  let now = $state(new Date());
  /** Which way the last move went (1 = later), so the grid slides the right way; 0 = just fade. */
  let dir = $state(0);
  let dialog = $state<{ eventId: string; occurrence: string; proposed?: { date: string; time: string | null; endTime: string | null } } | { date: string; time: string | null; endTime: string | null } | null>(null);

  function setView(v: View) {
    dir = 0;
    view = v;
    anchor = cursor;
    monthStart = monthStartFor(cursor);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* not remembered */ }
    settingsSync.changed();
  }
  settingsSync.register('calendarView', {
    get: () => view,
    apply: (v) => { view = asView(v); anchor = cursor; monthStart = monthStartFor(cursor); }
  });
  const step = $derived(view === 'month' ? (n: number) => addMonths(cursor, n) : (n: number) => addDays(cursor, n * (view === 'week' ? 7 : 3)));
  const days = $derived(view === 'month' ? weeksFrom(monthStart, 6) : view === 'week' ? weekDays(cursor) : [cursor, addDays(cursor, 1), addDays(cursor, 2)]);
  const title = $derived(rangeTitle(view, cursor));
  /** The time-grid views draw a screenful of extra days on each side (clipped away), so there is something to slide in while panning. */
  const shown = $derived(view === 'month' ? weeksFrom(addDays(monthStart, -7 * extra), 6 + 2 * extra) : Array.from({ length: days.length * 3 }, (_, i) => addDays(days[0], i - days.length)));
  const items = $derived(itemsByDay(store.tasks, store.events, shown[0], shown[shown.length - 1]));
  /** Alternate day shading follows the date, not the column, so it does not flicker while sliding. */
  const alt = (key: string) => Math.round(parseKey(key).getTime() / 86_400_000) % 2 === 0;
  const cursorMonth = $derived(cursor.slice(0, 7));

  const colorOf = (it: CalItem) => (it.kind === 'event' && it.event.color) || (store.subject(it.kind === 'event' ? it.event.subjectId : it.task.subjectId)?.color ?? 'var(--accent)');
  const labelOf = (it: CalItem) => (it.kind === 'event' ? it.event.title : it.kind === 'task' ? it.task.title : it.step.title);
  const dow = (key: string) => parseKey(key).toLocaleDateString(undefined, { weekday: 'short' });
  const dayNum = (key: string) => parseKey(key).getDate();

  // ---------- dragging ----------
  type Drag =
    | { kind: 'mpan'; y0: number; x0: number; start0: string; rowH: number; moved: boolean }
    | { kind: 'pan'; x0: number; y0: number; top0: number; cursor0: string; colW: number; moved: boolean }
    | { kind: 'move'; ev: SubjectEvent; date: string; occ: string; start: number; len: number; offY: number; x0: number; y0: number; moved: boolean }
    | { kind: 'resize'; ev: SubjectEvent; date: string; start: number; end: number; moved: boolean }
    | { kind: 'chip'; item: CalItem; x: number; y: number; x0: number; y0: number; moved: boolean; over: string | null };
  let drag = $state<Drag | null>(null);
  let gridEl = $state<HTMLElement>();
  let scrollEl = $state<HTMLElement>();
  let justDragged = false;
  /** How far the days are slid, in px, while panning (less than half a column; whole columns change `cursor`). */
  let panX = $state(0);
  /** Off while the grid is held (it follows the pointer exactly); on to ease it into place after letting go. */
  let settle = $state(true);

  const minutesAt = (rect: DOMRect, y: number) => ((y - rect.top) / HOUR_PX) * 60;
  function colAt(x: number): { date: string; rect: DOMRect } | null {
    const area = gridEl?.querySelector('.wk-body .wk-days')?.getBoundingClientRect();
    if (area && (x < area.left || x >= area.right)) return null; // the extra days beyond the edges are not there to drop on
    for (const el of gridEl?.querySelectorAll<HTMLElement>('.wk-col') ?? []) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x < r.right) return { date: el.dataset.date!, rect: r };
    }
    return null;
  }
  function dateAt(x: number, y: number): string | null {
    for (const el of document.elementsFromPoint(x, y)) {
      const d = el.closest<HTMLElement>('[data-date]')?.dataset.date;
      if (d) return d;
    }
    return null;
  }
  const endOf = (m: number) => (m >= 24 * 60 ? '23:59' : fromMinutes(m));

  function listen() {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('keydown', onEsc);
  }
  function endDrag() {
    drag = null;
    document.body.classList.remove('cal-dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', endDrag);
    window.removeEventListener('keydown', onEsc);
  }
  const onEsc = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (drag?.kind === 'pan') { settle = true; panX = 0; if (scrollEl) scrollEl.scrollTop = drag.top0; } // put the view back
    if (drag?.kind === 'mpan') { settle = true; panY = 0; releaseRows(); }
    endDrag();
  };

  function onMove(e: PointerEvent) {
    const d = drag;
    if (!d) return;
    if (e.buttons === 0) return onUp(e);
    if (d.kind === 'pan') {
      // Grab the calendar: up and down scrolls the hours, left and right slides through the days.
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      document.body.classList.add('cal-dragging');
      if (scrollEl) scrollEl.scrollTop = d.top0 - dy;
      settle = false;
      const max = days.length * d.colW; // as far as there are days drawn
      panX = Math.max(-max, Math.min(max, dx)); // stays exactly under the pointer
    } else if (d.kind === 'mpan') {
      // Grab the month: it follows the pointer up and down, through as many weeks as are drawn.
      const dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(e.clientX - d.x0, dy) < 4) return;
      d.moved = true;
      document.body.classList.add('cal-dragging');
      extra = EXTRA_ROWS;
      settle = false;
      const max = EXTRA_ROWS * d.rowH;
      panY = Math.max(-max, Math.min(max, dy));
    } else if (d.kind === 'move') {
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
      d.moved = true;
      document.body.classList.add('cal-dragging');
      const c = colAt(e.clientX);
      if (!c) return;
      d.date = c.date;
      const top = snap(minutesAt(c.rect, e.clientY - d.offY));
      d.start = Math.max(0, Math.min(24 * 60 - d.len, top));
    } else if (d.kind === 'resize') {
      d.moved = true;
      document.body.classList.add('cal-dragging');
      const col = gridEl?.querySelector<HTMLElement>(`.wk-col[data-date="${d.date}"]`);
      if (!col) return;
      d.end = Math.max(d.start + STEP_MIN, Math.min(24 * 60, snap(minutesAt(col.getBoundingClientRect(), e.clientY))));
    } else {
      d.x = e.clientX; d.y = e.clientY;
      if (!d.moved && Math.hypot(d.x - d.x0, d.y - d.y0) < 5) return;
      d.moved = true;
      document.body.classList.add('cal-dragging');
      d.over = dateAt(e.clientX, e.clientY);
    }
  }

  function onUp(_e?: PointerEvent) {
    const d = drag;
    if (!d) return endDrag();
    try {
      if (d.moved) { justDragged = true; setTimeout(() => (justDragged = false), 0); }
      if (d.kind === 'pan') {
        if (d.moved) {
          // Land on the nearest day: move the view by whole days and keep what is left over as a slide that eases out.
          const shift = Math.round(panX / d.colW);
          cursor = addDays(d.cursor0, -shift);
          panX -= shift * d.colW;
          requestAnimationFrame(() => requestAnimationFrame(() => { settle = true; panX = 0; }));
        }
      } else if (d.kind === 'mpan') {
        if (d.moved) {
          // Land on the nearest week: the grid moves by whole weeks and the rest slides out.
          const weeks = -Math.round(panY / d.rowH);
          monthStart = addDays(d.start0, weeks * 7);
          cursor = monthOf(monthStart);
          panY += weeks * d.rowH;
          requestAnimationFrame(() => requestAnimationFrame(() => { settle = true; panY = 0; }));
          releaseRows();
        }
      } else if (d.kind === 'move') {
        if (!d.moved) dialog = { eventId: d.ev.id, occurrence: d.occ };
        else {
          const time = fromMinutes(d.start), endTime = d.ev.endTime ? endOf(d.start + d.len) : null;
          if (d.ev.repeat) dialog = { eventId: d.ev.id, occurrence: d.occ, proposed: { date: d.date, time, endTime } }; // asks which dates
          else patchEvent(d.ev.id, { date: d.date, time, endTime });
        }
      } else if (d.kind === 'resize') {
        if (d.moved) {
          const endTime = endOf(d.end);
          if (d.ev.repeat) dialog = { eventId: d.ev.id, occurrence: d.date, proposed: { date: d.date, time: d.ev.time, endTime } };
          else patchEvent(d.ev.id, { endTime });
        }
      } else if (d.moved) {
        if (d.over && d.over !== d.item.date) reschedule(d.item, d.over);
      }
    } finally {
      endDrag();
    }
  }

  /** Changes a one-off date's day and/or time, and registers Ctrl+Z to put it back. */
  function patchEvent(id: string, to: { date?: string; time?: string | null; endTime?: string | null }) {
    const ev = store.events.find((e) => e.id === id);
    if (!ev) return;
    const old = { date: ev.date, time: ev.time, endTime: ev.endTime };
    const put = (v: typeof old) => {
      const cur = store.events.find((e) => e.id === id);
      if (!cur) return;
      cur.date = v.date; cur.time = v.time;
      if (v.endTime) cur.endTime = v.endTime; else delete cur.endTime;
      store.touchEvent();
    };
    put({ ...old, ...to, endTime: to.endTime === undefined ? old.endTime : to.endTime });
    store.pushUndo(() => put(old));
  }

  function reschedule(it: CalItem, date: string) {
    if (it.kind === 'event') {
      if (it.event.repeat) dialog = { eventId: it.event.id, occurrence: it.date, proposed: { date, time: it.event.time, endTime: it.event.endTime ?? null } };
      else patchEvent(it.event.id, { date });
    } else {
      const task = store.tasks.find((t) => t.id === it.task.id);
      if (!task) return;
      const step = it.kind === 'step' ? task.steps?.find((x) => x.id === it.step.id) : undefined;
      const old = step ? step.due : task.due;
      const set = (v: string | null) => {
        const t = store.tasks.find((x) => x.id === task.id);
        const target = step ? t?.steps?.find((x) => x.id === step.id) : t;
        if (target) { target.due = v; store.touchTask(); }
      };
      set(date);
      store.pushUndo(() => set(old));
    }
  }

  function chipDown(e: PointerEvent, item: CalItem) {
    if (e.button !== 0) return;
    drag = { kind: 'chip', item, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, over: null };
    listen();
  }
  // ---- ticking tasks and steps off ----
  let completing = $state<string[]>([]);
  function complete(item: CalItem) {
    if (item.kind === 'event' || completing.includes(item.key)) return;
    const taskId = item.task.id, stepId = item.kind === 'step' ? item.step.id : null;
    const flip = () => {
      const t = store.tasks.find((x) => x.id === taskId);
      if (!t) return;
      if (stepId) { const st = t.steps?.find((x) => x.id === stepId); if (st) store.toggleStep(t, st); } else store.toggleTask(t);
    };
    completing = [...completing, item.key]; // strikes it through for a moment before it leaves the calendar
    setTimeout(() => {
      flip();
      completing = completing.filter((k) => k !== item.key);
      store.pushUndo(flip);
    }, 320);
  }
  const tickOff = (e: Event, item: CalItem) => { e.stopPropagation(); complete(item); };

  // ---- keyboard ----
  function onKey(e: KeyboardEvent) {
    if (hasModifier(e) || isTyping(e) || (e.target as Element).closest('.dp, .fmenu')) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'pageup') go(-1);
    else if (k === 'arrowright' || k === 'pagedown') go(1);
    else if (k === 't') goToday();
    else if (k === 'm') setView('month');
    else if (k === 'w') setView('week');
    else if (k === '3') setView('3day');
    else if (k === 'n') newDate();
    else return;
    e.preventDefault();
  }

  function activate(item: CalItem) {
    if (item.kind === 'event') dialog = { eventId: item.event.id, occurrence: item.date };
    else onopen?.(item.task.id);
  }
  function chipClick(e: MouseEvent, item: CalItem) {
    e.stopPropagation();
    if (!justDragged) activate(item); // the click that ends a drag must not also open the item
  }

  function blockDown(e: PointerEvent, ev: SubjectEvent, date: string, start: number, len: number) {
    if (e.button !== 0) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    drag = { kind: 'move', ev, date, occ: date, start, len, offY: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false };
    listen();
  }
  function resizeDown(e: PointerEvent, ev: SubjectEvent, date: string, start: number, end: number) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    drag = { kind: 'resize', ev, date, start, end, moved: false };
    listen();
  }
  /** Left-drag on empty space grabs the calendar and pans it; a double-click on a day adds a date there. */
  function panDown(e: PointerEvent) {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    const col = gridEl?.querySelector<HTMLElement>('.wk-col');
    drag = { kind: 'pan', x0: e.clientX, y0: e.clientY, top0: scrollEl?.scrollTop ?? 0, cursor0: cursor, colW: col?.getBoundingClientRect().width || 100, moved: false };
    e.preventDefault();
    listen();
  }
  /** Left-drag on an empty part of a day in the month grabs the month and slides it by weeks. */
  function monthPanDown(e: PointerEvent) {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    const clip = gridEl?.querySelector<HTMLElement>('.mo-clip');
    drag = { kind: 'mpan', x0: e.clientX, y0: e.clientY, start0: monthStart, rowH: (clip?.getBoundingClientRect().height ?? 600) / 6, moved: false };
    e.preventDefault();
    listen();
  }
  /** Once the slide has settled, the extra weeks are no longer drawn. */
  function releaseRows() { setTimeout(() => { if (!drag) extra = 0; }, 320); }
  function colDouble(e: MouseEvent, date: string) {
    if (e.target !== e.currentTarget) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const a = Math.max(0, Math.min(24 * 60 - 60, Math.floor(minutesAt(r, e.clientY) / STEP_MIN) * STEP_MIN));
    dialog = { date, time: fromMinutes(a), endTime: endOf(a + 60) };
  }

  // ---------- the time grid ----------
  type Block = { item: Extract<CalItem, { kind: 'event' }>; start: number; end: number; col: number; cols: number; active: boolean };
  const blocks = $derived.by(() => {
    const byDay = new Map<string, Block[]>();
    const moving = drag?.kind === 'move' ? drag : null;
    const resizing = drag?.kind === 'resize' ? drag : null;
    const raw: { item: Extract<CalItem, { kind: 'event' }>; date: string; start: number; end: number; active: boolean }[] = [];
    for (const day of items.values()) {
      for (const item of day.timed) {
        let { start, end } = item.span!;
        let date = item.date;
        let active = false;
        if (moving?.ev.id === item.event.id && item.date === moving.occ) { date = moving.date; start = moving.start; end = moving.start + moving.len; active = true; }
        if (resizing?.ev.id === item.event.id && item.date === resizing.date) { end = resizing.end; active = true; }
        raw.push({ item, date, start, end, active });
      }
    }
    // A moved date may land in a day that isn't in the range's items yet; it is still drawn there.
    for (const date of shown) {
      const list = raw.filter((r) => r.date === date);
      const lay = layoutColumns(list.filter((r) => !r.active).map((r) => ({ id: r.item.key, start: r.start, end: r.end })));
      byDay.set(date, list.map((r) => ({ item: r.item, start: r.start, end: r.end, active: r.active, ...(r.active ? { col: 0, cols: 1 } : (lay.get(r.item.key) ?? { col: 0, cols: 1 })) })));
    }
    return byDay;
  });

  const nowMin = $derived(now.getHours() * 60 + now.getMinutes());
  const hours = Array.from({ length: 24 }, (_, h) => h);

  onMount(() => {
    const id = setInterval(() => (now = new Date()), 30_000);
    return () => { clearInterval(id); endDrag(); };
  });
  $effect(() => {
    view; anchor; // scroll the time grid to the working day (or to now) whenever it appears
    void tick().then(() => {
      if (!scrollEl) return;
      const target = days.includes(today) ? Math.max(0, nowMin - 90) : 7 * 60;
      scrollEl.scrollTop = (target / 60) * HOUR_PX;
    });
  });

  function newDate() { dialog = { date: view === 'month' ? (cursorMonth === today.slice(0, 7) ? today : cursor) : cursor, time: null, endTime: null }; }
  function cellClick(e: MouseEvent, date: string) {
    if (justDragged || (e.target as HTMLElement).closest('.chip, .mday, .more')) return;
    dialog = { date, time: null, endTime: null };
  }
  /** Opens a day from the month grid: three days starting there. */
  const goDay = (date: string) => { navigate(date); setView('3day'); };
  function go(n: number) { dir = n; navigate(step(n)); }
  function goToday() { dir = today === cursor ? 0 : today > cursor ? 1 : -1; navigate(today); }
  const MAX_CHIPS = 3;
  const tip = (it: CalItem) => `${labelOf(it)}${it.kind === 'event' && it.event.time ? ` · ${formatTime(it.event.time)}` : ''}${it.kind === 'event' && it.event.description ? `\n${it.event.description}` : ''}`;
</script>

{#snippet chip(it: CalItem)}
  <button class="chip {it.kind}" class:completing={completing.includes(it.key)} class:ghosted={drag?.kind === 'chip' && drag.moved && drag.item.key === it.key} style:--c={colorOf(it)} title={tip(it)}
    onpointerdown={(e) => chipDown(e, it)} onclick={(e) => chipClick(e, it)}
    onkeydown={(e) => { if (e.key.toLowerCase() === 'x' && !hasModifier(e) && it.kind !== 'event') { e.preventDefault(); e.stopPropagation(); complete(it); } }}>
    {#if it.kind === 'event'}<span class="cdot"></span>{#if it.event.time}<span class="ctime">{formatTime(it.event.time).replace(/\s?(AM|PM)$/i, (m) => m.trim().toLowerCase()[0])}</span>{/if}
    {:else}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus --><span class="cbox" role="checkbox" aria-checked={completing.includes(it.key)} aria-label="Mark done" title={it.kind === 'step' ? 'Mark step done (or press X)' : 'Mark done (or press X)'}
        onpointerdown={(e) => e.stopPropagation()} onclick={(e) => tickOff(e, it)}></span>{/if}
    <span class="ctext">{labelOf(it)}</span>
  </button>
{/snippet}

<svelte:window onkeydown={onKey} />

<section class="fc" aria-label="Calendar">
  <header class="fc-head">
    <div class="fc-nav">
      <button onclick={() => go(-1)} aria-label="Previous">‹</button>
      <button onclick={goToday}>Today</button>
      <button onclick={() => go(1)} aria-label="Next">›</button>
    </div>
    <h2 class="fc-title">{title}</h2>
    <div class="seg" role="tablist" aria-label="View">
      {#each VIEWS as [v, label] (v)}
        <button role="tab" class:on={view === v} aria-selected={view === v} onclick={() => setView(v)}>{label}</button>
      {/each}
    </div>
    <button class="primary addbtn" onclick={newDate}>＋ Date</button>
  </header>

  {#key `${view}:${anchor}`}
  <div class="fc-body" class:fwd={dir > 0} class:back={dir < 0}>
  {#if view === 'month'}
    <div class="mo" class:settle bind:this={gridEl}>
      <div class="mo-dow">{#each days.slice(0, 7) as d (d)}<span>{dow(d)}</span>{/each}</div>
      <div class="mo-clip"><div class="mo-grid" style:--rows={6 + 2 * extra} style:--x={extra} style:--pany="{panY}px">
        {#each shown as d, i (d)}
          {@const day = items.get(d)}
          {@const merged = day ? [...day.allDay.filter((i) => i.kind === 'event'), ...day.timed, ...day.allDay.filter((i) => i.kind !== 'event')] : []}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="mcell" class:alt={(i % 7) % 2 === 1} class:other={d.slice(0, 7) !== cursorMonth} class:today={d === today} class:over={drag?.kind === 'chip' && drag.moved && drag.over === d}
            data-date={d} onpointerdown={monthPanDown} onclick={(e) => cellClick(e, d)}>
            <button class="mday" onclick={() => goDay(d)} title="Open this day">{dayNum(d)}</button>
            {#each merged.slice(0, MAX_CHIPS) as it (it.key)}{@render chip(it)}{/each}
            {#if merged.length > MAX_CHIPS}<button class="more" onclick={() => goDay(d)}>+{merged.length - MAX_CHIPS} more</button>{/if}
          </div>
        {/each}
      </div></div>
    </div>
  {:else}
    <div class="wk" class:settle bind:this={gridEl} style:--n={days.length} style:--hp="{HOUR_PX}px" style:--pan="{panX}px">
      <div class="wk-top">
        <div class="wk-gutter"></div>
        <div class="wk-days"><div class="wk-track">
          {#each shown as d (d)}
            <button class="wk-dh" class:alt={alt(d)} class:today={d === today} onclick={() => goDay(d)} disabled={view === '3day'}>
              <span class="wk-dow">{dow(d)}</span><span class="wk-dn">{dayNum(d)}</span>
            </button>
          {/each}
        </div></div>
      </div>
      <div class="wk-allday">
        <div class="wk-gutter"><span>all-day</span></div>
        <div class="wk-days"><div class="wk-track">
        {#each shown as d (d)}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="wk-ad" class:alt={alt(d)} class:over={drag?.kind === 'chip' && drag.moved && drag.over === d} data-date={d} onpointerdown={panDown} onclick={(e) => cellClick(e, d)}>
            {#each items.get(d)?.allDay ?? [] as it (it.key)}{@render chip(it)}{/each}
          </div>
        {/each}
        </div></div>
      </div>
      <div class="wk-scroll" bind:this={scrollEl}>
        <div class="wk-body" style:height="{24 * HOUR_PX}px">
          <div class="wk-gutter">
            {#each hours as h (h)}<span class="wk-hour" style:top="{h * HOUR_PX}px">{h ? formatTime(`${h}:00`) : ''}</span>{/each}
          </div>
          <div class="wk-days"><div class="wk-track">
          {#each shown as d (d)}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="wk-col" class:alt={alt(d)} class:today={d === today} data-date={d} onpointerdown={panDown} ondblclick={(e) => colDouble(e, d)}>
              {#each blocks.get(d) ?? [] as b (b.item.key)}
                {@const ev = b.item.event}
                <div class="wk-ev" class:active={b.active} class:short={b.end - b.start <= 30} role="button" tabindex="0" style:--c={colorOf(b.item)}
                  style:top="{(b.start / 60) * HOUR_PX}px" style:height="{Math.max(((b.end - b.start) / 60) * HOUR_PX - 2, 16)}px"
                  style:left="calc({(b.col / b.cols) * 100}% + 2px)" style:width="calc({100 / b.cols}% - 4px)"
                  title={tip(b.item)} onpointerdown={(e) => blockDown(e, ev, d, b.start, b.end - b.start)}
                  onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), (dialog = { eventId: ev.id, occurrence: d }))}>
                  <span class="wk-et">{ev.title}</span>
                  <span class="wk-etime">{formatTime(fromMinutes(b.start))} – {formatTime(fromMinutes(Math.min(b.end, 24 * 60 - 1)))}</span>
                  {#if ev.description}<span class="wk-edesc">{ev.description}</span>{/if}
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <span class="wk-grip" onpointerdown={(e) => resizeDown(e, ev, d, b.start, b.end)}></span>
                </div>
              {/each}
              {#if d === today}<div class="wk-now" style:top="{(nowMin / 60) * HOUR_PX}px"></div>{/if}
            </div>
          {/each}
          </div></div>
        </div>
      </div>
    </div>
  {/if}
  </div>
  {/key}
</section>

{#if drag?.kind === 'chip' && drag.moved}
  <div class="drag-ghost" style:left="{drag.x + 12}px" style:top="{drag.y + 12}px" aria-hidden="true">{labelOf(drag.item)}</div>
{/if}

{#if dialog}
  <div class="overlay" role="presentation" onmousedown={(e) => e.target === e.currentTarget && (dialog = null)}>
    <div class="cal-dialog">
      {#if 'eventId' in dialog}
        <EventEditor eventId={dialog.eventId} occurrence={dialog.occurrence} onclose={() => (dialog = null)} />
      {:else}
        <EventEditor chooseSubject date={dialog.date} time={dialog.time} endTime={dialog.endTime} onclose={() => (dialog = null)} />
      {/if}
    </div>
  </div>
{/if}
