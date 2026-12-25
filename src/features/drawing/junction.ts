import type { DrawingShape, Position } from '@/domain/document/types'
import { curveSegments, bezierPoint, isAnchor, isOpen, nearestOnCurve, splitCurve } from './curveGeometry'
import { pointFigure } from './penPoints'
import { distance, outlinePoints, placePoints, screenPoints, type Projection } from './shapeGeometry'
import { contactPoints, markPoints, nearestOnRing } from './shapeRing'
import { link, nodeOf, sliceNodes, spliceNodes, unlinkNode, withNodes, withRing } from './shapeLinks'

/**
 * Conexión at one place: what passes through a point is joined in one node or comes apart completely, however many lines meet
 * there and however many times each one passes. Everything is worked out in screen px; `usable` leaves out hidden and locked figures.
 */
type Usable = (s: DrawingShape) => boolean
/** Points closer than this on screen lie on the same place. */
const SAME = 1

/** The figure's nodes (a curve's anchors) that lie at `at`. */
function nodesAt(s: DrawingShape, at: Position, projection: Projection) {
  return screenPoints(s, projection).flatMap((q, i) => (s.kind !== 'curve' || isAnchor(i)) && distance(q, at) <= SAME ? [i] : [])
}
/** The figure with a node at `at` on each of its segments that pass there without one. */
function withNodesAt(s: DrawingShape, at: Position, projection: Projection): DrawingShape {
  const points = screenPoints(s, projection)
  if (s.kind === 'curve') {
    const near = nodesAt(s, at, projection).length ? null : nearestOnCurve(points, at)
    if (!near || near.k < 0 || near.d > SAME) return s
    return spliceNodes(placePoints(s, splitCurve(points, near.k, near.t), projection), 3 * near.k + 1, 2, 5)
  }
  let next = s
  for (let i = points.length - (isOpen(s) ? 2 : 1); i >= 0; i--) {
    const a = points[i]!, b = points[(i + 1) % points.length]!, dx = b.x - a.x, dy = b.y - a.y
    if (distance(a, at) <= SAME || distance(b, at) <= SAME) continue
    const t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    if (Math.hypot(at.x - a.x - dx * t, at.y - a.y - dy * t) > SAME) continue
    const list = screenPoints(next, projection)
    list.splice(i + 1, 0, at)
    next = spliceNodes(placePoints({ ...next, kind: next.kind === 'rectangle' ? 'polygon' : next.kind }, list, projection), i + 1, 0, 1)
  }
  return next
}

/** Joins in one node every line and circumference that passes through `at`; null when they are all joined already (or only one does). */
export function joinAt(shapes: DrawingShape[], at: Position, projection: Projection, usable: Usable): DrawingShape[] | null {
  let list = shapes.map(s => usable(s) && pointFigure(s) ? withNodesAt(s, at, projection) : s)
  const members = list.flatMap(s => usable(s) && pointFigure(s) ? nodesAt(s, at, projection).map(index => ({ id: s.id, index, node: nodeOf(s, index) })) : [])
  const rings = list.filter(s => usable(s) && s.radii && nearestOnRing(s, at, projection).d <= SAME)
  const first = members[0]
  if (!first || members.length + rings.length < 2) return null
  if (first.node && members.every(m => m.node === first.node) && rings.every(s => s.ring?.includes(first.node!))) return null
  for (const member of members.slice(1)) list = link(list, first, member)
  if (!rings.length) return list
  const node = nodeOf(list.find(s => s.id === first.id)!, first.index) ?? crypto.randomUUID(), circles = new Set(rings.map(s => s.id))
  return list.map(s => circles.has(s.id) ? withRing(s, [...s.ring ?? [], node])
    : s.id === first.id ? withNodes(s, s.points.map((_, i) => i === first.index ? node : nodeOf(s, i))) : s)
}

/** A figure cut at its node `i`: an open one gives two (the first keeps the id), a closed one opens there. Null at an end. */
function splitAt(s: DrawingShape, i: number, projection: Projection): DrawingShape[] | null {
  const points = screenPoints(s, projection), last = points.length - 1
  if (isOpen(s)) {
    if (i === 0 || i === last) return null
    return [withNodes(placePoints(s, points.slice(0, i + 1), projection), sliceNodes(s, 0, i)),
      withNodes(placePoints({ ...s, id: crypto.randomUUID() }, points.slice(i), projection), sliceNodes(s, i, last))]
  }
  const nodes = points.map((_, k) => nodeOf(s, (k + i) % points.length))
  return [withNodes(placePoints({ ...s, kind: s.kind === 'curve' ? 'curve' : 'line' }, [...points.slice(i), ...points.slice(0, i), points[i]!], projection), [...nodes, nodes[0]!])]
}

