<script lang="ts">
  /** A little night sky for the gap in a subject's header: the constellation Lyra (Vega is its brightest star), a crescent and a few twinkles. */
  const stars: [number, number, number][] = [[14, 9, 2.6], [25, 7, 1.3], [27, 15, 1.4], [38, 20, 1.3], [31, 31, 1.4], [44, 33, 1.2]];
  const lines: [number, number][] = [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5]];
  const dust: [number, number, number, number][] = [[96, 12, 1, 0], [128, 28, 1.2, 1.1], [171, 9, 0.9, 2.3], [214, 24, 1.1, 0.6], [262, 14, 0.9, 1.7], [318, 30, 1.2, 2.9], [352, 8, 1, 0.3], [409, 22, 0.9, 2], [455, 12, 1.1, 1.3], [498, 29, 0.9, 0.8], [551, 17, 1, 2.6]];
</script>

<svg class="sky" viewBox="0 0 600 40" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
  <g class="sky-lines">
    {#each lines as [a, b]}<line x1={stars[a][0]} y1={stars[a][1]} x2={stars[b][0]} y2={stars[b][1]} />{/each}
  </g>
  <g class="sky-stars">
    <circle class="sky-glow" cx={stars[0][0]} cy={stars[0][1]} r="6" />
    {#each stars as [x, y, r]}<circle cx={x} cy={y} {r} />{/each}
  </g>
  <g class="sky-dust">
    {#each dust as [x, y, r, d]}<circle cx={x} cy={y} {r} style:animation-delay="{d}s" />{/each}
    <path class="sky-spark" d="M232 20v-5M232 20v5M232 20h-5M232 20h5" />
    <path class="sky-spark s2" d="M430 18v-4M430 18v4M430 18h-4M430 18h4" />
  </g>
  <path class="sky-moon" d="M584 9a10 10 0 1 0 6 18a14 14 0 0 1-6-18z" />
</svg>
