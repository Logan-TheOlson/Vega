<script lang="ts">
  /** The Vega mark in one colour (it follows the text colour): the star, its orbit trail and the small head star. */
  let { size = 24 }: { size?: number } = $props();
</script>

<svg class="logo" viewBox="190 190 660 660" width={size} height={size} fill="currentColor" aria-hidden="true">
  <path d="M512 287 C527.75 461.6 562.4 496.25 737 512 C562.4 527.75 527.75 562.4 512 737 C496.25 562.4 461.6 527.75 287 512 C461.6 496.25 496.25 461.6 512 287Z" />
  <path d="M280 490 C200 600 220 760 380 766 C560 770 800 570 806 390 C810 290 700 235 543 279" fill="none" stroke="currentColor" stroke-width="30" stroke-linecap="round" opacity=".6" />
  <circle cx="543" cy="279" r="30" />
</svg>
