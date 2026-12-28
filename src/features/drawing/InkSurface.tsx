import { useEffect, useMemo, useRef, useState } from 'react'
import type { DrawingObjects, DrawingShape, Position } from '@/domain/document/types'
import type { InkPath, InkChanges, InkPiece } from './inkGeometry'
import { eraseInk, figureSides, sweptShapes, sweptSides } from './eraseInk'
import { areaShapes, boxPolygon, insidePolygon, isArea, outsideParts } from './areaErase'
import { imageOutline } from './imageFrame'
import { sweptOver, withoutSides, withoutVertices } from './vertexErase'
import { isAnchor, isOpen, moveAnchor, nearestOnCurve } from './curveGeometry'
import { anchorAt, anchorIndex, anchorsOf, usePoints, type PointStore } from './penPoints'
import { cutPartners, cutPoint, cutPolyline, cutShape, nearestOnPolyline } from './scissors'
import { distance, ellipseRing, groupVisible, outlinePoints, shapeScale, offset, direction, placePoints, refitTilted, screenPoints, tiltedFrame, translated, turned, type Frame, type Projection } from './shapeGeometry'
import { setGrabbing } from '@/components/iconCursors'
import { hovers } from '@/platform/touchInput'
import { RotateHandle, ScaleFrame, SelectionBox, type Turn } from './SelectionBox'
import { NodeDot, SnapRing } from './nodeMarks'
import { endTowards, looseEnds, type LooseEnd } from './junction'
import { withNodes } from './shapeLinks'
import { contactPoints, markPoints, nearestOnRing } from './shapeRing'
import { nodeKind, selectionStroke } from './nodeGeometry'
import styles from './drawing.module.css'

/** Conexión: the place near a client point (client px) where a click joins (`joins`) or separates, done when `apply`; null when there is none. */
export type UnplugAt = (client: Position, apply: boolean) => (Position & { joins: boolean }) | null

