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
  import ImportPanel from './ImportPanel.svelte';
  import Popover from './Popover.svelte';
  import { open } from '@tauri-apps/plugin-dialog';
  import {
    activeFormats, clearFormatting, indentList, insertBlocks, insertCodeBlock, insertDivider, insertImage, insertLink, insertFigure, insertSketch, insertTable, setAlign, setBlock, setBullet, setNumbered, setStyle, stepSize, toggleBold, toggleCode, toggleItalic,
    toggleStrike, toggleSub, toggleSup, toggleUnderline, type Active, type Block, type Bullet, type Delimiter, type Spec
  } from './format/commands';
  import type { NoteImages } from './format/image';
  import type { Align } from './format/inline';
  import { noteExtensions } from './latex/extensions';
  import type { Compiled } from './latex/input';

  /**
   * The note editor: Markdown that renders as you type, with Word-style formatting (toolbar and shortcuts),
   * LaTeX math typeset in place, and the Latex Suite shortcuts (snippets, auto-fractions, Tab to jump, matrices).
   */
  let { value, snippets, onchange, onerror = () => {}, images, ink, oninkchange, attachSource }: {
    value: string;
    snippets: () => Compiled[];
    onchange: (doc: string) => void;
    onerror?: (message: string) => void;
    /** Where this note's pictures are kept. */
    images?: NoteImages;
    /** The note's drawings (see `ink.ts`), and where to put them when they change. */
    ink?: string;
    oninkchange?: (ink: string) => void;
    /** Keeps a copy of an imported PDF or slide file among the subject's files; absent when the note has no subject. */
    attachSource?: (path: string) => Promise<void>;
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
  const NONE: Active = { bullet: null, numbered: null, bold: false, italic: false, strike: false, underline: false, code: false, sup: false, sub: false, block: 'p', align: 'left', color: null, background: null, size: null, font: null };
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
      case 'code': return apply(toggleCode(s));
      case 'sup': return apply(toggleSup(s));
      case 'sub': return apply(toggleSub(s));
      case 'bigger': return apply(stepSize(s, 1));
      case 'smaller': return apply(stepSize(s, -1));
      case 'color': return apply(setStyle(s, 'color', arg ?? null));
      case 'background': return apply(setStyle(s, 'background-color', arg ?? null));
      case 'font': return apply(setStyle(s, 'font-family', arg ?? null));
      case 'size': return apply(setStyle(s, 'font-size', arg ?? null));
      case 'block': return apply(setBlock(s, (arg ?? 'p') as Block));
      case 'bullet': return apply(setBullet(s, (arg ?? '-') as Bullet));
      case 'numbered': return apply(setNumbered(s, (arg ?? '.') as Delimiter));
      case 'indent': return apply(indentList(s, 1));
      case 'outdent': return apply(indentList(s, -1));
      case 'align': return apply(setAlign(s, (arg ?? 'left') as Align));
      case 'clear': return apply(clearFormatting(s));
    }
  }

  /** The PDF or slide file being brought in, once chosen. */
  let importing = $state<string | null>(null);
  async function pickPdf() {
    try {
      const picked = await open({ title: 'Import a PDF or slides', multiple: false, directory: false, filters: [{ name: 'PDF and slides', extensions: ['pdf', 'pptx', 'ppt', 'ppsx', 'pps', 'odp'] }] });
      if (typeof picked === 'string') importing = picked;
    } catch (e) {
      onerror(e instanceof Error ? e.message : String(e));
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
    <InkBar bind:tool bind:penColor bind:hlColor canUndo={layer.undoable()} canRedo={layer.redoable()}
      onundo={() => layer?.undo()} onredo={() => layer?.redo()} ondone={() => (drawing = false)} />
  {:else}
  <NoteToolbar {active} {run} focus={() => view?.focus()} bind:linkOpen ondraw={() => (drawing = true)} onpdf={images ? pickPdf : undefined}
    onlink={(url) => apply(insertLink(view!.state, url))}
    onimage={addImage}
    onsketch={() => apply(insertSketch(view!.state))}
    onfigure={() => apply(insertFigure(view!.state))}
    oncode={() => apply(insertCodeBlock(view!.state))}
    ondivider={() => apply(insertDivider(view!.state))}
    ontable={(r, c) => apply(insertTable(view!.state, r, c))}
    onundo={() => view && undo(view)} onredo={() => view && redo(view)} />
  {/if}
  <div class="note-editor" bind:this={host}></div>
  {#if importing && images}
    <Popover anchor={{ left: innerWidth / 2 - 190, right: innerWidth / 2 + 190, top: innerHeight / 5, bottom: innerHeight / 5 }} width={380} label="Import pages" onclose={() => (importing = null)}>
      <ImportPanel path={importing} save={images.save} attach={attachSource} onclose={() => (importing = null)}
        oninsert={(md) => view && apply(insertBlocks(view.state, md))} />
    </Popover>
  {/if}
  {#if inkView}
    <InkLayer bind:this={layer} view={inkView} {ink} active={drawing} {tool} {penColor} {hlColor} onsave={(s) => oninkchange?.(s)} />
  {/if}
</div>
