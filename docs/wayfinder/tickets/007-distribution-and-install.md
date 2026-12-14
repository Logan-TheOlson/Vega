---
title: Distribution, install, update and Settings toggles
type: grilling
status: closed
assignee: logan
blocked-by: [004, 005, 008]
---
## Question

GitHub-only: layout of releases/index, how the app fetches the index and a module, offline use, updates and app-version compatibility, storage location, `sketch` pre-installed (removable?), and the Settings list with install/enable/disable.

## Resolution

All proposals accepted; the privacy rules below were your addition and replace the first drafts of the fetch-timing and offline questions.

- **One check, one request:** the app has exactly one update check. It makes one request to one file, the existing `latest.json`, now extended with a signed `modules` section. That single response carries the new app version, the module versions and the module list. A small Rust command makes the request (the updater plugin's `check()` returns nothing when the app is current, so it cannot carry module data); the updater plugin is used only to download the app installer when the user clicks Install. Opening Settings → Modules and pressing a dormant widget's button read the cached result and never request anything themselves.
- **Index contents:** one entry per module: id, name, description, latest version, `apiVersion` needed, fence names owned, package URL, SHA-256 and size, and the icon, plus a counter that only goes up. The `modules` section is signed with the modules key (see the trust ticket).
- **Packages:** published as assets on a rolling GitHub release tagged `modules`, separate from app releases and not tied to app version tags.
- **Updates (changed later, at the Modules page choice):** modules update only together with a full app update. There is no per-module update button. Pressing Update on the app downloads the installer and then brings the installed modules up to date from the list; the old version stays until the new one has downloaded and passed its checks, and one that fails stays as it was.
- **Install flow:** download, verify signature and hash, unpack to `modules/<id>/<version>/`, then enable. Any failure leaves everything unchanged and shows the error in the row.
- **Where files live:** the app data folder (`modules/<id>/<version>/` plus a `modules.json` with installed and enabled state, hashes and the user's choices). Per device, not in the notes workspace.
- **Default module:** `sketch` installs on first launch from the copy bundled in the app, so it works offline. `modules.json` records if the user removes it, and updates never reinstall it; getting it back is a normal install.
- **App upgrades:** when the app's `apiVersion` rises, installed modules built for the old one are marked "Needs update" and their widgets go dormant until updated.
- **Privacy:** the only network traffic is that one check and downloads started by a click, both from github.com. No telemetry; a request carries nothing beyond a plain GET (no ids, no installed-module list). Icons and docs travel inside the index or package, so nothing loads remote assets. A new Settings switch, "Check for updates automatically" (on by default), turns the app's network use off entirely until the user presses Check.
- **Modules cannot phone home:** the CSP `connect-src` stays closed and `host` offers no network function. Future integrations are separate reviewed features, never something a module gets.
- **Offline or auto-check off:** everything installed works as normal. The module list shows the last cached result, and install and update buttons, including a dormant widget's "Get module", say "needs internet" and are disabled.