export function InkSurface({ mode, eraserWidth, projection, paths, objects, selected, select, selection, selectMany, preview, commit, clear, rotate, onGhost, unplug, pointStore, pins, removeSelection }: {
  mode: 'select' | 'eraser' | 'unplug'; eraserWidth: number; projection: Projection; paths: InkPath[]; objects: DrawingObjects; selected: string | null
  select: (id: string | null) => void; selection: string[]; selectMany: (ids: string[]) => void; preview: (changes: InkChanges) => void
  /** `gone`: labels, pins and images the Goma takes away in the same step. */
  commit: (changes: InkChanges, translation?: Position, gone?: string[]) => void; clear: () => void
  /** Turns the selected stroke around a screen point, in degrees clockwise. */
  rotate?: (center: Position, deg: number) => void
  /** Ids being moved or turned: the module shows their old version faded. */
  onGhost?: (ids: string[]) => void
  unplug?: UnplugAt
  /** Plumín's chosen points: the Goma keeps them (shown as in the Plumín) and a click on one of them takes them all away. */
  pointStore?: PointStore
  /** Outline of each shown pin on screen. */
  pins?: (projection: Projection) => { id: string; points: Position[] }[]
  /** Goma: takes away all that is chosen, as Supr. */
  removeSelection: () => void
}) {
  const node = useRef<HTMLDivElement>(null)
  const chosenPoints = usePoints(pointStore)
  // Selected whole, as it is marked (the red line along it): strokes in the selection, and figures with all their nodes chosen or none.
  const wholeSelection = () => new Set(selection.filter(id => {
    const shape = objects.shapes?.find(item => item.id === id)
    if (!shape) return true
    const mine = new Set(chosenPoints.filter(q => q.id === id).map(q => q.anchor))
    return !mine.size || mine.size >= anchorsOf(shape).anchors.length
  }))
  // The width selector sets the eraser diameter in screen pixels.
  const eraserRadius = Math.max(1, eraserWidth / 2)
  const gesture = useRef<{ id: number; start: Position; path: InkPath } | null>(null)
  // The eraser sweeps a circle: strokes lose what it passes over, figures go when it touches their line.
  const sweep = useRef<Sweep | null>(null)
  const [pointer, setPointer] = useState<Position | null>(null)
  // Goma por área (Angie, 24-12): dragging draws a free line that closes back to its start; Ctrl + drag, a box. On release what is
  // inside goes. A click still erases what is under the circle.
  const lasso = useRef<Lasso | null>(null)
  const [area, setArea] = useState<Position[] | null>(null)
  const nextPointer = useRef<Position | null>(null)
  // A stroke being moved or turned is drawn here in its new place; the module fades the old one.
  const [shift, setShift] = useState<Position | null>(null), [turning, setTurning] = useState<Turn | null>(null)
  // A stroke being resized from its frame, in its new size.
  const [scaled, setScaled] = useState<InkPath | null>(null)
  const moving = (shift || turning || scaled) && paths.find(path => path.id === selected), ghostKey = moving ? moving.id : ''
  useEffect(() => { onGhost?.(ghostKey ? [ghostKey] : []) }, [ghostKey, onGhost])
  function point(e: React.PointerEvent) {
    const el = node.current!, rect = el.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * el.clientWidth / rect.width, y: (e.clientY - rect.top) * el.clientHeight / rect.height }
  }
  useEffect(() => () => setGrabbing(false), [])
  // Goma with Mayús held: the objects it touches go whole, marked as the Plumín marks a whole object.
  const wholeKey = useRef(false), [wholeHeld, setWholeHeld] = useState(false)
  useEffect(() => {
    if (mode !== 'eraser') return
    const key = (e: KeyboardEvent) => { if (e.key === 'Shift') { wholeKey.current = e.type === 'keydown'; setWholeHeld(wholeKey.current) } }
    window.addEventListener('keydown', key); window.addEventListener('keyup', key)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); wholeKey.current = false; setWholeHeld(false) }
  }, [mode])
  function cancel() { setGrabbing(false); gesture.current = null; sweep.current = null; lasso.current = null; setArea(null); plugDrag.current = null; setShift(null); clear() }
  const lassoPolygon = (l: Lasso) => l.box ? boxPolygon(l.start, l.points.at(-1) ?? l.start) : l.points
  /** What an area takes (as a Goma gesture): the parts of strokes inside it, and from figures what the Goma takes (points, sides, circles; whole with Mayús). */
  function areaSweep(polygon: Position[], id: number, entire: boolean): Sweep {
    const hit = areaShapes(objects, polygon, projection, entire)
    const s: Sweep = { id, last: polygon[0]!, changed: new Set(), shapes: hit.wholes, vertices: hit.vertices, sides: hit.sides, pieces: new Map() }
    for (const path of paths) {
      const parts = outsideParts(screenPoints(path, projection), polygon)
      if (!parts) continue
      s.pieces.set(path.id, entire ? [] : parts.map((points, i) => ({ id: i === 0 ? path.id : crypto.randomUUID(), points })))
      s.changed.add(path.id)
    }
    return s
  }
  // Conexión: a press waits to see whether it is a click (join, separate, cross or cut) or a drag on a segment (that segment comes
  // away on its own, as a new line, and follows the pointer).
  const plugDrag = useRef<{ id: number; start: Position; client: Position; near: { shape: DrawingShape; side: number; at: Position } | null; ends: LooseEnd[]; end: LooseEnd | null; moved: boolean } | null>(null)
  // Where nodes lie apart on one place (a crossing just disconnected; Angie, 24-12): the line pointed at is marked in blue and a drag
  // takes the node of the line it goes along.
  const looseAt = (p: Position) => looseEnds(objects.shapes ?? [], p, 8, projection, shape => groupVisible(objects, shape.id))
  // That node in its new place (Mayús: off the nodes near it). An inner node takes both its lines along.
  function endMoved(end: LooseEnd, to: Position, free: boolean): InkChanges {
    const shape = objects.shapes!.find(item => item.id === end.id)!, points = screenPoints(shape, projection)
    let at = to, nearest = 8
    if (!free) for (const other of objects.shapes ?? []) if (groupVisible(objects, other.id)) screenPoints(other, projection).forEach((q, i) => {
      if (other.kind === 'curve' && !isAnchor(i) || other.id === end.id && i === end.index) return
      const d = distance(q, to)
      if (d <= nearest) { nearest = d; at = q }
    })
    const next = shape.kind === 'curve' ? moveAnchor(points, end.index, at) : points.map((q, i) => i === end.index ? at : q)
    return new Map([[shape.id, [{ id: shape.id, points: next, shape: placePoints({ ...shape, kind: shape.kind === 'rectangle' ? 'polygon' : shape.kind }, next, projection) }]]])
  }
  function segmentAt(p: Position) {
    for (const { shape } of cuttable?.shapes ?? []) {
      // A circumference: the arc between the points on it (where lines are joined, or points made on it) comes away.
      if (shape.radii) { if (nearestOnRing(shape, p, projection).d <= 8 + shape.width / 2 && circleArc(shape, p)) return { shape, side: -1, at: p }; continue }
      const side = sweptSides(shape, p, p, 8, projection)[0]
      if (side !== undefined) return { shape, side, at: p }
    }
    return null
  }
  // A circumference as a curve opened at one of its points (what was joined to it stays joined on its anchors), and the anchors of
  // the arc under `p` that run between two of its points. Null when nothing is joined to it or made on it.
  function circleArc(shape: DrawingShape, p: Position) {
    const all = objects.shapes ?? []
    const keep = [
      ...(shape.ring ?? []).flatMap(node => all.flatMap(s => s.id !== shape.id && s.nodes?.includes(node) ? [screenPoints(s, projection)[s.nodes.indexOf(node)]!] : [])),
      ...markPoints(shape, projection), ...contactPoints(shape, projection),
    ]
    if (!keep.length) return null
    const curve = cutShape(shape, keep[0]!, projection, () => crypto.randomUUID(), all)?.[0]
    if (!curve) return null
    const q = screenPoints(curve, projection), nodes = q.map((_, i) => curve.nodes?.[i] ?? null)
    // A line's point and a point made on the circumference on one place (a crossing) make two anchors a hair apart: one.
    for (let i = 3; i < q.length; i += 3) if (distance(q[i]!, q[i - 3]!) < 1) {
      const node = nodes[i - 3] ?? nodes[i]!
      q.splice(i - 2, 3); nodes.splice(i - 2, 3); nodes[i - 3] = node; i -= 3
    }
    // The curve starts and ends on the same point: the same node at both.
    nodes[q.length - 1] ??= nodes[0]!
    const near = nearestOnCurve(q, p)
    if (near.k < 0) return null
    const ends = q.flatMap((point, i) => i % 3 === 0 && (i === 0 || i === q.length - 1 || keep.some(k => distance(k, point) < .75)) ? [i] : [])
    const from = Math.max(...ends.filter(i => i <= 3 * near.k)), to = Math.min(...ends.filter(i => i >= 3 * near.k + 3))
    return { curve, q, nodes, from, to }
  }
  function detached({ shape, side, at }: { shape: DrawingShape; side: number; at: Position }, delta: Position): InkChanges {
    const piece = (part: DrawingShape) => ({ id: part.id, points: screenPoints(part, projection), shape: part })
    const loose = (kind: DrawingShape['kind'], base = shape) => {
      const part: DrawingShape = { ...base, id: crypto.randomUUID(), kind }
      for (const key of ['nodes', 'ring', 'marks', 'contacts', 'compound', 'fill', 'fillOpacity', 'arrows', 'marker'] as const) delete part[key]
      return part
    }
    const moved = (points: Position[]) => points.map(q => offset(q, delta.x, delta.y))
    if (shape.radii) {
      const arc = circleArc(shape, at)
      if (!arc) return new Map()
      const { curve, q, nodes, from, to } = arc
      const segment = placePoints(loose('curve', curve), moved(q.slice(from, to + 1)), projection)
      // The rest of the circumference: from the arc's end round to its start (nothing left when the arc was the whole of it).
      const rest = withNodes(placePoints(curve, [...q.slice(to), ...q.slice(1, from + 1)], projection), [...nodes.slice(to), ...nodes.slice(1, from + 1)])
      const changes: InkChanges = new Map([[shape.id, from === 0 && to === q.length - 1 ? [piece(segment)] : [piece(rest), piece(segment)]]])
      // A circle touching it by its edge keeps that point joined (as a point on itself).
      for (const item of cutPartners(shape, objects.shapes ?? [])) changes.set(item.id, [piece(item)])
      return changes
    }
    if (shape.kind === 'curve') {
      const q = screenPoints(shape, projection), n = q.length
      const segment = placePoints(loose('curve'), moved([0, 1, 2, 3].map(k => q[(3 * side + k) % n]!)), projection)
      return new Map([[shape.id, [...withoutSides(shape, [side]).map(piece), piece(segment)]]])
    }
    const ends = figureSides(shape, projection)[side]!, a = ends[0]!, b = ends.at(-1)!
    const segment = placePoints(loose('line'), moved([a, b]), projection)
    return new Map([[shape.id, [...withoutSides(shape, [side]).map(piece), piece(segment)]]])
  }
  function erase(to: Position, entire = wholeKey.current) {
    const s = sweep.current!, from = s.last
    s.last = to
    let touched = false
    for (const path of paths) {
      const pieces = s.pieces.get(path.id)
      if (!pieces?.length) continue
      let hit = false
      const next = pieces.flatMap(piece => {
        const parts = eraseInk(piece.points, from, to, eraserRadius + path.width / 2)
        if (!parts) return [piece]
        hit = true
        return parts.map((points, i) => ({ id: i === 0 ? piece.id : crypto.randomUUID(), points }))
      })
      if (hit) { s.pieces.set(path.id, next); s.changed.add(path.id); touched = true }
    }
    // A point it passes over goes (a line left with one point, or a circle's centre, takes its figure) and so does a side it
    // touches (the rest comes apart); a circle touched anywhere goes whole.
    for (const shape of objects.shapes ?? []) {
      if (entire || !groupVisible(objects, shape.id) || s.shapes.has(shape.id)) continue
      screenPoints(shape, projection).forEach((q, i) => {
        if (shape.kind === 'curve' && i % 3 !== 0) return
        if (!sweptOver(q, from, to, eraserRadius + Math.max(4, shape.width / 2))) return
        const set = s.vertices.get(shape.id) ?? new Set<number>()
        if (!set.has(i)) { set.add(i); s.vertices.set(shape.id, set); touched = true }
      })
    }
    for (const id of sweptShapes(objects, from, to, eraserRadius, projection)) {
      const shape = objects.shapes?.find(item => item.id === id)
      if (!shape || s.shapes.has(id) || s.vertices.has(id)) continue
      if (entire || shape.radii) { s.shapes.add(id); touched = true; continue }
      const set = s.sides.get(id) ?? new Set<number>(), before = set.size
      for (const side of sweptSides(shape, from, to, eraserRadius, projection)) set.add(side)
      if (set.size > before) { s.sides.set(id, set); touched = true }
    }
    if (touched) preview(changes())
  }
  function changes(): InkChanges {
    const s = sweep.current!
    const reduced = [...s.vertices].map(([id, indices]) => {
      const shape = objects.shapes?.find(item => item.id === id), next = shape && withoutVertices(shape, indices)
      return [id, next ? [{ id, points: [], shape: next }] : []] as const
    })
    const split = [...s.sides].filter(([id]) => !s.vertices.has(id) && !s.shapes.has(id)).map(([id, sides]) => {
      const shape = objects.shapes?.find(item => item.id === id)
      return [id, shape ? withoutSides(shape, sides).map(part => ({ id: part.id, points: screenPoints(part, projection), shape: part })) : []] as const
    })
    return new Map([...[...s.changed].map(id => [id, s.pieces.get(id)!] as const), ...[...s.shapes].map(id => [id, [] as InkPiece[]] as const), ...reduced, ...split])
  }
  // Conexión: the screen points and box of every stroke and figure, worked out once per change (not at each pointer move).
  const cuttable = useMemo(() => {
    if (mode !== 'unplug') return null
    const box = (points: Position[], pad: number) => points.reduce((b, q) => ({ left: Math.min(b.left, q.x - pad), right: Math.max(b.right, q.x + pad),
      top: Math.min(b.top, q.y - pad), bottom: Math.max(b.bottom, q.y + pad) }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity })
    return {
      paths: paths.map(path => { const points = screenPoints(path, projection); return { path, points, box: box(points, path.width / 2) } }),
      // A circle's box: its centre with its largest radius each way.
      shapes: (objects.shapes ?? []).filter(shape => groupVisible(objects, shape.id)).map(shape => {
        const points = screenPoints(shape, projection), c = points[0]
        return { shape, box: shape.radii && c ? box([c], Math.max(shape.radii.x, shape.radii.y) * shapeScale(shape, projection) + shape.width / 2) : box(points, shape.width / 2) }
      }),
    }
  }, [mode, paths, objects, projection])
  const inside = (b: { left: number; right: number; top: number; bottom: number }, p: Position, radius: number) =>
    p.x >= b.left - radius && p.x <= b.right + radius && p.y >= b.top - radius && p.y <= b.bottom + radius
  // Conexión: the stroke or figure whose line passes nearest to `p` (within 8 px, 16 by touch) and where it would be cut.
  function cutAt(p: Position, radius: number) {
    let best: { at: Position; d: number; cut: () => InkChanges | null } | null = null
    for (const { path, points, box } of cuttable?.paths ?? []) {
      if (!inside(box, p, radius)) continue
      const near = nearestOnPolyline(points, false, p), reach = radius + path.width / 2
      if (near.d <= reach && (!best || near.d < best.d)) best = { at: near.at, d: near.d, cut: () => {
        const parts = cutPolyline(points, p)
        return parts && new Map([[path.id, [{ id: path.id, points: parts[0] }, { id: crypto.randomUUID(), points: parts[1] }]]])
      } }
    }
    for (const { shape, box } of cuttable?.shapes ?? []) {
      if (!inside(box, p, radius)) continue
      const near = cutPoint(shape, p, projection), reach = radius + shape.width / 2
      if (near.d <= reach && (!best || near.d < best.d)) best = { at: near.at, d: near.d, cut: () => {
        const all = objects.shapes ?? [], parts = cutShape(shape, p, projection, undefined, all)
        if (!parts) return null
        const piece = (part: DrawingShape) => ({ id: part.id, points: screenPoints(part, projection), shape: part })
        const changes: InkChanges = new Map([[shape.id, parts.map(piece)]])
        for (const item of cutPartners(shape, all)) changes.set(item.id, [piece(item)])
        return changes
      } }
    }
    return best
  }
  function translate(path: InkPath, delta: Position): InkChanges {
    return new Map([[path.id, [{ id: path.id, points: screenPoints(path, projection).map(p => offset(p, delta.x, delta.y)) }]]])
  }
  // The stroke's frame turns with it.
  function stretch(path: InkPath, next: Frame) {
    const points = screenPoints(path, projection), angle = path.rotation ?? 0
    return refitTilted(points, angle, tiltedFrame(points, angle), next)
  }
  // The mark only shows where a click would cut (not on an end).
  // Goma hover: what it would take out under the pointer, marked as the Plumín marks its selection: the nodes it touches (else the
  // segments, with their nodes), a circle whole (also by its centre) and the strokes it touches. Locked objects are not in
  // `objects` or `paths`, so they never show.
  function eraseTargets(p: Position, entire = false) {
    const nodes: { shape: DrawingShape; index: number }[] = [], sides: { shape: DrawingShape; side: number }[] = [], wholes: DrawingShape[] = [], strokes: InkPath[] = []
    const done = new Set<string>()
    for (const shape of objects.shapes ?? []) {
      if (!groupVisible(objects, shape.id)) continue
      const hit = screenPoints(shape, projection).flatMap((q, index) => !(shape.kind === 'curve' && index % 3 !== 0) && sweptOver(q, p, p, eraserRadius + Math.max(4, shape.width / 2)) ? [index] : [])
      if (!hit.length) continue
      done.add(shape.id)
      if (entire || shape.radii) wholes.push(shape); else nodes.push(...hit.map(index => ({ shape, index })))
    }
    for (const id of sweptShapes(objects, p, p, eraserRadius, projection)) {
      const shape = objects.shapes?.find(item => item.id === id)
      if (!shape || done.has(id)) continue
      if (entire || shape.radii) { wholes.push(shape); continue }
      for (const side of sweptSides(shape, p, p, eraserRadius, projection)) sides.push({ shape, side })
    }
    for (const path of paths) if (eraseInk(screenPoints(path, projection), p, p, eraserRadius + path.width / 2)) strokes.push(path)
    return nodes.length || sides.length || wholes.length || strokes.length ? { nodes, sides, wholes, strokes } : null
  }
  const eraseHover = mode === 'eraser' && pointer ? eraseTargets(pointer, wholeHeld) : null
  // What is chosen: a node of the Plumín, a segment between two of them, or an object selected whole.
  const isChosenNode = (shape: DrawingShape, anchor: number | null) => anchor !== null && chosenPoints.some(q => q.id === shape.id && q.anchor === anchor)
  function sideEnds(shape: DrawingShape, side: number) { const count = anchorsOf(shape).anchors.length; return [side, (side + 1) % count] }
  function touchesChosen(t: NonNullable<ReturnType<typeof eraseTargets>>) {
    const whole = wholeSelection()
    return t.nodes.some(n => whole.has(n.shape.id) || isChosenNode(n.shape, anchorAt(n.shape, n.index)))
      || t.sides.some(n => whole.has(n.shape.id) || sideEnds(n.shape, n.side).every(k => isChosenNode(n.shape, k)))
      || t.wholes.some(shape => whole.has(shape.id)) || t.strokes.some(path => selection.includes(path.id))
  }
  // The labels, pins and images the Goma can take (Angie, 25-12), with their outline, topmost first; it takes them where there is no
  // line under it, or whole inside its area.
  function boxedObjects(): { id: string; points: Position[] }[] {
    const module = node.current!.closest('.board-module,.plan-module'), locked = new Set(objects.locked ?? [])
    const labels = [...module?.querySelectorAll<HTMLElement | SVGElement>('[data-drawing-label]') ?? []].flatMap(item => {
      const id = item.dataset.drawingLabel!, box = item.getBoundingClientRect()
      return objects.labels?.some(l => l.id === id) ? [{ id, points: boxPolygon(toLocal({ x: box.left, y: box.top }), toLocal({ x: box.right, y: box.bottom })) }] : []
    })
    return [...labels, ...(pins?.(projection) ?? []).toReversed(),
      ...(objects.images ?? []).filter(image => groupVisible(objects, image.id)).map(image => ({ id: image.id, points: imageOutline(image, projection) })).toReversed()]
      .filter(item => !locked.has(item.id))
  }
  const objectAt = (p: Position) => boxedObjects().find(item => insidePolygon(p, item.points)) ?? null
  // The one a click would take, marked in red; a line under the pointer goes first.
  const [boxHover, setBoxHover] = useState<Position[] | null>(null)
  // The hover drawn with the classes of the Plumín's selection (red nodes, red dashes between them, red line along a whole one).
  function hoverMarks(t: NonNullable<ReturnType<typeof eraseTargets>>) {
    const list = (points: Position[]) => points.map(q => q.x + ',' + q.y).join(' ')
    const dots: { at: Position; shape: DrawingShape; k: number }[] = t.nodes.map(n => ({ at: screenPoints(n.shape, projection)[n.index]!, shape: n.shape, k: anchorAt(n.shape, n.index) ?? 0 }))
    // A whole figure: the selection line along it and all its nodes chosen (a circle: only the line, as in the Plumín).
    for (const shape of t.wholes) if (!shape.radii) { const points = screenPoints(shape, projection); dots.push(...anchorsOf(shape).anchors.map((_, k) => ({ at: points[anchorIndex(shape, k)]!, shape, k }))) }
    const dashes = t.sides.map(({ shape, side }) => {
      const points = screenPoints(shape, projection)
      for (const k of sideEnds(shape, side)) dots.push({ at: points[anchorIndex(shape, k)]!, shape, k })
      return { points: figureSides(shape, projection)[side]!, width: shape.width }
    })
    return <g pointerEvents="none">
      {t.wholes.map(shape => shape.radii || !isOpen(shape)
        ? <polygon key={'whole-' + shape.id} className={styles.selectedLine} style={selectionStroke(shape.width)} points={list(shape.radii ? ellipseRing(shape, projection) : outlinePoints(shape, projection))} />
        : <polyline key={'whole-' + shape.id} className={styles.selectedLine} style={selectionStroke(shape.width)} points={list(outlinePoints(shape, projection))} />)}
      {t.strokes.map(path => <polyline key={'stroke-' + path.id} className={styles.selectedLine} style={selectionStroke(path.width)} points={list(screenPoints(path, projection))} />)}
      {dashes.map((side, i) => <polyline key={'side-' + i} className={styles.chosenSegment} style={selectionStroke(side.width)} points={list(side.points)} />)}
      {dots.map((q, i) => <NodeDot key={'node-' + i} at={q.at} width={q.shape.width} chosen kind={nodeKind(q.shape, q.k)} color={q.shape.color} />)}
    </g>
  }
  // Client px ↔ px of this surface.
  function toClient(p: Position) { const el = node.current!, rect = el.getBoundingClientRect(); return { x: rect.left + p.x * rect.width / el.clientWidth, y: rect.top + p.y * rect.height / el.clientHeight } }
  function toLocal(c: Position) { const el = node.current!, rect = el.getBoundingClientRect(); return { x: (c.x - rect.left) * el.clientWidth / rect.width, y: (c.y - rect.top) * el.clientHeight / rect.height } }
  // Conexión joins or separates the nodes under the pointer and, if there are none, cuts there.
  const cutting = mode === 'unplug'
  const unplugAt = mode === 'unplug' && pointer && unplug ? (c => c && { at: toLocal(c), joins: c.joins })(unplug(toClient(pointer), false)) : null
  const cutMark = unplugAt ?? (cutting && pointer ? (() => { const best = cutAt(pointer, 8); return best?.cut() ? { at: best.at, joins: false } : null })() : null)
  const pointedEnd = cutting && pointer ? endTowards(looseAt(pointer), pointer) : null
  return <div data-ink-surface data-tool={mode} ref={node} className={styles.ink} style={{ pointerEvents: mode === 'eraser' || cutting ? 'auto' : 'none', cursor: mode === 'eraser' ? 'var(--cursor-tool-eraser, none)' : cutting ? (cutMark ? `var(--cursor-tool-${cutMark.joins ? 'plug' : 'unplug'}, crosshair)` : 'var(--cursor-dot, crosshair)') : undefined }} tabIndex={-1}
    onKeyDown={e => { if (e.key === 'Escape' && (gesture.current || sweep.current || lasso.current)) cancel() }}
    // Goma, Desconectar: this layer lies on top, so the right click (or long press) goes to what is under it and opens its menu.
    onContextMenu={e => {
      const layer = node.current
      if (!layer || e.nativeEvent.target !== layer && !layer.contains(e.nativeEvent.target as Node)) return
      e.preventDefault(); cancel()
      // The figures' layer of the same surface (it may take no pointer itself while this tool is on).
      let scope = layer.parentElement
      while (scope && !scope.querySelector('svg[data-drawing-surface][data-tool]')) scope = scope.parentElement
      const under = scope?.querySelector('svg[data-drawing-surface][data-tool]')
      under?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: 2 }))
    }}
    onPointerLeave={() => { nextPointer.current = null; setPointer(null); setBoxHover(null) }}
    onPointerDown={e => {
      if (!e.isPrimary) { cancel(); return }
      if (e.button !== 0) return
      // Conexión away from nodes: a click cuts the stroke or figure under it.
      if (cutting) {
        e.preventDefault(); e.stopPropagation(); e.currentTarget.focus({ preventScroll: true })
        const start = point(e), client = { x: e.clientX, y: e.clientY }
        plugDrag.current = { id: e.pointerId, start, client, near: unplug?.(client, false) ? null : segmentAt(start), ends: looseAt(start), end: null, moved: false }
        e.currentTarget.setPointerCapture(e.pointerId); return
      }
      if (mode === 'eraser') {
        e.preventDefault(); e.stopPropagation(); e.currentTarget.focus({ preventScroll: true })
        const start = point(e), under = eraseTargets(start)
        // On what is chosen (without Mayús): all of it goes. Elsewhere the selection goes and the Goma takes what it touches.
        const object = under ? null : objectAt(start)
        if (!wholeKey.current && (under && touchesChosen(under) || object && selection.includes(object.id))) { removeSelection(); setBoxHover(null); return }
        if (selection.length || selected) { select(null); pointStore?.set([]) }
        lasso.current = { id: e.pointerId, start, points: [start], box: e.ctrlKey || e.metaKey }
        e.currentTarget.setPointerCapture(e.pointerId); setPointer(start); return
      }
      const id = (e.target as Element).closest('[data-ink]')?.getAttribute('data-ink')
      const path = paths.find(p => p.id === id)
      if (!path) return
      e.preventDefault(); e.stopPropagation(); e.currentTarget.focus({ preventScroll: true })
      // Mayús + click adds the stroke to the selection or takes it out.
      if (e.shiftKey) {
        selectMany(selection.includes(path.id) ? selection.filter(id => id !== path.id) : [...selection, path.id]); return
      }
      // Pressing the stroke selects it and dragging it moves it.
      const start = point(e)
      gesture.current = { id: e.pointerId, start, path }; setGrabbing(true); e.currentTarget.setPointerCapture(e.pointerId)
      select(path.id)
    }} onPointerMove={e => {
      // The Conexión mark follows the pointer once per frame.
      const drag = plugDrag.current
      if (drag?.id === e.pointerId) {
        const p = point(e), delta = { x: p.x - drag.start.x, y: p.y - drag.start.y }
        if (drag.ends.length && !drag.moved && distance(drag.start, p) > 4) { drag.moved = true; drag.end = endTowards(drag.ends, p, drag.start) }
        if (drag.end) { setPointer(null); preview(endMoved(drag.end, p, e.shiftKey)); return }
        if (drag.near && (drag.moved || distance(drag.start, p) > 4)) { drag.moved = true; setPointer(null); preview(detached(drag.near, delta)); return }
      }
      if (cutting) {
        if (!hovers(e)) return
        const p = point(e), first = !nextPointer.current
        nextPointer.current = p
        if (first) requestAnimationFrame(() => { setPointer(nextPointer.current); nextPointer.current = null })
        return
      }
      if (mode === 'eraser') {
        const p = point(e)
        setPointer(p); setBoxHover(lasso.current || eraseTargets(p) ? null : objectAt(p)?.points ?? null)
        const l = lasso.current
        if (l?.id === e.pointerId) {
          e.stopPropagation()
          if (l.box) l.points = [l.start, p]
          else if (distance(l.points.at(-1)!, p) >= 2) l.points.push(p)
          setArea(lassoPolygon(l))
        }
        return
      }
      const g = gesture.current
      if (!g || g.id !== e.pointerId) return
      e.stopPropagation()
      const p = point(e)
      if (distance(g.start, p) >= 3) setShift({ x: p.x - g.start.x, y: p.y - g.start.y })
    }} onPointerUp={e => {
      const drag = plugDrag.current
      if (drag?.id === e.pointerId) {
        e.stopPropagation(); plugDrag.current = null
        const p = point(e)
        if (drag.end) { commit(endMoved(drag.end, p, e.shiftKey)); setPointer(null); return }
        if (drag.moved && drag.near) { commit(detached(drag.near, { x: p.x - drag.start.x, y: p.y - drag.start.y })); setPointer(null); return }
        // A click: what is at the point joins, comes apart or gets a node; else the segment or stroke is cut there.
        if (unplug?.(drag.client, true)) { setPointer(null); return }
        const done = cutAt(drag.start, 8)?.cut()
        if (done) { commit(done); setPointer(null) }
        return
      }
      const l = lasso.current
      if (l?.id === e.pointerId) {
        e.stopPropagation()
        if (l.box) l.points = [l.start, point(e)]
        const polygon = lassoPolygon(l)
        let done: InkChanges, gone: string[] = []
        if (isArea(polygon)) { sweep.current = areaSweep(polygon, e.pointerId, wholeKey.current); done = changes()
          gone = boxedObjects().filter(item => item.points.every(q => insidePolygon(q, polygon))).map(item => item.id) }
        else {
          // A click (or a short line): what the circle touches there, as before.
          sweep.current = { id: e.pointerId, last: l.start, changed: new Set(), shapes: new Set(), vertices: new Map(), sides: new Map(),
            pieces: new Map(paths.map(path => [path.id, [{ id: path.id, points: screenPoints(path, projection) }]])) }
          erase(l.start); done = changes()
          const object = done.size ? null : objectAt(l.start)
          if (object) gone = [object.id]
        }
        setBoxHover(null)
        if (done.size || gone.length) { commit(done, undefined, gone); if (selected && done.get(selected)?.length === 0) select(null) }
        cancel(); return
      }
      const s = sweep.current
      if (s?.id === e.pointerId) {
        e.stopPropagation()
        const done = changes()
        if (done.size) { commit(done); if (selected && done.get(selected)?.length === 0) select(null) }
        cancel(); return
      }
      const g = gesture.current
      if (!g || g.id !== e.pointerId) return
      e.stopPropagation()
      const p = point(e)
      if (distance(g.start, p) >= 3) {
        const delta = { x: p.x - g.start.x, y: p.y - g.start.y }
        commit(translate(g.path, delta), delta)
      }
      cancel()
    }} onLostPointerCapture={() => { if (gesture.current || sweep.current || lasso.current) cancel() }} onPointerCancel={cancel}>
    {mode === 'eraser' ? pointer && <svg width="100%" height="100%" className={styles.inkPaths} aria-hidden="true">
      {/* Hover: what the Goma would take there, marked exactly as the Plumín marks its selection. */}
      {!area && eraseHover && hoverMarks(eraseHover)}
      {!area && !eraseHover && boxHover && <polygon className={styles.selectedLine} style={selectionStroke(1)} points={boxHover.map(q => q.x + ',' + q.y).join(' ')} />}
      {area && area.length > 1 && <polygon points={area.map(q => q.x + ',' + q.y).join(' ')} fill="var(--color-accent)" fillOpacity={0.12}
        stroke="var(--color-accent)" strokeDasharray="4 3" />}
      <circle cx={pointer.x} cy={pointer.y} r={eraserRadius} fill="var(--color-accent)" fillOpacity={0.18} stroke="var(--color-accent)" />
    </svg> : cutting ? cutMark && <svg width="100%" height="100%" className={styles.inkPaths} aria-hidden="true">
      {/* Where Conexión would act, marked like a magnet point, and the line whose loose node a drag would take. */}
      {pointedEnd && <polyline className={styles.endGuide} points={pointedEnd.path.map(q => q.x + ',' + q.y).join(' ')} />}
      <SnapRing at={cutMark.at} />
    </svg> :
      <svg width="100%" height="100%" className={styles.inkPaths}>{paths.map(path => {
        const pts = screenPoints(path, projection), first = pts[0]
        if (!first) return null
        const dot = pts.every(p => p.x === first.x && p.y === first.y)
        if (dot) return <g key={path.id} data-ink={path.id}><circle cx={first.x} cy={first.y} r={Math.max(4, path.width / 2)} fill="transparent" pointerEvents="all" />
          {selected === path.id && <SelectionBox points={pts} padding={path.width / 2 + 4} />}</g>
        const points = pts.map(p => p.x + ',' + p.y).join(' ')
        return <g key={path.id} data-ink={path.id}><polyline points={points} fill="none" stroke="transparent" strokeWidth={Math.max(path.width, 8)} pointerEvents="stroke" />
          {selected === path.id && <>{!turning && <ScaleFrame frame={tiltedFrame(scaled ? screenPoints(scaled, projection) : pts, path.rotation ?? 0)} angle={path.rotation ?? 0}
              padding={path.width / 2 + 4} shiftCorner="ratio"
              onScale={next => setScaled(next && placePoints(path, stretch(path, next), projection))}
              onCommit={next => commit(new Map([[path.id, [{ id: path.id, points: stretch(path, next) }]]]))} />}
            {rotate && !shift && !scaled && <RotateHandle points={frameCorners(tiltedFrame(pts, path.rotation ?? 0))} tilt={path.rotation ?? 0} padding={path.width / 2 + 4}
              base={direction(pts, true)} onTurn={setTurning} onRotate={rotate} />}</>}</g>
      })}
      {moving && shift && <InkPreview path={translated(moving, shift, projection)} projection={projection} />}
      {moving && scaled && <InkPreview path={scaled} projection={projection} />}
      {moving && turning && <InkPreview path={turned(moving, turning.center, turning.angle, projection)} projection={projection} />}</svg>}
  </div>
}

/** What the Goma takes in one gesture: pieces of strokes and, of figures, whole ones, points and sides. */
interface Lasso { id: number; start: Position; points: Position[]; box: boolean }
interface Sweep { id: number; last: Position; pieces: Map<string, InkPiece[]>; changed: Set<string>; shapes: Set<string>; vertices: Map<string, Set<number>>; sides: Map<string, Set<number>> }
const frameCorners = (f: Frame) => [{ x: f.left, y: f.top }, { x: f.right, y: f.bottom }]

// A stroke drawn in its new place while it moves or turns, with its own colour and width in screen pixels.
export function InkPreview({ path, projection }: { path: InkPath; projection: Projection }) {
  const pts = screenPoints(path, projection), first = pts[0]
  if (!first) return null
  if (pts.every(p => p.x === first.x && p.y === first.y)) return <circle cx={first.x} cy={first.y} r={path.width / 2} fill={path.color} pointerEvents="none" />
  return <polyline points={pts.map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke={path.color} strokeWidth={path.width}
    strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
}
