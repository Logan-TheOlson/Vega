<script lang="ts">
  /**
   * A little night sky behind a page header, with scattered stars and, now and then, a shooting star. The scene in the middle is
   * the one chosen for the page in Settings (or a random one): a constellation, the orrery, a moon, clouds, an aurora or a comet (see skyscenes.ts).
   * The picture is as wide as its header (it is drawn 40 units tall, shown 34px tall), so nothing is stretched.
   */
  import { onMount } from 'svelte';
  import { sky } from './sky.svelte';
  import { randomScene } from './sky';
  import { sceneOf, type SceneId } from './skyscenes';
  let { page, centre }: { page: 'today' | 'calendar' | { subject: string }; /** Where the scene's middle goes, in pixels from the left (the header's middle if not given). */ centre?: number } = $props();
  const HEIGHT = 40, SHOWN = 34;
  let width = $state(1000);
  const w = $derived(Math.max(300, width) * HEIGHT / SHOWN);

  // What the header has on top of the sky: its title (on the left) and the day line (on the right), as spans of the width in pixels. Scenes keep clear of both; stars only of the day line.
  let svg: SVGSVGElement | undefined = $state();
  let title = $state<[number, number] | null>(null);
  let line = $state<[number, number] | null>(null);
  let lineY = $state<[number, number]>([0, 0]); // (the day line's top and bottom: stars may sit above and below it, just not behind it)
  onMount(() => {
    const head = svg?.parentElement;
    if (!head) return;
    const span = (sel: string, pad: number): [number, number] | null => {
      const e = head.querySelector<HTMLElement>(`:scope > ${sel}`), me = svg!.getBoundingClientRect();
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return r.width ? [r.left - me.left - pad, r.right - me.left + pad] : null;
    };
    const measure = () => {
      title = span('h1', 12); line = span('.dl', 6);
      const d = head.querySelector<HTMLElement>(':scope > .dl')?.getBoundingClientRect(), me = svg!.getBoundingClientRect();
      if (d) lineY = [d.top - me.top - 2, d.bottom - me.top + 2];
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(head);
    for (const e of head.children) ro.observe(e);
    return () => ro.disconnect();
  });
  const unit = $derived(w / Math.max(1, width)); // sky units per pixel
  const lo = $derived(title ? title[1] * unit : 0);
  const hi = $derived(line ? line[0] * unit : w);
  const veil = $derived([title, line].filter((b): b is [number, number] => !!b).map(([a, b]) => [a * unit, b * unit] as const));
  const maskId = `sky-clear-${Math.random().toString(36).slice(2, 8)}`;

  const place = Math.random();
  // 'Random' picks a scene when the page is opened and keeps it until it is opened again.
  const chance = Math.random();
  const choice = $derived(sky.choice(page));
  const scene: SceneId = $derived(choice === 'random' ? randomScene(chance) : choice);
  const piece = $derived(sceneOf(scene));
  const extra = $derived(piece.extra);
  // Where the scene's middle goes: the Calendar's is fixed to its layout; the others sit somewhere along the header (kept whole within it) or in the middle.
  const spread = $derived(Math.max(30, ...piece.stars.map((st) => Math.abs(st[0]))) + 18);
  const half = $derived(extra === 'orbits' ? 400 : Math.max(spread, extra === 'galaxy' ? 40 : 0));
  // The scene goes in the free stretch between the title and the day line (the middle of it if it does not fit); the Calendar's is fixed to its layout.
  const mid = $derived.by(() => {
    if (centre !== undefined) return (centre * HEIGHT) / SHOWN;
    const room = hi - lo - 2 * half;
    if (room <= 0) return (lo + hi) / 2;
    return sky.varied ? lo + half + room * (0.08 + 0.84 * place) : (lo + hi) / 2;
  });
  const lyra = $derived(piece.stars as [number, number, number][]);
  const links = $derived(piece.links as [number, number][]);
  const guides = $derived(piece.guides as [number, number, number, number][]);
  // the northern sky has a ringed planet to the right; the orrery's orbits are drawn around its star.
  const planetX = $derived(mid < w / 2 ? w * 0.8 : w * 0.2);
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
    if (extra === 'planet') placed.push({ x: planetX, y: 20, k: 15 });
    const out: (typeof scatter[number] & { x: number })[] = [];
    for (const s of scatter) {
      if (out.length >= 80) break;
      const x = 8 + s.fx * (w - 16), k = room(s);
      if (Math.abs(x - mid) < piece.zone) continue;
      if (line && x > line[0] * unit && x < line[1] * unit && s.y > lineY[0] * unit - k && s.y < lineY[1] * unit + k) continue; // (a star never shows through the day line, but may sit above or below it)
      if (links.some(([i, j]) => nearSegment(x, s.y, mid + lyra[i][0], lyra[i][1], mid + lyra[j][0], lyra[j][1]) < k + 3)) continue;
      if (placed.some((q) => Math.hypot(q.x - x, q.y - s.y) < q.k + k + GAP)) continue;
      placed.push({ x, y: s.y, k });
      out.push({ ...s, x });
    }
    return out;
  });

  // Shooting stars: where each starts (a fraction of the width), how far it travels, and when it goes in the 44 s round.
  const DX = 150, TAIL = 42;
  const aim = (s: { fx: number; y: number; dx: number; dy: number; d: number }) => {
    const len = Math.hypot(s.dx, s.dy); // the tail trails straight back along the way it is going
    return { ...s, tx: (-s.dx / len) * TAIL, ty: (-s.dy / len) * TAIL };
  };
  const shooters = [{ fx: 0.1, y: 2, dy: 30, d: 6 }, { fx: 0.31, y: 5, dy: 24, d: 17 }, { fx: 0.7, y: 1, dy: 32, d: 28 }, { fx: 0.87, y: 6, dy: 22, d: 38 }].map((s) => aim({ ...s, dx: DX }));
  // The meteor shower: all start at one point (the radiant, at the scene's middle) and fan out.
  const shower = $derived([[-150, 22, 3], [-90, 30, 10], [-40, 18, 17], [50, 20, 24], [110, 30, 31], [160, 24, 38], [-120, 26, 41], [75, 28, 6]].map(([dx, dy, d]) => aim({ fx: mid / w, y: 2, dx, dy, d })));
  // The aurora: curtains of light, each a wide wavy band that fades toward the bottom and sways slowly side to side.
  const CURTAINS = [{ base: 12, amp: 5, len: 170, ph: 0, dur: 19, sway: 0.1 }, { base: 20, amp: 4, len: 120, ph: 2, dur: 26, sway: -0.12 }, { base: 7, amp: 3.5, len: 95, ph: 4, dur: 33, sway: 0.08 }];
  const curtain = (c: { base: number; amp: number; len: number; ph: number }) => {
    let d = `M${-0.2 * w} ${HEIGHT}`;
    for (let x = -0.2 * w; x <= 1.2 * w; x += 12) d += `L${x} ${(c.base + c.amp * Math.sin((x / c.len) * 6.283 + c.ph) + c.amp * 0.5 * Math.sin((x / c.len) * 15 + c.ph)).toFixed(1)}`;
    return d + `L${1.2 * w} ${HEIGHT}Z`;
  };
  // Clouds: where each floats (height, size, how long to cross, and how far across it already is).
  const CLOUDS = [{ y: 15, k: 1, dur: 150, at: 0.15 }, { y: 24, k: 1.3, dur: 210, at: 0.5 }, { y: 18, k: 0.8, dur: 180, at: 0.8 }];
  // The comet crosses the whole width on a gentle slope, tail trailing behind.
  const comet = $derived.by(() => {
    const dx = w + 160, dy = 14, len = Math.hypot(dx, dy);
    return { y: 9, dy, tx: (-dx / len) * 70, ty: (-dy / len) * 70 };
  });
  // Jupiter's four moons swing to and fro along the line of their orbits (reach, height, seconds for a swing, how far along they are).
  const MOONS = [{ amp: 16, y: 0.5, r: 1, dur: 7, at: 0.1 }, { amp: 24, y: -0.5, r: 1.1, dur: 13, at: 0.6 }, { amp: 35, y: 0.8, r: 1.3, dur: 25, at: 0.3 }, { amp: 52, y: -0.8, r: 1.2, dur: 55, at: 0.8 }];
  // Two stars round a point between them: each goes to and fro across, and (a quarter-turn later) up and down, which makes an ellipse.
  const PAIR = [{ ax: 9, ay: 3.5, r: 2.8, at: 0 }, { ax: 16, ay: 6.5, r: 1.7, at: 1 }];
  const satY = 30;
