---
title: Trust model and integrity of downloaded modules
type: grilling
status: closed
assignee: logan
blocked-by: []
---
## Question

Downloaded modules are executable code. Open from the first round: first-party only (published by Vega), hash- or signature-pinned? How is the index itself trusted, and does the format leave room for third parties later without enabling them now?

## Resolution

All seven proposals accepted.

- **Publisher:** only Vega publishes in version one, and the app accepts only modules signed by Vega's modules key. The package keeps `signature` and `publisher` slots so more trusted keys could be added later with no format change.
- **Key:** a separate minisign-style modules key (not the app updater's); its public half is embedded in the app. A leaked or rotated modules key does not touch app updates.
- **Verification:** signature checked at install on the `.vegamodule` and on the index. `main.js`'s hash is recorded at install and re-checked on every load; the loader verifies before executing.
- **Index:** signed with the modules key; unsigned or badly signed indexes are rejected. The app keeps the last good index for offline and unreachable-GitHub cases, and a counter that only increases blocks rollback.
- **Failure:** a bad signature or hash marks the module failed (widgets dormant, "Failed integrity check" with a reinstall button). The app never falls back to running it.
- **Honesty:** modules run with the main window's powers, so a signature proves who published it and that it is unmodified, not that it is safe. Settings and docs say "published by Vega" and promise no sandbox.
- **Default module:** `sketch` ships inside the app and is covered by the app's own update signature. Its later updates arrive as signed modules.
