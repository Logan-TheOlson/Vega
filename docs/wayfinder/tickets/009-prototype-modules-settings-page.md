---
title: Prototype: the Settings → Modules page
type: prototype
status: closed
assignee: logan
blocked-by: []
---
## Question

How should the module list look and behave: rows with name, version, size, state (installed, enabled, failed, needs a newer app), toggle, install, uninstall, update, the module's docs, and the error from a failed module? Include the dormant widget prompt's link into this page. Link the prototype as an asset.

## Resolution

Prototyped three layouts on stub data (A plain list, B list and details, C installed then get more) in the Settings page, switchable with a bar and the arrow keys. **C was chosen.** The prototype is kept apart in `spike/PROTOTYPE-modules-settings/`, with a note on how to bring it back; main has only the built page.

Your correction at the choice: **modules update only with a full app update**, not one by one. That replaces the earlier "manual update per module" decision (see Distribution): there is no Update or Update all button anywhere.
