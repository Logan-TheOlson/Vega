pragma ComponentBehavior: Bound
// The content of the Vega dates widget. The widget (VegaDates.qml) owns the data; this draws it, on the widget's own
// plate or, as an iRiS or Prism face, on the family's glass. The host gives the room, the ink and the type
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

    readonly property real gap: Math.round(10 * u)
    readonly property real rowGap: Math.round(6 * u)
    readonly property bool details: w.cfgDetails && !w.compact
    readonly property real rowH: Math.max(Math.round(30 * u), Math.round(fs * 1.4) + (details ? Math.round(fs * 0.95) : 0))
    readonly property real footH: Math.round(fs * 1.5)
    readonly property real availH: height - margin * 2 - (headRow.visible ? headRow.height + col.spacing : 0)
    readonly property int total: w.snap.dates.length
    readonly property int roomAll: Math.max(1, Math.floor((availH + rowGap) / (rowH + rowGap)))
    readonly property int roomLess: Math.max(1, Math.floor((availH - footH + rowGap) / (rowH + rowGap)))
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
            MaterialSymbol { visible: view.w.cfgHeader; text: "event"; iconSize: Math.round(18 * view.u); color: view.accent }
            T {
                Layout.fillWidth: true
                text: view.w.cfgHeader ? "Dates" : ""
                font { pixelSize: Math.round(view.fs * 1.1); weight: Font.DemiBold }
                color: view.ink
            }
            T {
                visible: view.w.cfgHeader && view.total > 0
                text: view.total + " coming"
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

        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            ColumnLayout {
                width: parent.width
                spacing: view.rowGap
                Repeater {
                    model: view.w.shown
                    delegate: RowLayout {
                        id: row
                        required property var modelData
                        Layout.fillWidth: true
                        Layout.preferredHeight: view.rowH
                        spacing: view.gap

                        // When: the time, and the day under it.
                        ColumnLayout {
                            Layout.preferredWidth: Math.round(view.fs * 4.2)
            Layout.minimumWidth: Math.round(view.fs * 4.2)
            Layout.maximumWidth: Math.round(view.fs * 4.2)
                            Layout.alignment: Qt.AlignVCenter
                            spacing: 0
                            T {
                                Layout.fillWidth: true
                                text: row.modelData.time ? row.modelData.time : "All day"
                                elide: Text.ElideRight
                                font { pixelSize: view.fs; weight: Font.DemiBold }
                                color: view.ink
                            }
                            T {
                                Layout.fillWidth: true
                                visible: !view.w.compact
                                text: view.w.dayLabel(row.modelData.date)
                                elide: Text.ElideRight
                                font.pixelSize: Math.round(view.fs * 0.82)
                                color: view.w.isToday(row.modelData.date) ? view.accent : view.inkSub
                            }
                        }
                        // The subject's colour, as a bar down the row.
                        Rectangle {
                            visible: view.w.cfgDot
                            Layout.preferredWidth: Math.max(2, Math.round(3 * view.u))
                            Layout.preferredHeight: view.rowH * 0.78
                            Layout.alignment: Qt.AlignVCenter
                            radius: width / 2
                            color: row.modelData.color ?? view.inkSub
                        }
                        ColumnLayout {
                            Layout.fillWidth: true
                            Layout.alignment: Qt.AlignVCenter
                            spacing: 0
                            T {
                                Layout.fillWidth: true
                                text: row.modelData.title
                                elide: Text.ElideRight
                                font { pixelSize: view.fs; weight: Font.Medium }
                                color: view.ink
                            }
                            T {
                                Layout.fillWidth: true
                                visible: view.details
                                text: [row.modelData.endTime ? "until " + row.modelData.endTime : "", row.modelData.subject].filter(s => s).join(" · ")
                                elide: Text.ElideRight
                                font.pixelSize: Math.round(view.fs * 0.82)
                                color: view.inkSub
                            }
                        }
                    }
                }
            }
        }

        T {
            Layout.fillWidth: true
            visible: view.w.snap.updated === 0 || view.total === 0
            text: view.w.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing coming up."
            wrapMode: Text.Wrap
            font.pixelSize: view.fs
            color: view.inkSub
        }
        T {
            Layout.fillWidth: true
            visible: view.total > view.w.shown.length && view.w.shown.length > 0
            text: "+" + (view.total - view.w.shown.length) + " more in Vega"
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
