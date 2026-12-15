<script lang="ts">
  import Select from './Select.svelte';
  import { typewriter } from './typewriter.svelte';
  import { TYPEWRITER_MODES, type TypewriterMode } from './typewriter';
  import { inside } from './keys';
  import { floatBelow } from './float';
  import type { Active, Block } from './format/commands';

  let { active, run, focus, onlink, onimage, ontable, onundo, onredo, ondraw, onpdf, onsource, source = false, widgets = [], oninsertwidget, oncode, ondivider, linkOpen = $bindable(false) }: {
    active: Active;
    /** Runs one formatting command by name. */
    run: (name: string, arg?: string | null) => void;
    focus: () => void;
    onlink: (url: string) => void;
    onimage: (file: File) => void;
    /** What downloaded modules add to the Insert menu, and what to do when one is chosen (put its starter text in the note). */
    widgets?: { moduleId: string; fence: string; label: string; icon: string; starter: string }[];
    oninsertwidget?: (starter: string) => void;
    /** Adds a code block. */
    oncode: () => void;
    /** Adds a dividing line. */
    ondivider: () => void;
    ontable: (rows: number, cols: number) => void;
    onundo: () => void;
    onredo: () => void;
    /** Switches to the pen. */
    ondraw?: () => void;
    /** Chooses a PDF or slides to bring in page by page. */
    onpdf?: () => void;
    /** Switches between the note and its raw markdown. */
    onsource?: () => void;
    source?: boolean;
    linkOpen?: boolean;
  } = $props();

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
    pen: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
    pdf: 'M6 3h9l4 4v14H6z M14 3v5h5 M9 13h6 M9 17h6',
    image: 'M4 5h16v14H4z M8.5 10h.01 M20 16l-5-5-8 8',
    table: 'M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14 M15 5v14',
    clear: 'M7 4h10 M12 4v6 M5 20h14 M8 20l6-10',
    divider: 'M3 12h18 M8 6h8 M8 18h8',
    follow: 'M12 4v16 M8 8l4-4 4 4 M8 16l4 4 4-4',
    code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14'
  };

  type Menu = 'align' | 'list' | 'insert' | 'text' | 'highlight' | 'more' | 'follow';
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
  type Item = { label: string; icon?: keyof typeof ICON; glyph?: string; hint?: string; on?: boolean; run: () => void; };
  const listItems = $derived<Item[]>([
    { label: 'Dot list', glyph: '•', hint: 'Ctrl+Shift+8', on: active.bullet === '-', run: () => run('bullet', '-') },
    { label: 'Star list', glyph: '✦', on: active.bullet === '*', run: () => run('bullet', '*') },
    { label: 'Square list', glyph: '■', on: active.bullet === '+', run: () => run('bullet', '+') },
    { label: 'Numbered list', glyph: '1.', hint: 'Ctrl+Shift+7', on: active.numbered === '.', run: () => run('numbered', '.') },
    { label: 'Lettered list', glyph: 'a)', on: active.numbered === ')', run: () => run('numbered', ')') },
    { label: 'Checklist', icon: 'check', hint: 'Ctrl+Shift+9', on: active.block === 'check', run: () => run('block', 'check') },
    { label: 'Sub-item (indent)', icon: 'indent', hint: 'Tab', run: () => run('indent') },
    { label: 'Move out (outdent)', icon: 'outdent', hint: 'Shift+Tab', run: () => run('outdent') }
  ]);
  const alignItems = $derived<Item[]>([
    { label: 'Align left', icon: 'left', hint: 'Ctrl+L', on: active.align === 'left', run: () => run('align', 'left') },
    { label: 'Center', icon: 'center', hint: 'Ctrl+E', on: active.align === 'center', run: () => run('align', 'center') },
    { label: 'Align right', icon: 'right', hint: 'Ctrl+R', on: active.align === 'right', run: () => run('align', 'right') },
    { label: 'Justify', icon: 'justify', hint: 'Ctrl+J', on: active.align === 'justify', run: () => run('align', 'justify') }
  ]);
  const FOLLOW: Record<TypewriterMode, string> = { off: 'Off', top: 'Keep typing at the top', middle: 'Keep typing in the middle', bottom: 'Keep typing at the bottom' };
  const followItems = $derived<Item[]>(TYPEWRITER_MODES.map((m) => ({ label: FOLLOW[m], on: typewriter.mode === m, run: () => typewriter.set(m) })));
  const FONTS = { serif: "Georgia, 'Times New Roman', serif", mono: "'JetBrains Mono', Menlo, Consolas, monospace" };
  const moreItems = $derived<Item[]>([
    { label: 'Underline', glyph: 'U', hint: 'Ctrl+U', on: active.underline, run: () => run('underline') },
    { label: 'Strikethrough', glyph: 'S', hint: 'Ctrl+Shift+X', on: active.strike, run: () => run('strike') },
    { label: 'Code', icon: 'code', hint: 'Ctrl+`', on: active.code, run: () => run('code') },
    { label: 'Superscript', glyph: 'x²', hint: 'Ctrl+.', on: active.sup, run: () => run('sup') },
    { label: 'Subscript', glyph: 'x₂', hint: 'Ctrl+,', on: active.sub, run: () => run('sub') },
    { label: 'Bigger text', glyph: 'A+', hint: 'Ctrl+Shift+.', run: () => run('bigger') },
    { label: 'Smaller text', glyph: 'A−', hint: 'Ctrl+Shift+,', run: () => run('smaller') },
    { label: 'Serif font', glyph: 'Aa', on: active.font === FONTS.serif, run: () => run('font', FONTS.serif) },
    { label: 'Monospace font', glyph: '‹›', on: active.font === FONTS.mono, run: () => run('font', FONTS.mono) },
    { label: 'Clear all formatting', icon: 'clear', hint: 'Ctrl+\\', run: () => run('clear') }
  ]);
  const pick = (item: Item) => { item.run(); pop = null; focus(); };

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

