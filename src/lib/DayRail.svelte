<script lang="ts">
  import { minuteNow } from './minute.svelte';
  import { clock, dayLine, status, wait, type Block } from './dayline';
  import type { SubjectEvent } from './model';

  /** Today as a line running down the page (the subject page's day line, turned upright, for every subject together): the hours, each timed date as a part of it with its name beside it, and where now is. */
  let { events, today, colorOf, nameOf, onopen, px = 40 }: { events: SubjectEvent[]; today: string; colorOf: (subjectId: string) => string; nameOf: (subjectId: string) => string; onopen: (subjectId: string) => void; px?: number } = $props();

  const minute = $derived(minuteNow());
  const seed = Math.random(); // (which closing line: chosen each time the page is shown)
  const line = $derived(dayLine(events, today, minute));
  const now = $derived(status(line.blocks, minute, seed));
  const hours = $derived(Array.from({ length: line.to - line.from + 1 }, (_, i) => line.from + i));
  const hour = (h: number) => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
  const height = $derived((line.to - line.from) * px);
  const y = (pct: number) => (pct / 100) * height;
  const color = (b: Block) => b.color ?? colorOf(b.subjectId);
  // each name sits level with its date, moved down when the one above it is in the way
  const labels = $derived.by(() => {
    let free = 0;
    return line.blocks.toSorted((a, b) => a.start - b.start).map((b) => { const top = Math.max(y(b.left), free); free = top + 34; return { b, top }; });
  });
  const target = (id: string) => line.blocks.find((b) => b.id === id)?.subjectId ?? null;
</script>

<div class="vl">
  {#if now.done}
    <div class="dl-text quiet">{now.done}</div>
  {:else}
    {@const pick = (now.now ?? now.next)!}
    <button class="dl-text" onclick={() => { const s = target(pick.id); if (s) onopen(s); }} title="Open {pick.title}">
      {#if now.now}In <b>{now.now.title}</b>{#if now.next}, then {wait(now.next.in)} to <b>{now.next.title}</b>{:else}, then {now.after}{/if}
      {:else if now.next}{wait(now.next.in)} to <b>{now.next.title}</b>{/if}
    </button>
  {/if}
  <div class="vl-body" style:height="{height}px">
    {#each hours as h, i (h)}<span class="vl-hour" style:top="{i * px}px">{hour(h)}</span>{/each}
    <div class="vl-track" role="img" aria-label="Today's dates down the day">
      {#each line.blocks as b (b.key)}
        <button class="vl-block" class:past={b.past} title="{b.title}, {clock(b.start)}–{clock(b.end)}" aria-label={b.title} onclick={() => onopen(b.subjectId)}
          style:top="{y(b.left)}px" style:height="{Math.max(4, y(b.width))}px" style:left="{b.top}%" style:width="{b.height}%" style:background={color(b)}></button>
      {/each}
      {#if line.now !== null}<span class="vl-now" style:top="{y(line.now)}px"></span>{/if}
    </div>
    {#each labels as { b, top } (b.key)}
      <button class="vl-label" class:past={b.past} style:top="{top}px" style:--c={color(b)} onclick={() => onopen(b.subjectId)}>
        <b>{b.title}</b><span>{clock(b.start)}–{clock(b.end)}{nameOf(b.subjectId) ? ` · ${nameOf(b.subjectId)}` : ''}</span>
      </button>
    {/each}
  </div>
</div>
