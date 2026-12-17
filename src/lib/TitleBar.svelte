<script lang="ts">
  // The title bar Vega draws itself where the system's was taken away (Windows: see tauri.windows.conf.json), in the
  // theme's colors. Where the window still has its own bar this draws nothing.
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { onMount, type Snippet } from 'svelte';
  import Logo from './Logo.svelte';
  import { titlebar } from './windowbar.svelte';

  /** `collapsed`: the sidebar is shown as icons only, so the name folds away with it. `tools`: the buttons that sit beside the name. */
  let { collapsed = false, tools }: { collapsed?: boolean; tools?: Snippet } = $props();

  const win = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? getCurrentWindow() : null;
  let custom = $state(false);
  let maximized = $state(false);

  // Whether the window is maximized is read from its size on the page, never by asking the app from a resize event:
  // while the window is being moved Windows runs its own loop, and an answer that needs the app's main thread then
  // waits on a thread that is busy moving the window (the window froze).
  const looksMaximized = () => window.outerWidth >= screen.availWidth - 2 && window.outerHeight >= screen.availHeight - 2;

  // Moving the window starts only once the mouse has really moved with the button held. Asking Windows to start a move at the
  // press itself (what data-tauri-drag-region does) can start it after the button was already let go, and then the move
  // never ends: a single click froze the window.
  let press: { x: number; y: number } | null = null;
  const onBar = (e: MouseEvent) => !(e.target as Element).closest('button');
  const down = (e: MouseEvent) => { press = e.button === 0 && e.detail === 1 && onBar(e) ? { x: e.clientX, y: e.clientY } : null; };
  const move = (e: MouseEvent) => {
    if (!press || !win) return;
    if (!(e.buttons & 1)) { press = null; return; }
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) { press = null; void win.startDragging(); }
  };
  const dbl = (e: MouseEvent) => { if (onBar(e)) void win?.toggleMaximize(); };

  onMount(() => {
    if (!win) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const sync = () => { clearTimeout(wait); wait = setTimeout(() => (maximized = looksMaximized()), 120); };
    win.isDecorated().then((d) => {
      custom = !d;
      titlebar.custom = custom;
      document.documentElement.classList.toggle('has-titlebar', custom);
      if (custom) { maximized = looksMaximized(); window.addEventListener('resize', sync); }
    }).catch(() => {});
    return () => { clearTimeout(wait); window.removeEventListener('resize', sync); document.documentElement.classList.remove('has-titlebar'); titlebar.custom = false; };
  });
</script>

<svelte:window onmousemove={move} onmouseup={() => (press = null)} onblur={() => (press = null)} />
{#if custom && win}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_static_element_interactions -->
  <header class="titlebar" onmousedown={down} ondblclick={dbl}>
    <div class="tb-name">
      <Logo size={18} /><span class="tb-title" class:folded={collapsed}>Vega</span>
      {#if tools}<div class="tb-tools">{@render tools()}</div>{/if}
    </div>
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
  .tb-name { display: flex; align-items: center; gap: 8px; padding-left: 12px; font-size: .95rem; font-weight: 600; letter-spacing: .03em; color: var(--text); flex: 1; min-width: 0; }
  .tb-title { display: inline-block; max-width: 120px; overflow: hidden; white-space: nowrap; transition: max-width .22s var(--ease), opacity .15s var(--ease); }
  .tb-title.folded { max-width: 0; opacity: 0; }
  .tb-tools { display: flex; align-items: center; gap: 2px; margin-left: 6px; font-weight: 300; }
  .tb-tools :global(.sbtoggle) { margin-left: 0; }
  .tb-btns { display: flex; }
  .tb-btn {
    width: 46px; height: 100%; padding: 0; border: 0; border-radius: 0; display: grid; place-items: center;
    background: none; color: var(--muted); transition: background .12s, color .12s;
  }
  .tb-btn:hover { background: rgba(var(--accent-rgb), .14); color: var(--text); }
  .tb-close:hover { background: var(--danger); color: #fff; }
</style>
