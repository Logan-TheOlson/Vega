---
title: Build: Settings → Modules page
type: task
status: closed
assignee: logan
blocked-by: [009, 014]
---
## Question

Build the page the prototype settled on, wired to the real install, update, enable and uninstall flows. Done when every state in the Distribution ticket can be reached from the UI.

## Resolution

Built and checked (uncommitted): `src/lib/ModulesPage.svelte`, under Settings → Modules (variant C).

- **The page:** "Installed" lists each module with its icon, name, version, an on/off switch (live, no restart) and a details arrow (description, the module's own docs, any error, which widgets it adds, Uninstall; Reinstall when it failed and the list has it). "Get more" lists what the module list offers that is not installed (size, description, Get) plus the first-party modules this Vega knows of, which wait for the update check. States shown: starting, could not start (with the reason), made for a newer Vega, needs a newer Vega to get, downloading, and the reason a download failed.
- **Updates ride with the app (your correction):** the page says modules update together with Vega, and shows "Version X comes with the next Vega update" on a module the list has a newer version of. When you press Update on the app's banner, the installer downloads and then the installed modules are brought up to date from the list; one that fails is named in a message and stays as it was, and never holds the app back. A module made for a newer module API is allowed into that update and waits, switched on, for the new app after restart. `sketch` still updates from the copy bundled in the app. There is no per-module update button. The release workflow `modules.yml` therefore matters for adding new modules or fixing a list; installed ones change only at an app update.
- **Cards link in:** a dormant card's "Get module" downloads when the module list has it, otherwise opens this page on that module (highlighted and opened); "See Modules" on a failed card opens it too.
- **Checks:** full suite (738), `svelte-check`, the build and the 45 Rust tests pass (new: the update form of install, and the rule on newer API versions). In a real window against a local server: opening a note with a figure widget and pressing "Get module" opened Settings → Modules with Figure highlighted ("needs the update check", as the list had none for it); the list showed Demo and pressing Get installed it and moved it to Installed; Sketch's details showed its docs.
- **Not covered:** the app-update path end to end (the installer download needs a real signed release; the module part is covered by the install command's tests and the flag test); the docs are shown as plain text; the layout was seen in a narrow window only.
