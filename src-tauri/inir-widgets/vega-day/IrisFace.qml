pragma ComponentBehavior: Bound

// Day in iRiS, laid out as iNiR's Up next: small is what is on or next, its hour as the figure, over the day line;
// medium puts that beside the line and the dates left; large has it over the line and the list.
import QtQuick
import QtQuick.Layouts
import qs.modules.iris.widgets

IrisWidgetFace {
    id: root

    readonly property var card: root.widget
    readonly property int capacity: root.medium ? 2 : 5
    readonly property var shown: root.card.rest.slice(0, root.capacity)
    readonly property string kick: root.card.snap.updated === 0 ? "Waiting for Vega" : root.card.kicker + (root.card.kickerNote ? " · " + root.card.kickerNote : "")

    component Open: FaceAction {
        face: root
        visible: root.card.cfgOpen
        glyph: "open_in_new"
        name: "Open Vega"
        onActivated: root.card.openVega()
    }
    component Hero: ColumnLayout {
        spacing: 0
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: false
            FaceHeader { face: root; Layout.fillWidth: true; glyph: "today"; text: root.kick }
            Open { visible: root.card.cfgOpen && !root.small }
        }
        FaceFigure { face: root; text: root.card.figure; size: root.small ? 34 : root.medium ? 30 : 38 }
        FaceText {
            face: root
            Layout.fillWidth: true
            text: root.card.headline
            weight: Font.DemiBold
            size: root.small ? 13 : 15
            wrapMode: Text.WordWrap
            maximumLineCount: 2
        }
    }
    component Line: DayLine {
        card: root.card
        ink: root.ink; inkSub: root.inkSecondary; accent: root.accent
        fs: root.px(13); u: root.k; family: root.fontMain
    }
    component Rows: ColumnLayout {
        spacing: root.dp(8)
        Repeater {
            model: root.card.cfgDetails ? root.shown : []
            DayRow {
                required property var modelData
                Layout.fillWidth: true
                face: root
                date: modelData
                when: modelData.time + (modelData.endTime ? "–" + modelData.endTime : "") + (modelData.subject ? " · " + modelData.subject : "")
            }
        }
    }

    // Small
    ColumnLayout {
        visible: root.small
        anchors.fill: parent
        spacing: 0
        Hero { Layout.fillWidth: true }
        Item { Layout.fillHeight: true }
        Line { Layout.fillWidth: true }
    }

    // Medium
    RowLayout {
        visible: root.medium
        anchors.fill: parent
        spacing: root.dp(14)
        Hero { Layout.fillWidth: false; Layout.preferredWidth: root.contentWidth * 0.4; Layout.alignment: Qt.AlignTop }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: root.dp(10)
            Rows {}
            Item { Layout.fillHeight: true }
            Line { Layout.fillWidth: true }
        }
    }

    // Large
    ColumnLayout {
        visible: root.large
        anchors.fill: parent
        spacing: root.dp(8)
        Hero { Layout.fillWidth: true }
        Line { Layout.fillWidth: true; Layout.topMargin: root.dp(4) }
        Rectangle { Layout.fillWidth: true; Layout.preferredHeight: 1; Layout.topMargin: root.dp(4); color: root.hairline }
        Rows {}
        Item { Layout.fillHeight: true }
    }
}
