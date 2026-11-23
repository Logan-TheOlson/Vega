<script lang="ts">
  /** A dropdown that matches the app theme (the browser's built-in list can't be styled). */
  export type Option = { value: string | null; label: string; color?: string };
  import { inside } from './keys';
  import { floatBelow } from './float';

  let {
    value,
    options,
    onchange,
    label,
    variant = 'field',
    align = 'left',
    float = false
  }: {
    value: string | null;
    options: Option[];
    onchange: (value: string | null) => void;
    label: string;
    /** "pill" is the small rounded one with an optional colour dot; "field" fills its container like an input. */
    variant?: 'field' | 'pill';
    align?: 'left' | 'right';
    /** Place the list with fixed positioning so a scrolling or clipping parent cannot cut it off. */
    float?: boolean;
  } = $props();

  let open = $state(false);
  let active = $state(0); // highlighted row while the list is open
  const uid = `sel-${Math.random().toString(36).slice(2, 8)}`;

  const selectedIndex = $derived(Math.max(0, options.findIndex((o) => o.value === value)));
  const current = $derived(options[selectedIndex]);

  function show() {
    active = selectedIndex;
    open = true;
  }
  function choose(i: number) {
    open = false;
    if (options[i].value !== value) onchange(options[i].value);
  }
  function onKey(e: KeyboardEvent) {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
      return;
    }
    switch (e.key) {
      case 'ArrowDown': active = Math.min(active + 1, options.length - 1); break;
      case 'ArrowUp': active = Math.max(active - 1, 0); break;
      case 'Home': active = 0; break;
      case 'End': active = options.length - 1; break;
      case 'Enter':
      case ' ': choose(active); break;
      case 'Escape': open = false; break;
      case 'Tab': open = false; return;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation(); // Escape closes only the list, not the card around it
  }
  function onWindowClick(e: MouseEvent) {
    if (open && !inside(e, `[data-sel="${uid}"]`)) open = false;
  }
</script>

<svelte:window onclick={onWindowClick} />

<div class="selwrap sel-{variant}" data-sel={uid}>
  <button type="button" class="sel" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label={label}
    aria-controls={open ? `${uid}-list` : undefined} aria-activedescendant={open ? `${uid}-${active}` : undefined}
    onclick={() => (open ? (open = false) : show())} onkeydown={onKey}>
    {#if variant === 'pill'}<span class="dot" style:background={current?.color ?? 'var(--line)'}></span>{/if}
    <span class="sel-label">{current?.label}</span>
    <svg class="sel-chev" viewBox="0 0 12 8" width="11" height="8" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1.5l5 5 5-5" /></svg>
  </button>

  {#if open}
    <ul class="sel-list {align}" use:floatBelow={float} role="listbox" id="{uid}-list" aria-label={label}>
      {#each options as o, i (o.value ?? '__none')}
        <li id="{uid}-{i}" role="option" aria-selected={i === selectedIndex} class:active={i === active} class:on={i === selectedIndex}
          onmouseenter={() => (active = i)} onclick={() => choose(i)} onkeydown={() => {}}>
          {#if o.color !== undefined || variant === 'pill'}<span class="dot" style:background={o.color ?? 'var(--line)'}></span>{/if}
          <span class="sel-label">{o.label}</span>
          {#if i === selectedIndex}<span class="sel-check" aria-hidden="true">✓</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