</script>

{#if sky.any}
<svg class="sky" bind:this={svg} viewBox="0 0 {w} {HEIGHT}" preserveAspectRatio="xMidYMid meet" bind:clientWidth={width} aria-hidden="true">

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
  <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={HEIGHT}>
    <rect width={w} height={HEIGHT} fill="white" />
    {#each veil as [a, b]}<rect x={a} width={b - a} height={HEIGHT} fill="black" />{/each}
  </mask>
  <g mask="url(#{maskId})">
  {#if extra === 'orbits'}
    <g class="sky-orbits">
      {#each ORBITS as o}<path d={loop(o.rx, o.ry)} />{/each}
    </g>
    {#each ORBITS as o}
      <circle class="sky-planet" r={o.r}><animateMotion dur="{o.dur}s" begin="{o.from}s" repeatCount="indefinite" path={loop(o.rx, o.ry)} calcMode="paced" /></circle>
    {/each}
  {/if}
  {#if extra === 'planet' || extra === 'saturn'}
    <g class="sky-saturn" transform="translate({extra === 'saturn' ? mid : planetX} 20) scale({extra === 'saturn' ? 1.5 : 1})">
      <circle r="5.5" class="sky-body" />
      <ellipse rx="12.5" ry="3.2" transform="rotate(-18)" />
    </g>
  {/if}

  {#if extra === 'aurora'}
    {#each CURTAINS as c, i}
      <path class="sky-aurora" d={curtain(c)} fill="url(#sky-aurora-fade)" style:--sway="{w * c.sway}px" style:animation-duration="{c.dur}s" style:animation-delay="-{i * 7}s" />
    {/each}
    <linearGradient id="sky-aurora-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".32" /><stop offset="1" stop-color="currentColor" stop-opacity="0" /></linearGradient>
  {/if}
  {#if extra === 'moon' || extra === 'clouds'}
    <g class="sky-moon" transform="translate({mid} 20)">
      <circle r="9" class="sky-moonlit" />
      <path d="M0 -9A9 9 0 1 0 0 9A5 9 0 1 1 0 -9Z" />
    </g>
  {/if}
  {#if extra === 'clouds'}
    {#each CLOUDS as c, i}
      <g class="sky-cloud" style:--y="{c.y}px" style:--from="-70px" style:--to="{w + 70}px" style:animation-duration="{c.dur}s" style:animation-delay="-{c.dur * c.at}s">
        <ellipse rx={22 * c.k} ry={4 * c.k} /><ellipse cx={13 * c.k} cy={-3 * c.k} rx={13 * c.k} ry={4 * c.k} /><ellipse cx={-12 * c.k} cy={-2 * c.k} rx={11 * c.k} ry={3.5 * c.k} />
      </g>
    {/each}
  {/if}
  {#if extra === 'comet'}
    <linearGradient id="sky-comet-tail" gradientUnits="userSpaceOnUse" x1={comet.tx} y1={comet.ty} x2="0" y2="0"><stop offset="0" stop-color="currentColor" stop-opacity="0" /><stop offset="1" stop-color="currentColor" stop-opacity=".85" /></linearGradient>
    <g class="sky-comet" style:--x0="-80px" style:--y0="{comet.y}px" style:--dx="{w + 160}px" style:--dy="{comet.dy}px">
      <line x1={comet.tx} y1={comet.ty} x2="0" y2="0" stroke="url(#sky-comet-tail)" stroke-width="2.2" stroke-linecap="round" /><circle r="2.4" />
    </g>
  {/if}
  {#if extra === 'jupiter'}
    <g class="sky-jupiter" transform="translate({mid} 20)">
      <circle r="8" class="sky-body" />
      <path d="M-7.4 -3H7.4M-8 0H8M-7.4 3H7.4M-5.5 -5.8H5.5M-5.5 5.8H5.5" />
      {#each MOONS as m}
        <circle class="sky-jmoon" r={m.r} cy={m.y} style:--amp="{m.amp}px" style:animation-duration="{m.dur}s" style:animation-delay="-{m.dur * m.at}s" />
      {/each}
    </g>
  {/if}
  {#if extra === 'binary'}
    <g class="sky-binary" transform="translate({mid} 20)">
      <ellipse rx="9" ry="3.5" class="sky-trail" /><ellipse rx="16" ry="6.5" class="sky-trail" />
      {#each PAIR as b}
        <g class="sky-swx" style:--amp="{b.ax}px" style:animation-delay="-{b.at * 12}s"><g class="sky-swy" style:--amp="{b.ay}px" style:animation-delay="-{b.at * 12 + 6}s"><circle r={b.r} /></g></g>
      {/each}
    </g>
  {/if}
  {#if extra === 'satellite'}
    <g class="sky-sat" style:--x0="-20px" style:--y0="{satY}px" style:--dx="{w + 40}px" style:--dy="-10px"><circle r="1.3" /></g>
  {/if}
  {#if extra === 'blackhole'}
    <g class="sky-hole" transform="translate({mid} 20)">
      <circle r="11" class="sky-halo-hole" />
      <g transform="rotate(-24)"><ellipse rx="19" ry="5" class="sky-accrete" /><circle r="5.4" class="sky-umbra" /><path d="M-19 0A19 5 0 0 0 19 0" class="sky-accrete sky-front" /></g>
      <circle r="6.2" class="sky-photon" />
    </g>
  {/if}
  {#if extra === 'galaxy'}
    <g class="sky-galaxy" transform="translate({mid} 20) rotate(-18)">
      <ellipse rx="40" ry="9" /><ellipse rx="26" ry="6" /><ellipse rx="12" ry="3.2" /><circle r="1.6" />
    </g>
  {/if}
  {#if extra === 'eclipse'}
    <g class="sky-eclipse" transform="translate({mid} 20)">
      <circle class="sky-corona" r="17" /><circle class="sky-corona" r="13" style:animation-delay="-2s" /><circle class="sky-corona" r="10.5" style:animation-delay="-4s" />
      <circle r="8" class="sky-umbra" /><circle cx="5.5" cy="-5.8" r="1.5" class="sky-bead" />
    </g>
  {/if}
  {#if extra === 'halos'}
    <g class="sky-halos" transform="translate({mid} 0)">
      {#each lyra as [x, y, r], i}<circle cx={x} cy={y} r={r * 3.4} style:animation-delay="{i * 0.9}s" />{/each}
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
  </g>
  {/if}

  {#snippet meteor(sh: ReturnType<typeof aim>, id: string)}
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={sh.tx} y1={sh.ty} x2="0" y2="0">
      <stop offset="0" stop-color="currentColor" stop-opacity="0" /><stop offset="1" stop-color="currentColor" stop-opacity=".9" />
    </linearGradient>
    <g class="sky-shoot" style:--x0="{sh.fx * w}px" style:--y0="{sh.y}px" style:--dx="{sh.dx}px" style:--dy="{sh.dy}px" style:animation-delay="{sh.d}s">
      <line x1={sh.tx} y1={sh.ty} x2="0" y2="0" stroke="url(#{id})" stroke-width="1.2" stroke-linecap="round" /><circle r="1.5" />
    </g>
  {/snippet}
  {#if sky.parts.shooting}
    {#each shooters as sh, i}{@render meteor(sh, `sky-tail-${i}`)}{/each}
  {/if}
  {#if sky.parts.constellations && extra === 'shower'}
    {#each shower as sh, i}{@render meteor(sh, `sky-shower-${i}`)}{/each}
  {/if}

</svg>
{/if}
