/**
 * While the window is being resized, the note text keeps the width it had, and reflows once the resizing stops
 * (reflowing on every frame of a resize animation feels clunky).
 */
const SETTLE = 180;

export function freezeTextWhileResizing(): () => void {
  let frozen: HTMLElement[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const thaw = () => {
    for (const el of frozen) { el.style.width = ''; el.style.maxWidth = ''; el.style.flex = ''; }
    frozen = [];
  };
  const on = () => {
    if (!frozen.length) {
      frozen = [...document.querySelectorAll<HTMLElement>('.cm-content')];
      for (const el of frozen) { const w = el.getBoundingClientRect().width; el.style.width = `${w}px`; el.style.maxWidth = 'none'; el.style.flex = 'none'; }
    }
    clearTimeout(timer);
    timer = setTimeout(thaw, SETTLE);
  };
  window.addEventListener('resize', on);
  return () => { window.removeEventListener('resize', on); clearTimeout(timer); thaw(); };
}
