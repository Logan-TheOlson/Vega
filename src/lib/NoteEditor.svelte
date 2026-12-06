<script lang="ts">
  import 'katex/dist/katex.min.css';
  import { redo, undo } from '@codemirror/commands';
  import { EditorState } from '@codemirror/state';
  import { EditorView } from '@codemirror/view';
  import { onDestroy } from 'svelte';
  import NoteToolbar from './NoteToolbar.svelte';
  import InkLayer from './InkLayer.svelte';
  import InkBar from './InkBar.svelte';
  import { inkExtension } from './format/inkmarks';
  import {
    activeFormats, clearFormatting, indentList, insertImage, insertLink, insertTable, setAlign, setBlock, setStyle, toggleBold, toggleItalic,
    toggleStrike, toggleUnderline, type Active, type Block, type Spec
  } from './format/commands';
  import type { NoteImages } from './format/image';
  import type { Align } from './format/inline';
  import { noteExtensions } from './latex/extensions';
  import type { Compiled } from './latex/input';

  /**
   * The note editor: Markdown that renders as you type, with Word-style formatting (toolbar and shortcuts),
   * LaTeX math typeset in place, and the Latex Suite shortcuts (snippets, auto-fractions, Tab to jump, matrices).
   */
  let { value, snippets, onchange, onerror = () => {}, images, ink, oninkchange }: {
    value: string;
    snippets: () => Compiled[];
    onchange: (doc: string) => void;
    onerror?: (message: string) => void;
    /** Where this note's pictures are kept. */
    images?: NoteImages;
    /** The note's drawings (see `ink.ts`), and where to put them when they change. */
    ink?: string;
    oninkchange?: (ink: string) => void;
  } = $props();

  let host = $state<HTMLDivElement>();
  let view: EditorView | undefined;
  /** The same editor, once it exists, for the ink layer. */
  let inkView = $state<EditorView>();
  let layer = $state<InkLayer>();
  let drawing = $state(false);
  let tool = $state<'pen' | 'highlighter' | 'eraser'>('pen');
  let penColor = $state('accent');
  let hlColor = $state('#ffe066');
  let linkOpen = $state(false);
  const NONE: Active = { bold: false, italic: false, strike: false, underline: false, block: 'p', align: 'left', color: null, background: null, size: null, font: null };
  let active = $state<Active>(NONE);

  $effect(() => {
    if (!host || view) return;
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        // svelte-ignore state_referenced_locally
        doc: value,
        extensions: [inkExtension(() => layer?.moved()), ...noteExtensions({
          // svelte-ignore state_referenced_locally
          doc: value, snippets, onChange: (doc) => onchange(doc), placeholderText: 'Write something…  (try $x^2$, or type mk)',
          onRequestLink: () => (linkOpen = true),
          onError: (m) => onerror(m),
          images: { save: (f) => images ? images.save(f) : Promise.reject(new Error('Pictures can’t be added here.')), url: (s) => images ? images.url(s) : Promise.resolve(null) },
          onUpdate: (v) => (active = activeFormats(v.state))
        })]
      })
    });
    inkView = view;
    active = activeFormats(view.state);
  });

  // If the note's text is changed from outside (for example by an Undo), show it.
  $effect(() => {
    if (view && value !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
    }
  });

  onDestroy(() => view?.destroy());

  export function focus() { view?.focus(); }

  function apply(spec: Spec) {
    if (view && spec) view.dispatch(spec);
  }

  /** The toolbar's buttons, by name. */
  function run(name: string, arg?: string | null) {
    if (!view) return;
    const s = view.state;
    switch (name) {
      case 'bold': return apply(toggleBold(s));
      case 'italic': return apply(toggleItalic(s));
      case 'underline': return apply(toggleUnderline(s));
      case 'strike': return apply(toggleStrike(s));
      case 'color': return apply(setStyle(s, 'color', arg ?? null));
      case 'background': return apply(setStyle(s, 'background-color', arg ?? null));
      case 'font': return apply(setStyle(s, 'font-family', arg ?? null));
      case 'size': return apply(setStyle(s, 'font-size', arg ?? null));
      case 'block': return apply(setBlock(s, (arg ?? 'p') as Block));
      case 'indent': return apply(indentList(s, 1));
      case 'outdent': return apply(indentList(s, -1));
      case 'align': return apply(setAlign(s, (arg ?? 'left') as Align));
      case 'clear': return apply(clearFormatting(s));
    }
  }

  async function addImage(file: File) {
    try {
      apply(insertImage(view!.state, await images!.save(file), file.name.replace(/\.[^.]+$/, '')));
    } catch (e) {
      onerror(e instanceof Error ? e.message : String(e));
    }
  }
</script>

<div class="note-editor-wrap">
  {#if drawing && layer}
    <InkBar bind:tool bind:penColor bind:hlColor canUndo={layer.undoable()} canRedo={layer.redoable()} orphans={layer.orphans()}
      onundo={() => layer?.undo()} onredo={() => layer?.redo()} onreattach={() => layer?.reattach()} ondone={() => (drawing = false)} />
  {:else}
  <NoteToolbar {active} {run} focus={() => view?.focus()} bind:linkOpen ondraw={() => (drawing = true)}
    onlink={(url) => apply(insertLink(view!.state, url))}
    onimage={addImage}
    ontable={(r, c) => apply(insertTable(view!.state, r, c))}
    onundo={() => view && undo(view)} onredo={() => view && redo(view)} />
  {/if}
  <div class="note-editor" class:gutter={drawing || layer?.hasMargin()} bind:this={host}></div>
  {#if inkView}
    <InkLayer bind:this={layer} view={inkView} {ink} active={drawing} {tool} {penColor} {hlColor} onsave={(s) => oninkchange?.(s)} />
  {/if}
</div>
