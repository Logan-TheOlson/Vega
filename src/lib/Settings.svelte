<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { open } from '@tauri-apps/plugin-dialog';
  import { store } from './store.svelte';
  import { layoutStore } from './layout.svelte';
  import { PANELS, PANEL_LABELS } from './layout';
  import Shortcuts from './Shortcuts.svelte';
  import SnippetsEditor from './SnippetsEditor.svelte';
  import { snippetStore } from './latex/snippetStore.svelte';
  import { headingColors } from './headings.svelte';

  let showSnippets = $state(false);

  /** Everything you set up rather than use: how subject pages are laid out, backups, and the keyboard shortcuts. */
  let backupPath = $state('');
  let backupFolder = $state<string | null>(null);
  onMount(async () => {
    try { backupPath = await invoke<string>('backup_dir'); } catch { /* shown without the path */ }
    try { backupFolder = await invoke<string | null>('get_backup_folder'); } catch { /* none set */ }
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
