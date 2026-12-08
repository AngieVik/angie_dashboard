import type { DrawingShape, Position } from '@/domain/document/types'
import { formatArea, formatLength, measureOutline, type Ruler } from './measure'
import { ellipseRing, outlinePoints, type Projection } from './shapeGeometry'
import { isOpen } from './curveGeometry'

/** What Edición shows of a figure's size, the text of its measure label and where that label goes (world point). */
export interface FigureMeasureText { rows: { name: string; value: string }[]; label: string; at: Position }

/** Lines: length of each side and total; closed figures (circles as a fine polygon): perimeter and area. */
export function describeFigure(shape: DrawingShape, projection: Projection, ruler: Ruler): FigureMeasureText | null {
  const outline = (shape.radii ? ellipseRing(shape, projection, 96) : outlinePoints(shape, projection)).map(projection.world)
  if (outline.length < 2) return null
  const closed = !isOpen(shape), { segments, total, area } = measureOutline(outline, closed, ruler)
  const length = (meters: number) => ruler.format?.(meters) ?? formatLength(meters, ruler.units)
  if (!closed) {
    // A curve shows only its total (its sides are a fine sampling of it).
    const rows = [...(segments.length > 1 && shape.kind !== 'curve' ? segments.map((d, i) => ({ name: 'Tramo ' + (i + 1), value: length(d) })) : []), { name: 'Total', value: length(total) }]
    return { rows, label: length(total), at: outline.at(-1)! }
  }
  const surface = ruler.formatArea?.(area ?? 0) ?? formatArea(area ?? 0, ruler.units)
  const centre = shape.radii ? shape.points[0]! : { x: outline.reduce((s, p) => s + p.x, 0) / outline.length, y: outline.reduce((s, p) => s + p.y, 0) / outline.length }
  return { rows: [{ name: 'Perímetro', value: length(total) }, { name: 'Área', value: surface }], label: 'Área ' + surface + ' · Perímetro ' + length(total), at: centre }
}
