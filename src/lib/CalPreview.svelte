<script lang="ts">
  import { store } from './store.svelte';
  import { HOUR_PX, addDays, inkOn, itemsByDay, layoutColumns, fromMinutes, monthStartFor, parseKey, weekDays, weeksFrom, type CalItem } from './calendar';
  import { formatTime } from './model';

  /** A look-alike of another calendar view, drawn while a pinch is deciding between them. It cannot be clicked. */
  let { view, cursor, today, chips = 3 }: { view: 'month' | 'week' | '3day'; cursor: string; today: string; /** how many chips a month cell holds */ chips?: number } = $props();
  const time = (t: string) => formatTime(t).replace(/\s?(AM|PM)$/i, (m) => m.trim().toLowerCase()[0]);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  const days = $derived(view === 'month' ? weeksFrom(monthStartFor(cursor), 6) : view === 'week' ? weekDays(cursor) : [cursor, addDays(cursor, 1), addDays(cursor, 2)]);
  /** The time-grid views draw a screenful either side, like the real ones, so the columns line up. */
  const shown = $derived(view === 'month' ? days : Array.from({ length: days.length * 3 }, (_, i) => addDays(days[0], i - days.length)));
  const items = $derived(itemsByDay(store.tasks, store.events, shown[0], shown[shown.length - 1]));
  const colorOf = (it: CalItem) => (it.kind === 'event' && it.event.color) || (store.subject(it.kind === 'event' ? it.event.subjectId : it.task.subjectId)?.color ?? 'var(--accent)');
  const labelOf = (it: CalItem) => (it.kind === 'event' ? it.event.title : it.kind === 'task' ? it.task.title : it.step.title);
  /** The month a month grid is about: the one in its middle. */
  const focus = $derived(addDays(days[0], 24).slice(0, 7));
  const dow = (key: string) => parseKey(key).toLocaleDateString(undefined, { weekday: 'short' });
  const dayNum = (key: string) => parseKey(key).getDate();
  const monthName = (key: string) => parseKey(key).toLocaleDateString(undefined, { month: 'short' });
  const weekend = (key: string) => { const g = parseKey(key).getDay(); return g === 0 || g === 6; };
  const alt = (key: string) => Math.round(parseKey(key).getTime() / 86_400_000) % 2 === 0;
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const merged = (d: string) => { const day = items.get(d); return day ? [...day.allDay.filter((i) => i.kind === 'event'), ...day.timed, ...day.allDay.filter((i) => i.kind !== 'event')] : []; };

  /** The working day (or the hours around now) is what the real grid scrolls to. */
  let scrollEl = $state<HTMLElement>();
  $effect(() => {
    if (!scrollEl) return;
    const n = new Date();
    const target = days.includes(today) ? Math.max(0, n.getHours() * 60 + n.getMinutes() - 90) : 7 * 60;
    scrollEl.scrollTop = (target / 60) * HOUR_PX;
  });
  const blocks = (d: string) => {
    const timed = (items.get(d)?.timed ?? []).filter((i): i is Extract<CalItem, { kind: 'event' }> => i.kind === 'event' && !!i.span);
    const lay = layoutColumns(timed.map((i) => ({ id: i.key, start: i.span!.start, end: i.span!.end })));
    return timed.map((i) => ({ i, ...(lay.get(i.key) ?? { col: 0, cols: 1 }) }));
  };
</script>

<div class="cal-preview" aria-hidden="true">
{#if view === 'month'}
  <div class="mo">
    <div class="mo-dow">{#each days.slice(0, 7) as d (d)}<span>{dow(d)}</span>{/each}</div>
    <div class="mo-clip"><div class="mo-grid" style:--rows={6} style:--x={0}>
      {#each days as d (d)}
        {@const all = merged(d)}
        {@const room = all.length > chips ? chips - 1 : all.length}
        <div class="mcell" class:alt={parseKey(d).getDay() % 2 === 1} class:weekend={weekend(d)} class:out={d.slice(0, 7) !== focus} class:today={d === today}>
          <span class="mday" class:first={dayNum(d) === 1}>{dayNum(d) === 1 ? `${monthName(d)} 1` : dayNum(d)}</span>
          {#each all.slice(0, room) as it (it.key)}
            <span class="chip {it.kind}" style:--c={colorOf(it)} style:--ink={it.kind === 'event' ? inkOn(colorOf(it)) : null}>
              {#if it.kind === 'event'}<span class="cdot"></span>{#if it.event.time}<span class="ctime">{time(it.event.time)}</span>{/if}{:else}<span class="cbox"></span>{/if}
              <span class="ctext">{labelOf(it)}</span>
            </span>
          {/each}
          {#if all.length > room}<span class="more">+{all.length - room} more</span>{/if}
        </div>
      {/each}
    </div></div>
  </div>
{:else}
  <div class="wk" style:--n={days.length} style:--hp="{HOUR_PX}px">
    <div class="wk-top">
      <div class="wk-gutter"></div>
      <div class="wk-days"><div class="wk-track">
        {#each shown as d (d)}
          <div class="wk-dh" class:alt={alt(d)} class:today={d === today}><span class="wk-dow">{dow(d)}</span><span class="wk-dn">{dayNum(d)}</span></div>
        {/each}
      </div></div>
    </div>
    <div class="wk-allday">
      <div class="wk-gutter"><span>all-day</span></div>
      <div class="wk-days"><div class="wk-track">
        {#each shown as d (d)}
          <div class="wk-ad" class:alt={alt(d)}>
            {#each items.get(d)?.allDay ?? [] as it (it.key)}
              <span class="chip {it.kind}" style:--c={colorOf(it)} style:--ink={it.kind === 'event' ? inkOn(colorOf(it)) : null}>
                {#if it.kind === 'event'}<span class="cdot"></span>{:else}<span class="cbox"></span>{/if}<span class="ctext">{labelOf(it)}</span>
              </span>
            {/each}
          </div>
        {/each}
      </div></div>
    </div>
    <div class="wk-scroll" bind:this={scrollEl}>
      <div class="wk-body" style:height="{24 * HOUR_PX}px">
        <div class="wk-gutter">{#each hours as h (h)}<span class="wk-hour" style:top="{h * HOUR_PX}px">{h ? formatTime(`${h}:00`) : ''}</span>{/each}</div>
        <div class="wk-days"><div class="wk-track">
          {#each shown as d (d)}
            <div class="wk-col" class:alt={alt(d)} class:today={d === today}>
              {#each blocks(d) as b (b.i.key)}
                <div class="wk-ev" class:short={b.i.span!.end - b.i.span!.start <= 30} style:--c={colorOf(b.i)} style:top="{(b.i.span!.start / 60) * HOUR_PX}px" style:height="{Math.max(((b.i.span!.end - b.i.span!.start) / 60) * HOUR_PX - 2, 16)}px"
                  style:left="calc({(b.col / b.cols) * 100}% + 2px)" style:width="calc({100 / b.cols}% - 4px)"><span class="wk-et">{b.i.event.title}</span>
                  <span class="wk-etime">{formatTime(fromMinutes(b.i.span!.start))} – {formatTime(fromMinutes(Math.min(b.i.span!.end, 24 * 60 - 1)))}</span>
                  {#if b.i.event.description}<span class="wk-edesc">{b.i.event.description}</span>{/if}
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
