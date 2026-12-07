<script lang="ts">
  import { minuteNow } from './minute.svelte';
  import { clock, dayLine, status, wait, type Block } from './dayline';
  import type { SubjectEvent, Task } from './model';

  /** Today as a line across the page (every subject together): the hours, each timed date as a part of it, the tasks due at a time as marks, and where now is. Names sit under the line, level with their date. */
  let { events, tasks = [], today, colorOf, nameOf, onopen }: { events: SubjectEvent[]; tasks?: Task[]; today: string; colorOf: (subjectId: string) => string; nameOf: (subjectId: string) => string; onopen: (subjectId: string) => void } = $props();

  const LABEL = 150, ROW = 34, LANE = 22;
  const minute = $derived(minuteNow());
  const seed = Math.random(); // (which closing line: chosen each time the page is shown)
  const line = $derived(dayLine(events, today, minute, tasks));
  const now = $derived(status(line.blocks, minute, seed));
  const hours = $derived(Array.from({ length: line.to - line.from + 1 }, (_, i) => line.from + i));
  let width = $state(800);
  const every = $derived(width / (line.to - line.from) < 30 ? 2 : 1); // thin the hour names out when they would touch
  const hour = (h: number) => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
  const x = (pct: number) => (pct / 100) * width;
  const color = (b: Block) => b.color ?? colorOf(b.subjectId);
  const nowX = $derived(line.now === null ? 0 : Math.min(Math.max(x(line.now), 44), width - 44));

  // each name starts at its date (kept inside the page) and goes on the first row where the one before it is not in the way
  type Label = { key: string; left: number; row: number; title: string; meta: string; color: string; past: boolean; subjectId: string | null; task: boolean };
  const labels = $derived.by(() => {
    const all = [
      ...line.blocks.filter((b) => b.id === now.now?.id || b.id === now.next?.id).map((b) => ({ at: b.start, key: b.key, x: x(b.left), title: b.title, meta: `${clock(b.start)}–${clock(b.end)}`, color: color(b), past: b.past, subjectId: b.subjectId, task: false })),
      ...line.marks.map((m) => ({ at: m.at, key: `t${m.id}`, x: x(m.pos), title: m.title, meta: `due ${clock(m.at)}`, color: m.subjectId ? colorOf(m.subjectId) : 'var(--muted)', past: m.past, subjectId: m.subjectId, task: true }))
    ].sort((a, b) => a.at - b.at);
    const ends = [0, 0, 0];
    return all.map((l): Label => {
      let row = ends.findIndex((e) => e <= l.x);
      if (row < 0) row = ends.indexOf(Math.min(...ends));
      const left = Math.min(Math.max(l.x, ends[row]), Math.max(0, width - LABEL));
      ends[row] = left + LABEL + 6;
      return { ...l, left, row };
    });
  });
  const lanes = $derived(Math.max(1, ...line.blocks.map((b) => Math.round(100 / b.height))));
  const rows = $derived(labels.length ? Math.max(...labels.map((l) => l.row)) + 1 : 0);
  const target = (id: string) => line.blocks.find((b) => b.id === id)?.subjectId ?? null;
</script>

<div class="hl">
  {#if now.done}
    <div class="dl-text quiet">{now.done}</div>
  {:else}
    {@const pick = (now.now ?? now.next)!}
    <button class="dl-text" onclick={() => { const s = target(pick.id); if (s) onopen(s); }} title="Open {pick.title}">
      {#if now.now}In <b>{now.now.title}</b>{#if now.next}, then {wait(now.next.in)} to <b>{now.next.title}</b>{:else}, then {now.after}{/if}
      {:else if now.next}{wait(now.next.in)} to <b>{now.next.title}</b>{/if}
    </button>
  {/if}
  <div class="hl-body" bind:clientWidth={width}>
    <div class="hl-nowrow">{#if line.now !== null}<span style:left="{nowX}px">Now · {clock(minute)}</span>{/if}</div>
    <div class="hl-hours">
      {#each hours as h, i (h)}{#if i % every === 0}<span style:left="{x((i / (hours.length - 1)) * 100)}px">{hour(h)}</span>{/if}{/each}
    </div>
    <div class="hl-track" style:height="{lanes * LANE}px" role="img" aria-label="Today's dates across the day">
      {#each line.blocks as b (b.key)}
        <button class="hl-block" class:past={b.past} title="{b.title}, {clock(b.start)}–{clock(b.end)}" aria-label={b.title} onclick={() => onopen(b.subjectId)}
          style:left="{b.left}%" style:width="{b.width}%" style:top="{b.top}%" style:height="{b.height}%" style:background={color(b)}>{#if x(b.width) >= 34}<span>{b.title}</span>{/if}</button>
      {/each}
      {#each line.marks as m (m.id)}
        <span class="hl-mark" class:past={m.past} style:left="{m.pos}%" style:--c={m.subjectId ? colorOf(m.subjectId) : 'var(--muted)'}></span>
      {/each}
      {#if line.now !== null}<span class="hl-now" style:left="{line.now}%"></span>{/if}
    </div>
    <div class="hl-labels" style:height="{rows * ROW}px">
      {#each labels as l (l.key)}
        <button class="hl-label" class:task={l.task} class:past={l.past} style:left="{l.left}px" style:top="{l.row * ROW}px" style:width="{LABEL}px" style:--c={l.color} onclick={() => l.subjectId && onopen(l.subjectId)}>
          <b>{l.title}</b><span>{l.meta}{l.subjectId && nameOf(l.subjectId) ? ` · ${nameOf(l.subjectId)}` : ''}</span>
        </button>
      {/each}
    </div>
  </div>
</div>
