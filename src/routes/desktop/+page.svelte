<script lang="ts">
  // One widget panel on the desktop: draws the HTML and CSS the module handed over, passes clicks on to it, and lets the
  // panel be dragged by anything marked data-drag. Nothing here knows what a widget is.
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { onMount } from 'svelte';

  const id = getCurrentWindow().label.replace(/^dw-/, '');
  let root: HTMLDivElement;
  let css = $state('');

  async function load() {
    const c = await invoke<[string, string] | null>('desktop_content', { id });
    if (!c) return;
    root.innerHTML = c[0];
    css = c[1];
  }
  const act = (e: MouseEvent) => {
    const a = (e.target as Element).closest('[data-act]');
    if (a) void invoke('desktop_action', { id, action: a.getAttribute('data-act') });
  };
  // A move starts only once the mouse has moved with the button held: asked at the press itself, Windows can start it after
  // the button was let go and then never end it (the window froze on a single click).
  let press: { x: number; y: number } | null = null;
  const down = (e: MouseEvent) => {
    const t = e.target as Element;
    press = e.button === 0 && !t.closest('[data-act]') && t.closest('[data-drag]') ? { x: e.clientX, y: e.clientY } : null;
  };
  const move = (e: MouseEvent) => {
    if (!press) return;
    if (!(e.buttons & 1)) { press = null; return; }
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) { press = null; void invoke('desktop_drag', { id }); }
  };
  onMount(() => {
    document.documentElement.classList.add('desktop-panel');
    void load();
    const off = listen('desktop:set', () => void load());
    return () => void off.then((f) => f());
  });
</script>

<svelte:window onmousemove={move} onmouseup={() => (press = null)} />
<svelte:head>{@html `<style>html.desktop-panel,html.desktop-panel body{background:transparent!important;overflow:hidden}html.desktop-panel body::before,html.desktop-panel body::after{display:none}</style>`}</svelte:head>
{@html `<style>${css}</style>`}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div bind:this={root} onclick={act} onmousedown={down}></div>
