<script lang="ts">
  /** A little night sky for the gap in a subject's header: the constellation Lyra (Vega is its brightest star), a crescent and a few twinkles. */
  const stars: [number, number, number][] = [[14, 9, 2.6], [25, 7, 1.3], [27, 15, 1.4], [38, 20, 1.3], [31, 31, 1.4], [44, 33, 1.2]];
  const lines: [number, number][] = [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5]];
  const dust: [number, number, number, number][] = [[28, 26, 1.1, 0.4], [62, 11, 1.2, 1.6], [97, 29, 1, 2.8], [132, 16, 1.3, 0.9], [170, 31, 1, 2.1], [208, 10, 1.2, 0.2], [246, 24, 1, 1.4], [352, 28, 1, 2.4], [388, 10, 1.2, 0.7], [426, 25, 1.3, 1.9], [468, 12, 1, 0.1], [506, 30, 1.2, 2.6], [542, 18, 1, 1.2]];
</script>

<svg class="sky" viewBox="0 0 600 40" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
  <g transform="translate(271 0)">
  <g class="sky-lines">
    {#each lines as [a, b]}<line x1={stars[a][0]} y1={stars[a][1]} x2={stars[b][0]} y2={stars[b][1]} />{/each}
  </g>
  <g class="sky-stars">
    <circle class="sky-glow" cx={stars[0][0]} cy={stars[0][1]} r="7" />
    {#each stars as [x, y, r]}<circle cx={x} cy={y} r={r * 1.2} />{/each}
  </g>
  </g>
  <g class="sky-dust">
    {#each dust as [x, y, r, d]}<circle cx={x} cy={y} {r} style:animation-delay="{d}s" />{/each}
    <path class="sky-spark" d="M312 20v-5M312 20v5M312 20h-5M312 20h5" />
    <path class="sky-spark s2" d="M232 18v-4M232 18v4M232 18h-4M232 18h4" />
  </g>
  <path class="sky-moon" d="M584 9a10 10 0 1 0 6 18a14 14 0 0 1-6-18z" />
</svg>
