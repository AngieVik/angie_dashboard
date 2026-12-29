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

/** The labels of the Lápiz regla's figures after a change of shapes: one per side and the total (with two sides or more; closed:
 * area and perimeter). A new measure gets them all; one that gained or lost sides, those of its new sides (labels taken away by
 * hand are not put back), and a total where it was left goes on with its figure. Null when nothing changes. */
export function syncRulerLabels(shapes: DrawingShape[], before: DrawingShape[], labels: DrawingLabel[], projection: Projection, ruler: Ruler): DrawingLabel[] | null {
  let next = labels
  for (const shape of shapes) {
    const old = before.find(s => s.id === shape.id)
    if (!shape.ruler || old === shape || (!old && labels.some(l => l.owner === shape.id))) continue
    const now = describeFigure(shape, projection, ruler), was = old && describeFigure(old, projection, ruler)
    if (!now) continue
    const mine = (l: DrawingLabel) => l.owner === shape.id && l.measure !== undefined
    const had = was?.count ?? 0, total = now.closed || now.count > 1, hadTotal = Boolean(was && (was.closed || was.count > 1))
    next = next.flatMap(l => {
      if (!mine(l)) return [l]
      if (typeof l.measure === 'number') return l.measure < now.count ? [l] : []
      if (l.measure !== 'figure') return [l]
      if (!total) return []
      return was && Math.hypot(l.point.x - was.at.x, l.point.y - was.at.y) < 1e-9 ? [{ ...l, point: now.at }] : [l]
    })
    const made = (measure: number | 'figure'): DrawingLabel => ({ id: crypto.randomUUID(), text: now.label, owner: shape.id, point: now.at, measure })
    const sides = Array.from({ length: Math.max(0, now.count - had) }, (_, i) => made(had + i)).map(l => liveLabel(l, [shape], projection, ruler) ?? l)
    next = [...next, ...sides, ...(total && !hadTotal ? [made('figure')] : [])]
  }
  return next.length === labels.length && next.every((l, i) => l === labels[i]) ? null : next
}

/** The place of a side's or an angle's label on screen, with what the user moved it from there, in the world. */
const shifted = (at: Position, label: DrawingLabel, projection: Projection) => projection.world({ x: at.x + (label.shift?.x ?? 0), y: at.y + (label.shift?.y ?? 0) })

/** The angle at a vertex with two sides, on screen: where it is, its degrees (180 at most) and the unit line that halves it.
 * Null for circles, curves, the ends of a line and a vertex that is no longer there. */
export interface VertexFrame { at: Position; degrees: number; inner: Position }
export function vertexFrame(shape: DrawingShape, i: number, projection: Projection): VertexFrame | null {
  if (shape.radii || shape.kind === 'curve') return null
  const q = outlinePoints(shape, projection), closed = !isOpen(shape), n = q.length
  if (i >= n || (!closed && (i === 0 || i === n - 1)) || n < 3) return null
  const a = q[(i - 1 + n) % n]!, b = q[i]!, c = q[(i + 1) % n]!, degrees = vertexAngle(a, b, c)
  if (degrees === null) return null
  const unit = (p: Position) => { const d = Math.hypot(p.x - b.x, p.y - b.y) || 1; return { x: (p.x - b.x) / d, y: (p.y - b.y) / d } }
  const u = unit(a), v = unit(c), half = Math.hypot(u.x + v.x, u.y + v.y)
  return { at: b, degrees, inner: half > 1e-6 ? { x: (u.x + v.x) / half, y: (u.y + v.y) / half } : { x: -u.y, y: u.x } }
}
/** Whether a screen point lies on the outer side of an angle (the one over 180°). */
export function outerSide({ at, degrees, inner }: VertexFrame, p: Position) {
  const d = Math.hypot(p.x - at.x, p.y - at.y)
  return d > 0 && ((p.x - at.x) * inner.x + (p.y - at.y) * inner.y) / d < Math.cos(degrees / 2 * Math.PI / 180)
}
/** Where an angle's label goes by itself: along the line that halves it, inside or (24-12) on the other side of the vertex. */
export function angleHome({ at, inner }: VertexFrame, outer: boolean): Position {
  const k = outer ? -18 : 18
  return { x: at.x + inner.x * k, y: at.y + inner.y * k }
}

