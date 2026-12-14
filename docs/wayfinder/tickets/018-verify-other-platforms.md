---
title: Task: verify the `vegamod` scheme on Windows and macOS
type: task
status: open
assignee: logan
blocked-by: [010]
---
## Question

HITL: needs a Windows and a macOS machine (or CI runners). Check the URL form (`http://vegamod.localhost` on Windows), CORS, and `strict-dynamic` with Tauri's injected hashes. Record any difference in the loader.

The checklist to run is [checklist-windows-macos.md](../checklist-windows-macos.md): it needs a published release first (its Part 1), then Windows and macOS machines. This ticket stays open until you have run it and reported what differed.
