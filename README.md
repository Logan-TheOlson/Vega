# Vega ✦

A small, fast, space-themed productivity app: a calendar, tasks with due dates, and notes, grouped by subject.
Built with Tauri 2 (Rust) and Svelte 5.

## Features

- **Notes** in live Markdown: headings, lists, tables, code blocks, pictures (drag to resize), links, and maths with KaTeX (snippets, auto-fractions, matrices, chemistry).
- **Pen marks**: highlight, underline or box words with a pen; the marks follow the text and are kept inside the note file.
- **Sketches**: inline drawing blocks with pen, eraser, colors, zoom, pan, lock, and grid or dot backgrounds.
- **Figures**: graphs, geometry and things to drag, typed as GeoGebra-style commands (`f(x) = sin(x)`, `Circle(A, B)`, `Scatter(data)`, `Histogram(values)`, `Sphere(A, 2)`) in a `figure` block, in 2D or 3D; drag a point and its line in the note follows, or edit the list of commands beside it (like Desmos) or draw with the tool palette (click to place points, drag out segments, lines, circles, rectangles and midpoints) and the commands are written for you.
- **Import** PDFs and slides as pictures (`.pptx` needs LibreOffice).
- **Calendar, dates and tasks**: day, week and month views, repeats, quick add, and a timeline.
- **Search**, themes, custom snippets and keyboard shortcuts.

## Your data

Everything is plain files in a workspace folder (default `~/.local/share/app.vega.desktop/workspace/`, movable in Settings → Workspace): one folder per subject holding JSON for tasks and dates and `notes/<Folder>/<Title>.md` for notes, with pictures in a hidden `.images` folder. Other tools can read it. Settings → Workspace can back it all up to a zip.

## Develop

```bash
npm install
npm run tauri dev     # run the app
npm run check         # type-check
npm test              # frontend tests
cargo test --manifest-path src-tauri/Cargo.toml   # backend tests
npm run tauri build   # production bundle
npm run release:local # build and install ~/Applications/Vega.AppImage (Linux)
```

Linux needs WebKitGTK 4.1 (`webkit2gtk-4.1`). See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

## Layout

- `src-tauri/src/lib.rs`: Rust commands for the workspace files (atomic writes) and backups.
- `src/lib/model.ts`: data types, versioning and migrations. Bump `CURRENT_VERSION` and add a migration when the shape changes.
- `src/lib/store.svelte.ts`: reactive app state; every mutation queues a debounced save.
- `src/lib/*.svelte`: Calendar, Tasks and Notes panels.
- `src/lib/format/`: the live Markdown editor (decorations, commands, pictures, tables, sketch blocks and pen marks).
- `src/lib/ink.ts`, `sketch.ts`, `tablemd.ts`: pure, tested parsers for marks, sketch blocks and tables.
- `src/lib/latex/`: math in notes (live KaTeX, snippets, auto-fractions, Tab, matrices). Pure, tested modules plus the CodeMirror glue in `extensions.ts`.
- `src/app.css`: global theme and styles.

## Third-party code

The math editing in notes (snippets, auto-fraction, bracket sizing, Tab and matrix keys, and the default snippet set) is adapted from
[Obsidian Latex Suite](https://github.com/artisticat1/obsidian-latex-suite) by artisticat1, used under the MIT license.
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the license text and the other libraries.
