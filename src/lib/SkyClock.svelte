<script lang="ts">
  import { minuteNow } from './minute.svelte';

  /**
   * Behind the Today header: the sky as a clock. A dotted arc runs from sunrise to sunset, and the sun rides along it as the day goes
   * (a clouds drift by); after dark a small star takes its place and crosses the night the same way.
   */
  const HEIGHT = 56, SHOWN = 56, RISE = 6 * 60, SET = 19 * 60;
  let width = $state(1000);
  const w = $derived(Math.max(300, width) * HEIGHT / SHOWN);
  const minute = $derived(minuteNow());

  const day = $derived(minute >= RISE && minute <= SET);
  /** How far along its arc the sun (by day) or the star (by night) is, 0 to 1. */
  const t = $derived(day ? (minute - RISE) / (SET - RISE) : (((minute - SET + 1440) % 1440) / (1440 - (SET - RISE))));
  const PAD = 24, BASE = 46, RISEN = 34;
  const at = (u: number) => ({ x: PAD + u * (w - 2 * PAD), y: BASE - Math.sin(Math.PI * u) * RISEN });
  const arc = $derived(Array.from({ length: 61 }, (_, i) => at(i / 60)).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(''));
  const pos = $derived(at(t));
  const rays = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
  const clouds = [{ y: 14, s: 1, d: 0, dur: 150 }, { y: 30, s: 0.7, d: -60, dur: 210 }, { y: 8, s: 0.55, d: -120, dur: 260 }];
</script>

<svg class="skyclock" viewBox="0 0 {w} {HEIGHT}" preserveAspectRatio="xMidYMid meet" bind:clientWidth={width} aria-hidden="true">
  <line class="sc-ground" x1={PAD - 8} y1={BASE + 6} x2={w - PAD + 8} y2={BASE + 6} />
  <path class="sc-arc" d={arc} />
  {#if day}
    {#each clouds as c}
      <g class="sc-cloud" style:--w="{w + 120}px" style:animation-duration="{c.dur}s" style:animation-delay="{c.d}s" transform="translate(0 {c.y}) scale({c.s})">
        <path d="M0 8c0-4 3-6 6-5 1-4 7-5 9-1 4-1 7 2 6 6z" />
      </g>
    {/each}
    <g class="sc-sun" transform="translate({pos.x} {pos.y})">
      <circle r="11" class="sc-halo" />
      <circle r="5" />
      {#each rays as a}<line x1={Math.cos(a) * 8} y1={Math.sin(a) * 8} x2={Math.cos(a) * 11} y2={Math.sin(a) * 11} />{/each}
    </g>
  {:else}
    <g class="sc-star" transform="translate({pos.x} {pos.y})">
      <circle r="10" class="sc-halo" />
      <path d="M0 -8C.6 -2 2 -.6 8 0C2 .6 .6 2 0 8C-.6 2 -2 .6 -8 0C-2 -.6 -.6 -2 0 -8Z" />
    </g>
  {/if}
</svg>
