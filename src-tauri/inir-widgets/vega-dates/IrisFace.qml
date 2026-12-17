pragma ComponentBehavior: Bound

// Dates in iRiS, laid out as iNiR's Up next: small is the next date's day with its hour as the figure; medium puts that
// beside the dates that follow; large has it over the list, grouped by day.
import QtQuick
import QtQuick.Layouts
import qs.modules.iris.widgets

IrisWidgetFace {
    id: root

    readonly property var card: root.widget
    readonly property var dates: root.card.snap.dates
    // What fits: the room under the head, in rows of about this height (a day heading adds to it in large).
    property real room: 0
    readonly property int capacity: root.small ? 1 : Math.max(1, Math.floor(root.room / root.dp(root.large ? 56 : 44)))
    readonly property var shown: root.dates.slice(0, root.capacity)
    readonly property var next: root.shown[0] ?? null
    // The hour leads; a date with none leads with its day number.
    readonly property var figure: !root.next ? null : root.next.time ? { main: root.next.time, suffix: "" }
        : { main: String(Number(root.next.date.slice(8))), suffix: root.card.monthLabel(root.next.date) }

    function when(d: var, full: bool): string {
        const t = d.time ? d.time + (d.endTime ? "–" + d.endTime : "") : "All day"
        return (full ? root.card.dayLabel(d.date) + " " : "") + t + (d.subject ? " · " + d.subject : "")
    }

    component Open: FaceAction {
        face: root
        visible: root.card.cfgOpen
        glyph: "open_in_new"
        name: "Open Vega"
        onActivated: root.card.openVega()
    }
    component Hero: ColumnLayout {
        spacing: 0
        RowLayout {
            Layout.fillWidth: true
            Layout.fillHeight: false
            FaceHeader { face: root; Layout.fillWidth: true; glyph: "event_upcoming"; text: root.next ? root.card.dayLabel(root.next.date) : root.card.cfgHeader ? "Dates" : "" }
            Open { visible: root.card.cfgOpen && !root.small }
        }
        Row {
            visible: root.figure !== null
            spacing: root.dp(5)
            FaceFigure { id: hero; face: root; text: root.figure?.main ?? ""; size: root.small ? 34 : root.medium ? 30 : 38 }
            FaceText { face: root; visible: (root.figure?.suffix ?? "").length > 0; anchors.baseline: hero.baseline; text: root.figure?.suffix ?? ""; color: root.inkSecondary; size: 15; weight: Font.DemiBold }
        }
    }
    component Empty: FaceText {
        face: root
        visible: root.card.snap.updated >= 0 && root.dates.length === 0
        text: root.card.snap.updated === 0 ? "Waiting for Vega" : "Nothing coming up"
        color: root.inkSecondary
        size: 13
    }

    // Small
    ColumnLayout {
        visible: root.small
        anchors.fill: parent
        spacing: 0
        Hero { Layout.fillWidth: true }
        Item { Layout.fillHeight: true }
        DateRow { visible: root.next !== null; Layout.fillWidth: true; face: root; date: root.next ?? ({}); when: root.next ? root.next.subject ?? "" : "" }
        Empty {}
    }

    // Medium
    RowLayout {
        visible: root.medium
        anchors.fill: parent
        spacing: root.dp(14)
        Hero { Layout.fillWidth: false; Layout.preferredWidth: root.contentWidth * 0.3; Layout.alignment: Qt.AlignTop }
        Item {
            id: mediumBox
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            onHeightChanged: if (visible) root.room = height
            onVisibleChanged: if (visible) root.room = height
        ColumnLayout {
            width: parent.width
            spacing: root.dp(8)
            Repeater {
                model: root.medium ? root.shown : []
                DateRow { required property var modelData; Layout.fillWidth: true; face: root; date: modelData; when: root.when(modelData, true) }
            }
            Empty {}
        }
        }
    }

    // Large
    ColumnLayout {
        visible: root.large
        anchors.fill: parent
        spacing: root.dp(8)
        Hero { Layout.fillWidth: true }
        Rectangle { Layout.fillWidth: true; Layout.preferredHeight: 1; color: root.hairline }
        Item {
            id: largeBox
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            onHeightChanged: if (visible) root.room = height
            onVisibleChanged: if (visible) root.room = height
        ColumnLayout {
            width: parent.width
            spacing: root.dp(8)
        Repeater {
            model: root.large ? root.shown : []
            ColumnLayout {
                id: entry
                required property var modelData
                required property int index
                readonly property string day: root.card.dayLabel(modelData.date)
                readonly property bool heading: index === 0 || root.card.dayLabel(root.shown[index - 1].date) !== day
                Layout.fillWidth: true
                Layout.fillHeight: false
                spacing: root.dp(4)
                FaceText { face: root; visible: entry.heading; Layout.fillWidth: true; Layout.topMargin: entry.index === 0 ? 0 : root.dp(4); text: entry.day; color: root.inkTertiary; size: 11.5; weight: Font.DemiBold }
                DateRow { Layout.fillWidth: true; face: root; date: entry.modelData; when: root.when(entry.modelData, false) }
            }
        }
        Empty {}
        }
        }
    }
}
