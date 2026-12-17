<script lang="ts">
  /**
   * A little night sky for the gap in a subject's header: the constellation Lyra with Vega drawn as the app's logo star,
   * scattered stars and, now and then, a shooting star.
   * The picture is as wide as the gap (it is drawn 40 units tall, shown 34px tall), so nothing is stretched.
   */
  const HEIGHT = 40, SHOWN = 34;
  let width = $state(1000);
  const w = $derived(Math.max(300, width) * HEIGHT / SHOWN);
  const mid = $derived(w / 2);

  // Lyra, relative to its own middle: Vega, then the two small stars and the parallelogram.
  const lyra: [number, number, number][] = [[-26, 12, 0], [-6, 6, 1.4], [-2, 17, 1.5], [14, 23, 1.4], [8, 34, 1.5], [26, 35, 1.3]];
  const links: [number, number][] = [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5]];

  // The scattered stars: places as fractions of the width, so they spread out as the window does (a fixed seed keeps them where they are).
  const rand = (() => { let a = 20260; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const scatter = Array.from({ length: 260 }, () => ({ fx: rand(), y: 3 + rand() * 34, r: 0.45 + rand() * rand() * 1.5, d: rand() * 5, big: rand() < 0.12 }));
  /** How much room a star takes: sparkles are drawn about 6.4 units across. */
  const room = (s: { r: number; big: boolean }) => (s.big ? 3.4 : s.r + 0.6);
  const GAP = 5; // clear space kept between any two stars
  const stars = $derived.by(() => {
    // (Lyra's stars, by their place on the page, count too.)
    const placed: { x: number; y: number; k: number }[] = lyra.map(([x, y, r]) => ({ x: mid + x, y, k: r === 0 ? 11 : r * 1.2 + 1 }));
    const out: (typeof scatter[number] & { x: number })[] = [];
    for (const s of scatter) {
      if (out.length >= 80) break;
      const x = 8 + s.fx * (w - 16), k = room(s);
      if (Math.abs(x - mid) < 52) continue;
      if (placed.some((q) => Math.hypot(q.x - x, q.y - s.y) < q.k + k + GAP)) continue;
      placed.push({ x, y: s.y, k });
      out.push({ ...s, x });
    }
    return out;
  });

  // Shooting stars: where each starts (a fraction of the width), how far it travels, and when it goes in the 44 s round.
  const DX = 150, TAIL = 42;
  const shooters = [{ fx: 0.1, y: 2, dy: 30, d: 6 }, { fx: 0.31, y: 5, dy: 24, d: 17 }, { fx: 0.7, y: 1, dy: 32, d: 28 }, { fx: 0.87, y: 6, dy: 22, d: 38 }].map((s) => {
    const len = Math.hypot(DX, s.dy); // the tail trails straight back along the way it is going
    return { ...s, tx: (-DX / len) * TAIL, ty: (-s.dy / len) * TAIL };
  });
</script>

<svg class="sky" viewBox="0 0 {w} {HEIGHT}" preserveAspectRatio="xMidYMid meet" bind:clientWidth={width} aria-hidden="true">

  <g class="sky-dust">
    {#each stars as s}
      {#if s.big}
        <path class="sky-spark" d="M{s.x} {s.y - 3.2}v6.4M{s.x - 3.2} {s.y}h6.4" style:animation-delay="{s.d}s" />
      {:else}
        <circle cx={s.x} cy={s.y} r={s.r} style:animation-delay="{s.d}s" />
      {/if}
    {/each}
  </g>

  <g transform="translate({mid} 0)">
    <g class="sky-lines">
      {#each links as [a, b]}<line x1={lyra[a][0]} y1={lyra[a][1]} x2={lyra[b][0]} y2={lyra[b][1]} />{/each}
    </g>
    <g class="sky-stars">
      {#each lyra.slice(1) as [x, y, r]}<circle cx={x} cy={y} r={r * 1.2} />{/each}
    </g>
    <!-- Vega, as the logo's four-point star -->
    <svg class="sky-vega" x={lyra[0][0] - 12} y={lyra[0][1] - 12} width="24" height="24" viewBox="190 190 660 660" overflow="visible">
      <path d="M512 287 C527.75 461.6 562.4 496.25 737 512 C562.4 527.75 527.75 562.4 512 737 C496.25 562.4 461.6 527.75 287 512 C461.6 496.25 496.25 461.6 512 287Z" />
    </svg>
  </g>

  {#each shooters as sh, i}
    <linearGradient id="sky-tail-{i}" gradientUnits="userSpaceOnUse" x1={sh.tx} y1={sh.ty} x2="0" y2="0">
      <stop offset="0" stop-color="currentColor" stop-opacity="0" /><stop offset="1" stop-color="currentColor" stop-opacity=".9" />
    </linearGradient>
    <g class="sky-shoot" style:--x0="{sh.fx * w}px" style:--y0="{sh.y}px" style:--dx="{DX}px" style:--dy="{sh.dy}px" style:animation-delay="{sh.d}s">
      <line x1={sh.tx} y1={sh.ty} x2="0" y2="0" stroke="url(#sky-tail-{i})" stroke-width="1.2" stroke-linecap="round" /><circle r="1.5" />
    </g>
  {/each}

</svg>
