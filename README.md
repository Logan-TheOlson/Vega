# Vega ✦

A small, fast, space-themed productivity app: calendar, tasks with due dates, and notes.
Built with Tauri 2 (Rust) and Svelte 5. Data is stored locally in `vega.json` in your app data folder.

## Develop

```bash
npm install
npm run tauri dev     # run the app
npm run check         # type-check
npm test              # frontend tests
cargo test --manifest-path src-tauri/Cargo.toml   # backend tests
npm run tauri build   # production bundle
```

Linux needs WebKitGTK 4.1 (`webkit2gtk-4.1`). See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

## Layout

- `src-tauri/src/lib.rs`: Rust commands to load and save the data file (atomic writes).
- `src/lib/model.ts`: data types, versioning and migrations. Bump `CURRENT_VERSION` and add a migration when the shape changes.
- `src/lib/store.svelte.ts`: reactive app state; every mutation queues a debounced save.
- `src/lib/*.svelte`: Calendar, Tasks and Notes panels.
- `src/app.css`: global theme and styles.
