import type { BoardStroke, DocumentElement, DrawingLabel, DrawingObjects, DrawingShape, PlanPin, PlanStroke, QuickNote } from '@/domain/document/types'
import type { BoardExport } from '../board/boardExport'
import { liveLabel } from '../drawing/figureMeasure'
import type { Ruler } from '../drawing/measure'
import { screenPoints, shapeScale, type Projection } from '../drawing/shapeGeometry'
import { getPinBox } from '../elements/iconCatalog'
import { getPinAnchorPoint } from '../elements/pinPresentation'
import { pinShape } from '../elements/pinSize'
import { planInk } from './planInk'

type Plan = DrawingObjects & { pins: PlanPin[]; strokes: PlanStroke[]; quickNotes?: QuickNote[] }

/** Exportar of the Plano (Angie, 14-12): what is drawn on the map as the view shows it now, in screen px and without the map.
 * The result is a Pizarra at 1 px = 1 unit, so the Pizarra's export draws it. */
export function planPicture(plan: Plan, elements: DocumentElement[], projection: Projection, ruler: Ruler,
  pinScale: (element: DocumentElement, pin: PlanPin) => number): Pick<BoardExport, 'board' | 'elements' | 'pinScale'> {
  const shapes = plan.shapes ?? []
  const flat = (s: DrawingShape): DrawingShape => {
    const rest = { ...s }; delete rest.anchor
    // Circles keep centre and radii, in px.
    if (s.radii) { const scale = shapeScale(s, projection); return { ...rest, unit: 'screen', points: [projection.screen(s.points[0]!)], radii: { x: s.radii.x * scale, y: s.radii.y * scale } } }
    return { ...rest, unit: 'screen', points: screenPoints(s, projection) }
  }
  const stroke = (s: PlanStroke): BoardStroke => ({ id: s.id, tool: 'pen', width: s.width, color: s.color, strokeOpacity: s.strokeOpacity, points: screenPoints(planInk(s), projection) })
  // Labels that measure their figure take the measure on the map, then go to the screen.
  const label = (l: DrawingLabel): DrawingLabel[] => {
    const shown = liveLabel(l, shapes, projection, ruler)
    if (!shown) return []
    const flat = { ...shown, point: projection.screen(shown.point) }; delete flat.measure
    return [flat]
  }
  const placed = new Map(plan.pins.map(pin => [pin.elementId, pin]))
  const scales = new Map<string, number>()
  const pinned = elements.flatMap(element => {
    const pin = placed.get(element.id)
    if (!pin) return []
    const scale = pinScale(element, pin), shape = pinShape(element.visual, scale), box = getPinBox(shape)
    // The map point is the pin's anchor; the Pizarra places a pin by its centre.
    const at = projection.screen({ x: pin.longitude, y: pin.latitude }), anchor = getPinAnchorPoint(shape, element.pinAnchor)
    scales.set(element.id, scale)
    return [{ ...element, pinVisible: pin.visible, position: { x: at.x - anchor.x + box.width / 2, y: at.y - anchor.y + box.height / 2 } }]
  })
  const centre = projection.world({ x: 0, y: 0 })
  return {
    board: { ...plan, metersPerUnit: 1 / projection.pixelsPerUnit(centre), shapes: shapes.map(flat), strokes: plan.strokes.map(stroke),
      labels: (plan.labels ?? []).flatMap(label), quickNotes: plan.quickNotes ?? [], images: [] },
    elements: pinned,
    pinScale: element => scales.get(element.id) ?? 1,
  }
}
