<script lang="ts">
  import Select from './Select.svelte';
  import { inside } from './keys';
  import { floatBelow } from './float';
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

  type Menu = 'align' | 'format' | 'list' | 'insert' | 'text' | 'highlight';
  let bar = $state<HTMLDivElement>();
  let narrow = $state(false);
  $effect(() => {
    if (!bar) return;
    const ro = new ResizeObserver(() => (narrow = bar!.clientWidth < 640));
    ro.observe(bar);
    return () => ro.disconnect();
  });

  let pop = $state<Menu | null>(null);
  let insertMode = $state<'menu' | 'link' | 'table'>('menu');
  let url = $state('');
  let rows = $state(3);
  let cols = $state(3);
  let customColor = $state('#ff6b6b');
  let fileInput = $state<HTMLInputElement>();
  let urlInput = $state<HTMLInputElement>();

  function openMenu(m: Menu) {
    pop = pop === m ? null : m;
    if (m === 'insert') insertMode = 'menu';
  }
  // Ctrl+K from the editor opens the link box.
  $effect(() => {
    if (linkOpen) { pop = 'insert'; insertMode = 'link'; linkOpen = false; }
  });
  $effect(() => { if (pop === 'insert' && insertMode === 'link') urlInput?.focus(); });

  function onWindowDown(e: MouseEvent) {
    if (pop && !inside(e, '.tb-pop-host')) pop = null;
  }
  function onHostKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && pop) { e.stopPropagation(); pop = null; focus(); }
  }
  const keep = (e: Event) => e.preventDefault(); // pressing a button must not take the selection away from the note

  /** A menu entry: runs its action, then closes the menu and returns to the note. */
  type Item = { label: string; icon?: keyof typeof ICON; glyph?: 'B' | 'I' | 'U' | 'S'; hint?: string; on?: boolean; run: () => void };
  const formatItems = $derived<Item[]>([
    { label: 'Bold', glyph: 'B', hint: 'Ctrl+B', on: active.bold, run: () => run('bold') },
    { label: 'Italic', glyph: 'I', hint: 'Ctrl+I', on: active.italic, run: () => run('italic') },
    { label: 'Underline', glyph: 'U', hint: 'Ctrl+U', on: active.underline, run: () => run('underline') },
    { label: 'Strikethrough', glyph: 'S', hint: 'Ctrl+Shift+X', on: active.strike, run: () => run('strike') },
    { label: 'Clear formatting', icon: 'clear', hint: 'Ctrl+\\', run: () => run('clear') }
  ]);
  const listItems = $derived<Item[]>([
    { label: 'Bulleted list', icon: 'bullet', hint: 'Ctrl+Shift+8', on: active.block === 'bullet', run: () => run('block', 'bullet') },
    { label: 'Numbered list', icon: 'number', hint: 'Ctrl+Shift+7', on: active.block === 'number', run: () => run('block', 'number') },
    { label: 'Checklist', icon: 'check', hint: 'Ctrl+Shift+9', on: active.block === 'check', run: () => run('block', 'check') },
    { label: 'Increase indent', icon: 'indent', hint: 'Tab', run: () => run('indent') },
    { label: 'Decrease indent', icon: 'outdent', hint: 'Shift+Tab', run: () => run('outdent') }
  ]);
  const alignItems = $derived<Item[]>([
    { label: 'Align left', icon: 'left', hint: 'Ctrl+L', on: active.align === 'left', run: () => run('align', 'left') },
    { label: 'Center', icon: 'center', hint: 'Ctrl+E', on: active.align === 'center', run: () => run('align', 'center') },
    { label: 'Align right', icon: 'right', hint: 'Ctrl+R', on: active.align === 'right', run: () => run('align', 'right') },
    { label: 'Justify', icon: 'justify', hint: 'Ctrl+J', on: active.align === 'justify', run: () => run('align', 'justify') }
  ]);
  const pick = (item: Item) => { item.run(); pop = null; focus(); };

  const anyFormat = $derived(active.bold || active.italic || active.underline || active.strike);
  const listIcon = $derived((active.block === 'number' ? 'number' : active.block === 'check' ? 'check' : 'bullet') as keyof typeof ICON);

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

