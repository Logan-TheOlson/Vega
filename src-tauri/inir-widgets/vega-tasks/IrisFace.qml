pragma ComponentBehavior: Bound

// Tasks in iRiS, laid out as iNiR's own Tasks: small is the head with the count and the list; medium puts the count in
// a column beside the list; large has the head over the list and a way to open Vega at its foot.
import QtQuick
import QtQuick.Layouts
import qs.modules.iris.widgets

IrisWidgetFace {
    id: root

    readonly property var card: root.widget
    readonly property int total: root.card.snap.tasks.length

    component Open: FaceAction {
        face: root
        visible: root.card.cfgOpen
        glyph: "open_in_new"
        name: "Open Vega"
        onActivated: root.card.openVega()
    }
    component Tasks: TaskList {
        card: root.card
        ink: root.ink; inkSub: root.inkSecondary; accent: root.accent; danger: root.danger
        fs: root.px(13); u: root.k; family: root.fontMain
    }

    // Small
    ColumnLayout {
        visible: root.small
        anchors.fill: parent
        spacing: root.dp(8)
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: false
            FaceHeader { face: root; Layout.fillWidth: true; glyph: "checklist"; text: root.card.cfgHeader ? "Tasks" : "" }
            FaceFigure { face: root; visible: root.total > 0; text: String(root.total); size: 22 }
        }
        Tasks { Layout.fillWidth: true; Layout.fillHeight: true; details: false; showWhen: false }
    }

    // Medium
    RowLayout {
        visible: root.medium
        anchors.fill: parent
        spacing: root.dp(16)
        ColumnLayout {
            Layout.fillWidth: false
            Layout.preferredWidth: root.contentWidth * 0.26
            Layout.fillHeight: true
            FaceHeader { face: root; Layout.fillWidth: true; glyph: "checklist"; text: root.card.cfgHeader ? "Tasks" : "" }
            Row {
                visible: root.total > 0
                spacing: root.dp(5)
                FaceFigure { id: left; face: root; text: String(root.total); size: 38 }
                FaceText { face: root; anchors.baseline: left.baseline; text: "open"; color: root.inkSecondary; size: 15; weight: Font.DemiBold }
            }
            Item { Layout.fillHeight: true }
            Open {}
        }
        Tasks { Layout.fillWidth: true; Layout.fillHeight: true; details: false; showWhen: true }
    }

    // Large
    ColumnLayout {
        visible: root.large
        anchors.fill: parent
        spacing: root.dp(10)
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: false
            FaceHeader { face: root; Layout.fillWidth: true; glyph: "checklist"; text: root.card.cfgHeader ? "Tasks" : "" }
            FaceFigure { face: root; visible: root.total > 0; text: String(root.total); size: 26 }
        }
        Rectangle { Layout.fillWidth: true; Layout.preferredHeight: 1; color: root.hairline }
        Tasks { Layout.fillWidth: true; Layout.fillHeight: true; details: true; showWhen: true }
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: false
            visible: root.card.cfgOpen
            Open {}
            FaceText {
                face: root
                Layout.fillWidth: true
                text: root.card.snap.updated === 0 ? "Waiting for Vega" : root.card.stale ? "Last updated " + new Date(root.card.snap.updated).toLocaleString(Qt.locale(), "d MMM, HH:mm") : "Open Vega"
                color: root.accent
                size: 13
                weight: Font.DemiBold
                HoverHandler { cursorShape: Qt.PointingHandCursor }
                TapHandler { onTapped: root.card.openVega() }
            }
        }
    }
}
