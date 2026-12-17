pragma ComponentBehavior: Bound
// Vega tasks: the open tasks Vega writes to its snapshot. Ticking one crosses it out; after the undo time it is recorded
// in Vega's inbox and Vega completes it. Tick it again before then to undo.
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

    configEntryName: "custom.vega-tasks"
    defaultConfig: ({
        placementStrategy: "free",
        widgetScale: 100, widgetOpacity: 100, useBlur: false, backgroundOpacity: 0.14, borderWidth: 1, borderOpacity: 0.16,
        cornerRadius: -1, colorMode: "auto", dim: 0, x: 120, y: 160,
        maxItems: 6, undoSeconds: 4, showHeader: true, showOpenButton: true, showSubjectDot: true, showDetails: true, fontScale: 100
    })

    // Vega fills this in when it installs the widget: the folder of the Vega that installed it.
    readonly property string channelDir: "@CHANNEL_DIR@"
    readonly property int cfgMax: Number(_readConfigKey("maxItems") ?? 6)
    // The Size row: small shows fewer tasks and drops the details line; large shows more, in larger text.
    readonly property string sizeClass: String(_readConfigKey("sizeClass") ?? "medium")
    readonly property bool compact: sizeClass === "small"
    // How many rows the view has room for, set by the view that is showing.
    property int fit: 99
    readonly property int shownMax: Math.min(cfgMax, fit)
    readonly property string todayKey: { const n = new Date(); return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0") }
    readonly property int undoMs: Number(_readConfigKey("undoSeconds") ?? 4) * 1000
    readonly property bool cfgHeader: _readConfigKey("showHeader") ?? true
    readonly property bool cfgOpen: _readConfigKey("showOpenButton") ?? true
    readonly property bool cfgDot: _readConfigKey("showSubjectDot") ?? true
    readonly property bool cfgDetails: _readConfigKey("showDetails") ?? true
    readonly property real textScale: Math.max(0.7, Math.min(1.6, Number(_readConfigKey("fontScale") ?? 100) / 100))
    readonly property int pad: Math.round(14 * scaleFactor)
    readonly property real fs: Math.round(Appearance.font.pixelSize.small * scaleFactor * textScale)
    readonly property int dur: animationsActive ? 260 : 0

    // What the snapshot says, and what was ticked here: key -> { id, step, deadline } while it can still be undone
    // (deadline in ms), deadline 0 once Vega has it.
    property var snap: ({ tasks: [], updated: 0 })
    property var pending: ({})
    property string lastText: ""
    readonly property bool stale: snap.updated > 0 && (Date.now() - snap.updated) > 86400000

    readonly property alias itemsModel: items
    // With sizes the shell sets the box (small, medium, large); an older iNiR gets a fixed one.
    implicitWidth: sized ? footprintWidth : Math.round(320 * scaleFactor)
    implicitHeight: sized ? footprintHeight : Math.round(240 * scaleFactor)
    resizableAxes: ({ uniform: "widgetScale" })
    resizeMinWidth: 200
    resizeMinHeight: 80

    function keyOf(t): string { return t.id + "/" + (t.stepId ?? "") }

    function toggle(id: string, step: string): void {
        const k = id + "/" + step
        const p = Object.assign({}, pending)
        const have = p[k]
        if (have === undefined) {
            if (undoMs <= 0) { send(id, step); p[k] = { id: id, step: step, deadline: 0 } }
            else p[k] = { id: id, step: step, deadline: Date.now() + undoMs }
        } else if (have.deadline > 0) {
            delete p[k] // undone: Vega never hears of it
        } else return
        pending = p
    }

    function openVega(): void { Quickshell.execDetached(["sh", "-c", "id=$(niri msg -j windows 2>/dev/null | tr '{' '\\n' | grep -i '\"app_id\":\"\\(vega\\|app.vega.desktop\\)' | sed -n 's/.*\"id\":\\([0-9]*\\).*/\\1/p' | head -1); if [ -n \"$id\" ]; then niri msg action focus-window --id \"$id\"; elif command -v vega >/dev/null; then vega; else gtk-launch vega || gtk-launch vega-dev; fi"]) }

    function send(id: string, step: string): void {
        const line = JSON.stringify({ task: id, step: step.length > 0 ? step : null })
        Quickshell.execDetached(["sh", "-c", "mkdir -p \"$2\" && printf '%s\\n' \"$1\" >> \"$2/inbox.jsonl\"", "sh", line, channelDir])
    }

    Timer {
        interval: 250; repeat: true
        running: Object.keys(root.pending).some(k => root.pending[k].deadline > 0)
        onTriggered: {
            const p = Object.assign({}, root.pending)
            let changed = false
            for (const k in p) {
                if (p[k].deadline > 0 && p[k].deadline <= Date.now()) {
                    root.send(p[k].id, p[k].step)
                    p[k] = { id: p[k].id, step: p[k].step, deadline: 0 }
                    changed = true
                }
            }
            if (changed) root.pending = p
        }
    }

    function load(text): void {
        if (text === lastText) return
        let s
        try { s = JSON.parse(text) } catch (e) { return }
        if (!s || !Array.isArray(s.tasks)) return
        lastText = text
        // A tick is forgotten once the task is out of the snapshot.
        const present = {}
        for (const t of s.tasks) present[keyOf(t)] = true
        const p = {}
        for (const k in pending) if (present[k]) p[k] = pending[k]
        pending = p
        snap = s
    }

    // The list on screen follows the snapshot item by item, so a finished task fades out and the rest slide up.
    function syncItems(): void {
        const want = snap.tasks.slice(0, shownMax)
        const keys = want.map(t => keyOf(t))
        for (let i = items.count - 1; i >= 0; i--) if (keys.indexOf(items.get(i).key) < 0) items.remove(i)
        for (let i = 0; i < want.length; i++) {
            const t = want[i]
            const row = { key: keys[i], tid: t.id, stepId: t.stepId ?? "", title: t.title ?? "", project: t.project ?? "", subject: t.subject ?? "", due: t.due ?? "", dueTime: t.dueTime ?? "", color: t.color ?? "" }
            if (i < items.count && items.get(i).key === row.key) { items.set(i, row); continue }
            let j = -1
            for (let k = i + 1; k < items.count; k++) if (items.get(k).key === row.key) { j = k; break }
            if (j >= 0) { items.move(j, i, 1); items.set(i, row) } else items.insert(i, row)
        }
        while (items.count > want.length) items.remove(items.count - 1)
    }
    onSnapChanged: syncItems()
    onShownMaxChanged: syncItems()

    function dueLabel(due: string, time: string): string {
        if (!due) return ""
        const now = new Date()
        const key = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
        const today = key(now)
        const tomorrow = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
        const [y, m, d] = due.split("-").map(Number)
        const text = due < today ? "Overdue" : due === today ? "Today" : due === tomorrow ? "Tomorrow"
            : new Date(y, m - 1, d).toLocaleDateString(Qt.locale(), "ddd d MMM")
        return time ? text + " " + time : text
    }

    ListModel { id: items }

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
    VegaTasksView {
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
