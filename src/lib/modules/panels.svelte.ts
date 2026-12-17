/** A module's own part of its details in Settings → Modules: it is handed an element to fill, and gives back what removes it. */
export type Mount = (root: HTMLElement) => (() => void) | void;

class Panels {
  mounts = $state<Record<string, Mount>>({});
  add(id: string, mount: Mount) {
    this.mounts = { ...this.mounts, [id]: mount };
    return () => { if (this.mounts[id] === mount) { const { [id]: _gone, ...rest } = this.mounts; this.mounts = rest; } };
  }
}

export const panels = new Panels();

/** Svelte action: fills the element with a module's panel, and clears it when the element goes. */
export function panel(node: HTMLElement, mount: Mount) {
  const off = mount(node);
  return { destroy() { off?.(); node.replaceChildren(); } };
}
