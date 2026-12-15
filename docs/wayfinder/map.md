---
label: wayfinder:map
---
# Map: Modules, a downloadable widget system

## Destination

A **spec and a working build** of a module system for note widgets. `sketch` (drawing) and `figure` (graphing: 2D, 3D, plots) become self-contained, downloadable, toggleable modules that work fully featured once installed in a user's app. `sketch` is a default module (installed by default, uninstallable, choice kept across updates); `figure` and later widgets are downloaded from GitHub and toggled in Settings. Notes stay plain Markdown: with a module absent, its widget is hidden behind an install prompt (a dormant widget, same hiding approach as existing hidden Markdown), never lost.

## Notes

- Domain: Vega, a Tauri + Svelte notes app. Widgets are stored as fenced Markdown blocks (` ```sketch `, ` ```figure `) wired through `NoteEditor.svelte`, `NoteToolbar.svelte`, `src/lib/format/*`; JSXGraph is bundled and lazy-loaded; strict CSP.
- **Execution is in scope** (overrides "plan, don't do"): once the decisions are made, build slices are charted as `task` tickets here and carried out. No pull requests; stop at commit.
- Standing preference: modular, simple, efficient (see memory).
- Other blocks (tables, ink, images, PDF/slides) are converted later; the format must not rule them out.
- Distribution is GitHub only (releases + Pages), no server of our own.
- Research findings live in `docs/wayfinder/research/`; research agents do not push branches.

## Decisions so far

- [Name the module and its vocabulary](tickets/001-name-and-vocabulary.md): module, widget, module package `.vegamodule`, module list, installed/enabled, default module (sketch, uninstallable, choice kept across updates), dormant widget; see `GLOSSARY.md`.
- [Research: loading downloaded module code under the Tauri CSP](tickets/002-research-loading-code-under-csp.md): needs `script-src` changes; asset protocol (cheap) or custom scheme (hash-checked); no sandbox; modules must not use `eval`.
- [Research: how sketch and figure are wired into the app today](tickets/003-research-sketch-figure-coupling.md): four core touch points; absent module already degrades to a code block; `figure` is one module; module must share host CodeMirror.
- [The module contract (manifest and registration)](tickets/005-module-contract.md): zip package with manifest + `main.js`; everything through one `host` object; one integer `apiVersion`; one module per fence; live toggling; failures isolated; no module settings or dependencies in v1.
- [Behavior when a note's module is absent or disabled](tickets/006-missing-module-placeholder.md): compact atomic card ("dormant widget") with a state-based button, "Show text" toggle, real Markdown on copy, fence→module from a shipped index snapshot, only claimed fences become cards.
- [Trust model and integrity of downloaded modules](tickets/004-trust-and-integrity.md): first-party only; separate modules key; signature checked at install, hash re-checked on every load; signed index with last-good cache and rollback counter; failures never fall back; no sandbox promised.
- [Spike: load a module from disk in the real Tauri window](tickets/008-spike-load-module-in-tauri.md): custom `vegamod://` scheme with per-read hash check and CORS header works; asset protocol breaks relative imports and checks nothing; `blob:` out; CSP violations are catchable.
- [Distribution, install, update and Settings toggles](tickets/007-distribution-and-install.md): one check, one request to an extended `latest.json` with a signed `modules` section; rolling `modules` release; modules update only with an app update (changed at the Modules page); per-device files in app data; `sketch` installs by default offline; no telemetry, auto-check switch, modules cannot reach the network.
- [Build: module loader, `vegamod` scheme and live toggling](tickets/010-module-loader.md): built and checked in a real window; hash-checked scheme, `modules.json`, loader with isolated failures, editor slot; signature check moved to the update-check ticket.
- [Build: the `host` object and manifest-driven registration](tickets/011-host-and-contract.md): host with CodeMirror, helpers, strokes and snippets; scroll owners registered by widgets; manifest checked and recorded; `apiVersion` and fence rules enforced; Insert menu built from manifests. Hard-coded sketch/figure entries stay until their extraction.
- [Build: sketch as the default module](tickets/012-extract-sketch.md): `modules/sketch/` built by `npm run modules`; removed from core; carried in the app and installed on first launch unless uninstalled; shows in Insert from its manifest.
- [Build: the dormant widget card](tickets/013-dormant-widget.md): card replaces the block for fences owned by a known or installed module that is not running; Show text toggle, Enable works, start-up covered; Get module and See Modules buttons wait for the update check and Modules page.
- [Build: the single update check](tickets/014-update-check.md): one request per check brings the signed module list (counter, cache); modules install from it after size, hash and signature checks; Get module works; auto-check switch in Settings.
- [Build: publishing modules](tickets/015-release-pipeline.md): separate modules key (public half embedded); `publish-modules.mjs` packs, signs and publishes; tagged releases merge the list into latest.json, `modules.yml` publishes module-only changes by hand.
- [Build: figure as a downloadable module](tickets/016-extract-figure.md): figure moved to `modules/figure` (JSXGraph as a second file, CSS merged), removed from the app bundle; drew under the real CSP; Get module needs the first release.
- [Prototype: the Settings → Modules page](tickets/009-prototype-modules-settings-page.md): three layouts tried; C (installed, then get more) chosen; modules update only with a full app update.
- [Build: Settings → Modules page](tickets/017-modules-settings-page.md): built, with live switches, details and docs, Get, Reinstall, Uninstall; module updates are applied when the app update is downloaded; cards link into the page.

## Not yet specified

- Windows and macOS: Linux is proven end to end on the published v0.2.0 (update, Get Figure, graphs render). Waiting for you to run [the checklist](checklist-windows-macos.md) (it starts with the first real release). Anything that differs becomes a fix in the loader, scheme or bundling.

- Further widgets beyond sketch and figure (tables, ink, images, PDF/slides) become modules later; each needs its own look at what it shares with core.
- Whether a module's own format changes need a migration story (module version vs. note text).

## Out of scope

- Third-party authoring, a public marketplace, our own server.
- Converting tables, ink, images, PDF/slides (later effort).
