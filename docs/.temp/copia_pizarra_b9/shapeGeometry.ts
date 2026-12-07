import type { DrawingShape, DrawingObjects, Position } from '@/domain/document/types'

export interface Projection {
  screen: (p: Position) => Position
  world: (p: Position) => Position
  pixelsPerUnit: (at: Position) => number
}
export const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y)
export const offset = (p: Position, dx: number, dy: number) => ({ x: p.x + dx, y: p.y + dy })
/** Opacity of the old version of what is being moved, turned or edited: hidden (as .ghost in drawing.module.css). */
export const ghostOpacity = 0
export const midpoint = (a: Position, b: Position) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export const corners = (a: Position, b: Position) => [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]
export function squareEnd(start: Position, end: Position) {
  const side = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y))
  return offset(start, side * Math.sign(end.x - start.x || 1), side * Math.sign(end.y - start.y || 1))
}
export function shapeScale(shape: DrawingShape, projection: Projection) {
  return shape.unit === 'screen' ? 1 : projection.pixelsPerUnit(shape.points[0]!)
}
// Screen-pixel lines and strokes keep an anchor in the world (the centre of their box)
// and their points as pixel offsets, so they keep their size when zooming.
// rotation: clockwise turn on screen, in degrees, of the object's own axes (its selection frame turns with it).
export interface Placed { points: Position[]; anchor?: Position; rotation?: number }
/** The item with its own axes turned to deg (kept between 0 and 360; none when it is square to the screen). */
export function withRotation<T extends { rotation?: number }>(item: T, deg: number): T {
  const r = ((deg % 360) + 360) % 360, next = { ...item }
  if (Math.min(r, 360 - r) < 1e-6) delete next.rotation
  else next.rotation = r
  return next
}
export function screenPoints(item: Placed, projection: Projection) {
  if (!item.anchor) return item.points.map(projection.screen)
  const c = projection.screen(item.anchor)
  return item.points.map(o => offset(c, o.x, o.y))
}
export function anchorPoints(points: Position[], projection: Projection) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (const p of points) { left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y) }
  const c = { x: (left + right) / 2, y: (top + bottom) / 2 }
  return { anchor: projection.world(c), points: points.map(p => ({ x: p.x - c.x, y: p.y - c.y })) }
}
// Stores new screen points keeping the item in metres or in pixels.
export function placePoints<T extends Placed>(item: T, points: Position[], projection: Projection): T {
  return item.anchor ? { ...item, ...anchorPoints(points, projection) } : { ...item, points: points.map(projection.world) }
}
export function translated<T extends Placed>(item: T, delta: Position, projection: Projection): T {
  return placePoints(item, screenPoints(item, projection).map(p => offset(p, delta.x, delta.y)), projection)
}
// Changes between metres and screen pixels keeping the current visual size.
export function setAnchored<T extends Placed>(item: T, fixed: boolean, projection: Projection): T {
  if (Boolean(item.anchor) === fixed) return item
  const points = screenPoints(item, projection)
  if (fixed) return { ...item, ...anchorPoints(points, projection) }
  const next = { ...item, points: points.map(projection.world) }
  delete next.anchor
  return next
}
export const isFixed = (shape: DrawingShape) => shape.radii ? shape.unit === 'screen' : Boolean(shape.anchor)
export function withUnit(shape: DrawingShape, fixed: boolean, projection: Projection): DrawingShape {
  const unit = fixed ? 'screen' : 'world'
  if (!shape.radii) return { ...setAnchored(shape, fixed, projection), unit }
  if (shape.unit === unit) return shape
  const k = shapeScale(shape, projection) / (fixed ? 1 : projection.pixelsPerUnit(shape.points[0]!))
  return { ...shape, unit, radii: { x: shape.radii.x * k, y: shape.radii.y * k } }
}
export function handles(shape: DrawingShape, projection: Projection) {
  if (!shape.radii) return screenPoints(shape, projection)
  const c = projection.screen(shape.points[0]!), scale = shapeScale(shape, projection)
  const x = shape.radii.x * scale, y = shape.radii.y * scale
  return [offset(c, -x, 0), offset(c, x, 0), offset(c, 0, -y), offset(c, 0, y)].map(p => turn(p, c, shape.rotation ?? 0))
}
/** Turns p around c by deg degrees, clockwise on screen. */
export function turn(p: Position, c: Position, deg: number) {
  if (!deg) return p
  const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), dx = p.x - c.x, dy = p.y - c.y
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos }
}
/** Screen outline of an ellipse, turned with it. */
export function ellipseRing(shape: DrawingShape, projection: Projection, count = 48) {
  const c = projection.screen(shape.points[0]!), scale = shapeScale(shape, projection), rx = (shape.radii?.x ?? 0) * scale, ry = (shape.radii?.y ?? 0) * scale
  return Array.from({ length: count }, (_, i) => turn({ x: c.x + Math.cos(2 * Math.PI * i / count) * rx, y: c.y + Math.sin(2 * Math.PI * i / count) * ry }, c, shape.rotation ?? 0))
}
export function turned<T extends Placed>(item: T, c: Position, deg: number, projection: Projection): T {
  return withRotation(placePoints(item, screenPoints(item, projection).map(p => turn(p, c, deg)), projection), (item.rotation ?? 0) + deg)
}
// Free rotation around c: every figure keeps its turn, so its frame turns with it (a turned rectangle stays a rectangle).
export function turnedShape(shape: DrawingShape, c: Position, deg: number, projection: Projection): DrawingShape {
  if (!shape.radii) return squared(turned(shape, c, deg, projection), projection)
  return withRotation({ ...shape, points: [projection.world(turn(projection.screen(shape.points[0]!), c, deg))] }, (shape.rotation ?? 0) + deg)
}
/** Mirrors p across the horizontal (x) or vertical (y) axis through c. */
export const mirror = (p: Position, c: Position, axis: 'x' | 'y') => axis === 'x' ? { x: p.x, y: 2 * c.y - p.y } : { x: 2 * c.x - p.x, y: p.y }
// A mirrored object turns the other way.
export function flipped<T extends Placed>(item: T, c: Position, axis: 'x' | 'y', projection: Projection): T {
  return withRotation(placePoints(item, screenPoints(item, projection).map(p => mirror(p, c, axis)), projection), -(item.rotation ?? 0))
}
export function flippedShape(shape: DrawingShape, c: Position, axis: 'x' | 'y', projection: Projection): DrawingShape {
  if (!shape.radii) return flipped(shape, c, axis, projection)
  return withRotation({ ...shape, points: [projection.world(mirror(projection.screen(shape.points[0]!), c, axis))] }, -(shape.rotation ?? 0))
}
/** Centre on screen of the selection mark: the box of the figures, strokes and pin outlines, as the surfaces draw it. */
export function selectionCenter(shapes: DrawingShape[], strokes: Placed[], pins: Position[][], projection: Projection): Position | null {
  const points = [...shapes.flatMap(s => s.radii?.x !== s.radii?.y && s.rotation ? ellipseRing(s, projection, 24) : handles(s, projection)),
    ...strokes.flatMap(s => screenPoints(s, projection)), ...pins.flat()]
  if (!points.length) return null
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
}
/** Box of a selection frame, before it is turned around its centre. */
export interface Frame { left: number; top: number; right: number; bottom: number }
export function frameOf(points: Position[]): Frame {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (const p of points) { left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y) }
  return { left, top, right, bottom }
}
/** Stretches points from one frame to another; on a flat side (no width or no height) they keep that coordinate. */
export function refit(points: Position[], from: Frame, to: Frame) {
  const w = from.right - from.left, h = from.bottom - from.top
  return points.map(p => ({ x: w ? to.left + (p.x - from.left) * (to.right - to.left) / w : p.x, y: h ? to.top + (p.y - from.top) * (to.bottom - to.top) / h : p.y }))
}
const frameCenter = (f: Frame) => ({ x: (f.left + f.right) / 2, y: (f.top + f.bottom) / 2 })
/** Frame of points along axes turned by angle: the box before it is turned around its own centre. */
export function tiltedFrame(points: Position[], angle: number): Frame {
  if (!angle || !points.length) return frameOf(points)
  const o = points[0]!, box = frameOf(points.map(p => turn(p, o, -angle)))
  const c = turn(frameCenter(box), o, angle), hx = (box.right - box.left) / 2, hy = (box.bottom - box.top) / 2
  return { left: c.x - hx, top: c.y - hy, right: c.x + hx, bottom: c.y + hy }
}
/** Stretches points from one turned frame (as tiltedFrame gives it) to another along the same axes. */
export function refitTilted(points: Position[], angle: number, from: Frame, to: Frame) {
  const c = frameCenter(from)
  return refit(points.map(p => turn(p, c, -angle)), from, to).map(p => turn(p, c, angle))
}
/** Direction in degrees of the first side (or from the first to the last point of a stroke). */
export function direction(points: Position[], ends = false) {
  const a = points[0], b = ends ? points.at(-1) : points.find(q => a && (q.x !== a.x || q.y !== a.y))
  return a && b ? Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI : 0
}
/** Shift: the point keeps its distance along the nearest direction in steps of 15° from the screen axes. */
export function angleSnap(from: Position, p: Position, step = 15) {
  const a = Math.round(Math.atan2(p.y - from.y, p.x - from.x) * 180 / Math.PI / step) * step * Math.PI / 180
  const length = Math.max(0, (p.x - from.x) * Math.cos(a) + (p.y - from.y) * Math.sin(a))
  return { x: from.x + Math.cos(a) * length, y: from.y + Math.sin(a) * length }
}
/** Shift on a vertex between two others: a light pull, with no big jumps. The vertex lines up with a neighbour in x or y
 * when it is within a few pixels; otherwise the angle between its two sides is pulled to the nearest step of 15°
 * when it is within a few degrees, moving the vertex along the arc where that angle holds. */
