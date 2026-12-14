---
title: Build: the dormant widget card
type: task
status: closed
assignee: logan
blocked-by: [011]
---
## Question

The compact atomic card with state-based buttons, the Show text toggle, copy giving real Markdown, fence-to-module lookup from the shipped index snapshot. Reference: the Placeholder ticket. Also cover the start-up gap: a note with a widget briefly shows its plain code block until its module has started (seen with sketch), so a module that is still starting shows as a "loading" card, not raw text. Done when disabling or removing a module turns its widgets into cards and re-enabling brings them back with no reload.

## Resolution

Built and checked (uncommitted). A widget whose module is not running now shows as a card.

- **Where:** `src/lib/modules/dormant.ts` (pure: which fences are dormant and why, finding fenced blocks, the state wording), `dormantfield.ts` (the editor field, the card and its bar) and `known.json` (the shipped snapshot of first-party modules, so a missing module can be named offline; a test keeps it in step with the sketch manifest). The card is part of the app, not a module.
- **Behavior:** a card replaces the whole block, and the caret skips it. Copy and cut give the real Markdown, and the file keeps its text. "Show text" turns it into a bar over the plain, editable block, and "Hide text" puts it back. Only fences owned by a known or installed module become cards; other code blocks are untouched.
- **States and buttons:** missing ("module not installed", Get module), switched off (Enable), starting (no button), failed (error shown, See Modules), made for a newer Vega (no button). The start-up gap is covered: before the installed modules have been read, a known module's widgets show as "starting".
- **Buttons that need later tickets:** Enable works now and brings the widget live at once. "Get module" appears once the update check can download a module, and "See Modules" once the Modules page exists; until then those two cards show their state without the button.
- **Checks:** 9 new tests (state derivation, fence finding, the cards as decorations, caret skipping, the shown text following edits); full suite, `svelte-check` and `tsc` for `modules/`, and the build are clean. In a real window with a throwaway data folder: a note saved with a sketch showed the "switched off" card with Enable and Show text; Show text revealed the raw block and Hide text hid it; Enable made the live sketch appear with no reload; with the module uninstalled the card said "module not installed" and the app did not reinstall it at launch; the note file kept its text throughout.
- **Not covered:** the "starting" card was not seen on screen (it is brief), and a real selection copy across a card was not tried (the card is a replace decoration over real text, which is how CodeMirror copies).
