pragma ComponentBehavior: Bound

// Tasks in iRiS: the head with the Open Vega key at its right, then the list, as many rows as fit. Large adds a hairline
// under the head and shows what each task belongs to.
import QtQuick
import QtQuick.Layouts
import qs.modules.iris.widgets

IrisWidgetFace {
    id: root

    readonly property var card: root.widget

    ColumnLayout {
        anchors.fill: parent
        spacing: root.dp(10)
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: false
            FaceHeader { face: root; Layout.fillWidth: true; glyph: "checklist"; text: root.card.cfgHeader ? "Tasks" : "" }
            FaceAction {
                face: root
                visible: root.card.cfgOpen
                glyph: "open_in_new"
                name: "Open Vega"
                onActivated: root.card.openVega()
            }
        }
        Rectangle { visible: root.large; Layout.fillWidth: true; Layout.preferredHeight: 1; color: root.hairline }
        TaskList {
            Layout.fillWidth: true
            Layout.fillHeight: true
            card: root.card
            ink: root.ink; inkSub: root.inkSecondary; accent: root.accent; danger: root.danger
            fs: root.px(13); u: root.k; family: root.fontMain
            details: root.large
            showWhen: !root.small
        }
    }
}
