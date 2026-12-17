pragma ComponentBehavior: Bound
// The day as a thin line, as in Vega: the hour it starts at, the line with today's dates as blocks (overlapping ones
// sharing its height), timed tasks as points and now as a rule, and the hour it ends at.
import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets

RowLayout {
    id: line
    property var card
    property color ink: "white"
    property color inkSub: "gray"
    property color accent: "white"
    property real fs: 13
    property real u: 1
    property string family: ""
    spacing: Math.round(6 * u)

    function hour(h: int): string { return (h % 12 || 12) + (h < 12 || h === 24 ? "a" : "p") }
    component Hour: StyledText {
        font { family: line.family.length > 0 ? line.family : Appearance.font.family.main; pixelSize: Math.round(line.fs * 0.78) }
        color: line.inkSub
    }

    Hour { text: line.hour(line.card.hourFrom) }
    Item {
        Layout.fillWidth: true
        Layout.preferredHeight: Math.round(12 * line.u)
        Rectangle { anchors.fill: parent; radius: height / 2; color: ColorUtils.applyAlpha(line.ink, 0.14) }
        Item {
            anchors.fill: parent
            clip: true
            Repeater {
                model: line.card.blocks
                delegate: Rectangle {
                    required property var modelData
                    x: parent.width * modelData.left / 100
                    y: parent.height * modelData.top / 100
                    width: Math.max(3, parent.width * modelData.width / 100)
                    height: parent.height * modelData.height / 100
                    radius: Math.round(3 * line.u)
                    color: modelData.color.length > 0 ? modelData.color : line.accent
                    opacity: modelData.past ? 0.4 : 1
                }
            }
        }
        Repeater {
            model: line.card.marks
            delegate: Rectangle {
                required property var modelData
                width: Math.round(7 * line.u); height: width; radius: width / 2
                x: parent.width * line.card.pct(modelData.at) / 100 - width / 2
                y: (parent.height - height) / 2
                color: modelData.color.length > 0 ? modelData.color : line.accent
                border { width: Math.max(1, Math.round(1.2 * line.u)); color: line.ink }
            }
        }
        Rectangle {
            visible: line.card.nowPos >= 0
            x: parent.width * line.card.nowPos / 100 - width / 2
            y: -Math.round(2 * line.u)
            width: Math.max(2, Math.round(2 * line.u)); height: parent.height + Math.round(4 * line.u)
            radius: width / 2
            color: line.ink
        }
    }
    Hour { text: line.hour(line.card.hourTo) }
}
