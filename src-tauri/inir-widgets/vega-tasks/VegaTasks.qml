pragma ComponentBehavior: Bound
// Vega tasks: the open tasks Vega writes to its snapshot. Ticking one records it in Vega's inbox; Vega completes it.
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
        widgetScale: 100, widgetOpacity: 100, colorMode: "auto", dim: 0,
        surfaceStyle: "card", maxItems: 6, fontScale: 100,
        x: 120, y: 160
    })

    // Vega fills this in when it installs the widget: the folder of the Vega that installed it.
    readonly property string channelDir: "@CHANNEL_DIR@"
    readonly property string cfgSurfaceStyle: _readConfigKey("surfaceStyle") ?? "card"
    readonly property int cfgMax: Number(_readConfigKey("maxItems") ?? 6)
    readonly property real textScale: Math.max(0.7, Math.min(1.6, Number(_readConfigKey("fontScale") ?? 100) / 100))
    readonly property int pad: Math.round(14 * scaleFactor)
    readonly property real fs: Math.round(Appearance.font.pixelSize.small * scaleFactor * textScale)

    // What the snapshot says, and what was ticked here that Vega has not yet taken out of it.
    property var snap: ({ tasks: [], updated: 0 })
    property var pending: ({})
    readonly property var shown: snap.tasks.slice(0, cfgMax)
    readonly property bool stale: snap.updated > 0 && (Date.now() - snap.updated) > 86400000

    implicitWidth: Math.round(320 * scaleFactor)
    implicitHeight: col.implicitHeight + pad * 2
    resizableAxes: ({ uniform: "widgetScale" })
    resizeMinWidth: 200
    resizeMinHeight: 80

    function keyOf(t): string { return t.id + "/" + (t.stepId ?? "") }

    function tick(t): void {
        const p = Object.assign({}, pending)
        p[keyOf(t)] = true
        pending = p
        const line = JSON.stringify({ task: t.id, step: t.stepId })
        Quickshell.execDetached(["sh", "-c", "mkdir -p \"$2\" && printf '%s\\n' \"$1\" >> \"$2/inbox.jsonl\"", "sh", line, channelDir])
    }

    function load(text): void {
        let s
        try { s = JSON.parse(text) } catch (e) { return }
        if (!s || !Array.isArray(s.tasks)) return
        // A tick is forgotten once Vega has taken the task out of the snapshot.
        const present = {}
        for (const t of s.tasks) present[keyOf(t)] = true
        const p = {}
        for (const k in pending) if (present[k]) p[k] = true
        pending = p
        snap = s
    }

    function dueLabel(t): string {
        if (!t.due) return ""
        const now = new Date()
        const key = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
        const today = key(now)
        const tomorrow = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
        const [y, m, d] = t.due.split("-").map(Number)
        const text = t.due < today ? "Overdue" : t.due === today ? "Today" : t.due === tomorrow ? "Tomorrow"
            : new Date(y, m - 1, d).toLocaleDateString(Qt.locale(), "ddd d MMM")
        return t.dueTime ? text + " " + t.dueTime : text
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

    Rectangle {
        anchors.fill: parent
        radius: root.cfgSurfaceStyle === "pill" ? Appearance.rounding.large : (root.cornerRadiusOverride >= 0 ? root.cornerRadiusOverride : Appearance.rounding.normal)
        color: root.cfgSurfaceStyle === "minimal" || root.cfgSurfaceStyle === "outline" ? "transparent"
            : ColorUtils.applyAlpha(root.colText, Math.max(root.backgroundOpacity, 0.10))
        border.width: root.cfgSurfaceStyle === "outline" ? Math.max(1, root.borderWidth) : 0
        border.color: ColorUtils.applyAlpha(root.colText, Math.max(root.borderOpacity, 0.16))
    }

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: root.pad }
        spacing: Math.round(6 * root.scaleFactor)

        RowLayout {
            Layout.fillWidth: true
            MaterialSymbol { text: "task_alt"; iconSize: Math.round(18 * root.scaleFactor); color: root.colText }
            StyledText {
                Layout.fillWidth: true
                text: "Tasks"
                font { pixelSize: Math.round(root.fs * 1.1); weight: Font.DemiBold }
                color: root.colText
            }
            MouseArea {
                Layout.preferredWidth: Math.round(24 * root.scaleFactor); Layout.preferredHeight: Math.round(24 * root.scaleFactor)
                cursorShape: Qt.PointingHandCursor
                onClicked: Quickshell.execDetached(["vega"])
                MaterialSymbol { anchors.centerIn: parent; text: "open_in_new"; iconSize: Math.round(16 * root.scaleFactor); color: ColorUtils.applyAlpha(root.colText, 0.6) }
            }
        }

        Repeater {
            model: root.shown
            delegate: RowLayout {
                id: row
                required property var modelData
                readonly property bool done: !!root.pending[root.keyOf(modelData)]
                Layout.fillWidth: true
                spacing: Math.round(8 * root.scaleFactor)

                MouseArea {
                    Layout.preferredWidth: Math.round(22 * root.scaleFactor); Layout.preferredHeight: Math.round(22 * root.scaleFactor)
                    enabled: !row.done
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.tick(row.modelData)
                    MaterialSymbol {
                        anchors.centerIn: parent
                        text: row.done ? "check_circle" : "radio_button_unchecked"
                        iconSize: Math.round(20 * root.scaleFactor)
                        color: row.done ? root.colText : ColorUtils.applyAlpha(root.colText, 0.7)
                    }
                }
                Rectangle {
                    visible: !!row.modelData.color
                    Layout.preferredWidth: Math.round(8 * root.scaleFactor); Layout.preferredHeight: Layout.preferredWidth
                    radius: width / 2
                    color: row.modelData.color ?? "transparent"
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText {
                        Layout.fillWidth: true
                        text: row.modelData.title
                        elide: Text.ElideRight
                        font.pixelSize: root.fs
                        font.strikeout: row.done
                        color: ColorUtils.applyAlpha(root.colText, row.done ? 0.5 : 1)
                    }
                    StyledText {
                        Layout.fillWidth: true
                        visible: text.length > 0
                        text: [row.modelData.project, root.dueLabel(row.modelData)].filter(s => s).join(" · ")
                        elide: Text.ElideRight
                        font.pixelSize: Math.round(root.fs * 0.8)
                        color: ColorUtils.applyAlpha(root.colText, 0.55)
                    }
                }
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: root.snap.updated === 0 || root.shown.length === 0
            text: root.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing to do."
            wrapMode: Text.Wrap
            font.pixelSize: root.fs
            color: ColorUtils.applyAlpha(root.colText, 0.6)
        }
        StyledText {
            Layout.fillWidth: true
            visible: root.snap.tasks.length > root.cfgMax
            text: "+" + (root.snap.tasks.length - root.cfgMax) + " more in Vega"
            font.pixelSize: Math.round(root.fs * 0.8)
            color: ColorUtils.applyAlpha(root.colText, 0.55)
        }
        StyledText {
            Layout.fillWidth: true
            visible: root.stale
            text: "Last updated " + new Date(root.snap.updated).toLocaleString(Qt.locale(), "d MMM, HH:mm")
            font.pixelSize: Math.round(root.fs * 0.8)
            color: ColorUtils.applyAlpha(root.colText, 0.45)
        }
    }
}
