# Windows widgets are panels the host opens, drawn from HTML the module gives

Vega shows its Tasks, Dates and Day on the Windows desktop, with the settings iNiR's widgets have, and a Task can be ticked there. Unlike iNiR (a separate program that reads files, ADR 0003), Vega draws these itself, so there is no outside program to share with.

- **A module, with a host seam.** The whole feature is the downloadable `windows` module (`modules/windows`), like `inir`. A module is JS in the main window and cannot open windows, so API 3 adds `host.desktop` (`src/lib/desktop.ts`, `src-tauri/src/desktop.rs`). Its interface is `sync(panels, keepRunning)`: the module hands over the full list of panels (id, place, size, HTML, CSS) and Rust makes the OS windows match. Clicks (`data-act`) and drags by the user come back as events.
- **Panels are dumb.** A panel window (`/desktop`) only draws the HTML and CSS it was given and passes on clicks. It runs none of the module's code, so there is one JS context, one copy of the data, and no second place that can fall out of step. What a widget looks like is pure functions (`faces.ts`) tested without a window.
- **The Snapshot is shared with iNiR.** `src/lib/snapshot.ts` builds the Snapshot for both adapters (iNiR as files, Windows as drawing). No note text is ever in it.
- **One catalog of settings.** `catalog.ts` lists each kind's options (size, scale, text size, colors, background, corner radius, border, rows shown, undo time, switches). It drives the defaults, the check of saved values and the settings form, so a new setting is one line.
- **Layout stays on this computer.** Widget places and settings are in the module's storage (`localStorage`), never the workspace, so Cloud sync does not carry one computer's desktop to another.
- **Tray.** While any widget is shown the module sets `keepRunning`: closing the main window (after its data is saved) hides it, and a tray icon (Open Vega, Quit Vega) keeps Vega and the widgets alive. With no widget, or the module off, closing quits as before.
- **Ticking with a short undo.** As in the iNiR widgets: a tick waits for an undo time (4 s by default) and then goes through `store.tick`, the same path as ticking in Vega. A tick can be taken back in that time by ticking again.

Consequences:
- **Not done:** blurred glass behind the panels (Windows acrylic through the window's effects), starting Vega at sign-in, widgets that show while Vega is not running, and showing the item when Vega is opened from a click.
- **Limit:** written and checked on Linux; the panel windows (transparent, behind other windows, off the taskbar) need a trial on a real Windows desktop.
