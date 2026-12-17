# iNiR integration talks through two files outside the workspace

Vega shows its Tasks and Dates on the iNiR desktop and lets a Task be ticked there. iNiR is a separate program that may run when Vega does not, and Vega has no single-instance or deep-link support, so the two share files, not a live connection.

- **Snapshot out, inbox in.** Vega writes a *Snapshot* (open Tasks, Dates in the next 14 days, each with subject name and color; no note text) and reads an *Inbox* of `{taskId, stepId?}` ticks. Both sit in `~/.local/share/app.vega.desktop/inir/`, never in the workspace, so Cloud sync never uploads them and a synced workspace never holds one computer's desktop state.
- **iNiR never edits workspace files.** A tick goes through `store.tick`, the same path as ticking in Vega, so repeat and Project rules live in one place and the change enters the Undo history. A tick for a Task that is gone is ignored.
- **Closed Vega.** Ticks wait in the inbox and are applied at the next launch. The widget shows the item done meanwhile; the Snapshot is stale until then, and the widgets say "last updated" once it is over a day old.
- **Off means off.** The integration is off by default and Linux-only. While off, Vega writes no Snapshot and reads no Inbox; turning it off deletes the Snapshot.
- **Each Vega points the widgets at its own folder.** Install fills the channel folder into the widget files, so a development build and a release build (different data folders) never feed each other's widgets; the last one to install wins.
- **New widgets, built-ins untouched.** iNiR scans `~/.config/inir/widgets/` for custom widgets. Vega bundles a Tasks, a Dates and a Day (today as a line, with what is next) widget and copies them to `~/.config/inir/widgets/vega-tasks` and `vega-dates` (Install widgets, Remove) in iNiR's own look with a subject-colored dot. iNiR's own todo, month calendar and upcoming widgets and its `CalendarSync` are left alone.
- **Ticking only, with a short undo.** The Tasks widget can complete a Task or Project step; no add, edit or delete. A tick crosses the item out and waits in the widget for an undo time (4 seconds by default, a setting) before it reaches the Inbox; ticking the item again in that time cancels it, and Vega never hears of it. Once it is in the Inbox the widget cannot take it back (undo it in Vega). The Dates widget is read-only. Clicking the open button opens Vega (no jump to an item).
- **Looks like iNiR's own widgets.** Each widget lists a Size (small, medium, large) and offers the iRiS and Prism designs through face files that draw the same content on the family's glass (`IrisWidgetFace` and `PrismFolder`, per the iNiR Hub's widget guides). With sizes the shell sets the box, so the content lays out from its height and shows what fits. Both widgets draw on iNiR's shared plate and ink colors and list their settings as `options` in `widget.json`, so size, plate, blur, colors and the widget's own rows appear in iNiR's widget settings like any built-in's.

Consequences:
- **Later, separately:** single-instance and deep links (so a click can open the item), and publishing the widgets to the iNiR Hub.
- **Limit:** a second Vega window opens if a click is made while Vega is already running.

## Shell integration (sidebar card and calendar)

- **Tasks card:** `vega-tasks` also declares `ii.main` (`SidebarTasks.qml`), so iNiR shows it in the left sidebar's Widgets column and as an optional tab of the right sidebar. It shares `TasksCore.qml` (snapshot reader, tick, undo) with the desktop widget.
- **Calendar:** while the integration is on, Vega also writes `vega.ics` (its Dates only) next to the Snapshot. A Settings button adds it as a source in iNiR's `calendar.externalSync.sources` (id `vega-dates`, a `file://` URL) and can remove it again. This is the one place Vega edits iNiR's config, and only on that click; switching the integration off also removes the source. iNiR's own to-do list is not touched: it has no ids, so ticking, repeats and Project steps would not survive in it.
