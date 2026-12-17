pragma ComponentBehavior: Bound
// Vega dates: the upcoming dates Vega writes to its snapshot. Read-only.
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

    configEntryName: "custom.vega-dates"
    defaultConfig: ({
        placementStrategy: "free",
        widgetScale: 100, widgetOpacity: 100, useBlur: false, backgroundOpacity: 0.14, borderWidth: 1, borderOpacity: 0.16,
        cornerRadius: -1, colorMode: "auto", dim: 0, x: 480, y: 160,
        maxItems: 5, showHeader: true, showOpenButton: true, showSubjectDot: true, showDetails: true, fontScale: 100
    })

    // Vega fills this in when it installs the widget: the folder of the Vega that installed it.
    readonly property string channelDir: "@CHANNEL_DIR@"
    readonly property int cfgMax: Number(_readConfigKey("maxItems") ?? 5)
    // The Size row: small shows fewer dates and drops the details line; large shows more, in larger text.
    readonly property string sizeClass: String(_readConfigKey("sizeClass") ?? "medium")
    readonly property bool compact: sizeClass === "small"
    // How many rows the view has room for, set by the view that is showing.
    property int fit: 99
    readonly property int shownMax: Math.min(cfgMax, fit)
    readonly property bool cfgHeader: _readConfigKey("showHeader") ?? true
    readonly property bool cfgOpen: _readConfigKey("showOpenButton") ?? true
    readonly property bool cfgDot: _readConfigKey("showSubjectDot") ?? true
    readonly property bool cfgDetails: _readConfigKey("showDetails") ?? true
    readonly property real textScale: Math.max(0.7, Math.min(1.6, Number(_readConfigKey("fontScale") ?? 100) / 100))
    readonly property int pad: Math.round(14 * scaleFactor)
    readonly property real fs: Math.round(Appearance.font.pixelSize.small * scaleFactor * textScale)

    property var snap: ({ dates: [], updated: 0 })
    property string lastText: ""
    readonly property var shown: snap.dates.slice(0, shownMax)
    readonly property bool stale: snap.updated > 0 && (Date.now() - snap.updated) > 86400000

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
        snap = s
    }

    function key(x): string { return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0") }
    function isToday(date: string): bool { return date === key(new Date()) }
    function dayLabel(date: string): string {
        const now = new Date()
        if (date === key(now)) return "Today"
        if (date === key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return "Tomorrow"
        const [y, m, d] = date.split("-").map(Number)
        return new Date(y, m - 1, d).toLocaleDateString(Qt.locale(), "ddd d MMM")
    }
    function monthLabel(date: string): string {
        const [y, m, d] = date.split("-").map(Number)
        return new Date(y, m - 1, d).toLocaleDateString(Qt.locale(), "MMM").replace(/\.$/, "")
    }
    function whenLabel(d): string {
        const now = new Date()
        const key = (x) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0")
        const today = key(now)
        const tomorrow = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
        const [y, m, dd] = d.date.split("-").map(Number)
        const day = d.date === today ? "Today" : d.date === tomorrow ? "Tomorrow" : new Date(y, m - 1, dd).toLocaleDateString(Qt.locale(), "ddd d MMM")
        return d.time ? day + " " + d.time + (d.endTime ? "–" + d.endTime : "") : day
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
    VegaDatesView {
        anchors.fill: parent
        margin: root.pad
        visible: !root.familyFaced
        widget: root
        head: true
        ink: root.widgetInk
        inkSub: root.widgetInkSubtle
        accent: root.widgetAccent
        danger: Appearance.colors.colError
        fs: root.fs
        u: root.scaleFactor
    }
}
