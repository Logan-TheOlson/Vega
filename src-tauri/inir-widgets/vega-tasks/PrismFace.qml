pragma ComponentBehavior: Bound

// Tasks in Prism, laid out as iNiR's own: how many are open on the flap, the first one in the pane as the thing to do
// now (set larger), the next ones on the foot.
import QtQuick
import qs.modules.iris.widgets
import qs.modules.iris.widgets.prism

PrismFolder {
    id: root

    readonly property var card: root.widget
    readonly property int total: root.card.snap.tasks.length

    tabGlyph: "checklist"
    tabText: root.card.cfgHeader ? "Tasks" : ""
    flapText: root.card.snap.updated === 0 ? "" : root.total > 0 ? root.total + " open" : "All done"
    capInteractive: root.card.cfgOpen
    capGlyph: "open_in_new"
    capName: "Open Vega"
    onCapClicked: root.card.openVega()

    TaskList {
        x: root.inset
        y: root.paneTop + root.dp(4)
        width: root.innerWidth
        height: Math.max(1, root.footBottom - y)
        card: root.card
        ink: root.ink; inkSub: root.inkSecondary; accent: root.shelf; danger: root.danger
        fs: root.px(12.5); u: root.k * root.type(0.82, 0.82, 0.94); family: root.fontMain
        lead: root.small ? 1.15 : 1.4
        details: root.large
        showWhen: !root.small
    }
    FaceText {
        visible: root.card.snap.updated > 0 && root.total === 0
        face: root
        x: root.inset
        width: root.innerWidth
        y: Math.round(root.paneMiddle - height / 2)
        text: "Nothing to do"
        size: root.type(15, 18, 24)
        weight: Font.Bold
    }
    FaceText {
        visible: root.card.snap.updated === 0
        face: root
        x: root.inset
        width: root.innerWidth
        y: Math.round(root.paneMiddle - height / 2)
        text: "Waiting for Vega"
        color: root.inkSecondary
        size: root.type(13, 15, 18)
        wrapMode: Text.WordWrap
        maximumLineCount: 2
    }
}
