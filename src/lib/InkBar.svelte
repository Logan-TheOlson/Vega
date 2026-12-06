<script lang="ts">
  /** The pen tools, shown in place of the formatting toolbar while drawing. */
  let { tool = $bindable(), penColor = $bindable(), hlColor = $bindable(), canUndo, canRedo, orphans, onundo, onredo, onreattach, ondone }: {
    tool: 'pen' | 'highlighter' | 'eraser';
    penColor: string;
    hlColor: string;
    canUndo: boolean;
    canRedo: boolean;
    /** How many drawings have lost the line they belonged to. */
    orphans: number;
    onundo: () => void;
    onredo: () => void;
    onreattach: () => void;
    ondone: () => void;
  } = $props();

  const PEN = ['text', 'accent', '#e5484d', '#3e63dd', '#30a46c', '#f76b15'];
  const HL = ['#ffe066', '#69db7c', '#74c0fc', '#f783ac', '#ffa94d'];
  const paint = (c: string) => (c === 'text' ? 'var(--text)' : c === 'accent' ? 'var(--accent)' : c);
  const ICON = {
    pen: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
    highlighter: 'M4 20h6 M8 16l9-9 3 3-9 9H8z M14 6l4 4',
    eraser: 'M8 20h12 M5 13l8-8a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-8 8H9L5 16a2 2 0 0 1 0-3z M9 9l6 6',
    undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
    redo: 'M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3',
    done: 'M5 12l5 5 9-10'
  };
</script>

{#snippet icon(name: keyof typeof ICON)}
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICON[name]} /></svg>
{/snippet}

<div class="note-toolbar ink-bar" role="toolbar" aria-label="Pen">
  <div class="tb-group">
    {#each ['pen', 'highlighter', 'eraser'] as const as t}
      <button type="button" class="tb" class:on={tool === t} aria-pressed={tool === t} title={t[0].toUpperCase() + t.slice(1)} aria-label={t[0].toUpperCase() + t.slice(1)} onclick={() => (tool = t)}>{@render icon(t)}</button>
    {/each}
  </div>
  {#if tool !== 'eraser'}
    <div class="tb-group swatches" role="radiogroup" aria-label="Colour">
      {#each tool === 'pen' ? PEN : HL as c (c)}
        {@const on = (tool === 'pen' ? penColor : hlColor) === c}
        <button type="button" class="swatch" class:on style:background={paint(c)} role="radio" aria-checked={on} aria-label="Colour {c}" onclick={() => (tool === 'pen' ? (penColor = c) : (hlColor = c))}></button>
      {/each}
    </div>
  {/if}
  <div class="tb-group">
    <button type="button" class="tb" title="Undo" aria-label="Undo" disabled={!canUndo} onclick={onundo}>{@render icon('undo')}</button>
    <button type="button" class="tb" title="Redo" aria-label="Redo" disabled={!canRedo} onclick={onredo}>{@render icon('redo')}</button>
  </div>
  {#if orphans}
    <div class="tb-group">
      <button type="button" class="tb ink-orphans" title="Drawings whose line was deleted. Attach them to the line now at their place." onclick={onreattach}>{orphans} loose · attach</button>
    </div>
  {/if}
  <div class="tb-group ink-done"><button type="button" class="tb" title="Done drawing" aria-label="Done drawing" onclick={ondone}>{@render icon('done')}</button></div>
</div>
