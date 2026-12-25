import type { DrawingShape, Position } from '@/domain/document/types'
import { distance, placePoints, screenPoints, shapeScale, translated, turn, type Projection } from './shapeGeometry'
import { nodeOf, syncCompounds, syncLinks, withContacts } from './shapeLinks'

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
/** The point of an ellipse truly nearest to `p` (nearestOnRing follows the direction from the centre, which on a flat ellipse lies
 *  farther along it): what a magnet pulls to. */
export function closestOnRing(circle: DrawingShape, p: Position, projection: Projection) {
  const place = (angle: number) => { const at = ringPoint(circle, angle, projection); return { angle, at, d: distance(p, at) } }
  let best = place(ringAngle(circle, p, projection))
  if (circle.radii!.x === circle.radii!.y) return best
  for (let k = 0; k < 24; k++) { const next = place(k * Math.PI / 12); if (next.d < best.d) best = next }
  for (let step = Math.PI / 24; step > 1e-7; step /= 2) for (const angle of [best.angle - step, best.angle + step]) { const next = place(angle); if (next.d < best.d) best = next }
  return best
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

/** Where each edge contact of a circle is, on screen. */
export function contactPoints(circle: DrawingShape, projection: Projection) {
  return (circle.contacts ?? []).map(c => ringPoint(circle, c.angle * Math.PI / 180, projection))
}
/** Distance on screen from the centre of a circle or ellipse to its edge along the unit direction `u`. */
function reach(s: DrawingShape, u: Position, projection: Projection) {
  const { rx, ry, turnBy } = axes(s, projection), a = -turnBy * Math.PI / 180
  // `u` in the figure's own axes (before its turn).
  const x = u.x * Math.cos(a) - u.y * Math.sin(a), y = u.x * Math.sin(a) + u.y * Math.cos(a)
  return 1 / Math.sqrt((x / rx) ** 2 + (y / ry) ** 2)
}
/**
 * Borde con borde: a circle or ellipse whose centre is dragged to `p` touches another one by the edge when its edge passes
 * within `radius` px of the other's, outside it or inside. Ellipses touch roughly: along the line between both centres.
 * Returns where its centre goes and the point where both touch.
 */
export function tangentTarget(circle: DrawingShape, p: Position, others: DrawingShape[], radius: number, projection: Projection) {
  if (!circle.radii) return null
  let best: { id: string; centre: Position; contact: Position; d: number } | null = null
  for (const other of others) {
    if (other.id === circle.id || !other.radii) continue
    const c = projection.screen(other.points[0]!), d = distance(p, c)
    if (d < 1e-6) continue
    const dir = { x: (p.x - c.x) / d, y: (p.y - c.y) / d }
    const theirs = reach(other, dir, projection), back = reach(other, { x: -dir.x, y: -dir.y }, projection), mine = reach(circle, { x: -dir.x, y: -dir.y }, projection)
    // Outside (the two reaches apart) or inside: the smaller one inside the bigger, touching on the side towards `p` or away from it.
    const ways = [{ gap: mine + theirs, contact: theirs }, ...(theirs - mine > 1 ? [{ gap: theirs - mine, contact: theirs }] : []),
      ...(mine - back > 1 ? [{ gap: mine - back, contact: -back }] : [])]
    for (const way of ways) {
      const off = Math.abs(d - way.gap)
      if (off > radius || (best && off >= best.d)) continue
      best = { id: other.id, d: off, centre: { x: c.x + dir.x * way.gap, y: c.y + dir.y * way.gap }, contact: { x: c.x + dir.x * way.contact, y: c.y + dir.y * way.contact } }
    }
  }
  return best && { id: best.id, centre: best.centre, contact: best.contact }
}
/** Both circles keep touching at `contact` (a screen point on both): a new shared contact in each. */
export function touch(shapes: DrawingShape[], a: string, b: string, contact: Position, projection: Projection) {
  const node = crypto.randomUUID(), degrees = (s: DrawingShape) => Math.round(ringAngle(s, contact, projection) * 180 / Math.PI * 100) / 100
  return shapes.map(s => s.id === a || s.id === b ? withContacts(s, [...s.contacts ?? [], { node, angle: degrees(s) }]) : s)
}

/**
 * After an edit: two circles touching by the edge stay touching. The one that did not change moves (without turning or
 * resizing) so its contact is again where the other's is; chains of circles follow one after another. A contact left
 * with a single circle goes away.
 */
export function syncContacts(next: DrawingShape[], before: DrawingShape[], projection: Projection): DrawingShape[] {
  if (!next.some(s => s.contacts?.length)) return next
  const pairs = new Map<string, string[]>()
  for (const s of next) for (const c of s.contacts ?? []) pairs.set(c.node, [...pairs.get(c.node) ?? [], s.id])
  let list = next.map(s => s.contacts?.some(c => (pairs.get(c.node)?.length ?? 0) < 2) ? withContacts(s, s.contacts!.filter(c => (pairs.get(c.node)?.length ?? 0) >= 2)) : s)
  const old = new Map(before.map(s => [s.id, s]))
  const changed = new Set(list.filter(s => { const was = old.get(s.id); return !was || !was.radii || !sameCircle(was, s) || (was.rotation ?? 0) !== (s.rotation ?? 0) }).map(s => s.id))
  for (let pass = 0; pass < pairs.size + 1; pass++) {
    let moved = false
    for (const [node, ids] of pairs) {
      if (ids.length !== 2) continue
      const [a, b] = ids.map(id => list.find(s => s.id === id)) as [DrawingShape | undefined, DrawingShape | undefined]
      if (!a?.radii || !b?.radii) continue
      // The one that changed leads; the other follows.
      const [lead, follow] = changed.has(a.id) && !changed.has(b.id) ? [a, b] : changed.has(b.id) && !changed.has(a.id) ? [b, a] : [null, null]
      if (!lead || !follow) continue
      const at = (s: DrawingShape) => ringPoint(s, s.contacts!.find(c => c.node === node)!.angle * Math.PI / 180, projection)
      const target = at(lead), here = at(follow)
      if (distance(target, here) < 1e-6) continue
      const shifted = translated(follow, { x: target.x - here.x, y: target.y - here.y }, projection)
      list = list.map(s => s.id === follow.id ? shifted : s); changed.add(follow.id); moved = true
    }
    if (!moved) break
  }
  return list
}
/** Every rule that keeps joined figures together after an edit: edge contacts, unified points and points on circumferences. */
export function syncFigures(next: DrawingShape[], before: DrawingShape[], projection: Projection) {
  return syncCompounds(syncRings(syncCurves(syncLinks(syncContacts(next, before, projection), before), before), before, projection), before)
}
/** A curve's anchor moved by a unified point (its handles did not): its handles go with it. */
export function syncCurves(next: DrawingShape[], before: DrawingShape[]): DrawingShape[] {
  if (!next.some(s => s.kind === 'curve' && s.nodes)) return next
  const old = new Map(before.map(s => [s.id, s]))
  return next.map(s => {
    const was = old.get(s.id)
    if (s.kind !== 'curve' || !s.nodes || !was || was.points.length !== s.points.length) return s
    const n = s.points.length, closed = n >= 6 && n % 3 === 0, points = [...s.points]
    let changed = false
    for (let i = 0; i < n; i += 3) {
      const dx = s.points[i]!.x - was.points[i]!.x, dy = s.points[i]!.y - was.points[i]!.y
      if (!dx && !dy) continue
      for (const j of [i - 1, i + 1].map(k => closed ? (k + n) % n : k).filter(k => k >= 0 && k < n)) {
        if (s.points[j]!.x !== was.points[j]!.x || s.points[j]!.y !== was.points[j]!.y) continue
        points[j] = { x: points[j]!.x + dx, y: points[j]!.y + dy }; changed = true
      }
    }
    return changed ? { ...s, points } : s
  })
}
