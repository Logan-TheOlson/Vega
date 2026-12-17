pragma ComponentBehavior: Bound
// Vega day: today's timed dates as a line across the day, with what is on now and what is next, and the rest of the
// day under it. Read-only. Dates and timed tasks come from the snapshot Vega writes; the clock is this widget's own.
// Installed by Vega (Settings > iNiR). See docs/adr/0003-inir-file-channel.md in the Vega repository.

import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs
import qs.services
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets
import qs.modules.background.widgets

AbstractBackgroundWidget {
    id: root

    configEntryName: "custom.vega-day"
    defaultConfig: ({
        placementStrategy: "free",
        widgetScale: 100, widgetOpacity: 100, useBlur: false, backgroundOpacity: 0.14, borderWidth: 1, borderOpacity: 0.16,
        cornerRadius: -1, colorMode: "auto", dim: 0, x: 840, y: 160,
        showHeader: true, showOpenButton: true, showDetails: true, fontScale: 100
    })

    // Vega fills this in when it installs the widget: the folder of the Vega that installed it.
    readonly property string channelDir: "@CHANNEL_DIR@"
    readonly property bool compact: String(_readConfigKey("sizeClass") ?? "medium") === "small"
    readonly property bool cfgHeader: _readConfigKey("showHeader") ?? true
    readonly property bool cfgOpen: _readConfigKey("showOpenButton") ?? true
    readonly property bool cfgDetails: _readConfigKey("showDetails") ?? true
    readonly property real textScale: Math.max(0.7, Math.min(1.6, Number(_readConfigKey("fontScale") ?? 100) / 100))
    readonly property int pad: Math.round(14 * scaleFactor)
    readonly property real fs: Math.round(Appearance.font.pixelSize.small * scaleFactor * textScale)

    property var snap: ({ dates: [], tasks: [], updated: 0 })
    property string lastText: ""
    readonly property bool stale: snap.updated > 0 && (Date.now() - snap.updated) > 86400000

    // The clock: minutes into today, kept while the widget is seen.
    property int nowMin: minutesOf(new Date())
    property string todayKey: keyOf(new Date())
    function minutesOf(d): int { return d.getHours() * 60 + d.getMinutes() }
    function keyOf(x): string { return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0") }
    function mins(t: string): int { const p = t.split(":").map(Number); return p[0] * 60 + p[1] }
    Timer {
        interval: 20000; running: root.visible; repeat: true
        onTriggered: { const n = new Date(); root.nowMin = root.minutesOf(n); root.todayKey = root.keyOf(n) }
    }
    readonly property string dateText: new Date().toLocaleDateString(Qt.locale(), "ddd d MMM")

    // Today's timed dates, in order.
    readonly property var events: snap.dates
        .filter(d => d.date === todayKey && d.time)
        .map(d => ({ id: d.id, title: d.title, color: d.color ?? "", subject: d.subject ?? "", time: d.time, endTime: d.endTime ?? "",
            start: mins(d.time), end: d.endTime ? mins(d.endTime) : mins(d.time) + 60 }))
        .sort((a, b) => a.start - b.start || a.end - b.end)
    readonly property var allDay: snap.dates.filter(d => d.date === todayKey && !d.time)
    // Tasks due at a time today: points on the line.
    readonly property var marks: snap.tasks
        .filter(t => t.due === todayKey && t.dueTime)
        .map(t => ({ title: t.title, color: t.color ?? "", at: mins(t.dueTime) }))

    // The hours the line covers: 7 to 22 unless something falls outside.
    readonly property int hourFrom: Math.min(7, ...events.map(e => Math.floor(e.start / 60)), ...marks.map(m => Math.floor(m.at / 60)))
    readonly property int hourTo: Math.min(24, Math.max(22, ...events.map(e => Math.ceil(e.end / 60)), ...marks.map(m => Math.floor(m.at / 60) + 1)))
    function pct(m: real): real { return (m - hourFrom * 60) / ((hourTo - hourFrom) * 60) * 100 }
    // Dates that overlap share the line's height, in lanes.
    readonly property var blocks: {
        const lanes = [], out = []
        for (const e of events) {
            let l = lanes.findIndex(end => end <= e.start)
            if (l < 0) { l = lanes.length; lanes.push(0) }
            lanes[l] = e.end
            out.push({ e: e, lane: l })
        }
        const n = Math.max(1, lanes.length)
        return out.map(o => ({ title: o.e.title, color: o.e.color, left: pct(o.e.start), width: Math.max(0.8, pct(o.e.end) - pct(o.e.start)),
            top: o.lane / n * 100, height: 100 / n, past: o.e.end <= nowMin }))
    }
    readonly property real nowPos: nowMin >= hourFrom * 60 && nowMin <= hourTo * 60 ? pct(nowMin) : -1

    // What is on, what is next, and what is left after it.
    readonly property var current: events.find(e => e.start <= nowMin && nowMin < e.end) ?? null
    readonly property var upcoming: events.filter(e => e.start > nowMin)
    readonly property var featured: current ?? upcoming[0] ?? null
    readonly property var rest: events.filter(e => e.end > nowMin && e !== featured)
    function wait(d: int): string {
        if (d >= 1440) return Math.floor(d / 1440) + " d" + (Math.floor(d % 1440 / 60) ? " " + Math.floor(d % 1440 / 60) + "h" : "")
        return d < 60 ? d + " min" : Math.floor(d / 60) + "h" + (d % 60 ? " " + (d % 60) + "m" : "")
    }
    // The first date after today, for when today is over.
    readonly property var later: snap.dates.filter(d => d.date > todayKey)[0] ?? null
    function untilLater(d): int {
        const p = d.date.split("-").map(Number), t = d.time ? mins(d.time) : 0
        return Math.max(1, Math.round((new Date(p[0], p[1] - 1, p[2], Math.floor(t / 60), t % 60) - new Date()) / 60000))
    }
    // How long to what is next: the date on now ends in, the next one starts in, or the next day's first date.
    readonly property string countdown: current ? "Ends in " + wait(current.end - nowMin)
        : upcoming.length > 0 ? "Starts in " + wait(upcoming[0].start - nowMin)
        : later ? later.title + " in " + wait(untilLater(later)) : ""
    readonly property string eyebrow: current ? "NOW · until " + current.endTime
        : upcoming.length > 0 ? "NEXT · in " + wait(upcoming[0].start - nowMin)
        : events.length > 0 ? "DONE" : "FREE"
    readonly property string headline: featured ? featured.title : events.length > 0 ? "That's the day." : "Nothing timed today."
    readonly property string kicker: current ? "Now" : upcoming.length > 0 ? "Next" : events.length > 0 ? "–" : "Free"
    readonly property string kickerNote: current ? "until " + current.endTime : upcoming.length > 0 ? "in " + wait(upcoming[0].start - nowMin) : ""
    readonly property string figure: featured ? featured.time : events.length > 0 ? "–" : "Free"
    readonly property string short: current ? "now" : upcoming.length > 0 ? "in " + wait(upcoming[0].start - nowMin) : events.length > 0 ? "done" : "free"

    // With sizes the shell sets the box (small, medium, large); an older iNiR gets a fixed one.
    implicitWidth: sized ? footprintWidth : Math.round(320 * scaleFactor)
    implicitHeight: sized ? footprintHeight : Math.round(240 * scaleFactor)
    resizableAxes: ({ uniform: "widgetScale" })
    resizeMinWidth: 200
    resizeMinHeight: 80

    function openVega(): void { Quickshell.execDetached(["sh", "-c", "id=$(niri msg -j windows 2>/dev/null | tr '{' '\\n' | grep -i '\"app_id\":\"\\(vega\\|app.vega.desktop\\)' | sed -n 's/.*\"id\":\\([0-9]*\\).*/\\1/p' | head -1); if [ -n \"$id\" ]; then niri msg action focus-window --id \"$id\"; elif command -v vega >/dev/null; then vega; else gtk-launch vega || gtk-launch vega-dev; fi"]) }

    function load(text): void {
        if (text === lastText) return
        let s
        try { s = JSON.parse(text) } catch (e) { return }
        if (!s || !Array.isArray(s.dates)) return
        lastText = text
        snap = { dates: s.dates, tasks: Array.isArray(s.tasks) ? s.tasks : [], updated: s.updated ?? 0 }
    }

    Process {
        id: reader
        command: ["cat", root.channelDir + "/snapshot.json"]
        stdout: StdioCollector { onStreamFinished: root.load(this.text) }
    }
    Timer {
        interval: 3000; running: true; repeat: true; triggeredOnStart: true
        onTriggered: if (!reader.running) reader.running = true
    }

    WidgetSurface {
        widget: root
        anchors.fill: parent
        shown: !root.familyFaced && (root.backgroundOpacity > 0 || root.borderWidth > 0 || root.effectiveBlur)
    }

    // Under an iRiS or Prism design the family's face (IrisFace.qml, PrismFace.qml) draws this instead, on its glass.
    VegaDayView {
        anchors.fill: parent
        margin: root.pad
        visible: !root.familyFaced
        widget: root
        head: true
        ink: root.widgetInk
        inkSub: root.widgetInkSubtle
        accent: root.widgetAccent
        fs: root.fs
        u: root.scaleFactor
    }
}
