/**
 * Order and lock of drawn objects. The order is that of each list (figures, strokes, labels): the last one is drawn on top.
 * Locked objects are drawn but cannot be selected or changed until they are unlocked.
 */
export type OrderMove = 'front' | 'up' | 'down' | 'back'

/** The chosen items moved to the top or bottom of the list, or one place up or down (they keep their order among themselves). */
export function reorder<T extends { id: string }>(list: T[], ids: ReadonlySet<string>, move: OrderMove): T[] {
  if (!list.some(item => ids.has(item.id))) return list
  const chosen = list.filter(item => ids.has(item.id)), rest = list.filter(item => !ids.has(item.id))
  const next = move === 'front' ? [...rest, ...chosen] : move === 'back' ? [...chosen, ...rest] : [...list]
  // Each chosen item passes the next unchosen one above (or below) it.
  if (move === 'up') for (let i = next.length - 2; i >= 0; i--) {
    if (ids.has(next[i]!.id) && !ids.has(next[i + 1]!.id)) [next[i], next[i + 1]] = [next[i + 1]!, next[i]!]
  }
  else if (move === 'down') for (let i = 1; i < next.length; i++) {
    if (ids.has(next[i]!.id) && !ids.has(next[i - 1]!.id)) [next[i], next[i - 1]] = [next[i - 1]!, next[i]!]
  }
  return next.every((item, i) => item === list[i]) ? list : next
}

/** The surface's locked ids with these locked or unlocked (undefined: none locked). */
export function withLock(locked: readonly string[] | undefined, ids: readonly string[], on: boolean): string[] | undefined {
  const next = on ? [...new Set([...locked ?? [], ...ids])] : (locked ?? []).filter(id => !ids.includes(id))
  return next.length ? next : undefined
}

export const isLocked = (locked: readonly string[] | undefined, id: string) => Boolean(locked?.includes(id))

/** What can be picked of a list (locked items left out). */
export const unlockedOf = <T extends { id: string }>(locked: readonly string[] | undefined, list: T[]) =>
  locked?.length ? list.filter(item => !locked.includes(item.id)) : list
/** The objects without their locked figures (for the eraser and the strokes' picking layer). */
export function withoutLocked<T extends { shapes?: { id: string }[]; locked?: string[] }>(objects: T): T {
  return objects.locked?.length && objects.shapes ? { ...objects, shapes: unlockedOf(objects.locked, objects.shapes) } : objects
}
