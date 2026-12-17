pragma ComponentBehavior: Bound
// Vega tasks: the open tasks Vega writes to its snapshot. Ticking one crosses it out; after the undo time it is recorded
// in Vega's inbox and Vega completes it. Tick it again before then to undo.
// Installed by Vega (Settings > iNiR). See docs/adr/0003-inir-file-channel.md in the Vega repository.

import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs
import qs.services
import qs.modules.common
import qs.modules.common.functions
import qs.modules.common.widgets
import qs.modules.background.widgets

AbstractBackgroundWidget {
    id: root

    configEntryName: "custom.vega-tasks"
    defaultConfig: ({
        placementStrategy: "free",
        widgetScale: 100, widgetOpacity: 100, useBlur: false, backgroundOpacity: 0.14, borderWidth: 1, borderOpacity: 0.16,
        cornerRadius: -1, colorMode: "auto", dim: 0, x: 120, y: 160,
        maxItems: 6, undoSeconds: 4, showHeader: true, showOpenButton: true, showSubjectDot: true, showDetails: true, fontScale: 100
    })

    readonly property int cfgMax: Number(_readConfigKey("maxItems") ?? 6)
    readonly property string sizeClass: String(_readConfigKey("sizeClass") ?? "medium")
    readonly property bool compact: sizeClass === "small"
    readonly property int undoMs: Number(_readConfigKey("undoSeconds") ?? 4) * 1000
    readonly property bool cfgHeader: _readConfigKey("showHeader") ?? true
    readonly property bool cfgOpen: _readConfigKey("showOpenButton") ?? true
    readonly property bool cfgDot: _readConfigKey("showSubjectDot") ?? true
    readonly property bool cfgDetails: _readConfigKey("showDetails") ?? true
    readonly property real textScale: Math.max(0.7, Math.min(1.6, Number(_readConfigKey("fontScale") ?? 100) / 100))
    readonly property int pad: Math.round(14 * scaleFactor)
    readonly property real fs: Math.round(Appearance.font.pixelSize.small * scaleFactor * textScale)
    readonly property int dur: animationsActive ? 260 : 0

    // The data and the ticking are shared with the sidebar card (TasksCore.qml); the faces read them from here.
    TasksCore { id: core; cfgMax: root.cfgMax; undoMs: root.undoMs; dur: root.dur; cfgDot: root.cfgDot; cfgDetails: root.cfgDetails; active: root.visible }
    property alias snap: core.snap
    property alias pending: core.pending
    property alias fit: core.fit
    readonly property alias itemsModel: core.itemsModel
    readonly property alias shownMax: core.shownMax
    readonly property alias todayKey: core.todayKey
    readonly property alias stale: core.stale
    function toggle(id: string, step: string): void { core.toggle(id, step) }
    function dueLabel(due: string, time: string): string { return core.dueLabel(due, time) }
    function openVega(): void { core.openVega() }

    // With sizes the shell sets the box (small, medium, large); an older iNiR gets a fixed one.
    implicitWidth: sized ? footprintWidth : Math.round(320 * scaleFactor)
    implicitHeight: sized ? footprintHeight : Math.round(240 * scaleFactor)
    resizableAxes: ({ uniform: "widgetScale" })
    resizeMinWidth: 200
    resizeMinHeight: 80

    WidgetSurface {
        widget: root
        anchors.fill: parent
        shown: !root.familyFaced && (root.backgroundOpacity > 0 || root.borderWidth > 0 || root.effectiveBlur)
    }

    // Under an iRiS or Prism design the family's face (IrisFace.qml, PrismFace.qml) draws this instead, on its glass.
    VegaTasksView {
        anchors.fill: parent
        margin: root.pad
        visible: !root.familyFaced
        widget: root
        head: true
        ink: root.widgetInk
        inkSub: root.widgetInkSubtle
        accent: root.widgetAccent
        danger: Appearance.colors.colError
        fs: root.fs
        u: root.scaleFactor
    }
}
