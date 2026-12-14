<script lang="ts">
  // PROTOTYPE (throwaway): three layouts for Settings → Modules, on stub data. Nothing here touches real modules.
  import { onMount } from 'svelte';
  type Mod = { id: string; name: string; version: string; latest: string; size: string; desc: string; docs: string; icon: string; fences: string; installed: boolean; on: boolean; isDefault?: boolean; error?: string; needsApp?: string };
  const seed = (): Mod[] => [
    { id: 'sketch', name: 'Sketch', version: '1.0.0', latest: '1.1.0', size: '9 KB', desc: 'Drawing areas inside a note.', docs: 'A sketch is a drawing area right in the note: a pen, an eraser, colors, zoom and pan. Draw with a touch screen, pen or mouse. The strokes are saved as text in the note.', icon: 'M4 20c3-9 5-9 7-5s4 2 9-10 M3 21h18', fences: 'sketch', installed: true, on: true, isDefault: true },
    { id: 'figure', name: 'Figure', version: '', latest: '1.0.0', size: '1.4 MB', desc: 'Graphs, geometry and 3D from a few lines of text.', docs: 'Type a few commands and a graph, a construction or a 3D surface appears, and you can drag its points. Sliders change values live. Includes plots of data and heat maps.', icon: 'M4 4v16h16 M7 15c3-9 6-9 8-3s3 3 5-6', fences: 'figure', installed: false, on: false },
    { id: 'timeline', name: 'Timeline', version: '0.3.0', latest: '0.3.0', size: '120 KB', desc: 'Events along a line (example of a module that failed).', docs: 'Draws a list of dated events as a line.', icon: 'M3 12h18 M7 8v8 M12 6v12 M17 9v6', fences: 'timeline', installed: true, on: true, error: 'Its file did not match its checksum, so it was not started. Reinstalling it should fix this.' },
    { id: 'whiteboard', name: 'Whiteboard', version: '', latest: '2.0.0', size: '310 KB', desc: 'Sticky notes on a board (example of a module for a newer Vega).', docs: 'Sticky notes you can move around.', icon: 'M4 5h16v12H4z M8 21l4-4 4 4', fences: 'whiteboard', installed: false, on: false, needsApp: '0.3.0' }
  ];
  let mods = $state<Mod[]>(seed());
  let busy = $state<Record<string, string>>({});
  let open = $state<string | null>(null);
  let sel = $state('sketch');
  let focus = $state<string | null>(null); // (arrived from a card's "See Modules")
  let offline = $state(false);
  let variant = $state<'A' | 'B' | 'C'>((typeof localStorage !== 'undefined' && (localStorage.getItem('proto.modules') as 'A' | 'B' | 'C')) || 'A');
  const VARIANTS = { A: 'Plain list', B: 'List and details', C: 'Installed, then get more' } as const;
  $effect(() => { try { localStorage.setItem('proto.modules', variant); } catch {} });

  const hasUpdate = (m: Mod) => m.installed && m.latest !== m.version;
  const status = (m: Mod) => (m.error ? 'Could not start' : m.needsApp && !m.installed ? `Needs Vega ${m.needsApp}` : !m.installed ? 'Not installed' : !m.on ? 'Off' : 'On');
  const updates = $derived(mods.filter(hasUpdate));
  const installed = $derived(mods.filter((m) => m.installed));
  const available = $derived(mods.filter((m) => !m.installed));
  const selected = $derived(mods.find((m) => m.id === sel) ?? mods[0]);

  const work = (id: string, what: string, done: (m: Mod) => void) => {
    if (busy[id] || offline) return;
    busy[id] = what;
    setTimeout(() => { const m = mods.find((x) => x.id === id)!; done(m); delete busy[id]; }, 900);
  };
  const install = (m: Mod) => work(m.id, 'Downloading…', (x) => { x.installed = true; x.on = true; x.version = x.latest; x.error = undefined; });
  const update = (m: Mod) => work(m.id, 'Updating…', (x) => { x.version = x.latest; x.error = undefined; });
  const updateAll = () => updates.forEach(update);
  const remove = (m: Mod) => { m.installed = false; m.on = false; m.version = ''; m.error = undefined; if (open === m.id) open = null; };
  const toggle = (m: Mod) => { m.on = !m.on; };

  function key(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, [contenteditable]')) return;
    const order = ['A', 'B', 'C'] as const;
    const i = order.indexOf(variant);
    if (e.key === 'ArrowRight') variant = order[(i + 1) % 3];
    else if (e.key === 'ArrowLeft') variant = order[(i + 2) % 3];
  }
  onMount(() => { window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); });
</script>

