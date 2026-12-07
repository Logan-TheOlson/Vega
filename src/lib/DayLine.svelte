<script lang="ts">
  import { onMount } from 'svelte';
  import { dayLine } from './dayline';
  import { formatDue, type SubjectEvent } from './model';

  /** A subject's day as a line, with the dates still to come under it. */
  let { events, color, today }: { events: SubjectEvent[]; color: string; today: string } = $props();

  let minute = $state(new Date().getHours() * 60 + new Date().getMinutes());
  onMount(() => { const t = setInterval(() => { const d = new Date(); minute = d.getHours() * 60 + d.getMinutes(); }, 30_000); return () => clearInterval(t); });

  const line = $derived(dayLine(events, today, minute));
  const hour = (h: number) => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
  const at = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'a' : 'p'}`; };
</script>

{#if line}
  <div class="dl">
    <div class="dl-bar" role="img" aria-label="Today's dates along the day">
      {#each line.blocks as b (b.key)}
        <span class="dl-block" class:past={b.past} title={b.title}
          style:left="{b.left}%" style:width="{b.width}%" style:top="{b.top}%" style:height="{b.height}%" style:background={b.color ?? color}></span>
      {/each}
      {#if line.now !== null}<span class="dl-now" style:left="{line.now}%"></span>{/if}
    </div>
    <div class="dl-ends"><span>{hour(line.from)}</span><span>{hour(line.to)}</span></div>
    {#each line.next as n (n.key)}
      <div class="dl-next"><i style:background={n.color ?? color}></i><b>{n.title}</b><span>{formatDue(n.date)}{n.time ? ` · ${at(n.time)}` : ''}</span></div>
    {/each}
  </div>
{/if}
