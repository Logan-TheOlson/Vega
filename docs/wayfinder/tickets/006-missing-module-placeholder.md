---
title: Behavior when a note's module is absent or disabled
type: grilling
status: closed
assignee: logan
blocked-by: [005]
---
## Question

A block whose module is not installed or is disabled is hidden like existing hidden Markdown, with an install prompt. Settle the look, what the text does on edit/copy/export/search, offline behavior, and what happens when the module is turned back on.

## Resolution

All seven proposals accepted (you only commented on Q6, so I took the rest as yes).

- **Look:** one compact card replaces the whole block: module icon, widget kind, a one-line state (e.g. "Figure widget · module not installed") and one action button. Text hidden, no thumbnail.
- **Reaching the text:** the card is atomic (the caret skips it). A "Show text" toggle reveals the raw fenced block as a normal editable code block, and hides it again.
- **Copy, cut, delete:** copy and cut give the real fenced Markdown. Backspace or Delete removes the whole widget and is undoable.
- **Button by state:** not installed → "Get module" (says so when offline); installed but disabled → "Enable"; failed → "See Modules" (shows the error); needs a newer app → "Update Vega". When the module comes on the card becomes the live widget at once, with no reload and the text untouched.
- **Fence → module:** looked up in the cached module list. The app ships a snapshot of that index so first-party names work offline. A fence the list knows but cannot name shows a generic "Unknown widget" card.
- **Which fences:** only fences claimed by a module in the index or installed become cards; ordinary code fences stay plain code blocks. Accepted "for now": revisit if third-party modules are ever allowed.
- **Search and export:** unchanged; the hidden text is still searched and exported verbatim.
