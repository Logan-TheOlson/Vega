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

    implicitWidth: Math.round(320 * scaleFactor)
    implicitHeight: col.implicitHeight + pad * 2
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
        const want = snap.tasks.slice(0, cfgMax)
        const keys = want.map(t => keyOf(t))
        for (let i = items.count - 1; i >= 0; i--) if (keys.indexOf(items.get(i).key) < 0) items.remove(i)
        for (let i = 0; i < want.length; i++) {
            const t = want[i]
            const row = { key: keys[i], tid: t.id, stepId: t.stepId ?? "", title: t.title ?? "", project: t.project ?? "", due: t.due ?? "", dueTime: t.dueTime ?? "", color: t.color ?? "" }
            if (i < items.count && items.get(i).key === row.key) { items.set(i, row); continue }
            let j = -1
            for (let k = i + 1; k < items.count; k++) if (items.get(k).key === row.key) { j = k; break }
            if (j >= 0) { items.move(j, i, 1); items.set(i, row) } else items.insert(i, row)
        }
        while (items.count > want.length) items.remove(items.count - 1)
    }
    onSnapChanged: syncItems()
    onCfgMaxChanged: syncItems()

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
        shown: root.backgroundOpacity > 0 || root.borderWidth > 0 || root.effectiveBlur
    }

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: root.pad }
        spacing: Math.round(6 * root.scaleFactor)

        RowLayout {
            Layout.fillWidth: true
            visible: root.cfgHeader || root.cfgOpen
            MaterialSymbol { visible: root.cfgHeader; text: "task_alt"; iconSize: Math.round(18 * root.scaleFactor); color: root.widgetAccent }
            StyledText {
                Layout.fillWidth: true
                text: root.cfgHeader ? "Tasks" : ""
                font { pixelSize: Math.round(root.fs * 1.1); weight: Font.DemiBold }
                color: root.widgetInk
            }
            MouseArea {
                visible: root.cfgOpen
                Layout.preferredWidth: Math.round(24 * root.scaleFactor); Layout.preferredHeight: Math.round(24 * root.scaleFactor)
                cursorShape: Qt.PointingHandCursor
                onClicked: Quickshell.execDetached(["vega"])
                MaterialSymbol { anchors.centerIn: parent; text: "open_in_new"; iconSize: Math.round(16 * root.scaleFactor); color: root.widgetInkSubtle }
            }
        }

        ListView {
            id: list
            Layout.fillWidth: true
            implicitHeight: contentHeight
            interactive: false
            spacing: Math.round(6 * root.scaleFactor)
            model: items
            Behavior on implicitHeight { NumberAnimation { duration: root.dur; easing.type: Easing.OutCubic } }

            add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: root.dur } }
            remove: Transition { NumberAnimation { property: "opacity"; to: 0; duration: root.dur } }
            displaced: Transition { NumberAnimation { properties: "y"; duration: root.dur; easing.type: Easing.OutCubic } }

            delegate: Item {
                id: row
                required property string key
                required property string tid
                required property string stepId
                required property string title
                required property string project
                required property string due
                required property string dueTime
                required property string color
                readonly property bool done: root.pending[key] !== undefined
                onDoneChanged: if (done) pulse.restart()
                // Once Vega has it, there is nothing left to undo.
                readonly property bool locked: done && root.pending[key].deadline === 0
                readonly property string details: root.cfgDetails ? [project, root.dueLabel(due, dueTime)].filter(s => s).join(" · ") : ""
                width: ListView.view.width
                height: line.implicitHeight

                RowLayout {
                    id: line
                    width: parent.width
                    spacing: Math.round(8 * root.scaleFactor)

                    MouseArea {
                        Layout.preferredWidth: Math.round(22 * root.scaleFactor); Layout.preferredHeight: Math.round(22 * root.scaleFactor)
                        Layout.alignment: Qt.AlignTop
                        enabled: !row.locked
                        cursorShape: row.locked ? Qt.ArrowCursor : Qt.PointingHandCursor
                        onClicked: root.toggle(row.tid, row.stepId)
                        MaterialSymbol {
                            id: box
                            anchors.centerIn: parent
                            text: row.done ? "check_circle" : "radio_button_unchecked"
                            iconSize: Math.round(20 * root.scaleFactor)
                            color: row.done ? root.widgetAccent : root.widgetInkSubtle
                            Behavior on color { ColorAnimation { duration: root.dur } }
                        }
                        SequentialAnimation {
                            id: pulse
                            NumberAnimation { target: box; property: "scale"; to: 1.3; duration: root.dur / 2; easing.type: Easing.OutCubic }
                            NumberAnimation { target: box; property: "scale"; to: 1; duration: root.dur / 2; easing.type: Easing.InOutCubic }
                        }
                    }
                    Rectangle {
                        visible: root.cfgDot && row.color.length > 0
                        Layout.alignment: Qt.AlignTop
                        Layout.topMargin: Math.round(7 * root.scaleFactor)
                        Layout.preferredWidth: Math.round(8 * root.scaleFactor); Layout.preferredHeight: Layout.preferredWidth
                        radius: width / 2
                        color: row.color
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        opacity: row.done ? 0.55 : 1
                        Behavior on opacity { NumberAnimation { duration: root.dur } }

                        Item {
                            Layout.fillWidth: true
                            implicitHeight: label.implicitHeight
                            StyledText {
                                id: label
                                width: parent.width
                                text: row.title
                                elide: Text.ElideRight
                                font.pixelSize: root.fs
                                color: root.widgetInk
                            }
                            // The cross-out draws itself from the left across the text, and back again on undo.
                            Rectangle {
                                anchors.verticalCenter: label.verticalCenter
                                height: Math.max(1, Math.round(1.5 * root.scaleFactor))
                                radius: height / 2
                                color: root.widgetInk
                                width: row.done ? Math.min(label.contentWidth, label.width) : 0
                                Behavior on width { NumberAnimation { duration: root.dur; easing.type: Easing.OutCubic } }
                            }
                        }
                        StyledText {
                            Layout.fillWidth: true
                            visible: row.details.length > 0
                            text: row.details
                            elide: Text.ElideRight
                            font.pixelSize: Math.round(root.fs * 0.8)
                            color: root.widgetInkSubtle
                        }
                    }
                }
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: root.snap.updated === 0 || (items.count === 0 && root.snap.tasks.length === 0)
            text: root.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing to do."
            wrapMode: Text.Wrap
            font.pixelSize: root.fs
            color: root.widgetInkSubtle
        }
        StyledText {
            Layout.fillWidth: true
            visible: root.snap.tasks.length > root.cfgMax
            text: "+" + (root.snap.tasks.length - root.cfgMax) + " more in Vega"
            font.pixelSize: Math.round(root.fs * 0.8)
            color: root.widgetInkSubtle
        }
        StyledText {
            Layout.fillWidth: true
            visible: root.stale
            text: "Last updated " + new Date(root.snap.updated).toLocaleString(Qt.locale(), "d MMM, HH:mm")
            font.pixelSize: Math.round(root.fs * 0.8)
            color: root.widgetInkSubtle
        }
    }
}
