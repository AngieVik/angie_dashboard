import type { DrawingShape, Position } from '@/domain/document/types'
import { distance, placePoints, screenPoints, shapeScale, turn, type Projection } from './shapeGeometry'
import { nodeOf } from './shapeLinks'

/**
 * Points unified on the circumference of a circle (DrawingShape.ring): the lines joined there keep their point on it.
 * Angles are in the circle's own axes (before its turn), in radians; positions are screen px.
 */
function axes(circle: DrawingShape, projection: Projection) {
  const c = projection.screen(circle.points[0]!), k = shapeScale(circle, projection)
  return { c, rx: Math.max(1e-9, circle.radii!.x * k), ry: Math.max(1e-9, circle.radii!.y * k), turnBy: circle.rotation ?? 0 }
}
export function ringAngle(circle: DrawingShape, p: Position, projection: Projection) {
  const { c, rx, ry, turnBy } = axes(circle, projection), q = turn(p, c, -turnBy)
  return Math.atan2((q.y - c.y) / ry, (q.x - c.x) / rx)
}
export function ringPoint(circle: DrawingShape, angle: number, projection: Projection) {
  const { c, rx, ry, turnBy } = axes(circle, projection)
  return turn({ x: c.x + rx * Math.cos(angle), y: c.y + ry * Math.sin(angle) }, c, turnBy)
}
/** The points made on the circumference (DrawingShape.marks), on screen. */
export function markPoints(circle: DrawingShape, projection: Projection) {
  return (circle.marks ?? []).map(angle => ringPoint(circle, angle * Math.PI / 180, projection))
}
/** The point of the circumference under `p` (the one in its direction from the centre) and how far `p` is from it. */
export function nearestOnRing(circle: DrawingShape, p: Position, projection: Projection) {
  const at = ringPoint(circle, ringAngle(circle, p, projection), projection)
  return { at, d: distance(p, at) }
}

const same = (a: Position | undefined, b: Position | undefined) => !!a && !!b && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9
const sameCircle = (a: DrawingShape, b: DrawingShape) => same(a.points[0], b.points[0]) && same(a.radii, b.radii) && (a.rotation ?? 0) === (b.rotation ?? 0) && a.unit === b.unit

/**
 * After an edit (`before`: the figures as they were): a circle that changed carries its joined points with it, at the same
 * place of its circumference; a joined point that moved alone slides onto the circumference, in its direction from the centre.
 */
export function syncRings(next: DrawingShape[], before: DrawingShape[], projection: Projection): DrawingShape[] {
  if (!next.some(s => s.ring?.length)) return next
  const old = new Map(before.map(s => [s.id, s]))
  let list = next
  for (const circle of next) {
    if (!circle.radii || !circle.ring?.length) continue
    const was = old.get(circle.id), moved = !was || !was.radii || !sameCircle(was, circle)
    // A point made on the circumference that moved along it: the lines joined there go with it.
    const mark = !moved && was?.marks && circle.marks && was.marks.length === circle.marks.length ? was.marks.findIndex((a, k) => a !== circle.marks![k]) : -1
    const degrees = (angle: number) => angle * Math.PI / 180
    for (const node of circle.ring) {
      // The joined points: in their place before the edit and now.
      const joined = list.flatMap(s => s.points.map((_, i) => ({ s, i })).filter(({ s, i }) => nodeOf(s, i) === node))
      if (!joined.length) continue
      const pointMoved = joined.find(({ s, i }) => { const prior = old.get(s.id); return !prior || !same(prior.points[i], s.points[i]) })
      let at: Position
      if (mark >= 0 && !pointMoved) {
        const from = ringPoint(was!, degrees(was!.marks![mark]!), projection), here = screenPoints(joined[0]!.s, projection)[joined[0]!.i]!
        if (distance(from, here) > .5) continue
        at = ringPoint(circle, degrees(circle.marks![mark]!), projection)
      } else if (moved && was?.radii && !pointMoved) {
        const prior = old.get(joined[0]!.s.id)!
        at = ringPoint(circle, ringAngle(was, screenPoints(prior, projection)[joined[0]!.i]!, projection), projection)
      } else {
        const from = pointMoved ?? joined[0]!
        at = nearestOnRing(circle, screenPoints(from.s, projection)[from.i]!, projection).at
      }
      const ids = new Set(joined.map(({ s }) => s.id))
      list = list.map(s => {
        if (!ids.has(s.id)) return s
        const points = screenPoints(s, projection)
        let changed = false
        const placed = points.map((q, i) => { if (nodeOf(s, i) !== node || distance(q, at) < 1e-6) return q; changed = true; return at })
        return changed ? placePoints(s, placed, projection) : s
      })
    }
  }
  return list
}
