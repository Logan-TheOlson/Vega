# 002: Loading downloaded module code under the Tauri CSP

Ticket: `tickets/002-research-loading-code-under-csp.md`
Date: 2026-12-14

## Question

How can Vega load JS (and CSS/assets) downloaded at runtime and stored in the app data dir, given the strict CSP and Tauri v2? Compare dynamic `import()` of asset-protocol or blob URLs, `script-src` changes, and the security cost of each.

## Short answer

1. Today's CSP blocks all of it. `script-src 'self'` matches only the app's own origin, so `import()` of an `asset:` URL or a `blob:` URL is blocked until `script-src` is widened.
2. Cheapest to build: enable the asset protocol, scope it to one modules folder, add `asset:` and `http://asset.localhost` to `script-src`, and `import(convertFileSrc(path))`. Relative imports between module files also work.
3. Best control: a Vega-owned custom URI scheme (`register_uri_scheme_protocol`) that serves module files from Rust and can check integrity on every read. It needs a small amount of Rust, and a `script-src` entry for the new scheme.
4. Weakest: `blob:` in `script-src`. It works, but `'self'` never matches `blob:`, and `blob:` lets any script in the page that can build a Blob run code. It also breaks relative imports from inside a module.
5. Do not use `'unsafe-eval'` or `'unsafe-inline'` for scripts to make loading work. Neither is needed for loading. `'unsafe-eval'` is only needed by code that itself calls `eval`/`Function` (the JSXGraph case below).
6. Whichever way modules are loaded, they run in the main window with the page's full privileges, including whatever IPC the window's capability grants. The trust question belongs to ticket 004; CSP is not a sandbox.

## Current setup (from the repo)

