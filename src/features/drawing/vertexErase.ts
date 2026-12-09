import type { DrawingShape, Position } from '@/domain/document/types'
import { curveClosed, curvePoints } from './curveGeometry'
import { withNodes } from './shapeLinks'

/** Goma on a point: the figure without its point `index` (a curve's anchor goes with its handles); null when too few points
 *  stay for a line (one point), or for a circle (its centre). A rectangle that loses a corner becomes a polygon, and a polygon
 *  left with two points a line. */
export function withoutVertex(s: DrawingShape, index: number): DrawingShape | null {
  if (s.radii) return null
  const nodes = s.points.map((_, i) => s.nodes?.[i] ?? null)
  if (s.kind === 'curve') {
    const closed = curveClosed(s.points), n = closed ? s.points.length / 3 : (s.points.length + 2) / 3
    const at = (k: number) => k * 3, last = s.points.length
    const anchors = Array.from({ length: n }, (_, k) => ({
      at: s.points[at(k)]!, out: s.points[at(k) + 1] ?? s.points[at(k)]!,
      in: k > 0 ? s.points[at(k) - 1]! : closed ? s.points[last - 1]! : s.points[0]!, node: nodes[at(k)] ?? null }))
    const left = anchors.filter((_, k) => k !== index / 3)
    if (left.length < 2) return null
    const stillClosed = closed && left.length > 2
    const points = curvePoints(left, stillClosed)
    const kept = withNodes({ ...s, points }, points.map((_, i) => i % 3 === 0 ? left[i / 3]!.node : null))
    return kept
  }
  const points = s.points.filter((_, i) => i !== index)
  if (points.length < 2) return null
  const kind = s.kind === 'rectangle' ? 'polygon' : s.kind === 'polygon' && points.length < 3 ? 'line' : s.kind
  return withNodes({ ...s, kind, points }, nodes.filter((_, i) => i !== index))
}

/** Several points at once, from the last so the indices still match. */
export function withoutVertices(s: DrawingShape, indices: Iterable<number>): DrawingShape | null {
  let shape: DrawingShape | null = s
  for (const index of [...indices].sort((a, b) => b - a)) { if (!shape) return null; shape = withoutVertex(shape, index) }
  return shape
}

/** Whether the eraser swept from `from` to `to` (radius `r`) passes over `p`. */
export function sweptOver(p: Position, from: Position, to: Position, r: number) {
  const dx = to.x - from.x, dy = to.y - from.y, length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / length)) : 0
  return Math.hypot(p.x - from.x - dx * t, p.y - from.y - dy * t) <= r
}
