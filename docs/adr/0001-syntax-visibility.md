# Markdown syntax is invisible in normal mode, with one exception

Notes are stored as plain markdown, and the editor hides the syntax characters instead of changing the text. The visibility rules used to be split across several plugins, and they disagreed: emphasis and heading marks never revealed, while list markers, links and code fences revealed under the cursor. So the syntax leaked in some places and could not be edited in others.

Now one module, `src/lib/format/visibility.ts`, owns the answer.

- **Normal mode**: no syntax shows, whatever the cursor or selection is doing. There are two exceptions. Math shows its source while edited, because LaTeX is not markdown and has no other editor. A heading's `#`s show while the cursor is on its line, so its level can be seen and changed. Half-typed marks (a lone `*`) show until they parse; that is the one unavoidable leak.
- **Source mode**: the whole note is raw. It is the escape hatch for anything normal mode cannot edit (an image's alt text, the HTML formatting inside a table cell, math in a table cell).
- Anything whose markdown used to be edited by revealing it has its own editor instead: links (popover), tables (cells edited in place with a row and column menu), code blocks (language menu), pictures (drag to resize).
- Every node type the markdown parser can make is listed in `NODE_POLICY`. A test fails when a new node type is not classified.
- Backspace and Delete act on what you can see, and never leave a lone mark behind. Copying gives the visible text, with the markdown kept for pasting back into Vega.

Consequence: a cursor-reveal exception can only be added by editing `visibility.ts` and this record.
