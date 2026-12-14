# Third-party notices

## Obsidian Latex Suite

Vega's math editing in notes (the default snippet set, and the behavior of auto-fractions, bracket
sizing, Tab, and matrix shortcuts) is adapted from **Obsidian Latex Suite**:
<https://github.com/artisticat1/obsidian-latex-suite>

Adapted from the project's source as of commit `84aad3191ad872fbe6dffdc0427de5e53b2d9bf3`
(the default snippets, the snippet variables, and the auto-fraction, auto-enlarge-brackets, tabout and
matrix-shortcut features). It has been reimplemented for a different editor and renderer (CodeMirror 6 with
KaTeX, outside Obsidian), so it is not a copy of that code, and any mistakes are Vega's.

Its license, which requires this notice to be kept with copies or substantial portions of the work:

```
MIT License

Copyright (c) 2022 artisticat1

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Libraries

Vega also depends on open-source libraries, each under its own license (see their packages):
CodeMirror 6 (MIT), KaTeX (MIT), JSXGraph (MIT or LGPL-3.0, used under MIT; it ships inside the downloadable Figure module, not the app), Svelte (MIT), Tauri (MIT or Apache-2.0).
