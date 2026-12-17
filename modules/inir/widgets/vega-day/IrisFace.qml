pragma ComponentBehavior: Bound

// Day in iRiS: the head, the day line right under it, then what is on or next. Small leads with its hour as the figure;
// medium and large list today's dates (the ones over are dimmed), as many as fit.
import QtQuick
import QtQuick.Layouts
import qs.modules.iris.widgets

IrisWidgetFace {
    id: root

    readonly property var card: root.widget
    readonly property string kick: root.card.snap.updated === 0 ? "Waiting for Vega" : root.card.kicker + (root.card.kickerNote ? " · " + root.card.kickerNote : "")
    property real room: 0
    readonly property int capacity: Math.max(1, Math.floor(root.room / root.dp(32)))

    ColumnLayout {
        anchors.fill: parent
        spacing: root.dp(10)

        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: false
            FaceHeader { face: root; Layout.fillWidth: true; glyph: "today"; text: root.kick }
            FaceAction {
                face: root
                visible: root.card.cfgOpen
                glyph: "open_in_new"
                name: "Open Vega"
                onActivated: root.card.openVega()
            }
        }
        DayLine {
            Layout.fillWidth: true
            card: root.card
            ink: root.ink; inkSub: root.inkSecondary; accent: root.accent
            fs: root.px(13); u: root.k; family: root.fontMain
        }
        // Small: what is on or next.
        ColumnLayout {
            visible: root.small
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 0
            FaceFigure { face: root; text: root.card.figure; size: 34 }
            FaceText { face: root; Layout.fillWidth: true; text: root.card.headline; weight: Font.DemiBold; size: 13; wrapMode: Text.WordWrap; maximumLineCount: 2 }
            FaceText { face: root; Layout.fillWidth: true; visible: root.card.countdown.length > 0; text: root.card.countdown; color: root.accent; size: 12.5; weight: Font.Medium }
            Item { Layout.fillHeight: true }
        }
        FaceText { face: root; Layout.fillWidth: true; visible: !root.small && root.card.countdown.length > 0; text: root.card.countdown; color: root.accent; size: 13; weight: Font.DemiBold }
        // Medium and large: today's dates.
        Item {
            visible: !root.small
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            onHeightChanged: if (visible) root.room = height
            onVisibleChanged: if (visible) root.room = height
            ColumnLayout {
                width: parent.width
                spacing: root.dp(10)
                Repeater {
                    model: root.card.cfgDetails ? root.card.events.slice(0, root.capacity) : []
                    DayRow {
                        required property var modelData
                        Layout.fillWidth: true
                        face: root
                        date: modelData
                        beside: true
                        past: modelData.end <= root.card.nowMin
                        when: modelData.time + (modelData.endTime ? "–" + modelData.endTime : "")
                    }
                }
                FaceText {
                    face: root
                    visible: root.card.events.length === 0
                    text: root.card.snap.updated === 0 ? "Turn the integration on in Vega's settings" : "Nothing timed today"
                    color: root.inkSecondary
                    size: 13
                }
            }
        }
    }
}
