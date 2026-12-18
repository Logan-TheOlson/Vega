<script lang="ts">
  import Select from './Select.svelte';
  import StepSlider from './StepSlider.svelte';
  import { nav } from './nav.svelte';
  import { onMount, tick } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { getVersion } from '@tauri-apps/api/app';
  import { whatsNew } from './whatsnew.svelte';
  import { updater } from './update.svelte';
  import { AUTOSAVE_MINUTES } from './autosave';
  import { autosave } from './autosave.svelte';
  import { ask, open } from '@tauri-apps/plugin-dialog';
  import { store } from './store.svelte';
  import { history } from './undo.svelte';
  import { layoutStore } from './layout.svelte';
  import { PANELS, PANEL_LABELS } from './layout';
  import Shortcuts from './Shortcuts.svelte';
  import SnippetsEditor from './SnippetsEditor.svelte';
  import ModulesPage from './ModulesPage.svelte';
  import { modules } from './modules/modules.svelte';
  import CalendarIo from './CalendarIo.svelte';
  import CloudAccounts from './CloudAccounts.svelte';
  import { snippetStore } from './latex/snippetStore.svelte';
  import { sky } from './sky.svelte';
  import { SKY_PARTS, type SceneChoice } from './sky';
  import { SCENES } from './skyscenes';
  import { themeStore } from './themes.svelte';
  import { THEMES, BASE_KEYS, HEADING_KEYS, CUSTOM_ID, SYSTEM_ID, type Colors } from './themes';

  let showSnippets = $state(false);

  /** Pictures no note links to any more are kept in a folder until they are deleted here. */
  let unused = $state<{ count: number; bytes: number } | null>(null);
  const loadUnused = async () => { try { unused = await invoke<{ count: number; bytes: number }>('unused_images'); } catch { unused = null; } };
  const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  async function openUnused() {
    try { await invoke('open_unused_images'); } catch (e) { history.notify(`${e}`, 10000); }
  }
  async function deleteUnused() {
    if (!unused?.count) return;
    const ok = await ask(`Delete ${unused.count} unused picture${unused.count === 1 ? '' : 's'} (${size(unused.bytes)}) for good? This cannot be undone.`, { title: 'Delete unused pictures', kind: 'warning', okLabel: 'Delete', cancelLabel: 'Cancel' });
    if (!ok) return;
    try { await invoke('delete_unused_images'); history.notify('Unused pictures deleted'); } catch (e) { history.notify(`${e}`, 10000); }
    await loadUnused();
  }

  /** Where the workspace folder is, and switching it. The folder holds the notes, files and these settings, so it can be a synced cloud folder. */
  let workspace = $state('');
  let switching = $state(false);
  onMount(async () => { try { workspace = await invoke<string>('workspace_location'); } catch { /* shown without the path */ } });
  async function changeWorkspace() {
    if (switching) return;
    try {
      const picked = await open({ title: 'Choose a workspace folder (an existing one, or an empty one to start fresh)', directory: true, multiple: false });
      if (!picked || Array.isArray(picked) || picked === workspace) return;
      switching = true;
      await store.useWorkspace(picked);
      workspace = picked;
      history.notify('Workspace changed');
    } catch (e) {
      history.notify(`${e}`, 10000);
    } finally { switching = false; }
  }

  const GROUPS = [
    { id: 'look', label: 'Appearance' },
    { id: 'notes', label: 'Notes & layout' },
    { id: 'data', label: 'Data' },
    { id: 'modules', label: 'Modules' },
    { id: 'keys', label: 'Shortcuts' },
    { id: 'about', label: 'About' }
  ] as const;
  let themeName = $state('');
  let subjectScenes = $state(false); // whether the per-subject night-sky scenes are shown
  /** The page shown. Each group is a page of its own; the list on the left switches between them. */
  let group = $state<(typeof GROUPS)[number]['id']>('look');
  let top: HTMLElement | undefined = $state();
  function jump(id: (typeof GROUPS)[number]['id']) {
    group = id;
    tick().then(() => top?.scrollIntoView({ block: 'start' }));
  }
  onMount(() => { if (nav.modulesFocus) group = 'modules'; });
  $effect(() => { if (nav.modulesRequest) jump('modules'); }); // (a dormant widget's card asked to see Modules)

  const REPO = 'https://github.com/Logan-TheOlson/Vega';
  const openUrl = (url: string) => invoke('open_link', { url }).catch(() => {});
  let version = $state('');
  onMount(() => { loadUnused(); getVersion().then((v) => (version = v)).catch(() => {}); });
