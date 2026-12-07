<script lang="ts">
  import { onMount } from 'svelte';
  import { clock, dayLine, status, wait } from './dayline';
  import type { SubjectEvent } from './model';

  /** A subject's day as a line, with what it is doing under it. */
  let { events, color, today, onopen }: { events: SubjectEvent[]; color: string; today: string; onopen: (eventId: string) => void } = $props();

  let minute = $state(new Date().getHours() * 60 + new Date().getMinutes());
  onMount(() => { const t = setInterval(() => { const d = new Date(); minute = d.getHours() * 60 + d.getMinutes(); }, 30_000); return () => clearInterval(t); });

  const line = $derived(dayLine(events, today, minute));
  const seed = Math.random(); // (which closing line: chosen each time the page is shown, and kept while it is)
  const now = $derived(status(line.blocks, minute, seed));
  const hour = (h: number) => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
</script>

{#if events.length}
  <div class="dl">
    <div class="dl-row">
      <span>{hour(line.from)}</span>
      <div class="dl-bar" role="img" aria-label="Today's dates along the day">
        {#each line.blocks as b (b.key)}
          <button class="dl-block" class:past={b.past} title="{b.title}, {clock(b.start)}–{clock(b.end)}" aria-label={b.title} onclick={() => onopen(b.id)}
            style:left="{b.left}%" style:width="{b.width}%" style:top="{b.top}%" style:height="{b.height}%" style:background={b.color ?? color}></button>
        {/each}
        {#if line.now !== null}<span class="dl-now" style:left="{line.now}%"></span>{/if}
      </div>
      <span>{hour(line.to)}</span>
    </div>
    {#if now.done}
      <div class="dl-text quiet">{now.done}</div>
    {:else}
      <button class="dl-text" onclick={() => onopen((now.now ?? now.next)!.id)} title="Open {(now.now ?? now.next)!.title}">
        {#if now.now}In <b>{now.now.title}</b>{#if now.next}, then {wait(now.next.in)} to <b>{now.next.title}</b>{:else}, then {now.after}{/if}
        {:else if now.next}{wait(now.next.in)} to <b>{now.next.title}</b>{/if}
      </button>
    {/if}
  </div>
{/if}
