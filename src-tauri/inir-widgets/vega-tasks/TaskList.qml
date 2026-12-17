pragma ComponentBehavior: Bound
// The tasks as a list that fits its room: the rows slide when one leaves and a ticked one crosses itself out
// (TaskRow). It tells the widget how many rows fit, so the widget keeps only those.

import QtQuick

ListView {
    id: list

    property var card
    property color ink: "white"
    property color inkSub: "gray"
    property color accent: "white"
    property color danger: "red"
    property real fs: 13
    property real u: 1
    property string family: ""
    property bool details: true
    property bool showWhen: true
    property real lead: 1
    // The Material card works the room out itself (it keeps a line for "more in Vega").
    property bool reportFit: true

    readonly property real gap: Math.round(4 * u)
    readonly property real rowH: Math.max(Math.round(26 * u), Math.round(fs * 1.4) + (details ? Math.round(fs * 0.95) : 0))
    readonly property real leadExtra: lead > 1 ? Math.round(fs * (lead - 1) * 1.4) : 0
    readonly property int fitRows: Math.max(1, Math.floor((height - leadExtra + gap) / (rowH + gap)))
    onFitRowsChanged: if (reportFit && visible) card.fit = fitRows
    onVisibleChanged: if (reportFit && visible) card.fit = fitRows

    clip: true
    interactive: false
    spacing: gap
    model: card.itemsModel

    add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: list.card.dur } }
    remove: Transition { NumberAnimation { property: "opacity"; to: 0; duration: list.card.dur } }
    displaced: Transition { NumberAnimation { properties: "y"; duration: list.card.dur; easing.type: Easing.OutCubic } }

    delegate: TaskRow {
        width: ListView.view.width
        card: list.card
        ink: list.ink; inkSub: list.inkSub; accent: list.accent; danger: list.danger
        fs: list.fs; u: list.u; family: list.family
        details: list.details; showWhen: list.showWhen; lead: list.lead; rowH: list.rowH
    }
}
