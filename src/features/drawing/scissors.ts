import type { DrawingShape, Position } from '@/domain/document/types'
import { anchorPoints, distance, offset, placePoints, screenPoints, shapeScale, type Placed, type Projection } from './shapeGeometry'
import { curveClosed, nearestOnCurve, splitCurve } from './curveGeometry'
import { withContacts, withNodes, withRing } from './shapeLinks'
import { contactPoints, markPoints } from './shapeRing'

/**
 * Tijera: a click cuts the stroke or figure under it, making two points there. An open line or curve and a stroke split in
 * two (the first part keeps the id); a closed figure opens there; a circle or ellipse becomes an open curve that starts and
 * ends there. Everything is worked out in screen pixels.
 */
export type Cut = { at: Position; d: number }

/** The nearest point of a polyline (open or closed) to `p`: its side, where, and how far. */
export function nearestOnPolyline(points: readonly Position[], closed: boolean, p: Position) {
  let best = { index: -1, t: 0, at: p, d: Infinity }
  const sides = closed ? points.length : points.length - 1
  for (let i = 0; i < sides; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!, dx = b.x - a.x, dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))), at = offset(a, dx * t, dy * t), d = distance(p, at)
    if (d < best.d) best = { index: i, t, at, d }
  }
  return best
}

/** A stroke cut at the point nearest to `p`: its two parts (screen points), or null at an end. */
export function cutPolyline(points: readonly Position[], p: Position): [Position[], Position[]] | null {
  const near = nearestOnPolyline(points, false, p), n = points.length
  if (near.index < 0) return null
  // On a vertex the parts share it; a cut on an end cuts nothing.
  const vertex = near.t < 1e-3 ? near.index : near.t > 1 - 1e-3 ? near.index + 1 : null
  if (vertex !== null) return vertex === 0 || vertex === n - 1 ? null : [points.slice(0, vertex + 1), points.slice(vertex)]
  return [[...points.slice(0, near.index + 1), near.at], [near.at, ...points.slice(near.index + 1)]]
}

const ellipseKappa = 4 / 3 * Math.tan(Math.PI / 8)
/** A circle or ellipse as an open curve of four arcs that starts and ends at its point nearest to `p` (screen points). */
export function ellipseCurve(c: Position, rx: number, ry: number, rotation: number, p: Position) {
  const r = rotation * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r)
  const turn = (v: Position) => ({ x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos })
  const local = { x: (p.x - c.x) * cos + (p.y - c.y) * sin, y: -(p.x - c.x) * sin + (p.y - c.y) * cos }
  const t0 = Math.atan2(local.y / (ry || 1), local.x / (rx || 1))
  const at = (t: number) => offset(c, turn({ x: rx * Math.cos(t), y: ry * Math.sin(t) }).x, turn({ x: rx * Math.cos(t), y: ry * Math.sin(t) }).y)
  const tangent = (t: number) => turn({ x: -rx * Math.sin(t) * ellipseKappa, y: ry * Math.cos(t) * ellipseKappa })
  const points: Position[] = []
  for (let k = 0; k <= 4; k++) {
    const t = t0 + k * Math.PI / 2, q = at(t), d = tangent(t)
    if (k > 0) points.push({ x: q.x - d.x, y: q.y - d.y })
    points.push(q)
    if (k < 4) points.push({ x: q.x + d.x, y: q.y + d.y })
  }
  return points
}

/** Where a click at `p` would cut figure `s`, if its line passes within `radius`. */
export function cutPoint(s: DrawingShape, p: Position, projection: Projection): Cut {
  if (s.radii) {
    const k = shapeScale(s, projection), c = projection.screen(s.points[0]!)
    const q = ellipseCurve(c, s.radii.x * k, s.radii.y * k, s.rotation ?? 0, p)[0]!
    return { at: q, d: distance(p, q) }
  }
  const points = screenPoints(s, projection)
  if (s.kind === 'curve') { const near = nearestOnCurve(points, p); return { at: near.at, d: near.d } }
  const near = nearestOnPolyline(points, s.kind !== 'line', p)
  return { at: near.at, d: near.d }
}

/** A circle cut open by the Tijera: the circles that touched it by the edge keep the curve's point there on their edge
 *  (their contact becomes a point of their circumference joined to the curve). */
export function cutPartners(s: DrawingShape, others: readonly DrawingShape[]): DrawingShape[] {
  const mine = new Set((s.contacts ?? []).map(c => c.node))
  if (!s.radii || !mine.size) return []
  return others.filter(item => item.id !== s.id && item.contacts?.some(c => mine.has(c.node))).map(item => {
    const shared = item.contacts!.filter(c => mine.has(c.node)).map(c => c.node)
    return withRing(withContacts(item, item.contacts!.filter(c => !mine.has(c.node))), [...item.ring ?? [], ...shared])
  })
}

const nodesOf = (s: DrawingShape) => s.points.map((_, i) => s.nodes?.[i] ?? null)
/** Placed again from screen points; a figure without an anchor keeps its metres. */
function placed<T extends DrawingShape>(s: T, points: Position[], projection: Projection): T {
  return placePoints(s as T & Placed, points, projection)
}

