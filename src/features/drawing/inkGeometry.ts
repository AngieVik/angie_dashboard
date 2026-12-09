import type { DrawingObjects, DrawingShape, Position } from '@/domain/document/types'
import { distance, offset, screenPoints, type Placed, type Projection } from './shapeGeometry'

export interface InkPath extends Placed { id: string; width: number; color?: string }
/** Points of the new pieces, in screen pixels. */
/** `shape`: a figure that lost points to the Goma or was cut by the Tijera (it stays, changed, or is one of its parts). */
export interface InkPiece { id: string; points: Position[]; shape?: DrawingShape }
export type InkChanges = Map<string, InkPiece[]>
export function replaceInk<T extends { id: string }>(strokes: T[], changes: InkChanges, place: (stroke: T, points: Position[]) => T): T[] {
  return strokes.flatMap(s => changes.get(s.id)?.map(piece => ({ ...place(s, piece.points), id: piece.id })) ?? [s])
}


export function inkReferences(objects: DrawingObjects, changes: InkChanges, projection: Projection, delta?: Position): DrawingObjects {
  const groups = objects.groups?.map(group => group.members.some(id => changes.has(id))
    ? { ...group, members: group.members.flatMap(id => changes.get(id)?.map(piece => piece.id) ?? [id]) } : group)
  const labels = objects.labels?.flatMap(label => {
    const parts = label.owner ? changes.get(label.owner) : undefined
    if (!parts) return [label]
    if (!parts.length) return []
    const p = projection.screen(label.point)
    if (delta) return [{ ...label, point: projection.world(offset(p, delta.x, delta.y)) }]
    let nearest = parts[0]!.id, best = Infinity
    for (const part of parts) for (const q of part.points) {
      const d = distance(p, q)
      if (d < best) { best = d; nearest = part.id }
    }
    return [{ ...label, owner: nearest }]
  })
  const touched = objects.shapes?.some(shape => changes.has(shape.id))
  return { groups, labels, ...(touched ? { shapes: objects.shapes!.flatMap(shape => {
    const parts = changes.get(shape.id)
    // The Goma leaves one reduced figure; the Tijera may leave two parts.
    return !parts ? [shape] : parts.flatMap(part => part.shape ? [part.shape] : [])
  }) } : {}) }
}

export function inkAt(paths: InkPath[], projection: Projection, world: Position) {
  const p = projection.screen(world)
  return paths.findLast(path => {
    let previous: Position | undefined
    for (const q of screenPoints(path, projection)) {
      const a = previous ?? q
      const dx = q.x - a.x, dy = q.y - a.y
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      if (distance(p, offset(a, t * dx, t * dy)) <= Math.max(4, path.width / 2)) return true
      previous = q
    }
    return false
  })?.id
}
