# 003: how `sketch` and `figure` are wired into the app today

Method: read the repo itself (the primary source here). Paths are relative to the repo root; `file:line` refs are from this worktree at HEAD (`ae2a2b2`). The `grep` sweep covered `src/`, `src-tauri/`, `scripts/`, `site/`, `docs/`, `package.json`, `vite.config.js`, `svelte.config.js`.

## Short answer

Both blocks are already close to modules. Each is one pure parse/serialize file plus one CodeMirror widget file, registered by one `StateField`, and inserted by one command. The whole core-facing surface is **7 touch points** (below). Almost everything else (about 1,500 lines of the 4,500 involved) is private to `figure`. The real coupling is a few small shared helpers, plus one misleading name: `ink.ts` holds both the pen *marks* feature and the *stroke* primitives that sketch uses.

## 1. Files that belong to each block

| Block | Pure logic (no editor) | Editor widget(s) | Other |
|---|---|---|---|
| sketch | `src/lib/sketch.ts` (51 lines), `src/lib/sketch.test.ts` | `src/lib/format/sketch.ts` (397) | CSS `src/app.css:1247-1283` |
| figure | `src/lib/figure.ts` (172), `figurebuild.ts` (212), `figuretex.ts` (172), `figuretools.ts` (175), `expr.ts`, `figure.test.ts` | `src/lib/format/figure.ts` (542), `figurelist.ts` (399), `figurelib.ts` (83), `figuremake.ts` (108), `figurebar.ts` (33), `figureinfo.ts` (46) | CSS `src/app.css:1285-1405` (about 120 lines), `docs/FIGURES.md` |
| ink (separate feature, not a block) | `src/lib/ink.ts` (165), `ink.test.ts` | `src/lib/format/inkmarks.ts` (44), `src/lib/InkLayer.svelte` (251), `src/lib/InkBar.svelte` (50) | CSS `src/app.css:1212-1227` |

`expr.ts` is only used by figure (`expr.ts:5` imports `figuretex`; `figurebuild.ts:1` imports `expr`), so it belongs in the figure group even though it sits at the top level.

## 2. The seams: every place core touches a block

