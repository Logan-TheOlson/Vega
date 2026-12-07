/** Gives an element the class `narrow` while it is narrower than `limit` pixels (a size query that does not clip what is inside it, as a container query would). */
export function narrowBelow(node: HTMLElement, limit: number) {
  const check = () => node.classList.toggle('narrow', node.clientWidth > 0 && node.clientWidth < limit);
  const watch = new ResizeObserver(check);
  watch.observe(node);
  check();
  return { destroy: () => watch.disconnect() };
}