/** Figure `s` cut at the point nearest to `p`: its parts (the first keeps the id), or null when nothing is cut (an end). */
export function cutShape(s: DrawingShape, p: Position, projection: Projection, newId: () => string = () => crypto.randomUUID(), others: readonly DrawingShape[] = []): DrawingShape[] | null {
  if (s.radii) {
    const k = shapeScale(s, projection), c = projection.screen(s.points[0]!)
    let points = ellipseCurve(c, s.radii.x * k, s.radii.y * k, s.rotation ?? 0, p)
    // What was joined to its edge stays joined: each line's point there, each point made on it and each edge contact
    // becomes an anchor of the curve (with the unified point of the line or of the contact).
    const keep: { at: Position; node: string | null }[] = [
      ...(s.ring ?? []).flatMap(node => {
        const owner = others.find(item => item.id !== s.id && item.nodes?.includes(node)), i = owner?.nodes?.indexOf(node) ?? -1
        return owner && i >= 0 ? [{ at: screenPoints(owner, projection)[i]!, node }] : []
      }),
      ...markPoints(s, projection).map(at => ({ at, node: null })),
      ...contactPoints(s, projection).map((at, i) => ({ at, node: s.contacts![i]!.node })),
    ]
    let nodes: (string | null)[] = points.map(() => null)
    for (const { at, node } of keep) {
      const near = nearestOnCurve(points, at, 256)
      if (near.k < 0) continue
      let anchor: number
      if (near.t < 1e-3) anchor = 3 * near.k
      else if (near.t > 1 - 1e-3) anchor = 3 * near.k + 3
      else { points = splitCurve(points, near.k, near.t); nodes.splice(3 * near.k + 1, 2, null, null, null, null, null); anchor = 3 * near.k + 3 }
      if (node && !nodes[anchor]) nodes = nodes.map((v, i) => i === anchor ? node : v)
    }
    // The curve keeps the line's style; what belongs to a circle (radii, turn, points on it, joins, fill) goes.
    const rest: Partial<DrawingShape> = { ...s }
    for (const key of ['radii', 'rotation', 'marks', 'ring', 'contacts', 'nodes', 'fill', 'fillOpacity', 'anchor'] as const) delete rest[key]
    const curve: DrawingShape = s.unit === 'screen' ? { ...rest as DrawingShape, kind: 'curve', unit: 'screen', ...anchorPoints(points, projection) }
      : { ...rest as DrawingShape, kind: 'curve', unit: 'world', points: points.map(projection.world) }
    return [withNodes(curve, nodes)]
  }
  const points = screenPoints(s, projection), nodes = nodesOf(s), n = points.length
  if (s.kind === 'curve') {
    const closed = curveClosed(points), near = nearestOnCurve(points, p)
    if (near.k < 0) return null
    // On an anchor the curve is cut there; elsewhere a new anchor is put first (the curve keeps its shape).
    let list = [...points], anchor: number
    const marks = [...nodes]
    if (near.t < 1e-3) anchor = 3 * near.k
    else if (near.t > 1 - 1e-3) anchor = (3 * near.k + 3) % (closed ? n : Infinity)
    else { list = splitCurve(points, near.k, near.t); marks.splice(3 * near.k + 1, 2, null, null, null, null, null); anchor = 3 * near.k + 3 }
    if (closed) {
      // Opened at the anchor: it starts and ends there (the end without the unified point, so both come apart).
      const opened = [...list.slice(anchor), ...list.slice(0, anchor), list[anchor]!]
      const openedNodes = [...marks.slice(anchor), ...marks.slice(0, anchor), null]
      return [withNodes(placed({ ...s, kind: 'curve' as const }, opened, projection), openedNodes)]
    }
    const last = list.length - 1
    if (anchor <= 0 || anchor >= last) return null
    const first = withNodes(placed(s, list.slice(0, anchor + 1), projection), marks.slice(0, anchor + 1))
    const second = withNodes(placed({ ...s, id: newId() }, list.slice(anchor), projection), [null, ...marks.slice(anchor + 1)])
    return [first, second]
  }
  const closed = s.kind !== 'line', near = nearestOnPolyline(points, closed, p)
  if (near.index < 0) return null
  const vertex = near.t < 1e-3 ? near.index : near.t > 1 - 1e-3 ? (near.index + 1) % n : null
  if (closed) {
    // A polygon or rectangle opens into a line that starts and ends at the cut.
    const start = vertex ?? near.index + 1
    const ring = vertex === null ? [...points.slice(0, start), near.at, ...points.slice(start)] : points
    const ringNodes = vertex === null ? [...nodes.slice(0, start), null, ...nodes.slice(start)] : nodes
    const opened = [...ring.slice(start), ...ring.slice(0, start), ring[start]!]
    const openedNodes = [...ringNodes.slice(start), ...ringNodes.slice(0, start), null]
    return [withNodes(placed({ ...s, kind: 'line' as const }, opened, projection), openedNodes)]
  }
  const parts = cutPolyline(points, p)
  if (!parts) return null
  const cut = parts[0].length - 1, onVertex = vertex !== null
  const firstNodes = nodes.slice(0, cut + (onVertex ? 1 : 0)), secondNodes = nodes.slice(onVertex ? cut + 1 : cut)
  const first = withNodes(placed(s, parts[0], projection), onVertex ? firstNodes : [...firstNodes, null])
  const second = withNodes(placed({ ...s, id: newId() }, parts[1], projection), [null, ...secondNodes])
  return [first, second]
}