{#snippet chev()}
  <svg class="tb-chev" viewBox="0 0 12 8" width="9" height="6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1.5l5 5 5-5" /></svg>
{/snippet}

{#snippet btn(label: string, name: keyof typeof ICON, action: () => void)}
  <button type="button" class="tb" title={label} aria-label={label} onmousedown={keep} onclick={() => { action(); focus(); }}>{@render icon(name)}</button>
{/snippet}

{#snippet menu(items: Item[])}
  <div class="tb-pop menu" role="menu" use:floatBelow>
    {#each items as it (it.label)}
      <button type="button" role="menuitemcheckbox" aria-checked={!!it.on} class="tb-item" class:on={it.on} onmousedown={keep} onclick={() => pick(it)}>
        <span class="tb-item-icon">{#if it.icon}{@render icon(it.icon)}{:else}<span class="g g-{it.glyph}">{it.glyph}</span>{/if}</span>
        <span class="tb-item-label">{it.label}</span>
        {#if it.hint}<kbd>{it.hint}</kbd>{/if}
      </button>
    {/each}
  </div>
{/snippet}

<!-- svelte-ignore a11y_interactive_supports_focus, a11y_no_noninteractive_element_interactions -->
<div class="note-toolbar" class:narrow bind:this={bar} role="toolbar" aria-label="Text formatting" onkeydown={onHostKey}>
  <div class="tb-group">
    {@render btn('Undo (Ctrl+Z)', 'undo', onundo)}
    {@render btn('Redo (Ctrl+Shift+Z)', 'redo', onredo)}
  </div>

  <div class="tb-group">
    <div class="tb-sel w-style"><Select float label="Paragraph style" value={STYLES.some((s) => s.value === active.block) ? active.block : 'p'} options={STYLES}
      onchange={(v) => run('block', v)} /></div>
    <div class="tb-sel w-font"><Select float label="Font" value={active.font} options={FONTS} onchange={(v) => run('font', v)} /></div>
    <div class="tb-sel w-size"><Select float label="Font size" value={active.size} options={SIZES} onchange={(v) => run('size', v)} /></div>
  </div>

  <div class="tb-group">
    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop" class:on={anyFormat} title="Text formatting: bold, italic, underline, strikethrough" aria-label="Text formatting" aria-haspopup="menu" aria-expanded={pop === 'format'} onmousedown={keep} onclick={() => openMenu('format')}>
        <span class="g g-B">B</span><span class="g g-I">I</span>{@render chev()}
      </button>
      {#if pop === 'format'}{@render menu(formatItems)}{/if}
    </span>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop tb-color" title="Text colour" aria-label="Text colour" aria-haspopup="dialog" aria-expanded={pop === 'text'} onmousedown={keep} onclick={() => openMenu('text')}>
        <span class="tb-color-a">A<span class="bar" style:background={active.color ?? 'var(--text)'}></span></span>{@render chev()}
      </button>
      {#if pop === 'text'}
        <div class="tb-pop colors" use:floatBelow role="dialog" aria-label="Text colour">
          {#each TEXT_COLORS as c}<button type="button" class="swatch" style:background={c} aria-label="Colour {c}" onmousedown={keep} onclick={() => setColor('color', c)}></button>{/each}
          <label class="swatch custom" title="Pick any colour"><input type="color" bind:value={customColor} onchange={() => setColor('color', customColor)} />＋</label>
          <button type="button" class="tb-none" onmousedown={keep} onclick={() => setColor('color', null)}>Default colour</button>
        </div>
      {/if}
    </span>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop tb-color" title="Highlight colour" aria-label="Highlight colour" aria-haspopup="dialog" aria-expanded={pop === 'highlight'} onmousedown={keep} onclick={() => openMenu('highlight')}>
        <span class="tb-color-a"><span class="hl">ab</span><span class="bar" style:background={active.background ?? 'rgba(255,224,102,.8)'}></span></span>{@render chev()}
      </button>
      {#if pop === 'highlight'}
        <div class="tb-pop colors" use:floatBelow role="dialog" aria-label="Highlight colour">
          {#each HIGHLIGHTS as c}<button type="button" class="swatch" style:background={c} aria-label="Highlight {c}" onmousedown={keep} onclick={() => setColor('background-color', c)}></button>{/each}
          <button type="button" class="tb-none" onmousedown={keep} onclick={() => setColor('background-color', null)}>No highlight</button>
        </div>
      {/if}
    </span>
  </div>

  <div class="tb-group">
    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop" class:on={active.block === 'bullet' || active.block === 'number' || active.block === 'check'} title="Lists and indent" aria-label="Lists and indent" aria-haspopup="menu" aria-expanded={pop === 'list'} onmousedown={keep} onclick={() => openMenu('list')}>
        {@render icon(listIcon)}{@render chev()}
      </button>
      {#if pop === 'list'}{@render menu(listItems)}{/if}
    </span>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop" title="Paragraph alignment" aria-label="Paragraph alignment" aria-haspopup="menu" aria-expanded={pop === 'align'} onmousedown={keep} onclick={() => openMenu('align')}>
        {@render icon(active.align as keyof typeof ICON)}{@render chev()}
      </button>
      {#if pop === 'align'}{@render menu(alignItems)}{/if}
    </span>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop" title="Insert: link, picture, table" aria-label="Insert" aria-haspopup="menu" aria-expanded={pop === 'insert'} onmousedown={keep} onclick={() => openMenu('insert')}>
        <span class="tb-insert">＋</span><span class="tb-label">Insert</span>{@render chev()}
      </button>
      {#if pop === 'insert'}
        {#if insertMode === 'menu'}
          <div class="tb-pop menu" role="menu" use:floatBelow>
            <button type="button" role="menuitem" class="tb-item" onmousedown={keep} onclick={() => (insertMode = 'link')}>
              <span class="tb-item-icon">{@render icon('link')}</span><span class="tb-item-label">Link…</span><kbd>Ctrl+K</kbd>
            </button>
            <button type="button" role="menuitem" class="tb-item" onmousedown={keep} onclick={() => { pop = null; fileInput?.click(); }}>
              <span class="tb-item-icon">{@render icon('image')}</span><span class="tb-item-label">Picture…</span>
            </button>
            <button type="button" role="menuitem" class="tb-item" onmousedown={keep} onclick={() => (insertMode = 'table')}>
              <span class="tb-item-icon">{@render icon('table')}</span><span class="tb-item-label">Table…</span>
            </button>
          </div>
        {:else if insertMode === 'link'}
          <form class="tb-pop link" use:floatBelow onsubmit={submitLink}>
            <input bind:this={urlInput} bind:value={url} placeholder="https://…" aria-label="Link address" spellcheck="false" />
            <button class="primary" type="submit">Add</button>
          </form>
        {:else}
          <form class="tb-pop table" use:floatBelow onsubmit={(e) => { e.preventDefault(); ontable(clamp(rows), clamp(cols)); pop = null; focus(); }}>
            <label>Rows <input type="number" min="1" max="12" bind:value={rows} /></label>
            <label>Columns <input type="number" min="1" max="12" bind:value={cols} /></label>
            <button class="primary" type="submit">Insert</button>
          </form>
        {/if}
      {/if}
    </span>
    <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onchange={pickImage} />
  </div>
</div>
