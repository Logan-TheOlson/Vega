# Vega ✦

Vega is a small, fast, space-themed app for keeping your life in order. It brings a calendar, tasks, projects and notes together, all grouped by subject.

## Getting it

Grab the latest installer from the [Releases page](https://github.com/Logan-TheOlson/Vega/releases). There are builds for Windows (`.exe` or `.msi`) and Linux (`.AppImage`, `.deb` or `.rpm`).

The builds aren't code-signed yet, so Windows may show a SmartScreen warning. Choose **More info**, then **Run anyway**.

Vega checks for new versions on its own. When one is out, a small box appears at the bottom right; click **Update**, then **Restart now** when it's ready. You can also check in Settings → About. (The Windows installers and the AppImage update themselves. The `.deb` and `.rpm` don't, so download the newer file.)

## What it does

- **Today** is the page you open to see what needs you now: what's overdue and due today, projects in progress, the notes you worked on last, a look at the week ahead, and a bar to add anything quickly. A line across the top follows your day, and when the day is done it leaves you a few words from the history of astronomy.
- **Calendar and tasks** work in day, week and month views, with repeating events, due dates and times, quick add, and a timeline.
- **Projects** break a big task into steps. Vega spreads the dates evenly from now to your deadline and tells you whether you're on track. Change any date yourself and it stays put.
- **Notes** are written in Markdown that looks right as you type: headings, lists, tables, code, pictures you can drag to resize, links, and maths.
- **Maths** is typed quickly with shortcuts, with fractions, matrices and chemistry handled for you.
- **Pen marks** let you highlight, underline or box words with a pen. The marks stay with the text.
- **Sketches** are drawing areas right inside a note, with a pen, eraser, colors, zoom and pan.
- **Figures** (a downloadable module: Settings, then Modules) are graphs, geometry and 3D shapes you can drag around. Type a few commands, or draw with the tools, and Vega does the rest. See the [figure guide](modules/figure/docs.md).
- **PDFs and slides** can be brought into a note as pictures. (PowerPoint files need LibreOffice.)
- **Search**, themes, your own snippets and keyboard shortcuts.

## Your data stays yours

Everything lives as ordinary files in a folder on your computer. Each subject gets its own folder, and your notes are plain Markdown, so other tools can read them too. You can move the folder or back it all up to a zip from Settings → Workspace.

### Syncing with Google Drive, OneDrive, Dropbox or WebDAV

Under Settings → Cloud accounts, **Connect** a drive: you sign in on its own page in your browser, and the sign-in stays in your system keychain. Vega then keeps a `Vega` folder on the drive and your workspace in step, both ways, by itself (after you save, every few minutes, and when you are back online) or with **Sync now**. It only ever sees the files it made itself.

- A file deleted on one side goes to a trash on the other: the drive's own, or the workspace's **Deleted by sync** folder.
- If the same file changed in both places, yours stays and the drive's version is saved beside it as a *conflicted copy*.
- Files added by hand in a drive's website are not seen, and files over 100 MB are skipped.

**Your own server:** choose **WebDAV** and give the folder's address, a user name and a password (an app password, if the server has them). It works with Nextcloud, ownCloud and NAS boxes such as Synology. Files Vega removes go to a `Vega trash` folder beside `Vega`, not into the void.

**Any other synced folder** (iCloud Drive, Proton Drive, Syncthing, a service's desktop app): Settings → Workspace → **Change workspace…** and pick a folder inside it. Use one device at a time, or let it finish syncing before opening Vega on another.

A build needs its own app registrations for Google, OneDrive and Dropbox (WebDAV needs none); see [docs/cloud-setup.md](docs/cloud-setup.md). The design is in [docs/adr/0002-cloud-sync.md](docs/adr/0002-cloud-sync.md).

## License

Vega is free to use, read and change for any noncommercial purpose: personal use, study, research, hobby projects, and use by schools, charities and government bodies. It's under the [PolyForm Noncommercial License 1.0.0](LICENSE). Selling it or using it in a commercial product or service needs a separate license. The source is available, but this isn't an OSI-approved open-source license. Versions up to and including 0.1.6 were released under the MIT license.

## Credits

Math editing in notes is adapted from [Obsidian Latex Suite](https://github.com/artisticat1/obsidian-latex-suite) by artisticat1, used under the MIT license. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the full text and the other libraries.
