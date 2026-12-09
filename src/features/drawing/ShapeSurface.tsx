import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { removeDrawingReferences } from '@/domain/document/drawingReferences'
import { Button } from '@/components/ui/button'
import { setGrabbing } from '@/components/iconCursors'
import type { CSSProperties, PointerEvent, SVGAttributes } from 'react'
import { SquareDashedMousePointer, SquareDashedX, SquareDashedPlus, Radius, Diameter, Crosshair, Undo2, X, Save } from 'lucide-react'
import type { DrawingLabel, DrawingObjects, DrawingShape, Position } from '@/domain/document/types'
import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import { anchorPoints, withUnit, corners, distance, groupVisible as shownInGroups, handles, midpoint, offset, outlinePoints, placePoints, screenPoints, shapeScale, squareEnd, turn, ellipseRing, angleSnap, cornerSnap, direction, squared, translated, turned, turnedShape, tiltedFrame, refitTilted, type Frame, type Projection } from './shapeGeometry'
import { RotateHandle, ScaleFrame, SelectionBox, type Turn } from './SelectionBox'
import { InkPreview } from './InkSurface'
import { cutPoint, cutShape, nearestOnPolyline } from './scissors'
import type { InkPath } from './inkGeometry'
import { eraserBox, rectangleHits } from './rectangleErase'
import { keepTouching, touchedOwner, type Box } from './labelPlacement'
import { formatBearing, formatLength, type Ruler } from './measure'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { contactPoints, markPoints, nearestOnRing, ringAngle, syncFigures, syncRings, tangentTarget, touch } from './shapeRing'
import { arrowHeads, dashPattern, fillable, trimmedForArrows } from './shapeStyle'
import { anchorOf, curvePath, curvePoints, isAnchor, isOpen, moveAnchor, moveControl, nearestOnCurve, pairedControl, splitCurve } from './curveGeometry'
import type { OrderMove } from './drawingOrder'
import { anchorAt as anchorNumber, anchorIndex, anchorsOf as figureAnchors, fromAnchors, mirrored, pointFigure, usePoints, type PointRef, type PointStore } from './penPoints'
import { withoutVertices } from './vertexErase'
import { combine, connected, joinable, link, linkable, withRing, separate, nodeOf, sliceNodes, spliceNodes, unlinkNode, unlinkPoint, withNodes } from './shapeLinks'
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
  /** «Cable» button: a dragged point joins the point or line it is dropped on (also while Alt is held). */
  connect?: boolean
  /** Context menu: flips the selection (x: upside down, y: left to right) and deletes it. */
  flip?: (axis: 'x' | 'y') => void
  remove?: () => void
  /** Context menu: order of figures, strokes and labels, and lock or unlock of any object (pins and quick notes too). */
  arrange?: (ids: string[], move: OrderMove) => void
  lock?: (ids: string[], on: boolean) => void
  /** Imán a la malla (Pizarra): a screen point pulled to the mesh lines near it (null: none near). Point magnets win. */
  gridSnap?: (p: Position) => Position | null
  /** Imán a la malla: screen distance between the mesh lines drawn (moving a figure goes in whole cells from where it was taken). */
  gridGap?: Position | null
  /** The figure being drawn or reshaped, as it is at each move (null when none), for the measures of Edición. */
  onDraft?: (shape: DrawingShape | null) => void
  /** Plumín: the points chosen with it (shared with the Moldeador of Edición). */
  pointStore?: PointStore
}
type Drag = { id: number; start: Position; started: number; tolerance: number; initial?: DrawingShape; handle?: number; still?: boolean; locked?: Position; horizontal?: boolean
  /** With the cable (or Alt), the grabbed point was taken out of its unified point. */
  detach?: boolean
  /** With the cable (or Alt) on a vertex between two sides: the figure splits there on the first move (`rest`: the other part). */
  split?: boolean; rest?: DrawingShape[]
  /** Plumín: the chosen points that move together with the one dragged (it is one of them). */
  points?: PointRef[]
  /** A point made on the circumference of the circle being dragged along it (its index in `marks`). */
  mark?: number
  /** Where a figure drawn by dragging starts, pulled to the mesh (Imán a la malla); `start` stays where the press was. */
  origin?: Position
  /** Alt held: a curve's handle moves alone (no symmetry with the other handle of its anchor). */
  alt?: boolean
  }
/** Where a dragged point joins: a point of a figure, or a side (a new vertex there, like a T). */
/** `ring`: on the circumference of circle `id` (index -1). */
/** `contact`: a dragged circle centre goes to `at`, where its edge touches circle `id` at `contact` (borde con borde). */
type LinkTarget = { id: string; index: number; at: Position; side: boolean; ring?: true; contact?: Position }
/** While drawing: a new point joined to a point of the line being drawn (its index there). */
type VertexLink = LinkTarget | { self: number; at: Position; side?: true }
const holdTime = 500
const hitRadius = 8
/** Mayús while dragging: share of the pointer's travel that counts. */
const FINE = .5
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
    if (s.kind === 'curve') return <path {...props} d={curvePath(points)} />
    return s.kind === 'line' ? <polyline {...props} points={list} /> : <polygon {...props} points={list} />
  }
  // Fill (closed figures), dash and arrow heads (open lines and curves); the fill does not take the pointer: only the line does.
  const outline = s.kind === 'curve' ? outlinePoints(s, projection) : points
  const dash = dashPattern(s.dash, s.width), heads = isOpen(s) ? arrowHeads(outline, s.arrows, s.width) : []
  const drawn = heads.length ? trimmedForArrows(outline, s.arrows, s.width) : outline
  const visible = { stroke: s.color, strokeWidth: Math.max(.5, s.width), pointerEvents: 'none' as const, strokeDasharray: dash?.join(' '),
    strokeLinecap: s.dash === 'dot' ? 'round' as const : undefined }
  return <g data-shape={s.id} className={ghost ? styles.ghost : undefined} style={{ '--shape-hit-width': s.width + 'px' } as CSSProperties}>
    {show && (heads.length ? <polyline {...visible} fill="none" points={drawn.map(q => q.x + ',' + q.y).join(' ')} />
      : path({ ...visible, fill: s.fill && fillable(s) ? s.fill : 'none', fillOpacity: s.fill ? s.fillOpacity ?? 1 : undefined }))}
    {show && heads.map((head, i) => <polygon key={i} points={head.map(q => q.x + ',' + q.y).join(' ')} fill={s.color} pointerEvents="none" />)}
    {hit && path({ className: styles.shapeHit, fill: 'transparent', stroke: 'transparent', strokeWidth: Math.max(hitRadius, s.width),
      pointerEvents: 'stroke' })}
  </g>
})


function LabelText({ label: l, at, selected, ghost = false, ...props }: { label: DrawingLabel; at: Position; selected: boolean; ghost?: boolean } & SVGAttributes<SVGTextElement> & { 'data-drawing-label'?: string }) {
  const filter = 'label-background-' + l.id + (ghost ? '-ghost' : '')
  return <>{l.background && <filter id={filter} x="-0.1" y="-0.15" width="1.2" height="1.3">
    <feFlood floodColor={l.background} /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>}
    <text {...props} x={at.x} y={at.y} className={styles.label} data-selected={selected} data-background={l.background ? '' : undefined}
      filter={l.background ? `url(#${filter})` : undefined} style={{ fill: l.color, fontSize: l.size && l.size + 'px' }}>{l.text}</text></>
}

