pragma ComponentBehavior: Bound

// Day in Prism: a folder of glass. "Today" is its tab, what is next its flap; the content is the widget's own
// (VegaDayView.qml) in the pane and foot.
import QtQuick
import qs.modules.iris.widgets
import qs.modules.iris.widgets.prism

PrismFolder {
    id: root

    readonly property var card: root.widget

    tabGlyph: "today"
    tabText: root.card.cfgHeader ? "Today" : ""
    flapText: root.card.snap.updated > 0 ? root.card.short : ""
    capInteractive: root.card.cfgOpen
    capGlyph: root.card.cfgOpen ? "open_in_new" : ""
    capName: "Open Vega"
    onCapClicked: root.card.openVega()

    VegaDayView {
        x: root.inset
        y: root.paneTop
        width: root.innerWidth
        height: Math.max(1, root.footBottom - root.paneTop)
        widget: root.card
        ink: root.ink
        inkSub: root.inkSecondary
        accent: root.shelf
        fs: root.px(12.5)
        u: root.k * root.type(0.82, 0.82, 0.94)
        family: root.fontMain
    }
}
