<script lang="ts">
  /**
   * A little night sky behind a page header, with scattered stars and, now and then, a shooting star. Each page has a scene of its own:
   * `lyra` (subject pages: the constellation with Vega drawn as the app's logo star), `north` (Today: the whole of Ursa Major, the Great Bear, with its pointer line heading up toward Polaris, and a ringed planet)
   * and `orrery` (Calendar: a star with planets going round it on flat orbits).
   * The picture is as wide as its header (it is drawn 40 units tall, shown 34px tall), so nothing is stretched.
   */
  import { sky } from './sky.svelte';
  let { scene = 'lyra', centre }: { scene?: 'lyra' | 'north' | 'orrery'; /** Where the scene's middle goes, in pixels from the left (the header's middle if not given). */ centre?: number } = $props();
  const HEIGHT = 40, SHOWN = 34;
  let width = $state(1000);
  const w = $derived(Math.max(300, width) * HEIGHT / SHOWN);
  const mid = $derived(centre === undefined ? w / 2 : (centre * HEIGHT) / SHOWN);

  // Each scene's stars, relative to its own middle ([x, y, radius]; radius 0 draws the logo star), and the lines joining them.
  const SCENES = {
    lyra: { stars: [[-26, 12, 0], [-6, 6, 1.4], [-2, 17, 1.5], [14, 23, 1.4], [8, 34, 1.5], [26, 35, 1.3]] as [number, number, number][], links: [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5]] as [number, number][], guides: [] as [number, number, number, number][], zone: 52 },
    north: { stars: [[-71.0, 25.4, 1.3], [-51.5, 18.6, 1.5], [-31.7, 15.2, 1.6], [-9.2, 15.7, 1.4], [-5.3, 30.6, 1.3], [21.9, 27.4, 1.5], [25.4, 10.2, 1.6], [38.8, 4.8, 1.1], [53.6, 1.8, 1.1], [68.9, 4.7, 1.3], [54.4, 10.2, 1.0], [36.8, 25.2, 1.0], [54.7, 27.9, 1.3], [39.8, 15.7, 1.0], [56.3, 18.4, 1.0], [71.7, 23.0, 1.3], [-22.8, 33.0, 1.0], [-39.8, 37.8, 1.3], [-24.7, 24.7, 1.0], [-41.8, 30.4, 1.3], [-51.8, 14.8, 0.7]] as [number, number, number][], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3], [6, 7], [7, 8], [8, 9], [9, 10], [10, 7], [5, 11], [11, 12], [6, 13], [13, 14], [14, 15], [4, 16], [16, 17], [3, 18], [18, 19]] as [number, number][], guides: [[21.9, 27.4, 27.3, 1]] as [number, number, number, number][], zone: 0 },
    orrery: { stars: [[0, 20, 0]] as [number, number, number][], links: [] as [number, number][], guides: [] as [number, number, number, number][], zone: 14 }
  };
  const piece = $derived(SCENES[scene]);
  const lyra = $derived(piece.stars);
  const links = $derived(piece.links);
  const guides = $derived(piece.guides);
  // the northern sky has a ringed planet to the right; the orrery's orbits are drawn around its star.
  const planetX = $derived(w * 0.8);
  // The orbits are wide, but flat enough to stay within the header; each planet goes round at an even speed, forever.
  const ORBITS = [{ rx: 80, ry: 16, dur: 70, from: -20, r: 2 }, { rx: 170, ry: 17, dur: 130, from: -90, r: 2.6 }, { rx: 280, ry: 18, dur: 210, from: -30, r: 2.2 }, { rx: 400, ry: 19, dur: 320, from: -150, r: 3 }];
  const loop = (rx: number, ry: number) => `M${mid - rx} 20a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;

  // The scattered stars: places as fractions of the width, so they spread out as the window does (a fixed seed keeps them where they are).
  const rand = (() => { let a = 20260; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const scatter = Array.from({ length: 260 }, () => ({ fx: rand(), y: 3 + rand() * 34, r: 0.45 + rand() * rand() * 1.5, d: rand() * 5, big: rand() < 0.12 }));
  /** How much room a star takes: sparkles are drawn about 6.4 units across. */
  const room = (s: { r: number; big: boolean }) => (s.big ? 3.4 : s.r + 0.6);
  /** How far the point (px, py) is from the line segment between two stars. */
  const nearSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  const GAP = 5; // clear space kept between any two stars
  const stars = $derived.by(() => {
    // (Lyra's stars, by their place on the page, count too.)
    const placed: { x: number; y: number; k: number }[] = lyra.map(([x, y, r]) => ({ x: mid + x, y, k: r === 0 ? 11 : r * 1.2 + 1 }));
    if (scene === 'north') placed.push({ x: planetX, y: 20, k: 15 });
    const out: (typeof scatter[number] & { x: number })[] = [];
    for (const s of scatter) {
      if (out.length >= 80) break;
      const x = 8 + s.fx * (w - 16), k = room(s);
      if (Math.abs(x - mid) < piece.zone) continue;
      if (links.some(([i, j]) => nearSegment(x, s.y, mid + lyra[i][0], lyra[i][1], mid + lyra[j][0], lyra[j][1]) < k + 3)) continue;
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

{#if sky.any}
<svg class="sky" viewBox="0 0 {w} {HEIGHT}" preserveAspectRatio="xMidYMid meet" bind:clientWidth={width} aria-hidden="true">

  {#if sky.parts.stars}
  <g class="sky-dust">
    {#each stars as s}
      {#if s.big}
        <path class="sky-spark" d="M{s.x} {s.y - 3.2}v6.4M{s.x - 3.2} {s.y}h6.4" style:animation-delay="{s.d}s" />
      {:else}
        <circle cx={s.x} cy={s.y} r={s.r} style:animation-delay="{s.d}s" />
      {/if}
    {/each}
  </g>
  {/if}

  {#if sky.parts.constellations}
  {#if scene === 'orrery'}
    <g class="sky-orbits">
      {#each ORBITS as o}<path d={loop(o.rx, o.ry)} />{/each}
    </g>
    {#each ORBITS as o}
      <circle class="sky-planet" r={o.r}><animateMotion dur="{o.dur}s" begin="{o.from}s" repeatCount="indefinite" path={loop(o.rx, o.ry)} calcMode="paced" /></circle>
    {/each}
  {/if}
  {#if scene === 'north'}
    <g class="sky-saturn" transform="translate({planetX} 20)">
      <circle r="5.5" class="sky-body" />
      <ellipse rx="12.5" ry="3.2" transform="rotate(-18)" />
    </g>
  {/if}

  <g transform="translate({mid} 0)">
    <g class="sky-lines">
      {#each links as [a, b]}<line x1={lyra[a][0]} y1={lyra[a][1]} x2={lyra[b][0]} y2={lyra[b][1]} />{/each}
    </g>
    <g class="sky-guides">
      {#each guides as [x1, y1, x2, y2]}<line {x1} {y1} {x2} {y2} />{/each}
    </g>
    <g class="sky-stars">
      {#each lyra as [x, y, r]}{#if r > 0}<circle cx={x} cy={y} r={r * 1.2} />{#if r > 2}<circle class="sky-ring" cx={x} cy={y} r={r * 2.4} />{/if}{/if}{/each}
    </g>
    {#each lyra as [x, y, r]}
      {#if r === 0}
        <!-- the logo's four-point star -->
        <svg class="sky-vega" x={x - (scene === 'orrery' ? 8 : 12)} y={y - (scene === 'orrery' ? 8 : 12)} width={scene === 'orrery' ? 16 : 24} height={scene === 'orrery' ? 16 : 24} viewBox="190 190 660 660" overflow="visible">
          <path d="M512 287 C527.75 461.6 562.4 496.25 737 512 C562.4 527.75 527.75 562.4 512 737 C496.25 562.4 461.6 527.75 287 512 C461.6 496.25 496.25 461.6 512 287Z" />
        </svg>
      {/if}
    {/each}
  </g>
  {/if}

  {#if sky.parts.shooting}
  {#each shooters as sh, i}
    <linearGradient id="sky-{scene}-tail-{i}" gradientUnits="userSpaceOnUse" x1={sh.tx} y1={sh.ty} x2="0" y2="0">
      <stop offset="0" stop-color="currentColor" stop-opacity="0" /><stop offset="1" stop-color="currentColor" stop-opacity=".9" />
    </linearGradient>
    <g class="sky-shoot" style:--x0="{sh.fx * w}px" style:--y0="{sh.y}px" style:--dx="{DX}px" style:--dy="{sh.dy}px" style:animation-delay="{sh.d}s">
      <line x1={sh.tx} y1={sh.ty} x2="0" y2="0" stroke="url(#sky-{scene}-tail-{i})" stroke-width="1.2" stroke-linecap="round" /><circle r="1.5" />
    </g>
  {/each}
  {/if}

</svg>
{/if}