export function ShapeSurface({ mode: tool, suspended = false, color, width, fixed, objects, projection, native, selected, select, selection, selectMany, ink = [], moveSelection, rotateSelection, onGhost, pins, previewPins, change, pick, onLabel, anchorAt, ownerVisible, warn, ruler, connect = false, flip, remove, arrange, lock, gridSnap, gridGap, onDraft, pointStore }: ShapeSurfaceProps) {
  const root = useRef<SVGSVGElement>(null)
  const [vertices, setVertices] = useState<Position[]>([])
  const [touchInput, setTouchInput] = useState(false)
  const [hover, setHover] = useState<Position | null>(null)
  // Etiqueta: the pointer is over something the label sticks to (a figure, a pin or a stroke).
  const [labelOver, setLabelOver] = useState(false)
  // Etiqueta: where on the figure under the pointer a new label would stick, marked like a magnet.
  const [labelRing, setLabelRing] = useState<Position | null>(null)
  // Mayús held (it turns the Imán a la malla off while another pull acts).
  const shiftRef = useRef(false)
  // Magnet: the vertex a dragged point is pulled to, shown with a ring.
  const [snap, setSnap] = useState<Position | null>(null)
  const [preview, setPreview] = useState<DrawingShape | null>(null)
  // The part of a figure split by a drag that stays where it was, drawn with the preview.
  const [splitRest, setSplitRest] = useState<DrawingShape[]>([])
  // Plumín: the figures whose chosen points are being moved together, in their new place.
  const [pointsMove, setPointsMove] = useState<DrawingShape[] | null>(null)
  // Where a circle drawn by its diameter started: its point shows while it is drawn, as the centre does by radius.
  const [origin, setOrigin] = useState<Position | null>(null)
  // While drawing a line: whether the cable or Alt joins the new points, and where each one was joined (by vertex).
  const [altHeld, setAltHeld] = useState(false)
  const drawLinking = connect || altHeld
  const [vertexLinks, setVertexLinks] = useState<(VertexLink | null)[]>([])
  // Curva Bézier being drawn: the handles of each anchor (world; the anchors are `vertices`), and the handle being pulled out
  // of the anchor just pressed (screen).
  const [curveHandles, setCurveHandles] = useState<{ in: Position; out: Position }[]>([])
  const [pulling, setPulling] = useState<{ at: Position; out: Position; alt: boolean } | null>(null)
  // Plumín: points chosen one by one (Ctrl + click adds or takes out), for the Moldeador and Supr.
  const chosenPoints = usePoints(pointStore)
  // Plumín: an open figure being continued from one of its ends (its anchors are the first `vertices`; `reversed`: from its start).
  const [continuing, setContinuing] = useState<{ id: string; reversed: boolean } | null>(null)
  // Plumín «línea medida»: started with Alt + drag, every next side has the length of the first one (metres, or px without a ruler).
  const [measured, setMeasured] = useState<number | null>(null)
  // Plumín: the selection rectangle being dragged on empty space.
  // With the Cable button (no Alt) a click there starts a line, as the «línea medida» only goes with Alt (`create`).
  const box = useRef<{ id: number; start: Position; additive: boolean } | null>(null)
  // Chosen points go with their figure's selection, and away when the tool changes.
  useEffect(() => { pointStore?.set([]) }, [tool, pointStore])
  useEffect(() => {
    const kept = chosenPoints.filter(q => q.id === selected || selection.includes(q.id))
    if (kept.length !== chosenPoints.length) pointStore?.set(kept)
  }, [chosenPoints, selected, selection, pointStore])
  /** A figure counts as chosen whole when none of its points is chosen on its own, or all of them are. */
  const wholeChosen = (item: DrawingShape) => {
    const mine = new Set(chosenPoints.filter(q => q.id === item.id).map(q => q.anchor))
    return !mine.size || mine.size >= figureAnchors(item).anchors.length
  }
  // Right click on a figure (not while drawing): Combinar, Separar, Voltear and Eliminar for the selection.
  // `locked`: opened on a locked object (only Desbloquear); `note`: on a quick note (no selection).
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; ids: string[]; chosen: boolean; locked?: boolean; note?: boolean } | null>(null)
  const lastPoint = useRef<Position | null>(null)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => { clearTimeout(holdTimer.current); setGrabbing(false) }, [])
  const drag = useRef<Drag | null>(null)
  const lastTap = useRef<{ time: number; id: string; p: Position; handle?: number } | null>(null)
  const mode = tool
  const { screen, world } = projection
  const shapes = objects.shapes ?? [], labels = objects.labels ?? []
  // Locked objects are drawn but take no part in selecting, editing, magnets or joins.
  const locked = new Set(objects.locked ?? [])
  const groupVisible = (o: DrawingObjects, id: string) => shownInGroups(o, id) && !(o.locked ?? []).includes(id)
  // Regla: points in the world, chained; done once the last point is clicked again (or Enter). It is not saved unless asked.
  const measuring = mode === 'measure' && Boolean(ruler)
  const [measure, setMeasure] = useState<{ points: Position[]; done: boolean }>({ points: [], done: false })
  const unplugging = mode === 'unplug', addingVertex = mode === 'vertex'
  // Plumín (Polilínea and Curva Bézier in one): a click places a point; pressing and dragging pulls out its handles.
  const curving = mode === 'polyline'
  const squaring = mode === 'square'
  const creating = mode === 'polyline' || curving || mode === 'circle' || squaring || mode === 'label' || unplugging || addingVertex || measuring || Boolean(pick)
  const editing = mode === 'select'
  const pointTool = mode === 'polyline' || mode === 'circle' || squaring || curving
  const hasPointDraft = pointTool && vertices.length > 0
  const selectedShape = shapes.find(s => s.id === selected && groupVisible(objects, s.id))
  // A polyline or circle just drawn stays editable until the first click outside it.
  const held = pointTool && !vertices.length && Boolean(selectedShape)
  const shapeEditing = editing || held
  // With the Polilínea tool (no line in progress) a click on a line or polygon selects it and shows its points to edit
  // them; the Selector shows its frame instead (Polilínea and Circunferencia never show it).
  const pointsMode = pointTool && !vertices.length
  // Polilínea edits lines, polygons, rectangles (a moved corner makes it a polygon) and circles (their centre); Circunferencia only circles.
  const linesMode = mode === 'polyline' && !vertices.length
  const pointsFigure = (s: DrawingShape) => mode === 'circle' ? Boolean(s.radii) : squaring ? s.kind === 'rectangle'
    : s.kind === 'line' || s.kind === 'polygon' || s.kind === 'rectangle' || s.kind === 'curve' || Boolean(s.radii)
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
  // With the selection tool, a right click on a stroke, label, pin or quick note opens the menu too (figures open it below);
  // on a locked object, which takes no pointer, it is found under the click and the menu only unlocks it.
  useEffect(() => {
    const area = root.current?.parentElement
    if (!editing || suspended || !area || !lock) return
    function context(e: MouseEvent) {
      const target = e.target as Element
      if (target.closest('[data-shape]')) return
      const { objects, ink, projection, selection, selectMany, pinOutlines } = latest.current
      const locked = new Set(objects.locked ?? []), p = coords(e)
      const id = target.closest('[data-ink]')?.getAttribute('data-ink') ?? target.closest('[data-group-member]')?.getAttribute('data-group-member')
        ?? target.closest('[data-drawing-label]')?.getAttribute('data-drawing-label') ?? target.closest('[data-element-id]')?.getAttribute('data-element-id')
        ?? target.closest('[data-note-id]')?.getAttribute('data-note-id')
      const under = (node: Element) => { const r = node.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom }
      // Locked under the click: notes and labels by their box, pins by their outline, figures and strokes by their line.
      const boxKey = (node: Element) => node.getAttribute('data-note-id') ?? node.getAttribute('data-drawing-label')
      const box = [...area!.querySelectorAll('[data-note-id],[data-drawing-label]')].find(node => { const k = boxKey(node); return !!k && locked.has(k) && under(node) })
      const lockedId = id && !locked.has(id) ? undefined : (box && boxKey(box))
        ?? pinOutlines.findLast(pin => locked.has(pin.id) && Math.min(...pin.points.map(q => q.x)) <= p.x && Math.max(...pin.points.map(q => q.x)) >= p.x
          && Math.min(...pin.points.map(q => q.y)) <= p.y && Math.max(...pin.points.map(q => q.y)) >= p.y)?.id
        ?? rectangleHits({ left: p.x - hitRadius, right: p.x + hitRadius, top: p.y - hitRadius, bottom: p.y + hitRadius }, ink, objects, projection)
          .findLast(key => locked.has(key))
      const key = lockedId ?? id
      if (!key) return
      e.preventDefault(); e.stopPropagation()
      const note = Boolean(lockedId ? area!.querySelector(`[data-note-id="${CSS.escape(key)}"]`) : target.closest('[data-note-id]'))
      const chosen = !lockedId && selection.includes(key), ids = chosen ? selection : [key]
      if (!lockedId && !chosen && !note) selectMany(ids)
      setMenu({ x: p.x, y: p.y, id: key, ids, chosen, locked: Boolean(lockedId), note })
    }
    area.addEventListener('contextmenu', context, true)
    return () => area.removeEventListener('contextmenu', context, true)
  }, [editing, suspended, lock])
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
      if (!e.isPrimary || e.button !== 0 || !node || !label || latest.current.objects.locked?.includes(label.id)) return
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
  // Mayús while dragging: the pointer goes at half speed for precision (the offset it gains stays until the button is released).
  const fine = useRef<{ raw: Position; at: Position } | null>(null)
  function coords(e: { clientX: number; clientY: number; shiftKey?: boolean; buttons?: number; type?: string }): Position {
    const node = root.current!, rect = node.getBoundingClientRect()
    const raw = { x: (e.clientX - rect.left) * node.clientWidth / rect.width, y: (e.clientY - rect.top) * node.clientHeight / rect.height }
    const held = e.type === 'pointerup' || e.type === 'pointerdown' || ((e.buttons ?? 0) & 1) === 1
    if (!held) { fine.current = null; return raw }
    const last = e.type === 'pointerdown' ? null : fine.current
    const at = !last ? raw : e.shiftKey ? offset(last.at, (raw.x - last.raw.x) * FINE, (raw.y - last.raw.y) * FINE) : offset(raw, last.at.x - last.raw.x, last.at.y - last.raw.y)
    fine.current = { raw, at }
    return at
  }
  function cancel() { setContinuing(null); setMeasured(null); setCurveHandles([]); setPulling(null); setGrabbing(false); setOrigin(null); drag.current = null; setVertices([]); setMeasure({ points: [], done: false }); setHover(null); setPreview(null); setPointsMove(null); setSnap(null); setVertexLinks([]) }
  // Points in screen pixels; in «px» lines and polygons keep an anchor and pixel offsets.
  function shape(kind: DrawingShape['kind'], points: Position[]): DrawingShape {
    const base = { id: crypto.randomUUID(), color, width, kind }
    return fixed && kind !== 'ellipse' ? { ...base, unit: 'screen', ...anchorPoints(points, projection) }
      : { ...base, unit: fixed ? 'screen' : 'world', points: points.map(world) }
  }
  // A square around centre `c` whose side passes through `p`.
  function squareAround(c: Position, p: Position) {
    const h = Math.max(1, Math.abs(p.x - c.x), Math.abs(p.y - c.y))
    return shape('rectangle', corners({ x: c.x - h, y: c.y - h }, { x: c.x + h, y: c.y + h }))
  }
  function ellipse(c: Position, rx: number, ry: number) {
    const s = shape('ellipse', [c]), scale = shapeScale(s, projection)
    return { ...s, radii: { x: Math.max(.5, rx) / scale, y: Math.max(.5, ry) / scale } }
  }
  function create(s: DrawingShape) {
    if (change({ shapes: [...shapes, s] })) { select(s.id); cancel() }
  }
  type Handles = { in: Position; out: Position }
  function finish(kind: DrawingShape['kind'], points0 = vertices, handles0 = curveHandles, links0 = vertexLinks) {
    // Without handles the points make a line or a polygon; any handle makes a curve, whose anchors are every third point.
    const anchors = points0.map((v, i) => ({ at: screen(v), in: screen(handles0[i]?.in ?? v), out: screen(handles0[i]?.out ?? v) }))
    const original = continuing ? shapes.find(s => s.id === continuing.id) : undefined
    const curve = original?.kind === 'curve' || anchors.some(a => distance(a.in, a.at) > .5 || distance(a.out, a.at) > .5)
    const index = (i: number) => curve ? 3 * i : i
    const points = curve ? curvePoints(anchors, kind === 'polygon') : anchors.map(a => a.at)
    let made: DrawingShape, list: DrawingShape[]
    if (original && continuing) {
      // A continued figure keeps its id, style and unified points; continued from its start, its arrows change ends.
      const old = figureAnchors(original).anchors.map(a => a.node), nodes = continuing.reversed ? [...old].reverse() : old
      const arrows = continuing.reversed && original.arrows !== 'both' ? (original.arrows === 'start' ? 'end' : original.arrows === 'end' ? 'start' : undefined) : original.arrows
      const placed: DrawingShape = placePoints({ ...original, kind: curve ? 'curve' : kind }, points, projection)
      if (arrows) placed.arrows = arrows; else delete placed.arrows
      made = withNodes(placed, points.map((_, i) => curve && i % 3 ? null : nodes[curve ? i / 3 : i] ?? null))
      list = shapes.map(s => s.id === made.id ? made : s)
    } else {
      made = curve ? shape('curve', points) : squared(shape(kind, points), projection)
      list = [...shapes, made]
    }
    // Points placed with the cable (or Alt) on other lines join them; each target is found again, as earlier joins add vertices.
    links0.forEach((target, i) => {
      if (!target || i >= anchors.length) return
      if ('self' in target) { list = link(list.map(s => s.id === made.id ? withUnit(s, false, projection) : s), { id: made.id, index: index(i) }, { id: made.id, index: index(target.self) }); return }
      const again = linkTarget(null, -1, target.at, .5, list.filter(s => s.id !== made.id))
      if (again) list = joinPoint(list, made.id, index(i), again)
    })
    if (change({ shapes: list })) { select(made.id); cancel() }
  }
  // A point of a curve with a single handle: that handle (screen), so a line joined there gets the mirrored one and the
  // curve goes on smoothly. Null for a point with no handle or with two.
  function singleHandle(target: { id: string; index: number } | null) {
    const s = target && shapes.find(item => item.id === target.id)
    if (!s || s.kind !== 'curve' || !isAnchor(target!.index)) return null
    const { anchors } = figureAnchors(s, screenPoints(s, projection)), a = anchors[target!.index / 3]
    if (!a) return null
    const hasIn = distance(a.in, a.at) > .5, hasOut = distance(a.out, a.at) > .5
    return hasIn !== hasOut ? { at: a.at, handle: hasIn ? a.in : a.out } : null
  }
  const mirrorOf = (h: { at: Position; handle: Position }) => ({ x: 2 * h.at.x - h.handle.x, y: 2 * h.at.y - h.handle.y })
  // Plumín: drawing goes on from an end of an open figure (its handles too; a handle on one side gets its mirror on the other).
  function continueFrom(base: DrawingShape, end: number) {
    const reversed = end === 0, { anchors } = figureAnchors(base, screenPoints(base, projection))
    const list = reversed ? [...anchors].reverse().map(a => ({ ...a, in: a.out, out: a.in })) : anchors
    const last = list.at(-1)!
    if (distance(last.out, last.at) <= .5 && distance(last.in, last.at) > .5) list[list.length - 1] = { ...last, out: { x: 2 * last.at.x - last.in.x, y: 2 * last.at.y - last.in.y } }
    pointStore?.set([])
    setContinuing({ id: base.id, reversed })
    setVertices(list.map(a => world(a.at))); setCurveHandles(list.map(a => ({ in: world(a.in), out: world(a.out) }))); setVertexLinks(list.map(() => null))
  }
  // Plumín: a new line that starts joined to point `index` of `base` (a curve's single handle there gets its mirror).
  function startJoined(base: DrawingShape, index: number) {
    const at = screenPoints(base, projection)[index]!, one = singleHandle({ id: base.id, index })
    pointStore?.set([]); select(null)
    setVertices([world(at)]); setCurveHandles([{ in: world(at), out: world(one ? mirrorOf(one) : at) }]); setVertexLinks([{ id: base.id, index, at, side: false }])
  }
  // «Línea medida»: the length of a side in metres (or screen px without a ruler); Mayús rounds it (1 cm, 10 cm, 1 m…).
  function sideLength(a: Position, b: Position, round: boolean) {
    const length = ruler ? ruler.length(world(a), world(b)) : distance(a, b)
    if (!round || !(length > 0)) return length
    const step = 10 ** Math.floor(Math.log10(Math.max(length, ruler ? .001 : 1)))
    return Math.max(step, Math.round(length / step) * step)
  }
  // The point at `length` from `from` towards `p` (Mayús: in steps of 15°).
  function atLength(from: Position, p: Position, length: number, shift: boolean) {
    const towards = shift ? angleSnap(from, p) : p, d = distance(from, towards)
    if (!d) return from
    const unit = { x: (towards.x - from.x) / d, y: (towards.y - from.y) / d }
    // Metres per screen px along that way (the Plano's scale changes with latitude).
    const probe = offset(from, unit.x * 100, unit.y * 100), perPx = ruler ? ruler.length(world(from), world(probe)) / 100 : 1
    const px = perPx > 0 ? length / perPx : d
    return offset(from, unit.x * px, unit.y * px)
  }
  // Plumín: the anchors of a figure taken by a click on side `index` (its two ends).
  function sideAnchors(base: DrawingShape, p: Position) {
    if (!pointFigure(base)) return []
    const { index } = sideAt(base, p), n = figureAnchors(base).anchors.length
    return index < 0 ? [] : [index, (index + 1) % n]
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
  // A curve is read along its drawn line (`points` its outline, `node` the point index of the end).
  function halfPoint(shape: DrawingShape, points: Position[], i: number, node = i) {
    const n = points.length, p = points[i]
    if (!isOpen(shape) || n < 2 || !p || (i !== 0 && i !== n - 1) || nodeOf(shape, node)) return null
    const ends = shapes.filter(s => s.id !== shape.id && isOpen(s) && !s.radii && s.points.length >= 2 && groupVisible(objects, s.id))
      .map(s => s.kind === 'curve' ? outlinePoints(s, projection) : screenPoints(s, projection)).flatMap(q => [[q[0]!, q[1]!], [q.at(-1)!, q.at(-2)!]] as const)
    const other = n > 2 && distance(points[i === 0 ? n - 1 : 0]!, p) < .5 ? points[i === 0 ? n - 2 : 1]
      : ends.find(([end]) => distance(end, p) < .5)?.[1]
    const unit = (q: Position | undefined) => { const d = q ? distance(p, q) : 0; return d ? { x: (q!.x - p.x) / d, y: (q!.y - p.y) / d } : null }
    const u = unit(points[i === 0 ? 1 : n - 2]), v = unit(other)
    if (!u || !v) return null
    // The dividing line runs between both directions (across them when they are opposite).
    const sum = Math.hypot(u.x + v.x, u.y + v.y), w = sum > 1e-6 ? { x: (u.x + v.x) / sum, y: (u.y + v.y) / sum } : { x: -u.y, y: u.x }
    const side = -w.y * u.x + w.x * u.y >= 0 ? 1 : 0, gap = side ? 2 : -2
    const c = { x: p.x - w.y * gap, y: p.y + w.x * gap }
    return (r: number) => `M${c.x + w.x * r},${c.y + w.y * r}A${r},${r} 0 0 ${side} ${c.x - w.x * r},${c.y - w.y * r}Z`
  }
  // With the cable (or Alt): the nearest point of any line or polygon (not this one's neighbours, nor a point already
  // unified with it), else the nearest side of any figure (of its own too, but the two sides that meet at it), where a new vertex makes a T.
  // `base` and `h`: the point being dragged (none while drawing a new line, which skips the figure being continued).
  function linkTarget(base: DrawingShape | null, h: number, p: Position, radius: number, list = shapes): LinkTarget | null {
    if (base && !joinable(base)) return null
    const own = base ? nodeOf(base, h) : null, n = base?.points.length ?? 0
    const near = !base ? [] : base.kind === 'polygon' ? [(h + n - 1) % n, h, (h + 1) % n] : [h - 1, h, h + 1]
    let best: LinkTarget | null = null, nearest = radius
    const others = list.filter(s => joinable(s) && groupVisible(objects, s.id))
    for (const s of others) screenPoints(s, projection).forEach((q, index) => {
      if ((s.kind === 'curve' && !isAnchor(index)) || (s.id === base?.id && near.includes(index)) || (own && nodeOf(s, index) === own)) return
      const d = distance(p, q)
      if (d <= nearest) { nearest = d; best = { id: s.id, index, at: q, side: false } }
    })
    // The points made on a circumference count as points.
    for (const s of others) if (s.radii && s.id !== base?.id) for (const q of markPoints(s, projection)) {
      const d = distance(p, q)
      if (d <= nearest) { nearest = d; best = { id: s.id, index: -1, at: q, side: false, ring: true } }
    }
    if (best) return best
    // A circle joins by its centre (above) and anywhere on its circumference.
    for (const s of others) if (s.radii) {
      if (s.id === base?.id) continue
      const { at, d } = nearestOnRing(s, p, projection)
      if (d <= nearest) { nearest = d; best = { id: s.id, index: -1, at, side: false, ring: true } }
    }
    // A T goes on the straight sides of lines and polygons (not on curves).
    for (const s of others) if (!s.radii && s.kind !== 'curve') {
      const q = screenPoints(s, projection), sides = s.kind === 'line' ? q.length - 1 : q.length
      for (let i = 0; i < sides; i++) {
        if (s.id === base?.id && (i === h || (i + 1) % q.length === h)) continue
        const a = q[i]!, b = q[(i + 1) % q.length]!, dx = b.x - a.x, dy = b.y - a.y
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))), at = offset(a, dx * t, dy * t), d = distance(p, at)
        if (d <= nearest) { nearest = d; best = { id: s.id, index: i, at, side: true } }
      }
    }
    // A circle dragged by its centre touches another circle by the edge, outside or inside it.
    if (!best && base?.radii && h === 0) {
      const tangent = tangentTarget(base, p, others, radius, projection)
      if (tangent) return { id: tangent.id, index: -1, at: tangent.centre, side: false, contact: tangent.contact }
    }
    return best
  }
  // Joins the dragged point `h` of `next` (already in its new place) to the target; both figures pass to metres.
  function linkTo(base: DrawingShape, next: DrawingShape, h: number, target: LinkTarget, list = shapes, groups = objects.groups) {
    let joined = joinPoint(list.map(s => s.id === base.id ? next : s), base.id, h, target)
    // Joining an end to a point of a curve with a single handle (or the other way round): the point without handles gets the
    // mirrored one, so the curve goes on smoothly.
    if (!target.side && !target.ring && !target.contact) joined = completedHandles(joined, { id: base.id, index: h }, target)
    change({ shapes: joined, groups })
  }
  function completedHandles(list: DrawingShape[], a: { id: string; index: number }, b: { id: string; index: number }) {
    const read = (ref: { id: string; index: number }) => {
      const item = list.find(s => s.id === ref.id), k = item && pointFigure(item) ? anchorNumber(item, ref.index) : null
      if (!item || k === null) return null
      const screenItem = { ...item, points: screenPoints(item, projection) }, { anchors, closed } = figureAnchors(screenItem), anchor = anchors[k]!
      const hasIn = distance(anchor.in, anchor.at) > .5, hasOut = distance(anchor.out, anchor.at) > .5
      // Only an end of an open figure can take a handle on its inner side.
      const side = closed ? null : k === 0 ? 'out' as const : k === anchors.length - 1 ? 'in' as const : null
      return { item, screenItem, anchors, closed, k, anchor, single: hasIn !== hasOut ? (hasIn ? anchor.in : anchor.out) : null, bare: !hasIn && !hasOut, side }
    }
    const pa = read(a), pb = read(b)
    if (!pa || !pb || pa.item.id === pb.item.id) return list
    const [from, to] = pa.single && pb.bare && pb.side ? [pa, pb] : pb.single && pa.bare && pa.side ? [pb, pa] : [null, null]
    if (!from || !to) return list
    const handle = { x: 2 * to.anchor.at.x - from.single!.x, y: 2 * to.anchor.at.y - from.single!.y }
    const next = fromAnchors(to.screenItem, to.anchors.map((anchor, k) => k === to.k ? { ...anchor, [to.side!]: handle } : anchor), to.closed)
    const placed = placePoints(next, next.points, projection)
    return list.map(s => s.id === placed.id ? placed : s)
  }
  // In `list`: point `h` of figure `id` goes to the target (a new vertex on a side) and is unified with it.
  function joinPoint(shapesIn: DrawingShape[], id: string, h: number, target: LinkTarget) {
    let list = shapesIn.map(s => s.id === id ? withUnit(s, false, projection) : s)
    const other = list.find(s => s.id === target.id)
    if (!other) return shapesIn
    let into = withUnit(other, false, projection), index = target.index
    // Borde con borde: both circles keep a contact where they touch.
    if (target.contact) return touch(list.map(item => item.id === into.id ? into : item), id, into.id, target.contact, projection)
    // On a circumference: the point goes there and the circle keeps its id among its ring.
    if (target.ring) {
      const mine = list.find(s => s.id === id)!, node = nodeOf(mine, h) ?? crypto.randomUUID()
      const placed = withNodes({ ...mine, points: mine.points.map((q, i) => i === h ? world(target.at) : q) }, mine.points.map((_, i) => i === h ? node : nodeOf(mine, i)))
      return list.map(s => s.id === id ? placed : s.id === into.id ? withRing(into, [...into.ring ?? [], node]) : s)
    }
    if (target.side) {
      index = target.index + 1
      into = spliceNodes({ ...into, kind: into.kind === 'rectangle' ? 'polygon' : into.kind, points: [...into.points.slice(0, index), world(target.at), ...into.points.slice(index)] }, index, 0, 1)
    }
    list = list.map(s => s.id === into.id ? into : s)
    // A T on a side of its own figure puts the new vertex before the dragged point too.
    if (target.side && target.id === id && h >= index) h++
    const mine = list.find(s => s.id === id)!, exact = list.find(s => s.id === target.id)!.points[index]!
    list = list.map(s => s.id === id ? { ...mine, points: mine.points.map((q, i) => i === h ? exact : q) } : s)
    return link(list, { id, index: h }, { id: target.id, index })
  }
  // Points a dragged vertex can join: its neighbours, and the other end of an open figure, which closes it.
  function joinTargets(base: DrawingShape, h: number) {
    const points = screenPoints(base, projection), n = points.length
    if (base.kind !== 'line' && base.kind !== 'polygon' && base.kind !== 'rectangle') return { close: undefined, neighbours: [] }
    const near = base.kind !== 'line' ? [(h + n - 1) % n, (h + 1) % n] : [h - 1, h + 1].filter(i => i >= 0 && i < n)
    return { close: base.kind === 'line' && n >= 4 && (h === 0 || h === n - 1) ? points[h === 0 ? n - 1 : 0] : undefined,
      neighbours: n > (base.kind === 'line' ? 2 : 3) ? near.map(i => points[i]!) : [] }
  }
  // A dragged point is pulled: without the cable (or Alt) only to its neighbours, which it merges with (the point goes away);
  // with it to the other end (to close) and to the points and sides it can join. Elsewhere points pile up where they are dropped.
  function magnet(current: Drag, p: Position, radius: number, linking: boolean) {
    // A point made on a circumference (only without the cable) is pulled to the other points of that circumference, to merge.
    if (current.initial && current.mark !== undefined && !linking) return markPoints(current.initial, projection).find((q, i) => i !== current.mark && distance(q, p) <= radius) ?? null
    if (!current.initial || current.handle === undefined) return null
    if (current.initial.kind === 'curve' && !isAnchor(current.handle)) return null
    const { close, neighbours } = joinTargets(current.initial, current.handle)
    if (!linking) return neighbours.find(q => distance(q, p) <= radius) ?? null
    return close && distance(close, p) <= radius ? close : linkTarget(current.initial, current.handle, p, radius)?.at ?? null
  }
  // A dragged point (not a whole figure nor a point on a circumference) also goes to the mesh when no point pulls it.
  // Imán a la malla: only when no other pull acts (points, Mayús, Alt…). A whole figure moves with its point nearest to where
  // it was taken on the mesh. Returns where the pointer counts as being.
  function pull(current: Drag, p: Position, radius: number, linking: boolean, shift = false) {
    if (current.initial && current.handle === undefined && current.mark === undefined) return gridMove(anchorsOf(current.initial), current.start, p, shift)?.p ?? null
    return magnet(current, p, radius, linking) ?? (current.initial && current.handle !== undefined && !shift ? gridSnap?.(p) ?? null : null)
  }
  // While drawing, the pointer is pulled to the last vertex (to finish); with the cable (or Alt) also to the first one (to close)
  // and to the points and sides of the other lines and of its own, which it joins.
  function drawMagnet(p: Position, shift = false, grid = true) {
    const mesh = grid && !shift ? gridSnap : undefined
    if (measuring) return measureMagnet(p)
    if (mode === 'circle' || squaring) return mesh?.(p) ?? null
    if (mode !== 'polyline' && !curving) return null
    const first = vertices.length >= 2 ? screen(vertices[0]!) : null, last = vertices.length >= 2 ? screen(vertices.at(-1)!) : null
    if (drawLinking && first && vertices.length >= 3 && distance(first, p) <= hitRadius) return first
    if (last && distance(last, p) <= hitRadius) return last
    const joined = drawLinking ? ownPoint(p, hitRadius)?.at ?? linkTarget(null, -1, p, hitRadius)?.at : undefined
    return joined ?? mesh?.(p) ?? null
  }
  // A new point of a line or circle: on the mesh when the Imán a la malla is on and no point pulls it (Mayús turns it off).
  const onGrid = (p: Position, shift = false) => (pointTool && !shift && gridSnap?.(p)) || p
  // Moving whole figures: the point of `points` nearest to where they were taken goes on the mesh (`at`), and the pointer with it.
  function gridMove(points: Position[], start: Position, p: Position, shift: boolean) {
    if (!gridSnap || shift || !points.length) return null
    // Whole cells from where it was taken: what was in the middle of a cell goes from middle to middle.
    if (gridGap) {
      const step = (d: number, gap: number) => gap > 0 ? Math.round(d / gap) * gap : d
      return { p: offset(start, step(p.x - start.x, gridGap.x), step(p.y - start.y, gridGap.y)), at: null }
    }
    const ref = points.reduce((a, b) => distance(a, start) <= distance(b, start) ? a : b), r = offset(ref, p.x - start.x, p.y - start.y), at = gridSnap(r)
    return at ? { p: offset(p, at.x - r.x, at.y - r.y), at } : null
  }
  const meshPoints = () => shapes.filter(s => selection.includes(s.id)).flatMap(anchorsOf)
  // The points of the line being drawn (but the last), where a new point can join it; else its sides (but the last one),
  // where the point makes a T (`side`: a vertex is put there first). A figure being continued only offers its points.
  function ownPoint(p: Position, radius: number) {
    let best: { self: number; at: Position; side?: true } | null = null, nearest = radius
    vertices.slice(0, -1).forEach((v, self) => { const at = screen(v), d = distance(p, at); if (d <= nearest) { nearest = d; best = { self, at } } })
    if (best) return best as { self: number; at: Position; side?: true } | null
    const q = vertices.map(screen)
    for (let i = 0; i < q.length - 2; i++) {
      const a = q[i]!, b = q[i + 1]!, dx = b.x - a.x, dy = b.y - a.y
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))), at = offset(a, dx * t, dy * t), d = distance(p, at)
      if (d <= nearest) { nearest = d; best = { self: i, at, side: true } }
    }
    return best as { self: number; at: Position; side?: true } | null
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
    return (points.length > 2 ? 'Total ' : '') + (ruler.format?.(total) ?? formatLength(total, ruler.units)) + bearing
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
  // Plumín, Ctrl while drawing: the new side keeps the previous one's line (straight on) and its length, each when within 8 px.
  function sameSide(p: Position) {
    if (vertices.length < 2) return p
    const a = screen(vertices.at(-2)!), b = screen(vertices.at(-1)!), length = distance(a, b)
    if (!(length > 0)) return p
    const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }, r = { x: p.x - b.x, y: p.y - b.y }
    const along = r.x * u.x + r.y * u.y, across = Math.abs(r.x * u.y - r.y * u.x)
    let q = along > 0 && across <= hitRadius ? offset(b, u.x * along, u.y * along) : p
    const d = distance(b, q)
    if (d > 0 && Math.abs(d - length) <= hitRadius) q = offset(b, (q.x - b.x) / d * length, (q.y - b.y) / d * length)
    return q
  }
  function edit(current: Drag, p: Position, shift: boolean): DrawingShape | null {
    const base = current.initial
    if (!base) {
      // Imán a la malla: the figure starts on the mesh point taken when pressing (`origin`).
      const start = current.origin ?? current.start
      if (vertices.length) return null
      // Cuadro: dragging draws a rectangle (Mayús: a square).
      if (squaring) return shape('rectangle', corners(start, shift ? squareEnd(start, p) : p))
      if (mode !== 'circle') return null
      const center = midpoint(start, p), radius = distance(start, p) / 2
      if (!shift) { delete current.locked; return ellipse(center, radius, radius) }
      if (!current.locked) {
        current.locked = p
        current.horizontal = Math.abs(p.x - start.x) >= Math.abs(p.y - start.y)
      }
      const lock = current.locked, fixedRadius = distance(start, lock) / 2
      const delta = current.horizontal ? p.y - lock.y : p.x - lock.x
      const other = Math.max(.5, fixedRadius + delta)
      return ellipse(midpoint(start, lock), current.horizontal ? fixedRadius : other, current.horizontal ? other : fixedRadius)
    }
    if (current.mark !== undefined && base.radii) {
      const angle = Math.round(ringAngle(base, p, projection) * 180 / Math.PI * 100) / 100
      return { ...base, marks: (base.marks ?? []).map((a, i) => i === current.mark ? angle : a) }
    }
    const index = current.handle
    const points = screenPoints(base, projection)
    if (index === undefined) return placePoints(base, points.map(q => offset(q, p.x - current.start.x, p.y - current.start.y)), projection)
    // A curve: an anchor carries its handles (and slides on a circumference it is joined to); a handle mirrors the other
    // one of its anchor unless Alt is held.
    if (base.kind === 'curve') {
      if (!isAnchor(index)) return placePoints(base, moveControl(points, index, p, !current.alt && mirrored(points, index, pairedControl(points, index))), projection)
      // Shift + drag on an anchor pulls its handles out of it (both alike), as when it was drawn.
      if (shift) {
        const n = points.length, closed = !isOpen(base), out = index + 1 < n ? index + 1 : closed ? 0 : -1, back = index > 0 ? index - 1 : closed ? n - 1 : -1
        return placePoints(base, out >= 0 ? moveControl(points, out, p, true) : moveControl(points, back, p, true), projection)
      }
      const node = nodeOf(base, index), circle = node ? shapes.find(s => s.radii && s.ring?.includes(node)) : undefined
      return placePoints(base, moveAnchor(points, index, circle ? nearestOnRing(circle, p, projection).at : p), projection)
    }
    // Shift: an end keeps its side in steps of 15° from the screen axes; a vertex between two others gets a light pull (cornerSnap).
    const n = points.length, closed = base.kind === 'polygon'
    const before = index > 0 ? points[index - 1] : closed ? points[n - 1] : undefined, after = index < n - 1 ? points[index + 1] : closed ? points[0] : undefined
    let at = !shift ? p : before && after ? cornerSnap(before, after, p) : before ?? after ? angleSnap((before ?? after)!, p) : p
    // A point joined on a circumference slides along it.
    const node = nodeOf(base, index), circle = node ? shapes.find(s => s.radii && s.ring?.includes(node)) : undefined
    if (circle) at = nearestOnRing(circle, at, projection).at
    return placePoints(base.kind === 'rectangle' ? { ...base, kind: 'polygon' as const } : base, points.map((q, i) => i === index ? at : q), projection)
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    // With the figure menu open, a press elsewhere on the canvas only closes it (the menu cannot see it: drawing tools keep the pointer).
    if (menu) { e.preventDefault(); setMenu(null); return }
    if (suspended || !e.isPrimary) { drag.current = null; setPreview(null); setHover(null); return }
    const touch = e.pointerType === 'touch'
    setTouchInput(touch)
    if (e.button !== 0) return
    lastPoint.current = coords(e)
    // «Desconectar»: a click separates the unified point under it.
    if (unplugging) {
      e.preventDefault(); e.stopPropagation()
      const separated = separateAt(coords(e), touch ? touchHitRadius : hitRadius)
      if (separated) change(separated)
      return
    }
    // «Añadir vértice»: a click on a line puts a vertex there.
    if (addingVertex) { e.preventDefault(); e.stopPropagation(); addVertexAt(coords(e), touch ? touchHitRadius : hitRadius); return }
    const target = e.target as Element, id = target.closest('[data-shape]')?.getAttribute('data-shape')
    // With the Polilínea tool and the cable (or Alt held), a click on a line (not on its points) starts a new line joined there.
    const startsLine = linesMode && (connect || e.altKey) && Boolean(target.closest('[data-shape]')) && !target.closest('[data-handle],[data-mark]')
    const p = coords(e)
    let initial = startsLine ? undefined : shapes.find(s => s.id === id)
    // Polilínea: an arrow head (wider than the line) takes its end.
    if (!initial && !startsLine && pointsMode) initial = shapes.find(s => groupVisible(objects, s.id) && !locked.has(s.id) && pointsFigure(s) && arrowTip(s, p))
    // With several selected, dragging any of their figures or strokes moves them all; Ctrl + click takes one out.
    const member = target.closest('[data-group-member]')?.getAttribute('data-group-member') ?? (initial && group.some(item => item.id === initial!.id) ? initial.id : null)
    if (editing && moveSelection && member && !target.closest('[data-handle],[data-rotate]')) {
      e.preventDefault(); e.stopPropagation(); root.current?.focus({ preventScroll: true })
      if (e.ctrlKey || e.metaKey) { selectMany(selection.filter(id => id !== member)); return }
      groupDrag.current = { id: e.pointerId, start: p }; setGrabbing(true); e.currentTarget.setPointerCapture(e.pointerId); return
    }
    if (!creating && !initial) return
    e.preventDefault(); e.stopPropagation(); root.current?.focus({ preventScroll: true })
    // Plumín: a press on empty space (without Alt or the connector) draws a selection rectangle; a click there deselects.
    if (curving && !vertices.length && !initial && !startsLine && !(e.altKey || connect)) {
      // Ctrl + click on a stroke of the Lápiz adds it to the selection or takes it out.
      const stroke = (e.ctrlKey || e.metaKey) ? strokeNear(p, touch ? touchHitRadius : hitRadius) : undefined
      if (stroke) { selectMany(selection.includes(stroke.id) ? selection.filter(item => item !== stroke.id) : [...selection, stroke.id]); return }
      box.current = { id: e.pointerId, start: p, additive: e.ctrlKey || e.metaKey }; e.currentTarget.setPointerCapture(e.pointerId); return
    }
    // Cuadro and Circunferencia: a press away from the figure just made starts another one (the Plumín only gets here to draw).
    if (held && !initial) { select(null); pointStore?.set([]) }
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
    const index = target.closest('[data-handle]')?.getAttribute('data-handle'), markIndex = target.closest('[data-mark]')?.getAttribute('data-mark')
    let mark = markIndex == null || !initial?.radii ? undefined : Number(markIndex)
    if (pointsMode && !(connect || e.altKey) && mark === undefined) {
      const near = grabbableNear(p, touch ? touchHitRadius : hitRadius)
      if (near?.mark !== undefined) { initial = near.shape; mark = near.mark }
    }
    const markTaken = mark !== undefined
    const adding = pointsMode && (e.ctrlKey || e.metaKey)
    if (grab && initial && !adding) select(initial.id)
    let handle = index == null || markTaken ? undefined : Number(index)
    // By touch, or pressing near a point of a figure not chosen yet (its points are not handles yet), the nearest point is taken.
    if (grab && initial && handle === undefined && mark === undefined && ((touch && initial.id === selected) || (pointsMode && pointsFigure(initial)))) {
      let nearest = touch ? touchHitRadius : hitRadius
      editHandles(initial).forEach((vertex, i) => {
        if (initial!.kind === 'curve' && !isAnchor(i) && initial!.id !== selected) return
        const d = distance(p, vertex)
        if (d <= nearest) { nearest = d; handle = i }
      })
      markPoints(initial, projection).forEach((q, i) => {
        const d = distance(p, q)
        if (d <= nearest) { nearest = d; handle = undefined; mark = i }
      })
      if (handle === undefined && mark === undefined) handle = arrowTip(initial, p)?.index
    }
    // Plumín: Ctrl + click on a side adds its two points to the chosen ones or takes them out.
    if (curving && pointsMode && initial && handle === undefined && mark === undefined && adding) { sideClicked(initial, p, true); return }
    // With the cable (or Alt held) a unified point is taken out alone: only this line's point moves.
    const detach = grab && initial && handle !== undefined && (connect || e.altKey) && Boolean(nodeOf(initial, handle))
    const split = Boolean(grab && initial && handle !== undefined && (connect || e.altKey) && !detach && splitFigure(initial!, handle!))
    setSplitRest([])
    // Plumín: dragging one of several chosen points moves them all (not with the connector, which joins or takes a point out).
    const anchorGrabbed = grab && initial && handle !== undefined && curving && pointsFigure(initial) ? anchorNumber(initial, handle) : null
    const together = anchorGrabbed !== null && !adding && !(connect || e.altKey) && chosenPoints.length > 1
      && chosenPoints.some(q => q.id === initial!.id && q.anchor === anchorGrabbed) ? chosenPoints : undefined
    // A chosen side (both its points chosen) dragged by its line moves the chosen points, not the whole figure.
    const sideChosen = !together && grab && initial && curving && pointsFigure(initial) && handle === undefined && mark === undefined && !adding && !(connect || e.altKey)
      && sideAnchors(initial, p).length === 2 && sideAnchors(initial, p).every(k => chosenPoints.some(q => q.id === initial!.id && q.anchor === k)) ? chosenPoints : undefined
    const current: Drag = { id: e.pointerId, start: p, points: together ?? sideChosen, origin: !grab || !initial ? onGrid(p, e.shiftKey) : undefined, started: performance.now(), tolerance: touch ? touchDragThreshold : 4,
      initial: grab ? (detach ? unlinkPoint([initial!], initial!.id, handle!)[0] : initial) : undefined, handle, detach, split, mark,
      // Pressing the line selects the figure and dragging it moves it; with the Polilínea tool a double click there adds a vertex.
      still: grab && handle === undefined && mark === undefined }
    drag.current = current
    if (current.initial) setGrabbing(true)
    clearTimeout(holdTimer.current)
    if (mode === 'circle' && !vertices.length && !current.initial) {
      holdTimer.current = setTimeout(() => {
        if (drag.current === current && lastPoint.current) { setPreview(edit(current, onGrid(lastPoint.current, shiftRef.current), false)); if (mode === 'circle') setOrigin(current.origin ?? current.start) }
      }, holdTime)
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  // Vertex `i` of a line (not an end) or of a polygon or rectangle, split: a line gives two (the first keeps the figure),
  // a closed figure opens there into one line. `ends`: the new ends at the vertex, with the next point of their side.
  function splitFigure(base: DrawingShape, i: number) {
    const points = screenPoints(base, projection), n = points.length, at = points[i]!
    if (base.radii || base.kind === 'curve' || n < 3 || (base.kind === 'line' && (i === 0 || i === n - 1))) return null
    if (base.kind === 'line') {
      const first = withNodes(placePoints(base, points.slice(0, i + 1), projection), sliceNodes(base, 0, i))
      const second = withNodes(placePoints({ ...base, id: crypto.randomUUID() }, points.slice(i), projection), sliceNodes(base, i, n - 1))
      return { pieces: [first, second], ends: [{ piece: 0, index: i, towards: points[i - 1]! }, { piece: 1, index: 0, towards: points[i + 1]! }] }
    }
    const ring = [...points.slice(i), ...points.slice(0, i)], nodes = points.map((_, k) => nodeOf(base, (k + i) % n))
    const open = withNodes(placePoints({ ...base, kind: 'line' as const }, [at, ...ring.slice(1), at], projection), [...nodes, nodes[0]!])
    return { pieces: [open], ends: [{ piece: 0, index: 0, towards: ring[1]! }, { piece: 0, index: n, towards: ring[n - 1]! }] }
  }
  // New figures of a split go into the groups of the figure they come from.
  function groupsWith(from: string, ids: string[]) {
    return ids.length ? objects.groups?.map(g => g.members.includes(from) ? { ...g, members: [...g.members, ...ids] } : g) : objects.groups
  }
  // «Desconectar»: the vertex nearest to `p` within `radius` comes apart completely: every line unified there is separated and
  // every figure that passes through it is split or opened there. Null when there is nothing to separate.
  // With Polilínea or Circunferencia: the point nearest to `p` that a press takes (vertex, centre or point made on a circumference).
  // An arrowed end is taken anywhere on its head (the head covers the last stretch of the line).
  // Plumín: every figure with its chosen points moved by the pointer's travel (anchors carry their handles); the dragged one is
  // pulled to the mesh (Mayús: not). Points joined to others take them along when the change is applied.
  function pointsMoved(current: Drag, p: Position, shift: boolean) {
    const from = current.handle === undefined ? current.start : screenPoints(current.initial!, projection)[current.handle]!, to = onGrid(offset(from, p.x - current.start.x, p.y - current.start.y), shift)
    return moveChosen(current.points!, to.x - from.x, to.y - from.y)
  }
  function moveChosen(refs: PointRef[], dx: number, dy: number) {
    return shapes.map(item => {
      const mine = new Set(refs.filter(q => q.id === item.id).map(q => q.anchor))
      if (!mine.size) return item
      const screenItem = { ...item, points: screenPoints(item, projection) }, { anchors, closed } = figureAnchors(screenItem)
      const move = (q: Position) => offset(q, dx, dy)
      const next = fromAnchors(screenItem, anchors.map((a, k) => mine.has(k) ? { ...a, at: move(a.at), in: move(a.in), out: move(a.out) } : a), closed)
      return placePoints(next, next.points, projection)
    })
  }
  // The stroke of the Lápiz whose line passes nearest to `p`, within `radius` of its edge (locked or hidden ones are left out).
  function strokeNear(p: Position, radius: number) {
    let best: { id: string; d: number } | undefined
    for (const path of ink) {
      if (locked.has(path.id) || !groupVisible(objects, path.id)) continue
      const points = screenPoints(path, projection)
      if (!points.length) continue
      const d = points.length === 1 ? distance(points[0]!, p) : nearestOnPolyline(points, false, p).d
      if (d <= radius + path.width / 2 && (!best || d < best.d)) best = { id: path.id, d }
    }
    return best
  }
  function arrowTip(s: DrawingShape, p: Position) {
    if (!s.arrows || !isOpen(s)) return null
    const points = screenPoints(s, projection), heads = arrowHeads(s.kind === 'curve' ? outlinePoints(s, projection) : points, s.arrows, s.width)
    const inside = ([a, b, c]: Position[]) => {
      const side = (u: Position, v: Position) => (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x)
      const d1 = side(a!, b!), d2 = side(b!, c!), d3 = side(c!, a!)
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))
    }
    const head = heads.find(inside)
    if (!head) return null
    const index = distance(head[0]!, points[0]!) < .5 ? 0 : points.length - 1
    return { index, at: points[index]! }
  }
  function grabbableNear(p: Position, radius: number) {
    let best = radius, found: { shape: DrawingShape; at: Position; handle?: number; mark?: number } | null = null
    const figures = shapes.filter(s => groupVisible(objects, s.id) && pointsFigure(s))
    // The handles of a curve are only taken while it is the one being edited.
    for (const s of figures) screenPoints(s, projection).forEach((q, i) => { if (s.kind === 'curve' && !isAnchor(i) && s.id !== selected) return; const d = distance(p, q); if (d <= best) { best = d; found = { shape: s, at: q, handle: i } } })
    // A point made on a circumference wins over the end of a line joined there.
    for (const s of figures) markPoints(s, projection).forEach((q, i) => { const d = distance(p, q); if (d <= best + .5) { best = Math.min(best, d); found = { shape: s, at: q, mark: i } } })
    if (!found) for (const s of figures) { const tip = arrowTip(s, p); if (tip) { found = { shape: s, at: tip.at, handle: tip.index }; break } }
    return found as { shape: DrawingShape; at: Position; handle?: number; mark?: number } | null
  }
  // The points of a figure that join others: a curve's anchors, every point of the rest.
  function anchorsOf(s: DrawingShape) { const q = screenPoints(s, projection); return s.kind === 'curve' ? q.filter((_, i) => isAnchor(i)) : q }
  function vertexNear(p: Position, radius: number) {
    let best = radius, at: Position | null = null
    for (const s of shapes) if (groupVisible(objects, s.id)) for (const q of [...anchorsOf(s), ...markPoints(s, projection), ...contactPoints(s, projection)]) { const d = distance(p, q); if (d <= best) { best = d; at = q } }
    return at
  }
  function separateAt(p: Position, radius: number) {
    const at = vertexNear(p, radius)
    if (!at) return null
    const near = (q: Position) => distance(q, at!) < .5
    // A point made on a circumference goes away.
    let list = shapes.map(s => { const marks = markPoints(s, projection); return marks.some(near) ? { ...s, marks: s.marks!.filter((_, i) => !near(marks[i]!)) } : s }), groups = objects.groups
    for (const s of shapes) screenPoints(s, projection).forEach((q, i) => { const node = nodeOf(s, i); if (node && near(q)) list = unlinkNode(list, node) })
    // Two circles touching there come apart.
    for (const s of shapes) contactPoints(s, projection).forEach((q, i) => { if (near(q)) list = unlinkNode(list, s.contacts![i]!.node) })
    list = list.flatMap(s => {
      if (s.radii || !groupVisible(objects, s.id)) return [s]
      const i = screenPoints(s, projection).findIndex((q, k) => near(q) && (s.kind !== 'curve' || isAnchor(k)))
      // A curve comes apart at that point with its handles (an open one in two, a closed one opens there).
      const split = i < 0 ? null : s.kind === 'curve' ? (pieces => pieces && { pieces })(cutShape(s, at!, projection)) : splitFigure(s, i)
      if (!split) return [s]
      const added = split.pieces.filter(piece => piece.id !== s.id).map(piece => piece.id)
      if (added.length) groups = groups?.map(g => g.members.includes(s.id) ? { ...g, members: [...g.members, ...added] } : g)
      return split.pieces
    })
    return list.every((s, i) => s === shapes[i]) && list.length === shapes.length ? null : { shapes: list.map(s => s.marks?.length === 0 ? (({ marks: _, ...rest }) => rest)(s) : s), groups }
  }
  // The side of a line, polygon or rectangle nearest to `p`: its first point and the distance.
  function sideAt(base: DrawingShape, p: Position) {
    let best = Infinity, index = -1, at = p
    if (base.radii) { const ring = nearestOnRing(base, p, projection); return { index, best: ring.d, at: ring.at } }
    if (base.kind === 'curve') { const near = nearestOnCurve(screenPoints(base, projection), p); return { index: near.k, best: near.d, at: near.at, t: near.t } }
    const points = screenPoints(base, projection)
    for (let i = 0; i < points.length - (base.kind === 'line' ? 1 : 0); i++) {
      const a = points[i]!, b = points[(i + 1) % points.length]!, dx = b.x - a.x, dy = b.y - a.y
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      const d = distance(p, offset(a, dx * t, dy * t))
      if (d < best) { best = d; index = i; at = offset(a, dx * t, dy * t) }
    }
    return { index, best, at }
  }
  // «Añadir vértice» away from a selection: on the nearest line within `radius`.
  function addVertexAt(p: Position, radius: number) {
    const found = sideNear(p, radius)
    if (found) insertVertex(found.shape, p, radius)
  }
  // The line, side of a polygon or circumference within `radius` of `p` where a vertex can go, and the point there.
  function sideNear(p: Position, radius: number) {
    let found: { shape: DrawingShape; at: Position } | null = null, nearest = radius
    for (const s of shapes) if (groupVisible(objects, s.id) && (s.radii || (s.kind !== 'ellipse' && s.points.length < INPUT_BUDGETS.strokePoints))) {
      const { best, at } = sideAt(s, p)
      if (best <= nearest) { nearest = best; found = { shape: s, at } }
    }
    return found
  }
  function insertVertex(base: DrawingShape, p: Position, radius: number) {
    // On a circle: a point made on its circumference.
    if (base.radii) {
      if (nearestOnRing(base, p, projection).d > radius) return
      const angle = Math.round(ringAngle(base, p, projection) * 180 / Math.PI * 100) / 100
      change({ shapes: shapes.map(s => s === base ? { ...s, marks: [...s.marks ?? [], angle] } : s) }); return
    }
    if (base.kind === 'ellipse' || base.points.length >= INPUT_BUDGETS.strokePoints) return
    const { index, best, t } = sideAt(base, p) as ReturnType<typeof sideAt> & { t?: number }, points = screenPoints(base, projection)
    if (best > radius) return
    // A curve: its segment splits there without changing shape (a new anchor with its two handles).
    if (base.kind === 'curve') {
      const next = spliceNodes(placePoints(base, splitCurve(points, index, t ?? .5), projection), 3 * index + 1, 2, 5)
      change({ shapes: shapes.map(s => s === base ? next : s) }); return
    }
    points.splice(index + 1, 0, p)
    const next = spliceNodes(placePoints({ ...base, kind: base.kind === 'rectangle' ? 'polygon' : base.kind }, points, projection), index + 1, 0, 1)
    change({ shapes: shapes.map(s => s === base ? next : s) })
  }
  // A point made on a circumference dropped on another one of it: it goes away, and the lines joined at it go to the other
  // point and are unified with the lines joined there.
  function mergeMark(circle: DrawingShape, from: number, to: number) {
    const marks = circle.marks ?? []
    const list = syncRings(shapes.map(s => s.id === circle.id ? { ...circle, marks: marks.map((a, i) => i === from ? marks[to]! : a) } : s), shapes, projection)
    const now = list.find(s => s.id === circle.id)!, at = markPoints(now, projection)[to]!
    const there = (now.ring ?? []).filter(node => list.some(s => screenPoints(s, projection).some((q, i) => nodeOf(s, i) === node && distance(q, at) < .5)))
    const keep = there[0], gone = new Set(there.slice(1))
    return list.map(s => {
      let next = s.nodes?.some(node => node && gone.has(node)) ? withNodes(s, s.points.map((_, i) => { const node = nodeOf(s, i); return node && gone.has(node) ? keep! : node })) : s
      if (s.id === circle.id) next = { ...withRing(next, (next.ring ?? []).filter(node => !gone.has(node))), marks: marks.filter((_, i) => i !== from) }
      return next.marks?.length === 0 ? (({ marks: _, ...rest }) => rest)(next) : next
    })
  }
  // Plumín. A line starts with Alt (or the connector): a click places a point; a drag draws the first side of a «línea medida»,
  // whose next sides all have its length. Then each click places a point and a drag pulls out its handles (both alike; with Alt
  // only the one that goes on), the point before it, if it had none, getting one towards it. It finishes on its last point or
  // with Enter; with Alt (or the connector) it closes on its first point, or ends joined on a point or side of another figure.
  function addAnchor(current: Drag, p: Position, moved: boolean, alt: boolean, shift: boolean, radius: number, ctrl = false) {
    const s0 = current.start, linking = connect || alt
    setPulling(null)
    if (vertices.length && !moved) {
      const first = distance(s0, screen(vertices[0]!)), last = distance(s0, screen(vertices.at(-1)!))
      if (vertices.length === 1 && first <= radius) { cancel(); return }
      if (vertices.length >= 3 && first <= radius && first <= last && linking) { finish('polygon'); return }
      if (vertices.length >= 2 && last <= radius) { finish('line'); return }
    }
    if (vertices.length >= INPUT_BUDGETS.strokePoints / 3) { warn('Se ha alcanzado el máximo de vértices.'); return }
    // Alt (or the connector) + drag from nothing: the first side of a «línea medida» (Mayús rounds its length).
    if (!vertices.length && moved) {
      const from = onGrid(s0, shift), length = sideLength(from, p, shift), to = atLength(from, p, length, false)
      if (!(length > 0) || distance(from, to) < 1) return
      setMeasured(length); setVertexLinks([null, null])
      setVertices([world(from), world(to)]); setCurveHandles([{ in: world(from), out: world(from) }, { in: world(to), out: world(to) }]); setHover(null)
      return
    }
    // With Alt (or the cable) the point joins the point or line under it.
    const target: VertexLink | null = linking && !(alt && moved) ? ownPoint(s0, radius) ?? linkTarget(null, -1, s0, radius) : null
    const free = measured !== null && vertices.length ? atLength(screen(vertices.at(-1)!), s0, measured, shift)
      : ctrl && !moved && vertices.length >= 2 ? sameSide(s0) : shift && !moved && vertices.length ? sideSnap(s0) : onGrid(s0, shift)
    const at = target?.at ?? free
    const links = vertices.map((_, i) => vertexLinks[i] ?? null)
    const handles: Handles[] = vertices.map((v, i) => curveHandles[i] ?? { in: v, out: v })
    if (target && 'self' in target && target.side) {
      // A T on a side of the line being drawn: a point goes there and the new point joins it; later links move up one.
      const index = target.self + 1, w = world(at)
      const shifted = links.map(l => l && 'self' in l && l.self >= index ? { ...l, self: l.self + 1 } : l)
      const nextLinks = [...shifted.slice(0, index), null, ...shifted.slice(index), { self: index, at }]
      const nextPoints = [...vertices.slice(0, index), w, ...vertices.slice(index), w]
      const nextHandles = [...handles.slice(0, index), { in: w, out: w }, ...handles.slice(index), { in: w, out: w }]
      if (vertices.length) { finish('line', nextPoints, nextHandles, nextLinks); return }
      setVertexLinks(nextLinks); setVertices(nextPoints); setCurveHandles(nextHandles); setHover(null)
      return
    }
    // Pulled back onto the point, the handles go away (as when a handle is dropped on its point).
    const pulled = moved && measured === null && vertices.length > 0 && distance(p, at) > radius
    const one = target && !('self' in target) ? singleHandle(target) : null
    const out = pulled ? p : !vertices.length && one ? mirrorOf(one) : at
    const back = pulled && !alt ? { x: 2 * at.x - p.x, y: 2 * at.y - p.y } : vertices.length && one ? mirrorOf(one) : at
    const previous = handles.at(-1), before = vertices.at(-1)
    if (pulled && vertices.length === 1 && previous && before && distance(screen(previous.out), screen(before)) <= .5) {
      // Only the first point: the side gets a handle at its start too, a third of the way towards the new point's handle.
      const b = screen(before)
      handles[handles.length - 1] = { ...previous, out: world({ x: b.x + (back.x - b.x) / 3, y: b.y + (back.y - b.y) / 3 }) }
    }
    const nextLinks = [...links, target], nextPoints = [...vertices, world(at)], nextHandles = [...handles, { in: world(back), out: world(out) }]
    // Joined on another point or side while drawing: the line ends there.
    if (target && vertices.length) { finish('line', nextPoints, nextHandles, nextLinks); return }
    setVertexLinks(nextLinks); setVertices(nextPoints); setCurveHandles(nextHandles); setHover(null)
  }
  // Plumín: a click on a point chooses it (Ctrl adds it or takes it out). With Alt (or the connector) an end continues its line
  // and any other point starts a new line joined there.
  function pointClicked(base: DrawingShape, handle: number, e: PointerEvent<SVGSVGElement>) {
    const k = anchorNumber(base, handle)!, chosen = chosenPoints.some(q => q.id === base.id && q.anchor === k)
    if (e.ctrlKey || e.metaKey) {
      pointStore?.set(chosen ? chosenPoints.filter(q => q.id !== base.id || q.anchor !== k) : [...chosenPoints, { id: base.id, anchor: k }])
      if (!chosen && !selection.includes(base.id)) selectMany([...selection, base.id])
      return
    }
    if (connect || e.altKey) {
      const n = figureAnchors(base).anchors.length
      if (isOpen(base) && (k === 0 || k === n - 1)) continueFrom(base, k); else startJoined(base, handle)
      return
    }
    pointStore?.set([{ id: base.id, anchor: k }])
  }
  // Plumín: a click on a side chooses its two points (Ctrl adds them or takes them out).
  function sideClicked(base: DrawingShape, p: Position, additive: boolean) {
    const ends = sideAnchors(base, p).map(anchor => ({ id: base.id, anchor }))
    if (!ends.length) return
    if (!additive) { pointStore?.set(ends); return }
    const has = (q: { id: string; anchor: number }) => chosenPoints.some(c => c.id === q.id && c.anchor === q.anchor)
    pointStore?.set(ends.every(has) ? chosenPoints.filter(c => !ends.some(q => q.id === c.id && q.anchor === c.anchor)) : [...chosenPoints, ...ends.filter(q => !has(q))])
    if (!selection.includes(base.id)) selectMany([...selection, base.id])
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    setGrabbing(false)
    if (box.current?.id === e.pointerId) {
      const current = box.current, p = coords(e)
      box.current = null; setMarquee(null)
      if (distance(current.start, p) > 4) {
        // As with the Selector: what the rectangle touches, and a figure joined to others whole.
        const area = eraserBox(current.start, p)
        const ids = [...rectangleHits(area, ink, objects, projection), ...pinOutlines.filter(({ points }) => points.some(q => q.x >= area.left) && points.some(q => q.x <= area.right)
          && points.some(q => q.y >= area.top) && points.some(q => q.y <= area.bottom)).map(pin => pin.id)]
        const whole = ids.flatMap(id => [...connected(shapes, id)])
        selectMany(current.additive ? [...selection, ...whole] : whole)
      } else if (!current.additive) { select(null); pointStore?.set([]) }
      return
    }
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
    setOrigin(null)
    // Plumín: a click on a point chooses it (Ctrl adds it or takes it out); with the connector a new line starts joined there.
    const pointClick = current.initial && !moved && linesMode && current.handle !== undefined && current.mark === undefined
      && pointFigure(current.initial) && anchorNumber(current.initial, current.handle) !== null
    setPointsMove(null)
    if (current.points && moved) { change({ shapes: pointsMoved(current, p, e.shiftKey) }); return }
    if (pointClick) { pointClicked(shapes.find(item => item.id === current.initial!.id) ?? current.initial!, current.handle!, e); return }
    // With the connector, a click on a point made on a circumference starts a new line joined there.
    const startHere = Boolean(current.initial) && !moved && current.mark !== undefined && linesMode && (connect || e.altKey)
    if (startHere) select(null)
    else if (current.initial) {
      const base = current.initial
      if (!moved) {
        if (curving && pointsMode && current.still && pointFigure(base)) sideClicked(shapes.find(item => item.id === base.id) ?? base, current.start, false)
        const last = lastTap.current
        if (last && last.id === base.id && performance.now() - last.time < 400 && distance(last.p, p) < radius && last.handle === current.handle) {
          // A double click on a rectangle adds a vertex there (not with the Plumín: the connector does it).
          if (current.still && !curving && base.kind === 'rectangle') insertVertex(base, p, radius)
          lastTap.current = null
        } else lastTap.current = { time: performance.now(), id: base.id, p, handle: current.handle }
        return
      }
      setSplitRest([])
      // A split figure: its other part joins the figures, in the same groups.
      const pool = current.rest ? shapes.flatMap(s => s.id === base.id ? [s, ...current.rest!] : [s]) : shapes
      const groups = current.rest ? groupsWith(base.id, current.rest.map(item => item.id)) : objects.groups
      current.alt = e.altKey
      // A curve's handle never joins anything (Alt only breaks its symmetry).
      const linking = (connect || e.altKey) && !(base.kind === 'curve' && current.handle !== undefined && !isAnchor(current.handle))
      // With the cable (or Alt) the points made on a circumference do not move.
      if (current.mark !== undefined && linking) return
      if (current.mark !== undefined && base.radii) {
        const onto = markPoints(base, projection).findIndex((q, i) => i !== current.mark && distance(q, p) <= radius)
        if (onto >= 0) { change({ shapes: mergeMark(base, current.mark, onto) }); return }
      }
      // A line of two points (straight or curved): dropping one end on the other takes the line away.
      if (!linking && current.handle !== undefined && isOpen(base) && (base.kind !== 'curve' || isAnchor(current.handle))) {
        const ends = screenPoints(base, projection), last = ends.length - 1
        if (anchorsOf(base).length === 2 && (current.handle === 0 || current.handle === last) && distance(ends[current.handle === 0 ? last : 0]!, p) <= radius) {
          const gone = new Set([base.id])
          const { labels: keptLabels, groups: keptGroups, locked: keptLocked } = removeDrawingReferences({ ...objects, groups }, gone)
          change({ shapes: pool.filter(s => s.id !== base.id), labels: keptLabels, groups: keptGroups, locked: keptLocked }); select(null); return
        }
      }
      const to = pull(current, p, radius, linking, e.shiftKey) ?? p
      let next = edit(current, to, e.shiftKey)!
      // A handle dropped on its own point goes away (it can be pulled out again).
      if (base.kind === 'curve' && current.handle !== undefined && !isAnchor(current.handle)) {
        const q = screenPoints(next, projection), a = q[anchorOf(q, current.handle)]!
        if (distance(q[current.handle]!, a) <= radius) next = placePoints(next, q.map((v, i) => i === current.handle ? a : v), projection)
      }
      const points = screenPoints(next, projection), h = current.handle
      if (h !== undefined) {
        // Without the cable (or Alt) dropping a vertex on a neighbour merges them. With it, dropping one end of an open figure
        // on the other end closes it, and dropping it on another point or on a side joins them (the merged point keeps the unified point of either).
        const { close, neighbours } = joinTargets(base, h), n = points.length
        const keep = (survivor: number) => { const node = nodeOf(next, h) ?? nodeOf(next, survivor); next = spliceNodes(next, h, 1); if (node) next = withNodes(next, next.points.map((_, i) => i === (survivor > h ? survivor - 1 : survivor) ? node : nodeOf(next, i))) }
        const neighbour = neighbours.findIndex(q => distance(q, p) <= radius)
        if (linking && close && distance(close, p) <= radius) { const survivor = h === 0 ? n - 1 : 0; points.splice(h, 1); next = placePoints({ ...next, kind: 'polygon' as const }, points, projection); keep(survivor) }
        else if (!linking && neighbour >= 0) {
          const index = base.kind !== 'line' ? [(h + n - 1) % n, (h + 1) % n][neighbour]! : [h - 1, h + 1].filter(i => i >= 0 && i < n)[neighbour]!
          points.splice(h, 1); next = placePoints(next, points, projection); keep(index)
        } else if (linking) {
          const target = linkTarget(base, h, p, radius)
          if (target) { linkTo(base, next, h, target, pool, groups); return }
        }
      }
      next = squared(next, projection)
      // A curve left without handles is a line or a polygon again.
      if (next.kind === 'curve') { const { anchors, closed } = figureAnchors(next); next = fromAnchors(next, anchors, closed) }
      const dx = to.x - current.start.x, dy = to.y - current.start.y
      change({ shapes: pool.map(s => s.id === base.id ? next : s), groups,
        labels: current.handle === undefined && current.mark === undefined ? labels.map(l => l.owner === base.id ? { ...l, point: world(offset(screen(l.point), dx, dy)) } : l) : labels })
      return
    }
    if (pick) { if (!moved) pick(world(p), p); return }
    if (measuring) { if (!moved) addMeasurePoint(p, e.shiftKey, radius); return }
    if (!startHere && pointTool && !curving && !vertices.length && (squaring ? moved : performance.now() - current.started >= holdTime)) {
      // Released back on its starting point, a circle by its diameter is not created.
      if (moved && !(mode === 'circle' && distance(current.start, p) <= radius)) { const s = edit(current, onGrid(p, e.shiftKey), e.shiftKey); if (s) create(s) }
      setHover(null); return
    }
    if (moved && !pointTool && !startHere) return
    if (curving && !startHere) { addAnchor(current, p, moved, e.altKey, e.shiftKey, radius, e.ctrlKey || e.metaKey); return }
    const at = world(p)
    if (mode === 'label') {
      const target = document.elementFromPoint(e.clientX, e.clientY)
      const owner = target?.closest('[data-shape]')?.getAttribute('data-shape') ?? anchorAt?.(at)
      const id = crypto.randomUUID()
      if (change({ labels: [...labels, { id, text: 'Etiqueta', point: at, owner }] })) { select(id); onLabel?.(id) }
      return
    }
    // Cuadro by its centre: the square reaches the pointer (like Circunferencia by its radius).
    if (squaring && vertices.length) {
      const c = screen(vertices[0]!)
      if (distance(c, p) <= radius) cancel(); else create(squareAround(c, onGrid(p, e.shiftKey)))
      return
    }
    if (mode === 'circle' && vertices.length) {
      const c = screen(vertices[0]!), length = distance(c, p)
      // A click on the centre again cancels the circle.
      if (length <= radius) cancel(); else create(ellipse(c, distance(c, onGrid(p, e.shiftKey)), distance(c, onGrid(p, e.shiftKey))))
      return
    }
    if (vertices.length) {
      const firstDistance = distance(p, screen(vertices[0]!))
      const lastDistance = distance(p, screen(vertices.at(-1)!))
      if (vertices.length === 1 && firstDistance <= radius) { cancel(); return }
      // Closing on the first point is a join too: only with the cable (or Alt); without it the point piles up there.
      if (vertices.length >= 3 && firstDistance <= radius && firstDistance <= lastDistance && (connect || e.altKey)) {
        finish('polygon'); return
      }
      if (vertices.length >= 2 && lastDistance <= radius) { finish('line'); return }
    }
    // Shift keeps the new side in steps of 30° from the screen axes.
    const linking = mode === 'polyline' && (connect || e.altKey)
    const target: VertexLink | null = linking ? ownPoint(p, radius) ?? linkTarget(null, -1, p, radius) : null
    const q = target?.at ?? (e.shiftKey && mode === 'polyline' && vertices.length ? sideSnap(p) : onGrid(p, e.shiftKey))
    if (vertices.length >= INPUT_BUDGETS.strokePoints) { warn('Se ha alcanzado el máximo de vértices.'); return }
    const links = vertices.map((_, i) => vertexLinks[i] ?? null)
    if (target && 'self' in target && target.side) {
      // A T on a side of the line being drawn: a vertex goes there and the new point joins it; later links move up one.
      const index = target.self + 1
      const moved = links.map(l => l && 'self' in l && l.self >= index ? { ...l, self: l.self + 1 } : l)
      setVertexLinks([...moved.slice(0, index), null, ...moved.slice(index), { self: index, at: q }])
      setVertices([...vertices.slice(0, index), world(q), ...vertices.slice(index), world(q)]); setHover(e.pointerType === 'touch' ? null : q)
      return
    }
    setVertexLinks([...links, target])
    setVertices([...vertices, world(q)]); setHover(e.pointerType === 'touch' ? null : q)
  }
  function graphic(s: DrawingShape, draft = false) {
    return <ShapeGraphic key={(draft ? 'draft-' : '') + s.id} shape={s} projection={projection} show={!native || draft}
      hit={!draft && !locked.has(s.id) && (shapeEditing || mode === 'label' || (pointsMode && pointsFigure(s)))} ghost={!draft && ghost.has(s.id)} />
  }
  const active = preview ?? selectedShape
  // While a point or a figure moves, the figures unified with it follow.
  const moves = pointsMove ?? (preview ? [preview] : []), movedIds = new Set(moves.map(s => s.id))
  const linked = moves.length ? syncFigures(shapes.map(s => moves.find(m => m.id === s.id) ?? s), shapes, projection).filter((s, i) => s !== shapes[i] && !movedIds.has(s.id)) : []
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
  const ghostIds = pointsMove ? [...movedIds, ...linked.map(s => s.id)] : preview && shapes.some(s => s.id === preview.id) ? [preview.id, ...linked.map(s => s.id)] : groupShift ? group.map(item => item.id) : turnIds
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
    e.stopPropagation(); groupDrag.current = null; setGroupShift(null); setSnap(null)
    const p = gridMove(meshPoints(), g.start, coords(e), e.shiftKey)?.p ?? coords(e)
    if (commit && distance(g.start, p) >= 3) moveSelection?.({ x: p.x - g.start.x, y: p.y - g.start.y })
  }
  const markers = shapeEditing && active ? editHandles(active) : vertices.map(screen)
  const activeFrame = shapeEditing && active && !pointsMode ? frameFor(active) : null
  const framePoints = activeFrame ? [{ x: activeFrame.frame.left, y: activeFrame.frame.top }, { x: activeFrame.frame.right, y: activeFrame.frame.bottom }] : []
  // The figure as it is being drawn, with the pointer as its next point (or the figure being reshaped).
  function draftFigure(): DrawingShape | null {
    if (preview) return preview
    if (curving && vertices.length) {
      // Closed (to measure its area) only while the pointer is on the first point with the connector.
      const closing = Boolean(drawLinking && vertices.length >= 3 && hover && distance(screen(vertices[0]!), hover) <= hitRadius)
      const anchors = vertices.map((v, i) => ({ at: screen(v), in: screen(curveHandles[i]?.in ?? v), out: screen(curveHandles[i]?.out ?? v) }))
      const all = hover && !closing ? [...anchors, { at: hover, in: hover, out: hover }] : anchors
      if (all.length < 2) return null
      const curve = all.some(a => distance(a.in, a.at) > .5 || distance(a.out, a.at) > .5)
      return curve ? shape('curve', curvePoints(all, closing)) : shape(closing ? 'polygon' : 'line', all.map(a => a.at))
    }
    if (squaring && vertices.length && hover) return squareAround(screen(vertices[0]!), hover)
    return mode === 'circle' && vertices.length && hover ? ellipse(screen(vertices[0]!), distance(screen(vertices[0]!), hover), distance(screen(vertices[0]!), hover)) : null
  }
  const draft = onDraft ? draftFigure() : null
  useEffect(() => { onDraft?.(draft) })
  useEffect(() => () => onDraft?.(null), [onDraft])
  const provisional = vertices.length && hover && squaring ? squareAround(screen(vertices[0]!), hover) : vertices.length && hover && mode === 'circle' ? ellipse(screen(vertices[0]!), distance(screen(vertices[0]!), hover), distance(screen(vertices[0]!), hover)) : null
  const overFirst = vertices.length > 0 && hover && distance(screen(vertices[0]!), hover) <= hitRadius
  const overLast = vertices.length > 1 && hover && distance(screen(vertices.at(-1)!), hover) <= hitRadius
  // Desconectar and Añadir vértice: where a click acts, marked like a point under the pointer (with the pointing hand).
  const actionAt = !hover || touchInput ? null : unplugging ? (separateAt(hover, hitRadius) ? vertexNear(hover, hitRadius) : null) : addingVertex ? sideNear(hover, hitRadius)?.at ?? null : null
  // Polilínea and Circunferencia: the point a press would take, marked like a magnet (the cable shows where it joins instead).
  const pointAt = pointsMode && hover && !preview && !touchInput && !drawLinking ? grabbableNear(hover, hitRadius)?.at ?? null : null
  // The mesh comes last: points and other pulls show (and act) first.
  const ring = snap ?? labelDrag?.ring ?? (mode === 'label' && hover ? labelRing : null) ?? actionAt ?? (hover && drawMagnet(hover, shiftRef.current, false)) ?? pointAt
  const Cursor = held ? null : mode === 'polyline' ? (!vertices.length ? null : overFirst && vertices.length === 1 ? SquareDashedX : overLast || overFirst && vertices.length > 2 && (connect || altHeld) ? SquareDashedPlus : SquareDashedMousePointer)
    : mode === 'circle' && preview ? Diameter : (mode === 'circle' || squaring) && vertices.length ? Radius : mode === 'place' ? Crosshair : null
  function shiftPreview(shift: boolean) {
    const g = drag.current, p = lastPoint.current
    if (g && p && distance(g.start, p) > g.tolerance && (g.initial || performance.now() - g.started >= holdTime)) setPreview(edit(g, p, shift))
  }
  return <>
    <svg ref={root} tabIndex={-1} aria-label="Figuras y etiquetas" className={styles.surface} data-drawing-surface data-tool={mode}
      style={{ visibility: suspended ? 'hidden' : undefined, pointerEvents: creating ? 'auto' : 'none', cursor: Cursor && hover ? 'none' : unplugging || addingVertex ? (actionAt ? 'pointer' : 'default') : pointAt || (mode === 'label' && labelOver) ? 'pointer' : curving && !vertices.length && !drawLinking ? 'default' : creating && !held ? 'crosshair' : undefined }} onPointerDown={down} onPointerUp={up}
      onPointerMove={e => { const p = coords(e), current = drag.current, g = groupDrag.current
        shiftRef.current = e.shiftKey
        if (box.current?.id === e.pointerId) { if (distance(box.current.start, p) > 4) setMarquee(eraserBox(box.current.start, p)) }
        else if (g?.id === e.pointerId) { e.stopPropagation(); const gm = gridMove(meshPoints(), g.start, p, e.shiftKey), q = gm?.p ?? p; setSnap(gm?.at ?? null); setGroupShift({ x: q.x - g.start.x, y: q.y - g.start.y }) }
        else if (current?.id === e.pointerId) {
          current.alt = e.altKey
          // Curva Bézier: the anchor just pressed shows the handle being pulled out of it.
          if (curving && !current.initial) {
            if (distance(current.start, p) <= current.tolerance) { /* still a click */ }
            // The first side of a «línea medida» (Mayús rounds its length); later, the handles pulled out of the new point.
            else if (!vertices.length) { const from = onGrid(current.start, e.shiftKey); setPreview(shape('line', [from, atLength(from, p, sideLength(from, p, e.shiftKey), false)])) }
            else if (measured === null) setPulling({ at: onGrid(current.start), out: p, alt: e.altKey })
          }
          else if (hasPointDraft) setHover(p)
          else if (current.points) { if (distance(current.start, p) > current.tolerance) setPointsMove(pointsMoved(current, p, e.shiftKey).filter(item => current.points!.some(q => q.id === item.id))) }
          else if ((current.initial || squaring || performance.now() - current.started >= holdTime) && distance(current.start, p) > current.tolerance) {
            if (current.split && current.initial && current.handle !== undefined) {
              // The part carried away is the side the pointer goes towards (across the line between both sides).
              const made = splitFigure(current.initial, current.handle)!, at = screenPoints(current.initial, projection)[current.handle]!
              const unit = (q: Position) => { const d = distance(at, q) || 1; return { x: (q.x - at.x) / d, y: (q.y - at.y) / d } }
              const [a, b] = made.ends.map(end => unit(end.towards)) as [Position, Position], way = unit(p)
              const cross = (u: Position, v: Position) => u.x * v.y - u.y * v.x
              const w = Math.hypot(a.x + b.x, a.y + b.y) > 1e-6 ? { x: a.x + b.x, y: a.y + b.y } : { x: -a.y, y: a.x }
              const end = made.ends[Math.sign(cross(w, way)) === Math.sign(cross(w, a)) ? 0 : 1]!, piece = made.pieces[end.piece]!
              // The carried part keeps the figure's id, so the figure hides while the preview moves.
              const carried = piece.id === current.initial.id ? piece : { ...piece, id: current.initial.id }
              current.rest = made.pieces.filter(item => item !== piece).map(item => item.id === current.initial!.id ? { ...item, id: piece.id } : item)
              current.initial = carried; current.handle = end.index; current.split = false
              setSplitRest(current.rest)
            }
            const whole = current.initial && current.handle === undefined && current.mark === undefined
            const moving = whole ? gridMove(anchorsOf(current.initial!), current.start, p, e.shiftKey) : null
            const pulled = whole ? moving?.p ?? null : current.initial ? pull(current, p, e.pointerType === 'touch' ? touchHitRadius : hitRadius, connect || e.altKey, e.shiftKey) : null
            if (!(current.mark !== undefined && (connect || e.altKey))) { setSnap(whole ? moving?.at ?? null : pulled); setPreview(edit(current, pulled ?? (current.initial ? p : onGrid(p, e.shiftKey)), e.shiftKey)) }
          }
        }
        lastPoint.current = p
        if (altHeld !== e.altKey) setAltHeld(e.altKey)
        if (mode === 'label' && e.pointerType !== 'touch') {
          const id = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-shape]')?.getAttribute('data-shape'), owner = id ? shapes.find(s => s.id === id) : undefined
          const over = Boolean(owner || anchorAt?.(world(p)))
          if (over !== labelOver) setLabelOver(over)
          const at = owner ? cutPoint(owner, p, projection).at : null
          if (at?.x !== labelRing?.x || at?.y !== labelRing?.y) setLabelRing(at)
        }
        if (creating && e.pointerType !== 'touch') {
          if (touchInput) setTouchInput(false)
          const last = curving && measured !== null && vertices.length ? screen(vertices.at(-1)!) : null
          setHover(measuring ? measurePoint(p, e.shiftKey) : last && !e.altKey ? (distance(last, p) <= hitRadius ? last : atLength(last, p, measured!, e.shiftKey))
            : (e.ctrlKey || e.metaKey) && mode === 'polyline' && vertices.length >= 2 ? sameSide(p)
            : drawMagnet(p, e.shiftKey, !(pointsMode && grabbableNear(p, hitRadius))) ?? (e.shiftKey && mode === 'polyline' && vertices.length ? sideSnap(p) : p))
        }
      }} onPointerLeave={() => { setHover(null); setLabelOver(false); setLabelRing(null) }} onLostPointerCapture={e => {
        setGrabbing(false)
        if (groupDrag.current?.id === e.pointerId) endGroupDrag(e, false)
        if (drag.current?.id === e.pointerId) { drag.current = null; setPreview(null); setHover(null) }
      }} onPointerCancel={e => { box.current = null; setMarquee(null); setGrabbing(false); if (groupDrag.current?.id === e.pointerId) endGroupDrag(e, false); drag.current = null; setPreview(null); setHover(null) }} onContextMenu={e => {
        // While a line or a measure is being drawn the right click cancels it and the menu does not open.
        if (vertices.length || measure.points.length) { e.preventDefault(); if (!touchInput) cancel(); return }
        const id = (e.target as Element).closest('[data-shape]')?.getAttribute('data-shape'), s = shapes.find(item => item.id === id)
        if (!s || suspended || !(editing || pointsMode || unplugging || addingVertex)) { if (creating) e.preventDefault(); return }
        e.preventDefault()
        const chosen = selection.includes(s.id), ids = chosen ? selection : [...(editing ? connected(shapes, s.id) : [s.id])]
        if (!chosen) selectMany(ids)
        const p = coords(e); setMenu({ x: p.x, y: p.y, id: s.id, ids, chosen })
      }}
      onKeyDown={e => {
        if (e.key === 'Shift') shiftPreview(true)
        // Plumín: Ctrl+A chooses every figure, stroke and pin that is not locked.
        if (curving && !vertices.length && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault(); e.stopPropagation(); pointStore?.set([])
          selectMany([...shapes.filter(item => groupVisible(objects, item.id)).map(item => item.id), ...ink.map(path => path.id), ...pinOutlines.filter(pin => !locked.has(pin.id)).map(pin => pin.id)])
          return
        }
        // Plumín: the arrows move the chosen points 1 px (10 px with Mayús).
        const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]
        if (arrow && chosenPoints.length && !vertices.length && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault(); e.stopPropagation(); const step = e.shiftKey ? 10 : 1
          change({ shapes: moveChosen(chosenPoints, arrow[0] * step, arrow[1] * step) }); return
        }
        // Plumín: Supr takes the chosen points away (a line left with one point goes away whole).
        if ((e.key === 'Delete' || e.key === 'Backspace') && chosenPoints.length && !vertices.length) {
          e.preventDefault(); e.stopPropagation()
          const list = shapes.flatMap(item => {
            const gone = chosenPoints.filter(q => q.id === item.id).map(q => anchorIndex(item, q.anchor))
            if (!gone.length) return [item]
            const left = withoutVertices(item, gone)
            return left ? [left] : []
          })
          const lost = new Set(shapes.filter(item => !list.some(kept => kept.id === item.id)).map(item => item.id))
          const { labels: keptLabels, groups: keptGroups, locked: keptLocked } = removeDrawingReferences(objects, lost)
          if (change(lost.size ? { shapes: list, labels: keptLabels, groups: keptGroups, locked: keptLocked } : { shapes: list })) pointStore?.set([])
          return
        }
        if (e.key === 'Escape' && (vertices.length || measure.points.length || drag.current)) { e.stopPropagation(); cancel() }
        if (e.key === 'Enter' && vertices.length >= 2) { e.preventDefault(); finish('line') }
        if (e.key === 'Enter' && measuring && measure.points.length >= 2) { e.preventDefault(); setMeasure({ points: measure.points, done: true }) }
      }} onKeyUp={e => { if (e.key === 'Shift') shiftPreview(false) }}>
      {shapes.filter(s => shownInGroups(objects, s.id)).map(s => graphic(s))}
      {preview && splitRest.map(s => graphic(s, true))}
      {preview && graphic(preview, true)}
      {pointsMove?.map(s => graphic(s, true))}
      {linked.map(s => graphic(s, true))}
      {provisional && graphic(provisional, true)}
      {curving && (vertices.length > 0 || pulling) && (() => {
        // The curve so far, with the anchor being pulled (or the pointer) as its next anchor, and the handles of its last anchors.
        const anchors = vertices.map((v, i) => ({ at: screen(v), in: screen(curveHandles[i]?.in ?? v), out: screen(curveHandles[i]?.out ?? v) }))
        const next = pulling ? { at: pulling.at, out: pulling.out, in: pulling.alt ? pulling.at : { x: 2 * pulling.at.x - pulling.out.x, y: 2 * pulling.at.y - pulling.out.y } }
          : hover && !hasPointDraft ? null : hover ? { at: hover, in: hover, out: hover } : null
        const all = next ? [...anchors, next] : anchors, shown = all.slice(-2)
        return <g pointerEvents="none">
          {all.length > 1 && <path d={curvePath(curvePoints(all, false))} fill="none" stroke={color} strokeWidth={width} />}
          {shown.flatMap((a, k) => [a.in, a.out].filter(q => distance(q, a.at) > .5).map((q, j) => <g key={k + '-' + j} className={styles.curveHandle}>
            <line x1={a.at.x} y1={a.at.y} x2={q.x} y2={q.y} /><circle cx={q.x} cy={q.y} r={2.5} /></g>))}
        </g>
      })()}
      {activeFrame && active && selectedShape && !turning && <ScaleFrame frame={activeFrame.frame} angle={activeFrame.angle} padding={active.width / 2 + 4}
        shiftCorner={active.kind === 'line' || active.kind === 'polygon' || active.kind === 'curve' ? 'ratio' : 'square'}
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
      {/* Plumín: each figure chosen whole (rectangle, Ctrl+A or every one of its points), stroke or pin in its own box
          (the boxes add up as they are chosen). A figure with only some of its points chosen shows no box. */}
      {curving && !vertices.length && [
        ...shapes.filter(item => selection.includes(item.id) && groupVisible(objects, item.id) && wholeChosen(item)).map(item => {
          const q = pointsMove?.find(m => m.id === item.id) ?? (preview?.id === item.id ? preview : item)
          return { id: item.id, points: extent(q) ?? (q.radii ? ellipseRing(q, projection, 24) : outlinePoints(q, projection)), pad: q.width / 2 + 2 }
        }),
        ...ink.filter(path => selection.includes(path.id)).map(path => ({ id: path.id, points: screenPoints(path, projection), pad: path.width / 2 + 2 })),
        ...pinOutlines.filter(pin => selection.includes(pin.id)).map(pin => ({ id: pin.id, points: pin.points, pad: 2 })),
      ].filter(item => item.points.length).map(({ id, points, pad }) => {
        const xs = points.map(q => q.x), ys = points.map(q => q.y), left = Math.min(...xs) - pad, top = Math.min(...ys) - pad
        return <rect key={'choice-' + id} className={styles.shapeChoice} x={left} y={top} width={Math.max(...xs) + pad - left} height={Math.max(...ys) + pad - top} />
      })}
      {/* The points made on the circumference of the circle chosen with Polilínea or Circunferencia: they slide along it. */}
      {shapeEditing && pointsMode && active?.radii && markPoints(active, projection).map((q, i) =>
        <g key={'mark-' + i} data-shape={active.id} data-mark={i} pointerEvents="all">
          <PointDot at={q} color={active.color} width={active.width} big />
          <rect className={styles.vertexTarget} x={q.x - hitRadius} y={q.y - hitRadius} width={hitRadius * 2} height={hitRadius * 2} fill="transparent" />
        </g>)}
      {/* The points of a line or polygon, as they are drawn while it is created. */}
      {/* A curve being edited: its handles (drawn under the anchors, so an anchor with no handle out is still taken by it). */}
      {shapeEditing && active?.kind === 'curve' && markers.map((p, i) => {
        if (isAnchor(i)) return null
        const a = markers[anchorOf(markers, i)]!
        return <g key={'handle-' + i} data-shape={active.id} data-handle={i} pointerEvents="all" className={styles.curveHandle}>
          <line x1={a.x} y1={a.y} x2={p.x} y2={p.y} pointerEvents="none" /><circle cx={p.x} cy={p.y} r={2.5} />
          <rect className={styles.vertexTarget} x={p.x - hitRadius / 2} y={p.y - hitRadius / 2} width={hitRadius} height={hitRadius} fill="transparent" />
        </g>
      })}
      {markers.map((p, i) => {
        if (shapeEditing && active?.kind === 'curve' && !isAnchor(i)) return null
        const half = shapeEditing && active ? halfPoint(active, markers, i) : null, fill = shapeEditing && active ? active.color : color
        // The chosen figure's points stand out; once some of them are chosen, only those.
        const mine = active ? chosenPoints.filter(q => q.id === active.id) : [], k = active && pointFigure(active) ? anchorNumber(active, i) : null
        const big = !mine.length || mine.some(q => q.anchor === k)
        return <g key={i} data-shape={active?.id} data-handle={i} pointerEvents={shapeEditing ? 'all' : 'none'}>
          <PointDot at={p} color={fill} width={shapeEditing && active ? active.width : width} big={big} half={half} />
          {half ? <path className={styles.vertexTarget} d={half(hitRadius)} fill="transparent" />
            : <rect className={styles.vertexTarget} x={p.x - hitRadius} y={p.y - hitRadius} width={hitRadius * 2} height={hitRadius * 2} fill="transparent" />}
        </g>
      })}
      {/* With Polilínea, Circunferencia, Desconectar, Añadir vértice or the connector, every point of the canvas shows: vertices,
          centres of circles and points made on circumferences (those of the figure being edited show as its handles). */}
      {/* The two ends of an open line that lie on one place without being unified show as half points, so a cut or a separation is seen at once. */}
      {(pointTool || unplugging || addingVertex || connect || altHeld || mode === 'eraser' || mode === 'scissors') && shapes.filter(c => groupVisible(objects, c.id) && !ghost.has(c.id))
        .flatMap(c => {
          const own = c.id === active?.id && markers.length ? [] : anchorsOf(c), outline = c.kind === 'curve' ? outlinePoints(c, projection) : null
          const half = (k: number) => {
            if (k !== 0 && k !== own.length - 1) return null
            if (!outline) return halfPoint(c, own, k)
            return halfPoint(c, outline, k === 0 ? 0 : outline.length - 1, k === 0 ? 0 : c.points.length - 1)
          }
          return [...own.map((q, k) => ({ q, half: half(k) })), ...[...(c.id === active?.id && shapeEditing && pointsMode ? [] : markPoints(c, projection)), ...contactPoints(c, projection)].map(q => ({ q, half: null }))]
            .map(({ q, half: cut }, i) => <PointDot key={c.id + '-point-' + i} at={q} color={c.color} width={c.width} half={cut}
              big={i < own.length && (chosenPoints.some(p => p.id === c.id && p.anchor === i) || (selection.includes(c.id) && !chosenPoints.some(p => p.id === c.id)))} />)
        })}
      {!native && labels.filter(l => !l.owner || (shownInGroups(objects, l.owner) && ownerVisible?.(l.owner) !== false)).map(l =>
        <LabelText key={l.id} label={l} at={screen(l.point)} selected={selected === l.id} data-drawing-label={l.id} pointerEvents={editing && !locked.has(l.id) ? 'bounding-box' : 'none'} />)}
      {labelDrag && <LabelText label={labelDrag.label} at={labelDrag.at} selected={false} ghost pointerEvents="none" />}
      {origin && preview && mode === 'circle' && <circle cx={origin.x} cy={origin.y} r={5} fill={color} stroke="white" strokeWidth={2} className={styles.anchorDot} pointerEvents="none" />}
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
      {/* Plumín: the chosen points, standing out. */}
      {chosenPoints.map(q => {
        const item = pointsMove?.find(s => s.id === q.id) ?? shapes.find(s => s.id === q.id), at = item && (pointsMove?.includes(item) || !ghost.has(item.id)) ? screenPoints(item, projection)[anchorIndex(item, q.anchor)] : undefined
        return at && <PointDot key={'chosen-' + q.id + '-' + q.anchor} at={at} color={item!.color} width={item!.width} big />
      })}
      {ring && <g className={styles.snapRing} pointerEvents="none">{[styles.snapOutline, styles.snapLine].map(c => <circle key={c} className={c} cx={ring.x} cy={ring.y} r={7} />)}</g>}
      {Cursor && hover && !touchInput && <Cursor className={styles.cursorIcon} x={hover.x - 3} y={hover.y - 3} width={20} height={20} pointerEvents="none" />}
    </svg>
    {menu && (() => {
      const chosen = shapes.filter(item => menu.ids.includes(item.id)), style = shapes.find(item => item.id === menu.id)
      const close = () => setMenu(null), free = !menu.locked
      // Figures, strokes and labels have an order; pins and quick notes do not.
      const ordered = free && !!arrange && menu.ids.some(key => shapes.some(item => item.id === key) || ink.some(item => item.id === key) || labels.some(item => item.id === key))
      const orderItem = (move: OrderMove, text: string) => <DropdownMenuItem disabled={!ordered} onSelect={() => { arrange?.(menu.ids, move); close() }}>{text}</DropdownMenuItem>
      return <DropdownMenu open onOpenChange={open => { if (!open) close() }}>
        <DropdownMenuTrigger asChild><span aria-hidden="true" className={styles.menuAnchor} style={{ left: menu.x, top: menu.y }} /></DropdownMenuTrigger>
        {/* Portaled, but React still bubbles its pointer events to the canvas: keep them in the menu. */}
        {/* Focus goes back to the canvas, so its keys (Ctrl+Z, Supr, arrows) keep working. */}
        <DropdownMenuContent aria-label="Figura" onCloseAutoFocus={e => { e.preventDefault(); root.current?.focus({ preventScroll: true }) }} onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
          <DropdownMenuItem disabled={!free || !style || chosen.filter(linkable).length < 2}
            onSelect={() => { if (style) change({ shapes: combine(shapes, new Set(menu.ids), style) }); close() }}>Combinar</DropdownMenuItem>
          <DropdownMenuItem disabled={!free || !chosen.some(item => item.compound)}
            onSelect={() => { change({ shapes: separate(shapes, new Set(menu.ids)) }); close() }}>Separar</DropdownMenuItem>
          {/* Desconectar: the vertex under the click comes apart completely. */}
          {(() => { const separated = free && style ? separateAt(menu, touchInput ? touchHitRadius : hitRadius) : null
            return <DropdownMenuItem disabled={!separated} onSelect={() => { if (separated) change(separated); close() }}>Desconectar</DropdownMenuItem> })()}
          {(() => { const shape = shapes.find(item => item.id === menu.id), radius = touchInput ? touchHitRadius : hitRadius
            const can = free && !!shape && sideAt(shape, menu).best <= radius
            return <DropdownMenuItem disabled={!can} onSelect={() => { if (shape) insertVertex(shape, menu, radius); close() }}>Añadir vértice</DropdownMenuItem> })()}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!flip || !free || menu.note} onSelect={() => { flip?.('y'); close() }}>Voltear horizontal</DropdownMenuItem>
          <DropdownMenuItem disabled={!flip || !free || menu.note} onSelect={() => { flip?.('x'); close() }}>Voltear vertical</DropdownMenuItem>
          <DropdownMenuSeparator />
          {orderItem('front', 'Traer al frente')}{orderItem('up', 'Subir uno')}{orderItem('down', 'Bajar uno')}{orderItem('back', 'Enviar atrás')}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!lock} onSelect={() => { lock?.(menu.ids, free); close() }}>{free ? 'Bloquear' : 'Desbloquear'}</DropdownMenuItem>
          <DropdownMenuItem disabled={!remove || !free || menu.note} onSelect={() => { remove?.(); close() }}>Eliminar</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    })()}
    {!suspended && measuring && measure.points.length >= 2 && <div className={styles.rulerActions} role="group" aria-label="Medida"
      onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      <output>{measureText(measure.points)}</output>
      <Button aria-label="Guardar como polilínea" title="Guardar como polilínea" onClick={saveMeasure}><Save /></Button>
      <Button aria-label="Borrar medida" title="Borrar medida" onClick={cancel}><X /></Button>
    </div>}
    {!suspended && mode === 'polyline' && touchInput && vertices.length > 0 && <div className={styles.draftActions} role="group" aria-label="Línea en curso"
      onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      <Button aria-label="Quitar último vértice" title="Quitar último vértice" onClick={() => { setVertices(vertices.slice(0, -1)); setCurveHandles(curveHandles.slice(0, vertices.length - 1)); setVertexLinks(vertexLinks.slice(0, vertices.length - 1)); setHover(null) }}><Undo2 /></Button>
      <Button disabled={vertices.length < 2} onClick={() => finish('line')}>Terminar línea</Button>
      <Button disabled={vertices.length < 3} onClick={() => finish('polygon')}>Cerrar polígono</Button>
      <Button aria-label="Cancelar polilínea" title="Cancelar polilínea" onClick={cancel}><X /></Button>
    </div>}
  </>
}


/** A point of a figure. Plain ones sit within the line: its colour ringed in white. Chosen ones, and those of the chosen figure,
 *  stand out a little: its colour with a thin white ring. `half`: a half point (two ends on one place, not joined). */
function PointDot({ at, color, width, big, half }: { at: Position; color: string; width: number; big: boolean; half?: ((r: number) => string) | null }) {
  const outer = big ? width / 2 + 3 : Math.max(3, width / 2), ring = big ? 1.5 : outer * .35, r = outer - ring / 2
  return half ? <path d={half(r)} fill={color} stroke="white" strokeWidth={ring} className={styles.anchorDot} pointerEvents="none" />
    : <circle cx={at.x} cy={at.y} r={r} fill={color} stroke="white" strokeWidth={ring} className={styles.anchorDot} pointerEvents="none" />
}
