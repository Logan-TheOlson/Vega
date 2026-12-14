---
title: The module contract (manifest and registration)
type: grilling
status: closed
assignee: logan
blocked-by: [001]
---
## Question

What does one module contain and register: manifest fields, fence language, editor extension, Insert-menu/toolbar entries, settings, CSS, bundled assets and libraries (JSXGraph), docs, version and app-API compatibility. What does core offer modules (the API surface) and what must a module never touch?

## Resolution

All eight proposals accepted.

- **Package:** a `.vegamodule` zip holding `manifest.json`, `main.js` (one self-contained ES bundle), `style.css`, `docs.md` (shown in the module list; `FIGURES.md` moves into the figure module) and an icon. It is unpacked into a folder at install.
- **Manifest vs code:** the manifest declares id, name, version, `apiVersion`, the fence name each widget owns, and its Insert-menu entry (label, icon, starter text). `main.js` default-exports `activate(host)` and returns the editor extensions. Core names neither `sketch` nor `figure` anywhere; the Insert menu is built from manifests.
- **Host object:** a module reaches the app only through one `host` object: CodeMirror state/view/commands (never bundled twice), the DOM helper, pinch and scroll-ownership registration (replacing the hard-coded selector), `focusState`, the colour mapper and theme variables, KaTeX, the Latex Suite snippets (replacing the `rowSnippets` global), and stroke geometry. A module bundles everything else (JSXGraph for figure).
- **Stroke geometry:** one copy, split out of `ink.ts` into a small core file, exposed on `host`. The pen-marks code stays in core.
- **Versioning:** one integer `apiVersion`, bumped only for breaking changes. A module needing a newer one is refused and greyed out in the module list with a prompt to update the app.
- **Fences:** each fence name belongs to exactly one module; installing a second claimant is refused.
- **Toggling:** enable/disable reconfigures the editor live, with no restart. Enable injects CSS and extensions, disable removes them and turns the widgets dormant, uninstall deletes the files.
- **Failure and limits:** a throwing `activate` or a CSP violation marks the module failed (widgets dormant, error shown in Settings), and nothing else breaks. Version one has no per-module settings and no module-to-module dependencies. Modules must not use `eval`.

Source facts: `research/003-sketch-figure-coupling.md`, `research/002-loading-code-under-csp.md`.
