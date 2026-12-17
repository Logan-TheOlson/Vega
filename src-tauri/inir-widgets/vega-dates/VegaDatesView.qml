pragma ComponentBehavior: Bound
// The content of the Vega dates widget. The widget (VegaDates.qml) owns the data; this draws it, on the widget's own
// plate or, as an iRiS or Prism face, on the family's glass.

import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets

Item {
    id: view

    required property var widget
    readonly property var w: widget
    // Its host (the widget's own card, or an iRiS or Prism face) gives the room and the ink.
    property real margin: 0
    property bool head: false
    property color ink: "white"
    property color inkSub: "gray"
    property color accent: "white"

    ColumnLayout {
        id: col
        anchors { fill: parent; margins: view.margin }
        spacing: Math.round(6 * view.w.scaleFactor)

        RowLayout {
            Layout.fillWidth: true
            visible: view.head && (view.w.cfgHeader || view.w.cfgOpen)
            MaterialSymbol { visible: view.w.cfgHeader; text: "event"; iconSize: Math.round(18 * view.w.scaleFactor); color: view.accent }
            StyledText {
                Layout.fillWidth: true
                text: view.w.cfgHeader ? "Dates" : ""
                font { pixelSize: Math.round(view.w.fs * 1.1); weight: Font.DemiBold }
                color: view.ink
            }
            MouseArea {
                visible: view.w.cfgOpen
                Layout.preferredWidth: Math.round(24 * view.w.scaleFactor); Layout.preferredHeight: Math.round(24 * view.w.scaleFactor)
                cursorShape: Qt.PointingHandCursor
                onClicked: view.w.openVega()
                MaterialSymbol { anchors.centerIn: parent; text: "open_in_new"; iconSize: Math.round(16 * view.w.scaleFactor); color: view.inkSub }
            }
        }

        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            ColumnLayout {
                width: parent.width
                spacing: Math.round(6 * view.w.scaleFactor)
        Repeater {
            model: view.w.shown
            delegate: RowLayout {
                id: row
                required property var modelData
                Layout.fillWidth: true
                spacing: Math.round(8 * view.w.scaleFactor)

                Rectangle {
                    visible: view.w.cfgDot
                    Layout.alignment: Qt.AlignTop
                    Layout.topMargin: Math.round(6 * view.w.scaleFactor)
                    Layout.preferredWidth: Math.round(8 * view.w.scaleFactor); Layout.preferredHeight: Layout.preferredWidth
                    radius: width / 2
                    color: row.modelData.color ?? view.inkSub
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText {
                        Layout.fillWidth: true
                        text: row.modelData.title
                        elide: Text.ElideRight
                        font.pixelSize: view.w.fs
                        color: view.ink
                    }
                    StyledText {
                        Layout.fillWidth: true
                        visible: view.w.cfgDetails && !view.w.compact
                        text: [view.w.whenLabel(row.modelData), row.modelData.subject].filter(s => s).join(" · ")
                        elide: Text.ElideRight
                        font.pixelSize: Math.round(view.w.fs * 0.8)
                        color: view.inkSub
                    }
                }
            }
        }
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: view.w.snap.updated === 0 || view.w.shown.length === 0
            text: view.w.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing coming up."
            wrapMode: Text.Wrap
            font.pixelSize: view.w.fs
            color: view.inkSub
        }
        StyledText {
            Layout.fillWidth: true
            visible: view.w.snap.dates.length > view.w.shownMax
            text: "+" + (view.w.snap.dates.length - view.w.shownMax) + " more in Vega"
            font.pixelSize: Math.round(view.w.fs * 0.8)
            color: view.inkSub
        }
        StyledText {
            Layout.fillWidth: true
            visible: view.w.stale
            text: "Last updated " + new Date(view.w.snap.updated).toLocaleString(Qt.locale(), "d MMM, HH:mm")
            font.pixelSize: Math.round(view.w.fs * 0.8)
            color: view.inkSub
        }
    }
}
