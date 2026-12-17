pragma ComponentBehavior: Bound
// The content of the Vega day widget: what is on or next, the day as a line, and the rest of the day. The widget
// (VegaDay.qml) owns the data and the clock; this draws it in the host's room, ink and type.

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
    property real fs: 13
    property real u: 1
    property string family: ""

    readonly property real gap: Math.round(10 * u)
    readonly property real rowH: Math.round(fs * 1.5)
    readonly property real barH: Math.round((w.compact ? 22 : 34) * u)
    readonly property int rowsFit: Math.max(0, Math.floor((restBox.height + Math.round(4 * u)) / (rowH + Math.round(4 * u))))

    component T: StyledText {
        font.family: view.family.length > 0 ? view.family : Appearance.font.family.main
    }

    ColumnLayout {
        anchors { fill: parent; margins: view.margin }
        spacing: view.gap

        RowLayout {
            Layout.fillWidth: true
            visible: view.head && (view.w.cfgHeader || view.w.cfgOpen)
            MaterialSymbol { visible: view.w.cfgHeader; text: "today"; iconSize: Math.round(18 * view.u); color: view.accent }
            T {
                Layout.fillWidth: true
                text: view.w.cfgHeader ? "Today" : ""
                font { pixelSize: Math.round(view.fs * 1.1); weight: Font.DemiBold }
                color: view.ink
            }
            T {
                visible: view.w.cfgHeader
                text: view.w.dateText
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

        DayLine {
            Layout.fillWidth: true
            card: view.w
            ink: view.ink; inkSub: view.inkSub; accent: view.accent
            fs: view.fs; u: view.u; family: view.family
        }

        // What is on, or next.
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 0
            T {
                Layout.fillWidth: true
                text: view.w.snap.updated === 0 ? "WAITING" : view.w.eyebrow
                elide: Text.ElideRight
                font { pixelSize: Math.round(view.fs * 0.8); weight: Font.DemiBold; letterSpacing: 1 }
                color: view.accent
            }
            T {
                Layout.fillWidth: true
                text: view.w.snap.updated === 0 ? "Turn the integration on in Vega's settings." : view.w.headline
                elide: Text.ElideRight
                font { pixelSize: Math.round(view.fs * (view.w.compact ? 1.2 : 1.55)); weight: Font.DemiBold }
                color: view.ink
            }
            T {
                Layout.fillWidth: true
                visible: view.w.countdown.length > 0
                text: view.w.countdown
                elide: Text.ElideRight
                font { pixelSize: Math.round(view.fs * 0.9); weight: Font.Medium }
                color: view.accent
            }
            T {
                Layout.fillWidth: true
                visible: view.w.cfgDetails && !view.w.compact && view.w.featured !== null
                text: view.w.featured ? [view.w.featured.time + (view.w.featured.endTime ? "–" + view.w.featured.endTime : ""), view.w.featured.subject].filter(s => s).join(" · ") : ""
                elide: Text.ElideRight
                font.pixelSize: Math.round(view.fs * 0.85)
                color: view.inkSub
            }
        }

        // Today's dates, as many as fit.
        Item {
            id: restBox
            Layout.fillWidth: true
            Layout.fillHeight: true
            visible: !view.w.compact && view.w.cfgDetails
            clip: true
            ColumnLayout {
                width: parent.width
                spacing: Math.round(4 * view.u)
                Repeater {
                    model: view.w.events.slice(0, view.rowsFit)
                    delegate: RowLayout {
                        required property var modelData
                        Layout.fillWidth: true
                        Layout.preferredHeight: view.rowH
                        spacing: view.gap
                        opacity: modelData.end <= view.w.nowMin ? 0.45 : 1
                        T {
                            Layout.preferredWidth: Math.round(view.fs * 3.4)
                            text: modelData.time
                            font { pixelSize: Math.round(view.fs * 0.9); weight: Font.DemiBold }
                            color: view.inkSub
                        }
                        Rectangle {
                            Layout.preferredWidth: Math.max(2, Math.round(3 * view.u)); Layout.preferredHeight: view.rowH * 0.7
                            radius: width / 2
                            color: modelData.color.length > 0 ? modelData.color : view.accent
                        }
                        T {
                            Layout.fillWidth: true
                            text: modelData.title
                            elide: Text.ElideRight
                            font.pixelSize: Math.round(view.fs * 0.95)
                            color: view.ink
                        }
                    }
                }
            }
        }
        Item { Layout.fillHeight: true; visible: !restBox.visible }
    }
}