</script>

<section class="panel settings" bind:this={top}>
  <h2 class="thead">Settings</h2>
  <div class="set-layout">
  <div class="set-nav" role="tablist" aria-orientation="vertical">
    {#each GROUPS as g (g.id)}
      <button role="tab" class:on={group === g.id} aria-selected={group === g.id} onclick={() => jump(g.id)}>{g.label}</button>
    {/each}
  </div>
  <div class="set-grid">

    {#if group === 'look'}
    <section class="set-section" id="set-look">
  <h2 class="set-group">Appearance</h2>
  <div class="tier-card">
    <h3>Theme</h3>
    <p class="muted set-note">The colors of the whole app. Pick one, or change any color below to make your own.</p>
    {#snippet card(id: string, name: string, c: Colors, removable = false)}
      <span class="theme-wrap">
        <button class="theme-card" class:on={themeStore.id === id} onclick={() => themeStore.choose(id)} aria-pressed={themeStore.id === id}>
          <span class="theme-dots" style:background={c.bg} style:border-color={c.line}>
            {#each [c.surface, c.accent, c.accent2, c.text] as col, i (i)}<i style:background={col}></i>{/each}
          </span>
          {name}
        </button>
        {#if removable}<button class="theme-x" aria-label="Delete the theme {name}" title="Delete this theme" onclick={() => themeStore.removeMine(id)}>×</button>{/if}
      </span>
    {/snippet}
    <div class="tray"><div class="themes">{@render card(SYSTEM_ID, 'Match system', themeStore.colors)}</div></div>
    <div class="tray"><p class="sky-cap">Dark</p>
    <div class="themes">{#each THEMES.filter((t) => !t.light) as t (t.id)}{@render card(t.id, t.name, t.colors)}{/each}</div></div>
    <div class="tray"><p class="sky-cap">Light</p>
    <div class="themes">{#each THEMES.filter((t) => t.light) as t (t.id)}{@render card(t.id, t.name, t.colors)}{/each}</div></div>
    <div class="tray"><p class="sky-cap">Your own</p>
    <div class="themes">
      {@render card(CUSTOM_ID, 'Custom', themeStore.custom)}
      {#each themeStore.mine as m (m.id)}{@render card(m.id, m.name, m.colors, true)}{/each}
    </div>
    {#if themeStore.id === CUSTOM_ID}
      <form class="theme-save" onsubmit={(e) => { e.preventDefault(); themeStore.saveCurrent(themeName); themeName = ''; }}>
        <input bind:value={themeName} placeholder="Name this theme to keep it" maxlength="40" aria-label="Theme name" />
        <button type="submit">Save theme</button>
      </form>
    {/if}</div>
  </div>
  <div class="tier-card">
    <h3>Colors{themeStore.id === CUSTOM_ID ? ' (custom)' : ''}</h3>
    <div class="tray"><p class="sky-cap">App</p>
    <div class="theme-colors">
      {#each BASE_KEYS as [key, label] (key)}
        <label class="lrow hcolor">
          <input type="color" value={themeStore.colors[key]} aria-label="{label} color" oninput={(e) => themeStore.setColor(key, e.currentTarget.value)} />
          <span>{label}</span>
        </label>
      {/each}
    </div></div>
    <div class="tray"><p class="sky-cap">Note headings</p>
    <div class="theme-colors">
      {#each HEADING_KEYS as [key, label] (key)}
        <label class="lrow hcolor">
          <input type="color" value={themeStore.colors[key]} aria-label="{label} color" oninput={(e) => themeStore.setColor(key, e.currentTarget.value)} />
          <span style:color={themeStore.colors[key]} style:font-weight="600">{label}</span>
        </label>
      {/each}
    </div></div>
    {#if themeStore.id === CUSTOM_ID}
      <label class="lrow"><input type="checkbox" checked={themeStore.light} onchange={(e) => themeStore.setLight(e.currentTarget.checked)} />Light colors (dark text, no stars)</label>
    {/if}
  </div>
  <div class="tier-card">
    <h3>Night sky</h3>
    <p class="muted set-note">The little sky behind page headers. Switch off any part you don't want, and choose the scene for each page (or let it be random, a new one each time the page is opened).</p>
    {#snippet picker(value: string, onpick: (v: string) => void, same?: string)}
      <Select float label="Night sky scene" value={value === '' ? null : value} options={[...(same ? [{ value: null, label: same }] : []), { value: 'random', label: 'Random' }, ...SCENES.map((sc) => ({ value: sc.id, label: sc.label + (sc.animated ? ' (animated)' : '') }))]}
        onchange={(v) => onpick(v ?? '')} />
    {/snippet}
    <div class="sky-grid">
      <div class="tray">
        <p class="sky-cap">Scene for each page</p>
        <div class="sky-pick">
          <span>Today</span>{@render picker(sky.scenes.today, (v) => sky.setPage('today', v as SceneChoice))}
          <span>Calendar</span>{@render picker(sky.scenes.calendar, (v) => sky.setPage('calendar', v as SceneChoice))}
          <span>Subjects</span>{@render picker(sky.scenes.subjects, (v) => sky.setPage('subjects', v as SceneChoice))}
        </div>
        {#if store.subjects.length}
          <button class="sky-more" aria-expanded={subjectScenes} onclick={() => (subjectScenes = !subjectScenes)}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            Specific subjects{Object.values(sky.scenes.bySubject).some(Boolean) ? ' (some changed)' : ''}
          </button>
          {#if subjectScenes}
            <div class="sky-pick sky-sub">
              {#each store.subjects as s (s.id)}
                <span class="muted sub">{s.name}</span>{@render picker(sky.scenes.bySubject[s.id] ?? '', (v) => sky.setSubject(s.id, v === '' ? null : (v as SceneChoice)), 'Same as subjects')}
              {/each}
            </div>
          {/if}
        {/if}
      </div>
      <div class="tray">
        <p class="sky-cap">Show</p>
        {#each SKY_PARTS as p (p.key)}
          <label class="sky-row"><span class="lr-t"><span>{p.label}</span><span class="muted">{p.note}</span></span><input class="switch" type="checkbox" checked={sky.parts[p.key]} onchange={(e) => sky.toggle(p.key, e.currentTarget.checked)} /></label>
        {/each}
        <label class="sky-row"><span class="lr-t"><span>Vary the position</span><span class="muted">A new spot along the header each time a page opens.</span></span><input class="switch" type="checkbox" checked={sky.varied} onchange={(e) => sky.setVaried(e.currentTarget.checked)} /></label>
      </div>
    </div>
  </div>
    </section>
    {/if}
    {#if group === 'notes'}
    <section class="set-section" id="set-notes">
  <h2 class="set-group">Notes & layout</h2>
  <div class="ws-card">
    <div class="ws-row">
      <span class="ws-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg></span>
      <div class="ws-body">
        <h3>Layout</h3>
        <p class="muted set-note">How subject pages are arranged. Drag a tab to move a panel: onto another panel's tabs to join it, or to a panel's edge to place it beside or below. Drag the lines between panels to resize.</p>
        <label class="lrow"><input type="checkbox" checked={layoutStore.locked} onchange={() => layoutStore.toggleLock()} />Lock layout</label>
        <p class="set-sub">Show panels</p>
        <div class="chk-grid">
          {#each PANELS as p (p)}
            <label class="lrow">
              <input type="checkbox" checked={!layoutStore.isHidden(p)} disabled={layoutStore.locked} onchange={() => layoutStore.toggle(p)} />
              {PANEL_LABELS[p]}
            </label>
          {/each}
        </div>
        <div class="set-actions"><button disabled={layoutStore.locked} onclick={() => layoutStore.reset()}>Reset to default layout</button></div>
      </div>
    </div>
    <div class="ws-row">
      <span class="ws-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V5h16v2M9 19h6M12 5v14"/></svg></span>
      <div class="ws-body">
        <h3>Math snippets</h3>
        <p class="muted set-note">Shortcuts that expand as you type math in notes: type a trigger and it becomes the replacement. {snippetStore.snippets.length} snippets.</p>
        <div class="set-actions"><button onclick={() => (showSnippets = true)}>Edit snippets…</button></div>
      </div>
    </div>
  </div>
    </section>
    {/if}
    {#if group === 'data'}
    <section class="set-section" id="set-data">
  <h2 class="set-group">Data</h2>
  <div class="ws-card compact">
    <div class="ws-row">
      <span class="ws-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></span>
      <div class="ws-body">
        <h3>Workspace</h3>
        <p class="muted set-note">One folder holds everything: subjects, notes, files, pictures and settings. Open it elsewhere and it comes up as you left it.</p>
        {#if workspace}<code class="ws-path">{workspace}</code>{/if}
        <div class="set-actions">
          <button onclick={changeWorkspace} disabled={switching}>Change workspace…</button>
          <button onclick={() => store.backupWorkspace()} title="A one-time copy of the workspace. To restore it, unzip it and choose that folder.">Back up to a zip…</button>
          <button onclick={() => store.importBackup()} title="For a .json backup made by an earlier version of Vega">Import an old backup…</button>
        </div>
      </div>
    </div>
    <CalendarIo />
    <div class="ws-row">
      <span class="ws-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg></span>
      <div class="ws-body">
        <h3>Saving</h3>
        <p class="muted set-note">Tasks and dates save as you change them. Notes save a moment after you stop typing, or, if you pick an interval, when you close them (open another, leave Notes, quit) and at that interval while open.</p>
        <StepSlider horizontal label="Save notes" steps={AUTOSAVE_MINUTES.map((m) => (m === 0 ? 'As you type' : m === 60 ? '1 hour' : `${m} min`))} value={AUTOSAVE_MINUTES.indexOf(autosave.minutes as never)} onchange={(i) => autosave.set(AUTOSAVE_MINUTES[i])} />
      </div>
    </div>
    <div class="ws-row">
      <span class="ws-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/></svg></span>
      <div class="ws-body">
        <h3>Pictures</h3>
        <p class="muted set-note">Pictures no note uses any more move to the <b>Unused images</b> folder until you delete them.{unused ? ` Unused now: ${unused.count} (${size(unused.bytes)}).` : ''}</p>
        <div class="set-actions">
          <button onclick={openUnused}>Open the unused images folder</button>
          <button onclick={deleteUnused} disabled={!unused?.count}>Delete unused…</button>
        </div>
      </div>
    </div>
  </div>
  <CloudAccounts />
    </section>
    {/if}
    {#if group === 'modules'}
    <section class="set-section" id="set-modules">
  <h2 class="set-group">Modules</h2>
  <div class="set-block wide"><h3>Modules</h3><p class="muted set-note">Widgets you can add to your notes. Download the ones you want; switch them on and off any time.</p><ModulesPage /></div>
    </section>
    {/if}
    {#if group === 'keys'}
    <section class="set-section" id="set-keys">
  <h2 class="set-group">Shortcuts</h2>
  <div class="set-block wide">
    <h3>Keyboard shortcuts</h3>
    <Shortcuts />
  </div>
    </section>
    {/if}
    {#if group === 'about'}
    <section class="set-section" id="set-about">
  <h2 class="set-group">About</h2>
  <div class="set-block about"><div class="about-body">
    <img class="about-icon" src="/favicon.png" alt="" width="64" height="64" />
    <h3>Vega {version && `v${version}`}</h3>
    <p class="muted set-note">A small, fast, space-themed place for your notes, tasks, dates and projects. Everything stays in plain files on your computer.</p>
    <div class="set-actions about-actions">
      <button onclick={() => whatsNew.recent()}>What's new</button>
      <button onclick={() => updater.check(true)} disabled={updater.status === 'checking' || updater.status === 'downloading'}>{updater.status === 'checking' ? 'Checking…' : 'Check for updates'}</button>
      <button onclick={() => openUrl(`${REPO}/issues`)}>Report a problem</button>
    </div>
    <label class="lrow"><input type="checkbox" checked={updater.auto} onchange={(e) => updater.setAuto(e.currentTarget.checked)} />Check for updates automatically</label>
    <p class="muted set-note">{updater.auto ? 'Vega asks GitHub once, a little after it opens and then about every hour, whether there is a new version or module.' : 'Vega makes no network request on its own. Use the button above to check.'}</p>
    {#if updater.status === 'uptodate'}<p class="muted set-note">You're up to date.</p>
    {:else if updater.status === 'available' || updater.status === 'downloading' || updater.status === 'ready'}<p class="set-note">Vega {updater.version} is available. See the box at the bottom right.</p>
    {:else if updater.status === 'error' && updater.error}<p class="set-note update-err">{updater.error}</p>{/if}
    <p class="muted set-note">The .deb and .rpm installers can't update themselves; download a newer one from the releases page. Windows installers and the AppImage update from here.</p>
    <p class="muted set-path about-fine">Math editing adapted from Obsidian Latex Suite (MIT). Other libraries are credited in the project's third-party notices.</p>
  </div></div>
    </section>
    {/if}
  </div>
  </div>
</section>

{#if showSnippets}
  <SnippetsEditor onclose={() => (showSnippets = false)} />
{/if}
