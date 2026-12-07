<script lang="ts">
  import { minuteNow } from './minute.svelte';
  import { clock, dayLine } from './dayline';
  import type { SubjectEvent } from './model';

  /** Today as a vertical line of hours, with each timed date as a block on it (all subjects together) and a mark for now. */
  let { events, today, colorOf, nameOf, onopen, px = 26 }: { events: SubjectEvent[]; today: string; colorOf: (subjectId: string) => string; nameOf: (subjectId: string) => string; onopen: (subjectId: string) => void; px?: number } = $props();

  const minute = $derived(minuteNow());
  const line = $derived(dayLine(events, today, minute));
  const hours = $derived(Array.from({ length: line.to - line.from + 1 }, (_, i) => line.from + i));
  const hour = (h: number) => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
  const height = $derived((line.to - line.from) * px);
  // dayLine lays a day out along a horizontal line; here it runs down, and its lanes run across
  const top = (pct: number) => (pct / 100) * height;
</script>

<div class="rail" style:height="{height + 16}px">
  <div class="rail-body" style:height="{height}px">
    {#each hours as h, i (h)}
      <div class="rail-hour" style:top="{i * px}px"><span>{hour(h)}</span></div>
    {/each}
    <div class="rail-track">
      {#each line.blocks as b (b.key)}
        <button class="rail-block" class:past={b.past} title="{b.title}, {clock(b.start)}–{clock(b.end)}" onclick={() => onopen(b.subjectId)}
          style:top="{top(b.left)}px" style:height="{Math.max(14, top(b.width))}px" style:left="{b.top}%" style:width="{b.height}%"
          style:--c={b.color ?? colorOf(b.subjectId)}>
          <b>{b.title}</b>{#if top(b.width) > 30}<span>{clock(b.start)}–{clock(b.end)}{#if top(b.width) > 44 && nameOf(b.subjectId)} · {nameOf(b.subjectId)}{/if}</span>{/if}
        </button>
      {/each}
      {#if line.now !== null}<span class="rail-now" style:top="{top(line.now)}px"></span>{/if}
    </div>
  </div>
</div>
