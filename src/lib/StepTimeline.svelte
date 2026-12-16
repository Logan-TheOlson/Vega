<script lang="ts">
  /** A strip from today to the deadline with one draggable marker per step; markers snap to days. */
  import { parseKey, type Step } from './model';
  import { clampDay, dayAt, layout, ticks } from './steptimeline';

  let { steps, from, due, onmove }: { steps: Step[]; from: string; due: string; onmove: (step: Step, day: string) => void } = $props();

  const lay = $derived(layout(steps, from, due));
  const tickList = $derived(ticks(lay.span));
  const fmt = (k: string) => parseKey(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const short = (k: string) => parseKey(k).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  let track = $state<HTMLDivElement>();
  let drag = $state<string | null>(null);

  function move(step: Step, day: string) {
    const d = clampDay(steps, step.id, day, from, due);
    if (d !== step.due) onmove(step, d);
  }
  function onpointermove(e: PointerEvent, step: Step) {
    if (drag !== step.id || !track) return;
    const r = track.getBoundingClientRect();
    move(step, dayAt((e.clientX - r.left) / r.width, from, due));
  }
  function onkeydown(e: KeyboardEvent, step: Step) {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault(); e.stopPropagation();
    const at = step.due ? Math.round(((parseKey(step.due).getTime() - parseKey(from).getTime())) / 86_400_000) : dir > 0 ? -1 : lay.span + 1;
    move(step, dayAt(lay.span ? (at + dir) / lay.span : 0, from, due));
  }
</script>

{#snippet dot(m: { step: Step; n: number; out?: string }, style: string)}
  {@const fixed = m.step.done}
  <button type="button" class="tl-dot" class:done={fixed} class:drag={drag === m.step.id} class:out={m.out} {style}
    disabled={fixed}
    aria-label="{m.step.title || 'Step ' + m.n}: {m.step.due ? fmt(m.step.due) : 'no date'}. Arrow keys move it a day."
    title="{m.step.title || 'Step ' + m.n}{m.step.due ? ' · ' + fmt(m.step.due) : ''}"
    onpointerdown={(e) => { drag = m.step.id; e.currentTarget.setPointerCapture(e.pointerId); onpointermove(e, m.step); }}
    onpointermove={(e) => onpointermove(e, m.step)}
    onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)}
    onkeydown={(e) => onkeydown(e, m.step)}>{m.n}{#if drag === m.step.id && m.step.due}<span class="tl-tip">{fmt(m.step.due)}</span>{/if}</button>
{/snippet}

<div class="tl" aria-label="Step timeline">
  <div class="tl-track" bind:this={track} style:height="{12 + lay.lanes * 22}px">
    <div class="tl-rail"></div>
    {#each tickList as d}<span class="tl-tick" style:left="{lay.span ? (d / lay.span) * 100 : 50}%"></span>{/each}
    {#each lay.placed as m (m.step.id)}
      {@render dot(m, `left:${m.pos * 100}%;bottom:${4 + m.lane * 22}px`)}
    {/each}
  </div>
  <div class="tl-ends muted"><span>Today · {short(from)}</span>{#if lay.loose.length}<span class="tl-loose">No date: {#each lay.loose as m (m.step.id)}{@render dot(m, '')}{/each}</span>{/if}<span>{short(due)}</span></div>
</div>
