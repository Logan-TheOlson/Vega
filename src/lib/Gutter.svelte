<script lang="ts">
  /**
   * A few stars in the dark gaps of the page: between the panels, and between them and the window's edge. Nothing is
   * drawn behind a panel, the sidebar, a header or any other translucent box: a spot counts as gap only if what is under it
   * (looking up through its parents) has no background of its own. Looked for again when the page changes or is resized.
   */
  import { onMount } from 'svelte';
  import { sky } from './sky.svelte';

  const MAX = 36, TRIES = 700;
  const rand = (() => { let a = 7311; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const seeds = Array.from({ length: TRIES }, () => ({ fx: rand(), fy: rand(), r: 0.6 + rand() * rand() * 1.4, d: rand() * 5, big: rand() < 0.1 }));

  let spots = $state<{ x: number; y: number; r: number; d: number; big: boolean }[]>([]);
  let svg: SVGSVGElement | undefined = $state();

  let solid = new WeakMap<Element, boolean>();
  /** Whether a box paints something of its own (a color or a blur), so a star under it would show through. */
  function paints(e: Element): boolean {
    let v = solid.get(e);
    if (v === undefined) {
      const c = getComputedStyle(e), m = /rgba?\(([^)]+)\)/.exec(c.backgroundColor);
      const alpha = m ? (m[1].split(/[,/ ]+/).filter(Boolean)[3] ?? '1') : '0';
      v = Number(alpha) > 0 || (c.backdropFilter !== 'none' && c.backdropFilter !== '') || c.backgroundImage !== 'none';
      solid.set(e, v);
    }
    return v;
  }
  /** Whether the point is bare page: nothing from it up to the page itself paints, and it is not in a header (which has its own sky). */
  function bare(x: number, y: number): boolean {
    for (let e = document.elementFromPoint(x, y); e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (e.matches('header, .titlebar') || paints(e)) return false;
    }
    return true;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  function look() {
    if (!svg) return;
    const W = innerWidth, H = innerHeight, out: typeof spots = [];
    for (const s of seeds) {
      if (out.length >= MAX) break;
      const x = 6 + s.fx * (W - 12), y = 6 + s.fy * (H - 12), m = 6;
      if (![[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].every(([dx, dy]) => bare(x + dx, y + dy))) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 46)) continue;
      out.push({ x, y, r: s.r, d: s.d, big: s.big });
    }
    spots = out;
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(look, 300); };

  onMount(() => {
    solid = new WeakMap();
    const watch = new MutationObserver((ms) => { if (ms.every((m) => svg?.contains(m.target))) return; solid = new WeakMap(); later(); }); // (not for its own stars coming and going)
    watch.observe(document.body, { childList: true, subtree: true });
    addEventListener('resize', later);
    addEventListener('pointerup', later);
    later();
    return () => { watch.disconnect(); removeEventListener('resize', later); removeEventListener('pointerup', later); clearTimeout(timer); };
  });
</script>

{#if sky.any && sky.parts.stars}
<svg class="gutter" bind:this={svg} aria-hidden="true">
  <g class="sky-dust">
    {#each spots as s}
      {#if s.big}
        <path class="sky-spark" d="M{s.x} {s.y - 3.2}v6.4M{s.x - 3.2} {s.y}h6.4" style:animation-delay="{s.d}s" />
      {:else}
        <circle cx={s.x} cy={s.y} r={s.r} style:animation-delay="{s.d}s" />
      {/if}
    {/each}
  </g>
</svg>
{/if}
