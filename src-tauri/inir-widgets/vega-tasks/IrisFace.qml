pragma ComponentBehavior: Bound

// Tasks in iRiS: the family's plate, glass and ink; the content is the widget's own (VegaTasksView.qml).
import QtQuick
import QtQuick.Layouts
import qs.modules.iris.widgets

IrisWidgetFace {
    id: root

    readonly property var card: root.widget
    padding: root.dp(14)

    ColumnLayout {
        anchors.fill: parent
        spacing: root.dp(8)

        RowLayout {
            Layout.fillWidth: true
            visible: root.card.cfgHeader || root.card.cfgOpen
            FaceHeader {
                face: root
                Layout.fillWidth: true
                glyph: root.card.cfgHeader ? "task_alt" : ""
                text: root.card.cfgHeader ? "Tasks" : ""
                trailing: root.card.cfgHeader && root.card.snap.tasks.length > 0 ? root.card.snap.tasks.length + " open" : ""
                tint: root.heading
            }
            FaceAction {
                face: root
                visible: root.card.cfgOpen
                glyph: "open_in_new"
                name: "Open Vega"
                onActivated: root.card.openVega()
            }
        }
        VegaTasksView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            widget: root.card
            ink: root.ink
            inkSub: root.inkSecondary
            accent: root.accent
            danger: root.danger
            fs: root.px(13)
            u: root.k
            family: root.fontMain
        }
    }
}
