/**
 * Names for the dates on the day line, all on one row so the line never changes height. A name goes at its date's position and
 * is as wide as the room up to the next name; one that would crowd another is left out and counted on the nearest name instead
 * (its "+N"). Names for what matters most (a lower `rank`: the date you are in, the next one) are placed first. Pure.
 */
export type LabelItem = { key: string; x: number; rank: number };
export type Placed<T> = { item: T; left: number; w: number; more: T[] };

export function labelRow<T extends LabelItem>(items: T[], width: number, min = 110, max = 170): Placed<T>[] {
  const at = (it: T) => Math.min(Math.max(it.x, 0), Math.max(0, width - min));
  const placed: { item: T; left: number }[] = [];
  const hidden: T[] = [];
  for (const it of [...items].sort((a, b) => a.rank - b.rank || a.x - b.x)) {
    const left = at(it);
    if (placed.every((p) => Math.abs(p.left - left) >= min)) placed.push({ item: it, left });
    else hidden.push(it);
  }
  placed.sort((a, b) => a.left - b.left);
  const out = placed.map((p, i): Placed<T> => ({ item: p.item, left: p.left, w: Math.min(max, (placed[i + 1]?.left ?? Infinity) - p.left - 6, Math.max(min, width - p.left)), more: [] }));
  for (const h of hidden.sort((a, b) => a.x - b.x)) {
    let best = out[0];
    for (const o of out) if (Math.abs(o.left - h.x) < Math.abs(best.left - h.x)) best = o;
    best.more.push(h);
  }
  return out;
}
