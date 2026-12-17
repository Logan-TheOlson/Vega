pragma ComponentBehavior: Bound
// The content of the Vega tasks widget. The widget (VegaTasks.qml) owns the data and the ticking; this draws it, on the
// widget's own plate or, as an iRiS or Prism face, on the family's glass.

import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets

Item {
    id: view

    required property var widget
    readonly property var w: widget

    implicitWidth: Math.round(320 * w.scaleFactor)
    implicitHeight: col.implicitHeight + w.pad * 2

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: view.w.pad }
        spacing: Math.round(6 * view.w.scaleFactor)

        RowLayout {
            Layout.fillWidth: true
            visible: view.w.cfgHeader || view.w.cfgOpen
            MaterialSymbol { visible: view.w.cfgHeader; text: "task_alt"; iconSize: Math.round(18 * view.w.scaleFactor); color: view.w.widgetAccent }
            StyledText {
                Layout.fillWidth: true
                text: view.w.cfgHeader ? "Tasks" : ""
                font { pixelSize: Math.round(view.w.fs * 1.1); weight: Font.DemiBold }
                color: view.w.widgetInk
            }
            MouseArea {
                visible: view.w.cfgOpen
                Layout.preferredWidth: Math.round(24 * view.w.scaleFactor); Layout.preferredHeight: Math.round(24 * view.w.scaleFactor)
                cursorShape: Qt.PointingHandCursor
                onClicked: view.w.openVega()
                MaterialSymbol { anchors.centerIn: parent; text: "open_in_new"; iconSize: Math.round(16 * view.w.scaleFactor); color: view.w.widgetInkSubtle }
            }
        }

        ListView {
            id: list
            Layout.fillWidth: true
            implicitHeight: contentHeight
            interactive: false
            spacing: Math.round(6 * view.w.scaleFactor)
            model: view.w.itemsModel
            Behavior on implicitHeight { NumberAnimation { duration: view.w.dur; easing.type: Easing.OutCubic } }

            add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: view.w.dur } }
            remove: Transition { NumberAnimation { property: "opacity"; to: 0; duration: view.w.dur } }
            displaced: Transition { NumberAnimation { properties: "y"; duration: view.w.dur; easing.type: Easing.OutCubic } }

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
                readonly property bool done: view.w.pending[key] !== undefined
                onDoneChanged: if (done) pulse.restart()
                // Once Vega has it, there is nothing left to undo.
                readonly property bool locked: done && view.w.pending[key].deadline === 0
                readonly property string details: view.w.cfgDetails && !view.w.compact ? [project, view.w.dueLabel(due, dueTime)].filter(s => s).join(" · ") : ""
                width: ListView.view.width
                height: line.implicitHeight

                RowLayout {
                    id: line
                    width: parent.width
                    spacing: Math.round(8 * view.w.scaleFactor)

                    MouseArea {
                        Layout.preferredWidth: Math.round(22 * view.w.scaleFactor); Layout.preferredHeight: Math.round(22 * view.w.scaleFactor)
                        Layout.alignment: Qt.AlignTop
                        enabled: !row.locked
                        cursorShape: row.locked ? Qt.ArrowCursor : Qt.PointingHandCursor
                        onClicked: view.w.toggle(row.tid, row.stepId)
                        MaterialSymbol {
                            id: box
                            anchors.centerIn: parent
                            text: row.done ? "check_circle" : "radio_button_unchecked"
                            iconSize: Math.round(20 * view.w.scaleFactor)
                            color: row.done ? view.w.widgetAccent : view.w.widgetInkSubtle
                            Behavior on color { ColorAnimation { duration: view.w.dur } }
                        }
                        SequentialAnimation {
                            id: pulse
                            NumberAnimation { target: box; property: "scale"; to: 1.3; duration: view.w.dur / 2; easing.type: Easing.OutCubic }
                            NumberAnimation { target: box; property: "scale"; to: 1; duration: view.w.dur / 2; easing.type: Easing.InOutCubic }
                        }
                    }
                    Rectangle {
                        visible: view.w.cfgDot && row.color.length > 0
                        Layout.alignment: Qt.AlignTop
                        Layout.topMargin: Math.round(7 * view.w.scaleFactor)
                        Layout.preferredWidth: Math.round(8 * view.w.scaleFactor); Layout.preferredHeight: Layout.preferredWidth
                        radius: width / 2
                        color: row.color
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        opacity: row.done ? 0.55 : 1
                        Behavior on opacity { NumberAnimation { duration: view.w.dur } }

                        Item {
                            Layout.fillWidth: true
                            implicitHeight: label.implicitHeight
                            StyledText {
                                id: label
                                width: parent.width
                                text: row.title
                                elide: Text.ElideRight
                                font.pixelSize: view.w.fs
                                color: view.w.widgetInk
                            }
                            // The cross-out draws itself from the left across the text, and back again on undo.
                            Rectangle {
                                anchors.verticalCenter: label.verticalCenter
                                height: Math.max(1, Math.round(1.5 * view.w.scaleFactor))
                                radius: height / 2
                                color: view.w.widgetInk
                                width: row.done ? Math.min(label.contentWidth, label.width) : 0
                                Behavior on width { NumberAnimation { duration: view.w.dur; easing.type: Easing.OutCubic } }
                            }
                        }
                        StyledText {
                            Layout.fillWidth: true
                            visible: row.details.length > 0
                            text: row.details
                            elide: Text.ElideRight
                            font.pixelSize: Math.round(view.w.fs * 0.8)
                            color: view.w.widgetInkSubtle
                        }
                    }
                }
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: view.w.snap.updated === 0 || (view.w.itemsModel.count === 0 && view.w.snap.tasks.length === 0)
            text: view.w.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing to do."
            wrapMode: Text.Wrap
            font.pixelSize: view.w.fs
            color: view.w.widgetInkSubtle
        }
        StyledText {
            Layout.fillWidth: true
            visible: view.w.snap.tasks.length > view.w.shownMax
            text: "+" + (view.w.snap.tasks.length - view.w.shownMax) + " more in Vega"
            font.pixelSize: Math.round(view.w.fs * 0.8)
            color: view.w.widgetInkSubtle
        }
        StyledText {
            Layout.fillWidth: true
            visible: view.w.stale
            text: "Last updated " + new Date(view.w.snap.updated).toLocaleString(Qt.locale(), "d MMM, HH:mm")
            font.pixelSize: Math.round(view.w.fs * 0.8)
            color: view.w.widgetInkSubtle
        }
    }
}
