# Checklist: modules on Windows and macOS

Everything about modules was built and checked on Linux. This list is what is left to check on **Windows** and **macOS**, and on GitHub itself. Each item says what you do and what you should see. Tick them off; anything that differs is what to tell me (the failure text on the card or in the page is usually enough).

Use an **installed build** (the setup `.exe` or `.msi` on Windows, the app from a build on macOS), not only `tauri dev`: the content security policy is only enforced in a built app, and the bundled Sketch is found differently there. Use a copy of your notes you don't mind, or a fresh workspace.

## Done on Linux (2026-12-15)

Part 1 below is done: v0.2.0 was released and published, the `modules` job ran, and on the Linux install the app updated to 0.2.0, Figure was fetched with Get from GitHub, and figures draw. Items A to D are therefore proven on Linux only; E (a second release) is still untested anywhere.

## Part 1: on GitHub, once (not platform-specific, and it comes first because Part 2 needs it)

Modules reach a computer only through a published release, so there is nothing to Get until this is done.

- [ ] Add the secret `VEGA_MODULES_KEY` in GitHub: Settings → Secrets and variables → Actions → New repository secret. Its value is the whole text of `~/.vega-keys/modules.key` on this Linux machine. Back that file up somewhere safe too.
- [ ] Make a release the usual way (`npm run release -- X.Y.Z`, then `git push --follow-tags`). When the Release workflow finishes, its new **modules** job should be green, and the draft release's `latest.json` should now contain a `modules` section.
  - If the **modules** job fails on "release not found": this is the unproven step (finding the draft by its tag). Tell me the log line.
- [ ] Check the `modules` release (Releases → Modules) has `sketch-1.0.0.vegamodule` and `figure-1.0.0.vegamodule`.
- [ ] Publish the draft release. (The app's update check reads the *published* latest release, so nothing works for users until you do.)

## Part 2: on each of Windows and macOS

Do these in order. Write down anything unexpected.

### A. A fresh install has Sketch

- [ ] Install and start Vega with no earlier Vega data (on Windows `%APPDATA%\app.vega.desktop`, on macOS `~/Library/Application Support/app.vega.desktop`; move the old folder aside if there is one).
- [ ] Settings → Modules → **Installed** lists **Sketch**, version 1.0.0, switched on.
- [ ] In a note, Insert → **Sketch** adds a drawing area, and the pen draws in it (mouse is fine). The Insert menu shows Sketch with its icon.
  - *If Sketch is missing from Installed:* the bundled copy was not found. This is the most likely platform difference; tell me the OS and whether you used the installer or a dev run.
  - *If it says "could not start" and mentions a security policy:* the scheme address is wrong for this system (Windows should use `http://vegamod.localhost`). Tell me the exact text.

### B. Switching and removing

- [ ] Switch Sketch **off**: a note that has a sketch shows a card ("module is switched off", with **Enable**) at once, with no restart. **Show text** reveals the plain block, **Enable** brings the drawing back.
- [ ] **Uninstall** Sketch (Modules → the arrow → Uninstall): the card now says "module not installed". Close and reopen Vega: Sketch is **not** reinstalled by itself.
- [ ] In Modules → Get more, Sketch can be fetched again (Get).

### C. Getting Figure (needs Part 1)

- [ ] Settings → About → **Check for updates** (this makes the one request that brings the module list). Modules → Get more now shows **Figure** with a size and a **Get** button.
- [ ] Press **Get**. It says Downloading…, then Figure appears under Installed, and Insert now lists **Figure**.
- [ ] Insert a figure: the graph draws (axes, the curve, points you can drag), the list on the left works, and a slider moves things.
  - This is the real test of loading a second file from the module (the 1.3 MB graphics library) and of the policy blocking `eval`. If the figure shows blank, or the card says "Blocked by the app's security policy", tell me the text in brackets.
- [ ] Open a note with a figure in it **before** getting the module: the card says "module not installed" and its **Get module** button downloads it (or opens the Modules page).
- [ ] Switch Figure off and on again, and uninstall it. Notes that contain figures stay unchanged (open one and use **Show text** to see the text is intact).

### D. Safety checks (quick)

- [ ] Close Vega. In the data folder, open `modules\figure\1.0.0\main.js` (macOS: `modules/figure/1.0.0/main.js`) in a text editor, add a space at the end, save, and start Vega. Figure's card/row must say it **failed the integrity check**, and the figure must not run. (Then press Reinstall on its row to fix it.)
- [ ] With the internet off: everything installed still works; Settings → Modules shows the last list; Get buttons do nothing useful but nothing crashes.
- [ ] Turn off Settings → About → **Check for updates automatically**, restart, and confirm (for example with the firewall's connection log, if you have one) that Vega asks for nothing until you press Check.

### E. Updating with the app (needs a second release)

- [ ] Raise Figure's `version` in `modules/figure/manifest.json` (say 1.0.1), then make a second release as in Part 1 and publish it.
- [ ] On the old install, Settings → Modules → Figure's details say "Version 1.0.1 comes with the next Vega update" (after a check).
- [ ] Press **Update** on the app's banner: the new app downloads, Figure is brought to 1.0.1 at the same time, and after **Restart now** the new Vega shows Figure at 1.0.1. (On Windows the installer closes the app itself.)

## What to send back

For any item that fails: the system and how it was installed, the item's letter and number, and the exact text shown on the card or row (the part in brackets matters). A screenshot is plenty.
