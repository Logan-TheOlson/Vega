<script lang="ts">
  /** A slider with a label at each step (vertical: the first at the top; horizontal: the first at the left, labels under the rail). Click, drag or use the arrow keys. */
  let { steps, value, label, onchange, horizontal = false }: { steps: string[]; value: number; label: string; onchange: (i: number) => void; horizontal?: boolean } = $props();
  let box: HTMLElement;
  const ROW = 28;

  function pick(e: PointerEvent) {
    const r = box.getBoundingClientRect();
    const i = Math.max(0, Math.min(steps.length - 1, Math.floor(horizontal ? ((e.clientX - r.left) / r.width) * steps.length : (e.clientY - r.top) / ROW)));
    if (i !== value) onchange(i);
  }
  function down(e: PointerEvent) { e.preventDefault(); box.focus(); box.setPointerCapture(e.pointerId); pick(e); }
  function move(e: PointerEvent) { if (box.hasPointerCapture(e.pointerId)) pick(e); }
  function key(e: KeyboardEvent) {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? steps.length - 1 : value + d;
    if (!d && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    if (to >= 0 && to < steps.length && to !== value) onchange(to);
  }
</script>

<div class="slider" class:h={horizontal} role="slider" tabindex="0" aria-orientation={horizontal ? 'horizontal' : 'vertical'} aria-label={label} aria-valuemin={0} aria-valuemax={steps.length - 1} aria-valuenow={value} aria-valuetext={steps[value]}
  bind:this={box} onpointerdown={down} onpointermove={move} onkeydown={key} onselectstart={(e) => e.preventDefault()} ondragstart={(e) => e.preventDefault()} style="--row: {ROW}px; --n: {steps.length}">
  <span class="rail"></span>
  {#if horizontal}
    <span class="fill" style="width: {(value / steps.length) * 100}%"></span>
    <span class="thumb" style="left: {((value + 0.5) / steps.length) * 100}%"></span>
  {:else}
    <span class="fill" style="height: {value * ROW + ROW / 2}px"></span>
    <span class="thumb" style="top: {value * ROW + ROW / 2}px"></span>
  {/if}
  {#each steps as s, i (i)}
    <span class="step" class:on={i === value} class:past={i < value}><i class="tick"></i>{s}</span>
  {/each}
</div>

<style>
  .slider { position: relative; height: calc(var(--row) * var(--n)); cursor: pointer; touch-action: none; -webkit-user-select: none; user-select: none; outline: none; }
  .slider * { -webkit-user-select: none; user-select: none; }
  .rail, .fill { position: absolute; left: 12px; width: 4px; margin-left: -2px; top: calc(var(--row) / 2); border-radius: 2px; }
  .rail { height: calc(var(--row) * (var(--n) - 1)); background: rgba(127, 127, 127, .3); }
  .fill { background: var(--accent); }
  .thumb { position: absolute; left: 12px; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: color-mix(in srgb, var(--accent) 18%, white); border: 3px solid var(--accent); box-sizing: border-box; transition: top .12s; }
  .slider:focus-visible .thumb { outline: 2px solid var(--accent); outline-offset: 2px; }
  .step { display: flex; align-items: center; height: var(--row); padding-left: 32px; font-size: .9rem; opacity: .65; white-space: nowrap; position: relative; }
  .step.on { opacity: 1; font-weight: 600; }
  .tick { position: absolute; left: 12px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; background: rgba(127, 127, 127, .55); }
  .step.past .tick { background: var(--accent); }
  .step.on .tick { opacity: 0; }
  /* horizontal: the rail runs along the top, one column per step with its label under it */
  .slider.h { display: grid; grid-template-columns: repeat(var(--n), 1fr); height: auto; min-height: 54px; max-width: 640px; }
  .h .rail, .h .fill { left: calc(100% / var(--n) / 2); top: 11px; margin: -2px 0 0; height: 4px; }
  .h .rail { width: calc(100% - 100% / var(--n)); }
  .h .thumb { top: 11px; margin: -9px 0 0 -9px; transition: left .12s; }
  .h .step { flex-direction: column; justify-content: flex-start; height: auto; padding: 26px 2px 0; text-align: center; white-space: normal; font-size: .85rem; }
  .h .tick { left: 50%; top: 7px; }
  @media (prefers-reduced-motion: reduce) { .thumb { transition: none; } }
</style>