`src-tauri/tauri.conf.json`:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self' data:; connect-src ipc: http://ipc.localhost
```

- No `assetProtocol` block, so it is off by default. [Tauri config reference, `app.security.assetProtocol`: `enable` defaults to false, `scope` defaults to `[]`](https://v2.tauri.app/reference/config/)
- `src-tauri/capabilities/default.json` grants the `main` window: `core:default`, `core:window:allow-destroy`, `dialog:default`, `updater:default`, `process:allow-restart`. There is no `fs` plugin (see `src-tauri/Cargo.toml`: dialog, opener, updater, process only). File access today goes through Vega's own Rust commands (`src-tauri/src/files.rs`).
- `img-src` already allows `blob:` and `data:`; `script-src` does not.

## How Tauri treats the CSP

- CSP is only enforced if it is set in the config. At build time Tauri adds hashes for local scripts and nonces for styles and external scripts, so the config only holds app-specific sources. [Tauri CSP guide](https://v2.tauri.app/security/csp/)
- Source (tauri `manager/mod.rs`): `set_csp` appends script and style hashes to `script-src` and `style-src`; `replace_csp_nonce` fills the nonce placeholders in the HTML. Both run only if `dangerous_disable_asset_csp_modification` allows it (default `false`, meaning Tauri manages it). In dev builds `dev_csp` is used if set, otherwise `csp`. [source](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri/src/manager/mod.rs), [config reference](https://v2.tauri.app/reference/config/)
- Consequence: extra sources added to `script-src` in the config stay in the final policy next to Tauri's hashes. This follows from the code above; I did not run a build to confirm the final emitted string.
- For WebAssembly, the Tauri guide says to add `'wasm-unsafe-eval'` to `script-src`. [Tauri CSP guide](https://v2.tauri.app/security/csp/)
- Not confirmed from sources: on Linux the doc comment on `set_csp` says the policy is applied "to the asset HTML if needed", while on Windows/macOS it is returned as a response header. I could not confirm from the excerpt whether Linux uses a `<meta>` tag. Per CSP3 §3.3 a `<meta>` policy only affects content after the element. Worth a quick check on a real Linux build.

## What the CSP spec says that matters here

All from [CSP Level 3](https://www.w3.org/TR/CSP3/):

- `script-src` is the fallback for all script-like destinations; `script-src-elem` covers script requests and blocks. (§6.1.10, §6.1.11). Module fetches, including `import()`, are script requests, so they are checked against `script-src`. I read this from the spec's descriptions; the detail of the pre/post-request check (§6.7.1.1, §6.7.1.2) was not in the text I could read.
- `'self'` matches same-origin URLs, but if the URL's scheme is `blob` the match fails ("Does Not Match"). (§6.7.2.8 step 4). So `blob:` must be listed as its own scheme source.
- Scheme source such as `asset:` matches any resource with that scheme (§2.3.1). Non-HTTP(S) schemes must be listed explicitly unless they match the page's own scheme (§1.3).
- `'unsafe-eval'` governs `eval()` and `Function()`. Without it they throw `EvalError`. (§4.4.1). MDN says the same, plus string arguments to `setTimeout`/`setInterval`. [MDN script-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src)
- `worker-src` falls back through `child-src`, `script-src`, `default-src` (§6.8.3). Matters if a module wants a Web Worker: it needs a source that script-src allows.
- `blob:` and `data:` documents inherit a copy of the creator's policy (§7.8).
- `'strict-dynamic'`: trust from a nonce/hash on a root script propagates to scripts it loads, and allowlists, `'self'` and `'unsafe-inline'` are then ignored. MDN warns it makes the policy less secure because trusted scripts that create script elements from XSS-able input are no longer protected. [MDN script-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src), [MDN CSP guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP). I did not find a primary source that settles how `'strict-dynamic'` interacts with Tauri's injected hashes, so I do not recommend it as the answer.

## Options

### A. `import()` of an asset-protocol URL

Mechanics:

- Enable `app.security.assetProtocol` with `"enable": true` and a narrow `scope`, for example the modules folder under app data. [config reference](https://v2.tauri.app/reference/config/), [convertFileSrc docs](https://v2.tauri.app/reference/javascript/api/namespacecore/)
- Add the origins to the CSP. The Tauri docs' example allows `asset:` and `http://asset.localhost`. The latter is the form Windows and Android use. [convertFileSrc docs](https://v2.tauri.app/reference/javascript/api/namespacecore/)
- Load with `import(convertFileSrc(absPath))`. That helper takes a path (default protocol `asset`) and returns a webview-loadable URL.
- Needed CSP changes: `script-src 'self' asset: http://asset.localhost`. Also `style-src` for `<link rel=stylesheet>` from the same origins (inline `<style>` already works through `'unsafe-inline'`), and `img-src`/`font-src` for module assets. The asset protocol also needs `connect-src` only if a module uses `fetch` against it.
- Handler behavior (tauri `protocol/asset.rs`): the path must be inside `scope` or the response is 403; it sets `Content-Type` from `MimeType::parse`; it sets `Access-Control-Allow-Origin` to the window origin; it supports range requests; it sets no `Cache-Control` or `X-Content-Type-Options`. [source](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri/src/protocol/asset.rs)
- MIME: `.js` and `.mjs` map to `text/javascript`, `.css` to `text/css`, `.json` to `application/json`; text types use the extension. `.wasm` comes from content sniffing and the tests expect `application/wasm`. [source](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri-utils/src/mime_type.rs). The HTML spec's module fetch step branches on JavaScript MIME type, so the correct type matters; if no branch matches the module fails to load. [HTML spec, fetch a single module script](https://html.spec.whatwg.org/multipage/webappapis.html#fetch-a-single-module-script)
- Relative imports (`import './chart.js'`) and relative `new URL(..., import.meta.url)` resolve against the asset URL, so a multi-file module works unchanged. This follows from module specifier resolution against the importing module's URL (MDN `import()` page: resolution follows the same algorithm as static `import`). [MDN import()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import)

Security cost:

