<script lang="ts">
  import { flushSync, onMount, tick } from 'svelte';
  import { listen as onAppEvent } from '@tauri-apps/api/event';
  import { store, ymd } from './store.svelte';
  import { formatTime, type SubjectEvent } from './model';
  import { hasModifier, isTyping } from './keys';
  import EventEditor from './EventEditor.svelte';
  import CalPreview from './CalPreview.svelte';
  import QuickDate from './QuickDate.svelte';
  import Popover, { type Anchor } from './Popover.svelte';
  import { settingsSync } from './settingsSync.svelte';
  import {
    HOUR_PX, STEP_MIN, addDays, addMonths, fromMinutes, itemsByDay, layoutColumns, monthOf, monthStartFor, inkOn, monthAt, nearestMonthStart, parseKey, rangeTitle, snap, toMinutes, weekDays, weeksFrom,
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
  /** The month in the middle of the view; days of other months are darker. */
  let focus = $state(today.slice(0, 7));
  const refocus = () => { focus = cursor.slice(0, 7); };
  /** What the body is keyed on. Navigating moves both; panning moves only `cursor`, so dragging does not redraw or rescroll the grid. */
  let anchor = $state(today);
  /** The first day of the month grid. Navigating puts the grid on a month; dragging slides it by whole weeks. */
  let monthStart = $state(monthStartFor(today));
  /** Month view: how far the weeks are slid vertically, and how many extra weeks are drawn each side while that is going on. */
  let panY = 0;
  let extra = $state(0);
  const EXTRA_ROWS = 6;
  /** The view just arrived by a pinch: it is already shown by the copy fading away, so it does not animate in itself. */
  let arrived = $state(false);
  function navigate(c: string) { arrived = false; cursor = c; anchor = c; monthStart = monthStartFor(c); panX = 0; panY = 0; refocus(); }
  function paint() {
    for (const el of gridEl?.querySelectorAll<HTMLElement>('.wk-track') ?? []) el.style.transform = panX ? `translateX(${panX}px)` : '';
    const g = gridEl?.querySelector<HTMLElement>('.mo-grid');
    if (g) g.style.transform = panY ? `translateY(${panY}px)` : '';
  }
  /** The grid follows the pointer exactly (no easing) from here on; applied at once so the first move does not ease. */
  function hold(rows = 0) {
    if (settle || (rows && extra !== rows)) flushSync(() => { settle = false; if (rows) extra = rows; });
  }
  /** Lets go of the slide: with the transition on, `paint` after the class has been applied makes it ease out. */
  function easeOut() {
    requestAnimationFrame(() => requestAnimationFrame(() => { settle = true; panX = 0; panY = 0; void tick().then(paint); }));
  }
  let now = $state(new Date());
  /** Which way the last move went (1 = later), so the grid slides the right way; 0 = just fade. */
  let dir = $state(0);
  let dialog = $state<{ eventId: string; occurrence: string; anchor?: Anchor; proposed?: { date: string; time: string | null; endTime: string | null } } | { date: string; time: string | null; endTime: string | null; anchor?: Anchor } | null>(null);

  /** The highlight behind the active view button slides to it, and follows a pinch from one view's button to the other's. */
  let seg = $state<HTMLElement>();
  let rects = $state<{ x: number; w: number }[]>([]);
  let thumbPlaced = $state(false); // slides only once it has been put on the first button
  $effect(() => {
    view; // (the buttons are measured again whenever the view changes, in case their size did)
    if (!seg) return;
    void tick().then(() => {
      rects = [...(seg?.querySelectorAll<HTMLElement>('button') ?? [])].map((b) => ({ x: b.offsetLeft, w: b.offsetWidth }));
      requestAnimationFrame(() => (thumbPlaced = true));
    });
  });
  const thumb = $derived.by(() => {
    const at = VIEWS.findIndex(([v]) => v === view), to = ghost ? VIEWS.findIndex(([v]) => v === ghost) : at;
    const a = rects[at], t = rects[to] ?? a;
    return a ? { x: a.x + (t.x - a.x) * progress, w: a.w + (t.w - a.w) * progress } : { x: 0, w: 0 };
  });
  function setView(v: View) {
    arrived = false;
    dir = 0;
    view = v;
    anchor = cursor;
    monthStart = monthStartFor(cursor);
    refocus();
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* not remembered */ }
    settingsSync.changed();
  }
  settingsSync.register('calendarView', {
    get: () => view,
    apply: (v) => { view = asView(v); anchor = cursor; monthStart = monthStartFor(cursor); refocus(); }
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
  const monthName = (key: string) => parseKey(key).toLocaleDateString(undefined, { month: 'short' });

  // ---------- dragging ----------
  type Drag =
    | { kind: 'mpan'; y0: number; x0: number; start0: string; rowH: number; moved: boolean }
    | { kind: 'create'; date: string; anchor: number; to: number; moved: boolean }
    | { kind: 'pan'; x0: number; y0: number; top0: number; cursor0: string; colW: number; moved: boolean }
    | { kind: 'move'; ev: SubjectEvent; date: string; occ: string; start: number; len: number; offY: number; x0: number; y0: number; moved: boolean }
    | { kind: 'resize'; ev: SubjectEvent; date: string; start: number; end: number; moved: boolean }
    | { kind: 'chip'; item: CalItem; x: number; y: number; x0: number; y0: number; moved: boolean; over: string | null };
  let drag = $state<Drag | null>(null);
  let gridEl = $state<HTMLElement>();
  let scrollEl = $state<HTMLElement>();
  let justDragged = false;
  /**
   * How far the days (and, in the month, the weeks) are slid, in px, while panning. These are plain numbers written
   * straight onto the elements each frame (`paint`), not state: changing a CSS variable or state on every pointer move
   * made the whole grid restyle and the drag choppy.
   */
  let panX = 0;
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
    clearTimeout(holdTimer);
    cancelAnimationFrame(frame); frame = 0; lastMove = null;
    drag = null;
    document.body.classList.remove('cal-dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', endDrag);
    window.removeEventListener('keydown', onEsc);
  }
  const onEsc = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (drag?.kind === 'pan') { settle = true; panX = 0; void tick().then(paint); if (scrollEl) scrollEl.scrollTop = drag.top0; } // put the view back
    if (drag?.kind === 'mpan') { settle = true; panY = 0; void tick().then(paint); releaseRows(); }
    endDrag();
  };

  /** Pointer moves can come faster than the screen draws; only the newest one is acted on, once per frame. */
  let lastMove: PointerEvent | null = null;
  let frame = 0;
  function onMove(e: PointerEvent) {
    lastMove = e;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; const m = lastMove; lastMove = null; if (m) handleMove(m); });
  }
  function handleMove(e: PointerEvent) {
    const d = drag;
    if (!d) return;
    if (e.buttons === 0) return onUp(e);
    if (d.kind === 'create') {
      const c = colAt(e.clientX);
      if (!c || c.date !== d.date) return;
      d.to = Math.max(0, Math.min(24 * 60, snap(minutesAt(c.rect, e.clientY))));
      d.moved = d.moved || Math.abs(d.to - d.anchor) >= STEP_MIN;
    } else if (d.kind === 'pan') {
      // Grab the calendar: up and down scrolls the hours, left and right slides through the days.
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      if (!d.moved && createFrom && Math.abs(dy) > Math.abs(dx)) { startCreate(); return handleMove(e); }
      clearTimeout(holdTimer);
      d.moved = true;
      document.body.classList.add('cal-dragging');
      if (scrollEl) scrollEl.scrollTop = d.top0 - dy;
      hold();
      const max = days.length * d.colW; // as far as there are days drawn
      const px = Math.max(-max, Math.min(max, dx)); // stays exactly under the pointer
      trackFlick(px - panX);
      panX = px;
      paint();
    } else if (d.kind === 'mpan') {
      // Grab the month: it follows the pointer up and down, through as many weeks as are drawn.
      const dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(e.clientX - d.x0, dy) < 4) return;
      d.moved = true;
      document.body.classList.add('cal-dragging');
      hold(EXTRA_ROWS);
      const max = EXTRA_ROWS * d.rowH;
      const py = Math.max(-max, Math.min(max, dy));
      trackFlick(py - panY);
      panY = py;
      focus = monthAt(d.start0, -panY / d.rowH).slice(0, 7); // the month in the middle of the view
      paint();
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
    if (frame && lastMove) { cancelAnimationFrame(frame); frame = 0; const m = lastMove; lastMove = null; if (drag && m.buttons) handleMove(m); } // the last position counts
    const d = drag;
    if (!d) return endDrag();
    try {
      if (d.moved) { justDragged = true; setTimeout(() => (justDragged = false), 0); }
      if (d.kind === 'create') {
        let a = Math.min(d.anchor, d.to), b = Math.max(d.anchor, d.to);
        if (b - a < STEP_MIN * 2) { a = Math.min(d.anchor, 24 * 60 - 60); b = a + 60; } // just held and let go: an hour
        dialog = { date: d.date, time: fromMinutes(a), endTime: endOf(b), anchor: anchorFor(d.date, a, b) };
      } else if (d.kind === 'pan') {
        if (d.moved) {
          // Land on the nearest day: move the view by whole days and keep what is left over as a slide that eases out.
          fling(flickSpeed(), (px) => moveDays(px, d.colW), () => landX(d.colW, cursor));
        }
      } else if (d.kind === 'mpan') {
        if (d.moved) {
          // Land on the nearest month: the grid moves by whole weeks and the rest slides out.
          fling(flickSpeed(), (px) => moveMonth(px, d.rowH), () => landY(d.rowH, monthStart));
        }
      } else if (d.kind === 'move') {
        if (!d.moved) dialog = { eventId: d.ev.id, occurrence: d.occ, anchor: anchorFor(d.date, d.start, d.start + d.len) };
        else {
          const time = fromMinutes(d.start), endTime = d.ev.endTime ? endOf(d.start + d.len) : null;
          if (d.ev.repeat) dialog = { eventId: d.ev.id, occurrence: d.occ, anchor: anchorFor(d.date, d.start, d.start + d.len), proposed: { date: d.date, time, endTime } }; // asks which dates
          else patchEvent(d.ev.id, { date: d.date, time, endTime });
        }
      } else if (d.kind === 'resize') {
        if (d.moved) {
          const endTime = endOf(d.end);
          if (d.ev.repeat) dialog = { eventId: d.ev.id, occurrence: d.date, anchor: anchorFor(d.date, d.start, d.end), proposed: { date: d.date, time: d.ev.time, endTime } };
          else patchEvent(d.ev.id, { endTime });
        }
      } else if (d.moved) {
        if (d.over && d.over !== d.item.date) reschedule(d.item, d.over);
      }
    } finally {
      endDrag();
    }
  }

  /**
   * Momentum: the recent movement (in pixels, as the content moved) says how fast the fingers were going on letting go;
   * the view then keeps going at that speed, slowing down gradually, so a harder flick goes proportionally further.
   */
  let flicks: { t: number; d: number }[] = [];
  function trackFlick(d: number) {
    const t = performance.now();
    flicks.push({ t, d });
    while (flicks.length > 1 && t - flicks[0].t > 100) flicks.shift();
  }
  /** Pixels per millisecond just before letting go; 0 if the fingers had already stopped. */
  function flickSpeed(): number {
    const recent = flicks;
    flicks = [];
    const last = recent[recent.length - 1];
    if (!last || recent.length < 2 || performance.now() - last.t > 160) return 0;
    return recent.slice(1).reduce((sum, f) => sum + f.d, 0) / Math.max(40, last.t - recent[0].t);
  }
  let flingFrame = 0;
  const stopFling = () => { cancelAnimationFrame(flingFrame); flingFrame = 0; };
  /** Keeps moving by `move(pixels)` at `v` px/ms, slowing down, then calls `land` (which snaps to a day or month). */
  function fling(v: number, move: (px: number) => void, land: () => void) {
    stopFling();
    if (Math.abs(v) < 0.25) return land();
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(32, t - last);
      last = t;
      move(v * dt);
      v *= Math.exp(-dt / 220);
      if (Math.abs(v) < 0.05) { flingFrame = 0; land(); } else flingFrame = requestAnimationFrame(step);
    };
    flingFrame = requestAnimationFrame(step);
  }
  /** Moves the month grid by `px`, rebasing by whole weeks so it can go on without a limit. */
  function moveMonth(px: number, rowH: number) {
    hold(EXTRA_ROWS);
    panY = Math.max(-EXTRA_ROWS * rowH, Math.min(EXTRA_ROWS * rowH, panY + px));
    const whole = Math.trunc(panY / rowH);
    if (whole) { monthStart = addDays(monthStart, -whole * 7); cursor = monthOf(monthStart); refocus(); panY -= whole * rowH; }
    focus = monthAt(monthStart, -panY / rowH).slice(0, 7);
    paint();
  }
  function moveDays(px: number, colW: number) {
    hold();
    panX += px;
    const whole = Math.trunc(panX / colW);
    if (whole) { cursor = addDays(cursor, -whole); panX -= whole * colW; }
    paint();
  }
  /** Lands on the nearest day: the view moves by whole days from `base` and what is left over eases out. */
  function landX(colW: number, base: string) {
    const shift = Math.round(panX / colW);
    cursor = addDays(base, -shift);
    panX -= shift * colW;
    paint();
    easeOut();
  }
  /** Lands on the nearest month, likewise: its first week ends up at the top. */
  function landY(rowH: number, base: string) {
    monthStart = nearestMonthStart(base, -panY / rowH);
    const weeks = Math.round((parseKey(monthStart).getTime() - parseKey(base).getTime()) / (7 * 86_400_000));
    cursor = monthOf(monthStart);
    refocus();
    panY += weeks * rowH;
    paint();
    easeOut();
    releaseRows();
  }

  // ---------- two-finger scrolling ----------
  let wheelTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Sideways scrolling (or Shift + the wheel) slides through the days; up and down still scrolls the hours. In the month,
   * scrolling slides through the weeks. The view follows the fingers, then lands on a whole day or week when they stop.
   */
  function onWheel(e: WheelEvent) {
    if (e.ctrlKey) { e.preventDefault(); return; }
    if (drag || e.metaKey) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (view === 'month') {
      const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
      if (!d) return;
      e.preventDefault();
      const rowH = (gridEl?.querySelector<HTMLElement>('.mo-clip')?.getBoundingClientRect().height ?? 600) / 6;
      stopFling();
      trackFlick(-d);
      moveMonth(-d, rowH);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => fling(flickSpeed(), (px) => moveMonth(px, rowH), () => landY(rowH, monthStart)), 100);
      return;
    }
    const d = e.shiftKey && !dx ? dy : dx;
    if (!d || (!e.shiftKey && Math.abs(dx) <= Math.abs(dy))) return; // mostly vertical: the hours scroll as usual
    e.preventDefault();
    const colW = gridEl?.querySelector<HTMLElement>('.wk-col')?.getBoundingClientRect().width || 100;
    stopFling();
    trackFlick(-d);
    moveDays(-d, colW);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => fling(flickSpeed(), (px) => moveDays(px, colW), () => landX(colW, cursor)), 100);
  }
  /**
   * Pinching zooms like a map: the view grows under the fingers while the next one (month → week → 3 days, or back up)
   * grows out of it and takes over, so the two blend at the point being pinched. Letting go finishes the zoom if it went
   * far enough, or eases back.
   */
  const ZOOM: View[] = ['month', 'week', '3day'];
  /** How much bigger one view is than the next: pinching this far brings the other view to full size. */
  const STEP = 2;
  let pinchScale = $state(1);
  let fingers = $state(false);
  /** Where the pinch is, as a point on the calendar, so the zoom goes there. */
  let origin = $state('50% 50%');
  let stage = $state<HTMLElement>();
  /** The view being pinched towards; kept drawn for a moment after the fingers lift. */
  let ghost = $state<View | null>(null);
  let ghostTimer: ReturnType<typeof setTimeout> | undefined;
  let landed = $state(false);
  let pinchTimer: ReturnType<typeof setTimeout> | undefined;
  const pinchTarget = (scale: number) => ZOOM[Math.max(0, Math.min(ZOOM.length - 1, ZOOM.indexOf(view) + (scale > 1 ? 1 : -1)))];
  const zoomIn = $derived(pinchScale >= 1);
  /** The views one pinch step away, kept drawn ahead of time. */
  const neighbours = $derived(ZOOM.includes(view) ? ZOOM.filter((_, i) => Math.abs(i - ZOOM.indexOf(view)) === 1) : []);
  /** 0 when the pinch has not started, 1 when the other view is at full size. */
  const progress = $derived(pinchTarget(pinchScale) === view ? 0 : Math.min(1, Math.abs(Math.log(pinchScale)) / Math.log(STEP)));
  /** The other view blends in over the middle of the zoom. */
  const blend = $derived((() => { const t = Math.max(0, Math.min(1, (progress - 0.2) / 0.6)); return t * t * (3 - 2 * t); })());
  const ghostScale = $derived(landed ? 1 : zoomIn ? pinchScale / STEP : pinchScale * STEP);
  /** `phase`: 0 fingers down, 1 moving, 2 and 3 fingers up; `scale` is how far they have spread since the start; x and y where. */
  function pinch(scale: number, phase: number, x: number, y: number) {
    clearTimeout(pinchTimer);
    if (phase >= 2) { release(); return; }
    clearTimeout(ghostTimer);
    if (!fingers && stage) { const r = stage.getBoundingClientRect(); origin = `${Math.round(x - r.left)}px ${Math.round(y - r.top)}px`; }
    fingers = true;
    landed = false;
    goal = Math.max(1 / STEP, Math.min(STEP, scale));
    if (!glideFrame) glideFrame = requestAnimationFrame(glide);
    pinchTimer = setTimeout(release, 400); // in case the lift is never reported
  }
  /** The touchpad reports in uneven steps; the view eases towards where the fingers are once per frame, so it moves smoothly. */
  let goal = 1, glideFrame = 0;
  function glide() {
    glideFrame = 0;
    const d = goal - pinchScale;
    pinchScale = Math.abs(d) < 0.002 ? goal : pinchScale + d * 0.3;
    const t = pinchTarget(pinchScale);
    ghost = t !== view ? t : null;
    if (pinchScale !== goal) glideFrame = requestAnimationFrame(glide);
  }
  function release() {
    if (!fingers) return; // already let go
    cancelAnimationFrame(glideFrame); glideFrame = 0;
    pinchScale = goal;
    fingers = false;
    const next = pinchTarget(pinchScale);
    if (progress < 0.4 || next === view) { pinchScale = 1; ghostTimer = setTimeout(() => (ghost = null), 350); return; }
    pinchScale = zoomIn ? STEP : 1 / STEP; // finishes the zoom (it eases there)
    ghostTimer = setTimeout(() => {
      landed = true; // the real view takes over under the copy, which fades away
      setView(next);
      arrived = true;
      pinchScale = 1;
      ghostTimer = setTimeout(() => { ghost = null; landed = false; }, 350);
    }, 320);
  }
  onMount(() => {
    const off = onAppEvent<[number, number, number, number]>('pinch', (e) => pinch(...e.payload)).catch(() => null); // (no app around it in a plain browser)
    return () => void off.then((f) => f?.());
  });
  /** Svelte listens for wheel events passively; this one has to be able to stop the page from scrolling sideways. */
  function wheelPan(node: HTMLElement) {
    node.addEventListener('wheel', onWheel, { passive: false });
    return { destroy: () => node.removeEventListener('wheel', onWheel) };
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
      if (it.event.repeat) dialog = { eventId: it.event.id, occurrence: it.date, anchor: cellAnchor(date), proposed: { date, time: it.event.time, endTime: it.event.endTime ?? null } };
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

  function activate(item: CalItem, at?: Anchor) {
    if (item.kind === 'event') dialog = { eventId: item.event.id, occurrence: item.date, anchor: at };
    else onopen?.(item.task.id);
  }
  function chipClick(e: MouseEvent, item: CalItem) {
    e.stopPropagation();
    if (!justDragged) activate(item, rectAnchor(e.currentTarget as HTMLElement)); // the click that ends a drag must not also open the item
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
    createFrom = null;
    const col = gridEl?.querySelector<HTMLElement>('.wk-col');
    stopFling();
    drag = { kind: 'pan', x0: e.clientX, y0: e.clientY, top0: scrollEl?.scrollTop ?? 0, cursor0: cursor, colW: col?.getBoundingClientRect().width || 100, moved: false };
    e.preventDefault();
    listen();
  }
  /** How long a press on a day has to be held, without moving, before dragging stretches a new date instead of panning. */
  const HOLD_MS = 260;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Dragging up or down on an empty part of a day stretches out a new date from where it was pressed, to the length wanted;
   * dragging sideways pans through the days (and so does a drag that starts after holding still, the other way round).
   */
  function colDown(e: PointerEvent, date: string) {
    panDown(e);
    if (drag?.kind !== 'pan') return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(), y = e.clientY;
    createFrom = { date, rect, y };
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { if (drag?.kind === 'pan' && !drag.moved) startCreate(); }, HOLD_MS);
  }
  /** The day pressed in the time grid, in case the press turns into stretching out a date. */
  let createFrom: { date: string; rect: DOMRect; y: number } | null = null;
  function startCreate() {
    if (!createFrom) return;
    const { date, rect, y } = createFrom;
    const m = Math.max(0, Math.min(24 * 60 - STEP_MIN, Math.floor(minutesAt(rect, y) / STEP_MIN) * STEP_MIN));
    clearTimeout(holdTimer);
    drag = { kind: 'create', date, anchor: m, to: m + STEP_MIN, moved: false };
    document.body.classList.add('cal-dragging');
  }
  /** Left-drag on an empty part of a day in the month grabs the month and slides it by weeks. */
  function monthPanDown(e: PointerEvent) {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    const clip = gridEl?.querySelector<HTMLElement>('.mo-clip');
    stopFling();
    drag = { kind: 'mpan', x0: e.clientX, y0: e.clientY, start0: monthStart, rowH: (clip?.getBoundingClientRect().height ?? 600) / 6, moved: false };
    e.preventDefault();
    listen();
  }
  /** Once the slide has settled, the extra weeks are no longer drawn. */
  function releaseRows() { setTimeout(() => { if (!drag) extra = 0; }, 700); }
  const rectAnchor = (el: HTMLElement): Anchor => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  /** A day cell of the month grid. */
  const cellAnchor = (date: string): Anchor | undefined => { const c = gridEl?.querySelector<HTMLElement>(`.mcell[data-date="${date}"]`); return c ? rectAnchor(c) : undefined; };
  /** Where a stretch of a day's time sits on screen (for the small window to go under). */
  function anchorFor(date: string, a: number, b: number): Anchor | undefined {
    const r = gridEl?.querySelector<HTMLElement>(`.wk-col[data-date="${date}"]`)?.getBoundingClientRect();
    return r ? { left: r.left, right: r.right, top: r.top + (a / 60) * HOUR_PX, bottom: r.top + (b / 60) * HOUR_PX } : undefined;
  }
  function colDouble(e: MouseEvent, date: string) {
    if (e.target !== e.currentTarget) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const a = Math.max(0, Math.min(24 * 60 - 60, Math.floor(minutesAt(r, e.clientY) / STEP_MIN) * STEP_MIN));
    dialog = { date, time: fromMinutes(a), endTime: endOf(a + 60), anchor: anchorFor(date, a, a + 60) };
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

  /** The stretch being dragged out, which stays drawn while the small window for it is open. */
  const createGhost = $derived(
    drag?.kind === 'create' ? { date: drag.date, a: Math.min(drag.anchor, drag.to), b: Math.max(drag.anchor, drag.to) }
    : dialog && !('eventId' in dialog) && dialog.anchor && dialog.time ? { date: dialog.date, a: toMinutes(dialog.time), b: dialog.endTime ? toMinutes(dialog.endTime) : toMinutes(dialog.time) + 60 } : null);
  const nowMin = $derived(now.getHours() * 60 + now.getMinutes());
  const hours = Array.from({ length: 24 }, (_, h) => h);

  onMount(() => {
    const id = setInterval(() => (now = new Date()), 30_000);
    return () => { clearInterval(id); clearTimeout(wheelTimer); endDrag(); };
  });
  $effect(() => {
    view; anchor; // scroll the time grid to the working day (or to now) whenever it appears
    void tick().then(() => {
      if (!scrollEl) return;
      const target = days.includes(today) ? Math.max(0, nowMin - 90) : 7 * 60;
      scrollEl.scrollTop = (target / 60) * HOUR_PX;
    });
  });

  let addBtn = $state<HTMLElement>();
  /** Where the small window goes when nothing on screen was pointed at: the upper middle. */
  const middle = (): Anchor => ({ left: innerWidth / 2 - 170, right: innerWidth / 2 + 170, top: innerHeight / 4, bottom: innerHeight / 4 });
  function newDate() { dialog = { date: view === 'month' ? (cursorMonth === today.slice(0, 7) ? today : cursor) : cursor, time: null, endTime: null, anchor: addBtn ? rectAnchor(addBtn) : undefined }; }
  function cellClick(e: MouseEvent, date: string) {
    if (justDragged || (e.target as HTMLElement).closest('.chip, .mday, .more')) return;
    dialog = { date, time: null, endTime: null, anchor: rectAnchor(e.currentTarget as HTMLElement) };
  }
  /** Opens a day from the month grid: three days starting there. */
  const goDay = (date: string) => { navigate(date); setView('3day'); };
  function go(n: number) { dir = n; navigate(step(n)); }
  function goToday() { dir = today === cursor ? 0 : today > cursor ? 1 : -1; navigate(today); }
  /** How many chips a month cell can hold at its current height (the day number takes the first line). */
  let monthRowH = $state(110);
  const maxChips = $derived(Math.max(2, Math.floor((monthRowH - 30) / 21)));
  $effect(() => {
    const clip = view === 'month' ? gridEl?.querySelector<HTMLElement>('.mo-clip') : null;
    if (!clip) return;
    const measure = () => { monthRowH = clip.getBoundingClientRect().height / 6; };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(clip);
    return () => ro.disconnect();
  });
  const weekend = (key: string) => { const g = parseKey(key).getDay(); return g === 0 || g === 6; };
  const tip = (it: CalItem) => `${labelOf(it)}${it.kind === 'event' && it.event.time ? ` · ${formatTime(it.event.time)}` : ''}${it.kind === 'event' && it.event.description ? `\n${it.event.description}` : ''}`;
</script>

{#snippet chip(it: CalItem)}
  <button class="chip {it.kind}" class:completing={completing.includes(it.key)} class:ghosted={drag?.kind === 'chip' && drag.moved && drag.item.key === it.key} style:--c={colorOf(it)} style:--ink={it.kind === 'event' ? inkOn(colorOf(it)) : null} title={tip(it)}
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
    <div class="seg" role="tablist" aria-label="View" bind:this={seg}>
      <span class="seg-thumb" style:left="{thumb.x}px" style:width="{thumb.w}px" class:shown={thumb.w > 0} class:ready={thumbPlaced && !fingers}></span>
      {#each VIEWS as [v, label] (v)}
        <button role="tab" class:on={view === v} aria-selected={view === v} onclick={() => setView(v)}>{label}</button>
      {/each}
    </div>
    <button class="primary addbtn" bind:this={addBtn} onclick={newDate}>＋ Date</button>
  </header>

  <div class="fc-stage" bind:this={stage}>
  {#key `${view}:${anchor}`}
  <div class="fc-body" class:fwd={dir > 0} class:back={dir < 0} class:pinching={fingers} class:arrived style:transform-origin={origin} style:opacity={progress ? 1 - blend : null} style:transform={progress ? `scale(${pinchScale})` : null}>
  {#if view === 'month'}
    <div class="mo" class:settle bind:this={gridEl} use:wheelPan>
      <div class="mo-dow">{#each days.slice(0, 7) as d (d)}<span>{dow(d)}</span>{/each}</div>
      <div class="mo-clip"><div class="mo-grid" style:--rows={6 + 2 * extra} style:--x={extra}>
        {#each shown as d (d)}
          {@const day = items.get(d)}
          {@const room = (day ? day.allDay.length + day.timed.length : 0) > maxChips ? maxChips - 1 : (day ? day.allDay.length + day.timed.length : 0)}
          {@const merged = day ? [...day.allDay.filter((i) => i.kind === 'event'), ...day.timed, ...day.allDay.filter((i) => i.kind !== 'event')] : []}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="mcell" class:alt={parseKey(d).getDay() % 2 === 1} class:weekend={weekend(d)} class:out={d.slice(0, 7) !== focus} class:today={d === today} class:over={drag?.kind === 'chip' && drag.moved && drag.over === d}
            data-date={d} onpointerdown={monthPanDown} onclick={(e) => cellClick(e, d)}>
            <button class="mday" class:first={dayNum(d) === 1} onclick={() => goDay(d)} title="Open this day">{dayNum(d) === 1 ? `${monthName(d)} 1` : dayNum(d)}</button>
            {#each merged.slice(0, room) as it (it.key)}{@render chip(it)}{/each}
            {#if merged.length > room}<button class="more" onclick={() => goDay(d)}>+{merged.length - room} more</button>{/if}
          </div>
        {/each}
      </div></div>
    </div>
  {:else}
    <div class="wk" class:settle bind:this={gridEl} use:wheelPan style:--n={days.length} style:--hp="{HOUR_PX}px">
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
            <div class="wk-col" class:alt={alt(d)} class:today={d === today} data-date={d} onpointerdown={(e) => colDown(e, d)} ondblclick={(e) => colDouble(e, d)}>
              {#each blocks.get(d) ?? [] as b (b.item.key)}
                {@const ev = b.item.event}
                <div class="wk-ev" class:active={b.active} class:short={b.end - b.start <= 30} role="button" tabindex="0" style:--c={colorOf(b.item)}
                  style:top="{(b.start / 60) * HOUR_PX}px" style:height="{Math.max(((b.end - b.start) / 60) * HOUR_PX - 2, 16)}px"
                  style:left="calc({(b.col / b.cols) * 100}% + 2px)" style:width="calc({100 / b.cols}% - 4px)"
                  title={tip(b.item)} onpointerdown={(e) => blockDown(e, ev, d, b.start, b.end - b.start)}
                  onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), (dialog = { eventId: ev.id, occurrence: d, anchor: rectAnchor(e.currentTarget) }))}>
                  <span class="wk-et">{ev.title}</span>
                  <span class="wk-etime">{formatTime(fromMinutes(b.start))} – {formatTime(fromMinutes(Math.min(b.end, 24 * 60 - 1)))}</span>
                  {#if ev.description}<span class="wk-edesc">{ev.description}</span>{/if}
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <span class="wk-grip" onpointerdown={(e) => resizeDown(e, ev, d, b.start, b.end)}></span>
                </div>
              {/each}
              {#if createGhost && createGhost.date === d}
                <div class="wk-ev ghost" style:top="{(createGhost.a / 60) * HOUR_PX}px" style:height="{Math.max(((createGhost.b - createGhost.a) / 60) * HOUR_PX, 14)}px" style:left="2px" style:right="2px">
                  <span class="wk-etime">{formatTime(fromMinutes(createGhost.a))} – {formatTime(fromMinutes(Math.min(createGhost.b, 24 * 60 - 1)))}</span>
                </div>
              {/if}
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
  <!-- The neighbouring views are kept drawn (invisible) so a pinch has nothing to build when it starts. -->
  {#each neighbours as v (v)}
    {@const shown = ghost === v}
    <div class="fc-ghost" class:pinching={fingers} style:transform-origin={origin} style:opacity={shown ? (landed ? 0 : blend) : 0} style:transform={shown ? `scale(${ghostScale})` : 'none'}><CalPreview view={v} {cursor} {today} chips={maxChips} /></div>
  {/each}
  </div>
</section>

{#if drag?.kind === 'chip' && drag.moved}
  <div class="drag-ghost" style:left="{drag.x + 12}px" style:top="{drag.y + 12}px" aria-hidden="true">{labelOf(drag.item)}</div>
{/if}

{#if dialog && !('eventId' in dialog)}
  <QuickDate date={dialog.date} time={dialog.time} endTime={dialog.endTime} anchor={dialog.anchor ?? middle()} onclose={() => (dialog = null)} />
{:else if dialog}
  <Popover anchor={dialog.anchor ?? middle()} width={340} label="Edit date" onclose={() => (dialog = null)}>
    <EventEditor eventId={dialog.eventId} occurrence={dialog.occurrence} proposed={dialog.proposed ?? null} onclose={() => (dialog = null)} />
  </Popover>
{/if}
