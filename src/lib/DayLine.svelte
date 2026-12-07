<script lang="ts">
  import { onMount } from 'svelte';
  import { clock, dayLine, soon, type Upcoming } from './dayline';
  import { formatDue, type SubjectEvent } from './model';

  /** A subject's day as a line, with the dates still to come under it. */
  let { events, color, today, onopen }: { events: SubjectEvent[]; color: string; today: string; onopen: (eventId: string) => void } = $props();

  let minute = $state(new Date().getHours() * 60 + new Date().getMinutes());
  onMount(() => { const t = setInterval(() => { const d = new Date(); minute = d.getHours() * 60 + d.getMinutes(); }, 30_000); return () => clearInterval(t); });

  const line = $derived(dayLine(events, today, minute));
  const hour = (h: number) => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
</script>

{#snippet item(n: Upcoming)}
  <button class="dl-next" onclick={() => onopen(n.id)} title="Open {n.title}">
    <i style:background={n.color ?? color}></i><b>{n.title}</b>
    <span>{soon(n, today, minute) ?? `${formatDue(n.date)}${n.start !== null ? ` · ${clock(n.start)}` : ''}`}</span>
  </button>
{/snippet}

{#if line}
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
    {#each line.next.slice(0, 1) as n (n.key)}{@render item(n)}{/each}
    {#if line.next.length > 1}
      <div class="dl-more">{#each line.next.slice(1) as n (n.key)}{@render item(n)}{/each}</div>
    {/if}
  </div>
{/if}
