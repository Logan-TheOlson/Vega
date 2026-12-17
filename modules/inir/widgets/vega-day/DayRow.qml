pragma ComponentBehavior: Bound
// One date on an iRiS or Prism face: its subject's colour as a bar, the title, and when under it (or at its right).
import QtQuick
import qs.modules.iris.widgets

Item {
    id: line
    required property var face
    required property var date
    property color tint: line.face.accent
    property string when: ""
    property bool beside: false
    // A date already over.
    property bool past: false
    readonly property real gap: line.face.dp(10)
    opacity: line.past ? 0.45 : 1
    implicitHeight: line.beside ? title.height : title.height + whenText.height

    Rectangle {
        width: line.face.dp(3)
        height: line.height - line.face.dp(4)
        y: line.face.dp(2)
        radius: width / 2
        color: (line.date.color ?? "").length > 0 ? line.date.color : line.tint
    }
    FaceText {
        id: title
        face: line.face
        x: line.gap
        width: line.width - x - (line.beside ? whenText.width + line.gap : 0)
        text: line.date.title
        size: line.face.type ? line.face.type(13, 14, 16) : 13
        weight: Font.DemiBold
        elide: Text.ElideRight
    }
    FaceText {
        id: whenText
        face: line.face
        x: line.beside ? line.width - width : line.gap
        y: line.beside ? Math.round((title.height - height) / 2) : title.height
        width: line.beside ? Math.min(implicitWidth, line.width / 2) : line.width - line.gap
        text: line.when
        color: line.face.inkSecondary
        size: line.face.type ? line.face.type(11, 12, 13) : 11.5
        weight: Font.Medium
        elide: Text.ElideRight
        font.features: ({ "tnum": 1 })
    }
}
