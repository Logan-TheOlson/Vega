<script lang="ts">
  import 'katex/dist/katex.min.css';
  import { redo, undo } from '@codemirror/commands';
  import { EditorState } from '@codemirror/state';
  import { EditorView } from '@codemirror/view';
  import { onDestroy } from 'svelte';
  import NoteToolbar from './NoteToolbar.svelte';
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
  let { value, snippets, onchange, onerror = () => {}, images, ontag, tags }: {
    value: string;
    snippets: () => Compiled[];
    onchange: (doc: string) => void;
    onerror?: (message: string) => void;
    /** Where this note's pictures are kept. */
    images?: NoteImages;
    /** Ctrl+click on a #tag. */
    ontag?: (tag: string) => void;
    /** The tags used across the notes, for suggestions. */
    tags?: () => { tag: string; count: number }[];
  } = $props();

  let host = $state<HTMLDivElement>();
  let view: EditorView | undefined;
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
        extensions: noteExtensions({
          // svelte-ignore state_referenced_locally
          doc: value, snippets, onChange: (doc) => onchange(doc), placeholderText: 'Write something…  (try $x^2$, or type mk)',
          onRequestLink: () => (linkOpen = true),
          onError: (m) => onerror(m),
          onTag: (t) => ontag?.(t),
          tags: () => tags?.() ?? [],
          images: { save: (f) => images ? images.save(f) : Promise.reject(new Error('Pictures can’t be added here.')), url: (s) => images ? images.url(s) : Promise.resolve(null) },
          onUpdate: (v) => (active = activeFormats(v.state))
        })
      })
    });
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
  <NoteToolbar {active} {run} focus={() => view?.focus()} bind:linkOpen
    onlink={(url) => apply(insertLink(view!.state, url))}
    onimage={addImage}
    ontable={(r, c) => apply(insertTable(view!.state, r, c))}
    onundo={() => view && undo(view)} onredo={() => view && redo(view)} />
  <div class="note-editor" bind:this={host}></div>
</div>
