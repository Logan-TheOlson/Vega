<script lang="ts">
  import { minuteNow } from './minute.svelte';
  import { clock, dayLine, status, wait, type Block } from './dayline';
  import { labelRow } from './labelrow';
  import type { SubjectEvent, Task } from './model';

  /** Today as a line across the page (every subject together): the hours, each timed date as a part of it, the tasks due at a time as marks, and where now is. Names sit under the line, level with their date. */
  let { events, tasks = [], today, colorOf, nameOf, onopen }: { events: SubjectEvent[]; tasks?: Task[]; today: string; colorOf: (subjectId: string) => string; nameOf: (subjectId: string) => string; onopen: (subjectId: string) => void } = $props();

  const ROW = 34;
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

  // one row of names under the line (see labelrow.ts); what does not fit is counted as "+N" on the nearest name and listed in a dropdown
  type Item = { key: string; x: number; rank: number; title: string; meta: string; color: string; past: boolean; subjectId: string | null; task: boolean };
  const items = $derived.by((): Item[] => {
    const rank = (past: boolean, id: string) => (id === now.now?.id || id === now.next?.id ? 0 : past ? 3 : 1);
    const meta = (id: string | null, text: string) => `${text}${id && nameOf(id) ? ` · ${nameOf(id)}` : ''}`;
    return [
      ...line.blocks.map((b) => ({ key: b.key, x: x(b.left), rank: rank(b.past, b.id), title: b.title, meta: meta(b.subjectId, `${clock(b.start)}–${clock(b.end)}`), color: color(b), past: b.past, subjectId: b.subjectId, task: false })),
      ...line.marks.map((m) => ({ key: `t${m.id}`, x: x(m.pos), rank: m.past ? 3 : 1, title: m.title, meta: meta(m.subjectId, `due ${clock(m.at)}`), color: m.subjectId ? colorOf(m.subjectId) : 'var(--muted)', past: m.past, subjectId: m.subjectId, task: true }))
    ];
  });
  const labels = $derived(labelRow(items, width));
  let openKey = $state<string | null>(null);
  const target = (id: string) => line.blocks.find((b) => b.id === id)?.subjectId ?? null;
</script>

<svelte:window onclick={() => (openKey = null)} onkeydown={(e) => e.key === 'Escape' && (openKey = null)} />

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
    <div class="hl-track" role="img" aria-label="Today's dates across the day">
      {#each line.blocks as b (b.key)}
        <button class="hl-block" class:past={b.past} title="{b.title}, {clock(b.start)}–{clock(b.end)}" aria-label={b.title} onclick={() => onopen(b.subjectId)}
          style:left="{b.left}%" style:width="{b.width}%" style:top="{b.top}%" style:height="{b.height}%" style:background={color(b)}></button>
      {/each}
      {#each line.marks as m (m.id)}
        <span class="hl-mark" class:past={m.past} style:left="{m.pos}%" style:--c={m.subjectId ? colorOf(m.subjectId) : 'var(--muted)'}></span>
      {/each}
      {#if line.now !== null}<span class="hl-now" style:left="{line.now}%"></span>{/if}
    </div>
    <div class="hl-labels" style:height="{labels.length ? ROW : 0}px">
      {#each labels as l (l.item.key)}
        {@const it = l.item}
        <div class="hl-label" class:task={it.task} class:past={it.past} style:left="{l.left}px" style:width="{l.w}px" style:--c={it.color}>
          <button class="hl-name" onclick={() => it.subjectId && onopen(it.subjectId)}><b>{it.title}</b><span>{it.meta}</span></button>
          {#if l.more.length}
            <button class="hl-more" aria-expanded={openKey === it.key} aria-label="{l.more.length} more" onclick={(e) => { e.stopPropagation(); openKey = openKey === it.key ? null : it.key; }}>+{l.more.length}</button>
          {/if}
          {#if openKey === it.key}
            <ul class="hl-pop" class:flip={l.left + 230 > width} role="menu">
              {#each [it, ...l.more].sort((a, b) => a.x - b.x) as m (m.key)}
                <li><button role="menuitem" class:past={m.past} style:--c={m.color} onclick={() => { openKey = null; m.subjectId && onopen(m.subjectId); }}><i></i><b>{m.title}</b><span>{m.meta}</span></button></li>
              {/each}
            </ul>
          {/if}
        </div>
      {/each}
    </div>
  </div>
</div>
