<script lang="ts">
  // The title bar Vega draws itself where the system's was taken away (Windows: see tauri.windows.conf.json), in the
  // theme's colors. Where the window still has its own bar this draws nothing.
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { onMount } from 'svelte';
  import Logo from './Logo.svelte';

  const win = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? getCurrentWindow() : null;
  let custom = $state(false);
  let maximized = $state(false);

  onMount(() => {
    if (!win) return;
    let off: (() => void) | undefined;
    const sync = () => win.isMaximized().then((m) => (maximized = m)).catch(() => {});
    win.isDecorated().then((d) => {
      custom = !d;
      document.documentElement.classList.toggle('has-titlebar', custom);
      if (custom) { void sync(); void win.onResized(sync).then((u) => (off = u)); }
    }).catch(() => {});
    return () => { off?.(); document.documentElement.classList.remove('has-titlebar'); };
  });
</script>

{#if custom && win}
  <header class="titlebar" data-tauri-drag-region>
    <div class="tb-name" data-tauri-drag-region><Logo size={16} /><span data-tauri-drag-region>Vega</span></div>
    <div class="tb-btns">
      <button class="tb-btn" aria-label="Minimize" title="Minimize" onclick={() => win.minimize()}>
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M0 5.5h10" stroke="currentColor" fill="none" /></svg>
      </button>
      <button class="tb-btn" aria-label={maximized ? 'Restore' : 'Maximize'} title={maximized ? 'Restore' : 'Maximize'} onclick={() => win.toggleMaximize()}>
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor">
          {#if maximized}<path d="M2.5 2.5V0.5h7v7h-2M0.5 2.5h7v7h-7z" />{:else}<rect x="0.5" y="0.5" width="9" height="9" />{/if}
        </svg>
      </button>
      <button class="tb-btn tb-close" aria-label="Close" title="Close" onclick={() => win.close()}>
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M0 0l10 10M10 0L0 10" stroke="currentColor" fill="none" /></svg>
      </button>
    </div>
  </header>
{/if}

<style>
  .titlebar {
    position: fixed; top: 0; left: 0; right: 0; z-index: 200; height: var(--tb); display: flex; align-items: stretch; justify-content: space-between;
    background: rgba(var(--sidebar-rgb), 1); border-bottom: 1px solid var(--line); color: var(--muted); user-select: none;
  }
  .tb-name { display: flex; align-items: center; gap: 8px; padding-left: 12px; font-size: .78rem; letter-spacing: .04em; flex: 1; }
  .tb-btns { display: flex; }
  .tb-btn {
    width: 46px; height: 100%; padding: 0; border: 0; border-radius: 0; display: grid; place-items: center;
    background: none; color: var(--muted); transition: background .12s, color .12s;
  }
  .tb-btn:hover { background: rgba(var(--accent-rgb), .14); color: var(--text); }
  .tb-close:hover { background: var(--danger); color: #fff; }
</style>
