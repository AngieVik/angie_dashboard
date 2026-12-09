import type { DrawingShape, Position } from '@/domain/document/types'
import { isOpen } from './curveGeometry'

/** Trazo of a figure: continuous (no field), dashed or dotted. */
export type ShapeDash = NonNullable<DrawingShape['dash']>
/** Arrow heads of an open line: none (no field), at its first point, at its last one or at both. */
export type ShapeArrows = NonNullable<DrawingShape['arrows']>

/** Polygons, rectangles, circles and closed curves: the figures that can be filled. */
export const fillable = (s: Pick<DrawingShape, 'kind' | 'points'>) => !isOpen(s)
/** Only open lines and curves carry arrow heads. */
export const arrowed = (s: Pick<DrawingShape, 'kind' | 'points'>) => isOpen(s)
/** Fill opacity of a figure filled for the first time. */
/** Line width of figures and strokes, in px (toolbar and Edición). */
export const DRAWING_WIDTH_MAX = 50
export const DEFAULT_FILL_OPACITY = .3

/** Dash pattern in screen px, in proportion to the width of the line (dots are drawn with round caps). */
export function dashPattern(dash: DrawingShape['dash'], width: number): number[] | null {
  const w = Math.max(1, width)
  if (dash === 'dash') return [Math.max(4, 3 * w), Math.max(3, 2 * w)]
  if (dash === 'dot') return [.01, Math.max(3, 2 * w)]
  return null
}

/** Size in screen px of an arrow head for a line of this width: length along the line and half of its base. */
export function arrowSize(width: number) {
  const w = Math.max(1, width)
  return { length: Math.max(8, 4 * w), half: Math.max(4, 2 * w) }
}

/** The arrow heads of a line (on screen): a triangle with its tip on each arrowed end. */
export function arrowHeads(points: Position[], arrows: DrawingShape['arrows'], width: number): Position[][] {
  if (!arrows || points.length < 2) return []
  const { length, half } = arrowSize(width)
  const head = (tip: Position, from: Position) => {
    const d = Math.hypot(tip.x - from.x, tip.y - from.y)
    if (d < 1e-6) return null
    const ux = (tip.x - from.x) / d, uy = (tip.y - from.y) / d, bx = tip.x - ux * length, by = tip.y - uy * length
    return [tip, { x: bx - uy * half, y: by + ux * half }, { x: bx + uy * half, y: by - ux * half }]
  }
  // The point the head points away from: the nearest other point that is not on the tip.
  const before = (list: Position[]) => list.slice(1).find(q => Math.hypot(q.x - list[0]!.x, q.y - list[0]!.y) > 1e-6) ?? list[1]!
  const heads = [
    arrows !== 'end' ? head(points[0]!, before(points)) : null,
    arrows !== 'start' ? head(points.at(-1)!, before([...points].reverse())) : null,
  ]
  return heads.filter((h): h is Position[] => h !== null)
}

/** The points of an arrowed line drawn up to the base of its heads, so a thick line does not stick out past the tip. */
export function trimmedForArrows(points: Position[], arrows: DrawingShape['arrows'], width: number): Position[] {
  if (!arrows || points.length < 2) return points
  const { length } = arrowSize(width)
  const pull = (tip: Position, from: Position) => {
    const d = Math.hypot(tip.x - from.x, tip.y - from.y), t = Math.min(length * .8, d) / (d || 1)
    return { x: tip.x - (tip.x - from.x) * t, y: tip.y - (tip.y - from.y) * t }
  }
  const list = [...points]
  if (arrows !== 'end') list[0] = pull(points[0]!, points[1]!)
  if (arrows !== 'start') list[list.length - 1] = pull(points.at(-1)!, points.at(-2)!)
  return list
}

/** The figure with these style fields; undefined or the default value takes the field away. */
export function withStyle(s: DrawingShape, patch: Partial<Pick<DrawingShape, 'fill' | 'fillOpacity' | 'dash' | 'arrows'>>): DrawingShape {
  const next = { ...s, ...patch }
  if (!next.fill || !fillable(next)) { delete next.fill; delete next.fillOpacity }
  else if (next.fillOpacity === undefined || next.fillOpacity >= 1) delete next.fillOpacity
  if (!next.dash) delete next.dash
  if (!next.arrows || !arrowed(next)) delete next.arrows
  return next
}
