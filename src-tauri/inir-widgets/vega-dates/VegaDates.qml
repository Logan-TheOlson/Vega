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
    readonly property bool cfgHeader: _readConfigKey("showHeader") ?? true
    readonly property bool cfgOpen: _readConfigKey("showOpenButton") ?? true
    readonly property bool cfgDot: _readConfigKey("showSubjectDot") ?? true
    readonly property bool cfgDetails: _readConfigKey("showDetails") ?? true
    readonly property real textScale: Math.max(0.7, Math.min(1.6, Number(_readConfigKey("fontScale") ?? 100) / 100))
    readonly property int pad: Math.round(14 * scaleFactor)
    readonly property real fs: Math.round(Appearance.font.pixelSize.small * scaleFactor * textScale)

    property var snap: ({ dates: [], updated: 0 })
    property string lastText: ""
    readonly property var shown: snap.dates.slice(0, cfgMax)
    readonly property bool stale: snap.updated > 0 && (Date.now() - snap.updated) > 86400000

    implicitWidth: Math.round(320 * scaleFactor)
    implicitHeight: col.implicitHeight + pad * 2
    resizableAxes: ({ uniform: "widgetScale" })
    resizeMinWidth: 200
    resizeMinHeight: 80

    function load(text): void {
        if (text === lastText) return
        let s
        try { s = JSON.parse(text) } catch (e) { return }
        if (!s || !Array.isArray(s.dates)) return
        lastText = text
        snap = s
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
        shown: root.backgroundOpacity > 0 || root.borderWidth > 0 || root.effectiveBlur
    }

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: root.pad }
        spacing: Math.round(6 * root.scaleFactor)

        RowLayout {
            Layout.fillWidth: true
            visible: root.cfgHeader || root.cfgOpen
            MaterialSymbol { visible: root.cfgHeader; text: "event"; iconSize: Math.round(18 * root.scaleFactor); color: root.widgetAccent }
            StyledText {
                Layout.fillWidth: true
                text: root.cfgHeader ? "Dates" : ""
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

        Repeater {
            model: root.shown
            delegate: RowLayout {
                id: row
                required property var modelData
                Layout.fillWidth: true
                spacing: Math.round(8 * root.scaleFactor)

                Rectangle {
                    visible: root.cfgDot
                    Layout.alignment: Qt.AlignTop
                    Layout.topMargin: Math.round(6 * root.scaleFactor)
                    Layout.preferredWidth: Math.round(8 * root.scaleFactor); Layout.preferredHeight: Layout.preferredWidth
                    radius: width / 2
                    color: row.modelData.color ?? root.widgetInkSubtle
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText {
                        Layout.fillWidth: true
                        text: row.modelData.title
                        elide: Text.ElideRight
                        font.pixelSize: root.fs
                        color: root.widgetInk
                    }
                    StyledText {
                        Layout.fillWidth: true
                        visible: root.cfgDetails
                        text: [root.whenLabel(row.modelData), row.modelData.subject].filter(s => s).join(" · ")
                        elide: Text.ElideRight
                        font.pixelSize: Math.round(root.fs * 0.8)
                        color: root.widgetInkSubtle
                    }
                }
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: root.snap.updated === 0 || root.shown.length === 0
            text: root.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing coming up."
            wrapMode: Text.Wrap
            font.pixelSize: root.fs
            color: root.widgetInkSubtle
        }
        StyledText {
            Layout.fillWidth: true
            visible: root.snap.dates.length > root.cfgMax
            text: "+" + (root.snap.dates.length - root.cfgMax) + " more in Vega"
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