Core files that name sketch or figure. This is the complete list (grep over all of `src/`, excluding the blocks' own files and `app.css`):

1. **Editor extension registration**: `src/lib/latex/extensions.ts:18-19` imports `figureField` and `sketchField`; `extensions.ts:291-292` puts them in the `noteExtensions` array (after `hideMarks`, before `tableField`). Also `extensions.ts:2` and `:275`: `rowSnippets.get = o.snippets` hands the Latex Suite snippets to figure's equation rows (see section 4).
2. **Insert commands**: `src/lib/format/commands.ts:9-10` imports `newFigureText` and `newSketchText`; `commands.ts:346-350` defines `insertFigure` and `insertSketch`, both as `insertBlocks(state, <text>)`. The new-block text is a plain fenced string (`figure.ts:41`, `sketch.ts:51`).
3. **Editor to toolbar plumbing**: `src/lib/NoteEditor.svelte:17` imports the two commands; `:192-193` passes `onsketch` and `onfigure` to the toolbar.
4. **Toolbar / Insert menu**: `src/lib/NoteToolbar.svelte:9` (props `onsketch`, `onfigure`), `:16-19` (docs), `:56-57` (the two icon paths), `:273-277` (the two menu items, inside the Insert popover). This is the only UI entry point; there is no settings entry, slash command or keybinding for either block.
5. **Pinch and scroll sharing**: `src/lib/format/scroll.ts:5` hard-codes the CSS selector `'.cm-sketch, .cm-figure-main'` for scroll ownership; `src/lib/format/pinch.ts` is a generic registry (`addPinchTarget`, `pinch.ts:46`) used by `sketch.ts:106` and `figure.ts:81`. The selector is the one place core names a block's CSS class.
6. **Markdown fence handling that blocks rely on** (not block-specific code, but behaviour that depends on the fenced format): `src/lib/latex/mathmode.ts:25-31` skips `$` math inside any ``` fence; `src/lib/format/live.ts:33,177,212` treats `FencedCode` as code (a code block styling pass). A block's widget replaces the fenced range wholesale, so the live preview never shows these. When a block is absent, a note falls back to this ordinary code-block rendering (see section 6).
7. **Typewriter scroll special case**: `src/lib/NoteEditor.svelte:66,78` comments and a heuristic (`at.bottom - at.top > v.defaultLineHeight * 3`) leave the caret alone when it sits on a tall block. It is generic (any tall block) but its comment names figure and sketch.

Not touched by either block (checked, no references): `model.ts` (apart from `ink`), `store.ts`, `search.ts`, settings, `Notes.svelte` (apart from passing `ink`), Rust (`src-tauri/src/*.rs`, no sketch/figure code; only the generic pinch bridge `lib.rs:52-79`), `tauri.conf.json`, `vite.config.js`, `svelte.config.js`, `scripts/release.mjs`, `scripts/install-local.sh`.

### How each block hooks the editor (the shape any module contract must cover)

- Both use the same pattern: a regex finds the fenced block in the doc text (`sketch.ts:39-49` `findSketches`, `figure.ts:29-38` `findFigures`), a `StateField<DecorationSet>` replaces each block with a block-level `WidgetType` (`format/sketch.ts:393-398`, `format/figure.ts:538-542`), and the widget writes edits back with `view.dispatch({changes})` using a `userEvent` of `input.sketch` / `input.figure` (`format/sketch.ts:186`, `format/figure.ts:179,489`).
- **Sketch** is replaced always (`Decoration.replace`, `format/sketch.ts:389`) and also supplies `atomicRanges` (`:396`). Its body is one line of JSON.
- **Figure** is replaced unless the cursor is inside it (`format/figure.ts:524-535`), then shows the source plus a live board (`editing` flag); it reads `focusState` (`format/focus.ts:10`) for that, so it depends on the core `trackFocus` extension (`extensions.ts:283`).
- **Figure only**: boards are parked and reused after scrolling away (`format/figure.ts:502-520`), and it lazy-loads JSXGraph at first draw (`format/figurelib.ts:34`), see section 4.
- The note text stays plain Markdown in both cases: a fenced block with info string `sketch` or `figure`. The block is therefore already "absent-safe" at the data level: without the extension registered, `markdown()` parses it as ordinary `FencedCode` (`live.ts:212` styles it as a code block with the fence tucked away unless the cursor is in it). So the "hidden behind an install prompt" behaviour is a new decoration, not a change of format.

## 3. Shared helpers: what each block needs from core

Sketch imports (from `src/lib/format/sketch.ts:1-9`):
- `@codemirror/commands` (`undo`), `@codemirror/state`, `@codemirror/view`: platform.
- `../ink`: `round1, simplify, strokePath, touches, type Stroke` (stroke geometry). **This is the main shared-code knot**: `sketch.ts:1` also imports `cleanStroke, round1, type Stroke` from `ink.ts`.
- `./inkmarks`: `cssColor` (maps `text`/`accent` to CSS variables, `inkmarks.ts:9`). One tiny function.
- `./pinch` (`addPinchTarget`), `./scroll` (`ownsScroll`), `./dom` (`el`).

Figure imports (from `src/lib/format/figure.ts:1-13` and siblings):
- `./focus` (`focusState`, `figure.ts:7`), `./pinch`, `./scroll`, `./dom` (core helpers).
- `katex`: `figurelib.ts:1` (sets `globalThis.katex` for JSXGraph, `:36`), `figurelist.ts:1,203` (renders equation rows). KaTeX is also a core dependency (`format/table.ts:2`, `latex/extensions.ts`, `NoteEditor`).
- `../latex/snippets` (`findSnippet`, `Compiled`, `figurelist.ts:2,47`) plus the `rowSnippets` indirection (`figurelist.ts:32`, set by `extensions.ts:275`): the equation rows reuse the note's Latex Suite snippets. This is the only place figure calls back into core's latex module, and the indirection is a global mutable, not a parameter.
- `jsxgraph` and its CSS, via dynamic `import()` at `figurelib.ts:34`. The CSS path is a relative `node_modules` path (`'../../../node_modules/jsxgraph/distrib/jsxgraph.css'`), so it is resolved by Vite at build time.
- No other imports of core data (no store, no model, no settings). Everything figure needs from the note is its own `body` string and `view.dispatch`.

Shared-by-both helpers and who else uses them:

| Helper | Used by | Verdict |
|---|---|---|
| `format/dom.ts` `el` (7 lines) | sketch, figure, figurebar | trivial, core |
| `format/pinch.ts` `addPinchTarget` | sketch, figure | core (and `onPinch` is also used by `FullCalendar.svelte:3`); depends on the Rust `pinch` event (`lib.rs:52-79`) |
| `format/scroll.ts` `ownsScroll` | sketch, figure | core, but has the hard-coded selector (`scroll.ts:5`); should take owners from registration |
| `format/focus.ts` `focusState` | figure only | core (set by `trackFocus`) |
| `format/inkmarks.ts` `cssColor` | sketch (and InkLayer) | one line; move with ink or duplicate |
| `ink.ts` stroke functions | sketch, InkLayer | see below |
| KaTeX | figure, table, core math | core |
| `latex/snippets` | figure rows | core, via `rowSnippets` |

### The `ink.ts` knot

`src/lib/ink.ts` mixes two things:
- **Stroke primitives** (used by sketch): `Stroke` (`:6`), `cleanStroke` (`:33`), `round1` (`:74`), `simplify` (`:77`), `strokePath` (`:104`), `touches` (`:122`). Also used by `InkLayer.svelte:5` (`simplify`, `strokePath`, `round1`).
- **Marks feature** (core of the pen overlay, not a block): `Mark`, `InkDoc`, `parseInk`/`serializeInk`, `joinInk`/`splitInk` (`:51-63`), `resolveMark`, `gesture`/`wobble`/`isLoop`/`bounds`/`distToSegment`. `workspace.ts:19,92,96` imports `joinInk`/`splitInk`: marks live as a `<!-- vega-ink ... -->` comment at the end of the note file (`workspace.test.ts:76-84`), and `model.ts:40,164` carries `ink?: string` on `Note`. This is core data and stays in core whatever happens to sketch.

Sketch strokes and ink marks are different data: sketch strokes live inside the fenced block; marks live in the trailing HTML comment. They only share geometry code. `ink.ts:1-5` even says "Free-hand drawing lives in sketch blocks instead". The seam is: split `ink.ts` into a small stroke-geometry module that sketch owns (or that both import) and the marks code that stays in core. `InkLayer`'s use of `simplify`/`strokePath`/`round1` means those three would be needed by both sides, so either they stay in core, or the sketch module carries its own copy.

## 4. Figure-specific weight (what a downloaded module has to carry)

- **JSXGraph**: `package.json:34` (`"jsxgraph": "^1.14.4"`); the only importer is `format/figurelib.ts:34`, via `import('jsxgraph')`, so it is already a separate lazy chunk (the roughly 1 MB chunk the map mentions). Two workarounds are specific to the app's strict CSP (`tauri.conf.json:21`: `script-src 'self'`, no `unsafe-eval`): `JXG.Options.jc.compile = false` at `figurelib.ts:37` (JSXGraph's formula compiler uses `eval`), and the global `katex` assignment at `:36`. Both would need to survive in a downloaded module. See ticket 002 for the CSP question; this file only records where the dependency edge is.
- **Figure's own parser/model** is large and pure (`figure.ts`, `figurebuild.ts`, `figuretex.ts`, `figuretools.ts`, `expr.ts`) and is fully testable without an editor (`figure.test.ts`, 78 `it(` cases, imports at `figure.test.ts:1-9`). It has no imports from core.
- `docs/FIGURES.md` is user documentation for the figure syntax; `docs/TEST_NOTE.md:63-98` holds sample figure blocks used for manual testing; `README.md:21-22` and `site/index.html:42-56`, `site/media/figures.*`, `site/media/README.md:5-6` mention the features. These need editing if features become optional downloads (`README.md` states them as built in).
- `THIRD_PARTY_NOTICES.md:43` lists JSXGraph; it would move with the figure module.

## 5. CSS

All block CSS is in the single global stylesheet `src/app.css`, by class prefix:
- `.ink-*`: `app.css:1212-1227`.
- `.cm-sketch*`: `app.css:1247-1283` (about 37 lines).
- `.cm-figure*`, `.cm-selected`, `.jxgbox`: `app.css:1285-1405` (about 120 lines).
- No leakage found into other rules: the prefixes are clean, so each block's CSS is a contiguous range that could be lifted into the module as a string or file. Shared look-and-feel variables used (`--line`, `--accent-rgb`, `--bg`, `--raise`, `--muted`, `--hi`, `--field`) are core theme variables. `.cm-sketch-bar` and `.cm-figure-bar` are near-duplicates of each other, as are the popup/swatch styles (`.cm-sketch-bar .swatch`, `.cm-figure-swatch-opt`).
- Not to be confused: `app.css:1036` and `calendar.ts:103` `inkOn` are about calendar chip text colour, unrelated.

## 6. Settings, store, persistence, tests, docs

- **Settings**: nothing. There is no sketch/figure option (grep of `lib/*.ts`, `routes/`). Block defaults (sketch `h: 240`, `sketch.ts:23`; figure default view `figure.ts:24`) are code constants. The block-wide tool/colour for sketches is module state in `format/sketch.ts:20` (`tool = { name: 'pen', color: 'accent' }`), not saved.
- **Store/model**: nothing for blocks; they live in `note.body` as text. Only the ink marks use `Note.ink` (`model.ts:40`) and file serialisation (`workspace.ts:92-117`).
- **Search**: `search.ts:12-20` (`plainText`) does not strip fenced blocks, so a sketch's JSON and a figure's commands are searchable and can show up as snippets. With a module absent this behaviour stays the same; noted so a design decision (hide or not) can be made.
- **Export/files**: `workspace.ts` writes the body verbatim, so the text round-trips; blocks need no import/export code.
- **Rust**: no block code. `src-tauri/src/lib.rs:52-79` is the generic pinch bridge only.
- **Release**: `scripts/release.mjs` and `scripts/install-local.sh` contain no sketch/figure references; `package.json` scripts (`dev`, `build`, `dev:sandbox` at `:14`, `test`, `release`) are the only dev loop, with a single vitest run for everything (`"test": "vitest run"`).
- **Tests** (all vitest, all pure, none need a DOM):
  - sketch: `src/lib/sketch.test.ts` (parse, serialize, find, clamp).
  - figure: `src/lib/figure.test.ts` (78 cases; parse, plan, tex, tools).
  - ink: `src/lib/ink.test.ts` (marks, gestures, strokes, `splitInk`/`joinInk`) and `workspace.test.ts:76-84`.
  - No test imports the widget files in `format/sketch.ts` or `format/figure.ts`; the editor widgets are untested (verified manually, see memory notes about real-touchscreen checks). `format/commands.test.ts` does not mention `insertFigure` or `insertSketch`.

## 7. Natural seams and what core must provide

Seams, from cleanest to most tangled:

1. **Block data layer** (`sketch.ts`, and `figure.ts` plus its four helpers): already pure and self-contained. Moves as-is.
2. **Widget layer** (`format/sketch.ts`, `format/figure.ts` and friends): each registers exactly one `StateField` and nothing else. The only external registration points are `extensions.ts:291-292`.
3. **Insert entry points**: three places must become data-driven: `commands.ts:346-350`, `NoteEditor.svelte:192-193` and `NoteToolbar.svelte:56-57,273-277`. The toolbar icon paths and labels and the `newXText()` strings are all that a module has to declare to feed them.
4. **CSS**: two contiguous ranges in `app.css`, class-prefixed.
5. **The two core-owned helper hooks that name blocks**: `scroll.ts:5` (the selector) and the `NoteEditor.svelte:66-78` heuristic.

What core would have to keep or provide to both blocks (the "module host" surface), derived from the imports above:
- The CodeMirror libraries (`@codemirror/state|view|commands`) as shared runtime, not bundled twice.
- `el` (DOM helper), `addPinchTarget`, `ownsScroll` (with owners registered, not hard-coded), `focusState`/`trackFocus`.
- Colour mapping `cssColor` (`text` and `accent` to theme variables) and the theme CSS variables.
- KaTeX (figure rows and JSXGraph labels), plus the Latex Suite snippets for equation rows (currently reached through the `rowSnippets` global, `figurelist.ts:32`).
- The `insertBlocks` command (`commands.ts`) and the Insert menu slot, so a module can add an entry.
- A registration point for editor extensions (replaces the hard-coded array entries at `extensions.ts:291-292`).
- Stroke geometry (`ink.ts`: `simplify`, `strokePath`, `round1`, `touches`, `cleanStroke`) if sketch is to stay independent of the marks code: either exported from core to modules, or split into a separate file that sketch owns.

What neither block needs from core: store, model, settings, Rust commands, file system, workspace.

## 8. Facts that bear on the open map questions

- **One sector or three for figure?** The 2D/3D/plots split is not a code seam today. 2D and 3D share one widget (`format/figure.ts`, `is3d` flag at `app.css:1313,1380`; `make2d`/`make3d` at `figuremake.ts:18,42`), one parser and one command list (`figurebuild.ts:68` merges `SPEC` and `SPEC3`). Plots are just commands in the same grammar. Splitting would cut through `planFigure` and `COMMANDS`. JSXGraph is already one dynamic chunk for all three.
- **Sketch first**: sketch has no heavy dependency, no lazy chunk, and its only core entanglements are the stroke geometry in `ink.ts` plus `cssColor` in `inkmarks.ts`. It is the smaller extraction and a good first test of the module contract.
- **Load-bearing risk**: the widgets use `import` of CodeMirror classes from the host (`WidgetType`, `Decoration`, `StateField`); a downloaded module must share the host's instance of those classes (a second bundled copy would break `instanceof` checks inside CodeMirror). That is the main cross-module constraint the code shows, and ticket 002 and 005 should account for it.
- **Untested glue**: no automated test covers the widget files or the toolbar wiring, so any extraction will rely on manual checks in a real Tauri window (consistent with the memory notes) unless tests are added first.
