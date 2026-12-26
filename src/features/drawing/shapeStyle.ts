import type { DrawingShape, Position } from '@/domain/document/types'
import { curvePath, flattenCurve, isOpen } from './curveGeometry'

/** Markers of an open line: none (no field), at its first point, at its last one or at both. */
export type ShapeArrows = NonNullable<DrawingShape['arrows']>
/** Shape of the markers (no field: a filled arrow). */
export type ShapeMarker = NonNullable<DrawingShape['marker']>

/** The loops of an open line or curve that comes back to one of its own nodes (same unified point, or the same place): the
 * point indices of each loop, first and last on that node (a curve's loop takes its handles too, and one segment can be a loop). */
export function lineLoops(s: Pick<DrawingShape, 'kind' | 'points' | 'nodes'>): number[][] {
  if (!isOpen(s)) return []
  const step = s.kind === 'curve' ? 3 : 1, least = s.kind === 'curve' ? 1 : 3
  const seen = new Map<string, number>(), loops: number[][] = []
  for (let j = 0; j * step < s.points.length; j++) {
    const at = j * step, q = s.points[at]!, key = s.nodes?.[at] ?? q.x + ',' + q.y, i = seen.get(key)
    if (i !== undefined && j - i >= least) loops.push(Array.from({ length: (j - i) * step + 1 }, (_, k) => i * step + k))
    seen.set(key, j)
  }
  return loops
}
/** The loops as rings of screen points (a curve's sampled along it), for whatever fills polygons. */
export const loopRings = (s: Pick<DrawingShape, 'kind' | 'points' | 'nodes'>, screen: readonly Position[]) =>
  lineLoops(s).map(loop => { const ring = loop.map(i => screen[i]!); return s.kind === 'curve' ? flattenCurve(ring) : ring })
/** SVG path of the loops of an open line or curve (on its screen points), filled even-odd; empty when it has none. */
export const loopsPath = (s: Pick<DrawingShape, 'kind' | 'points' | 'nodes'>, screen: readonly Position[]) =>
  lineLoops(s).map(loop => {
    const ring = loop.map(i => screen[i]!)
    if (s.kind !== 'curve') return 'M' + ring.map(q => q.x + ' ' + q.y).join('L') + 'Z'
    const d = curvePath(ring)
    return d.endsWith('Z') ? d : d + 'Z'
  }).join('')
/** Polygons, rectangles, circles and closed curves can be filled, and so can the loops of a line that comes back to its own node. */
export const fillable = (s: Pick<DrawingShape, 'kind' | 'points' | 'nodes'>) => !isOpen(s) || lineLoops(s).length > 0
/** Only open lines and curves carry arrow heads. */
export const arrowed = (s: Pick<DrawingShape, 'kind' | 'points'>) => isOpen(s)
/** Fill opacity of a figure filled for the first time. */
/** Line width of figures and strokes, in px (toolbar and Edición). */
export const DRAWING_WIDTH_MAX = 50
/** Half of the width's slider goes up to here in small steps: 1 px more on a thin line is a big change (Angie, 26-12). */
export const DRAWING_WIDTH_FINE = 10, DRAWING_WIDTH_FINE_STEP = .25
export const DEFAULT_FILL_OPACITY = .3

/** Dash pattern in screen px, in proportion to the width of the line (the old 'dot' is drawn with round caps; a pattern of
 * lengths in line widths, with square ends, at least 2 px per width so thin lines still show it). */
export function dashPattern(dash: DrawingShape['dash'], width: number): number[] | null {
  const w = Math.max(1, width)
  if (dash === 'dash') return [Math.max(4, 3 * w), Math.max(3, 2 * w)]
  if (dash === 'dot') return [.01, Math.max(3, 2 * w)]
  const lengths = dash?.split(' ').map(Number)
  if (!lengths || lengths.length < 2 || lengths.some(n => !Number.isFinite(n) || n < 0)) return null
  const unit = Math.max(2, width)
  return lengths.map(n => n * unit)
}
/** Round line ends only for the old dotted line; patterns end square so their dashes keep their length. */
export const dashCap = (dash: DrawingShape['dash']) => dash === 'dot' ? 'round' as const : dash ? 'butt' as const : undefined

