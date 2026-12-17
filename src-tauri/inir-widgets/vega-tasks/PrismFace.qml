pragma ComponentBehavior: Bound

// Tasks in Prism: a folder of glass. The name is its tab, the count its flap; the content is the widget's own
// (VegaTasksView.qml) in the pane and foot.
import QtQuick
import qs.modules.iris.widgets
import qs.modules.iris.widgets.prism

PrismFolder {
    id: root

    readonly property var card: root.widget

    tabGlyph: "task_alt"
    tabText: root.card.cfgHeader ? "Tasks" : ""
    flapText: root.card.snap.tasks.length > 0 ? root.card.snap.tasks.length + " open" : ""
    capInteractive: root.card.cfgOpen
    capGlyph: root.card.cfgOpen ? "open_in_new" : ""
    capName: "Open Vega"
    onCapClicked: root.card.openVega()

    VegaTasksView {
        x: root.inset
        y: root.paneTop
        width: root.innerWidth
        height: Math.max(1, root.footBottom - root.paneTop)
        widget: root.card
        ink: root.ink
        inkSub: root.inkSecondary
        accent: root.shelf
        danger: root.danger
        fs: root.px(12.5)
        u: root.k * root.type(0.82, 0.82, 0.94)
        family: root.fontMain
    }
}
