<script lang="ts">
  /**
   * A little night sky for the gap in a subject's header: the constellation Lyra with Vega drawn as the app's logo star,
   * scattered stars, a crescent moon at the edge and, now and then, a shooting star.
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
  const scatter = Array.from({ length: 70 }, () => ({ fx: rand(), y: 3 + rand() * 34, r: 0.45 + rand() * rand() * 1.5, d: rand() * 5, big: rand() < 0.12 }));
  const stars = $derived(scatter.map((s) => ({ ...s, x: 8 + s.fx * (w - 70) })).filter((s) => Math.abs(s.x - mid) > 52));

  // Shooting stars: where each starts (a fraction of the width), how far it travels, and when it goes in the 44 s round.
  const shooters = [{ fx: 0.1, y: 2, dy: 30, d: 6 }, { fx: 0.31, y: 5, dy: 24, d: 17 }, { fx: 0.7, y: 1, dy: 32, d: 28 }, { fx: 0.87, y: 6, dy: 22, d: 38 }];
</script>

<svg class="sky" viewBox="0 0 {w} {HEIGHT}" preserveAspectRatio="xMidYMid meet" bind:clientWidth={width} aria-hidden="true">
  <defs>
    <linearGradient id="sky-tail" gradientUnits="userSpaceOnUse" x1="-40" y1="-12" x2="0" y2="0">
      <stop offset="0" stop-color="currentColor" stop-opacity="0" /><stop offset="1" stop-color="currentColor" stop-opacity=".9" />
    </linearGradient>
    <radialGradient id="sky-halo"><stop offset="0" stop-color="currentColor" stop-opacity=".28" /><stop offset="1" stop-color="currentColor" stop-opacity="0" /></radialGradient>
    <linearGradient id="sky-lit" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity="1" /><stop offset="1" stop-color="currentColor" stop-opacity=".6" /></linearGradient>
  </defs>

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

  {#each shooters as sh}
    <g class="sky-shoot" style:--x0="{sh.fx * w}px" style:--y0="{sh.y}px" style:--dx="150px" style:--dy="{sh.dy}px" style:animation-delay="{sh.d}s">
      <line x1="-40" y1="-12" x2="0" y2="0" stroke="url(#sky-tail)" stroke-width="1.2" stroke-linecap="round" /><circle r="1.5" />
    </g>
  {/each}

  <!-- the moon: a lit crescent, the rest of the disc faintly there, a few craters and a halo -->
  <g class="sky-moon" transform="translate({w - 20} 20)">
    <circle r="17" fill="url(#sky-halo)" />
    <circle class="moon-dark" r="9" />
    <path class="moon-lit" d="M1 -9 A9 9 0 1 0 1 9 A4 9 0 1 1 1 -9Z" fill="url(#sky-lit)" />
    <g class="moon-craters"><circle cx="-6" cy="-3" r="1.3" /><circle cx="-5.5" cy="4.5" r="1" /><circle cx="-3.6" cy="-6.3" r=".7" /><circle cx="-7" cy="1" r=".6" /></g>
  </g>
</svg>
