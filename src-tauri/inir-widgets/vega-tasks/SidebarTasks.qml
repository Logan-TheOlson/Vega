pragma ComponentBehavior: Bound
// Vega tasks in Material's sidebars: a card beside the built-in ones (left sidebar) or a tab of the right sidebar's
// widget group. Tick a task to cross it out; tick again within the undo time to take it back.

import QtQuick
import QtQuick.Layouts
import qs.services
import qs.modules.common
import qs.modules.common.widgets
import qs.modules.ii.kit

Item {
    id: root

    property string iiSlot: ""   // set by the sidebar: "sidebar.left" or "sidebar.right"

    function cfg(key: string, fallback: var): var { return CustomWidgets.getConfigValue("vega-tasks", key, fallback) }

    TasksCore {
        id: core
        cfgMax: Number(root.cfg("maxItems", 6)) + 2
        undoMs: Number(root.cfg("undoSeconds", 4)) * 1000
        dur: Appearance.animationsEnabled ? 260 : 0
        cfgDot: root.cfg("showSubjectDot", true)
        cfgDetails: root.cfg("showDetails", true)
        active: root.visible
    }

    readonly property int total: core.snap.tasks.length
    implicitHeight: content.implicitHeight + SidebarStyle.padding * 2

    ColumnLayout {
        id: content
        anchors.fill: parent
        anchors.margins: SidebarStyle.padding
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            MaterialSymbol { text: "checklist"; iconSize: 16; color: SidebarStyle.text }
            StyledText {
                Layout.fillWidth: true
                text: "Tasks"
                font.pixelSize: Appearance.font.pixelSize.small
                font.weight: Font.Medium
                color: SidebarStyle.text
            }
            StyledText {
                visible: root.total > 0
                text: root.total + " open"
                font.pixelSize: Appearance.font.pixelSize.smaller
                color: SidebarStyle.subtext
            }
            MouseArea {
                visible: Boolean(root.cfg("showOpenButton", true))
                Layout.preferredWidth: 22; Layout.preferredHeight: 22
                cursorShape: Qt.PointingHandCursor
                onClicked: core.openVega()
                MaterialSymbol { anchors.centerIn: parent; text: "open_in_new"; iconSize: 16; color: SidebarStyle.subtext }
            }
        }

        TaskList {
            id: list
            Layout.fillWidth: true
            Layout.preferredHeight: core.itemsModel.count * (rowH + gap)
            Behavior on Layout.preferredHeight { NumberAnimation { duration: core.dur; easing.type: Easing.OutCubic } }
            card: core
            ink: SidebarStyle.text; inkSub: SidebarStyle.subtext; accent: SidebarStyle.accent; danger: Appearance.colors.colError
            fs: Appearance.font.pixelSize.small; u: 1
            details: core.cfgDetails
            showWhen: true
            reportFit: false
        }
        StyledText {
            Layout.fillWidth: true
            visible: core.snap.updated === 0 || root.total === 0
            text: core.snap.updated === 0 ? "Waiting for Vega. Turn the integration on in Vega's settings." : "Nothing to do."
            wrapMode: Text.Wrap
            font.pixelSize: Appearance.font.pixelSize.small
            color: SidebarStyle.subtext
        }
        StyledText {
            Layout.fillWidth: true
            visible: root.total > core.itemsModel.count && core.itemsModel.count > 0
            text: "+" + (root.total - core.itemsModel.count) + " more in Vega"
            font.pixelSize: Appearance.font.pixelSize.smaller
            color: SidebarStyle.subtext
        }
    }
}
