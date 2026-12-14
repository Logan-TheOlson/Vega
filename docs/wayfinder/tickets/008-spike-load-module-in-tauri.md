---
title: Spike: load a module from disk in the real Tauri window
type: prototype
status: closed
assignee: logan
blocked-by: []
---
## Question

Does a module file in the app data dir load and run in a real Tauri window (not just the browser) via the asset protocol and via a custom scheme? Check CSP delivery on Linux, `strict-dynamic` with Tauri's injected hashes, relative imports between module files, and that a CSP violation is surfaced. Pick the loader. Link the spike as an asset. See `research/002-loading-code-under-csp.md`.

## Resolution

Prototype: `spike/PROTOTYPE-module-loading/` (throwaway, uncommitted; run `bash run.sh`, results in its `out/`). Ran in a real Tauri v2 window on Linux (WebKitGTK), twice: the app's current CSP, then `script-src` opened for `asset:` and `vegamod:`.

- **Baseline CSP blocks everything** (asset, custom scheme, `blob:`). Each block fires a `securitypolicyviolation` event (`script-src-elem`), so the loader can surface CSP failures. CSP is delivered by header, not a `<meta>` tag.
- **`blob:` stays blocked** with no `blob:` in `script-src`, so it is out.
- **Asset protocol:** a single-file module loads. A relative import fails, because `convertFileSrc` encodes the path into one segment, so `./helper.js` resolves to `asset://localhost/helper.js`. It does no integrity check (inferred from how it works, not tested here).
- **Custom `vegamod://` scheme: works fully.** Relative imports load, the module's injected CSS applies, and `eval` inside the module throws `EvalError` and is reported as a violation. A module file changed on disk after install is refused by the scheme's hash check (HTTP 403). It needs `Access-Control-Allow-Origin: *` on responses, because module scripts are fetched with CORS (without it: "Cross-origin script load denied").
- **Decision:** load modules through a Vega-owned `vegamod` custom scheme that verifies the module's recorded hash on every read, and add `vegamod: http://vegamod.localhost` to `script-src`. This fits the trust ticket's verify-on-every-load.
- **Not verified:** the Windows and macOS URL forms (`http://vegamod.localhost` on Windows) and the `strict-dynamic` interaction. The module worked with Tauri's injected hashes on Linux. Both go to the build.
