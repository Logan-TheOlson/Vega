<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';

  export type Anchor = { left: number; right: number; top: number; bottom: number };
  /** A small window that opens just under a spot on screen (or above it when there is no room), stays on screen, and closes on Escape or a click outside. With `closeOnScroll` it also closes when anything outside it is scrolled or panned, because the spot it points at then moves away. */
  let { anchor, width = 340, label, onclose, closeOnScroll = false, children }: { anchor: Anchor; width?: number; label: string; onclose: () => void; closeOnScroll?: boolean; children: Snippet } = $props();

  const GAP = 8;
  let el = $state<HTMLElement>();
  let pos = $state({ left: 0, top: 0 });

  function place() {
    const h = el?.offsetHeight ?? 260;
    const left = Math.max(GAP, Math.min(anchor.left, innerWidth - width - GAP));
    const top = anchor.bottom + GAP + h > innerHeight ? Math.max(GAP, anchor.top - GAP - h) : anchor.bottom + GAP;
    pos = { left, top };
  }
  onMount(() => {
    void tick().then(place);
    const away = (e: PointerEvent) => { if (el && !el.contains(e.target as Node)) onclose(); };
    const moved = (e: Event) => { if (closeOnScroll && !(e.target instanceof Node && el?.contains(e.target))) onclose(); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('wheel', moved, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('wheel', moved, true);
    };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="pop" role="dialog" tabindex="-1" aria-label={label} bind:this={el} style:left="{pos.left}px" style:top="{pos.top}px" style:width="{width}px"
  onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), onclose())}>
  {@render children()}
</div>
