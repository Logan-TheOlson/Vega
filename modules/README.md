# Modules

Each folder here is one module: a self-contained piece of Vega (a kind of widget in notes) that works fully once installed.
See `GLOSSARY.md` for the words, and `docs/wayfinder/` for how the system was decided.

```
modules/<id>/
  manifest.json   id, name, version, apiVersion, and the widgets it adds (fence, label, icon, starter text);
                  a module with no widgets gives `icon`, and may ask for `access.config` (folders of the user's config folder)
  src/main.ts     export const activate = defineModule((host, own) => …) (see modules/sdk)
  style.css       its look (added when it is switched on, removed when off)
  docs.md         shown in the module list
```

- **The host.** A module reaches the app only through the `host` object given to `activate` (`src/lib/modules/host.ts`).
  Import the editor libraries (`@codemirror/state`, `/view`, `/commands`) as usual: the build points them at the editor's own
  copy. Everything else a module needs it bundles itself.
- **The SDK** (`modules/sdk`) holds what modules share: `defineModule` (the `activate` function: `own(undo)` collects what to undo when the module is switched off, so there is no hand-made `dispose`), `heldHost` (a `host` usable from any file once `activate` has set it) and `onlyOn` (for a module made for one kind of computer). It is plain code bundled into each module; the module API itself (`host.ts`) is unchanged.
- **API 2** adds, for a module that works with the notes' data rather than a widget: `host.app` (`ready`, `data` copies, `onSaved`, `tick`), `host.files` (its own folder, and the config folders its manifest asked for; enforced in `module_files.rs`), `host.storage` (small per-module settings) and `host.settings.panel` (its part of its details in Settings → Modules). `modules/inir` is the example: it also carries non-code files (`widgets/`, bundled as text with `import.meta.glob`).
- **API 3** adds `host.desktop` (`sync(panels, keepRunning)`, `onAction`, `onMoved`, `openApp`): small windows behind everything on the desktop, drawn from HTML and CSS the module gives, and Vega kept in the tray while any is shown. `modules/windows` is the example (see `docs/adr/0004-windows-widgets.md`).
- **Build:** `npm run modules` builds each module into `modules/<id>/dist` (what a package will hold). The default modules
  (listed in `scripts/build-modules.mjs`) are also copied to `src-tauri/default-modules/`, which the app carries and installs on
  first launch. `npm run dev` and `npm run build` do this first. A dev build (`dev:sandbox`, `release:dev`) carries every module, so
  your edits show up in it: raise the module's `version` in its `manifest.json` (the app installs a carried module only when it is newer).
- **Work on one:** edit, run `npm run modules`, then restart the app (a module is read when the app starts, or when it is
  switched off and on). Tests sit beside the source and run with `npm test`; `npm run check` also type-checks `modules/`.
- **Rules:** no `eval`; no network; a fence belongs to one module; raise `apiVersion` only to a version the app has.

## Publishing

`npm run modules` builds every module. `node scripts/publish-modules.mjs pack <folder>` makes the signed `.vegamodule` packages and the
signed module list in a folder (set `VEGA_MODULES_KEY` to the text of the modules key). In GitHub, a tagged app release does the rest
(the `modules` job in `release.yml`), and **Actions → Modules → Run workflow** publishes module changes without a new app version.
Raise a module's `version` in its `manifest.json` when you change it; the app only offers an update to a higher version.

The modules key is separate from the app's update key. Its secret half lives in `~/.vega-keys/modules.key` (and as the GitHub secret
`VEGA_MODULES_KEY`); `src-tauri/modules.pub` is the public half the app checks against. Losing the secret means new modules cannot be
published until an app release carries a new public half.