export function cornerSnap(a: Position, b: Position, p: Position, step = 15, pull = 10, tolerance = 5) {
  for (const q of [a, b]) {
    const x = Math.abs(p.x - q.x) <= pull, y = Math.abs(p.y - q.y) <= pull
    if (x !== y) return x ? { x: q.x, y: p.y } : { x: p.x, y: q.y }
  }
  const u = Math.atan2(a.y - p.y, a.x - p.x), v = Math.atan2(b.y - p.y, b.x - p.x)
  const angle = Math.abs(((u - v) * 180 / Math.PI + 540) % 360 - 180), target = Math.round(angle / step) * step
  if (Math.abs(angle - target) > tolerance || target <= 0) return p
  const m = midpoint(a, b), chord = distance(a, b)
  let q: Position
  if (target >= 180) {
    // A straight angle: the vertex goes onto the line between its neighbours.
    const dx = b.x - a.x, dy = b.y - a.y, t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)
    q = offset(a, dx * t, dy * t)
  } else {
    // Points that see the chord ab under the same angle lie on a circle through a and b, on the vertex's side.
    const r = chord / (2 * Math.sin(target * Math.PI / 180)), normal = { x: -(b.y - a.y) / (chord || 1), y: (b.x - a.x) / (chord || 1) }
    const side = Math.sign((p.x - m.x) * normal.x + (p.y - m.y) * normal.y) || 1, shift = side * chord / (2 * Math.tan(target * Math.PI / 180))
    const c = offset(m, normal.x * shift, normal.y * shift), d = distance(p, c) || 1
    q = offset(c, (p.x - c.x) * r / d, (p.y - c.y) * r / d)
  }
  return distance(q, p) <= pull ? q : p
}
// A polygon with four sides on the screen axes is a rectangle again.
export function squared(shape: DrawingShape, projection: Projection): DrawingShape {
  if (shape.kind !== 'polygon' || shape.points.length !== 4 || (shape.rotation ?? 0) % 90) return shape
  const points = screenPoints(shape, projection)
  const flat = (a: Position, b: Position) => Math.abs(a.y - b.y) <= .5, upright = (a: Position, b: Position) => Math.abs(a.x - b.x) <= .5
  const sides = points.map((a, i) => [a, points[(i + 1) % 4]!] as const)
  const alternate = (even: typeof flat, odd: typeof flat) => sides.every(([a, b], i) => (i % 2 ? odd : even)(a, b))
  if (!alternate(flat, upright) && !alternate(upright, flat)) return shape
  const xs = points.map(q => q.x), ys = points.map(q => q.y)
  return placePoints({ ...shape, kind: 'rectangle' }, corners({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }), projection)
}
export function groupVisible(objects: DrawingObjects, id: string) {
  let member = false
  for (const group of objects.groups ?? []) if (group.members.includes(id)) {
    if (group.visible) return true
    member = true
  }
  return !member
}
export type ShapeMode = 'polyline' | 'circle' | 'label'


const shapeNames = { line: 'Polilínea', polygon: 'Polígono', rectangle: 'Rectángulo', ellipse: 'Circunferencia u óvalo' }
export function drawingMembers(objects: DrawingObjects & { strokes: { id: string; tool?: string }[] }) {
  return [...(objects.shapes ?? []).map((s, i) => ({ id: s.id, name: shapeNames[s.kind] + ' ' + (i + 1) })),
    ...objects.strokes.filter(s => s.tool !== 'eraser').map((s, i) => ({ id: s.id, name: 'Trazo ' + (i + 1) }))]
}
