---
title: Build: the `host` object and manifest-driven registration
type: task
status: closed
assignee: logan
blocked-by: [010]
---
## Question

Split stroke geometry out of `ink.ts` (marks stay in core); the `host` object (CodeMirror, `el`, pinch, scroll-owner registration replacing the hard-coded selector, `focusState`, colour mapper, KaTeX, snippets replacing the `rowSnippets` global, geometry); Insert menu and toolbar built from manifests; fence ownership check; `apiVersion` check. Reference: the Contract ticket and `research/003-sketch-figure-coupling.md`. Done when core no longer names `sketch` or `figure` in code.

## Resolution

Built and checked (uncommitted). The mechanism is complete; the hard-coded sketch and figure entries are left for their extraction tickets, so "core names neither" is finished there, not here.

- **Stroke geometry:** split out of `ink.ts` into `src/lib/strokes.ts` (types, cleaning, thinning, drawing paths, eraser hit test). `ink.ts` keeps only the marks on text and imports from it. One copy, exposed on the host.
- **Host object** (`src/lib/modules/host.ts`, `apiVersion` 1): `cm` (state, view, commands), `el`, `pinch.addTarget`, `scroll.registerOwner` and `scroll.owns`, `focus` (field, touches), `color.css`, `katex`, `snippets` (current, find), `strokes`, `insert.blocks`. A module gets nothing else.
- **Scroll owners:** the hard-coded `.cm-sketch, .cm-figure-main` selector is gone from `scroll.ts`; each widget registers its own selector.
- **Snippets:** the `rowSnippets` global moved from the figure files to core as `noteSnippets` (the host reads it). The figure's own code keeps using it until it becomes a module.
- **Manifest** (`manifest.ts`): id, name, version, `apiVersion`, and widgets (fence, label, icon path, starter text that begins with its fence), checked strictly. The app records the manifest at install.
- **Compatibility and ownership:** a module needing a newer `apiVersion` gets status `incompatible` ("made for a newer Vega") and is not started. A fence belongs to one module: install is refused in Rust, and the loader also fails a second claimant at start.
- **Insert menu:** running modules' widgets appear in the toolbar's Insert menu, built from their manifests, using the existing `insertBlocks`.
- **Checks:** 6 Rust tests; the full TypeScript suite passes (709, 18 of them for modules); `svelte-check` and `npm run build` are clean. In a real window (throwaway data folder) a seeded module with a manifest was started and used the host's KaTeX, stroke geometry, color mapping and DOM helper.
- **Not covered:** the Insert-menu entry was not clicked in a real window; its look is covered by `svelte-check` and the build only.
