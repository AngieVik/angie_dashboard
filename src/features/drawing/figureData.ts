import type { DrawingShape, Position } from '@/domain/document/types'
import { formatAngle, formatBearing, formatLength, type Ruler } from './measure'
import { ellipseRing, outlinePoints, shapeScale, turn, type Projection } from './shapeGeometry'
import { isOpen } from './curveGeometry'

/** Datos geométricos (Angie, 15-12): what each kind of figure adds to Tramos, Total/Perímetro, Área and Ángulos, shown with the
 * Plumín (the working view; the Selector keeps the clean one). Nothing repeats what is already shown when both match by
 * definition (a circle's box is its diameter, a rectangle's box is itself, a regular polygon's sides are its Tramos…). */

/** A soft line on the canvas that shows a value (world points): a segment or path, the box (closed, dashed) or a point (cross). */
export type Guide = { kind: 'line'; points: Position[] } | { kind: 'box'; points: Position[] } | { kind: 'cross'; point: Position }
export interface DataRow { key: string; label: string; value: string; guides?: Guide[] }
export interface DataSection { title: string; rows: DataRow[] }
export type FigureKind = 'circle' | 'ellipse' | 'arc' | 'triangle' | 'square' | 'rectangle' | 'regular' | 'polygon' | 'line' | 'curve'
export interface FigureData { kind: FigureKind; sections: DataSection[] }

const near = (a: number, b: number, tolerance = .005) => Math.abs(a - b) <= tolerance * Math.max(Math.abs(a), Math.abs(b), 1e-9)
const dist = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (a: Position, b: Position) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const along = (p: Position, d: Position, k: number) => ({ x: p.x + d.x * k, y: p.y + d.y * k })
const number = (value: number, digits = 2) => value.toLocaleString('en-US', { maximumFractionDigits: digits, useGrouping: false })

/** Points of an outline without repeats (a closed one without its closing copy of the first). */
export function cleanOutline(points: Position[], closed: boolean) {
  const out = points.filter((p, i) => i === 0 || dist(p, points[i - 1]!) > 1e-6)
  if (closed && out.length > 1 && dist(out[0]!, out.at(-1)!) <= 1e-6) out.pop()
  return out
}
/** Signed area (shoelace) and centroid of a closed outline; a line (or a flat outline) has its centroid along its length. */
export function centroid(points: Position[], closed: boolean): Position {
  if (closed && points.length >= 3) {
    let area = 0, x = 0, y = 0
    points.forEach((p, i) => { const q = points[(i + 1) % points.length]!, cross = p.x * q.y - q.x * p.y; area += cross; x += (p.x + q.x) * cross; y += (p.y + q.y) * cross })
    if (Math.abs(area) > 1e-9) return { x: x / (3 * area), y: y / (3 * area) }
  }
  const ends = closed ? [...points, points[0]!] : points
  let length = 0, x = 0, y = 0
  ends.slice(1).forEach((q, i) => { const p = ends[i]!, d = dist(p, q); length += d; x += (p.x + q.x) / 2 * d; y += (p.y + q.y) / 2 * d })
  return length ? { x: x / length, y: y / length } : points[0] ?? { x: 0, y: 0 }
}
/** Convex hull (monotone chain), counter-clockwise in the plane of the points. */
export function convexHull(points: Position[]) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const cross = (o: Position, a: Position, b: Position) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const chain = (list: Position[]) => list.reduce<Position[]>((hull, p) => {
    while (hull.length >= 2 && cross(hull.at(-2)!, hull.at(-1)!, p) <= 0) hull.pop()
    hull.push(p); return hull
  }, [])
  const lower = chain(sorted), upper = chain([...sorted].reverse())
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}
/** The two farthest points (diámetro geométrico). */
export function farthestPair(points: Position[]): [Position, Position] {
  const hull = convexHull(points)
  let best: [Position, Position] = [hull[0] ?? points[0]!, hull[0] ?? points[0]!], d = -1
  hull.forEach((p, i) => hull.slice(i + 1).forEach(q => { const e = dist(p, q); if (e > d) { d = e; best = [p, q] } }))
  return best
}
/** Box of the points: the smallest one turned to one of the hull's sides (OBB), or square to the axes when that is as small.
 * `axis`: unit direction of its width; `corners` in order; `turned`: false when it is square to the axes. */
