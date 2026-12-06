<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { ask, open } from '@tauri-apps/plugin-dialog';
  import { store } from './store.svelte';
  import { layoutStore } from './layout.svelte';
  import { PANELS, PANEL_LABELS } from './layout';
  import Shortcuts from './Shortcuts.svelte';
  import SnippetsEditor from './SnippetsEditor.svelte';
  import { snippetStore } from './latex/snippetStore.svelte';
  import { headingColors } from './headings.svelte';
  import { themeStore } from './themes.svelte';
  import { THEMES, THEME_KEYS, CUSTOM_ID } from './themes';

  let showSnippets = $state(false);

  /** Pictures no note links to any more are kept in a folder until they are deleted here. */
  let unused = $state<{ count: number; bytes: number } | null>(null);
  const loadUnused = async () => { try { unused = await invoke<{ count: number; bytes: number }>('unused_images'); } catch { unused = null; } };
  const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  async function openUnused() {
    try { await invoke('open_unused_images'); } catch (e) { store.showToast(`${e}`, undefined, 10000); }
  }
  async function deleteUnused() {
    if (!unused?.count) return;
    const ok = await ask(`Delete ${unused.count} unused picture${unused.count === 1 ? '' : 's'} (${size(unused.bytes)}) for good? This cannot be undone.`, { title: 'Delete unused pictures', kind: 'warning', okLabel: 'Delete', cancelLabel: 'Cancel' });
    if (!ok) return;
    try { await invoke('delete_unused_images'); store.showToast('Unused pictures deleted'); } catch (e) { store.showToast(`${e}`, undefined, 10000); }
    await loadUnused();
  }

  /** Where the workspace folder is, and switching it. The folder holds the notes, files and these settings, so it can be a synced cloud folder. */
  let workspace = $state('');
  let switching = $state(false);
  onMount(async () => { try { workspace = await invoke<string>('workspace_location'); } catch { /* shown without the path */ } });
  async function useFolder(how: 'open' | 'move') {
    if (switching) return;
    try {
      const picked = await open({
        title: how === 'open' ? 'Open a workspace folder (or choose an empty one to start fresh)' : 'Choose an empty folder to move the workspace into',
        directory: true, multiple: false
      });
      if (!picked || Array.isArray(picked) || picked === workspace) return;
      switching = true;
      await store.useWorkspace(how, picked);
      workspace = picked;
      store.showToast(how === 'open' ? 'Workspace opened' : 'Workspace moved. The old folder was left as it was');
    } catch (e) {
      store.showToast(`${e}`, undefined, 10000);
    } finally { switching = false; }
  }

  /** Everything you set up rather than use: how subject pages are laid out, backups, and the keyboard shortcuts. */
  let backupPath = $state('');
  let backupFolder = $state<string | null>(null);
  onMount(async () => {
    try { backupPath = await invoke<string>('backup_dir'); } catch { /* shown without the path */ }
    try { backupFolder = await invoke<string | null>('get_backup_folder'); } catch { /* none set */ }
    await loadUnused();
  });

  async function chooseFolder() {
    try {
      const picked = await open({ title: 'Choose a folder for daily backups', directory: true, multiple: false });
      if (!picked || Array.isArray(picked)) return;
      await store.flush();
      await invoke('set_backup_folder', { folder: picked });
      backupFolder = picked;
      await store.dailyBackup();
      store.showToast('Daily backups will also go to that folder');
    } catch (e) { store.showToast(`${e}`, undefined, 10000); }
  }
  async function stopFolder() {
    try { await invoke('set_backup_folder', { folder: null }); backupFolder = null; } catch (e) { store.showToast(`${e}`, undefined, 10000); }
  }
</script>

