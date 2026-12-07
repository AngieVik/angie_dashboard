import type { DrawingShape, Position } from '@/domain/document/types'

/** Figures whose points can be unified with others: lines and polygons (a rectangle becomes a polygon when joined). */
export const linkable = (s: DrawingShape) => !s.radii && (s.kind === 'line' || s.kind === 'polygon' || s.kind === 'rectangle')
export const nodeOf = (s: DrawingShape, index: number) => s.nodes?.[index] ?? null

/** The figure with these unified points (the field goes away when none is). */
export function withNodes(s: DrawingShape, nodes: (string | null)[]): DrawingShape {
  const next = { ...s }
  if (nodes.some(Boolean)) next.nodes = nodes
  else delete next.nodes
  return next
}
/** Keeps the unified points in step when points are removed and inserted at `index` (new points are on their own). */
export function spliceNodes(s: DrawingShape, index: number, remove: number, insert = 0): DrawingShape {
  if (!s.nodes) return s
  const nodes = [...s.nodes]
  while (nodes.length < s.points.length + remove - insert) nodes.push(null)
  nodes.splice(index, remove, ...Array<null>(insert).fill(null))
  return withNodes(s, nodes)
}
/** Points from `from` to `to` (inclusive) of a figure, with their unified points. */
export function sliceNodes(s: DrawingShape, from: number, to: number) { return s.nodes ? s.nodes.slice(from, to + 1) : [] }

const same = (a: Position | undefined, b: Position | undefined) => !!a && !!b && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9

/** After an edit: every unified point takes the place of the one that moved (any of them), and ids left with a single
 * point go away. `before` are the figures as they were; figures that do not change are returned as they are. */
export function syncLinks(next: DrawingShape[], before: DrawingShape[]): DrawingShape[] {
  const members = new Map<string, { shape: number; index: number }[]>()
  next.forEach((s, shape) => s.nodes?.forEach((id, index) => { if (id && index < s.points.length) members.set(id, [...members.get(id) ?? [], { shape, index }]) }))
  if (!members.size && !next.some(s => s.nodes)) return next
  const old = new Map(before.map(s => [s.id, s]))
  const points = next.map(s => s.points), nodes = next.map(s => s.nodes)
  const touched = new Set<number>()
  for (const [id, list] of members) {
    if (list.length < 2) {
      for (const { shape, index } of list) { nodes[shape] = [...nodes[shape]!]; nodes[shape]![index] = null; touched.add(shape) }
      continue
    }
    // The point that moved (or, for a new link, the last one listed: the point dropped on the others).
    const moved = list.find(({ shape, index }) => { const was = old.get(next[shape]!.id); return !was || nodeOf(was, index) !== id || !same(was.points[index], points[shape]![index]) })
    const at = moved ? points[moved.shape]![moved.index]! : points[list[0]!.shape]![list[0]!.index]!
    for (const { shape, index } of list) {
      if (same(points[shape]![index], at)) continue
      points[shape] = [...points[shape]!]; points[shape]![index] = at; touched.add(shape)
    }
  }
  for (const s of next) if (s.nodes && s.nodes.length !== s.points.length) touched.add(next.indexOf(s))
  if (!touched.size) return next
  return next.map((s, i) => touched.has(i) ? withNodes({ ...s, points: points[i]! }, (nodes[i] ?? []).slice(0, s.points.length)) : s)
}

/** Unifies point `a.index` of figure `a.id` with point `b.index` of figure `b.id` (and with whatever either was already unified with). */
export function link(shapes: DrawingShape[], a: { id: string; index: number }, b: { id: string; index: number }): DrawingShape[] {
  const sa = shapes.find(s => s.id === a.id), sb = shapes.find(s => s.id === b.id)
  if (!sa || !sb) return shapes
  const id = nodeOf(sb, b.index) ?? nodeOf(sa, a.index) ?? crypto.randomUUID()
  const merge = [nodeOf(sa, a.index), nodeOf(sb, b.index)].filter((n): n is string => !!n && n !== id)
  return shapes.map(s => {
    const own = s.points.map((_, i) => (s.id === a.id && i === a.index) || (s.id === b.id && i === b.index))
    if (!own.some(Boolean) && !s.nodes?.some(n => n && merge.includes(n))) return s
    const nodes = s.points.map((_, i) => own[i] ? id : (n => n && merge.includes(n) ? id : n)(nodeOf(s, i)))
    return withNodes(s.kind === 'rectangle' ? { ...s, kind: 'polygon' } : s, nodes)
  })
}
/** Takes point `index` of figure `id` out of its unified point; the rest stay together. */
export function unlinkPoint(shapes: DrawingShape[], id: string, index: number) {
  return shapes.map(s => s.id === id && nodeOf(s, index) ? withNodes(s, s.points.map((_, i) => i === index ? null : nodeOf(s, i))) : s)
}
/** Separates every point unified at `node`: each figure keeps its own end there. */
export function unlinkNode(shapes: DrawingShape[], node: string) {
  return shapes.map(s => s.nodes?.includes(node) ? withNodes(s, s.points.map((_, i) => nodeOf(s, i) === node ? null : nodeOf(s, i))) : s)
}
/** Figures joined to this one through unified points, itself included (a connected figure). */
export function connected(shapes: DrawingShape[], id: string): Set<string> {
  const found = new Set([id]), queue = [id]
  while (queue.length) {
    const s = shapes.find(item => item.id === queue.shift())
    for (const node of s?.nodes ?? []) if (node) for (const other of shapes) if (!found.has(other.id) && other.nodes?.includes(node)) { found.add(other.id); queue.push(other.id) }
  }
  return found
}