export interface Box { corners: Position[]; centre: Position; width: number; height: number; axis: Position; turned: boolean }
export function boundingBox(points: Position[]): Box {
  const fit = (axis: Position) => {
    const normal = { x: -axis.y, y: axis.x }, us = points.map(p => p.x * axis.x + p.y * axis.y), vs = points.map(p => p.x * normal.x + p.y * normal.y)
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs)
    const at = (u: number, v: number) => ({ x: axis.x * u + normal.x * v, y: axis.y * u + normal.y * v })
    return { corners: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], centre: at((u0 + u1) / 2, (v0 + v1) / 2), width: u1 - u0, height: v1 - v0, axis }
  }
  const square = fit({ x: 1, y: 0 }), hull = convexHull(points)
  let best = square
  hull.forEach((p, i) => {
    const q = hull[(i + 1) % hull.length]!, d = dist(p, q)
    if (d < 1e-9) return
    const box = fit({ x: (q.x - p.x) / d, y: (q.y - p.y) / d })
    if (box.width * box.height < best.width * best.height * (1 - 1e-3)) best = box
  })
  if (best === square) return { ...square, turned: false }
  // Its width goes along its longer side.
  const long = best.width >= best.height ? best : { ...best, width: best.height, height: best.width, axis: { x: -best.axis.y, y: best.axis.x } }
  return { ...long, turned: true }
}
/** Direction of an axis as the column shows it: degrees from the horizontal, counter-clockwise as seen, 0–180. */
export function axisAngle(axis: Position) {
  const degrees = Math.atan2(-axis.y, axis.x) * 180 / Math.PI
  const value = ((degrees % 180) + 180) % 180
  return value > 179.95 ? 0 : value
}
/** Circle through three points (null when they are in line). */
export function circleThrough(a: Position, b: Position, c: Position) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
  if (Math.abs(d) < 1e-9) return null
  const sa = a.x ** 2 + a.y ** 2, sb = b.x ** 2 + b.y ** 2, sc = c.x ** 2 + c.y ** 2
  const centre = { x: (sa * (b.y - c.y) + sb * (c.y - a.y) + sc * (a.y - b.y)) / d, y: (sa * (c.x - b.x) + sb * (a.x - c.x) + sc * (b.x - a.x)) / d }
  return { centre, radius: dist(centre, a) }
}
/** A curve that lies on one circle (the Compás draws them): its centre, radius and signed sweep in radians (screen turn). */
export function arcOf(points: Position[]) {
  if (points.length < 5) return null
  const circle = circleThrough(points[0]!, points[Math.floor(points.length / 2)]!, points.at(-1)!)
  if (!circle || points.some(p => Math.abs(dist(p, circle.centre) - circle.radius) > Math.max(.5, circle.radius * .01))) return null
  let sweep = 0
  points.slice(1).forEach((q, i) => {
    const p = points[i]!, a = Math.atan2(p.y - circle.centre.y, p.x - circle.centre.x), b = Math.atan2(q.y - circle.centre.y, q.x - circle.centre.x)
    let d = b - a
    if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI
    sweep += d
  })
  return { ...circle, sweep }
}
/** Angle in degrees at b between a and c (0–180). */
const angleAt = (a: Position, b: Position, c: Position) => {
  const u = { x: a.x - b.x, y: a.y - b.y }, v = { x: c.x - b.x, y: c.y - b.y }
  return Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1)))) * 180 / Math.PI
}
/** What kind of figure a closed outline is, by its sides and angles. */
export function polygonKind(points: Position[]): 'triangle' | 'square' | 'rectangle' | 'regular' | 'polygon' {
  const n = points.length
  if (n === 3) return 'triangle'
  const sides = points.map((p, i) => dist(p, points[(i + 1) % n]!)), angles = points.map((p, i) => angleAt(points[(i - 1 + n) % n]!, p, points[(i + 1) % n]!))
  const equalSides = sides.every(s => near(s, sides[0]!)), equalAngles = angles.every(a => Math.abs(a - angles[0]!) < .5)
  if (n === 4 && angles.every(a => Math.abs(a - 90) < .5)) return equalSides ? 'square' : 'rectangle'
  return n >= 5 && equalSides && equalAngles ? 'regular' : 'polygon'
}

