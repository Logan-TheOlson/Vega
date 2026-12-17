pragma ComponentBehavior: Bound

// Dates in iRiS: the family's plate, glass and ink; the content is the widget's own (VegaDatesView.qml).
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
                glyph: root.card.cfgHeader ? "event" : ""
                text: root.card.cfgHeader ? "Dates" : ""
                trailing: root.card.cfgHeader && root.card.snap.dates.length > 0 ? root.card.snap.dates.length + " coming" : ""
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
        VegaDatesView {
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