/** Size in screen px of an arrow head for a line of this width: length along the line and half of its base. */
export function arrowSize(width: number) {
  const w = Math.max(1, width)
  return { length: Math.max(8, 4 * w), half: Math.max(4, 2 * w) }
}

/** The markers of a line (on screen): a filled polygon on each marked end, in the shape of `marker` (arrow by default). */
export function arrowHeads(points: Position[], arrows: DrawingShape['arrows'], width: number, marker?: DrawingShape['marker']): Position[][] {
  if (!arrows || points.length < 2) return []
  const { length, half } = arrowSize(width)
  const head = (tip: Position, from: Position) => {
    const d = Math.hypot(tip.x - from.x, tip.y - from.y)
    if (d < 1e-6) return null
    const ux = (tip.x - from.x) / d, uy = (tip.y - from.y) / d
    // Point at `along` from the tip (backwards along the line) and `side` across it.
    const at = (along: number, side: number) => ({ x: tip.x - ux * along - uy * side, y: tip.y - uy * along + ux * side })
    if (marker === 'barbed') return [at(0, 0), at(length, half), at(length * .6, 0), at(length, -half)]
    if (marker === 'dot') return Array.from({ length: 16 }, (_, i) => { const a = i * Math.PI / 8; return at(Math.cos(a) * half, Math.sin(a) * half) })
    if (marker === 'square') { const r = half * .8; return [at(-r, -r), at(-r, r), at(r, r), at(r, -r)] }
    if (marker === 'diamond') return [at(-half, 0), at(0, half), at(half, 0), at(0, -half)]
    if (marker === 'bar') { const t = Math.max(1, width / 2); return [at(-t, -half), at(-t, half), at(t, half), at(t, -half)] }
    return [at(0, 0), at(length, half), at(length, -half)]
  }
  // The point the head points away from: the nearest other point that is not on the tip.
  const before = (list: Position[]) => list.slice(1).find(q => Math.hypot(q.x - list[0]!.x, q.y - list[0]!.y) > 1e-6) ?? list[1]!
  const heads = [
    arrows !== 'end' ? head(points[0]!, before(points)) : null,
    arrows !== 'start' ? head(points.at(-1)!, before([...points].reverse())) : null,
  ]
  return heads.filter((h): h is Position[] => h !== null)
}

/** The points of an arrowed line drawn up to the base of its heads, so a thick line does not stick out past the tip
 * (only arrows: the other markers sit on the end and cover it). */
export function trimmedForArrows(points: Position[], arrows: DrawingShape['arrows'], width: number, marker?: DrawingShape['marker']): Position[] {
  if (!arrows || points.length < 2 || (marker && marker !== 'barbed')) return points
  const { length } = arrowSize(width), back = marker === 'barbed' ? .5 : .8
  const pull = (tip: Position, from: Position) => {
    const d = Math.hypot(tip.x - from.x, tip.y - from.y), t = Math.min(length * back, d) / (d || 1)
    return { x: tip.x - (tip.x - from.x) * t, y: tip.y - (tip.y - from.y) * t }
  }
  const list = [...points]
  if (arrows !== 'end') list[0] = pull(points[0]!, points[1]!)
  if (arrows !== 'start') list[list.length - 1] = pull(points.at(-1)!, points.at(-2)!)
  return list
}

/** The figure with these style fields; undefined or the default value takes the field away. */
export function withStyle(s: DrawingShape, patch: Partial<Pick<DrawingShape, 'fill' | 'fillOpacity' | 'dash' | 'arrows' | 'marker'>>): DrawingShape {
  const next = { ...s, ...patch }
  if (!next.fill || !fillable(next)) { delete next.fill; delete next.fillOpacity }
  else if (next.fillOpacity === undefined || next.fillOpacity >= 1) delete next.fillOpacity
  if (!next.dash) delete next.dash
  if (!next.arrows || !arrowed(next)) delete next.arrows
  if (!next.arrows || !next.marker) delete next.marker
  return next
}
