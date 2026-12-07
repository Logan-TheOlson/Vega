# Vega ✦

A small, fast, space-themed productivity app: a calendar, tasks with due dates, projects, and notes, grouped by subject.
Built with Tauri 2 (Rust) and Svelte 5.

## Install

Download the latest installer from the [Releases page](https://github.com/Logan-TheOlson/Vega/releases): Windows `.exe` or `.msi`, Linux `.AppImage`, `.deb` or `.rpm`.
The builds are not code-signed yet, so Windows may show a SmartScreen warning: choose **More info**, then **Run anyway**.

Vega checks for new versions on start (and every few hours). When one is out, a box at the bottom right offers **Update**; it downloads, then waits for you to choose **Restart now**. You can also check in Settings → About. The Windows installers and the AppImage update themselves; the `.deb` and `.rpm` do not (download a newer one).

## Features

- **Notes** in live Markdown: headings, lists, tables, code blocks, pictures (drag to resize), links, and maths with KaTeX (snippets, auto-fractions, matrices, chemistry).
- **Pen marks**: highlight, underline or box words with a pen; the marks follow the text and are kept inside the note file.
- **Sketches**: inline drawing blocks with pen, eraser, colors, zoom, pan, lock, and grid or dot backgrounds.
- **Figures**: graphs, geometry and things to drag, typed as GeoGebra-style commands (`f(x) = sin(x)`, `Circle(A, B)`, `Scatter(data)`, `Histogram(values)`, `Sphere(A, 2)`) in a `figure` block, in 2D or 3D; drag a point and its line in the note follows, or edit the list of commands beside it (like Desmos) or draw with the tool palette (click to place points, drag out segments, lines, circles, rectangles and midpoints) and the commands are written for you.
- **Import** PDFs and slides as pictures (`.pptx` needs LibreOffice).
- **Today**: a page for what needs attention now. A day line across the top (dates, tasks due at a time, where now is, what is next, and when the day is done, a few words from the history of astronomy), what is overdue and due today, projects in progress, the notes you worked on last, a week strip and what is coming up, and a bar to add anything.
- **Calendar, dates and tasks**: day, week and month views, repeats, quick add, tasks with due dates and times, and a timeline.
- **Projects**: a task done in steps. Steps get dates spread evenly from now to the deadline (and again when steps or the deadline change); change any date by hand and it stays. The task list shows the next step, progress and whether you are on track.
- **Search**, themes, custom snippets and keyboard shortcuts.

The figure commands are written up in [docs/FIGURES.md](docs/FIGURES.md).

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

### Releasing

```bash
npm run release -- 0.2.0   # sets the version everywhere, commits and tags v0.2.0
git push --follow-tags     # the Release workflow builds the installers into a draft GitHub release
```

The workflow signs the updates with the key in the `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` repository secrets (the public half is in `src-tauri/tauri.conf.json`; keep a backup of the private key, since without it installed copies can no longer update) and attaches `latest.json` for the app to read. When the jobs pass, open the draft on GitHub and publish it (updates are only offered from a published release). Pushes and pull requests also run the checks and tests (CI).

### Troubleshooting

Touchpad pinch (zoom the calendar, a sketch or a figure) is reported by the app on Linux and read from Ctrl+wheel events elsewhere. If a pinch does nothing, press Ctrl+Shift+Alt+P and pinch: a panel lists the events the page receives, which shows what the system is sending.

## Layout

- `src-tauri/src/lib.rs`: Rust commands for the workspace files (atomic writes) and backups.
- `src/lib/model.ts`: data types, versioning and migrations. Bump `CURRENT_VERSION` and add a migration when the shape changes.
- `src/lib/store.svelte.ts`: reactive app state; every mutation queues a debounced save.
- `src/lib/*.svelte`: the Today page, Calendar, Tasks and Notes panels, and the subject pages.
- `src/lib/update.svelte.ts`, `updates.ts`, `UpdateBanner.svelte`: finding, downloading and installing a new version.
- `src/lib/today.ts`, `dayline.ts`, `labelrow.ts`, `quotes.ts`, `project.ts`: pure, tested logic for the Today page, the day line and its names, and projects (progress, status, spreading dates).
- `src/lib/format/`: the live Markdown editor (decorations, commands, pictures, tables, sketch blocks and pen marks).
- `src/lib/ink.ts`, `sketch.ts`, `tablemd.ts`: pure, tested parsers for marks, sketch blocks and tables.
- `src/lib/latex/`: math in notes (live KaTeX, snippets, auto-fractions, Tab, matrices). Pure, tested modules plus the CodeMirror glue in `extensions.ts`.
- `src/app.css`: global theme and styles.

## License

Vega is free to use, read and modify for any noncommercial purpose (personal use, study, research, hobby projects, and use by schools, charities and government bodies) under the [PolyForm Noncommercial License 1.0.0](LICENSE). Selling it, or using it in a commercial product or service, is not allowed without a separate license. The source is available, but this is not an OSI-approved open-source license. Versions up to and including 0.1.6 were released under the MIT license.

## Third-party code

The math editing in notes (snippets, auto-fraction, bracket sizing, Tab and matrix keys, and the default snippet set) is adapted from
[Obsidian Latex Suite](https://github.com/artisticat1/obsidian-latex-suite) by artisticat1, used under the MIT license.
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the license text and the other libraries.
