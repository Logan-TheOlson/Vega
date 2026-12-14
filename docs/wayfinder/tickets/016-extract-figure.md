---
title: Build: figure as a downloadable module
type: task
status: closed
assignee: logan
blocked-by: [012, 015]
---
## Question

Move `figure` (parser, widget files, JSXGraph with its CSP workarounds, CSS, `FIGURES.md` as `docs.md`, tests) into a module; remove it from the app bundle; update `README.md`, `site/`, `THIRD_PARTY_NOTICES.md`, `TEST_NOTE.md`. Done when a fresh install shows a dormant figure card and one click installs it fully featured.

## Resolution

Built and checked (uncommitted). `figure` is now a module in `modules/figure/` and is no longer part of the app.

- **What moved:** the parser, builder, TeX, tools and expression code, the editor widget (`widget.ts`), list, bar, info and board-making files, the tests (all 78 figure tests run unchanged from the module), the stylesheet (taken out of `app.css`) and `docs/FIGURES.md` (now the module's `docs.md`). The module reaches the app only through the host: element helper, pinch, scroll ownership, focus, KaTeX and the note's snippets. It adds no new host functions.
- **Removed from the core:** the `figureField` registration, `insertFigure`, the toolbar's Figure item and prop, and JSXGraph from the app bundle (it is now a dev dependency used only to build the module; the app build no longer contains it). `known.json` names `figure`, so a fresh install shows its card.
- **JSXGraph in a module:** it loads as a second file next to `main.js` (about 1.3 MB, served and hash-checked like the rest). The build script now merges any CSS a module's code imports (here JSXGraph's) into its `style.css`. The formula compiler stays off (its `eval` is not allowed), and KaTeX comes from the host.
- **Docs:** README and the site link to the module's docs, the third-party notice says JSXGraph ships in the Figure module, and the test note says figures need the module.
- **Checks:** full suite (737), `svelte-check` and the module type-check are clean; the app build succeeds. In a production-style build with the real CSP and a throwaway data folder: a note with a figure fence showed "Figure · module not installed · Get module" with only `sketch` installed; with the module installed, the figure drew its axes, the sine curve, points and rows with no CSP violations, and the Insert menu listed Figure.
- **Not covered:** the full "Get module" download of this module from GitHub (it needs the release pipeline to have run once, and the GitHub secret); the module is 1.4 MB unpacked and was not timed for load; dragging points, sliders and 3D were not exercised in the new location (their code is unchanged and its tests pass); `figure` is not in `DEFAULT`, so a user who had figures before this update sees cards until they install the module.
