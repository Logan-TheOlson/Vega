---
title: Build: module loader, `vegamod` scheme and live toggling
type: task
status: closed
assignee: logan
blocked-by: []
---
## Question

Rust `vegamod` custom scheme with a per-read hash check and CORS header; CSP `script-src` gains `vegamod: http://vegamod.localhost`; `modules.json` (installed/enabled/removed-by-user); load, enable and disable through an editor Compartment, with CSS injected and removed; failures isolated, CSP violations surfaced; signature check at install. Reference: the spike (removed from the tree; kept at the git tag `spike-prototypes`, folder `spike/PROTOTYPE-module-loading/`), tickets Trust and Contract. Done when a hand-placed test module loads, toggles live, and is refused when its file is changed.

## Resolution

Built and checked. Changes (uncommitted): `src-tauri/src/modules.rs` (new), `src/lib/modules/` (new: `loader.ts`, `modules.svelte.ts`, `host.ts`, `dynamic.js`, tests), plus small edits to `lib.rs`, `Cargo.toml`, `tauri.conf.json`, `latex/extensions.ts`, `NoteEditor.svelte`, `+page.svelte`.

- **Rust:** the `vegamod` scheme serves `/<id>/<version>/<file>` only for files recorded at install, checking each file's SHA-256 on every read (403 if changed, 404 for anything unregistered or climbing out), with the CORS header. `modules.json` in the app data folder holds installed modules, their on/off switch, per-file hashes and a `removed` list. Commands: `modules_state`, `modules_install_folder` (the install step the later package flow reuses after checking the signature), `modules_set_enabled`, `modules_uninstall`, `modules_verify`.
- **CSP:** `script-src` and `style-src` gained `vegamod: http://vegamod.localhost`.
- **App side:** `ModuleLoader` starts enabled modules in the background, isolates failures (explains them: changed file, blocked by policy, or the module's own error), re-fetches on every start, and queues toggles. Editors take a module's extensions through a `moduleSlot` compartment, so changes apply to open editors with no restart. The `host` object carries `apiVersion` and the shared CodeMirror (`cm.state`, `cm.view`); the rest is ticket *The `host` object*.
- **Checks:** 5 Rust tests and 11 new TypeScript tests; the full suite (702) passes. In a real production-style window (separate throwaway data folder): a seeded module loaded, received the host, its stylesheet applied under the real CSP, and `eval` inside it was blocked; after a byte was appended to its `main.js` on disk, the app refused to run it.
- **Not done here:** the package signature check at install belongs to the *update check* ticket (it owns the package install flow). Live toggling is unit-tested but not seen in a real window, since there is no toggle UI until the Modules page; an editor was not open in the window check, so the compartment is covered by a unit test only. Windows and macOS stay with the platform-verification ticket.
