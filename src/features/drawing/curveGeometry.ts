import type { DrawingShape, Position } from '@/domain/document/types'

/**
 * Bézier curves ('curve' figures). Their `points` hold, in order, each anchor and the two control points between anchors:
 * P0, out0, in1, P1, out1, in2, P2… An open curve has 3n − 2 points; a closed one 3n (it ends with out(n−1), in0).
 * Anchors are the points at multiples of 3; they are the ones joined to other figures.
 */
export const isCurve = (s: Pick<DrawingShape, 'kind'>) => s.kind === 'curve'
export const curveClosed = (points: readonly unknown[]) => points.length >= 6 && points.length % 3 === 0
export const isAnchor = (index: number) => index % 3 === 0
/** Lines and open curves have ends (arrow heads, no fill); every other figure is closed. */
export const isOpen = (s: Pick<DrawingShape, 'kind' | 'points'>) => s.kind === 'line' || (s.kind === 'curve' && !curveClosed(s.points))

type Segment = [Position, Position, Position, Position]
/** The cubic segments of a curve, in order. */
export function curveSegments(points: readonly Position[]): Segment[] {
  const closed = curveClosed(points), n = points.length, result: Segment[] = []
  for (let i = 0; i + 3 < n || (closed && i + 2 < n); i += 3) result.push([points[i]!, points[i + 1]!, points[i + 2]!, points[(i + 3) % n]!])
  return result
}
const lerp = (a: Position, b: Position, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
/** A point of a segment at `t` (0–1). */
export function bezierPoint([a, b, c, d]: Segment, t: number) {
  const ab = lerp(a, b, t), bc = lerp(b, c, t), cd = lerp(c, d, t), abc = lerp(ab, bc, t), bcd = lerp(bc, cd, t)
  return lerp(abc, bcd, t)
}
/** The curve as a polyline of `steps` points per segment (a closed curve does not repeat its first point). */
export function flattenCurve(points: readonly Position[], steps = 16): Position[] {
  const segments = curveSegments(points)
  if (!segments.length) return [...points]
  const result = [segments[0]![0]]
  for (const segment of segments) for (let k = 1; k <= steps; k++) result.push(bezierPoint(segment, k / steps))
  if (curveClosed(points)) result.pop()
  return result
}
/** SVG path of the curve. */
export function curvePath(points: readonly Position[]) {
  const segments = curveSegments(points), f = (p: Position) => p.x + ',' + p.y
  if (!segments.length) return points.length ? 'M' + f(points[0]!) : ''
  return 'M' + f(segments[0]![0]) + segments.map(([, b, c, d]) => 'C' + [b, c, d].map(f).join(' ')).join('') + (curveClosed(points) ? 'Z' : '')
}
/** Index of the control point paired with `index` across its anchor (the other handle of that anchor), if any. */
export function pairedControl(points: readonly Position[], index: number) {
  const n = points.length, closed = curveClosed(points)
  if (isAnchor(index)) return null
  // out (index ≡ 1) pairs with the in before its anchor; in (index ≡ 2) with the out after the next anchor.
  const other = index % 3 === 1 ? index - 2 : index + 2
  if (other >= 0 && other < n) return other
  return closed ? (other + n) % n : null
}
/** The anchor a control point belongs to. */
export const anchorOf = (points: readonly Position[], index: number) => index % 3 === 1 ? index - 1 : (index + 1) % points.length
/** The anchor moved to `to`: both its handles go with it. */
export function moveAnchor(points: readonly Position[], index: number, to: Position): Position[] {
  const from = points[index]!, dx = to.x - from.x, dy = to.y - from.y, n = points.length, closed = curveClosed(points)
  const handles = [index - 1, index + 1].map(i => closed ? (i + n) % n : i).filter(i => i >= 0 && i < n)
  return points.map((q, i) => i === index ? to : handles.includes(i) ? { x: q.x + dx, y: q.y + dy } : q)
}
/** A control point moved to `to`; `symmetric`: the other handle of its anchor mirrors it (Alt breaks the symmetry). */
export function moveControl(points: readonly Position[], index: number, to: Position, symmetric: boolean): Position[] {
  const other = symmetric ? pairedControl(points, index) : null, a = points[anchorOf(points, index)]!
  return points.map((q, i) => i === index ? to : i === other ? { x: 2 * a.x - to.x, y: 2 * a.y - to.y } : q)
}
/** Splits segment `k` at `t`: a new anchor there, the curve keeping its shape. */
export function splitCurve(points: readonly Position[], k: number, t: number): Position[] {
  const [a, b, c, d] = curveSegments(points)[k]!
  const ab = lerp(a, b, t), bc = lerp(b, c, t), cd = lerp(c, d, t), abc = lerp(ab, bc, t), bcd = lerp(bc, cd, t), m = lerp(abc, bcd, t)
  const i = 3 * k, next = [...points]
  // Segment k: points i (a), i+1 (b), i+2 (c), (i+3) % n (d) → a, ab, abc, m, bcd, cd, d.
  next.splice(i + 1, 2, ab, abc, m, bcd, cd)
  return next
}
/** The nearest point of the curve to `p`: its segment, `t` and distance (the best sample, then refined between its neighbours:
 *  on a long segment the samples alone lie many px apart). */
export function nearestOnCurve(points: readonly Position[], p: Position, steps = 32) {
  let best = { k: -1, t: 0, d: Infinity, at: p }
  curveSegments(points).forEach((segment, k) => {
    for (let s = 0; s <= steps; s++) {
      const at = bezierPoint(segment, s / steps), d = Math.hypot(at.x - p.x, at.y - p.y)
      if (d < best.d) best = { k, t: s / steps, d, at }
    }
  })
  const segment = curveSegments(points)[best.k]
  if (!segment) return best
  for (let step = 1 / steps / 2; step > 1e-7; step /= 2) for (const t of [best.t - step, best.t + step]) {
    if (t < 0 || t > 1) continue
    const at = bezierPoint(segment, t), d = Math.hypot(at.x - p.x, at.y - p.y)
    if (d < best.d) best = { ...best, t, d, at }
  }
  return best
}
/** A new curve from anchors and their handles: each anchor with its own `in` and `out` control points. */
export function curvePoints(anchors: readonly { at: Position; in: Position; out: Position }[], closed: boolean): Position[] {
  const result: Position[] = []
  anchors.forEach((a, i) => {
    if (i > 0) result.push(a.in)
    result.push(a.at)
    if (i < anchors.length - 1 || closed) result.push(a.out)
  })
  if (closed && anchors.length > 1) result.push(anchors[0]!.in)
  return result
}
