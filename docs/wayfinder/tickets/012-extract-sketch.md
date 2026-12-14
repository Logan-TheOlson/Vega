---
title: Build: sketch as the default module
type: task
status: closed
assignee: logan
blocked-by: [011]
---
## Question

Move `sketch` into a module (its own source folder, build to a `.vegamodule`, tests, CSS, docs), bundle that copy in the app and install it on first launch, record user removal in `modules.json`. Also sets up the dev loop: running and testing a module locally (including `dev:sandbox`). Done when sketch works as before, can be disabled and uninstalled, and is not reinstalled after an update.

## Resolution

Built and checked (uncommitted). Sketch is now a module in `modules/sketch/` and core no longer contains it.

- **The module:** `manifest.json`, `style.css` (moved out of `app.css`), `docs.md`, `src/main.ts` (`activate`), `src/widget.ts` (the old editor widget, using `host` for geometry, colors, pinch, scroll and the DOM helper) and `src/sketch.ts` (the block's text format), with its tests beside it (25 in `modules/`, including that its manifest is accepted and its starter text is an empty sketch). The bundle is about 21 KB.
- **Build:** `npm run modules` (`scripts/build-modules.mjs`) builds each module into `modules/<id>/dist` and copies the default ones to `src-tauri/default-modules/`; `npm run dev` and `npm run build` run it first. The build points a module's editor-library imports at the editor's own copy through `globalThis.__vegaCm`, which the app sets once, so module code imports `@codemirror/*` as normal. `npm run check` now also type-checks `modules/`. The loop is written up in `modules/README.md`.
- **Removed from core:** `sketchField` in the extensions array, `insertSketch`, the toolbar's Sketch item and prop, its icon, the `src/lib/sketch.ts` and `format/sketch.ts` files, and the `.cm-sketch` CSS. Sketch now appears in the Insert menu from its manifest. Stroke geometry stays in core (`strokes.ts`), used through the host.
- **First launch:** the app carries the built folder as a resource (`default-modules`). On startup it installs any default module that is missing, or older than the carried copy, unless the user uninstalled it; a newer carried copy keeps the on/off switch. 8 Rust tests cover this, including that a removed module stays removed after an update and an older carried copy never replaces a newer one. `build.rs` creates the folder so `cargo test` works before the first module build.
- **Checks:** full suite (711), `svelte-check` and `tsc` on `modules/`, and `npm run build` all clean. In a real window with an empty data folder: the app installed `sketch` by itself, the Insert menu listed Sketch, and choosing it inserted a sketch that rendered as the module's widget (canvas, toolbar and menu). A probe module did the clicking, so the pen itself was not tried.
- **Known, for the dormant-widget ticket:** at startup a note with a sketch briefly shows the plain code block until the module has started; the dormant widget's "loading" state should cover that. In the Insert menu, module entries now come after Figure.
- **Not done here:** uninstall and re-enable from a real UI (the Modules page), drawing with a real pen or touchscreen, and Windows and macOS (resource lookup uses Tauri's resource folder, which differs by platform).
