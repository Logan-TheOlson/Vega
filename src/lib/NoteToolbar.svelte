<script lang="ts">
  import Select from './Select.svelte';
  import { inside } from './keys';
  import { FONT_SIZES, type Active, type Block } from './format/commands';
  import type { Align } from './format/inline';

  let { active, run, focus, onlink, onimage, ontable, onundo, onredo, linkOpen = $bindable(false) }: {
    active: Active;
    /** Runs one formatting command by name. */
    run: (name: string, arg?: string | null) => void;
    focus: () => void;
    onlink: (url: string) => void;
    onimage: (file: File) => void;
    ontable: (rows: number, cols: number) => void;
    onundo: () => void;
    onredo: () => void;
    linkOpen?: boolean;
  } = $props();

  const FONTS = [
    { value: null, label: 'Default font' },
    { value: 'Georgia, serif', label: 'Serif' },
    { value: 'Arial, sans-serif', label: 'Sans-serif' },
    { value: "'Times New Roman', serif", label: 'Times New Roman' },
    { value: 'Verdana, sans-serif', label: 'Verdana' },
    { value: "'Courier New', monospace", label: 'Monospace' },
    { value: "'Comic Sans MS', cursive", label: 'Handwriting' }
  ];
  const SIZES = [{ value: null, label: '16' }, ...FONT_SIZES.filter((s) => s !== 16).map((s) => ({ value: `${s}px`, label: String(s) }))];
  const STYLES: { value: Block; label: string }[] = [
    { value: 'p', label: 'Normal' }, { value: 'h1', label: 'Heading 1' }, { value: 'h2', label: 'Heading 2' },
    { value: 'h3', label: 'Heading 3' }, { value: 'h4', label: 'Heading 4' }, { value: 'quote', label: 'Quote' }
  ];
  const TEXT_COLORS = ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#38d9a9', '#74c0fc', '#91a7ff', '#da77f2', '#f783ac', '#adb5bd', '#ffffff', '#000000'];
  const HIGHLIGHTS = ['rgba(255,224,102,.45)', 'rgba(105,219,124,.4)', 'rgba(116,192,252,.4)', 'rgba(247,131,172,.4)', 'rgba(255,169,77,.4)', 'rgba(218,119,242,.4)', 'rgba(173,181,189,.4)'];

  const ICON = {
    undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
    redo: 'M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3',
    bullet: 'M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01',
    number: 'M10 6h11 M10 12h11 M10 18h11 M4 5h1v5 M3.5 10h3 M3.5 14.5h3l-3 4h3',
    check: 'M10 6h11 M10 12h11 M10 18h11 M3 6l1.5 1.5L7 5 M3 12l1.5 1.5L7 11 M3 18l1.5 1.5L7 17',
    outdent: 'M3 6h18 M11 12h10 M3 18h18 M7 9l-3 3 3 3',
    indent: 'M3 6h18 M11 12h10 M3 18h18 M3 9l3 3-3 3',
    left: 'M3 6h18 M3 12h12 M3 18h16',
    center: 'M3 6h18 M6 12h12 M4 18h16',
    right: 'M3 6h18 M9 12h12 M5 18h16',
    justify: 'M3 6h18 M3 12h18 M3 18h18',
    link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
    image: 'M4 5h16v14H4z M8.5 10h.01 M20 16l-5-5-8 8',
    table: 'M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14 M15 5v14',
    clear: 'M7 4h10 M12 4v6 M5 20h14 M8 20l6-10'
  };

  let pop = $state<'text' | 'highlight' | 'link' | 'table' | null>(null);
  let url = $state('');
  let rows = $state(3);
  let cols = $state(3);
  let customColor = $state('#ff6b6b');
  let fileInput = $state<HTMLInputElement>();
  let urlInput = $state<HTMLInputElement>();

  // Ctrl+K from the editor opens the link box.
  $effect(() => {
    if (linkOpen) { pop = 'link'; linkOpen = false; }
  });
  $effect(() => { if (pop === 'link') urlInput?.focus(); });

  function onWindowDown(e: MouseEvent) {
    if (pop && !inside(e, '.tb-pop-host')) pop = null;
  }
  const keep = (e: Event) => e.preventDefault(); // pressing a button must not take the selection away from the note

  function setColor(prop: 'color' | 'background-color', value: string | null) {
    run(prop === 'color' ? 'color' : 'background', value);
    pop = null;
    focus();
  }
  function submitLink(e: Event) {
    e.preventDefault();
    const u = url.trim();
    if (!u) return;
    onlink(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`);
    url = '';
    pop = null;
    focus();
  }
  function pickImage(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (f) onimage(f);
    (e.currentTarget as HTMLInputElement).value = '';
  }
  const clamp = (n: number) => Math.max(1, Math.min(12, Math.round(n) || 1));
</script>

<svelte:window onmousedown={onWindowDown} />

{#snippet icon(name: keyof typeof ICON)}
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICON[name]} /></svg>
{/snippet}

{#snippet btn(label: string, name: keyof typeof ICON, on: boolean, action: () => void)}
  <button type="button" class="tb" class:on title={label} aria-label={label} aria-pressed={on} onmousedown={keep} onclick={() => { action(); focus(); }}>{@render icon(name)}</button>
{/snippet}

<div class="note-toolbar" role="toolbar" aria-label="Text formatting">
  <div class="tb-group">
    {@render btn('Undo (Ctrl+Z)', 'undo', false, onundo)}
    {@render btn('Redo (Ctrl+Shift+Z)', 'redo', false, onredo)}
  </div>

  <div class="tb-group">
    <div class="tb-sel w-style"><Select label="Paragraph style" value={STYLES.some((s) => s.value === active.block) ? active.block : 'p'} options={STYLES}
      onchange={(v) => run('block', v)} /></div>
    <div class="tb-sel w-font"><Select label="Font" value={active.font} options={FONTS} onchange={(v) => run('font', v)} /></div>
    <div class="tb-sel w-size"><Select label="Font size" value={active.size} options={SIZES} onchange={(v) => run('size', v)} /></div>
  </div>

  <div class="tb-group">
    <button type="button" class="tb tb-text" class:on={active.bold} title="Bold (Ctrl+B)" aria-label="Bold" aria-pressed={active.bold} onmousedown={keep} onclick={() => { run('bold'); focus(); }}><b>B</b></button>
    <button type="button" class="tb tb-text" class:on={active.italic} title="Italic (Ctrl+I)" aria-label="Italic" aria-pressed={active.italic} onmousedown={keep} onclick={() => { run('italic'); focus(); }}><i>I</i></button>
    <button type="button" class="tb tb-text" class:on={active.underline} title="Underline (Ctrl+U)" aria-label="Underline" aria-pressed={active.underline} onmousedown={keep} onclick={() => { run('underline'); focus(); }}><u>U</u></button>
    <button type="button" class="tb tb-text" class:on={active.strike} title="Strikethrough (Ctrl+Shift+X)" aria-label="Strikethrough" aria-pressed={active.strike} onmousedown={keep} onclick={() => { run('strike'); focus(); }}><s>S</s></button>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-text tb-color" title="Text colour" aria-label="Text colour" aria-expanded={pop === 'text'} onmousedown={keep} onclick={() => (pop = pop === 'text' ? null : 'text')}>
        A<span class="bar" style:background={active.color ?? 'var(--text)'}></span>
      </button>
      {#if pop === 'text'}
        <div class="tb-pop colors" role="dialog" aria-label="Text colour">
          {#each TEXT_COLORS as c}<button type="button" class="swatch" style:background={c} aria-label="Colour {c}" onmousedown={keep} onclick={() => setColor('color', c)}></button>{/each}
          <label class="swatch custom" title="Pick any colour"><input type="color" bind:value={customColor} onchange={() => setColor('color', customColor)} />＋</label>
          <button type="button" class="tb-none" onmousedown={keep} onclick={() => setColor('color', null)}>Default colour</button>
        </div>
      {/if}
    </span>
    <span class="tb-pop-host">
      <button type="button" class="tb tb-text tb-color" title="Highlight" aria-label="Highlight" aria-expanded={pop === 'highlight'} onmousedown={keep} onclick={() => (pop = pop === 'highlight' ? null : 'highlight')}>
        <span class="hl">ab</span><span class="bar" style:background={active.background ?? 'rgba(255,224,102,.8)'}></span>
      </button>
      {#if pop === 'highlight'}
        <div class="tb-pop colors" role="dialog" aria-label="Highlight colour">
          {#each HIGHLIGHTS as c}<button type="button" class="swatch" style:background={c} aria-label="Highlight {c}" onmousedown={keep} onclick={() => setColor('background-color', c)}></button>{/each}
          <button type="button" class="tb-none" onmousedown={keep} onclick={() => setColor('background-color', null)}>No highlight</button>
        </div>
      {/if}
    </span>
    {@render btn('Clear formatting (Ctrl+\\)', 'clear', false, () => run('clear'))}
  </div>

  <div class="tb-group">
    {@render btn('Bulleted list (Ctrl+Shift+8)', 'bullet', active.block === 'bullet', () => run('block', 'bullet'))}
    {@render btn('Numbered list (Ctrl+Shift+7)', 'number', active.block === 'number', () => run('block', 'number'))}
    {@render btn('Checklist (Ctrl+Shift+9)', 'check', active.block === 'check', () => run('block', 'check'))}
    {@render btn('Decrease indent (Shift+Tab)', 'outdent', false, () => run('outdent'))}
    {@render btn('Increase indent (Tab)', 'indent', false, () => run('indent'))}
  </div>

  <div class="tb-group">
    {#each [['left', 'Align left (Ctrl+L)'], ['center', 'Center (Ctrl+E)'], ['right', 'Align right (Ctrl+R)'], ['justify', 'Justify (Ctrl+J)']] as [a, label] (a)}
      {@render btn(label, a as Align, active.align === a, () => run('align', a))}
    {/each}
  </div>

  <div class="tb-group">
    <span class="tb-pop-host">
      <button type="button" class="tb" title="Link (Ctrl+K)" aria-label="Link" aria-expanded={pop === 'link'} onmousedown={keep} onclick={() => (pop = pop === 'link' ? null : 'link')}>{@render icon('link')}</button>
      {#if pop === 'link'}
        <form class="tb-pop link" onsubmit={submitLink}>
          <input bind:this={urlInput} bind:value={url} placeholder="https://…" aria-label="Link address" spellcheck="false" />
          <button class="primary" type="submit">Add</button>
        </form>
      {/if}
    </span>
    <button type="button" class="tb" title="Picture" aria-label="Picture" onmousedown={keep} onclick={() => fileInput?.click()}>{@render icon('image')}</button>
    <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onchange={pickImage} />
    <span class="tb-pop-host">
      <button type="button" class="tb" title="Table" aria-label="Table" aria-expanded={pop === 'table'} onmousedown={keep} onclick={() => (pop = pop === 'table' ? null : 'table')}>{@render icon('table')}</button>
      {#if pop === 'table'}
        <form class="tb-pop table" onsubmit={(e) => { e.preventDefault(); ontable(clamp(rows), clamp(cols)); pop = null; focus(); }}>
          <label>Rows <input type="number" min="1" max="12" bind:value={rows} /></label>
          <label>Columns <input type="number" min="1" max="12" bind:value={cols} /></label>
          <button class="primary" type="submit">Insert</button>
        </form>
      {/if}
    </span>
  </div>
</div>