{#snippet pathIcon(d: string)}
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d} /></svg>
{/snippet}

{#snippet chev()}
  <svg class="tb-chev" viewBox="0 0 12 8" width="9" height="6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1.5l5 5 5-5" /></svg>
{/snippet}

{#snippet btn(label: string, name: keyof typeof ICON, action: () => void)}
  <button type="button" class="tb" title={label} aria-label={label} onmousedown={keep} onclick={() => { action(); focus(); }}>{@render icon(name)}</button>
{/snippet}

{#snippet row(it: Item)}
  <button type="button" role="menuitemcheckbox" aria-checked={!!it.on} class="tb-item" class:on={it.on} class:plain={!it.icon && !it.glyph} onmousedown={keep} onclick={() => pick(it)}>
    {#if it.icon || it.glyph}<span class="tb-item-icon">{#if it.icon}{@render icon(it.icon)}{:else}<span class="g g-{it.glyph}">{it.glyph}</span>{/if}</span>{/if}
    <span class="tb-item-label">{it.label}</span>
    {#if it.hint}<kbd>{it.hint}</kbd>{/if}
  </button>
{/snippet}

{#snippet menu(items: Item[])}
  <div class="tb-pop menu" role="menu" use:floatBelow>
    {#each items as it (it.label)}
      {@render row(it)}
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
  </div>

  <div class="tb-group">
    <button type="button" class="tb" class:on={active.bold} title="Bold (Ctrl+B)" aria-label="Bold" aria-pressed={active.bold} onmousedown={keep} onclick={() => { run('bold'); focus(); }}><span class="g g-B">B</span></button>
    <button type="button" class="tb" class:on={active.italic} title="Italic (Ctrl+I)" aria-label="Italic" aria-pressed={active.italic} onmousedown={keep} onclick={() => { run('italic'); focus(); }}><span class="g g-I">I</span></button>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop tb-color" title="Text color" aria-label="Text color" aria-haspopup="dialog" aria-expanded={pop === 'text'} onmousedown={keep} onclick={() => openMenu('text')}>
        <span class="tb-color-a">A<span class="bar" style:background={active.color ?? 'var(--text)'}></span></span>{@render chev()}
      </button>
      {#if pop === 'text'}
        <div class="tb-pop colors" use:floatBelow role="dialog" aria-label="Text color">
          {#each TEXT_COLORS as c}<button type="button" class="swatch" style:background={c} aria-label="Color {c}" onmousedown={keep} onclick={() => setColor('color', c)}></button>{/each}
          <label class="swatch custom" title="Pick any color"><input type="color" bind:value={customColor} onchange={() => setColor('color', customColor)} />＋</label>
          <button type="button" class="tb-none" onmousedown={keep} onclick={() => setColor('color', null)}>Default color</button>
        </div>
      {/if}
    </span>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop tb-color" title="Highlight color" aria-label="Highlight color" aria-haspopup="dialog" aria-expanded={pop === 'highlight'} onmousedown={keep} onclick={() => openMenu('highlight')}>
        <span class="tb-color-a"><span class="hl">ab</span><span class="bar" style:background={active.background ?? 'rgba(255,224,102,.8)'}></span></span>{@render chev()}
      </button>
      {#if pop === 'highlight'}
        <div class="tb-pop colors" use:floatBelow role="dialog" aria-label="Highlight color">
          {#each HIGHLIGHTS as c}<button type="button" class="swatch" style:background={c} aria-label="Highlight {c}" onmousedown={keep} onclick={() => setColor('background-color', c)}></button>{/each}
          <button type="button" class="tb-none" onmousedown={keep} onclick={() => setColor('background-color', null)}>No highlight</button>
        </div>
      {/if}
    </span>

    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop" title="More text options" aria-label="More text options" aria-haspopup="menu" aria-expanded={pop === 'more'} onmousedown={keep} onclick={() => openMenu('more')}>
        <span class="g g-more">Aa</span>{@render chev()}
      </button>
      {#if pop === 'more'}{@render menu(moreItems)}{/if}
    </span>
  </div>

  <div class="tb-group">
    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop" class:on={active.block === 'bullet' || active.block === 'number' || active.block === 'check'} title="Lists" aria-label="Lists" aria-haspopup="menu" aria-expanded={pop === 'list'} onmousedown={keep} onclick={() => openMenu('list')}>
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

  </div>

  <div class="tb-group tb-end">
    {#if onsource}<button type="button" class="tb" class:on={source} title="View code (Ctrl+Shift+M)" aria-label="View code" aria-pressed={source} onclick={onsource}>{@render pathIcon('M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16')}</button>{/if}
    {#if ondraw}<button type="button" class="tb" title="Mark up the text" aria-label="Mark up the text" onclick={ondraw}>{@render icon('pen')}</button>{/if}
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
            {#each widgets as w (w.moduleId + w.fence)}
              <button type="button" role="menuitem" class="tb-item" onmousedown={keep} onclick={() => { pop = null; oninsertwidget?.(w.starter); }}>
                <span class="tb-item-icon">{@render pathIcon(w.icon)}</span><span class="tb-item-label">{w.label}</span>
              </button>
            {/each}
            {#if onpdf}
              <button type="button" role="menuitem" class="tb-item" onmousedown={keep} onclick={() => { pop = null; onpdf(); }}>
                <span class="tb-item-icon">{@render icon('pdf')}</span><span class="tb-item-label">PDF or slides…</span>
              </button>
            {/if}
            <button type="button" role="menuitem" class="tb-item" onmousedown={keep} onclick={() => { pop = null; oncode(); }}>
              <span class="tb-item-icon">{@render icon('code')}</span><span class="tb-item-label">Code block</span>
            </button>
            <button type="button" role="menuitem" class="tb-item" onmousedown={keep} onclick={() => { pop = null; ondivider(); }}>
              <span class="tb-item-icon">{@render icon('divider')}</span><span class="tb-item-label">Divider line</span>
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
    <span class="tb-pop-host">
      <button type="button" class="tb tb-drop" class:on={typewriter.mode !== 'off'} title="Auto-scroll: keep the line you are typing at the top, middle or bottom" aria-label="Auto-scroll" aria-haspopup="menu" aria-expanded={pop === 'follow'} onmousedown={keep} onclick={() => openMenu('follow')}>
        {@render icon('follow')}{@render chev()}
      </button>
      {#if pop === 'follow'}{@render menu(followItems)}{/if}
    </span>
    <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onchange={pickImage} />
  </div>
</div>