{#snippet icon(d: string)}<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path {d} /></svg>{/snippet}
{#snippet sw(m: Mod)}
  <label class="sw" title={m.on ? 'Switch off' : 'Switch on'}><input type="checkbox" checked={m.on} disabled={!!m.needsApp && !m.installed} onchange={() => toggle(m)} aria-label="{m.name} on" /><i></i></label>
{/snippet}
{#snippet actions(m: Mod)}
  {#if busy[m.id]}<span class="muted">{busy[m.id]}</span>
  {:else if !m.installed}
    {#if m.needsApp}<span class="muted">Update Vega first</span>{:else}<button class="primary" disabled={offline} onclick={() => install(m)}>Get · {m.size}</button>{/if}
  {:else}
    {#if hasUpdate(m)}<button class="primary" disabled={offline} onclick={() => update(m)}>Update to {m.latest}</button>{/if}
    {#if m.error}<button disabled={offline} onclick={() => install(m)}>Reinstall</button>{/if}
    <button onclick={() => remove(m)}>{m.isDefault ? 'Uninstall' : 'Remove'}</button>
  {/if}
{/snippet}
{#snippet detail(m: Mod)}
  <p>{m.docs}</p>
  <p class="muted">Adds the <code>{m.fences}</code> widget to the Insert menu. Version {m.version || '—'}{m.version && m.latest !== m.version ? `, ${m.latest} available` : ''} · {m.size}{m.isDefault ? ' · installed with Vega' : ''}</p>
  {#if m.error}<p class="err">{m.error}</p>{/if}
{/snippet}

<div class="mp">
  <div class="mp-top">
    <span class="muted">{offline ? 'Offline. Showing what was last found.' : 'Checked a minute ago.'}</span>
    {#if updates.length}<button class="primary" disabled={offline} onclick={updateAll}>Update all ({updates.length})</button>{/if}
    <button disabled={offline}>Check now</button>
    <label class="lrow tiny"><input type="checkbox" bind:checked={offline} />Pretend offline</label>
    <label class="lrow tiny"><input type="checkbox" checked={focus === 'figure'} onchange={(e) => { focus = e.currentTarget.checked ? 'figure' : null; if (focus) { sel = 'figure'; open = 'figure'; } }} />Arrive from a card (Figure)</label>
  </div>

  {#if variant === 'A'}
    <ul class="a">
      {#each mods as m (m.id)}
        <li class:focus={focus === m.id}>
          <div class="a-row">
            <span class="ic">{@render icon(m.icon)}</span>
            <button class="a-name" onclick={() => (open = open === m.id ? null : m.id)} aria-expanded={open === m.id}><b>{m.name}</b><span class="muted">{m.desc}</span></button>
            <span class="st" class:bad={m.error} class:on={m.installed && m.on && !m.error}>{status(m)}</span>
            {#if m.installed}{@render sw(m)}{/if}
            <span class="acts">{@render actions(m)}</span>
          </div>
          {#if open === m.id}<div class="a-detail">{@render detail(m)}</div>{/if}
        </li>
      {/each}
    </ul>
  {:else if variant === 'B'}
    <div class="b">
      <ul class="b-list">
        {#each mods as m (m.id)}
          <li><button class="b-item" class:on={sel === m.id} class:focus={focus === m.id} onclick={() => (sel = m.id)}>
            <span class="dot" class:bad={m.error} class:live={m.installed && m.on && !m.error}></span>
            <span class="b-t"><b>{m.name}</b><small class="muted">{status(m)}{hasUpdate(m) ? ' · update' : ''}</small></span>
          </button></li>
        {/each}
      </ul>
      <div class="b-pane">
        <div class="b-head"><span class="ic big">{@render icon(selected.icon)}</span><div><h4>{selected.name}</h4><span class="muted">{selected.desc}</span></div>{#if selected.installed}{@render sw(selected)}{/if}</div>
        {@render detail(selected)}
        <div class="acts">{@render actions(selected)}</div>
      </div>
    </div>
  {:else}
    <h4 class="c-h">Installed</h4>
    <ul class="c">
      {#each installed as m (m.id)}
        <li class:focus={focus === m.id}>
          <span class="ic">{@render icon(m.icon)}</span>
          <span class="c-name"><b>{m.name}</b> <span class="muted">v{m.version}</span>{#if m.error}<span class="err"> · could not start</span>{/if}</span>
          {#if hasUpdate(m)}<button class="primary" disabled={offline || !!busy[m.id]} onclick={() => update(m)}>{busy[m.id] ?? `Update ${m.latest}`}</button>{/if}
          {@render sw(m)}
          <button class="more" aria-label="Details" onclick={() => (open = open === m.id ? null : m.id)}>{open === m.id ? '▴' : '▾'}</button>
          {#if open === m.id}<div class="c-detail">{@render detail(m)}<div class="acts">{@render actions(m)}</div></div>{/if}
        </li>
      {/each}
      {#if !installed.length}<li class="muted">Nothing installed.</li>{/if}
    </ul>
    <h4 class="c-h">Get more</h4>
    <ul class="c">
      {#each available as m (m.id)}
        <li class:focus={focus === m.id}>
          <span class="ic">{@render icon(m.icon)}</span>
          <span class="c-name"><b>{m.name}</b> <span class="muted">{m.size} · {m.desc}</span></span>
          {#if busy[m.id]}<span class="muted">{busy[m.id]}</span>{:else if m.needsApp}<span class="muted">Needs Vega {m.needsApp}</span>{:else}<button class="primary" disabled={offline} onclick={() => install(m)}>Get</button>{/if}
        </li>
      {/each}
      {#if !available.length}<li class="muted">Everything is installed.</li>{/if}
    </ul>
  {/if}
</div>

<div class="pswitch" role="group" aria-label="Prototype variant">
  <button onclick={() => (variant = variant === 'A' ? 'C' : variant === 'B' ? 'A' : 'B')} aria-label="Previous variant">←</button>
  <span>{variant} ({VARIANTS[variant]})</span>
  <button onclick={() => (variant = variant === 'A' ? 'B' : variant === 'B' ? 'C' : 'A')} aria-label="Next variant">→</button>
</div>

<style>
  .mp-top { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 6px 0 12px; }
  .mp-top .muted { margin-right: auto; }
  .tiny { font-size: .78rem; padding: 0; color: var(--muted); }
  ul { list-style: none; margin: 0; padding: 0; }
  .ic { color: var(--accent); display: grid; place-items: center; flex: none; }
  .ic.big { width: 40px; height: 40px; border: 1px solid var(--line); border-radius: 10px; }
  .st { font-size: .75rem; color: var(--muted); border: 1px solid var(--line); border-radius: 999px; padding: 1px 9px; white-space: nowrap; }
  .st.on { color: var(--accent); border-color: var(--accent); } .st.bad { color: var(--danger); border-color: var(--danger); }
  .acts { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .focus { outline: 2px solid var(--accent2); outline-offset: 2px; border-radius: 10px; }
  .sw { position: relative; display: inline-block; width: 36px; height: 20px; flex: none; }
  .sw input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
  .sw i { position: absolute; inset: 0; border-radius: 999px; background: var(--line); transition: background .15s; pointer-events: none; }
  .sw i::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--text); transition: transform .15s; }
  .sw input:checked + i { background: var(--accent); } .sw input:checked + i::after { transform: translateX(16px); }
  .sw input:disabled { cursor: default; } .sw input:disabled + i { opacity: .4; }
  /* A */
  .a > li { border-top: 1px solid var(--line); } .a > li:last-child { border-bottom: 1px solid var(--line); }
  .a-row { display: flex; align-items: center; gap: 12px; padding: 10px 2px; }
  .a-name { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; background: none; border: 0; padding: 0; text-align: left; color: var(--text); }
  .a-name .muted { font-size: .8rem; }
  .a-detail { padding: 0 2px 12px 34px; font-size: .88rem; } .a-detail p { margin: 0 0 8px; }
  /* B */
  .b { display: grid; grid-template-columns: 200px 1fr; gap: 16px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .b-list { border-right: 1px solid var(--line); padding: 6px; }
  .b-item { width: 100%; display: flex; align-items: center; gap: 9px; padding: 8px 10px; border: 0; border-radius: 8px; background: none; text-align: left; color: var(--text); }
  .b-item.on { background: rgba(var(--accent-rgb), .14); } .b-t { display: flex; flex-direction: column; } .b-t small { font-size: .72rem; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--line); flex: none; } .dot.live { background: var(--accent); } .dot.bad { background: var(--danger); }
  .b-pane { padding: 16px 16px 16px 0; } .b-head { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; } .b-head > div { flex: 1; } .b-head h4 { margin: 0; font-size: 1.05rem; font-weight: 500; }
  /* C */
  .c-h { margin: 14px 0 6px; font-size: .78rem; font-weight: 500; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
  .c > li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 7px 4px; border-bottom: 1px solid var(--line); }
  .c-name { flex: 1; min-width: 0; } .c-name .muted { font-size: .8rem; }
  .c-detail { flex: 1 1 100%; padding: 4px 0 8px 32px; font-size: .88rem; } .c-detail p { margin: 0 0 8px; }
  .more { border: 0; background: none; color: var(--muted); padding: 2px 6px; }
  /* the switcher */
  .pswitch { position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); z-index: 200; display: flex; align-items: center; gap: 12px; padding: 6px 10px; border-radius: 999px; background: #111; color: #fff; box-shadow: 0 4px 18px rgba(0, 0, 0, .5); font-size: .85rem; }
  .pswitch button { background: none; border: 0; color: #fff; font-size: 1.1rem; padding: 2px 8px; }
</style>
