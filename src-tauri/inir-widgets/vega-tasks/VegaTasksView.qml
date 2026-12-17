pragma ComponentBehavior: Bound
// The content of the Vega tasks widget. The widget (VegaTasks.qml) owns the data and the ticking; this draws it, on the
// widget's own plate or, as an iRiS or Prism face, on the family's glass. The host gives the room, the ink and the type
// (fs: body size, u: one unit of space, family), so the same rows read in every design.

import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets

Item {
    id: view

    required property var widget
    readonly property var w: widget
    property real margin: 0
    property bool head: false
    property color ink: "white"
    property color inkSub: "gray"
    property color accent: "white"
    property color danger: "red"
    property real fs: 13
    property real u: 1
    property string family: ""

    readonly property real gap: Math.round(8 * u)
    readonly property real rowGap: Math.round(4 * u)
    readonly property bool details: w.cfgDetails && !w.compact
    // One row's height as drawn: the title, and the line under it when there is one.
    readonly property real rowH: Math.max(Math.round(26 * u), Math.round(fs * 1.4) + (details ? Math.round(fs * 0.95) : 0))
    readonly property real footH: Math.round(fs * 1.5)
    readonly property real availH: height - margin * 2 - (headRow.visible ? headRow.height + col.spacing : 0)
    readonly property int total: w.snap.tasks.length
    readonly property int roomAll: Math.max(1, Math.floor((availH + rowGap) / (rowH + rowGap)))
    readonly property int roomLess: Math.max(1, Math.floor((availH - footH + rowGap) / (rowH + rowGap)))
    // How many rows fit; the "more in Vega" line is only paid for when something is left out.
    readonly property int fit: Math.min(w.cfgMax, total <= Math.min(w.cfgMax, roomAll) ? roomAll : roomLess)
    onFitChanged: if (visible) w.fit = fit
    onVisibleChanged: if (visible) w.fit = fit

    component T: StyledText {
        font.family: view.family.length > 0 ? view.family : Appearance.font.family.main
    }

    ColumnLayout {
        id: col
        anchors { fill: parent; margins: view.margin }
        spacing: view.gap

        RowLayout {
            id: headRow
            Layout.fillWidth: true
            visible: view.head && (view.w.cfgHeader || view.w.cfgOpen)
            MaterialSymbol { visible: view.w.cfgHeader; text: "task_alt"; iconSize: Math.round(18 * view.u); color: view.accent }
            T {
                Layout.fillWidth: true
                text: view.w.cfgHeader ? "Tasks" : ""
                font { pixelSize: Math.round(view.fs * 1.1); weight: Font.DemiBold }
                color: view.ink
            }
            T {
                visible: view.w.cfgHeader && view.total > 0
                text: view.total + " open"
                font.pixelSize: Math.round(view.fs * 0.85)
                color: view.inkSub
            }
            MouseArea {
                visible: view.w.cfgOpen
                Layout.preferredWidth: Math.round(24 * view.u); Layout.preferredHeight: Math.round(24 * view.u)
                cursorShape: Qt.PointingHandCursor
                onClicked: view.w.openVega()
                MaterialSymbol { anchors.centerIn: parent; text: "open_in_new"; iconSize: Math.round(16 * view.u); color: view.inkSub }
            }
        }

        ListView {
            id: list
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            interactive: false
            spacing: view.rowGap
            model: view.w.itemsModel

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
                required property string subject
                required property string due
                required property string dueTime
                required property string color
                readonly property bool done: view.w.pending[key] !== undefined
                onDoneChanged: if (done) pulse.restart()
                // Once Vega has it, there is nothing left to undo.
                readonly property bool locked: done && view.w.pending[key].deadline === 0
                readonly property bool late: due.length > 0 && due < view.w.todayKey
                readonly property string when: view.w.dueLabel(due, dueTime)
                readonly property string meta: [view.w.cfgDot ? "" : subject, project].filter(s => s).join(" · ")
                width: ListView.view.width
                height: view.rowH

                RowLayout {
                    anchors.fill: parent
                    spacing: view.gap

                    MouseArea {
                        Layout.preferredWidth: Math.round(24 * view.u); Layout.preferredHeight: Math.round(24 * view.u)
                        Layout.alignment: Qt.AlignVCenter
                        enabled: !row.locked
                        cursorShape: row.locked ? Qt.ArrowCursor : Qt.PointingHandCursor
                        onClicked: view.w.toggle(row.tid, row.stepId)
                        MaterialSymbol {
                            id: box
                            anchors.centerIn: parent
                            text: row.done ? "check_circle" : "radio_button_unchecked"
                            fill: row.done ? 1 : 0
                            iconSize: Math.round(21 * view.u)
                            color: row.done ? view.accent : view.inkSub
                            Behavior on color { ColorAnimation { duration: view.w.dur } }
                        }
                        SequentialAnimation {
                            id: pulse
                            NumberAnimation { target: box; property: "scale"; to: 1.3; duration: view.w.dur / 2; easing.type: Easing.OutCubic }
                            NumberAnimation { target: box; property: "scale"; to: 1; duration: view.w.dur / 2; easing.type: Easing.InOutCubic }
                        }
                    }
                    // The subject's colour, as a bar down the row.
                    Rectangle {
                        visible: view.w.cfgDot && row.color.length > 0
                        Layout.preferredWidth: Math.max(2, Math.round(3 * view.u))
                        Layout.preferredHeight: parent.height * 0.7
                        Layout.alignment: Qt.AlignVCenter
                        radius: width / 2
                        color: row.color
                        opacity: row.done ? 0.4 : 1
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.alignment: Qt.AlignVCenter
                        spacing: 0
                        opacity: row.done ? 0.55 : 1
                        Behavior on opacity { NumberAnimation { duration: view.w.dur } }

                        Item {
                            Layout.fillWidth: true
                            implicitHeight: label.implicitHeight
                            T {
                                id: label
                                width: parent.width
                                text: row.title
                                elide: Text.ElideRight
                                font { pixelSize: view.fs; weight: Font.Medium }
                                color: view.ink
                            }
                            // The cross-out draws itself from the left across the text, and back again on undo.
                            Rectangle {
                                anchors.verticalCenter: label.verticalCenter
                                height: Math.max(1, Math.round(1.5 * view.u))
                                radius: height / 2
                                color: view.ink
                                width: row.done ? Math.min(label.contentWidth, label.width) : 0
                                Behavior on width { NumberAnimation { duration: view.w.dur; easing.type: Easing.OutCubic } }
                            }
                        }
                        T {
                            Layout.fillWidth: true
                            visible: view.details && row.meta.length > 0
                            text: row.meta
                            elide: Text.ElideRight
                            font.pixelSize: Math.round(view.fs * 0.82)
                            color: view.inkSub
                        }
                    }
                    // When it is due; overdue stands out.
                    T {
                        visible: row.when.length > 0 && !view.w.compact
                        Layout.alignment: Qt.AlignVCenter
                        text: row.when
                        font { pixelSize: Math.round(view.fs * 0.85); weight: row.late ? Font.DemiBold : Font.Normal }
                        color: row.late ? view.danger : view.inkSub
                    }
                }
            }
        }

        T {
            Layout.fillWidth: true
            visible: view.w.snap.updated === 0 || view.total === 0
            text: view.w.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing to do."
            wrapMode: Text.Wrap
            font.pixelSize: view.fs
            color: view.inkSub
        }
        T {
            Layout.fillWidth: true
            visible: view.total > view.w.itemsModel.count && view.w.itemsModel.count > 0
            text: "+" + (view.total - view.w.itemsModel.count) + " more in Vega"
            font.pixelSize: Math.round(view.fs * 0.82)
            color: view.inkSub
        }
        T {
            Layout.fillWidth: true
            visible: view.w.stale
            text: "Last updated " + new Date(view.w.snap.updated).toLocaleString(Qt.locale(), "d MMM, HH:mm")
            font.pixelSize: Math.round(view.fs * 0.82)
            color: view.inkSub
        }
    }
}
