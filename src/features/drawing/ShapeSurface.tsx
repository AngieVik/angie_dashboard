import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { setGrabbing } from '@/components/iconCursors'
import type { CSSProperties, PointerEvent, SVGAttributes } from 'react'
import { SquareDashedMousePointer, SquareDashedX, SquareDashedPlus, Radius, Diameter, Crosshair, Undo2, X, Save } from 'lucide-react'
import type { DrawingLabel, DrawingObjects, DrawingShape, Position } from '@/domain/document/types'
import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import { anchorPoints, withUnit, corners, distance, groupVisible, handles, midpoint, offset, placePoints, screenPoints, shapeScale, squareEnd, turn, ellipseRing, angleSnap, cornerSnap, direction, squared, translated, turned, turnedShape, tiltedFrame, refitTilted, type Frame, type Projection } from './shapeGeometry'
import { RotateHandle, ScaleFrame, SelectionBox, type Turn } from './SelectionBox'
import { InkPreview } from './InkSurface'
import type { InkPath } from './inkGeometry'
import { eraserBox, rectangleHits } from './rectangleErase'
import { keepTouching, touchedOwner, type Box } from './labelPlacement'
import { formatBearing, formatLength, type Ruler } from './measure'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { combine, connected, link, linkable, separate, nodeOf, sliceNodes, spliceNodes, syncLinks, unlinkNode, unlinkPoint, withNodes } from './shapeLinks'
import styles from './drawing.module.css'

export interface ShapeSurfaceProps {
  mode: string; color: string; width: number; fixed: boolean; suspended?: boolean
  objects: DrawingObjects; projection: Projection; native?: boolean
  selected: string | null; select: (id: string | null) => void
  selection: string[]; selectMany: (ids: string[]) => void; ink?: InkPath[]
  /** Moves every selected figure and stroke by a screen offset. */
  moveSelection?: (delta: Position) => void
  /** Turns the selection around a screen point, in degrees clockwise. */
  rotateSelection?: (center: Position, deg: number) => void
  /** Ids being moved, turned or edited: the module shows their old version faded. */
  onGhost?: (ids: string[]) => void
  /** Outline on screen of each pin shown on the surface: the selection rectangle takes them and the group mark includes the selected ones. */
  pins?: (projection: Projection) => { id: string; at: Position; points: Position[] }[]
  /** While the group moves or turns, where each selected pin goes in the world (null when it ends). */
  previewPins?: (moving: Map<string, Position> | null) => void
  change: (patch: DrawingObjects) => boolean
  /** Receives the clicked point in the world and on screen. */
  pick?: (point: Position, screen: Position) => void
  /** A label was just created: the module shows its options. */
  onLabel?: (id: string) => void
  ownerVisible?: (id: string) => boolean
  anchorAt?: (point: Position) => string | undefined
  warn: (message: string) => void
  /** Regla: how lengths (and, in the Plano, bearings) are measured. */
  ruler?: Ruler
  /** «Cable» button: a dragged point joins the point or line it is dropped on (also while Ctrl is held). */
  connect?: boolean
  /** Context menu: flips the selection (x: upside down, y: left to right) and deletes it. */
  flip?: (axis: 'x' | 'y') => void
  remove?: () => void
}
type Drag = { id: number; start: Position; started: number; tolerance: number; initial?: DrawingShape; handle?: number; still?: boolean; locked?: Position; horizontal?: boolean
  /** With the cable (or Ctrl), the grabbed point was taken out of its unified point. */
  detach?: boolean }
/** Where a dragged point joins: a point of a figure, or a side (a new vertex there, like a T). */
type LinkTarget = { id: string; index: number; at: Position; side: boolean }
/** While drawing: a new point joined to a point of the line being drawn (its index there). */
type VertexLink = LinkTarget | { self: number; at: Position }
const holdTime = 500
const hitRadius = 8
const touchHitRadius = 16
const touchDragThreshold = 10
// Where a press on the selection tool is not on empty space.
const occupied = '[data-shape],[data-ink],[data-rotate],[data-resize],[data-handle],.board-pin,.quick-note,.plan-pin,[data-drawing-image],[data-image-action],' +
  '[data-drawing-label],.board-image-editor,.leaflet-control,.map-marker,.map-poi,.map-selection-pin,button,input,textarea,select,a,form,[role="slider"]'
const ShapeGraphic = memo(function ShapeGraphic({ shape: s, projection, show, hit, ghost = false }: {
  shape: DrawingShape; projection: Projection; show: boolean; hit: boolean; ghost?: boolean
}) {
  const points = screenPoints(s, projection), c = points[0]!, scale = shapeScale(s, projection)
  const list = points.map(q => q.x + ',' + q.y).join(' ')
  const path = (props: SVGAttributes<SVGElement>) => {
    if (s.radii) return <ellipse {...props} cx={c.x} cy={c.y} rx={s.radii.x * scale} ry={s.radii.y * scale} transform={s.rotation ? `rotate(${s.rotation} ${c.x} ${c.y})` : undefined} />
    return s.kind === 'line' ? <polyline {...props} points={list} /> : <polygon {...props} points={list} />
  }
  return <g data-shape={s.id} className={ghost ? styles.ghost : undefined} style={{ '--shape-hit-width': s.width + 'px' } as CSSProperties}>
    {show && path({ fill: 'none', stroke: s.color, strokeWidth: Math.max(.5, s.width), pointerEvents: 'none' })}
    {hit && path({ className: styles.shapeHit, fill: 'transparent', stroke: 'transparent', strokeWidth: Math.max(hitRadius, s.width),
      pointerEvents: 'stroke' })}
  </g>
})

const pointsFigure = (s: DrawingShape) => s.kind === 'line' || s.kind === 'polygon'

function LabelText({ label: l, at, selected, ghost = false, ...props }: { label: DrawingLabel; at: Position; selected: boolean; ghost?: boolean } & SVGAttributes<SVGTextElement> & { 'data-drawing-label'?: string }) {
  const filter = 'label-background-' + l.id + (ghost ? '-ghost' : '')
  return <>{l.background && <filter id={filter} x="-0.1" y="-0.15" width="1.2" height="1.3">
    <feFlood floodColor={l.background} /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>}
    <text {...props} x={at.x} y={at.y} className={styles.label} data-selected={selected} data-background={l.background ? '' : undefined}
      filter={l.background ? `url(#${filter})` : undefined} style={{ fill: l.color, fontSize: l.size && l.size + 'px' }}>{l.text}</text></>
}

