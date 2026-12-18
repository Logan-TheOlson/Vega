import * as commands from '@codemirror/commands';
import * as state from '@codemirror/state';
import * as view from '@codemirror/view';
import katex from 'katex';
import { insertBlocks } from '../format/commands';
import { el } from '../format/dom';
import { focusState, touchesSelection } from '../format/focus';
import { inSourceMode, sourceMode } from '../format/visibility';
import { cssColor } from '../format/inkmarks';
import { addPinchTarget } from '../format/pinch';
import { ownsScroll, registerScrollOwner } from '../format/scroll';
import { findSnippet, noteSnippets } from '../latex/snippets';
import * as strokes from '../strokes';
import * as snapshot from '../snapshot';
import type { Subject, SubjectEvent, Task } from '../model';
import { store } from '../store.svelte';
import { desktop } from '../desktop';
import { moduleFiles } from './files';
import { glossaries, panels, type Glossary, type Mount } from './panels.svelte';

/**
 * What a module is handed when it starts, and its only way into the app. The version is raised only for changes that
 * would break an existing module; a module made for a newer one is not started.
 *
 * A module must use the editor classes given here (`cm`), never its own copy: a second copy would not be recognised by
 * the editor. (Modules built with `scripts/build-modules.mjs` get them without any effort: the build points their imports
 * of the editor libraries here.) Everything else it needs it bundles itself.
 */
export const API_VERSION = 4;

export function makeHost(moduleId = '') {
  return {
    apiVersion: API_VERSION,
    /** The editor's own libraries. */
    cm: { state, view, commands },
    /** Makes an element: `el('div', 'class', parent?)`. */
    el,
    /** Pinches on the touchpad go to the widget under the fingers: `addTarget({ hit, pinchBy })` returns what stops it. */
    pinch: { addTarget: addPinchTarget },
    /** A scroll belongs to where it began: `registerOwner(selector)` names what can own one, `owns(element)` asks. */
    scroll: { registerOwner: registerScrollOwner, owns: ownsScroll },
    /** Whether the editor has focus (`field`), and whether the selection touches a range while it does. */
    focus: { field: focusState, touches: touchesSelection },
    /** Whether the note is shown as raw markdown (`field` changes when it is switched; `active(state)` asks). A widget draws nothing then, so its text shows. Absent on Vega versions before source mode. */
    source: { field: sourceMode, active: inSourceMode },
    /** Turns a stroke or theme color (`text`, `accent`, `#rrggbb`) into CSS. */
    color: { css: cssColor },
    /** Typesets math. */
    katex,
    /** The note's text-expansion snippets, so a module's own text fields can expand them. */
    snippets: { current: () => noteSnippets.get(), find: findSnippet },
    /** The pen-stroke geometry shared with the pen on text. */
    strokes,
    /** Puts text in the note as its own paragraph(s), the way the Insert menu does. */
    insert: { blocks: insertBlocks },
    /** (API 2) The notes' data, for a module that works with it rather than with a widget: copies, never the live data. `ready` resolves once the workspace has loaded; `onSaved(fn)` is called after each save and returns what stops it; `tick` completes a task, or one step of a project. */
    app: {
      ready: () => store.whenReady,
      data: () => JSON.parse(JSON.stringify({ subjects: store.subjects, tasks: store.tasks, events: store.events })) as { subjects: Subject[]; tasks: Task[]; events: SubjectEvent[] },
      onSaved: (fn: () => void) => store.onSaved(fn),
      tick: (taskId: string, stepId: string | null) => store.tick(taskId, stepId)
    },
    /** (API 2) The module's way to files: its own folder, and the config folders its manifest asked for. */
    files: moduleFiles(moduleId),
    /** (API 2) Small settings kept on this computer, for this module only. */
    storage: {
      get: (key: string) => localStorage.getItem(`module:${moduleId}:${key}`),
      set: (key: string, value: string) => localStorage.setItem(`module:${moduleId}:${key}`, value)
    },
    /** (API 2) The module's part of its details in Settings → Modules: `panel(mount)` where `mount(root)` fills `root`; returns what removes the panel. */
    settings: { panel: (mount: Mount) => panels.add(moduleId, mount) },
    /** (API 3) Small windows pinned behind everything on the desktop, drawn from HTML and CSS the module gives, with Vega kept running in the tray while any are shown: `sync(panels, keepRunning)` makes them exactly the list; `onAction` and `onMoved` return what stops them. See `desktop.ts`. */
    desktop,
    /** (API 4) A reference page of its own, opened from a button in the sidebar above the syntax links: `add({ label, icon, mount })` where `icon` is an SVG path and `mount(root)` fills `root`; returns what removes it. */
    glossary: { add: (g: Glossary) => glossaries.add(moduleId, g) },
    /** (API 4) What the desktop widgets and iNiR show: `buildSnapshot(data, today, days, now)` makes the Snapshot of tasks and dates; `parseInbox(text)` and `applyTicks(ticks, store)` read the ticks made there; `DATES_WINDOW_DAYS` and `DEFAULT_DATES_WINDOW` are the choices for how far ahead the dates look. */
    snapshot
  };
}

export type Host = ReturnType<typeof makeHost>;
/** The types a module names, so it imports them from here and nowhere else in the app. */
export type { Snapshot, SnapTask, SnapDate } from '../snapshot';
export type { Stroke } from '../strokes';
export type { ModuleFiles } from './files';
