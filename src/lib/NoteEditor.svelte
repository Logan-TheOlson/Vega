<script lang="ts">
  import 'katex/dist/katex.min.css';
  import { EditorState } from '@codemirror/state';
  import { EditorView } from '@codemirror/view';
  import { onDestroy } from 'svelte';
  import { noteExtensions } from './latex/extensions';
  import type { Compiled } from './latex/input';

  /**
   * The note editor: Markdown that renders as you type, with LaTeX math typeset in place
   * and the Latex Suite shortcuts (snippets, auto-fractions, Tab to jump, matrices).
   */
  let { value, snippets, onchange }: { value: string; snippets: () => Compiled[]; onchange: (doc: string) => void } = $props();

  let host = $state<HTMLDivElement>();
  let view: EditorView | undefined;

  $effect(() => {
    if (!host || view) return;
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        // svelte-ignore state_referenced_locally
        doc: value,
        extensions: noteExtensions({ doc: value, snippets, onChange: (doc) => onchange(doc), placeholderText: 'Write something…  (try $x^2$, or type mk)' })
      })
    });
  });

  // If the note's text is changed from outside (for example by an Undo), show it.
  $effect(() => {
    if (view && value !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
    }
  });

  onDestroy(() => view?.destroy());

  export function focus() { view?.focus(); }
</script>

<div class="note-editor" bind:this={host}></div>
