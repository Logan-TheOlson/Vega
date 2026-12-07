<script lang="ts">
  import { minuteNow } from './minute.svelte';
  import { clock, dayLine, status, wait } from './dayline';
  import type { SubjectEvent, Task } from './model';

  /** A day as a thin line, with what it is doing under it: one subject's (`color`), or every subject's (`colorOf`, and `always` to show it even when empty) with the tasks due at a time as marks. */
  let { events, tasks = [], color = 'var(--accent)', colorOf, always = false, today, onopen }: { events: SubjectEvent[]; tasks?: Task[]; color?: string; colorOf?: (subjectId: string) => string; always?: boolean; today: string; onopen: (eventId: string, subjectId: string) => void } = $props();

  const minute = $derived(minuteNow());

  const line = $derived(dayLine(events, today, minute, tasks));
  const tint = (id: string | null) => (id && colorOf ? colorOf(id) : color);
  const open = (id: string) => { const b = line.blocks.find((x) => x.id === id); if (b) onopen(id, b.subjectId); };
  const seed = Math.random(); // (which closing line: chosen each time the page is shown, and kept while it is)
  const now = $derived(status(line.blocks, minute, seed));
  const hour = (h: number) => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
</script>

{#if always || events.length}
  <div class="dl">
    <div class="dl-row">
      <span>{hour(line.from)}</span>
      <div class="dl-bar" role="img" aria-label="Today's dates along the day">
        {#each line.blocks as b (b.key)}
          <button class="dl-block" class:past={b.past} title="{b.title}, {clock(b.start)}–{clock(b.end)}" aria-label={b.title} onclick={() => open(b.id)}
            style:left="{b.left}%" style:width="{b.width}%" style:top="{b.top}%" style:height="{b.height}%" style:background={b.color ?? tint(b.subjectId)}></button>
        {/each}
        {#each line.marks as m (m.id)}<span class="dl-mark" class:past={m.past} title="{m.title}, due {clock(m.at)}" style:left="{m.pos}%" style:--c={tint(m.subjectId)}></span>{/each}
        {#if line.now !== null}<span class="dl-now" style:left="{line.now}%"></span>{/if}
      </div>
      <span>{hour(line.to)}</span>
    </div>
    {#if now.done}
      <div class="dl-text quiet">{now.done}</div>
    {:else}
      <button class="dl-text" onclick={() => open((now.now ?? now.next)!.id)} title="Open {(now.now ?? now.next)!.title}">
        {#if now.now}In <b>{now.now.title}</b>{#if now.next}, then {wait(now.next.in)} to <b>{now.next.title}</b>{:else}, then {now.after}{/if}
        {:else if now.next}{wait(now.next.in)} to <b>{now.next.title}</b>{/if}
      </button>
    {/if}
  </div>
{/if}