export function ShapeSurface({ mode: tool, suspended = false, color, width, fixed, objects, projection, native, selected, select, selection, selectMany, ink = [], moveSelection, rotateSelection, onGhost, pins, previewPins, change, pick, onLabel, anchorAt, ownerVisible, warn, ruler, connect = false, flip, remove }: ShapeSurfaceProps) {
  const root = useRef<SVGSVGElement>(null)
  const [vertices, setVertices] = useState<Position[]>([])
  const [touchInput, setTouchInput] = useState(false)
  const [hover, setHover] = useState<Position | null>(null)
  // Magnet: the vertex a dragged point is pulled to, shown with a ring.
  const [snap, setSnap] = useState<Position | null>(null)
  const [preview, setPreview] = useState<DrawingShape | null>(null)
  // While drawing a line: whether the cable or Ctrl joins the new points, and where each one was joined (by vertex).
  const [ctrlHeld, setCtrlHeld] = useState(false)
  const drawLinking = connect || ctrlHeld
  const [vertexLinks, setVertexLinks] = useState<(VertexLink | null)[]>([])
  // Right click on a figure (not while drawing): Combinar, Separar, Voltear and Eliminar for the selection.
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; ids: string[] } | null>(null)
  const lastPoint = useRef<Position | null>(null)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => { clearTimeout(holdTimer.current); setGrabbing(false) }, [])
  const drag = useRef<Drag | null>(null)
  const lastTap = useRef<{ time: number; id: string; p: Position; handle?: number } | null>(null)
  // An open figure being continued from one of its ends works like a polyline in progress.
  const [continuing, setContinuing] = useState<DrawingShape | null>(null)
  const mode = continuing ? 'polyline' : tool
  const { screen, world } = projection
  const shapes = objects.shapes ?? [], labels = objects.labels ?? []
  // Regla: points in the world, chained; done once the last point is clicked again (or Enter). It is not saved unless asked.
  const measuring = mode === 'measure' && Boolean(ruler)
  const [measure, setMeasure] = useState<{ points: Position[]; done: boolean }>({ points: [], done: false })
  const creating = mode === 'polyline' || mode === 'circle' || mode === 'label' || measuring || Boolean(pick)
  const editing = mode === 'select'
  const pointTool = mode === 'polyline' || mode === 'circle'
  const hasPointDraft = pointTool && vertices.length > 0
  const selectedShape = shapes.find(s => s.id === selected && groupVisible(objects, s.id))
  // A polyline or circle just drawn stays editable until the first click outside it.
  const held = pointTool && !vertices.length && Boolean(selectedShape)
  const shapeEditing = editing || held
  // With the Polilínea tool (no line in progress) a click on a line or polygon selects it and shows its points to edit
  // them; the Selector shows its frame instead. What was already selected when the tool changed keeps its frame.
  const pointsMode = mode === 'polyline' && !vertices.length
  const [frameKept, setFrameKept] = useState(() => pointTool ? selected : null)
  if (frameKept && selected !== frameKept) setFrameKept(null)
  const grab = shapeEditing || pointsMode
  const [marquee, setMarquee] = useState<ReturnType<typeof eraserBox> | null>(null)
  const groupDrag = useRef<{ id: number; start: Position } | null>(null)
  const [groupShift, setGroupShift] = useState<Position | null>(null)
  const [turning, setTurning] = useState<Turn | null>(null)
  const pinOutlines = pins?.(projection) ?? []
  const latest = useRef({ objects, ink, projection, selection, select, selectMany, change, anchorAt, pinOutlines })
  useLayoutEffect(() => { latest.current = { objects, ink, projection, selection, select, selectMany, change, anchorAt, pinOutlines } })
  const [labelDrag, setLabelDrag] = useState<{ label: DrawingLabel; at: Position; ring: Position | null } | null>(null)
  // With the selection tool, dragging on empty space draws a box that selects what its edge
  // or inside touches by the line; Ctrl adds to the selection. A click on empty space deselects.
  useEffect(() => {
    const area = root.current?.parentElement
    if (!editing || suspended || !area) return
    let box: { id: number; start: Position; additive: boolean; moved: boolean } | null = null
    function point(e: globalThis.PointerEvent) { return coords(e) }
    function down(e: globalThis.PointerEvent) {
      const target = e.target as Element
      if (!e.isPrimary || e.button !== 0 || target.closest(occupied) || root.current!.contains(target)) return
      e.preventDefault(); e.stopPropagation(); root.current!.focus({ preventScroll: true })
      box = { id: e.pointerId, start: point(e), additive: e.ctrlKey || e.metaKey, moved: false }
      window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', stop, true)
    }
    function move(e: globalThis.PointerEvent) {
      if (!box || e.pointerId !== box.id) return
      const p = point(e)
      if (!box.moved && distance(box.start, p) <= 4) return
      box.moved = true; setMarquee(eraserBox(box.start, p))
    }
    function up(e: globalThis.PointerEvent) {
      if (!box || e.pointerId !== box.id) return
      const current = box, { objects, ink, projection, selection, select, selectMany, pinOutlines } = latest.current
      stop()
      if (current.moved) {
        // Pins enter when their box touches the rectangle.
        const area = eraserBox(current.start, point(e))
        const ids = [...rectangleHits(area, ink, objects, projection), ...pinOutlines.filter(({ points }) => points.some(p => p.x >= area.left) && points.some(p => p.x <= area.right)
          && points.some(p => p.y >= area.top) && points.some(p => p.y <= area.bottom)).map(pin => pin.id)]
        // A figure joined to others by unified points enters whole.
        const whole = ids.flatMap(id => [...connected(objects.shapes ?? [], id)])
        selectMany(current.additive ? [...selection, ...whole] : whole)
        // The map would take the closing click as a click on empty space.
        window.addEventListener('click', swallow, true)
        setTimeout(() => window.removeEventListener('click', swallow, true))
      } else if (!current.additive) select(null)
    }
    function swallow(e: MouseEvent) { e.stopPropagation() }
    function stop() {
      box = null; setMarquee(null)
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', stop, true)
    }
    area.addEventListener('pointerdown', down, true)
    return () => { area.removeEventListener('pointerdown', down, true); stop() }
  }, [editing, suspended])
  // With the selection tool a label is dragged. A loose label sticks to the figure or stroke its box touches
  // when dropped (or to a pin under it). A stuck label moves around its owner but keeps touching it;
  // only «Soltar de la figura» frees it.
  useEffect(() => {
    const area = root.current?.parentElement
    if (!editing || suspended || !area) return
    let drag: { id: number; label: DrawingLabel; start: Position; node: HTMLElement | SVGElement; moved: boolean; box: Box } | null = null
    // Where the label goes for this pointer position, and what it sticks to.
    function place(current: NonNullable<typeof drag>, p: Position) {
      const { objects, ink, projection, anchorAt } = latest.current
      let at = offset(projection.screen(current.label.point), p.x - current.start.x, p.y - current.start.y)
      const box = (a: Position) => ({ left: a.x + current.box.left, right: a.x + current.box.right, top: a.y + current.box.top, bottom: a.y + current.box.bottom })
      const owner = current.label.owner
      if (owner) {
        const kept = keepTouching(owner, box(at), objects, ink, projection)
        if (kept) at = offset(at, kept.shift.x, kept.shift.y)
        return { at, owner, ring: kept?.point ?? null }
      }
      const touched = touchedOwner(box(at), objects, ink, projection), b = box(at)
      return { at, owner: touched?.id ?? anchorAt?.(projection.world({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 })), ring: touched?.point ?? null }
    }
    function down(e: globalThis.PointerEvent) {
      // On the Plano the figures' layer lies above the labels, so look under the pointer.
      const node = document.elementsFromPoint(e.clientX, e.clientY).map(el => el.closest<HTMLElement | SVGElement>('[data-drawing-label]')).find(Boolean)
      const label = node && latest.current.objects.labels?.find(l => l.id === node.dataset.drawingLabel)
      if (!e.isPrimary || e.button !== 0 || !node || !label) return
      e.preventDefault(); e.stopPropagation(); root.current!.focus({ preventScroll: true })
      latest.current.select(label.id); setGrabbing(true)
      // The label's box, relative to its point.
      const rect = node.getBoundingClientRect(), a = latest.current.projection.screen(label.point)
      const corner = coords({ clientX: rect.left, clientY: rect.top }), end = coords({ clientX: rect.right, clientY: rect.bottom })
      drag = { id: e.pointerId, label, start: coords(e), node, moved: false,
        box: { left: corner.x - a.x, top: corner.y - a.y, right: end.x - a.x, bottom: end.y - a.y } }
      window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', stop, true)
    }
    function move(e: globalThis.PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return
      const p = coords(e)
      if (!drag.moved && distance(drag.start, p) <= 4) return
      drag.moved = true; drag.node.style.opacity = '0'
      const { at, ring } = place(drag, p)
      setLabelDrag({ label: drag.label, at, ring })
    }
    function up(e: globalThis.PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return
      const current = drag, p = coords(e)
      stop()
      if (!current.moved) return
      const { objects, projection, change } = latest.current, { at, owner } = place(current, p)
      const point = projection.world(at)
      change({ labels: objects.labels?.map(l => l.id === current.label.id ? { ...l, point, owner } : l) })
      // The map would take the closing click as a click on empty space.
      window.addEventListener('click', swallow, true)
      setTimeout(() => window.removeEventListener('click', swallow, true))
    }
    function swallow(e: MouseEvent) { e.stopPropagation() }
    function stop() {
      if (drag) { drag.node.style.opacity = ''; setGrabbing(false) }
      drag = null; setLabelDrag(null)
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', stop, true)
    }
    area.addEventListener('pointerdown', down, true)
    return () => { area.removeEventListener('pointerdown', down, true); stop() }
  }, [editing, suspended])
  function coords(e: { clientX: number; clientY: number }): Position {
    const node = root.current!, rect = node.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * node.clientWidth / rect.width, y: (e.clientY - rect.top) * node.clientHeight / rect.height }
  }
  function cancel() { setGrabbing(false); drag.current = null; setVertices([]); setMeasure({ points: [], done: false }); setHover(null); setPreview(null); setContinuing(null); setSnap(null); setVertexLinks([]) }
  // Points in screen pixels; in «px» lines and polygons keep an anchor and pixel offsets.
  function shape(kind: DrawingShape['kind'], points: Position[]): DrawingShape {
    const base = { id: crypto.randomUUID(), color, width, kind }
    return fixed && kind !== 'ellipse' ? { ...base, unit: 'screen', ...anchorPoints(points, projection) }
      : { ...base, unit: fixed ? 'screen' : 'world', points: points.map(world) }
  }
  function ellipse(c: Position, rx: number, ry: number) {
    const s = shape('ellipse', [c]), scale = shapeScale(s, projection)
    return { ...s, radii: { x: Math.max(.5, rx) / scale, y: Math.max(.5, ry) / scale } }
  }
  function create(s: DrawingShape) {
    if (change({ shapes: [...shapes, s] })) { select(s.id); cancel() }
  }
  function finish(kind: DrawingShape['kind']) {
    const points = vertices.map(screen), base = continuing
    const made = base ? squared(placePoints({ ...base, kind }, points, projection), projection) : squared(shape(kind, points), projection)
    let list = base ? shapes.map(s => s.id === base.id ? made : s) : [...shapes, made]
    // Points placed with the cable (or Ctrl) on other lines join them; each target is found again, as earlier joins add vertices.
    vertexLinks.forEach((target, i) => {
      if (!target || i >= points.length) return
      if ('self' in target) { list = link(list.map(s => s.id === made.id ? withUnit(s, false, projection) : s), { id: made.id, index: i }, { id: made.id, index: target.self }); return }
      const again = linkTarget(null, -1, target.at, .5, list.filter(s => s.id !== made.id))
      if (again) list = joinPoint(list, made.id, i, again)
    })
    if (change({ shapes: list })) { select(made.id); cancel() }
  }
  // A turned ellipse reaches beyond its handles.
  function extent(shape: DrawingShape) { return shape.radii && shape.rotation ? ellipseRing(shape, projection, 24) : undefined }
  // Only the Polilínea tool shows and edits the points of lines and polygons.
  function editHandles(shape: DrawingShape) {
    return pointsMode && pointsFigure(shape) ? screenPoints(shape, projection) : []
  }
  // The selection frame of a figure: its box along its own axes, which turn with it.
  function frameFor(s: DrawingShape): { frame: Frame; angle: number } {
    if (!s.radii) return { frame: tiltedFrame(screenPoints(s, projection), s.rotation ?? 0), angle: s.rotation ?? 0 }
    const c = screen(s.points[0]!), k = shapeScale(s, projection), rx = s.radii.x * k, ry = s.radii.y * k
    return { frame: { left: c.x - rx, top: c.y - ry, right: c.x + rx, bottom: c.y + ry }, angle: s.rotation ?? 0 }
  }
  // The figure stretched to a new frame, given as frameFor gives it.
  function scaledShape(s: DrawingShape, next: Frame): DrawingShape {
    if (s.radii) {
      const c = screen(s.points[0]!), k = shapeScale(s, projection)
      const m = turn({ x: (next.left + next.right) / 2, y: (next.top + next.bottom) / 2 }, c, s.rotation ?? 0)
      return { ...s, points: [world(m)], radii: { x: (next.right - next.left) / 2 / k, y: (next.bottom - next.top) / 2 / k } }
    }
    const points = screenPoints(s, projection), angle = s.rotation ?? 0
    return squared(placePoints(s, refitTilted(points, angle, tiltedFrame(points, angle), next), projection), projection)
  }
  // An end of a line that lies on another end (its own other end, or one of another open figure) is drawn as half a
  // point: the point splits along the line between both segments and each half lies on the side of its own segment,
  // so both can be taken apart. Returns its outline for a radius.
  function halfPoint(shape: DrawingShape, points: Position[], i: number) {
    const n = points.length, p = points[i]
    if (shape.kind !== 'line' || n < 2 || !p || (i !== 0 && i !== n - 1) || nodeOf(shape, i)) return null
    const ends = shapes.filter(s => s.id !== shape.id && s.kind === 'line' && !s.radii && s.points.length >= 2 && groupVisible(objects, s.id))
      .map(s => screenPoints(s, projection)).flatMap(q => [[q[0]!, q[1]!], [q.at(-1)!, q.at(-2)!]] as const)
    const other = n > 2 && distance(points[i === 0 ? n - 1 : 0]!, p) < .5 ? points[i === 0 ? n - 2 : 1]
      : ends.find(([end]) => distance(end, p) < .5)?.[1]
    const unit = (q: Position | undefined) => { const d = q ? distance(p, q) : 0; return d ? { x: (q!.x - p.x) / d, y: (q!.y - p.y) / d } : null }
    const u = unit(points[i === 0 ? 1 : n - 2]), v = unit(other)
    if (!u || !v) return null
    // The dividing line runs between both directions (across them when they are opposite).
    const sum = Math.hypot(u.x + v.x, u.y + v.y), w = sum > 1e-6 ? { x: (u.x + v.x) / sum, y: (u.y + v.y) / sum } : { x: -u.y, y: u.x }
    const side = -w.y * u.x + w.x * u.y >= 0 ? 1 : 0, gap = side ? 1 : -1
    const c = { x: p.x - w.y * gap, y: p.y + w.x * gap }
    return (r: number) => `M${c.x + w.x * r},${c.y + w.y * r}A${r},${r} 0 0 ${side} ${c.x - w.x * r},${c.y - w.y * r}Z`
  }
  // Double click on a vertex: an end of an open figure continues it; an inner vertex of an open figure splits it in two;
  // a vertex of a closed figure opens it there. Nothing moves: both new ends stay on the vertex, drawn as two halves.
  function vertexAction(base: DrawingShape, index: number) {
    if (base.radii || base.kind === 'rectangle') return
    const points = screenPoints(base, projection), n = points.length, at = points[index]!
    if (base.kind === 'line') {
      // Continued from its first point, the figure is turned round so the new points go after the old ones (with their unified points).
      if (index === 0 || index === n - 1) {
        setContinuing(index === 0 && base.nodes ? withNodes(base, [...base.points.map((_, i) => nodeOf(base, i))].reverse()) : base)
        setVertices((index === 0 ? [...points].reverse() : points).map(world)); return
      }
      // The first part keeps the figure (its id, labels and groups); the second is a new figure in the same groups.
      const id = crypto.randomUUID()
      const first = withNodes(placePoints(base, points.slice(0, index + 1), projection), sliceNodes(base, 0, index))
      const second = withNodes(placePoints({ ...base, id }, points.slice(index), projection), sliceNodes(base, index, n - 1))
      change({ shapes: shapes.flatMap(s => s.id === base.id ? [first, second] : [s]),
        groups: objects.groups?.map(g => g.members.includes(base.id) ? { ...g, members: [...g.members, id] } : g) })
      return
    }
    const ring = [...points.slice(index), ...points.slice(0, index)], nodes = points.map((_, i) => nodeOf(base, (i + index) % n))
    const next = withNodes(placePoints({ ...base, kind: 'line' as const }, [at, ...ring.slice(1), at], projection), [...nodes, nodes[0]!])
    change({ shapes: shapes.map(s => s.id === base.id ? next : s) })
  }
  // With the cable (or Ctrl): the nearest point of any line or polygon (not this one's neighbours, nor a point already
  // unified with it), else the nearest side of another figure, where a new vertex makes a T.
  // `base` and `h`: the point being dragged (none while drawing a new line, which skips the figure being continued).
  function linkTarget(base: DrawingShape | null, h: number, p: Position, radius: number, list = shapes): LinkTarget | null {
    if (base && !linkable(base)) return null
    const own = base ? nodeOf(base, h) : null, n = base?.points.length ?? 0
    const near = !base ? [] : base.kind === 'polygon' ? [(h + n - 1) % n, h, (h + 1) % n] : [h - 1, h, h + 1]
    let best: LinkTarget | null = null, nearest = radius
    const others = list.filter(s => linkable(s) && groupVisible(objects, s.id) && s.id !== continuing?.id)
    for (const s of others) screenPoints(s, projection).forEach((q, index) => {
      if ((s.id === base?.id && near.includes(index)) || (own && nodeOf(s, index) === own)) return
      const d = distance(p, q)
      if (d <= nearest) { nearest = d; best = { id: s.id, index, at: q, side: false } }
    })
    if (best) return best
    for (const s of others) {
      if (s.id === base?.id) continue
      const q = screenPoints(s, projection), sides = s.kind === 'line' ? q.length - 1 : q.length
      for (let i = 0; i < sides; i++) {
        const a = q[i]!, b = q[(i + 1) % q.length]!, dx = b.x - a.x, dy = b.y - a.y
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))), at = offset(a, dx * t, dy * t), d = distance(p, at)
        if (d <= nearest) { nearest = d; best = { id: s.id, index: i, at, side: true } }
      }
    }
    return best
  }
  // Joins the dragged point `h` of `next` (already in its new place) to the target; both figures pass to metres.
  function linkTo(base: DrawingShape, next: DrawingShape, h: number, target: LinkTarget) {
    change({ shapes: joinPoint(shapes.map(s => s.id === base.id ? next : s), base.id, h, target) })
  }
  // In `list`: point `h` of figure `id` goes to the target (a new vertex on a side) and is unified with it.
  function joinPoint(shapesIn: DrawingShape[], id: string, h: number, target: LinkTarget) {
    let list = shapesIn.map(s => s.id === id ? withUnit(s, false, projection) : s)
    const other = list.find(s => s.id === target.id)
    if (!other) return shapesIn
    let into = withUnit(other, false, projection), index = target.index
    if (target.side) {
      index = target.index + 1
      into = spliceNodes({ ...into, kind: into.kind === 'rectangle' ? 'polygon' : into.kind, points: [...into.points.slice(0, index), world(target.at), ...into.points.slice(index)] }, index, 0, 1)
    }
    list = list.map(s => s.id === into.id ? into : s)
    const mine = list.find(s => s.id === id)!, exact = list.find(s => s.id === target.id)!.points[index]!
    list = list.map(s => s.id === id ? { ...mine, points: mine.points.map((q, i) => i === h ? exact : q) } : s)
    return link(list, { id, index: h }, { id: target.id, index })
  }
  // Points a dragged vertex can join: its neighbours, and the other end of an open figure, which closes it.
  function joinTargets(base: DrawingShape, h: number) {
    const points = screenPoints(base, projection), n = points.length
    if (base.kind !== 'line' && base.kind !== 'polygon') return { close: undefined, neighbours: [] }
    const near = base.kind === 'polygon' ? [(h + n - 1) % n, (h + 1) % n] : [h - 1, h + 1].filter(i => i >= 0 && i < n)
    return { close: base.kind === 'line' && n >= 4 && (h === 0 || h === n - 1) ? points[h === 0 ? n - 1 : 0] : undefined,
      neighbours: n > (base.kind === 'line' ? 2 : 3) ? near.map(i => points[i]!) : [] }
  }
  // Only with the cable (or Ctrl) a dragged point is pulled: to its neighbours and the other end (to merge or close), and to
  // the points and sides it can join. Without it points just pile up where they are dropped.
  function magnet(current: Drag, p: Position, radius: number, linking: boolean) {
    if (!linking || !current.initial || current.handle === undefined || current.initial.radii) return null
    const { close, neighbours } = joinTargets(current.initial, current.handle)
    return [close, ...neighbours].find(q => q && distance(q, p) <= radius) ?? linkTarget(current.initial, current.handle, p, radius)?.at ?? null
  }
  // While drawing, the pointer is pulled to the first vertex (to close) and to the last one (to finish).
  // With the cable (or Ctrl) a new point is also pulled to the points and sides of the other lines, and joins them.
  function drawMagnet(p: Position) {
    if (measuring) return measureMagnet(p)
    if (mode !== 'polyline') return null
    const first = vertices.length >= 2 ? screen(vertices[0]!) : null, last = vertices.length >= 2 ? screen(vertices.at(-1)!) : null
    if (first && vertices.length >= 3 && distance(first, p) <= hitRadius) return first
    if (last && distance(last, p) <= hitRadius) return last
    return drawLinking ? ownPoint(p, hitRadius)?.at ?? linkTarget(null, -1, p, hitRadius)?.at ?? null : null
  }
  // The points of the line being drawn (but the last), where a new point can join it.
  function ownPoint(p: Position, radius: number) {
    let best: { self: number; at: Position } | null = null, nearest = radius
    vertices.slice(0, -1).forEach((v, self) => { const at = screen(v), d = distance(p, at); if (d <= nearest) { nearest = d; best = { self, at } } })
    return best as { self: number; at: Position } | null
  }
  // Regla: the pointer is pulled to the vertices of figures, the ends of strokes, the pins and its own points.
  function measureMagnet(p: Position) {
    const points = [...shapes.filter(s => groupVisible(objects, s.id)).flatMap(s => s.radii ? [screen(s.points[0]!)] : screenPoints(s, projection)),
      ...ink.flatMap(path => { const q = screenPoints(path, projection); return q.length ? [q[0]!, q.at(-1)!] : [] }),
      ...pinOutlines.map(pin => pin.at), ...(measure.done ? [] : measure.points.map(screen))]
    let best: Position | null = null, nearest = hitRadius
    for (const q of points) { const d = distance(p, q); if (d <= nearest) { nearest = d; best = q } }
    return best
  }
  // Where a Regla click lands: a magnet point, or with Shift the side in steps of 15° from the last point.
  function measurePoint(p: Position, shift: boolean) {
    const last = !measure.done && measure.points.length ? screen(measure.points.at(-1)!) : null
    return measureMagnet(p) ?? (shift && last ? angleSnap(last, p) : p)
  }
  // A click on the last point ends the measure; after that a click starts a new one.
  function addMeasurePoint(p: Position, shift: boolean, radius: number) {
    const points = measure.done ? [] : measure.points, last = points.at(-1)
    if (last && distance(screen(last), p) <= radius) { if (points.length >= 2) setMeasure({ points, done: true }); return }
    if (points.length >= INPUT_BUDGETS.strokePoints) { warn('Se ha alcanzado el máximo de vértices.'); return }
    setMeasure({ points: [...points, world(measurePoint(p, shift))], done: false })
  }
  function measureText(points: Position[]) {
    if (!ruler || points.length < 2) return ''
    const total = points.slice(1).reduce((sum, q, i) => sum + ruler.length(points[i]!, q), 0)
    const bearing = ruler.bearing && points.length === 2 ? ' · ' + formatBearing(ruler.bearing(points[0]!, points[1]!), ruler.magnetic) : ''
    return (points.length > 2 ? 'Total ' : '') + formatLength(total, ruler.units) + bearing
  }
  // Saves the measure as a polyline in metres with its label at the end.
  function saveMeasure() {
    const points = measure.points
    if (points.length < 2) return
    const id = crypto.randomUUID(), line: DrawingShape = { id, color, width, kind: 'line', unit: 'world', points }
    if (change({ shapes: [...shapes, line], labels: [...labels, { id: crypto.randomUUID(), text: measureText(points), point: points.at(-1)!, owner: id }] }))
      setMeasure({ points: [], done: false })
  }
  // Shift while drawing: the new side goes in steps of 30° from the screen axes and, when it runs along an axis,
  // lines up with the first vertex nearby, so a closed figure can come out square.
  function sideSnap(p: Position) {
    const last = screen(vertices.at(-1)!), first = screen(vertices[0]!), q = angleSnap(last, p)
    if (vertices.length < 2) return q
    if (Math.abs(q.y - last.y) < .5 && Math.abs(q.x - first.x) <= hitRadius) return { x: first.x, y: q.y }
    if (Math.abs(q.x - last.x) < .5 && Math.abs(q.y - first.y) <= hitRadius) return { x: q.x, y: first.y }
    return q
  }
  function edit(current: Drag, p: Position, shift: boolean): DrawingShape | null {
    const base = current.initial
    if (!base) {
      if (vertices.length) return null
      if (mode === 'polyline') return shape('rectangle', corners(current.start, shift ? squareEnd(current.start, p) : p))
      if (mode !== 'circle') return null
      const center = midpoint(current.start, p), radius = distance(current.start, p) / 2
      if (!shift) { delete current.locked; return ellipse(center, radius, radius) }
      if (!current.locked) {
        current.locked = p
        current.horizontal = Math.abs(p.x - current.start.x) >= Math.abs(p.y - current.start.y)
      }
      const lock = current.locked, fixedRadius = distance(current.start, lock) / 2
      const delta = current.horizontal ? p.y - lock.y : p.x - lock.x
      const other = Math.max(.5, fixedRadius + delta)
      return ellipse(midpoint(current.start, lock), current.horizontal ? fixedRadius : other, current.horizontal ? other : fixedRadius)
    }
    const index = current.handle
    const points = screenPoints(base, projection)
    if (index === undefined) return placePoints(base, points.map(q => offset(q, p.x - current.start.x, p.y - current.start.y)), projection)
    // Shift: an end keeps its side in steps of 15° from the screen axes; a vertex between two others gets a light pull (cornerSnap).
    const n = points.length, closed = base.kind === 'polygon'
    const before = index > 0 ? points[index - 1] : closed ? points[n - 1] : undefined, after = index < n - 1 ? points[index + 1] : closed ? points[0] : undefined
    const at = !shift ? p : before && after ? cornerSnap(before, after, p) : before ?? after ? angleSnap((before ?? after)!, p) : p
    return placePoints(base, points.map((q, i) => i === index ? at : q), projection)
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (suspended || !e.isPrimary) { drag.current = null; setPreview(null); setHover(null); return }
    const touch = e.pointerType === 'touch'
    setTouchInput(touch)
    if (e.button !== 0) return
    lastPoint.current = coords(e)
    const target = e.target as Element, id = target.closest('[data-shape]')?.getAttribute('data-shape')
    // With the Polilínea tool and the cable (or Ctrl), a click on a line (not on its points) starts a new line joined there.
    const startsLine = pointsMode && (connect || e.ctrlKey || e.metaKey) && !target.closest('[data-handle]')
    const initial = startsLine ? undefined : shapes.find(s => s.id === id), p = coords(e)
    // With several selected, dragging any of their figures or strokes moves them all; Ctrl + click takes one out.
    const member = target.closest('[data-group-member]')?.getAttribute('data-group-member') ?? (initial && group.some(item => item.id === initial.id) ? initial.id : null)
    if (editing && moveSelection && member && !target.closest('[data-handle],[data-rotate]')) {
      e.preventDefault(); e.stopPropagation(); root.current?.focus({ preventScroll: true })
      if (e.ctrlKey || e.metaKey) { selectMany(selection.filter(id => id !== member)); return }
      groupDrag.current = { id: e.pointerId, start: p }; setGrabbing(true); e.currentTarget.setPointerCapture(e.pointerId); return
    }
    if (!creating && !initial) return
    e.preventDefault(); e.stopPropagation(); root.current?.focus({ preventScroll: true })
    if (held && !initial) { select(null); if (!startsLine) return }
    // Ctrl + click on a line adds the figure to the selection or takes it out (with every figure joined to it).
    const figure = editing && initial ? connected(shapes, initial.id) : null
    if (figure && (e.ctrlKey || e.metaKey) && !target.closest('[data-handle]')) {
      selectMany(selection.includes(initial!.id) ? selection.filter(id => !figure.has(id)) : [...selection, ...figure]); return
    }
    // With the Selector a figure joined to others is taken whole: it is selected and moves as one.
    if (figure && figure.size > 1 && moveSelection && !target.closest('[data-handle],[data-rotate],[data-resize]')) {
      selectMany([...figure]); groupDrag.current = { id: e.pointerId, start: p }; setGrabbing(true); e.currentTarget.setPointerCapture(e.pointerId); return
    }
    if (pointTool && !held && !initial) setHover(p)
    const index = target.closest('[data-handle]')?.getAttribute('data-handle')
    if (grab && initial) select(initial.id)
    let handle = index == null ? undefined : Number(index)
    if (touch && grab && initial?.id === selected && initial) {
      let nearest = touchHitRadius
      editHandles(initial).forEach((vertex, i) => {
        const d = distance(p, vertex)
        if (d <= nearest) { nearest = d; handle = i }
      })
    }
    // With the cable (or Ctrl) a unified point is taken out alone: only this line's point moves.
    const detach = grab && initial && handle !== undefined && (connect || e.ctrlKey || e.metaKey) && Boolean(nodeOf(initial, handle))
    const current: Drag = { id: e.pointerId, start: p, started: performance.now(), tolerance: touch ? touchDragThreshold : 4,
      initial: grab ? (detach ? unlinkPoint([initial!], initial!.id, handle!)[0] : initial) : undefined, handle, detach,
      // Pressing the line selects the figure and dragging it moves it; with the Polilínea tool a double click there adds a vertex.
      still: grab && handle === undefined }
    drag.current = current
    if (current.initial) setGrabbing(true)
    clearTimeout(holdTimer.current)
    if (pointTool && !vertices.length && !current.initial) {
      holdTimer.current = setTimeout(() => {
        if (drag.current === current && lastPoint.current) setPreview(edit(current, lastPoint.current, false))
      }, holdTime)
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function insertVertex(base: DrawingShape, p: Position, radius: number) {
    if (base.kind === 'ellipse' || base.points.length >= INPUT_BUDGETS.strokePoints) return
    let best = Infinity, index = -1
    const points = screenPoints(base, projection)
    for (let i = 0; i < points.length - (base.kind === 'line' ? 1 : 0); i++) {
      const a = points[i]!, b = points[(i + 1) % points.length]!, dx = b.x - a.x, dy = b.y - a.y
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      const d = distance(p, offset(a, dx * t, dy * t))
      if (d < best) { best = d; index = i }
    }
    if (best > radius) return
    points.splice(index + 1, 0, p)
    const next = spliceNodes(placePoints({ ...base, kind: base.kind === 'rectangle' ? 'polygon' : base.kind }, points, projection), index + 1, 0, 1)
    change({ shapes: shapes.map(s => s === base ? next : s) })
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    setGrabbing(false)
    if (groupDrag.current?.id === e.pointerId) { endGroupDrag(e, true); return }
    const current = drag.current
    if (!current || current.id !== e.pointerId || suspended) { drag.current = null; setPreview(null); setHover(null); return }
    e.stopPropagation(); drag.current = null; setPreview(null); setSnap(null)
    const p = coords(e), moved = distance(current.start, p) > current.tolerance
    if (hasPointDraft) {
      setHover(null)
      const node = e.currentTarget
      if (p.x < 0 || p.y < 0 || p.x > node.clientWidth || p.y > node.clientHeight) return
    }
    const radius = e.pointerType === 'touch' ? touchHitRadius : hitRadius
    if (current.initial) {
      const base = current.initial
      if (!moved) {
        const last = lastTap.current
        if (last && last.id === base.id && performance.now() - last.time < 400 && distance(last.p, p) < radius && last.handle === current.handle) {
          if (current.still) { if (base.kind === 'rectangle' || (pointsMode && pointsFigure(base))) insertVertex(base, p, radius) }
          // A double click on a unified point separates every line there; elsewhere it continues, splits or opens the figure.
          else if (current.handle !== undefined) {
            const node = nodeOf(shapes.find(s => s.id === base.id) ?? base, current.handle)
            if (node) change({ shapes: unlinkNode(shapes, node) })
            else vertexAction(base, current.handle)
          }
          lastTap.current = null
        } else lastTap.current = { time: performance.now(), id: base.id, p, handle: current.handle }
        return
      }
      const linking = connect || e.ctrlKey || e.metaKey
      let next = edit(current, magnet(current, p, radius, linking) ?? p, e.shiftKey)!
      const points = screenPoints(next, projection), h = current.handle
      if (h !== undefined && linking) {
        // Dropping a vertex on a neighbour merges them; dropping one end of an open figure on the other end closes it;
        // dropping it on another point or on a side joins them (the merged point keeps the unified point of either).
        const { close, neighbours } = joinTargets(base, h), n = points.length
        const keep = (survivor: number) => { const node = nodeOf(next, h) ?? nodeOf(next, survivor); next = spliceNodes(next, h, 1); if (node) next = withNodes(next, next.points.map((_, i) => i === (survivor > h ? survivor - 1 : survivor) ? node : nodeOf(next, i))) }
        const neighbour = neighbours.findIndex(q => distance(q, p) <= radius)
        if (close && distance(close, p) <= radius) { const survivor = h === 0 ? n - 1 : 0; points.splice(h, 1); next = placePoints({ ...next, kind: 'polygon' as const }, points, projection); keep(survivor) }
        else if (neighbour >= 0) {
          const index = base.kind === 'polygon' ? [(h + n - 1) % n, (h + 1) % n][neighbour]! : [h - 1, h + 1].filter(i => i >= 0 && i < n)[neighbour]!
          points.splice(h, 1); next = placePoints(next, points, projection); keep(index)
        } else {
          const target = linkTarget(base, h, p, radius)
          if (target) { linkTo(base, next, h, target); return }
        }
      }
      next = squared(next, projection)
      const dx = p.x - current.start.x, dy = p.y - current.start.y
      change({ shapes: shapes.map(s => s.id === base.id ? next : s),
        labels: current.handle === undefined ? labels.map(l => l.owner === base.id ? { ...l, point: world(offset(screen(l.point), dx, dy)) } : l) : labels })
      return
    }
    if (pick) { if (!moved) pick(world(p), p); return }
    if (measuring) { if (!moved) addMeasurePoint(p, e.shiftKey, radius); return }
    if (pointTool && !vertices.length && performance.now() - current.started >= holdTime) {
      if (moved) { const s = edit(current, p, e.shiftKey); if (s) create(s) }
      setHover(null); return
    }
    if (moved && !pointTool) return
    const at = world(p)
    if (mode === 'label') {
      const target = document.elementFromPoint(e.clientX, e.clientY)
      const owner = target?.closest('[data-shape]')?.getAttribute('data-shape') ?? anchorAt?.(at)
      const id = crypto.randomUUID()
      if (change({ labels: [...labels, { id, text: 'Etiqueta', point: at, owner }] })) { select(id); onLabel?.(id) }
      return
    }
    if (mode === 'circle' && vertices.length) {
      const c = screen(vertices[0]!), radius = distance(c, p)
      if (radius > 0) create(ellipse(c, radius, radius))
      return
    }
    if (vertices.length) {
      const firstDistance = distance(p, screen(vertices[0]!))
      const lastDistance = distance(p, screen(vertices.at(-1)!))
      if (vertices.length === 1 && firstDistance <= radius) { cancel(); return }
      if (vertices.length >= 3 && firstDistance <= radius && firstDistance <= lastDistance) {
        finish('polygon'); return
      }
      if (vertices.length >= 2 && lastDistance <= radius) { finish('line'); return }
    }
    // Shift keeps the new side in steps of 30° from the screen axes.
    const linking = mode === 'polyline' && (connect || e.ctrlKey || e.metaKey)
    const target: VertexLink | null = linking ? ownPoint(p, radius) ?? linkTarget(null, -1, p, radius) : null
    const q = target?.at ?? (e.shiftKey && mode === 'polyline' && vertices.length ? sideSnap(p) : p)
    if (!(target && 'self' in target) && vertices.some(v => distance(q, screen(v)) <= radius)) return
    if (vertices.length >= INPUT_BUDGETS.strokePoints) { warn('Se ha alcanzado el máximo de vértices.'); return }
    setVertexLinks([...vertices.map((_, i) => vertexLinks[i] ?? null), target])
    setVertices([...vertices, world(q)]); setHover(e.pointerType === 'touch' ? null : q)
  }
  function graphic(s: DrawingShape, draft = false) {
    return <ShapeGraphic key={(draft ? 'draft-' : '') + s.id} shape={s} projection={projection} show={!native || draft}
      hit={!draft && (shapeEditing || mode === 'label' || (pointsMode && pointsFigure(s)))} ghost={!draft && ghost.has(s.id)} />
  }
  const active = preview ?? selectedShape
  // While a point or a figure moves, the figures unified with it follow.
  const linked = preview ? syncLinks(shapes.map(s => s.id === preview.id ? preview : s), shapes).filter((s, i) => s !== shapes[i] && s.id !== preview.id) : []
  // Several selected figures and strokes share one mark, as if they were one.
  const group = editing && selection.length > 1 ? [
    ...shapes.filter(s => selection.includes(s.id) && groupVisible(objects, s.id))
      .map(s => ({ id: s.id, points: handles(s, projection), width: s.width, closed: s.kind !== 'line', ellipse: Boolean(s.radii), extent: extent(s) })),
    ...ink.filter(path => selection.includes(path.id))
      .map(path => ({ id: path.id, points: screenPoints(path, projection), width: path.width, closed: false, ellipse: false, extent: undefined })),
    ...pinOutlines.filter(pin => selection.includes(pin.id)).map(pin => ({ id: pin.id, points: pin.points, width: 0, closed: true, ellipse: false, extent: undefined })),
  ] : []
  // While the group moves, its mark and the outline of each object follow the pointer.
  const shift = (p: Position) => groupShift ? offset(p, groupShift.x, groupShift.y) : p
  const groupPoints = group.flatMap(item => (item.extent ?? item.points).map(shift))
  // The objects being moved, turned or edited: their old version stays faded under the new one.
  const turnIds = turning ? (group.length ? group.map(item => item.id) : active ? [active.id] : []) : []
  const ghostIds = preview && shapes.some(s => s.id === preview.id) ? [preview.id, ...linked.map(s => s.id)] : groupShift ? group.map(item => item.id) : turnIds
  const ghost = new Set(ghostIds), ghostKey = ghostIds.join()
  useEffect(() => { onGhost?.(ghostKey ? ghostKey.split(',') : []) }, [ghostKey, onGhost])
  // Selected pins follow the group while it moves or turns; they are saved when it is dropped.
  const groupPins = group.some(item => pinOutlines.some(pin => pin.id === item.id))
  const pinShift = groupPins ? groupShift : null, pinTurn = groupPins ? turning : null
  useEffect(() => {
    if (!previewPins) return
    const move = pinShift ? (p: Position) => offset(p, pinShift.x, pinShift.y) : pinTurn ? (p: Position) => turn(p, pinTurn.center, pinTurn.angle) : null
    const { pinOutlines, selection, projection } = latest.current
    previewPins(move && new Map(pinOutlines.filter(pin => selection.includes(pin.id)).map(pin => [pin.id, projection.world(move(pin.at))])))
  }, [pinShift, pinTurn, previewPins])
  function previews(shape: (s: DrawingShape) => DrawingShape, path: (p: InkPath) => InkPath) {
    return <>{shapes.filter(s => ghost.has(s.id)).map(s => graphic(shape(s), true))}
      {ink.filter(p => ghost.has(p.id)).map(p => <InkPreview key={'draft-' + p.id} path={path(p)} projection={projection} />)}</>
  }
  function endGroupDrag(e: PointerEvent<SVGElement>, commit: boolean) {
    const g = groupDrag.current
    if (!g || g.id !== e.pointerId) return
    e.stopPropagation(); groupDrag.current = null; setGroupShift(null)
    const p = coords(e)
    if (commit && distance(g.start, p) >= 3) moveSelection?.({ x: p.x - g.start.x, y: p.y - g.start.y })
  }
  const markers = shapeEditing && active ? editHandles(active) : vertices.map(screen)
  const activeFrame = shapeEditing && active && (!pointsMode || !pointsFigure(active) || active.id === frameKept) ? frameFor(active) : null
  const framePoints = activeFrame ? [{ x: activeFrame.frame.left, y: activeFrame.frame.top }, { x: activeFrame.frame.right, y: activeFrame.frame.bottom }] : []
  const provisional = vertices.length && hover && mode === 'circle' ? ellipse(screen(vertices[0]!), distance(screen(vertices[0]!), hover), distance(screen(vertices[0]!), hover)) : null
  const overFirst = vertices.length > 0 && hover && distance(screen(vertices[0]!), hover) <= hitRadius
  const overLast = vertices.length > 1 && hover && distance(screen(vertices.at(-1)!), hover) <= hitRadius
  const ring = snap ?? labelDrag?.ring ?? (hover && drawMagnet(hover))
  const Cursor = held ? null : mode === 'polyline' ? (!vertices.length ? null : overFirst && vertices.length === 1 ? SquareDashedX : overLast || overFirst && vertices.length > 2 ? SquareDashedPlus : SquareDashedMousePointer)
    : mode === 'circle' && preview ? Diameter : mode === 'circle' && vertices.length ? Radius : mode === 'place' ? Crosshair : null
  function shiftPreview(shift: boolean) {
    const g = drag.current, p = lastPoint.current
    if (g && p && distance(g.start, p) > g.tolerance && (g.initial || performance.now() - g.started >= holdTime)) setPreview(edit(g, p, shift))
  }
  return <>
    <svg ref={root} tabIndex={-1} aria-label="Figuras y etiquetas" className={styles.surface} data-drawing-surface
      style={{ visibility: suspended ? 'hidden' : undefined, pointerEvents: creating ? 'auto' : 'none', cursor: Cursor && hover ? 'none' : creating && !held ? 'crosshair' : undefined }} onPointerDown={down} onPointerUp={up}
      onPointerMove={e => { const p = coords(e), current = drag.current, g = groupDrag.current
        if (g?.id === e.pointerId) { e.stopPropagation(); setGroupShift({ x: p.x - g.start.x, y: p.y - g.start.y }) }
        else if (current?.id === e.pointerId) {
          if (hasPointDraft) setHover(p)
          else if ((current.initial || performance.now() - current.started >= holdTime) && distance(current.start, p) > current.tolerance) {
            const pulled = magnet(current, p, e.pointerType === 'touch' ? touchHitRadius : hitRadius, connect || e.ctrlKey || e.metaKey)
            setSnap(pulled); setPreview(edit(current, pulled ?? p, e.shiftKey))
          }
        }
        lastPoint.current = p
        if (ctrlHeld !== (e.ctrlKey || e.metaKey)) setCtrlHeld(e.ctrlKey || e.metaKey)
        if (creating && e.pointerType !== 'touch') {
          if (touchInput) setTouchInput(false)
          setHover(measuring ? measurePoint(p, e.shiftKey) : drawMagnet(p) ?? (e.shiftKey && mode === 'polyline' && vertices.length ? sideSnap(p) : p))
        }
      }} onPointerLeave={() => setHover(null)} onLostPointerCapture={e => {
        setGrabbing(false)
        if (groupDrag.current?.id === e.pointerId) endGroupDrag(e, false)
        if (drag.current?.id === e.pointerId) { drag.current = null; setPreview(null); setHover(null) }
      }} onPointerCancel={e => { setGrabbing(false); if (groupDrag.current?.id === e.pointerId) endGroupDrag(e, false); drag.current = null; setPreview(null); setHover(null) }} onContextMenu={e => {
        // While a line or a measure is being drawn the right click cancels it and the menu does not open.
        if (vertices.length || measure.points.length || continuing) { e.preventDefault(); if (!touchInput) cancel(); return }
        const id = (e.target as Element).closest('[data-shape]')?.getAttribute('data-shape'), s = shapes.find(item => item.id === id)
        if (!s || suspended || !(editing || pointsMode)) { if (creating) e.preventDefault(); return }
        e.preventDefault()
        const ids = selection.includes(s.id) ? selection : [...(editing ? connected(shapes, s.id) : [s.id])]
        if (!selection.includes(s.id)) selectMany(ids)
        const p = coords(e); setMenu({ x: p.x, y: p.y, id: s.id, ids })
      }}
      onKeyDown={e => {
        if (e.key === 'Shift') shiftPreview(true)
        if (e.key === 'Escape' && (vertices.length || measure.points.length || drag.current)) { e.stopPropagation(); cancel() }
        if (e.key === 'Enter' && vertices.length >= 2) { e.preventDefault(); finish('line') }
        if (e.key === 'Enter' && measuring && measure.points.length >= 2) { e.preventDefault(); setMeasure({ points: measure.points, done: true }) }
      }} onKeyUp={e => { if (e.key === 'Shift') shiftPreview(false) }}>
      {shapes.filter(s => groupVisible(objects, s.id)).map(s => graphic(s))}
      {preview && graphic(preview, true)}
      {linked.map(s => graphic(s, true))}
      {provisional && graphic(provisional, true)}
      {mode === 'polyline' && vertices.length > 0 && <polyline points={[...vertices.map(screen), ...(hover ? [hover] : [])].map(p => p.x + ',' + p.y).join(' ')}
        fill="none" stroke={color} strokeWidth={width} />}
      {activeFrame && active && selectedShape && !turning && <ScaleFrame frame={activeFrame.frame} angle={activeFrame.angle} padding={active.width / 2 + 4}
        shiftCorner={active.kind === 'line' || active.kind === 'polygon' ? 'ratio' : 'square'}
        onScale={next => setPreview(next && scaledShape(selectedShape, next))}
        onCommit={next => change({ shapes: shapes.map(s => s.id === selectedShape.id ? scaledShape(selectedShape, next) : s) })} />}
      {groupShift && previews(s => translated(s, groupShift, projection), path => translated(path, groupShift, projection))}
      {turning && previews(s => turnedShape(s, turning.center, turning.angle, projection), path => turned(path, turning.center, turning.angle, projection))}
      {group.length > 0 && !turning && <SelectionBox points={groupPoints} padding={Math.max(...group.map(item => item.width)) / 2 + 4} />}
      {group.length > 0 && !groupShift && rotateSelection && <RotateHandle points={groupPoints} padding={Math.max(...group.map(item => item.width)) / 2 + 4}
        base={direction(group[0]!.points, !group[0]!.closed && !shapes.some(s => s.id === group[0]!.id))} onTurn={setTurning} onRotate={rotateSelection} />}
      {/* Strokes of the group, above their own layer, so dragging them moves the whole selection. */}
      {group.length > 0 && moveSelection && !turning && !groupShift && ink.filter(path => selection.includes(path.id)).map(path =>
        <polyline key={'group-' + path.id} data-group-member={path.id} className={styles.groupMember} points={screenPoints(path, projection).map(q => q.x + ',' + q.y).join(' ')}
          fill="none" stroke="transparent" strokeWidth={Math.max(path.width, 8)} pointerEvents="stroke" />)}
      {marquee && <g className={styles.selectionBox} pointerEvents="none">
        {[styles.guideOutline, styles.guide].map(c => <rect key={c} className={c} x={marquee.left} y={marquee.top} width={marquee.right - marquee.left} height={marquee.bottom - marquee.top} />)}
      </g>}
      {activeFrame && active && !preview && rotateSelection && <RotateHandle points={framePoints} padding={active.width / 2 + 4} tilt={activeFrame.angle}
        base={direction(handles(active, projection))} onTurn={setTurning} onRotate={rotateSelection} />}
      {/* The points of a line or polygon, as they are drawn while it is created. */}
      {markers.map((p, i) => {
        const half = shapeEditing && active ? halfPoint(active, markers, i) : null, fill = shapeEditing && active ? active.color : color
        return <g key={i} data-shape={active?.id} data-handle={i} pointerEvents={shapeEditing ? 'all' : 'none'}>
          {half ? <path d={half(5)} fill={fill} stroke="white" strokeWidth={2} className={styles.anchorDot} />
            : <circle cx={p.x} cy={p.y} r={5} fill={fill} stroke="white" strokeWidth={2} className={styles.anchorDot} />}
          {half ? <path className={styles.vertexTarget} d={half(hitRadius)} fill="transparent" />
            : <rect className={styles.vertexTarget} x={p.x - hitRadius} y={p.y - hitRadius} width={hitRadius * 2} height={hitRadius * 2} fill="transparent" />}
        </g>
      })}
      {!native && labels.filter(l => !l.owner || (groupVisible(objects, l.owner) && ownerVisible?.(l.owner) !== false)).map(l =>
        <LabelText key={l.id} label={l} at={screen(l.point)} selected={selected === l.id} data-drawing-label={l.id} pointerEvents={editing ? 'bounding-box' : 'none'} />)}
      {labelDrag && <LabelText label={labelDrag.label} at={labelDrag.at} selected={false} ghost pointerEvents="none" />}
      {hasPointDraft && hover && <circle cx={hover.x} cy={hover.y} r={4} fill={color} stroke="white" strokeWidth={2} className={styles.anchorDot} pointerEvents="none" />}
      {measuring && measure.points.length > 0 && (() => {
        // The measure: dashed line, its points, the length (and bearing) of each side and the total.
        const points = [...measure.points, ...(!measure.done && hover ? [world(hover)] : [])], shown = points.map(screen), list = shown.map(q => q.x + ',' + q.y).join(' ')
        return <g className={styles.ruler} pointerEvents="none">
          <polyline className={styles.guideOutline} points={list} /><polyline className={styles.guide} points={list} />
          {measure.points.map((q, i) => { const c = screen(q); return <circle key={i} cx={c.x} cy={c.y} r={3} className={styles.rulerPoint} /> })}
          {points.slice(1).map((q, i) => { const m = midpoint(shown[i]!, shown[i + 1]!); return <text key={i} x={m.x} y={m.y - 6} className={styles.rulerText}>{measureText([points[i]!, q])}</text> })}
          {points.length > 2 && <text x={shown.at(-1)!.x + 8} y={shown.at(-1)!.y + 16} className={styles.rulerText} data-total>{measureText(points)}</text>}
        </g>
      })()}
      {ring && <g className={styles.snapRing} pointerEvents="none">{[styles.snapOutline, styles.snapLine].map(c => <circle key={c} className={c} cx={ring.x} cy={ring.y} r={9} />)}</g>}
      {Cursor && hover && !touchInput && <Cursor className={styles.cursorIcon} x={hover.x - 3} y={hover.y - 3} width={20} height={20} pointerEvents="none" />}
    </svg>
    {menu && (() => {
      const chosen = shapes.filter(item => menu.ids.includes(item.id)), style = shapes.find(item => item.id === menu.id)
      const close = () => setMenu(null)
      return <DropdownMenu open onOpenChange={open => { if (!open) close() }}>
        <DropdownMenuTrigger asChild><span aria-hidden="true" className={styles.menuAnchor} style={{ left: menu.x, top: menu.y }} /></DropdownMenuTrigger>
        {/* Portaled, but React still bubbles its pointer events to the canvas: keep them in the menu. */}
        <DropdownMenuContent aria-label="Figura" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
          <DropdownMenuItem disabled={!style || chosen.filter(linkable).length < 2}
            onSelect={() => { if (style) change({ shapes: combine(shapes, new Set(menu.ids), style) }); close() }}>Combinar</DropdownMenuItem>
          <DropdownMenuItem disabled={!chosen.some(item => item.compound)}
            onSelect={() => { change({ shapes: separate(shapes, new Set(menu.ids)) }); close() }}>Separar</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!flip} onSelect={() => { flip?.('y'); close() }}>Voltear horizontal</DropdownMenuItem>
          <DropdownMenuItem disabled={!flip} onSelect={() => { flip?.('x'); close() }}>Voltear vertical</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!remove} onSelect={() => { remove?.(); close() }}>Eliminar</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    })()}
    {!suspended && measuring && measure.points.length >= 2 && <div className={styles.rulerActions} role="group" aria-label="Medida"
      onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      <output>{measureText(measure.points)}</output>
      <Button aria-label="Guardar como polilínea" title="Guardar como polilínea" onClick={saveMeasure}><Save /></Button>
      <Button aria-label="Borrar medida" title="Borrar medida" onClick={cancel}><X /></Button>
    </div>}
    {!suspended && mode === 'polyline' && touchInput && vertices.length > 0 && <div className={styles.draftActions} role="group" aria-label="Polilínea en curso"
      onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      <Button aria-label="Quitar último vértice" title="Quitar último vértice" onClick={() => { setVertices(vertices.slice(0, -1)); setHover(null) }}><Undo2 /></Button>
      <Button disabled={vertices.length < 2} onClick={() => finish('line')}>Terminar línea</Button>
      <Button disabled={vertices.length < 3} onClick={() => finish('polygon')}>Cerrar polígono</Button>
      <Button aria-label="Cancelar polilínea" title="Cancelar polilínea" onClick={cancel}><X /></Button>
    </div>}
  </>
}