/** The data of a figure. Worked out on screen (the Plano's map keeps shapes there) and measured with the ruler at its centre. */
export function figureData(shape: DrawingShape, projection: Projection, ruler: Ruler): FigureData | null {
  const closed = !isOpen(shape)
  const outline = cleanOutline(shape.radii ? ellipseRing(shape, projection, 96) : outlinePoints(shape, projection), closed)
  if (outline.length < 2) return null
  const world = projection.world
  const middle = shape.radii ? projection.screen(shape.points[0]!) : centroid(outline, closed)
  // Lengths between two screen points, measured as the ruler does (on the sphere in the Plano).
  const meters = (a: Position, b: Position) => ruler.length(world(a), world(b))
  const span = (a: Position, b: Position) => { const m = meters(a, b); return ruler.format?.(m) ?? formatLength(m, ruler.units) }
  const place = (p: Position) => ruler.place?.(world(p)) ?? ''
  const line = (...points: Position[]): Guide => ({ kind: 'line', points: points.map(world) })
  const cross = (p: Position): Guide => ({ kind: 'cross', point: world(p) })
  const centreRow = (p: Position, label = 'Centro'): DataRow => ({ key: 'centre', label, value: place(p), guides: [cross(p)] })
  const sections: DataSection[] = []
  const boxSection = (box: Box, centreOf: Position | null) => {
    const rows: DataRow[] = [{ key: 'box-width', label: 'Anchura', value: span(box.corners[0]!, box.corners[1]!), guides: [line(box.corners[0]!, box.corners[1]!)] },
      { key: 'box-height', label: 'Altura', value: span(box.corners[1]!, box.corners[2]!), guides: [line(box.corners[1]!, box.corners[2]!)] }]
    // Its centre only when it is not the figure's own.
    if (!centreOf || dist(centreOf, box.centre) > .5) rows.push({ key: 'box-centre', label: 'Centro', value: place(box.centre), guides: [cross(box.centre)] })
    rows.push({ key: 'box-diagonal', label: 'Diagonal', value: span(box.corners[0]!, box.corners[2]!), guides: [line(box.corners[0]!, box.corners[2]!)] })
    if (box.turned) rows.push({ key: 'box-turn', label: 'Orientación', value: formatAngle(axisAngle(box.axis)), guides: [line(box.corners[0]!, box.corners[1]!)] })
    sections.push({ title: 'Caja delimitadora', rows: rows.map(r => ({ ...r, guides: [{ kind: 'box', points: box.corners.map(world) }, ...r.guides ?? []] })) })
  }

  // Circles and ellipses.
  if (shape.radii) {
    const c = middle, scale = shapeScale(shape, projection), rx = shape.radii.x * scale, ry = shape.radii.y * scale, turnDeg = shape.rotation ?? 0
    const end = (dx: number, dy: number) => turn({ x: c.x + dx, y: c.y + dy }, c, turnDeg)
    if (near(rx, ry)) return { kind: 'circle', sections: [{ title: 'Círculo', rows: [centreRow(c),
      { key: 'radius', label: 'Radio', value: span(c, end(rx, 0)), guides: [line(c, end(rx, 0))] },
      { key: 'diameter', label: 'Diámetro', value: span(end(-rx, 0), end(rx, 0)), guides: [line(end(-rx, 0), end(rx, 0))] }] }] }
    const major = Math.max(rx, ry), minor = Math.min(rx, ry), majorAxis = rx >= ry ? [end(-rx, 0), end(rx, 0)] : [end(0, -ry), end(0, ry)]
    const minorAxis = rx >= ry ? [end(0, -ry), end(0, ry)] : [end(-rx, 0), end(rx, 0)]
    const direction = { x: majorAxis[1]!.x - majorAxis[0]!.x, y: majorAxis[1]!.y - majorAxis[0]!.y }
    const rows: DataRow[] = [centreRow(c),
      { key: 'major', label: 'Eje mayor', value: span(majorAxis[0]!, majorAxis[1]!), guides: [line(...majorAxis)] },
      { key: 'minor', label: 'Eje menor', value: span(minorAxis[0]!, minorAxis[1]!), guides: [line(...minorAxis)] },
      { key: 'eccentricity', label: 'Excentricidad', value: number(Math.sqrt(1 - (minor / major) ** 2)), guides: [line(...majorAxis), line(...minorAxis)] },
      { key: 'aspect', label: 'Relación', value: number(major / minor) + ' : 1', guides: [line(...majorAxis), line(...minorAxis)] }]
    if (Math.abs(axisAngle(direction)) > .05) rows.push({ key: 'turn', label: 'Orientación', value: formatAngle(axisAngle(direction)), guides: [line(...majorAxis)] })
    return { kind: 'ellipse', sections: [{ title: 'Elipse', rows }] }
  }

  const ring = closed ? [...outline, outline[0]!] : outline
  // Plano: the bearing of each side.
  const bearings: DataRow[] = ruler.bearing && shape.kind !== 'curve' ? [{ key: 'bearings', label: 'Rumbos',
    value: ring.slice(1).map((q, i) => formatBearing(ruler.bearing!(world(ring[i]!), world(q)), ruler.magnetic)).join(', ') }] : []

  // Curves: an arc of the Compás, a closed one on a circle (a circle), or any other.
  if (shape.kind === 'curve') {
    const arc = arcOf(outline)
    if (arc && !closed) {
      const a = outline[0]!, b = outline.at(-1)!, c = arc.centre
      return { kind: 'arc', sections: [{ title: 'Arco', rows: [centreRow(c),
        { key: 'radius', label: 'Radio', value: span(c, a), guides: [line(a, c, b)] },
        { key: 'sweep', label: 'Ángulo', value: formatAngle(Math.abs(arc.sweep) * 180 / Math.PI), guides: [line(a, c, b)] },
        { key: 'chord', label: 'Cuerda', value: span(a, b), guides: [line(a, b)] }] }] }
    }
    if (arc && closed) return { kind: 'circle', sections: [{ title: 'Círculo', rows: [centreRow(arc.centre),
      { key: 'radius', label: 'Radio', value: span(arc.centre, outline[0]!), guides: [line(arc.centre, outline[0]!)] },
      { key: 'diameter', label: 'Diámetro', value: span(outline[0]!, along(arc.centre, { x: arc.centre.x - outline[0]!.x, y: arc.centre.y - outline[0]!.y }, 1)), guides: [line(outline[0]!, along(arc.centre, { x: arc.centre.x - outline[0]!.x, y: arc.centre.y - outline[0]!.y }, 1))] }] }] }
  }

  const c = centroid(outline, closed), box = boundingBox(outline)
  // A straight piece (one side, or every point in line): its middle and its direction.
  if (box.height < .5) {
    const [a, b] = farthestPair(outline)
    sections.push({ title: 'Línea', rows: [...bearings, centreRow(mid(a, b)), { key: 'turn', label: 'Orientación', value: formatAngle(axisAngle(box.axis)), guides: [line(a, b)] }] })
    return { kind: 'line', sections }
  }
  const kind = closed && shape.kind !== 'curve' ? polygonKind(outline) : shape.kind === 'curve' ? 'curve' : 'line'
  const centroidRow = centreRow(c, 'Centroide')

  if (kind === 'triangle') {
    const sides = outline.map((p, i) => ({ a: p, b: outline[(i + 1) % 3]!, opposite: outline[(i + 2) % 3]! })).map(s => ({ ...s, d: dist(s.a, s.b) }))
    const base = sides.reduce((best, s) => s.d > best.d ? s : best), u = { x: (base.b.x - base.a.x) / base.d, y: (base.b.y - base.a.y) / base.d }
    const t = (base.opposite.x - base.a.x) * u.x + (base.opposite.y - base.a.y) * u.y, foot = along(base.a, u, t)
    const lengths = sides.map(s => meters(s.a, s.b)), equal = (i: number, j: number) => near(lengths[i]!, lengths[j]!)
    const bySides = equal(0, 1) && equal(1, 2) ? 'Equilátero' : equal(0, 1) || equal(1, 2) || equal(0, 2) ? 'Isósceles' : 'Escaleno'
    const largest = Math.max(...outline.map((p, i) => angleAt(outline[(i + 2) % 3]!, p, outline[(i + 1) % 3]!)))
    const byAngles = Math.abs(largest - 90) < .5 ? 'Rectángulo' : largest > 90 ? 'Obtusángulo' : 'Acutángulo'
    sections.push({ title: 'Triángulo', rows: [...bearings, centroidRow,
      { key: 'base', label: 'Base', value: span(base.a, base.b), guides: [line(base.a, base.b)] },
      { key: 'height', label: 'Altura', value: span(base.opposite, foot), guides: [line(base.opposite, foot), ...(t < 0 || t > base.d ? [line(t < 0 ? base.a : base.b, foot)] : [])] },
      { key: 'by-sides', label: 'Por lados', value: bySides },
      { key: 'by-angles', label: 'Por ángulos', value: byAngles }] })
    boxSection(box, c)
    return { kind, sections }
  }
  if (kind === 'square' || kind === 'rectangle') {
    // Its box is itself: no box section, its diagonal and turn here.
    const [p0, , p2] = outline, sideA = meters(outline[0]!, outline[1]!), sideB = meters(outline[1]!, outline[2]!)
    const rows: DataRow[] = [...bearings, centreRow(c), { key: 'diagonal', label: 'Diagonal', value: span(p0!, p2!), guides: [line(p0!, p2!)] }]
    if (kind === 'rectangle') rows.push({ key: 'aspect', label: 'Relación', value: number(Math.max(sideA, sideB) / Math.min(sideA, sideB)) + ' : 1' })
    if (box.turned) rows.push({ key: 'turn', label: 'Orientación', value: formatAngle(axisAngle(box.axis)), guides: [line(box.corners[0]!, box.corners[1]!)] })
    sections.push({ title: kind === 'square' ? 'Cuadrado' : 'Rectángulo', rows })
    return { kind, sections }
  }
  if (kind === 'regular') {
    // Its sides and inner angle are already in Tramos and Ángulos.
    const n = outline.length, sideMiddle = mid(outline[0]!, outline[1]!)
    sections.push({ title: 'Polígono regular (' + n + ')', rows: [...bearings, centreRow(c),
      { key: 'circumradius', label: 'Radio ext.', value: span(c, outline[0]!), guides: [line(c, outline[0]!)] },
      { key: 'apothem', label: 'Apotema', value: span(c, sideMiddle), guides: [line(c, sideMiddle)] },
      { key: 'central', label: 'Áng. central', value: formatAngle(360 / n), guides: [line(outline[0]!, c, outline[1]!)] }] })
    boxSection(box, c)
    return { kind, sections }
  }
  // Any other polygon, open line or curve.
  const [far0, far1] = farthestPair(outline)
  const rows: DataRow[] = [...bearings, centroidRow]
  if (!closed && outline.length > 2) rows.push({ key: 'ends', label: 'Extremos', value: span(outline[0]!, outline.at(-1)!), guides: [line(outline[0]!, outline.at(-1)!)] })
  rows.push({ key: 'diameter', label: 'Diámetro', value: span(far0, far1), guides: [line(far0, far1)] })
  sections.push({ title: kind === 'curve' ? 'Curva' : closed ? 'Polígono' : 'Línea', rows })
  boxSection(box, c)
  return { kind, sections }
}
