---
title: Research: loading downloaded module code under the Tauri CSP
type: research
status: closed
assignee:
blocked-by: []
---
## Question

How can the app load JS (and CSS/assets) downloaded at runtime and stored in the app data dir, given the strict CSP and Tauri v2? Compare dynamic `import()` of asset-protocol or blob URLs, `script-src` changes, and what each costs in security. Note the earlier JSXGraph finding (`jc.compile = false`). Findings: `research/002-loading-code-under-csp.md`.

## Resolution

Current `script-src 'self'` blocks all runtime-loaded code. Cheapest route: Tauri asset protocol scoped to the modules folder, plus `asset:` and `http://asset.localhost` in `script-src`, loaded with `import(convertFileSrc(path))`. Most controlled: a Vega-owned custom URI scheme that checks a hash on each read. `blob:` is weakest (relative imports fail). No sandbox either way: modules run with the window's capabilities, so trust belongs in the trust ticket. Modules must not use `eval`. Unverified in a real window: CSP delivery on Linux and `strict-dynamic` with Tauri's injected hashes. Details: `research/002-loading-code-under-csp.md`.
