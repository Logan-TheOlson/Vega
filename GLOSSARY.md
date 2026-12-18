# Glossary

**Module**:
An installable unit that adds one or more kinds of widget to Vega. Users get modules from the module list and turn them on or off in Settings.
_Avoid_: sector, plugin, add-on, extension

**Widget**:
A live, editable thing inside a note, such as a sketch or a figure. A module provides its kinds of widget.
_Avoid_: block (the older word in code and docs for the same thing)

**Module package**:
The single file (`.vegamodule`) that holds everything one module needs to work fully once installed.

**Module list**:
The catalog of available modules, shown under Settings → Modules.

**Installed**:
A module whose files are on this computer.

**Enabled**:
An installed module that is active, so its widgets show in notes and appear in the Insert menu.

**Default module**:
A module installed on first launch (the sketch module). The user can uninstall it, and an update never reinstalls it once they have.

**Dormant widget**:
A widget in a note whose module is not installed or not enabled. Its text is hidden and a prompt offers to get or enable the module; the note's text is never lost.

**Host**:
The part of Vega a module talks to: everything the app offers modules, in one place. Modules cannot reach the app any other way.

**Undo history**:
The changes made this session that can still be reversed, newest first. Ctrl+Z, or the Undo on a message, reverses the newest. It is emptied when the workspace changes and is not kept after Vega closes.

**Picture**:
An image placed in a note. It is kept in its subject's hidden folder and named after its content, so the same picture added twice is stored once. A picture no note uses any more is moved to the Unused images folder.
_Avoid_: image (the older word for the same thing; code now says picture too, except on-disk names such as the `.images` folder and the `images/<name>` link in a note, which are kept so existing workspaces still read)

**Workspace**:
The folder that holds all of someone's subjects, notes and files, which they can switch to another folder in Settings. Vega reads it at launch and keeps it up to date as they work.

**Date**:
An entry in a subject that has a day, such as an exam, a deadline or a class meeting. It can have a start and end time, or last the whole day, and it can repeat.
_Avoid_: event (the older word for the same thing; code now says date too, except the stored `events` field in the data and backup files and in the module API's `data()`, which are kept for compatibility, and iCalendar's own `VEVENT`), a calendar day (say "day")

**Task**:
Something to do, with an optional due day and time. A task can repeat; completing a repeating task creates its next one.

**Project**:
A task that is done in steps. Its steps get dates spread evenly from today to its deadline, except dates set by hand, which stay where they are.

**Normal mode**:
How a note is shown by default: no markdown syntax is ever visible. Bold, headings, links, lists, tables and code blocks look like what they are, and the data behind them (a link's address, a table's cells, a code block's language) is changed with a popover, a menu or by typing in place. Only math shows its source while you edit it, and a heading shows its `#`s while the cursor is on its line.
_Avoid_: preview, rendered view, WYSIWYG mode

**Source mode**:
The note shown as its raw markdown, every character visible and nothing drawn in its place. Turned on from the toolbar or with Ctrl+Shift+M, for the open window only; it is not saved with the note.
_Avoid_: view code, raw mode, markdown mode (the toolbar button is labelled "View code")

**Cloud account**:
A Google Drive, OneDrive, Dropbox or WebDAV sign-in that Vega keeps in the system keychain, never in the workspace. Connected and disconnected under Settings → Cloud accounts.
_Avoid_: login, drive link

**Sync**:
Keeping the workspace and a Cloud account's `Vega` folder in step, both ways. It runs by hand (Sync now) or by itself. Nothing is lost: a change beats a deletion on the other side, and a file changed on both sides is kept as a Conflicted copy.
_Avoid_: backup (a backup is the one-time zip), upload

**Conflicted copy**:
When a file changed both here and on the drive, the drive's version saved beside yours as `Name (conflicted copy 2026-12-15).md`. Yours stays the real file.

**Deleted by sync**:
The workspace folder where files that were deleted on the drive are moved. Vega never empties it.

**iNiR integration**:
An optional, Linux-only link between Vega and the iNiR desktop shell, provided by the optional `inir` module (download it under Settings → Modules, then Install widgets in its details). Vega shows its Tasks and Dates as widgets on the iNiR desktop, and a Task ticked there is completed in Vega.
_Avoid_: sync (that word is for Cloud accounts), plugin

**Desktop widget**:
A Vega Tasks or Vega Dates card drawn by iNiR on the desktop, installed from the iNiR module's details. Not a Widget in a note.
_Avoid_: widget alone, where it could be read as a Widget in a note

**Snapshot**:
The file Vega keeps current for the iNiR integration: every open Task (overdue first, then by due day, a Project as its next undone step) and the Dates in the next 14 days, each with its subject's name and color, and no note text. It lives outside the workspace.

**Inbox**:
The file where iNiR records Tasks ticked on the desktop. Vega applies them as if ticked in Vega (repeats run, Undo history records them) when it is open, or at its next launch.

**Windows widgets**:
An optional, Windows-only module (`windows`, under Settings → Modules) that puts Tasks, Dates and Day on the desktop as small windows Vega draws itself. While any is shown, closing Vega's window keeps it running in the system tray.
_Avoid_: Desktop widget (that is the iNiR word, a card iNiR draws), gadget, Rainmeter
