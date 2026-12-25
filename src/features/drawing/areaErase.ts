import type { DrawingObjects, Position } from '@/domain/document/types'
import { figureSides } from './eraseInk'
import { ellipseRing, groupVisible, screenPoints, type Projection } from './shapeGeometry'

/**
 * Goma por área (24-12): un trazo libre que se cierra con una recta del final al inicio, o un cuadro con Ctrl, borra lo que
 * queda dentro. Todo en píxeles de pantalla.
 */

/** Even-odd test: whether `p` is inside the closed polygon. */
export function insidePolygon(p: Position, polygon: readonly Position[]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside
  }
  return inside
}
/** Where segment a→b crosses the polygon's sides, as fractions along it (sorted, without its ends). */
function crossings(a: Position, b: Position, polygon: readonly Position[]) {
  const ts: number[] = []
  const dx = b.x - a.x, dy = b.y - a.y
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const c = polygon[j]!, d = polygon[i]!, ex = d.x - c.x, ey = d.y - c.y
    const den = dx * ey - dy * ex
    if (Math.abs(den) < 1e-12) continue
    const t = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den
    if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) ts.push(t)
  }
  return ts.sort((x, y) => x - y)
}
/** The parts of a polyline outside the polygon (null: untouched; [] : all of it was inside). */
export function outsideParts(points: readonly Position[], polygon: readonly Position[]): Position[][] | null {
  const first = points[0]
  if (!first || polygon.length < 3) return null
  if (points.length === 1) return insidePolygon(first, polygon) ? [] : null
  const parts: Position[][] = []
  let part: Position[] = insidePolygon(first, polygon) ? [] : [first], touched = part.length === 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    const cuts = [0, ...crossings(a, b, polygon), 1]
    for (let k = 1; k < cuts.length; k++) {
      const from = cuts[k - 1]!, to = cuts[k]!, end = at(to)
      if (insidePolygon(at((from + to) / 2), polygon)) {
        touched = true
        if (part.length > 1) parts.push(part)
        part = []
      } else {
        if (!part.length) part.push(at(from))
        part.push(end)
      }
    }
  }
  if (part.length > 1) parts.push(part)
  return touched ? parts : null
}
/** Whether a polyline has any part inside the polygon. */
export function crossesArea(points: readonly Position[], polygon: readonly Position[]) {
  return outsideParts(points, polygon) !== null
}
/** What the area takes from the figures: points inside it (curves: their anchors), sides that pass through it, and circles whose
 *  centre or ring is inside. With `entire`, every figure it touches goes whole. */
export function areaShapes(objects: DrawingObjects, polygon: readonly Position[], projection: Projection, entire = false) {
  const wholes = new Set<string>(), vertices = new Map<string, Set<number>>(), sides = new Map<string, Set<number>>()
  for (const shape of objects.shapes ?? []) {
    if (!groupVisible(objects, shape.id)) continue
    if (shape.radii) {
      const center = screenPoints(shape, projection)[0], ring = ellipseRing(shape, projection)
      if ((center && insidePolygon(center, polygon)) || crossesArea([...ring, ring[0]!], polygon)) wholes.add(shape.id)
      continue
    }
    const inside = screenPoints(shape, projection).flatMap((q, i) => !(shape.kind === 'curve' && i % 3 !== 0) && insidePolygon(q, polygon) ? [i] : [])
    const crossed = inside.length ? [] : figureSides(shape, projection).flatMap((line, i) => crossesArea(line, polygon) ? [i] : [])
    if (!inside.length && !crossed.length) continue
    if (entire) wholes.add(shape.id)
    else if (inside.length) vertices.set(shape.id, new Set(inside))
    else sides.set(shape.id, new Set(crossed))
  }
  return { wholes, vertices, sides }
}
/** A box from two corners, as a polygon. */
export function boxPolygon(a: Position, b: Position): Position[] {
  return [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]
}
/** Enough of an area to erase (a click or a short line is not). */
export function isArea(polygon: readonly Position[]) {
  if (polygon.length < 3) return false
  let twice = 0
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) twice += (polygon[j]!.x + polygon[i]!.x) * (polygon[j]!.y - polygon[i]!.y)
  return Math.abs(twice) / 2 >= 16
}
