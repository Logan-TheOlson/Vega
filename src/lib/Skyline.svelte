<script lang="ts">
  /** A little night sky for the gap in a subject's header: the constellation Lyra with Vega drawn as in the app's logo, a crescent, a few twinkles and now and then a shooting star. */
  const stars: [number, number, number][] = [[10, 12, 0], [30, 6, 1.4], [34, 17, 1.5], [50, 23, 1.4], [44, 34, 1.5], [62, 35, 1.3]];
  const lines: [number, number][] = [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5]];
  const dust: [number, number, number, number][] = [[28, 26, 1.1, 0.4], [62, 11, 1.2, 1.6], [97, 29, 1, 2.8], [132, 16, 1.3, 0.9], [170, 31, 1, 2.1], [208, 10, 1.2, 0.2], [246, 24, 1, 1.4], [352, 28, 1, 2.4], [388, 10, 1.2, 0.7], [426, 25, 1.3, 1.9], [468, 12, 1, 0.1], [506, 30, 1.2, 2.6], [542, 18, 1, 1.2]];
</script>

<svg class="sky" viewBox="0 0 600 40" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
  <g transform="translate(264 0)">
    <g class="sky-lines">
      {#each lines as [a, b]}<line x1={stars[a][0]} y1={stars[a][1]} x2={stars[b][0]} y2={stars[b][1]} />{/each}
    </g>
    <g class="sky-stars">
      {#each stars.slice(1) as [x, y, r]}<circle cx={x} cy={y} r={r * 1.2} />{/each}
    </g>
    <!-- Vega, drawn as the logo: the four-point star, its orbit trail and the small head star -->
    <svg class="sky-vega" x={stars[0][0] - 12} y={stars[0][1] - 12} width="24" height="24" viewBox="190 190 660 660" overflow="visible">
      <path d="M512 287 C527.75 461.6 562.4 496.25 737 512 C562.4 527.75 527.75 562.4 512 737 C496.25 562.4 461.6 527.75 287 512 C461.6 496.25 496.25 461.6 512 287Z" />
      <path d="M280 490 C200 600 220 760 380 766 C560 770 800 570 806 390 C810 290 700 235 543 279" fill="none" stroke="currentColor" stroke-width="30" stroke-linecap="round" opacity=".6" />
      <circle cx="543" cy="279" r="30" />
    </svg>
  </g>
  <g class="sky-dust">
    {#each dust as [x, y, r, d]}<circle cx={x} cy={y} {r} style:animation-delay="{d}s" />{/each}
    <path class="sky-spark" d="M312 20v-5M312 20v5M312 20h-5M312 20h5" />
    <path class="sky-spark s2" d="M232 18v-4M232 18v4M232 18h-4M232 18h4" />
  </g>
  <defs>
    <linearGradient id="sky-tail" gradientUnits="userSpaceOnUse" x1="-38" y1="-14" x2="0" y2="0">
      <stop offset="0" stop-color="currentColor" stop-opacity="0" /><stop offset="1" stop-color="currentColor" stop-opacity=".9" />
    </linearGradient>
  </defs>
  <g class="sky-shoot"><line x1="-38" y1="-14" x2="0" y2="0" stroke="url(#sky-tail)" stroke-width="1.2" stroke-linecap="round" /><circle r="1.5" /></g>
  <path class="sky-moon" d="M584 9a10 10 0 1 0 6 18a14 14 0 0 1-6-18z" />
</svg>
