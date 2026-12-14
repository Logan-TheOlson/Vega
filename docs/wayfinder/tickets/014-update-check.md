---
title: Build: the single update check, signed `modules` section and auto-check switch
type: task
status: closed
assignee: logan
blocked-by: [010]
---
## Question

Rust command making one request to the extended `latest.json`; verify the `modules` signature and rollback counter; cache the result; replace the updater plugin's `check()` use (plugin only downloads the installer on click); Settings switch "Check for updates automatically"; package download, verify and install flow. Reference: Distribution and Trust tickets. Done when the app makes exactly one request per check and none with the switch off.

## Resolution

Built and checked (uncommitted). One check is one request, and the module list rides in it.

- **The check:** the Rust command `update_check` (`src-tauri/src/modules_net.rs`) makes one request to `latest.json` through the updater plugin. It reports a newer app (compared as versions), and reads a `modules` section: `{ payload, signature }`, where `payload` is the signed JSON text `{ counter, modules: [...] }`. The signature is checked against the modules key; a list whose counter is below the newest seen is refused. The last good list is kept in `modules/index.json` in the same signed form and checked again whenever it is read, so the cards and Settings know the list offline. A bad or missing list never stops the app update, and never removes the good list.
- **Getting a module:** `modules_install_from_index` finds the entry in the kept list, refuses newer API versions, downloads from GitHub over https only (a debug build can be pointed at a local address through environment variables, for trying this), then checks size, SHA-256 and signature, unpacks into a staging folder (no path leaving it, no links, caps on files and size), checks the manifest is the module, version and fences the list named, and installs through the same path as a folder install. Any failure changes nothing. The card's "Get module" now works, shows "Downloading…", and shows a failure on the card.
- **The switch:** Settings → About has "Check for updates automatically" (on by default, kept on this device). Off means no request is made by Vega on its own; "Check for updates" still works by hand. The app update itself is still fetched only when you press "Update" (that press asks the plugin for the installer's address once more).
- **Not done here:** the real modules key (`src-tauri/modules.pub` holds `UNSET`, and a build with no key refuses every list, which is the safe default) and the release workflow that signs the list belong to the release pipeline ticket. The per-module update buttons wait for the Modules page (the state is ready: `modules.updates`).
- **Checks:** 12 new Rust tests (signature accepted, other key, changed list, no key, counter floor, the file, the cache, version compare, allowed addresses, install good and bad, named module, bad archives) and TS tests for versions, updates and the switch; the full suite, `svelte-check`, the module type-check and the build are clean. In a real window against a local server with a throwaway key: the start-up check made exactly one request, the list verified and was cached, a note with a `demo` widget showed "Get module", pressing it downloaded and installed the module (the card then said it could not start, because my test module exported the wrong name, which also exercised that failure message), and with the switch off a launch made no request at all.
- **Not covered:** the wording and layout of the Downloading line (it shares the error line's red), and Windows and macOS.