- Adding `asset:` to `script-src` means any file under the scope can run as script. The scope is the whole trust boundary, so it must be the modules folder only, never `$APPDATA/**`. The scope must not be reachable by anything that can write arbitrary files, such as notes, pictures or imported attachments.
- The webview cannot write to the scope by itself (no `fs` plugin here), so writes stay in Rust. That is good: the download and verify step can live in one Rust command.
- Scope is checked at request time, not at download time. A file swapped after verification would load. Mitigation is checking at read time, which only option C does.
- A Tauri docs note: on Linux, media elements load `asset://` URLs through a GStreamer plugin, so the scope does not restrict playback there. That concerns media only, not scripts. [config reference](https://v2.tauri.app/reference/config/)

### B. `import()` of a `blob:` URL

Mechanics: read the file in Rust (or with the `fs` plugin), build a `Blob` of type `text/javascript`, `URL.createObjectURL`, then `import(url)`. Needs `script-src` to include `blob:`.

Costs:

- `'self'` never matches `blob:` (CSP3 §6.7.2.8), so `blob:` has to be listed. Listing it allows any script in the page that can create a Blob to execute it. This is a larger hole than A, where code must exist as a file in a scoped folder.
- Relative imports inside the module do not work: the base URL is the blob URL. A module would have to be one self-contained file, or Vega would need to rewrite imports or use an import map. (Inference from how module resolution works, not verified in a test.)
- MDN calls the fetch-text-then-blob pattern "semantically not the same as dynamic import" and notes it can bypass user-agent behavior like CSP. [MDN import()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import)
- Blob contents are created in the page, so integrity can be checked at the moment of creation: bytes read, hashed in JS or Rust, then wrapped. Good for TOCTOU, but the check lives in page JS.
- Pro: no asset protocol, no scope, no extra URL origins, and it works the same on every platform. Vega already allows `blob:` for images.

### C. Vega-owned custom URI scheme (recommended to evaluate)

Mechanics: in `src-tauri`, `Builder::register_uri_scheme_protocol("vega-mod", handler)` (or the async variant). The handler maps the request path to a file in the modules folder, rejects traversal, checks an integrity record, and returns the bytes with `Content-Type: text/javascript` (or `text/css`, `application/wasm`). [Builder docs](https://docs.rs/tauri/latest/tauri/struct.Builder.html)

- URL form per platform: `vega-mod://localhost/<path>` on macOS, iOS and Linux; `http://vega-mod.localhost/<path>` on Windows and Android by default (`https` if `use_https_scheme` is set). Both forms go in the CSP. The docs also warn that the page's Origin differs per platform when a server enforces CORS. [Builder docs](https://docs.rs/tauri/latest/tauri/struct.Builder.html)
- CSP: `script-src 'self' vega-mod: http://vega-mod.localhost` plus matching `style-src`, `img-src`, `font-src` as needed.
- Relative imports work, as in A.
- Integrity: the handler can hash the bytes on every read against a manifest, so a file changed on disk after install is refused (closes the A gap). It can also add `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`, which the built-in asset protocol does not set.
- No asset-protocol scope, no `fs` plugin permissions.
- Cost: roughly one small Rust module, per-platform URL forms, and no cross-platform test yet. I did not find a primary source on how `'self'` treats a custom scheme, so the scheme is listed explicitly.

### D. Loosening `script-src` in other ways

- `'unsafe-inline'` for scripts: not needed to load a file. Defeats the point of CSP (MDN: "Developers should avoid `'unsafe-inline'`"). [MDN CSP guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
- `'unsafe-eval'`: not needed for loading. It re-enables `eval` and `Function` for everything in the page, and MDN says to avoid it. [MDN CSP guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
- Remote hosts (`https:` or a CDN) in `script-src`: the Tauri guide warns against remote content and says untrusted files add attack vectors. It also contradicts the "downloaded to app data" model. [Tauri CSP guide](https://v2.tauri.app/security/csp/)
- `dangerousDisableAssetCspModification`: turns off Tauri's hash/nonce handling. Do not do this for module loading. It is not needed. [config reference](https://v2.tauri.app/reference/config/)

### Reading files through the `fs` plugin instead of a URL

The `fs` plugin can read `$APPDATA` files from JS (`readFile`, `readTextFile`) when a permission and a scope both allow it. [fs plugin docs](https://v2.tauri.app/plugin/file-system/). It is only useful with option B, or for non-script assets that are fetched and turned into blob/data URLs. Adding it to the main window widens what page JS can read; a Rust command that returns bytes for one named module avoids that. Vega's existing pattern is Rust commands, so this fits.

## The JSXGraph finding (`jc.compile = false`)

Source: the project's own spike notes (`figure-blocks-plan.md` in the user's memory): JSXGraph 1.14.4 works under the strict CSP only with `JXG.Options.jc.compile = false`; otherwise JessieCode uses `eval` and every function graph is silently empty. This is not from an external primary source, and I did not re-run it.

What it means for loading downloaded code:

- A downloaded module that calls `eval` or `new Function` (directly or through a library) will fail under the current policy, and may fail silently, not loudly. The module contract (ticket 005) should say that modules must run under `script-src` without `'unsafe-eval'`, and the loader should surface `EvalError` or CSP violation events (`securitypolicyviolation`) as a visible module error, not an empty block.
- Fixing it per library (as with `jc.compile = false`) is the right pattern. Granting `'unsafe-eval'` to make one module work turns it on for the whole window.
- Wasm in a module needs `'wasm-unsafe-eval'` (Tauri CSP guide); that is narrower than `'unsafe-eval'` (MDN script-src).
- Worker-based modules need a `worker-src`/`script-src` source that covers the module's origin (CSP3 §6.8.3), and `blob:` workers would need `blob:` again.

## Comparison

| | A. asset protocol | B. blob: | C. custom scheme |
|---|---|---|---|
| New CSP sources | `asset:`, `http://asset.localhost` | `blob:` | `vega-mod:`, `http://vega-mod.localhost` |
| Config added | `assetProtocol` enable + scope | none (needs a read path, Rust command or `fs`) | none; Rust handler |
| Relative imports in module | yes | no | yes |
| What the CSP entry exposes | any file in the scoped folder | any Blob any page script builds | only what the handler serves |
| Integrity check at load time | no (scope check only) | yes, in page JS | yes, in Rust |
| Extra response headers | none set by Tauri | n/a | you choose |
| Effort | lowest | low | medium |
| Platform URL differences | `asset:` vs `http://asset.localhost` | none | same split as A |

## Things not settled

- Whether the Linux build gets the CSP by header or `<meta>`, and whether anything differs for `import()` there. Test on the real WebKitGTK build, since Vega is developed on Linux (CachyOS).
- Capabilities: the `main` window's permissions apply to everything running in it. I did not fetch Tauri's capabilities page, so I am stating it from general Tauri knowledge: a loaded module can call any IPC command the window can call, including Vega's own commands. Ticket 004 should treat this as the real trust boundary.
- Whether `'strict-dynamic'` could replace the allowlist approach given Tauri's injected hashes. Not verified.
- I did not run a spike: nothing here was tested in a running Tauri window.

## Sources

- Tauri CSP guide: https://v2.tauri.app/security/csp/
- Tauri config reference (security, assetProtocol): https://v2.tauri.app/reference/config/
- Tauri `convertFileSrc`: https://v2.tauri.app/reference/javascript/api/namespacecore/
- Tauri fs plugin: https://v2.tauri.app/plugin/file-system/
- tauri `Builder::register_uri_scheme_protocol`: https://docs.rs/tauri/latest/tauri/struct.Builder.html
- tauri source, asset protocol: https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri/src/protocol/asset.rs
- tauri source, CSP manager: https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri/src/manager/mod.rs
- tauri-utils MIME map: https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri-utils/src/mime_type.rs
- CSP Level 3: https://www.w3.org/TR/CSP3/
- MDN script-src: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
- MDN CSP guide: https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
- MDN `import()`: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import
- HTML spec, module script fetch: https://html.spec.whatwg.org/multipage/webappapis.html