<section class="panel settings">
  <h2 class="thead">Settings</h2>

  <div class="set-block">
    <h3>Layout</h3>
    <p class="muted set-note">How subject pages are arranged. Drag a tab to move a panel: onto another panel's tabs to join it, or to a panel's edge to place it beside or below. Drag the lines between panels to resize.</p>
    <label class="lrow"><input type="checkbox" checked={layoutStore.locked} onchange={() => layoutStore.toggleLock()} />Lock layout</label>
    <p class="set-sub">Show panels</p>
    {#each PANELS as p (p)}
      <label class="lrow">
        <input type="checkbox" checked={!layoutStore.isHidden(p)} disabled={layoutStore.locked} onchange={() => layoutStore.toggle(p)} />
        {PANEL_LABELS[p]}
      </label>
    {/each}
    <div class="set-actions"><button disabled={layoutStore.locked} onclick={() => layoutStore.reset()}>Reset to default layout</button></div>
  </div>

  <div class="set-block">
    <h3>Math snippets</h3>
    <p class="muted set-note">Shortcuts that expand as you type math in notes: type a trigger and it becomes the replacement. {snippetStore.snippets.length} snippets.</p>
    <div class="set-actions"><button onclick={() => (showSnippets = true)}>Edit snippets…</button></div>
  </div>

  <div class="set-block">
    <h3>Theme</h3>
    <p class="muted set-note">The colors of the whole app. Pick one, or change any color below to make your own.</p>
    <div class="themes">
      {#each THEMES as t (t.id)}
        <button class="theme-card" class:on={themeStore.id === t.id} onclick={() => themeStore.choose(t.id)} aria-pressed={themeStore.id === t.id}>
          <span class="theme-dots" style:background={t.colors.bg} style:border-color={t.colors.line}>
            {#each [t.colors.surface, t.colors.accent, t.colors.accent2, t.colors.text] as c (c)}<i style:background={c}></i>{/each}
          </span>
          {t.name}
        </button>
      {/each}
      <button class="theme-card" class:on={themeStore.id === CUSTOM_ID} onclick={() => themeStore.choose(CUSTOM_ID)} aria-pressed={themeStore.id === CUSTOM_ID}>
        <span class="theme-dots" style:background={themeStore.custom.bg} style:border-color={themeStore.custom.line}>
          {#each [themeStore.custom.surface, themeStore.custom.accent, themeStore.custom.accent2, themeStore.custom.text] as c, i (i)}<i style:background={c}></i>{/each}
        </span>
        Custom
      </button>
    </div>
    <p class="set-sub">Colors{themeStore.id === CUSTOM_ID ? ' (custom)' : ''}</p>
    <div class="theme-colors">
      {#each THEME_KEYS as [key, label] (key)}
        <label class="lrow hcolor">
          <input type="color" value={themeStore.colors[key]} aria-label="{label} color" oninput={(e) => themeStore.setColor(key, e.currentTarget.value)} />
          <span>{label}</span>
        </label>
      {/each}
    </div>
    {#if themeStore.id === CUSTOM_ID}
      <label class="lrow"><input type="checkbox" checked={themeStore.light} onchange={(e) => themeStore.setLight(e.currentTarget.checked)} />Light colors (dark text, no stars)</label>
    {/if}
  </div>

  <div class="set-block">
    <h3>Note headings</h3>
    <p class="muted set-note">The color of each heading level in notes.</p>
    {#each headingColors.colors as c, i (i)}
      <label class="lrow hcolor">
        <input type="color" value={c} aria-label="Heading {i + 1} color" oninput={(e) => headingColors.set(i, e.currentTarget.value)} />
        <span style:color={c} style:font-weight="600">Heading {i + 1}</span>
      </label>
    {/each}
    <div class="set-actions"><button onclick={() => headingColors.reset()}>Reset colors</button></div>
  </div>

  <div class="set-block">
    <h3>Workspace</h3>
    <p class="muted set-note">Everything lives in one folder: your subjects with their notes, dates, tasks, files and pictures, plus your settings (theme, layout, snippets). Open that folder from any Vega, or from a synced cloud folder, and it comes up exactly as you left it.</p>
    <div class="set-actions">
      <button onclick={() => useFolder('open')} disabled={switching}>Open another folder…</button>
      <button onclick={() => useFolder('move')} disabled={switching}>Move the workspace to a new folder…</button>
    </div>
    {#if workspace}<p class="muted set-path">Folder: {workspace}</p>{/if}
  </div>

  <div class="set-block">
    <h3>Pictures</h3>
    <p class="muted set-note">Pictures live in each subject's hidden <code>.images</code> folder. When no note uses a picture any more it is moved to the <b>Unused images</b> folder, where it stays until you delete it. Undo still brings a picture back.{unused ? ` Unused now: ${unused.count} (${size(unused.bytes)}).` : ''}</p>
    <div class="set-actions">
      <button onclick={openUnused}>Open the unused images folder</button>
      <button onclick={deleteUnused} disabled={!unused?.count}>Delete unused pictures…</button>
    </div>
  </div>

  <div class="set-block">
    <h3>Backup</h3>
    <p class="muted set-note">Vega saves a backup automatically once a day and keeps the last 7{backupFolder ? ', plus a copy in your folder (the last 30)' : ''}. Automatic backups cover your data, not attached files; a manual export includes them.</p>
    <div class="set-actions">
      <button onclick={() => store.exportBackup()}>Export backup…</button>
      <button onclick={() => store.importBackup()}>Import backup…</button>
      <button onclick={chooseFolder}>{backupFolder ? 'Change daily backup folder…' : 'Also back up daily to a folder…'}</button>
      {#if backupFolder}<button onclick={stopFolder}>Stop backing up to that folder</button>{/if}
    </div>
    {#if backupFolder}<p class="muted set-path">Folder: {backupFolder}</p>{/if}
    {#if backupPath}<p class="muted set-path">Automatic backups: {backupPath}</p>{/if}
  </div>

  <div class="set-block">
    <h3>Keyboard shortcuts</h3>
    <Shortcuts />
  </div>
</section>

{#if showSnippets}
  <SnippetsEditor onclose={() => (showSnippets = false)} />
{/if}
