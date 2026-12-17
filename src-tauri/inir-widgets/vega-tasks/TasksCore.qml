pragma ComponentBehavior: Bound
// What every face of the Vega tasks widget shares: the snapshot Vega writes, what was ticked here (with its short undo),
// the list on screen, and the inbox a tick goes to. A face (the desktop widget, the sidebar card) sets the few settings
// below and draws `itemsModel`. Installed by Vega (Settings > iNiR); see docs/adr/0003-inir-file-channel.md.

import QtQuick
import Quickshell
import Quickshell.Io

Item {
    id: core

    // Vega fills this in when it installs the widget: the folder of the Vega that installed it.
    readonly property string channelDir: "@CHANNEL_DIR@"

    // Set by the face.
    property int cfgMax: 6
    property int undoMs: 4000
    property int dur: 260
    property bool cfgDot: true
    property bool cfgDetails: true
    property bool active: true

    // How many rows the face has room for, set by the face that is showing.
    property int fit: 99
    readonly property int shownMax: Math.min(cfgMax, fit)
    readonly property string todayKey: { const n = new Date(); return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0") }

    // What the snapshot says, and what was ticked here: key -> { id, step, deadline } while it can still be undone
    // (deadline in ms), deadline 0 once Vega has it.
    property var snap: ({ tasks: [], updated: 0 })
    property var pending: ({})
    property string lastText: ""
    readonly property bool stale: snap.updated > 0 && (Date.now() - snap.updated) > 86400000
    readonly property alias itemsModel: items

    function keyOf(t): string { return t.id + "/" + (t.stepId ?? "") }

    function toggle(id: string, step: string): void {
        const k = id + "/" + step
        const p = Object.assign({}, pending)
        const have = p[k]
        if (have === undefined) {
            if (undoMs <= 0) { send(id, step); p[k] = { id: id, step: step, deadline: 0 } }
            else p[k] = { id: id, step: step, deadline: Date.now() + undoMs }
        } else if (have.deadline > 0) {
            delete p[k] // undone: Vega never hears of it
        } else return
        pending = p
    }

    function openVega(): void { Quickshell.execDetached(["vega"]) }

    function send(id: string, step: string): void {
        const line = JSON.stringify({ task: id, step: step.length > 0 ? step : null })
        Quickshell.execDetached(["sh", "-c", "mkdir -p \"$2\" && printf '%s\\n' \"$1\" >> \"$2/inbox.jsonl\"", "sh", line, channelDir])
    }

    Timer {
        interval: 250; repeat: true
        running: core.active && Object.keys(core.pending).some(k => core.pending[k].deadline > 0)
        onTriggered: {
            const p = Object.assign({}, core.pending)
            let changed = false
            for (const k in p) {
                if (p[k].deadline > 0 && p[k].deadline <= Date.now()) {
                    core.send(p[k].id, p[k].step)
                    p[k] = { id: p[k].id, step: p[k].step, deadline: 0 }
                    changed = true
                }
            }
            if (changed) core.pending = p
        }
    }

    function load(text): void {
        if (text === lastText) return
        let s
        try { s = JSON.parse(text) } catch (e) { return }
        if (!s || !Array.isArray(s.tasks)) return
        lastText = text
        // A tick is forgotten once the task is out of the snapshot.
        const present = {}
        for (const t of s.tasks) present[keyOf(t)] = true
        const p = {}
        for (const k in pending) if (present[k]) p[k] = pending[k]
        pending = p
        snap = s
    }

    // The list on screen follows the snapshot item by item, so a finished task fades out and the rest slide up.
    function syncItems(): void {
        const want = snap.tasks.slice(0, shownMax)
        const keys = want.map(t => keyOf(t))
        for (let i = items.count - 1; i >= 0; i--) if (keys.indexOf(items.get(i).key) < 0) items.remove(i)
        for (let i = 0; i < want.length; i++) {
            const t = want[i]
            const row = { key: keys[i], tid: t.id, stepId: t.stepId ?? "", title: t.title ?? "", project: t.project ?? "", subject: t.subject ?? "", due: t.due ?? "", dueTime: t.dueTime ?? "", color: t.color ?? "" }
            if (i < items.count && items.get(i).key === row.key) { items.set(i, row); continue }
            let j = -1
            for (let k = i + 1; k < items.count; k++) if (items.get(k).key === row.key) { j = k; break }
            if (j >= 0) { items.move(j, i, 1); items.set(i, row) } else items.insert(i, row)
        }
        while (items.count > want.length) items.remove(items.count - 1)
    }
    onSnapChanged: syncItems()
    onShownMaxChanged: syncItems()

    function dueLabel(due: string, time: string): string {
        if (!due) return ""
        const now = new Date()
        const key = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
        const today = key(now)
        const tomorrow = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
        const [y, m, d] = due.split("-").map(Number)
        const text = due < today ? "Overdue" : due === today ? "Today" : due === tomorrow ? "Tomorrow"
            : new Date(y, m - 1, d).toLocaleDateString(Qt.locale(), "ddd d MMM")
        return time ? text + " " + time : text
    }

    ListModel { id: items }

    Process {
        id: reader
        command: ["cat", core.channelDir + "/snapshot.json"]
        stdout: StdioCollector { onStreamFinished: core.load(this.text) }
    }
    Timer {
        interval: 3000; running: core.active; repeat: true; triggeredOnStart: true
        onTriggered: if (!reader.running) reader.running = true
    }
}