/** Everything that meets at `at` comes apart: joined nodes, points on circumferences and edge contacts are let go, and every figure
 *  is cut each time it passes there. `added`: the new pieces of each figure. Null when there is nothing to separate. */
export function separateAt(shapes: DrawingShape[], at: Position, projection: Projection, usable: Usable) {
  const near = (q: Position) => distance(q, at) <= SAME
  let list = shapes.map(s => {
    const marks = usable(s) ? markPoints(s, projection) : []
    if (!marks.some(near)) return s
    const { marks: old, ...rest } = s, kept = old!.filter((_, i) => !near(marks[i]!))
    return kept.length ? { ...rest, marks: kept } : rest
  })
  for (const s of shapes) {
    if (!usable(s)) continue
    screenPoints(s, projection).forEach((q, i) => { const node = nodeOf(s, i); if (node && near(q)) list = unlinkNode(list, node) })
    contactPoints(s, projection).forEach((q, i) => { if (near(q)) list = unlinkNode(list, s.contacts![i]!.node) })
  }
  const added = new Map<string, string[]>()
  const apart = (s: DrawingShape): DrawingShape[] => {
    for (const i of nodesAt(s, at, projection)) { const pieces = splitAt(s, i, projection); if (pieces) return pieces.flatMap(apart) }
    return [s]
  }
  list = list.flatMap(s => {
    if (!usable(s) || !pointFigure(s)) return [s]
    const pieces = apart(s)
    if (pieces.length > 1) added.set(s.id, pieces.slice(1).map(piece => piece.id))
    return pieces
  })
  return list.length === shapes.length && list.every((s, i) => s === shapes[i]) ? null : { shapes: list, added }
}

/** One of the lines that leave a place where several nodes lie apart: its node and its first stretch, for the blue guide. */
export type LooseEnd = { id: string; index: number; at: Position; path: Position[] }
/** Length of the guide in px. */
const GUIDE = 24
function stretch(points: readonly Position[]) {
  const path = [points[0]!]
  let left = GUIDE
  for (const q of points.slice(1)) {
    const a = path.at(-1)!, d = distance(a, q)
    if (d >= left) { path.push({ x: a.x + (q.x - a.x) * left / d, y: a.y + (q.y - a.y) * left / d }); break }
    path.push(q); left -= d
  }
  return path
}
/** The lines that leave the place nearest to `p` (within `radius`) where two or more nodes lie without being all joined. */
export function looseEnds(shapes: DrawingShape[], p: Position, radius: number, projection: Projection, usable: Usable): LooseEnd[] {
  const figures = shapes.filter(s => usable(s) && pointFigure(s))
  let at: Position | null = null, nearest = radius
  for (const s of figures) screenPoints(s, projection).forEach((q, i) => {
    const d = distance(p, q)
    if ((s.kind !== 'curve' || isAnchor(i)) && d <= nearest) { nearest = d; at = q }
  })
  if (!at) return []
  const place: Position = at
  const nodes = figures.flatMap(s => nodesAt(s, place, projection).map(index => ({ s, index, node: nodeOf(s, index) })))
  if (nodes.length < 2 || (nodes[0]!.node && nodes.every(n => n.node === nodes[0]!.node))) return []
  return nodes.flatMap(({ s, index }) => {
    // The outline from that node one way and the other (an end has only one).
    const curve = s.kind === 'curve', points = curve ? curveSegments(screenPoints(s, projection)) : null
    const sides = points ? points.map(segment => Array.from({ length: 17 }, (_, k) => bezierPoint(segment, k / 16)))
      : (q => q.slice(0, isOpen(s) ? -1 : undefined).map((a, i) => [a, q[(i + 1) % q.length]!]))(outlinePoints(s, projection))
    const k = curve ? index / 3 : index, before = k > 0 ? sides[k - 1] : isOpen(s) ? undefined : sides.at(-1), after = sides[k]
    return [after, before && [...before].reverse()].filter(side => side !== undefined)
      .map(side => ({ id: s.id, index, at: place, path: stretch(side) })).filter(end => distance(end.path[0]!, end.path.at(-1)!) > SAME)
  })
}
/** The line of `ends` that goes most in the direction from the place to `to` (null right on the place). */
export function endTowards(ends: LooseEnd[], to: Position, from = ends[0]?.at): LooseEnd | null {
  if (!from || distance(from, to) < 1.5) return null
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  let best: LooseEnd | null = null, nearest = -Infinity
  for (const end of ends) {
    const a = end.path[0]!, b = end.path.at(-1)!, along = Math.cos(Math.atan2(b.y - a.y, b.x - a.x) - angle)
    if (along > nearest) { nearest = along; best = end }
  }
  return best
}
