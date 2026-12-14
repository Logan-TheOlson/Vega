---
title: Research: how sketch and figure are wired into the app today
type: research
status: closed
assignee:
blocked-by: []
---
## Question

Map every place `sketch` and `figure` touch the rest of the app: editor extensions, toolbar/Insert menu, commands, live-preview hiding, settings, store, CSS, tests, shared helpers (`ink.ts`, KaTeX, pinch/scroll), docs. Identify natural seams and the shared code both would need from core. Findings: `research/003-sketch-figure-coupling.md`.

## Resolution

Core touches the blocks in only four places (extensions array, insert commands, toolbar wiring, one scroll selector). Without the extension a block already falls back to a plain fenced code block. `ink.ts` mixes stroke geometry (sketch) with marks (core). `figure`'s 2D/3D/plots share one widget and parser, so it is one module. A downloaded module must share the host's CodeMirror. Details: `research/003-sketch-figure-coupling.md`.