/** Etiqueta de ángulo (Angie, 15-12): the angle at its vertex (under 180°) or, on the outer side, what is left to 360°.
 * Null when that vertex no longer has two sides. */
function angleLabel(label: DrawingLabel, shape: DrawingShape, projection: Projection): DrawingLabel | null {
  const frame = label.angle === undefined ? null : vertexFrame(shape, label.angle, projection)
  if (!frame) return null
  const text = (label.angleOuter ? 360 - frame.degrees : frame.degrees).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + '°'
  return { ...label, text, point: shifted(angleHome(frame, Boolean(label.angleOuter)), label, projection) }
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
  // Prefix of each kind (Angie, 24-12), the Lápiz regla's measures too.
  const prefixed = (_shape: DrawingShape, prefix: string, text: string) => prefix + text
  if (label.angle !== undefined && label.owner) {
    const shape = shapes.find(s => s.id === label.owner)
    const shown = shape && angleLabel(label, shape, projection)
    return !shape ? label : shown ? { ...shown, text: prefixed(shape, '∠ = ', shown.text) } : null
  }
  if (label.measure === undefined || !label.owner || !ruler) return label
  const shape = shapes.find(s => s.id === label.owner)
  if (!shape) return label
  if (label.measure === 'figure') {
    const measured = describeFigure(shape, projection, ruler)
    // The Lápiz regla's total: L = (open) or S = · P = (closed), as the measure labels.
    const text = measured && (!shape.ruler ? measured.label : measured.closed ? 'S = ' + measured.area + ' · P = ' + measured.total : 'L = ' + measured.total)
    return text && text !== label.text ? { ...label, text } : label
  }
  if (typeof label.measure === 'string') {
    const measured = describeFigure(shape, projection, ruler), kind = label.measure
    // A figure that is no longer of its kind (closed for S and P, open for L) does not show it.
    if (!measured || (kind === 'length') === measured.closed) return null
    const text = kind === 'area' ? 'S = ' + measured.area : kind === 'perimeter' ? 'P = ' + measured.total : 'L = ' + measured.total
    return text !== label.text ? { ...label, text } : label
  }
  const side = sideOf(shape, projection, label.measure)
  if (!side) return null
  const meters = ruler.length(side[0], side[1]), text = ruler.format?.(meters) ?? formatLength(meters, ruler.units)
  // Along its side (Angie, 29-12), in the middle when nobody moved it.
  const a = projection.screen(side[0]), b = projection.screen(side[1]), t = label.along ?? .5
  return { ...label, text: prefixed(shape, 'l = ', text), point: shifted({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, label, projection) }
}
/** How a label of a Lápiz regla figure is drawn, in the measure's letter: over its side, after the last point (total) or centred
 * (closed). None for the other labels, nor for one with a background. */
export type RulerLook = 'side' | 'total' | 'centre'
export function rulerLook(label: DrawingLabel, shapes: DrawingShape[]): RulerLook | undefined {
  const owner = label.measure !== undefined && !label.background && label.owner ? shapes.find(s => s.id === label.owner) : undefined
  if (!owner?.ruler) return undefined
  return label.measure !== 'figure' ? 'side' : owner.kind === 'polygon' ? 'centre' : 'total'
}
/** Which labels can go where (Angie, 24-12): an angle to another vertex, a side's to another side, S and P to closed figures, L to
 * open ones. The tool that makes each kind. */
export type MeasureLabelTool = 'areaLabel' | 'perimeterLabel' | 'lengthLabel' | 'sideLabel' | 'angleLabel'
export function labelTool(label: DrawingLabel): MeasureLabelTool | null {
  if (label.angle !== undefined) return 'angleLabel'
  if (typeof label.measure === 'number') return 'sideLabel'
  return label.measure === 'area' ? 'areaLabel' : label.measure === 'perimeter' ? 'perimeterLabel' : label.measure === 'length' ? 'lengthLabel' : null
}
