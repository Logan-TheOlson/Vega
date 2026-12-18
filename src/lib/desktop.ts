import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** Opens a web address in the user's browser. Nothing to do if it fails. */
export const openLink = (url: string): Promise<void> => invoke<void>('open_link', { url }).catch(() => {});

/** A small window on the desktop: where it is, how big, and what it shows (HTML and the CSS for it). Ids are letters, digits and hyphens. */
export type Panel = { id: string; x: number; y: number; w: number; h: number; html: string; css: string };

/** The module's way to the desktop (see `desktop.rs`). */
export const desktop = {
  /** Makes the desktop's panels exactly `panels`. `keepRunning`: Vega stays in the tray when its window is closed. */
  sync: (panels: Panel[], keepRunning: boolean) => invoke<void>('desktop_sync', { panels, keepRunning }),
  /** Brings Vega's main window forward. */
  openApp: () => invoke<void>('desktop_show_main'),
  /** Called when something marked `data-act="name"` in a panel is clicked. Returns what stops it. */
  onAction: (fn: (id: string, action: string) => void) => listen<[string, string]>('desktop:action', (e) => fn(e.payload[0], e.payload[1])).then((off) => off),
  /** Called when the user drags a panel (`x`, `y` in pixels). Returns what stops it. */
  onMoved: (fn: (id: string, x: number, y: number) => void) => listen<[string, number, number]>('desktop:moved', (e) => fn(e.payload[0], e.payload[1], e.payload[2])).then((off) => off)
};
