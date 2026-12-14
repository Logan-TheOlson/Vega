---
title: Build: publishing modules (release pipeline and keys)
type: task
status: closed
assignee: logan
blocked-by: [012, 014]
---
## Question

Generate the separate modules key (secret kept by the user, public half embedded); `release.mjs` and `release.yml` build, sign and publish `.vegamodule` packages to the rolling `modules` release and write the signed `modules` section into `latest.json`. HITL for key handling. Done when a tagged release publishes a package the app installs.

## Resolution

Built and checked locally (uncommitted); the GitHub side has not run yet.

- **The key:** a separate modules key was generated; the secret half is at `~/.vega-keys/modules.key` (no password, mode 600), the public half is now in `src-tauri/modules.pub`, so a real build trusts it. **One step is yours:** add the secret's text as the GitHub secret `VEGA_MODULES_KEY` (Settings → Secrets → Actions). Back the key file up somewhere safe; losing it means new modules cannot be published until an app release carries a new public half.
- **Scripts:** `scripts/modulepack.mjs` (plain, tested functions: a reproducible zip writer, the list entry, the counter, the merge into `latest.json`) and `scripts/publish-modules.mjs` (`pack <folder>` builds and signs the `.vegamodule` packages and the signed list; `publish [tag]` also puts the packages on the rolling `modules` release and the list in that release's `latest.json`). The counter is the time in seconds, so nothing has to be remembered to keep it rising.
- **Workflows:** `release.yml` gained a `modules` job after the installers are built (tagged releases only), which merges the list into the draft release's `latest.json`. A new `modules.yml`, run by hand, publishes module changes without a new app version; it is manual on purpose, so a push to master never changes what users are offered.
- **Checks:** 6 script tests (zip reads back exactly, same bytes every time, empty files, list entry, rising counter, merge keeps the rest) and a Rust test that a package made by the script unpacks and installs. A dry run on the real built `sketch` with the real key produced a package and list that the app's own code verified (key, counter, size, hash, signature) and installed.
- **Not covered:** the `gh` steps and both workflows have not run on GitHub (the draft-release lookup in particular needs a first real tagged release to confirm), and `sketch` is also published as a package, though the app bundles it. Raising a module's version in its manifest is what makes the app offer an update.
