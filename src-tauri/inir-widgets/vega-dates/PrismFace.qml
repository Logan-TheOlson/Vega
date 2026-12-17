pragma ComponentBehavior: Bound

// Dates in Prism, laid out as iNiR's Up next: the next date's day on the flap, its hour as the figure in the pane with
// its title beside it, the ones after it on the foot.
import QtQuick
import qs.modules.iris.widgets
import qs.modules.iris.widgets.prism

PrismFolder {
    id: root

    readonly property var card: root.widget
    readonly property var dates: root.card.snap.dates
    readonly property var next: root.dates[0] ?? null
    readonly property var after: root.dates.slice(1, root.small ? 1 : root.medium ? 3 : 6)
    readonly property var figure: !root.next ? null : root.next.time ? { main: root.next.time, suffix: "" }
        : { main: String(Number(root.next.date.slice(8))), suffix: root.card.monthLabel(root.next.date) }

    shelf: root.next && (root.next.color ?? "").length > 0 && !root.nothing ? root.next.color : root.nothing ? root.signal : root.accent
    tabGlyph: "event_upcoming"
    tabText: root.card.cfgHeader ? "Up next" : ""
    flapText: root.next ? root.card.dayLabel(root.next.date) : ""
    capInteractive: root.card.cfgOpen
    capGlyph: "open_in_new"
    capName: "Open Vega"
    onCapClicked: root.card.openVega()

    // ── the pane: the next date ──
    Row {
        id: lead
        visible: root.next !== null
        x: root.inset
        y: Math.round(root.paneMiddle - height / 2)
        spacing: root.dp(2)
        FaceFigure { id: hour; face: root; text: root.figure?.main ?? ""; size: root.type(30, 40, 56) }
        FaceText { face: root; y: Math.round(hour.height * 0.52); text: root.figure?.suffix ?? ""; color: root.inkSecondary; size: root.type(12, 13, 16); weight: Font.Bold }
    }
    FaceText {
        visible: root.next !== null && !root.small
        face: root
        x: lead.x + lead.width + root.dp(14)
        width: root.width - root.inset - x
        y: Math.round(root.paneMiddle - height / 2)
        text: root.next ? root.next.title : ""
        size: root.type(14, 16, 20)
        weight: Font.DemiBold
        wrapMode: Text.WordWrap
        maximumLineCount: root.large ? 3 : 2
        elide: Text.ElideRight
    }
    FaceText {
        visible: root.next === null
        face: root
        x: root.inset
        width: root.innerWidth
        y: Math.round(root.paneMiddle - height / 2)
        text: root.card.snap.updated === 0 ? "Waiting for Vega" : "Nothing coming up"
        size: root.type(15, 18, 24)
        weight: Font.Bold
        fontSizeMode: Text.HorizontalFit
        minimumPixelSize: root.px(12)
    }

    // ── the foot: the title (small) or what follows ──
    FaceText {
        visible: root.small && root.next !== null
        face: root
        x: root.inset
        width: root.innerWidth
        y: Math.round(root.footTop + (root.footHeight - height) / 2 - root.dp(2))
        text: root.next ? root.next.title : ""
        size: 14
        weight: Font.DemiBold
        wrapMode: Text.WordWrap
        maximumLineCount: 2
        elide: Text.ElideRight
    }
    Column {
        visible: !root.small && root.after.length > 0
        x: root.inset
        width: root.innerWidth
        y: root.large ? root.footTop + root.dp(14) : Math.round(root.footTop + (root.footHeight - height) / 2 - root.dp(2))
        spacing: root.dp(10)
        Repeater {
            model: root.small ? [] : root.after
            DateRow {
                required property var modelData
                face: root
                tint: root.shelf
                width: root.innerWidth
                date: modelData
                beside: true
                when: root.card.dayLabel(modelData.date) + (modelData.time ? " " + modelData.time : "")
            }
        }
    }
}
