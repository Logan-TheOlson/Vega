<script lang="ts">
  import { nav } from './nav.svelte';
  import { tick } from 'svelte';
  import { API_VERSION } from './modules/host';
  import { modules } from './modules/modules.svelte';
  import { updater } from './update.svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { inline, markdown } from './minimarkdown';
  import type { Loaded } from './modules/loader';
  import { panel, panels } from './modules/panels.svelte';

  const nameOf = (m: Loaded) => m.manifest?.name ?? m.id;
  const iconOf = (m: Loaded) => m.manifest?.icon ?? m.manifest?.widgets[0]?.icon ?? '';
  const sizeText = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  const stateText = (m: Loaded) => (m.status === 'incompatible' ? 'made for a newer Vega' : m.status === 'failed' ? 'could not start' : m.status === 'loading' ? 'starting…' : '');

  /** What can be got: what the module list has, and the first-party modules this Vega knows of (these wait for a list). */
  const available = $derived.by(() => {
    const have = new Set(modules.list.map((m) => m.id));
    return modules.catalog.filter((k) => !have.has(k.id));
  });
  const listed = (id: string) => !!modules.index?.modules.some((e) => e.id === id);
  const newerVersion = (id: string) => modules.updates.find((u) => u.id === id)?.version;

  let open = $state<string | null>(null);
  let docs = $state<Record<string, string>>({});
  async function toggleOpen(m: Loaded) {
    open = open === m.id ? null : m.id;
    const key = `${m.id}@${m.version}`;
    if (open && docs[key] === undefined) docs[key] = await modules.docs(m.id);
  }

  // Arriving from a dormant widget's card: show that module, opened.
  $effect(() => {
    const id = nav.modulesFocus;
    if (!id) return;
    const m = modules.list.find((x) => x.id === id);
    if (m && open !== id) void toggleOpen(m);
    void tick().then(() => document.getElementById(`module-${id}`)?.scrollIntoView({ block: 'center' }));
    const t = setTimeout(() => { if (nav.modulesFocus === id) nav.modulesFocus = null; }, 3000); // (the highlight is for a moment; Settings does not keep opening here)
    return () => clearTimeout(t);
  });
  /** A link in the docs opens in the browser, not in this window. */
  function openLinks(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    e.preventDefault();
    invoke('open_link', { url: a.getAttribute('href') ?? '' }).catch(() => {});
  }
  const note = (id: string) => modules.notes[id];
  const checking = $derived(updater.status === 'checking');
</script>

