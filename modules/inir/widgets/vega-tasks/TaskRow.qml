pragma ComponentBehavior: Bound
// One task row of the Vega tasks widget: tick, subject colour, title with its cross-out, what is under it, when it is
// due. Drawn the same on the widget's own card and on the iRiS and Prism faces; the host gives the ink and the type.

import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets

Item {
    id: row

    // The model's fields.
    required property int index
    required property string key
    required property string tid
    required property string stepId
    required property string title
    required property string project
    required property string subject
    required property string due
    required property string dueTime
    required property string color

    property var card
    property color ink: "white"
    property color inkSub: "gray"
    property color accent: "white"
    property color danger: "red"
    property real fs: 13
    property real u: 1
    property string family: ""
    property bool details: true
    property bool showWhen: true
    // Prism: the first task is the one to do now, set larger.
    property real lead: 1
    property real rowH: 30
    readonly property bool big: index === 0 && lead > 1

    readonly property bool done: card.pending[key] !== undefined
    onDoneChanged: if (done) pulse.restart()
    // Once Vega has it, there is nothing left to undo.
    readonly property bool locked: done && card.pending[key].deadline === 0
    readonly property bool late: due.length > 0 && due < card.todayKey
    readonly property string when: card.dueLabel(due, dueTime)
    readonly property string meta: [card.cfgDot ? "" : subject, project].filter(s => s).join(" · ")
    readonly property real titleSize: Math.round(fs * (big ? lead : 1))

    height: big ? rowH + Math.round(fs * (lead - 1) * 1.4) : rowH

    RowLayout {
        anchors.fill: parent
        spacing: Math.round(8 * row.u)

        MouseArea {
            Layout.preferredWidth: Math.round(24 * row.u); Layout.preferredHeight: Math.round(24 * row.u)
            Layout.alignment: Qt.AlignVCenter
            enabled: !row.locked
            cursorShape: row.locked ? Qt.ArrowCursor : Qt.PointingHandCursor
            onClicked: row.card.toggle(row.tid, row.stepId)
            MaterialSymbol {
                id: box
                anchors.centerIn: parent
                text: row.done ? "check_circle" : "radio_button_unchecked"
                fill: row.done ? 1 : 0
                iconSize: Math.round(21 * row.u)
                color: row.done ? row.accent : row.inkSub
                Behavior on color { ColorAnimation { duration: row.card.dur } }
            }
            SequentialAnimation {
                id: pulse
                NumberAnimation { target: box; property: "scale"; to: 1.3; duration: row.card.dur / 2; easing.type: Easing.OutCubic }
                NumberAnimation { target: box; property: "scale"; to: 1; duration: row.card.dur / 2; easing.type: Easing.InOutCubic }
            }
        }
        // The subject's colour, as a bar down the row.
        Rectangle {
            visible: row.card.cfgDot && row.color.length > 0
            Layout.preferredWidth: Math.max(2, Math.round(3 * row.u))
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
            Behavior on opacity { NumberAnimation { duration: row.card.dur } }

            Item {
                Layout.fillWidth: true
                implicitHeight: label.implicitHeight
                StyledText {
                    id: label
                    width: parent.width
                    text: row.title
                    elide: Text.ElideRight
                    font { family: row.family.length > 0 ? row.family : Appearance.font.family.main; pixelSize: row.titleSize; weight: row.big ? Font.DemiBold : Font.Medium }
                    color: row.ink
                }
                // The cross-out draws itself from the left across the text, and back again on undo.
                Rectangle {
                    anchors.verticalCenter: label.verticalCenter
                    height: Math.max(1, Math.round(1.5 * row.u))
                    radius: height / 2
                    color: row.ink
                    width: row.done ? Math.min(label.contentWidth, label.width) : 0
                    Behavior on width { NumberAnimation { duration: row.card.dur; easing.type: Easing.OutCubic } }
                }
            }
            StyledText {
                Layout.fillWidth: true
                visible: (row.details || row.big) && row.card.cfgDetails && row.meta.length > 0
                text: row.meta
                elide: Text.ElideRight
                font { family: row.family.length > 0 ? row.family : Appearance.font.family.main; pixelSize: Math.round(row.fs * 0.82) }
                color: row.inkSub
            }
        }
        // When it is due; overdue stands out.
        StyledText {
            visible: row.when.length > 0 && row.showWhen
            Layout.alignment: Qt.AlignVCenter
            text: row.when
            font { family: row.family.length > 0 ? row.family : Appearance.font.family.main; pixelSize: Math.round(row.fs * 0.85); weight: row.late ? Font.DemiBold : Font.Normal }
            color: row.late ? row.danger : row.inkSub
        }
    }
}
