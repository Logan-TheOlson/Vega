# What's new

What each version of Vega changed, newest first. Vega shows this inside the app when it updates (Settings → About → What's new).
Add the next version's entry here before running `npm run release -- X.Y.Z`; the release is refused without one, and the entry becomes the release's notes.

## 0.4.10

- Safer syncing: before a synced file overwrites one on this computer, Vega checks the local file has not changed since it was read, under the same lock as saving. If it has, the drive's version is kept as a conflicted copy instead. A sync that fails partway no longer leaves "syncing" switched on, and the drive's own `Deleted by sync` folder is no longer read as notes.
- Tighter permissions: each Vega command now needs its own permission, and the small desktop-widget windows get only the few they use. Saving a calendar file and reading a backup accept only .ics and .json files, and a module can no longer remove its whole folder.
- Modules: a damaged module list is set aside (as `modules.json.bad`) instead of being lost, installing an older version over a newer one is refused, a failed install puts the old copy back, and the signed module list can no longer be rolled back to an older one.
- Under the hood: the code now says Date and Picture where it used to say event and image (saved files and backups are unchanged); the backup code, file commands and calendar view and drag arithmetic moved into their own tested files; the style sheet is split by feature; modules share a small SDK; and the release workflow is locked down.

## 0.4.9

- Settings are redesigned in tiers: a card holds soft gray trays, and the trays hold lighter boxes, in every tab. Round check marks and switches replace the square boxes, and cards fill the window's width.
- Appearance now holds Theme, Colors, Night sky and Layout. The Notes & layout tab is gone: Math snippets moved to Shortcuts, Saving moved to Data, and Typing position (which the editor already sets) was removed.
- Data is one tray with Workspace, Calendar files, Saving and Pictures. Cloud accounts follows it, and Sync automatically now starts at As you type.
- Night sky settings: the scene for each page sits beside the switches, and the scenes for single subjects open from one row. The sky keeps clear of page titles and the Today day line, and stars now also dot the bare gaps beside the page boxes, on light themes too.
- Graphing commands glossary: a button in the sidebar above Markdown syntax lists each command the Figure module understands, and its syntax tip now opens beside the element list so it no longer covers it.
- Figure module: point fields no longer show blank in the app window, boards are painted without needing a click, and equations like e^{x} show as math.
- Subject pages start from the notes-first layout once (Layout → Reset still works as before).
- Modules now get the task and date snapshot, and the types they name, from the app's module host (module API 4). iNiR 1.0.5 and Windows widgets 1.1.4 are built for it.

## 0.4.8

- Cloud accounts: Dropbox and WebDAV (Nextcloud, ownCloud, NAS boxes such as Synology) join Google Drive and OneDrive. For WebDAV you give the folder's address, a user name and a password; files Vega removes there go to a `Vega trash` folder. To keep the workspace in any other synced folder (iCloud Drive, Proton Drive, Syncthing), use Settings → Workspace → Change workspace….
- Settings → Cloud accounts is redesigned: each drive is a card with its logo and the result of its last sync, and Sync automatically is a slider (Never, every 30 minutes, every 5 minutes, every minute, as you type) with the sync status key beside it.
- Windows widgets module 1.1.3: the module's icon is the plain four-square Windows logo.
- Module updates now have their own popup and install in place without restarting Vega; the Modules page has Check for updates and Update buttons. iNiR module 1.0.4: the widgets' open button focuses the Vega window (niri pans to it), or launches Vega if it isn't on your PATH.
- Under the hood: one place decides what today is (a window left open rolls over at midnight), opening a task, note or date goes through one path, date and task edits share their rules, and the safe-write code is shared, which fixes rare clashes between temporary file names when saving pictures and syncing. In notes, links and code fences no longer reveal themselves while you edit a heading.
- Night sky: twenty-eight new scenes for the page headers — Orion, the Swan, Cassiopeia, the Scorpion, the Southern Cross, the Lion, the Dragon, Pegasus, the Twins, the Bull, Perseus, the Little Bear, the Teapot, the Centaur, the Pleiades, a crescent moon, a moon with drifting clouds, an aurora, a comet, a meteor shower, Jupiter and its moons, binary stars, a satellite pass, a black hole, a galaxy, an eclipse, a ringed planet and plain stars (some animated). The scene now sits somewhere different along the header each time (switch off with Vary the position). Settings → Night sky now lets you choose the scene for Today, Calendar, subjects in general and each subject, or pick Random for a new one each time a page is opened.

## 0.4.6

- Fixed Vega freezing on Windows when you move the window by its title bar.

## 0.4.5

- On Windows, the title bar now holds the Vega logo and name, with the sync, refresh and collapse buttons beside them; the sidebar's list starts higher up, and the name still folds away when the sidebar collapses.
- Windows widgets: each widget has a pin that keeps it where it is, and the widgets follow Vega's theme colors by default (Follow Windows, Dark and Light are still choices). Get the updated module under Settings → Modules.
- Fixed a rare hang in cloud sign-in when the browser's reply arrived in pieces.

## 0.4.3

- New optional module, Windows widgets (Settings → Modules → Get; Windows only): put Tasks, Dates and Day on the desktop as small widgets behind your other windows, with size, scale, text size, colors, background, corner radius, border and what each shows all adjustable. Tick a task there to complete it in Vega; tick it again within a few seconds to undo.
- While a widget is shown, closing Vega's window keeps Vega running in the system tray (Open Vega, Quit Vega) so the widgets stay; with no widgets, closing quits as before.
- On Windows, Vega now draws its own title bar in the theme's colors instead of the system one.
- Modules can now put small windows on the desktop (module API 3). Existing modules are unaffected.

## 0.4.2

- The iNiR module now starts sharing your tasks and dates as soon as it is on (it failed silently before, so the widgets stayed on "waiting").

## 0.4.1

- The iNiR module can now be downloaded (0.4.0 refused it as made for a newer Vega), and it has an icon of its own.

## 0.4.0

- New optional module, iNiR (Settings → Modules → Get): shows your open tasks, dates and today's timeline as widgets on the iNiR desktop (Linux), in iNiR's own looks and sizes. Tick a task there to complete it in Vega; tick it again within a few seconds to undo. Nothing is shared until you get the module and press Install widgets.
- Modules can now work with your notes' data, keep small settings and add a panel to their details in Settings → Modules (module API 2). Sketch and Figure are unaffected.

## 0.3.2

- The Today and Calendar headers have skies of their own: Today shows constellations (Ursa Major, Draco) and the Calendar an orrery of orbiting planets, with stars that keep clear of the lines.
- Subject pages: a little night sky with a shooting star behind the title, a day line that always shows today's timeline with faint hour ticks, and a small quick-add dialog in place of the Add bar.
- The subject page's day line no longer shows a closing quote, so its card keeps a fixed height (quotes stay on Today).
- Notes: the tab row and title row are merged.

## 0.3.1

- Pinching the calendar to zoom no longer flashes an empty calendar when it lands: the new view now appears smoothly under the one fading away.
- The note's "Saving… / Saved" label is now in the note's header, just left of the trash button, instead of floating at the bottom right.
- Notes: a header copied into the text, or a stray byte-order mark in a file, is ignored when reading, and the file is rewritten clean.
- Timeline in the task editor: draggable step markers, colored bands with boundaries that follow the theme, and a hint when there is no deadline.
- Themes are now Vega Night, Vega Dark and Vega Light, and the calendar's month shading fades smoothly.
- The Modules page's details text is no longer squashed.

## 0.3.0

- Sync with Google Drive or OneDrive: connect an account under Settings → Cloud accounts and Vega keeps a `Vega` folder on the drive and your workspace in step, both ways. It syncs by itself (after you save, every few minutes, when you are back online) or with Sync now, and the sidebar shows its status.
- Nothing is lost to a sync: a file deleted on one side goes to a trash on the other (the drive's own, or a **Deleted by sync** folder in your workspace), and a file changed in both places keeps both versions, the drive's as a conflicted copy.
- Settings is now one long scrolling page with a tab list down the side that jumps between sections. The Modules page is roomier and shows each module's description and documentation formatted instead of as raw text.
- Vega only sees the files it made itself on the drive, and your sign-in is kept in your system keychain, not in the workspace.

## 0.2.3

- Graphs and figures no longer freeze scrolling as they appear: they are drawn one at a time, once you stop scrolling, and the graph library loads as the note opens.
- Notes no longer show any markdown symbols (`**`, `#`, link addresses, code fences). Links, tables and code blocks are edited with a popover, a menu or in place. The new "View code" button (Ctrl+Shift+M) shows the note as raw text, including figures and sketches.
- Tables are edited right in the table: type in a cell, move with Tab and the arrow keys, drag a column or row edge to resize it, and use the small menu to add or remove rows and columns and align a column.
- A heading shows its `#` marks while the cursor is on its line.
- The arrow keys now move cleanly through tables and code blocks.
- Code blocks are coloured like an editor, in the language chosen on the block (Python, JavaScript, Rust, SQL and more).
- Backspace and Delete next to bold, italic and other formatting now remove what you can see, and never leave a stray mark behind. Copying gives the text without symbols.

## 0.2.2

- Graphs and figures: the grid, axes and axis labels now fill the whole figure. Before, a figure could draw only inside a smaller square and cut off the rest.
- Figures and sketches draw faster, and a figure keeps its view when you scroll away and back.
- Calendar: import and export dates and tasks as .ics files (Settings).
- Calendar: touchpad scrolling is gentler, and the new-date window only closes when its day or time slot scrolls off screen.
- Editor: the arrow keys step over hidden marks, and # and > stay visible until there is something to render.
- Tables are centered, and the button on a missing-module card is readable.
- A new version of a module now arrives like a Vega update: you are offered it at the bottom right and choose when to restart.
- What's new shows inside Vega instead of opening a web page.

## 0.2.0

- Sketches and figures are now modules: separate downloads you can switch on and off under Settings → Modules.
- A note keeps its sketches and figures even when their module is off; a card offers to get or switch on the module.
