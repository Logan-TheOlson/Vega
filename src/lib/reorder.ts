/** Moves the item with `id` so it sits just before `beforeId` (or last when that is null). Returns a new list; the input is untouched. */
export function moveBefore<T extends { id: string }>(list: T[], id: string, beforeId: string | null): T[] {
  const item = list.find((x) => x.id === id);
  if (!item || id === beforeId) return list;
  const rest = list.filter((x) => x.id !== id);
  const at = beforeId === null ? rest.length : rest.findIndex((x) => x.id === beforeId);
  if (at < 0) return list;
  return [...rest.slice(0, at), item, ...rest.slice(at)];
}
