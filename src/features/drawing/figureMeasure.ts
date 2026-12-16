import type { DrawingLabel, DrawingShape, Position } from '@/domain/document/types'
import { formatAngles, formatArea, formatLength, formatLengths, measureOutline, vertexAngle, vertexAngles, type Ruler } from './measure'
import { ellipseRing, outlinePoints, screenPoints, type Projection } from './shapeGeometry'
import { bezierPoint, curveSegments, isOpen } from './curveGeometry'

/** A figure's measures as «Objetos y formas» shows them (MeasureBlock): its sides in one line, its total (perimeter when
 * closed) and area, the text of its measure label and where that label goes (world point). */
export interface FigureMeasureText { sides: string; total: string; closed: boolean; area: string; label: string; at: Position
  /** Angle at each vertex (Angie, 15-12; none for circles and curves). */
  angles: string
  /** How many sides (0 for circles). */
  count: number }

/** Lines: length of each side and total; closed figures (circles as a fine polygon): each side, perimeter and area.
 * Circles list no sides; curves list one per segment, measured along it. */
export function describeFigure(shape: DrawingShape, projection: Projection, ruler: Ruler): FigureMeasureText | null {
  const outline = (shape.radii ? ellipseRing(shape, projection, 96) : outlinePoints(shape, projection)).map(projection.world)
  if (outline.length < 2) return null
  const closed = !isOpen(shape), measured = measureOutline(outline, closed, ruler), area = measured.area
  // A curve (Angie, 14-12: one curved node took every side away): each of its segments, from node to node, along its arc.
  const segments = shape.kind === 'curve' ? curveSegments(screenPoints(shape, projection)).map(segment => {
    const q = Array.from({ length: 33 }, (_, k) => projection.world(bezierPoint(segment, k / 32)))
    return q.slice(1).reduce((sum, p, k) => sum + ruler.length(q[k]!, p), 0)
  }) : measured.segments
  const total = shape.kind === 'curve' ? segments.reduce((sum, d) => sum + d, 0) : measured.total
  const length = (meters: number) => ruler.format?.(meters) ?? formatLength(meters, ruler.units)
  const sides = shape.radii ? '' : formatLengths(segments, ruler)
  const angles = shape.radii || shape.kind === 'curve' ? '' : formatAngles(vertexAngles(outlinePoints(shape, projection), closed))
  const count = shape.radii ? 0 : segments.length
  if (!closed) return { sides, angles, count, total: length(total), closed, area: '', label: (segments.length > 1 && sides ? 'Total ' : '') + length(total), at: outline.at(-1)! }
  const surface = ruler.formatArea?.(area ?? 0) ?? formatArea(area ?? 0, ruler.units)
  const centre = shape.radii ? shape.points[0]! : { x: outline.reduce((s, p) => s + p.x, 0) / outline.length, y: outline.reduce((s, p) => s + p.y, 0) / outline.length }
  return { sides, angles, count, total: length(total), closed, area: surface, label: 'Área ' + surface + ' · Perímetro ' + length(total), at: centre }
}

/** Etiqueta de ángulo (Angie, 15-12): the angle at its vertex (under 180°), inside it along the line that halves it.
 * Null when that vertex no longer has two sides. */
function angleLabel(label: DrawingLabel, shape: DrawingShape, projection: Projection): DrawingLabel | null {
  if (shape.radii || shape.kind === 'curve' || label.angle === undefined) return null
  const q = outlinePoints(shape, projection), closed = !isOpen(shape), i = label.angle, n = q.length
  if (i >= n || (!closed && (i === 0 || i === n - 1)) || n < 3) return null
  const a = q[(i - 1 + n) % n]!, b = q[i]!, c = q[(i + 1) % n]!, degrees = vertexAngle(a, b, c)
  if (degrees === null) return null
  const unit = (p: Position) => { const d = Math.hypot(p.x - b.x, p.y - b.y) || 1; return { x: (p.x - b.x) / d, y: (p.y - b.y) / d } }
  const u = unit(a), v = unit(c), half = Math.hypot(u.x + v.x, u.y + v.y)
  const dir = half > 1e-6 ? { x: (u.x + v.x) / half, y: (u.y + v.y) / half } : { x: -u.y, y: u.x }
  const text = degrees.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + '°'
  return { ...label, text, point: projection.world({ x: b.x + dir.x * 18, y: b.y + dir.y * 18 }) }
}

/** A side of a figure in world points (the closing one included), for the labels that measure it. */
function sideOf(shape: DrawingShape, projection: Projection, index: number) {
  if (shape.kind === 'curve' || shape.radii) return null
  const outline = outlinePoints(shape, projection).map(projection.world), closed = !isOpen(shape)
  const ends = closed ? [...outline, outline[0]!] : outline
  return index + 1 < ends.length ? [ends[index]!, ends[index + 1]!] as const : null
}

/** A label as it is shown: one that measures its figure takes the measure as it is now (and a side's sits on its side);
 * null when its side no longer exists. */
export function liveLabel(label: DrawingLabel, shapes: DrawingShape[], projection: Projection, ruler: Ruler | undefined): DrawingLabel | null {
  if (label.angle !== undefined && label.owner) {
    const shape = shapes.find(s => s.id === label.owner)
    return shape ? angleLabel(label, shape, projection) : label
  }
  if (label.measure === undefined || !label.owner || !ruler) return label
  const shape = shapes.find(s => s.id === label.owner)
  if (!shape) return label
  if (label.measure === 'figure') {
    const text = describeFigure(shape, projection, ruler)?.label
    return text && text !== label.text ? { ...label, text } : label
  }
  const side = sideOf(shape, projection, label.measure)
  if (!side) return null
  const meters = ruler.length(side[0], side[1]), text = ruler.format?.(meters) ?? formatLength(meters, ruler.units)
  return { ...label, text, point: { x: (side[0].x + side[1].x) / 2, y: (side[0].y + side[1].y) / 2 } }
}
