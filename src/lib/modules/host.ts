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

/**
 * What a module is handed when it starts, and its only way into the app. The version is raised only for changes that
 * would break an existing module; a module made for a newer one is not started.
 *
 * A module must use the editor classes given here (`cm`), never its own copy: a second copy would not be recognised by
 * the editor. (Modules built with `scripts/build-modules.mjs` get them without any effort: the build points their imports
 * of the editor libraries here.) Everything else it needs it bundles itself.
 */
export const API_VERSION = 1;

export function makeHost() {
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
    insert: { blocks: insertBlocks }
  };
}

export type Host = ReturnType<typeof makeHost>;