{#snippet icon(d: string)}<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path {d} /></svg>{/snippet}

<p class="muted set-note">Module updates need no restart. They also come along when you update Vega. Nothing changes on its own.</p>
<div class="set-actions">
  <button onclick={() => updater.check(true)} disabled={checking}>{checking ? 'Checking…' : 'Check for updates'}</button>
  {#if modules.updates.length}<button class="primary" onclick={() => void modules.updateNow()} disabled={modules.updating}>{modules.updating ? 'Updating…' : `Update ${modules.updates.length === 1 ? modules.updates[0].name : `${modules.updates.length} modules`}`}</button>
  {:else if updater.status === 'uptodate'}<span class="muted">Everything is up to date.</span>{/if}
  {#if updater.status === 'error' && updater.error}<span class="err">{updater.error}</span>{/if}
  {#if modules.late.length}<span class="err">Could not update {modules.late.join(', ')}.</span>{/if}
</div>
{#if !modules.index}
  <p class="muted set-note">Vega doesn't have the list of modules yet. It comes with the update check{updater.auto ? '' : ' (automatic checks are off, in Settings → About)'}.
    <button onclick={() => updater.check(true)} disabled={checking}>{checking ? 'Checking…' : 'Check now'}</button>
    {#if updater.status === 'error' && updater.error}<span class="err"> {updater.error}</span>{/if}</p>
{:else if modules.indexError}
  <p class="set-note update-err">{modules.indexError}</p>
{/if}

<div class="tray">
<h4 class="mp-h">Installed</h4>
<ul class="mp">
  {#each modules.list as m (m.id)}
    <li id="module-{m.id}" class:focus={nav.modulesFocus === m.id}>
      <span class="mp-ic">{@render icon(iconOf(m))}</span>
      <span class="mp-main">
        <span class="mp-title"><b>{nameOf(m)}</b> <span class="muted">v{m.version}</span>{#if stateText(m)}<span class="err"> · {stateText(m)}</span>{/if}</span>
        {#if m.manifest?.description}<span class="mp-desc muted">{@html inline(m.manifest.description)}</span>{/if}
      </span>
      <label class="mp-sw" title={m.enabled ? 'Switch off' : 'Switch on'}>
        <input type="checkbox" checked={m.enabled} onchange={(e) => void modules.setEnabled(m.id, e.currentTarget.checked)} aria-label="{nameOf(m)} on" /><i></i>
      </label>
      <button class="mp-more" aria-label="Details for {nameOf(m)}" aria-expanded={open === m.id} onclick={() => toggleOpen(m)}>Details {open === m.id ? '▴' : '▾'}</button>
      {#if open === m.id}
        <div class="mp-detail">
          <!-- (the links inside are real links: Enter on one is a click, which this catches) -->
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          {#if docs[`${m.id}@${m.version}`]}<div class="mp-docs" onclick={openLinks}>{@html markdown(docs[`${m.id}@${m.version}`])}</div>{/if}
          {#if m.error}<p class="err">{m.error}</p>{/if}
          {#if newerVersion(m.id)}<p class="muted">Version {newerVersion(m.id)} is available: use Update above.</p>{/if}
          {#if m.manifest?.widgets.length}<p class="muted">Adds {m.manifest.widgets.map((w) => `the ${w.fence} widget`).join(', ')} to the Insert menu.</p>{/if}
          {#if m.status === 'active' && panels.mounts[m.id]}<div class="mp-panel" use:panel={panels.mounts[m.id]}></div>{/if}
          <div class="set-actions">
            {#if m.status === 'failed' && listed(m.id)}<button onclick={() => void modules.get(m.id)} disabled={!!note(m.id)}>{note(m.id) ?? 'Reinstall'}</button>{/if}
            <button onclick={() => void modules.uninstall(m.id)}>Uninstall</button>
          </div>
        </div>
      {/if}
    </li>
  {/each}
  {#if !modules.list.length}<li class="mp-empty muted">Nothing installed.</li>{/if}
</ul>
</div>

<div class="tray">
<h4 class="mp-h">Get more</h4>
<ul class="mp">
  {#each available as r (r.id)}
    <li id="module-{r.id}" class:focus={nav.modulesFocus === r.id}>
      <span class="mp-ic">{@render icon(r.icon)}</span>
      <span class="mp-main">
        <span class="mp-title"><b>{r.name}</b>{#if r.size} <span class="muted">{sizeText(r.size)}</span>{/if}{#if note(r.id) && note(r.id) !== 'Downloading…'}<span class="err"> · {note(r.id)}</span>{/if}</span>
        <span class="mp-desc muted">{@html inline(r.description)}</span>
      </span>
      {#if note(r.id) === 'Downloading…'}<span class="muted">Downloading…</span>
      {:else if r.apiVersion && r.apiVersion > API_VERSION}<span class="muted">Needs a newer Vega</span>
      {:else if !listed(r.id)}<button onclick={() => updater.check(true)} disabled={checking}>{checking ? 'Checking…' : 'Check now'}</button>
      {:else}<button class="primary" onclick={() => void modules.get(r.id)}>Get</button>{/if}
    </li>
  {/each}
  {#if !available.length}<li class="mp-empty muted">Everything is installed.</li>{/if}
</ul>
</div>

<style>
  .mp-h { margin: 0 0 8px; font-size: .72rem; font-weight: 500; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
  .mp { list-style: none; margin: 0; padding: 0; }
  .mp > li { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto auto; align-items: center; column-gap: 18px; padding: 14px 14px; margin-top: 8px; border-radius: 10px; background: var(--t3); border: 1px solid var(--line); }
  .mp > li:first-child { margin-top: 0; }
  .mp > li.focus { outline: 2px solid var(--accent2); outline-offset: -2px; border-radius: 12px; }
  .mp > li.mp-empty { display: block; padding: 16px 8px; }
  .mp-ic { color: var(--accent); display: grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; background: rgba(var(--accent-rgb), .1); }
  .mp-ic :global(svg) { width: 24px; height: 24px; }
  .mp-main { display: grid; gap: 4px; min-width: 0; }
  .mp-title { font-size: 1.05rem; }
  .mp-title .muted { font-size: .85rem; }
  .mp-desc { font-size: .9rem; line-height: 1.45; }
  .mp > li > :global(button:not(.mp-more)) { padding: 8px 20px; }
  .mp-detail { grid-column: 2 / -1; padding: 16px 0 0; font-size: .9rem; }
  .mp-detail p { margin: 0 0 10px; }
  .mp-panel { margin: 0 0 14px; }
  .mp-docs { margin: 0 0 14px; font-size: .92rem; padding: 16px 20px; max-height: 340px; overflow: auto; border: 1px solid var(--line); border-radius: 10px; background: rgba(var(--accent-rgb), .03); line-height: 1.55; }
  .mp-docs :global(h4), .mp-docs :global(h5), .mp-docs :global(h6) { margin: 18px 0 6px; font-weight: 600; }
  .mp-docs :global(h4) { font-size: 1.05rem; margin-top: 0; }
  .mp-docs :global(h5) { font-size: .98rem; }
  .mp-docs :global(h6) { font-size: .9rem; color: var(--muted); }
  .mp-docs :global(p) { margin: 0 0 10px; }
  .mp-docs :global(ul), .mp-docs :global(ol) { margin: 0 0 10px; padding-left: 22px; display: grid; gap: 4px; }
  .mp-docs :global(code) { font-family: ui-monospace, monospace; font-size: .88em; padding: 1px 5px; border-radius: 5px; background: rgba(var(--accent-rgb), .12); }
  .mp-docs :global(pre) { margin: 0 0 10px; padding: 10px 12px; overflow: auto; border-radius: 8px; background: rgba(var(--accent-rgb), .08); }
  .mp-docs :global(pre code) { padding: 0; background: none; }
  .mp-docs :global(blockquote) { margin: 0 0 10px; padding-left: 12px; border-left: 3px solid var(--line); color: var(--muted); }
  .mp-docs :global(a) { color: var(--accent); }
  .mp-more { border: 0; background: none; color: var(--muted); padding: 6px 8px; font-size: .85rem; }
  .mp-more:hover { color: var(--text); background: none; }
  .mp-sw { position: relative; display: inline-block; width: 48px; height: 26px; flex: none; }
  .mp-sw input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
  .mp-sw i { position: absolute; inset: 0; border-radius: 999px; background: var(--line); transition: background .15s; pointer-events: none; }
  .mp-sw i::after { content: ''; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: var(--text); transition: transform .15s; }
  .mp-sw input:checked + i { background: var(--accent); }
  .mp-sw input:checked + i::after { transform: translateX(22px); }
</style>
