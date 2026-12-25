/**
 * Order and lock of drawn objects. The order is that of each list (figures, strokes, labels): the last one is drawn on top.
 * Pins and quick notes keep theirs in the surface's `stack` (their lists belong to Elementos and the notes).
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

/** Pins or quick notes in drawing order: those in `stack` by its order, above the ones it does not list (which keep theirs). */
export function stacked<T>(list: readonly T[], stack: readonly string[] | undefined, key: (item: T) => string): T[] {
  if (!stack?.length) return list as T[]
  const place = new Map(stack.map((id, i) => [id, i]))
  return list.map((item, i) => ({ item, i, at: place.get(key(item)) ?? -1 })).sort((a, b) => a.at - b.at || a.i - b.i).map(entry => entry.item)
}

/** The stack with the chosen pins (or notes) moved among the others of their kind (undefined: unchanged). */
export function restack(stack: readonly string[] | undefined, kinds: readonly (readonly string[])[], ids: ReadonlySet<string>, move: OrderMove): string[] | undefined {
  let changed = false
  const next = kinds.flatMap(kind => {
    const ordered = stacked(kind.map(id => ({ id })), stack, item => item.id), moved = reorder(ordered, ids, move)
    if (moved !== ordered) changed = true
    return moved.map(item => item.id)
  })
  return changed ? next : undefined
}

/** The list with `id` drawn just over (or under) `target`; null when they are not both in it. */
export function besideInList<T extends { id: string }>(list: readonly T[], id: string, target: string, over: boolean): T[] | null {
  const item = list.find(entry => entry.id === id)
  if (!item || id === target || !list.some(entry => entry.id === target)) return null
  return list.flatMap(entry => entry.id === id ? [] : entry.id !== target ? [entry] : over ? [entry, item] : [item, entry])
}

/** The stack with a pin (or a note) just over or under another one; null when they are not of one kind. */
export function besideInStack(stack: readonly string[] | undefined, kinds: readonly (readonly string[])[], id: string, target: string, over: boolean): string[] | null {
  let changed = false
  const next = kinds.flatMap(kind => {
    const ordered = stacked(kind.map(key => ({ id: key })), stack, item => item.id), moved = besideInList(ordered, id, target, over)
    if (moved) changed = true
    return (moved ?? ordered).map(item => item.id)
  })
  return changed ? next : null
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
