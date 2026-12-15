<script lang="ts">
  import { nav } from './nav.svelte';
  import { tick } from 'svelte';
  import known from './modules/known.json';
  import { API_VERSION } from './modules/host';
  import { modules } from './modules/modules.svelte';
  import { updater } from './update.svelte';
  import type { Loaded } from './modules/loader';

  type Row = { id: string; name: string; description: string; icon: string; size?: number; apiVersion?: number };
  const nameOf = (m: Loaded) => m.manifest?.name ?? m.id;
  const iconOf = (m: Loaded) => m.manifest?.widgets[0]?.icon ?? '';
  const sizeText = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  const stateText = (m: Loaded) => (m.status === 'incompatible' ? 'made for a newer Vega' : m.status === 'failed' ? 'could not start' : m.status === 'loading' ? 'starting…' : '');

  /** What can be got: what the module list has, and the first-party modules this Vega knows of (these wait for a list). */
  const available = $derived.by<Row[]>(() => {
    const have = new Set(modules.list.map((m) => m.id));
    const fromList: Row[] = (modules.index?.modules ?? []).filter((e) => !have.has(e.id)).map((e) => ({ id: e.id, name: e.name, description: e.description, icon: e.icon, size: e.size, apiVersion: e.apiVersion }));
    const listed = new Set((modules.index?.modules ?? []).map((e) => e.id));
    const rest: Row[] = known.filter((k) => !have.has(k.id) && !listed.has(k.id)).map((k) => ({ id: k.id, name: k.name, description: '', icon: k.icon }));
    return [...fromList, ...rest];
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
  const note = (id: string) => modules.notes[id];
  const checking = $derived(updater.status === 'checking');
</script>

{#snippet icon(d: string)}<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path {d} /></svg>{/snippet}

<p class="muted set-note">Modules update together with Vega: when you update the app, the modules you have are brought up to date too. Nothing changes on its own.</p>
{#if !modules.index}
  <p class="muted set-note">Vega doesn't have the list of modules yet. It comes with the update check{updater.auto ? '' : ' (automatic checks are off, in Settings → About)'}.
    <button onclick={() => updater.check(true)} disabled={checking}>{checking ? 'Checking…' : 'Check now'}</button>
    {#if updater.status === 'error' && updater.error}<span class="err"> {updater.error}</span>{/if}</p>
{:else if modules.indexError}
  <p class="set-note update-err">{modules.indexError}</p>
{/if}

<h4 class="mp-h">Installed</h4>
<ul class="mp">
  {#each modules.list as m (m.id)}
    <li id="module-{m.id}" class:focus={nav.modulesFocus === m.id}>
      <span class="mp-ic">{@render icon(iconOf(m))}</span>
      <span class="mp-name"><b>{nameOf(m)}</b> <span class="muted">v{m.version}</span>{#if stateText(m)}<span class="err"> · {stateText(m)}</span>{/if}</span>
      <label class="mp-sw" title={m.enabled ? 'Switch off' : 'Switch on'}>
        <input type="checkbox" checked={m.enabled} onchange={(e) => void modules.setEnabled(m.id, e.currentTarget.checked)} aria-label="{nameOf(m)} on" /><i></i>
      </label>
      <button class="mp-more" aria-label="Details for {nameOf(m)}" aria-expanded={open === m.id} onclick={() => toggleOpen(m)}>{open === m.id ? '▴' : '▾'}</button>
      {#if open === m.id}
        <div class="mp-detail">
          {#if m.manifest?.description}<p>{m.manifest.description}</p>{/if}
          {#if docs[`${m.id}@${m.version}`]}<pre class="mp-docs">{docs[`${m.id}@${m.version}`]}</pre>{/if}
          {#if m.error}<p class="err">{m.error}</p>{/if}
          {#if newerVersion(m.id)}<p class="muted">Version {newerVersion(m.id)} comes with the next Vega update{updater.version ? ` (${updater.version})` : ''}.</p>{/if}
          {#if m.manifest}<p class="muted">Adds {m.manifest.widgets.map((w) => `the ${w.fence} widget`).join(', ')} to the Insert menu.</p>{/if}
          <div class="set-actions">
            {#if m.status === 'failed' && listed(m.id)}<button onclick={() => void modules.get(m.id)} disabled={!!note(m.id)}>{note(m.id) ?? 'Reinstall'}</button>{/if}
            <button onclick={() => void modules.uninstall(m.id)}>Uninstall</button>
          </div>
        </div>
      {/if}
    </li>
  {/each}
  {#if !modules.list.length}<li class="muted">Nothing installed.</li>{/if}
</ul>

<h4 class="mp-h">Get more</h4>
<ul class="mp">
  {#each available as r (r.id)}
    <li id="module-{r.id}" class:focus={nav.modulesFocus === r.id}>
      <span class="mp-ic">{@render icon(r.icon)}</span>
      <span class="mp-name"><b>{r.name}</b> <span class="muted">{r.size ? `${sizeText(r.size)} · ` : ''}{r.description}</span>{#if note(r.id) && note(r.id) !== 'Downloading…'}<span class="err"> · {note(r.id)}</span>{/if}</span>
      {#if note(r.id) === 'Downloading…'}<span class="muted">Downloading…</span>
      {:else if r.apiVersion && r.apiVersion > API_VERSION}<span class="muted">Needs a newer Vega</span>
      {:else if !listed(r.id)}<button onclick={() => updater.check(true)} disabled={checking}>{checking ? 'Checking…' : 'Check now'}</button>
      {:else}<button class="primary" onclick={() => void modules.get(r.id)}>Get</button>{/if}
    </li>
  {/each}
  {#if !available.length}<li class="muted">Everything is installed.</li>{/if}
</ul>

<style>
  .mp-h { margin: 16px 0 6px; font-size: .78rem; font-weight: 500; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
  .mp { list-style: none; margin: 0; padding: 0; }
  .mp > li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 7px 4px; border-bottom: 1px solid var(--line); }
  .mp > li.focus { outline: 2px solid var(--accent2); outline-offset: 2px; border-radius: 10px; }
  .mp-ic { color: var(--accent); display: grid; place-items: center; flex: none; }
  .mp-name { flex: 1; min-width: 0; }
  .mp-name .muted { font-size: .8rem; }
  .mp-detail { flex: 1 1 100%; padding: 4px 0 8px 32px; font-size: .88rem; }
  .mp-detail p { margin: 0 0 8px; }
  .mp-docs { margin: 0 0 8px; padding: 10px 12px; max-height: 260px; overflow: auto; white-space: pre-wrap; font: inherit; font-size: .84rem; border: 1px solid var(--line); border-radius: 8px; background: rgba(var(--accent-rgb), .03); }
  .mp-more { border: 0; background: none; color: var(--muted); padding: 2px 6px; }
  .mp-sw { position: relative; display: inline-block; width: 36px; height: 20px; flex: none; }
  .mp-sw input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
  .mp-sw i { position: absolute; inset: 0; border-radius: 999px; background: var(--line); transition: background .15s; pointer-events: none; }
  .mp-sw i::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--text); transition: transform .15s; }
  .mp-sw input:checked + i { background: var(--accent); }
  .mp-sw input:checked + i::after { transform: translateX(16px); }
</style>
