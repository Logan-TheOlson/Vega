pragma ComponentBehavior: Bound

// Day in Prism, laid out as iNiR's own: what is on or next on the flap, its hour as the figure in the pane with its
// title beside it, the day line and the dates left on the foot.
import QtQuick
import qs.modules.iris.widgets
import qs.modules.iris.widgets.prism

PrismFolder {
    id: root

    readonly property var card: root.widget
    readonly property var after: root.card.events.slice(0, root.small ? 0 : root.medium ? 1 : 3)

    shelf: root.card.featured && root.card.featured.color.length > 0 && !root.nothing ? root.card.featured.color : root.nothing ? root.signal : root.accent
    tabGlyph: "today"
    tabText: root.card.cfgHeader ? "Today" : ""
    flapText: root.card.snap.updated > 0 ? root.card.kicker + (root.card.kickerNote && !root.small ? " · " + root.card.kickerNote : "") : ""
    capInteractive: root.card.cfgOpen
    capGlyph: "open_in_new"
    capName: "Open Vega"
    onCapClicked: root.card.openVega()

    // ── the pane: what is on or next ──
    FaceFigure {
        id: hour
        face: root
        x: root.inset
        y: Math.round(root.paneMiddle - height / 2)
        text: root.card.figure
        size: root.type(30, 40, 56)
    }
    FaceText {
        visible: !root.small
        face: root
        x: hour.x + hour.width + root.dp(14)
        width: root.width - root.inset - x
        y: Math.round(root.paneMiddle - height / 2)
        text: root.card.snap.updated === 0 ? "Waiting for Vega" : root.card.headline
        size: root.type(14, 16, 20)
        weight: Font.DemiBold
        wrapMode: Text.WordWrap
        maximumLineCount: root.large ? 3 : 2
        elide: Text.ElideRight
    }

    FaceText {
        visible: !root.small && root.card.countdown.length > 0
        face: root
        x: hour.x + hour.width + root.dp(14)
        width: root.width - root.inset - x
        y: root.paneBottom - height - root.dp(root.large ? 14 : 6)
        text: root.card.countdown
        color: root.shelf
        size: root.type(12, 12.5, 14)
        weight: Font.Medium
        elide: Text.ElideRight
    }

    // ── the foot: the day line, and what is left of it ──
    DayLine {
        id: line
        x: root.inset
        width: root.innerWidth
        y: root.footTop + root.dp(root.small ? 14 : 10)
        card: root.card
        ink: root.ink; inkSub: root.inkSecondary; accent: root.shelf
        fs: root.px(12.5); u: root.k * root.type(0.82, 0.82, 0.94); family: root.fontMain
    }
    Column {
        visible: root.after.length > 0 && root.card.cfgDetails
        x: root.inset
        width: root.innerWidth
        y: line.y + line.height + root.dp(10)
        spacing: root.dp(8)
        Repeater {
            model: root.after
            DayRow {
                required property var modelData
                face: root
                tint: root.shelf
                width: root.innerWidth
                date: modelData
                beside: true
                past: modelData.end <= root.card.nowMin
                when: modelData.time
            }
        }
    }
}
