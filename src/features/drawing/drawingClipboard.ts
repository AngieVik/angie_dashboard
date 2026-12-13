import type { DrawingLabel, DrawingShape, Position } from '@/domain/document/types'
import { placePoints, screenPoints, type Placed, type Projection } from './shapeGeometry'

/**
 * Ctrl+C / Ctrl+V / Ctrl+D of figures, strokes and the labels stuck to them, between Pizarra and Plano too. Geometry is kept
 * around the centre of what was copied: in metres for what is in metres (so it keeps its real size anywhere) and in screen px
 * for what is in px. Pins are not copied (each element has one).
 */
interface ClipShape { shape: DrawingShape; offsets: Position[]; fixed: boolean }
interface ClipStroke { id: string; color: string; width: number; strokeOpacity?: number; rotation?: number; offsets: Position[]; fixed: boolean }
interface ClipLabel { label: DrawingLabel; offset: Position }
export interface DrawingClip {
  surface: string
  /** Centre of what was copied, in the source surface's coordinates (a paste there goes beside it). */
  centre: Position
  shapes: ClipShape[]; strokes: ClipStroke[]; labels: ClipLabel[]
}

let clipboard: DrawingClip | null = null, pastes = 0
export const drawingClipboard = () => clipboard
export function setDrawingClipboard(clip: DrawingClip | null) { clipboard = clip; pastes = 0 }
/** How many times the clipboard was pasted since it was copied (each paste goes 10 px further). */
export function nextPaste() { return ++pastes }

function box(points: Position[]) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
}

/** What is copied of these objects (the strokes as the surface's geometry sees them, with their colour and width) and of
 * the labels stuck to them. */
export function copyObjects(surface: string, shapes: DrawingShape[], strokes: { id: string; ink: Placed; color: string; width: number; strokeOpacity?: number }[], labels: DrawingLabel[],
  projection: Projection): DrawingClip | null {
  const shapePoints = shapes.map(s => screenPoints(s, projection)), strokePoints = strokes.map(s => screenPoints(s.ink, projection))
  const all = [...shapePoints.flat(), ...strokePoints.flat()]
  if (!all.length) return null
  const c = box(all), centre = projection.world(c), metre = projection.pixelsPerUnit(centre)
  const around = (p: Position, fixed: boolean) => fixed ? { x: p.x - c.x, y: p.y - c.y } : { x: (p.x - c.x) / metre, y: (p.y - c.y) / metre }
  // A circle in px keeps its radius in px, but its centre is a point of the drawing: its offset goes in metres.
  const fixedShape = (s: DrawingShape) => Boolean(s.anchor)
  const ids = new Set([...shapes.map(s => s.id), ...strokes.map(s => s.id)])
  return {
    surface, centre,
    shapes: shapes.map((s, i) => ({ shape: s, fixed: fixedShape(s), offsets: shapePoints[i]!.map(p => around(p, fixedShape(s))) })),
    strokes: strokes.map((s, i) => ({ id: s.id, color: s.color, width: s.width, strokeOpacity: s.strokeOpacity, rotation: s.ink.rotation, fixed: Boolean(s.ink.anchor), offsets: strokePoints[i]!.map(p => around(p, Boolean(s.ink.anchor))) })),
    labels: labels.filter(l => l.owner && ids.has(l.owner)).map(l => ({ label: l, offset: around(projection.screen(l.point), false) })),
  }
}

/** New ids for every figure, stroke, label and unified point; points unified with something not copied are left on their own. */
export function pasteObjects(clip: DrawingClip, at: Position, projection: Projection) {
  const metre = projection.pixelsPerUnit(projection.world(at))
  const place = (o: Position, fixed: boolean) => fixed ? { x: at.x + o.x, y: at.y + o.y } : { x: at.x + o.x * metre, y: at.y + o.y * metre }
  const ids = new Map<string, string>()
  const fresh = (id: string) => { let next = ids.get(id); if (!next) { next = crypto.randomUUID(); ids.set(id, next) } return next }
  // Unified points, ring points, edge contacts and compound paths only stay together when more than one copied figure shares them.
  const count = new Map<string, number>()
  for (const { shape } of clip.shapes) for (const key of new Set([...shape.nodes ?? [], ...shape.ring ?? [], ...(shape.contacts ?? []).map(c => c.node)])) if (key) count.set(key, (count.get(key) ?? 0) + 1)
  const compounds = new Map<string, number>()
  for (const { shape } of clip.shapes) if (shape.compound) compounds.set(shape.compound, (compounds.get(shape.compound) ?? 0) + 1)
  const shared = (key: string | null | undefined) => key && (count.get(key) ?? 0) > 1 ? fresh(key) : null
  const shapes = clip.shapes.map(({ shape, offsets, fixed }) => {
    const template: DrawingShape = { ...shape, id: fresh(shape.id), ...(fixed ? { anchor: { x: 0, y: 0 } } : {}) }
    if (!fixed) delete template.anchor
    const next = placePoints(template, offsets.map(o => place(o, fixed)), projection)
    if (shape.nodes) { const nodes = shape.nodes.map(shared); if (nodes.some(Boolean)) next.nodes = nodes; else delete next.nodes }
    if (shape.ring) { const ring = shape.ring.map(shared).filter((k): k is string => !!k); if (ring.length) next.ring = ring; else delete next.ring }
    if (shape.contacts) { const contacts = shape.contacts.flatMap(c => { const node = shared(c.node); return node ? [{ node, angle: c.angle }] : [] }); if (contacts.length) next.contacts = contacts; else delete next.contacts }
    if (shape.compound) { if ((compounds.get(shape.compound) ?? 0) > 1) next.compound = fresh(shape.compound); else delete next.compound }
    return next
  })
  const strokes = clip.strokes.map(s => {
    const base: Placed = { points: [], ...(s.fixed ? { anchor: { x: 0, y: 0 } } : {}), ...(s.rotation ? { rotation: s.rotation } : {}) }
    return { id: fresh(s.id), color: s.color, width: s.width, strokeOpacity: s.strokeOpacity, ink: placePoints(base, s.offsets.map(o => place(o, s.fixed)), projection) }
  })
  const labels = clip.labels.flatMap(({ label, offset }) => {
    const owner = label.owner && ids.get(label.owner)
    return owner ? [{ ...label, id: crypto.randomUUID(), owner, point: projection.world(place(offset, false)) }] : []
  })
  return { shapes, strokes, labels }
}
