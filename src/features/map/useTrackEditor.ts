import { useEffect, useRef, useState } from 'react'
import { setGrabbing } from '@/components/iconCursors'
import { keyForWindow } from '@/layout/windowKeys'
import type { RefObject } from 'react'
import * as L from 'leaflet'
import type { TrackPlan } from './gpxPlan'
import { insertPlanPoint, movePlanPoint, planGeometry, removePlanPoint, trimPlan } from './gpxPlan'
import type { GpxDocument, GpxWaypoint } from './gpxDocument'
import { gpxWithWaypoints, movedWaypoint, planWithWaypoints, waypointIcon } from './gpxWaypoints'
import { WAYPOINT_ICON_SIZE, waypointDivIcon } from './gpxLayers'
import { gpxPaths, insertGpxPoint, moveGpxPoint, removeGpxPoint, splitGpxDocument, trimGpxDocument } from './gpxPointEdit'
import { geographicDistance } from './gpxMetrics'
import { MAX_MAP_LATITUDE } from './mapNavigation'

/**
 * Editar un track en el mapa (paso 6 del planteamiento GPX, 24-12). Sirve para dos modelos:
 * - 6a, un track creado en la app: se editan sus puntos de control (`PLAN_MODEL`).
 * - 6b, un GPX importado: se editan sus puntos, que solo se ven al acercar (`GPX_MODEL`, Angie eligió «Puntos visibles al acercar»).
 * Arrastrar un punto lo mueve; clic en un punto lo elige; clic en un tramo inserta un punto ahí; Supr, Retroceso o clic derecho
 * en un punto lo borra; Ctrl+Z y Ctrl+Y (o los botones Deshacer y Rehacer) deshacen y rehacen los cambios de la edición;
 * Enter guarda; Esc descarta. Arrastrar fuera de los puntos mueve el mapa. En el Plano el clic no llega a figuras, pines ni notas.
 */
export interface EditPoint { latitude: number; longitude: number }
export interface TrackEditModel<T> {
  /** Trazos con puntos editables. */
  paths: (value: T) => readonly (readonly EditPoint[])[]
  /** Líneas que se dibujan (en el plan, la geometría con sus tramos). */
  lines: (value: T) => readonly (readonly EditPoint[])[]
  move: (value: T, path: number, index: number, point: EditPoint) => T
  insert: (value: T, path: number, after: number, point: EditPoint) => T
  remove: (value: T, path: number, index: number) => T
  /** Recortar (6d): quita lo de antes o lo de después del punto. */
  trim: (value: T, path: number, index: number, side: 'start' | 'end') => T
  /** Cortar (6d): las dos partes; el nombre de la segunda acaba en `suffix`. */
  split: (value: T, path: number, index: number, suffix: string) => [T, T]
  /** Más puntos a la vista que esto: no se muestran ni se editan hasta acercar. */
  maxVisible: number
  /** Con más de `over` puntos a la vista, solo se ven y se cogen los que quedan a `pixels` de los demás; al acercar salen todos. */
  spread?: { over: number; pixels: number }
  /** Trozos que se dibujan discontinuos (en el plan, los tramos que esperan su ruta). */
  pending?: (value: T) => readonly (readonly EditPoint[])[]
  /** Waypoints: se cogen, se arrastran y se quitan como un punto, por encima de los del track. */
  marks: (value: T) => readonly GpxWaypoint[]
  moveMark: (value: T, index: number, point: EditPoint) => T
  removeMark: (value: T, index: number) => T
  /** Línea dibujada entre un punto y el siguiente, si no es la recta entre los dos. */
  leg?: (value: T, path: number, after: number) => readonly EditPoint[]
  /** Distancia total; sin ella, la suma de `lines`. */
  distance?: (value: T) => number
}
export const PLAN_MODEL: TrackEditModel<TrackPlan> = {
  paths: plan => [plan.controlPoints], lines: plan => planRuns(plan, true), pending: plan => planRuns(plan, false),
  marks: plan => plan.waypoints ?? [], moveMark: (plan, index, point) => planWithWaypoints(plan, list => movedWaypoint(list, index, point)),
  removeMark: (plan, index) => planWithWaypoints(plan, list => list.filter((_, at) => at !== index)), distance: plan => draftDistance(planGeometry(plan)),
  leg: (plan, _path, after) => [plan.controlPoints[after]!, ...plan.legs[after]!.points, plan.controlPoints[after + 1]!],
  move: (plan, _path, index, point) => movePlanPoint(plan, index, point),
  insert: (plan, _path, after, point) => insertPlanPoint(plan, after, point),
  remove: (plan, _path, index) => removePlanPoint(plan, index),
  trim: (plan, _path, index, side) => trimPlan(plan, index, side),
  split: (plan, _path, index) => [trimPlan(plan, index, 'end'), trimPlan(plan, index, 'start')],
  maxVisible: Infinity, spread: { over: 100, pixels: 22 },
}
/** Trozos seguidos del plan con ruta (`done`) o esperándola: los que esperan se dibujan rectos y discontinuos. */
function planRuns(plan: TrackPlan, done: boolean): EditPoint[][] {
  const runs: EditPoint[][] = []
  let open = false
  plan.legs.forEach((leg, index) => {
    const ok = leg.mode === 'recta' || leg.state === 'ok', from = plan.controlPoints[index]!, to = plan.controlPoints[index + 1]!
    if (ok !== done) { open = false; return }
    if (!open) { runs.push([from]); open = true }
    runs.at(-1)!.push(...leg.points, to)
  })
  if (done && !plan.legs.length && plan.controlPoints.length) runs.push([...plan.controlPoints])
  return runs
}
export const GPX_MODEL: TrackEditModel<GpxDocument> = {
  paths: document => gpxPaths(document).map(path => path.points), lines: document => gpxPaths(document).map(path => path.points),
  move: moveGpxPoint, insert: insertGpxPoint, remove: removeGpxPoint, trim: trimGpxDocument, split: splitGpxDocument,
  marks: document => document.waypoints, moveMark: (document, index, point) => gpxWithWaypoints(document, list => movedWaypoint(list, index, point)),
  removeMark: (document, index) => gpxWithWaypoints(document, list => list.filter((_, at) => at !== index)),
  maxVisible: 400,
}

/** Metros a lo largo de una línea. */
export function draftDistance(points: readonly EditPoint[]) {
  let meters = 0
  for (let index = 1; index < points.length; index++) meters += geographicDistance(points[index - 1]!, points[index]!)
  return meters
}

/** HTML que hace de punto; con `above` va encima del punto, que se sigue viendo. */
export interface NodeLabel { html: string; above?: boolean }

const HIT_RADIUS = 10, SEGMENT_RADIUS = 8, CLICK_SLOP = 5, HISTORY = 50
const OUTSIDE = '.map-zoom,.map-toolbar,.map-panel-toggles,.map-search-results,.leaflet-control,.map-draft-status'
type Node = { path: number; index: number }
/** `path` de un waypoint: `index` es su lugar en `marks`. */
export const MARK_PATH = -1
const MARK_RADIUS = WAYPOINT_ICON_SIZE / 2, MAX_MARKS = 300
type EditorState<T> = { source: T | null; value: T | null; history: T[]; future: T[]; selected: Node | null }

function segmentDistance(p: L.Point, a: L.Point, b: L.Point) {
  const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}
/** Los puntos que caben sin taparse: primero los extremos y los de `keep`; los demás, en orden, si no tienen otro cerca. */
function spreadNodes(map: L.Map, paths: readonly (readonly EditPoint[])[], nodes: Node[], pixels: number, keep: (node: Node) => boolean) {
  const cells = new Map<string, L.Point[]>(), shown = new Set<Node>()
  const place = (node: Node, always: boolean) => {
    const point = paths[node.path]![node.index]!, at = map.latLngToContainerPoint([point.latitude, point.longitude])
    const column = Math.floor(at.x / pixels), row = Math.floor(at.y / pixels)
    if (!always) for (let x = column - 1; x <= column + 1; x++) for (let y = row - 1; y <= row + 1; y++) {
      if (cells.get(x + ',' + y)?.some(other => other.distanceTo(at) < pixels)) return
    }
    const key = column + ',' + row, cell = cells.get(key)
    if (cell) cell.push(at); else cells.set(key, [at])
    shown.add(node)
  }
  const first = (node: Node) => node.index === 0 || node.index === paths[node.path]!.length - 1 || keep(node)
  for (const node of nodes) if (first(node)) place(node, true)
  for (const node of nodes) if (!shown.has(node)) place(node, false)
  return nodes.filter(node => shown.has(node))
}
/** Puntos dentro de la vista (con margen); null si pasan del máximo. */
function visibleNodes(map: L.Map, paths: readonly (readonly EditPoint[])[], { maxVisible: max, spread }: Pick<TrackEditModel<unknown>, 'maxVisible' | 'spread'>, keep: (node: Node) => boolean): Node[] | null {
  const bounds = map.getBounds().pad(0.1), nodes: Node[] = []
  for (let path = 0; path < paths.length; path++) {
    const points = paths[path]!
    for (let index = 0; index < points.length; index++) {
      const point = points[index]!
      if (bounds.contains([point.latitude, point.longitude])) { nodes.push({ path, index }); if (nodes.length > max) return null }
    }
  }
  return spread && nodes.length > spread.over ? spreadNodes(map, paths, nodes, spread.pixels, keep) : nodes
}
/** Los waypoints dentro de la vista (como mucho MAX_MARKS). */
function visibleMarks(map: L.Map, marks: readonly EditPoint[]): Node[] {
  const bounds = map.getBounds().pad(0.1), nodes: Node[] = []
  for (let index = 0; index < marks.length && nodes.length < MAX_MARKS; index++) if (bounds.contains([marks[index]!.latitude, marks[index]!.longitude])) nodes.push({ path: MARK_PATH, index })
  return nodes
}
const undoStep = <T,>(state: EditorState<T>): EditorState<T> => state.history.length && state.value !== null
  ? { ...state, value: state.history.at(-1)!, history: state.history.slice(0, -1), future: [...state.future, state.value], selected: null } : state
const redoStep = <T,>(state: EditorState<T>): EditorState<T> => state.future.length && state.value !== null
  ? { ...state, value: state.future.at(-1)!, future: state.future.slice(0, -1), history: [...state.history, state.value], selected: null } : state

export function useTrackEditor<T>({ mapRef, areaRef, value: initial, model, color, exclusive = false, paused = false, onSave, onCancel, onPlace, onPick, placingMarks = false, ignoreMarks = false, nodeLabel, previewNext = false }: {
  mapRef: RefObject<L.Map | null>
  areaRef: RefObject<HTMLDivElement | null>
  /** null: sin edición. */
  value: T | null
  /** Constante del módulo (PLAN_MODEL o GPX_MODEL). */
  model: TrackEditModel<T>
  color: string
  exclusive?: boolean
  onSave: (value: T) => void
  onCancel: () => void
  /** Clic en el mapa fuera de puntos y tramos (la herramienta elegida: poner un punto, un waypoint…); null no cambia nada. */
  onPlace?: (value: T, point: EditPoint) => T | null
  /** Clic en un punto; true: lo usa la herramienta (Puente) y no se elige. */
  onPick?: (path: number, index: number) => boolean
  /** Herramienta Waypoints: el clic va a `onPlace` aunque caiga sobre el track; solo se cogen los waypoints. */
  placingMarks?: boolean
  /** Puente: solo se cogen los puntos del track, aunque tengan un waypoint encima. */
  ignoreMarks?: boolean
  /** Lo que se ve en lugar de la bolita de un punto (icono de inicio y final, número) o encima de ella (A› y ‹B del Puente). */
  nodeLabel?: (path: number, index: number, count: number) => NodeLabel
  /** Línea discontinua del último punto al ratón: por dónde irá el siguiente (herramienta Puntos de ruta). */
  previewNext?: boolean
  /** «Desplazar vista»: el ratón mueve el mapa y no edita. */
  paused?: boolean
}) {
  const [state, setState] = useState<EditorState<T>>({ source: null, value: null, history: [], future: [], selected: null })
  if (state.source !== initial) setState({ source: initial, value: initial, history: [], future: [], selected: null })
  const value = state.source === initial ? state.value : initial
  const active = value !== null
  const [view, setView] = useState(0)
  const [hidden, setHidden] = useState(false)
  const layers = useRef<{ group: L.LayerGroup; lines: L.Polyline; pending: L.Polyline; preview: L.Polyline; marks: L.LayerGroup; nodes: L.LayerGroup; labels: L.LayerGroup; renderer: L.Renderer } | null>(null)

  useEffect(() => {
    const map = mapRef.current
    if (!active || !map) return
    const pane = map.getPane('trackDraft') ?? map.createPane('trackDraft')
    pane.style.zIndex = '450'; pane.style.pointerEvents = 'none'
    const renderer = L.svg({ pane: 'trackDraft' })
    const group = L.layerGroup().addTo(map)
    const lines = L.polyline([], { renderer, pane: 'trackDraft', interactive: false, weight: 3 }).addTo(group)
    const pending = L.polyline([], { renderer, pane: 'trackDraft', interactive: false, weight: 3, dashArray: '2 7' }).addTo(group)
    const preview = L.polyline([], { renderer, pane: 'trackDraft', interactive: false, weight: 2, opacity: .7, dashArray: '4 6' }).addTo(group)
    const marks = L.layerGroup().addTo(group)
    const nodes = L.layerGroup().addTo(group)
    const labelPane = map.getPane('trackDraftLabels') ?? map.createPane('trackDraftLabels')
    labelPane.style.zIndex = '460'; labelPane.style.pointerEvents = 'none'
    const markPane = map.getPane('trackDraftMarks') ?? map.createPane('trackDraftMarks')
    markPane.style.zIndex = '470'; markPane.style.pointerEvents = 'none'
    const labels = L.layerGroup().addTo(group)
    layers.current = { group, lines, pending, preview, marks, nodes, labels, renderer }
    const moved = () => setView(tick => tick + 1)
    map.on('moveend zoomend', moved)
    return () => { map.off('moveend zoomend', moved); group.remove(); layers.current = null }
  }, [active, mapRef])

  // Los puntos que se ven, para saber si el ratón está encima de uno sin volver a buscarlos en cada movimiento.
  const shown = useRef<Node[]>([])
  useEffect(() => {
    const current = layers.current, map = mapRef.current
    if (!current || !map || value === null) return
    const toLatLngs = (lines: readonly (readonly EditPoint[])[]) => lines.map(line => line.map(point => L.latLng(point.latitude, point.longitude)))
    current.lines.setLatLngs(toLatLngs(model.lines(value))).setStyle({ color })
    current.pending.setLatLngs(toLatLngs(model.pending?.(value) ?? [])).setStyle({ color })
    current.nodes.clearLayers()
    current.labels.clearLayers()
    const paths = model.paths(value)
    const marks = model.marks(value), isChosen = (node: Node) => state.selected?.path === node.path && state.selected.index === node.index
    current.marks.clearLayers()
    const markNodes = visibleMarks(map, marks)
    for (const node of markNodes) {
      const mark = marks[node.index]!
      L.marker([mark.latitude, mark.longitude], { pane: 'trackDraftMarks', interactive: false, keyboard: false, icon: waypointDivIcon(waypointIcon(mark), isChosen(node) ? 'is-chosen' : '') }).addTo(current.marks)
    }
    const nodes = visibleNodes(map, paths, model, node => isChosen(node) || Boolean(nodeLabel?.(node.path, node.index, paths[node.path]!.length).above))
    shown.current = [...markNodes, ...(nodes ?? [])]
    setHidden(nodes === null)
    for (const node of nodes ?? []) {
      const point = paths[node.path]![node.index]!, chosen = isChosen(node)
      const label = nodeLabel?.(node.path, node.index, paths[node.path]!.length)
      if (!label || label.above) L.circleMarker([point.latitude, point.longitude], { renderer: current.renderer, pane: 'trackDraft', interactive: false,
        radius: chosen ? 7 : model.maxVisible === Infinity ? 5 : 4, color, weight: 2, fillColor: chosen ? color : '#ffffff', fillOpacity: 1 }).addTo(current.nodes)
      if (label) L.marker([point.latitude, point.longitude], { pane: 'trackDraftLabels', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'map-track-node-label' + (label.above ? ' is-above' : '') + (chosen ? ' is-chosen' : ''), html: label.html, iconSize: [0, 0] }) }).addTo(current.labels)
    }
  }, [value, color, state.selected, model, mapRef, view, nodeLabel])

  // Preview of the next stretch: drawn straight on its layer, without rendering the module at every mouse move.
  const tail = previewNext && !paused && value !== null ? model.paths(value).at(-1)?.at(-1) ?? null : null
  useEffect(() => {
    const area = areaRef.current, map = mapRef.current
    if (!tail || !area || !map) return
    const clear = () => { layers.current?.preview.setLatLngs([]) }
    const draw = (event: PointerEvent) => {
      // A finger always moves pressed; over the buttons or while dragging there is no next point.
      if (event.buttons || (event.target as Element).closest(OUTSIDE)) { clear(); return }
      const at = map.mouseEventToLatLng(event)
      layers.current?.preview.setStyle({ color }).setLatLngs([[tail.latitude, tail.longitude], at])
    }
    area.addEventListener('pointermove', draw); area.addEventListener('pointerleave', clear)
    return () => { area.removeEventListener('pointermove', draw); area.removeEventListener('pointerleave', clear); clear() }
  }, [tail, areaRef, mapRef, color])

  const latest = useRef({ value, state, onSave, onCancel, onPlace, onPick, placingMarks, ignoreMarks })
  useEffect(() => { latest.current = { value, state, onSave, onCancel, onPlace, onPick, placingMarks, ignoreMarks } })

  useEffect(() => {
    const area = areaRef.current, map = mapRef.current
    if (!active || paused || !area || !map) return
    let down: { id: number; x: number; y: number; node: Node | null; moved: boolean; before: T; selected: Node | null } | null = null
    const change = (next: T, selected: Node | null, before = latest.current.value as T) =>
      setState(current => ({ ...current, value: next, history: [...current.history, before].slice(-HISTORY), future: [], selected }))
    const attempt = (run: () => void) => { try { run() } catch { /* not allowed here (e.g. fewer than two points): nothing changes */ } }
    const toPoint = (event: MouseEvent) => {
      const latLng = map.mouseEventToLatLng(event).wrap()
      return { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, latLng.lat)), longitude: latLng.lng }
    }
    const screen = (point: EditPoint) => map.latLngToContainerPoint([point.latitude, point.longitude])
    const isSelected = (node: Node) => { const chosen = latest.current.state.selected; return chosen?.path === node.path && chosen.index === node.index }
    const markAt = (event: MouseEvent): Node | null => {
      if (latest.current.ignoreMarks) return null
      const marks = model.marks(latest.current.value as T), mouse = map.mouseEventToContainerPoint(event)
      let best: Node | null = null, distance = MARK_RADIUS
      for (const node of visibleMarks(map, marks)) { const d = screen(marks[node.index]!).distanceTo(mouse); if (d <= distance) { distance = d; best = node } }
      return best
    }
    const move = (value: T, node: Node, point: EditPoint) => node.path === MARK_PATH ? model.moveMark(value, node.index, point) : model.move(value, node.path, node.index, point)
    const remove = (value: T, node: Node) => node.path === MARK_PATH ? model.removeMark(value, node.index) : model.remove(value, node.path, node.index)
    const nodeAt = (event: MouseEvent): Node | null => {
      const mark = markAt(event)
      if (mark || latest.current.placingMarks) return mark
      const value = latest.current.value as T, paths = model.paths(value), nodes = visibleNodes(map, paths, model, isSelected)
      if (!nodes) return null
      const mouse = map.mouseEventToContainerPoint(event)
      let best: Node | null = null, distance = HIT_RADIUS
      for (const node of nodes) { const d = screen(paths[node.path]![node.index]!).distanceTo(mouse); if (d <= distance) { distance = d; best = node } }
      return best
    }
    const legAt = (event: MouseEvent): Node | null => {
      const value = latest.current.value as T, paths = model.paths(value), nodes = visibleNodes(map, paths, model, isSelected)
      if (!nodes) return null
      const mouse = map.mouseEventToContainerPoint(event), seen = new Set<string>()
      let best: Node | null = null, distance = SEGMENT_RADIUS
      // A plan has few legs, and one can cross the view with both ends outside: all are tried.
      const near = model.maxVisible === Infinity ? paths.flatMap((points, path) => points.map((_, index) => ({ path, index }))) : nodes
      for (const node of near) for (const after of [node.index - 1, node.index]) {
        const points = paths[node.path]!, key = node.path + ':' + after
        if (after < 0 || after + 1 >= points.length || seen.has(key)) continue
        seen.add(key)
        const line = (model.leg?.(value, node.path, after) ?? [points[after]!, points[after + 1]!]).map(screen)
        for (let at = 1; at < line.length; at++) {
          const d = segmentDistance(mouse, line[at - 1]!, line[at]!)
          if (d <= distance) { distance = d; best = { path: node.path, index: after } }
        }
      }
      return best
    }
    const swallowNextClick = () => {
      window.addEventListener('click', swallow, true)
      setTimeout(() => window.removeEventListener('click', swallow, true), 400)
    }
    function swallow(event: MouseEvent) { event.stopPropagation(); event.preventDefault(); window.removeEventListener('click', swallow, true) }
    // Encima de un punto, la mano abierta (o el dedo del Puente); lo pone map.module.css.
    function hover(event: PointerEvent) {
      const value = latest.current.value
      if (event.buttons || value === null) return
      const mouse = map!.mouseEventToContainerPoint(event), paths = model.paths(value), marks = model.marks(value)
      const over = !(event.target as Element).closest(OUTSIDE) && shown.current.some(node => {
        const isMark = node.path === MARK_PATH, point = isMark ? marks[node.index] : paths[node.path]?.[node.index]
        if (point === undefined || (isMark ? latest.current.ignoreMarks : latest.current.placingMarks)) return false
        return screen(point).distanceTo(mouse) <= (isMark ? MARK_RADIUS : HIT_RADIUS)
      })
      area!.toggleAttribute('data-over-point', over)
    }
    // Interrupted (the browser takes the press away, or the edition closes or pauses): the point goes back to where it was.
    function giveUp() {
      const start = down
      down = null
      setGrabbing(false)
      if (start?.moved) setState(current => current.value === null ? current : { ...current, value: start.before, selected: start.selected })
    }
    function pointerCancel(event: PointerEvent) { if (!down || down.id === event.pointerId) giveUp() }
    function pointerDown(event: PointerEvent) {
      // A second finger moves the map: the first one no longer places a point.
      if (!event.isPrimary) { if (down && !down.moved) down = null; return }
      if (event.button !== 0 || (event.target as Element).closest(OUTSIDE)) return
      const node = nodeAt(event)
      down = { id: event.pointerId, x: event.clientX, y: event.clientY, node, moved: false, before: latest.current.value as T, selected: latest.current.state.selected }
      // On a point the press is the editor's (the map does not pan); elsewhere a drag still pans the map (not in the Plano).
      if (node !== null || exclusive) { event.preventDefault(); event.stopPropagation() }
      if (node !== null) area!.setPointerCapture?.(event.pointerId)
    }
    // Leaflet takes fingers and pens from their touch events: on a point, they must not pan the map either.
    function touchStart(event: TouchEvent) { if (down && down.node !== null) event.stopPropagation() }
    function pointerMove(event: PointerEvent) {
      const start = down
      if (!start) { hover(event); return }
      if (start.id !== event.pointerId || start.node === null) return
      if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= CLICK_SLOP) return
      event.stopPropagation()
      start.moved = true
      setGrabbing(true, true)
      const node = start.node, point = toPoint(event)
      setState(current => current.value !== null ? { ...current, value: move(current.value, node, point), selected: node } : current)
    }
    function pointerUp(event: PointerEvent) {
      const start = down
      if (start && start.id !== event.pointerId) return
      down = null
      setGrabbing(false)
      if (!start) return
      if (start.node !== null || exclusive) event.stopPropagation()
      if (start.node !== null && start.moved) {
        // The whole drag is one step of the editor's undo.
        setState(current => ({ ...current, history: [...current.history, start.before].slice(-HISTORY), future: [] }))
        swallowNextClick(); return
      }
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP) return // a drag pans the map
      if (start.node !== null) {
        swallowNextClick()
        const node = start.node
        if (node.path !== MARK_PATH && latest.current.onPick?.(node.path, node.index)) return
        // The chosen point or waypoint pressed again stops being chosen (Angie, 1-1).
        setState(current => ({ ...current, selected: current.selected?.path === node.path && current.selected.index === node.index ? null : node })); return
      }
      const leg = latest.current.placingMarks ? null : legAt(event)
      const placed = leg === null ? latest.current.onPlace?.(latest.current.value as T, toPoint(event)) : null
      if (placed) {
        // A new waypoint stays chosen, ready to write its description.
        const last = model.marks(placed).length - 1
        swallowNextClick(); change(placed, last >= model.marks(latest.current.value as T).length ? { path: MARK_PATH, index: last } : null)
      }
      else if (leg !== null) { swallowNextClick(); attempt(() => change(model.insert(latest.current.value as T, leg.path, leg.index, toPoint(event)), { path: leg.path, index: leg.index + 1 })) }
      else {
        if (exclusive) swallowNextClick()
        setState(current => ({ ...current, selected: null }))
      }
    }
    function contextMenu(event: MouseEvent) {
      const node = nodeAt(event)
      if (node === null) return
      event.preventDefault(); event.stopPropagation()
      attempt(() => change(remove(latest.current.value as T, node), null))
    }
    function key(event: KeyboardEvent) {
      const { value: current, state: now, onSave: save, onCancel: cancel } = latest.current
      if (current === null || !keyForWindow(area!) || (event.target as Element | null)?.closest('input,textarea,select,[contenteditable="true"]')) return
      const stop = () => { event.preventDefault(); event.stopPropagation() }
      if (event.key === 'Escape') { stop(); cancel() }
      else if (event.key === 'Enter') { stop(); save(current) }
      else if (event.key === 'Delete' || event.key === 'Backspace') {
        stop()
        const chosen = now.selected
        if (chosen) attempt(() => change(remove(current, chosen), null, current))
      } else if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key.toLowerCase() === 'z' || event.code === 'KeyZ' || event.key.toLowerCase() === 'y' || event.code === 'KeyY')) {
        // Inside the editor Ctrl+Z and Ctrl+Y go through the changes of this edition (the Mapa's undo is for saved versions).
        stop()
        const isZ = event.key.toLowerCase() === 'z' || event.code === 'KeyZ'
        setState(isZ && !event.shiftKey ? undoStep : redoStep)
      }
    }
    area.addEventListener('pointerdown', pointerDown, true)
    area.addEventListener('touchstart', touchStart, { capture: true, passive: true })
    area.addEventListener('pointermove', pointerMove, true)
    area.addEventListener('pointerup', pointerUp, true)
    area.addEventListener('pointercancel', pointerCancel, true)
    area.addEventListener('contextmenu', contextMenu, true)
    document.addEventListener('keydown', key, true)
    return () => {
      giveUp(); area.removeAttribute('data-over-point'); area.removeEventListener('pointercancel', pointerCancel, true)
      area.removeEventListener('pointerdown', pointerDown, true); area.removeEventListener('pointermove', pointerMove, true)
      area.removeEventListener('pointerup', pointerUp, true); area.removeEventListener('contextmenu', contextMenu, true)
      area.removeEventListener('touchstart', touchStart, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [active, paused, areaRef, mapRef, exclusive, model])

  const paths = value === null ? [] : model.paths(value)
  const chosen = state.selected, chosenPath = chosen ? paths[chosen.path] : undefined
  function trim(side: 'start' | 'end') {
    if (value === null || !chosen) return
    try {
      const next = model.trim(value, chosen.path, chosen.index, side)
      setState(current => ({ ...current, value: next, history: [...current.history, value].slice(-HISTORY), future: [],
        selected: side === 'start' ? { path: Math.min(chosen.path, model.paths(next).length - 1), index: 0 } : chosen }))
    } catch { /* fewer than two points would remain */ }
  }
  return {
    value, selected: state.selected, select: (node: Node | null) => setState(current => ({ ...current, selected: node })), changed: state.history.length > 0,
    /** Puntos editables (los de control en un track creado). */
    pointCount: paths.reduce((sum, path) => sum + path.length, 0),
    /** true: hay demasiados puntos a la vista; hay que acercar para editarlos. */
    hidden: active && hidden,
    distanceMeters: value === null ? 0 : model.distance ? model.distance(value) : model.lines(value).reduce((sum, line) => sum + draftDistance(line), 0),
    /** Los botones Deshacer y Rehacer actúan sobre la edición mientras dura (como Ctrl+Z y Ctrl+Y). */
    canUndo: state.history.length > 0, canRedo: state.future.length > 0,
    undo: () => setState(undoStep), redo: () => setState(redoStep),
    /** Cambia el valor como un paso de deshacer (rangos, Enrutar, datos…). */
    commit: (update: (value: T) => T) => setState(current => {
      if (current.value === null) return current
      const next = update(current.value)
      return next === current.value ? current : { ...current, value: next, history: [...current.history, current.value].slice(-HISTORY), future: [] }
    }),
    /** Recortar desde el punto elegido (6d); cada lado solo si quedan al menos dos puntos en su trazo. */
    canTrimStart: Boolean(chosen && chosenPath && chosen.index > 0 && chosenPath.length - chosen.index >= 2),
    canTrimEnd: Boolean(chosen && chosenPath && chosen.index < chosenPath.length - 1 && chosen.index >= 1),
    trim,
    /** Cortar en el punto elegido: solo por dentro, con al menos dos puntos a cada lado (contando el del corte). */
    canSplit: Boolean(chosen && chosenPath && chosen.index > 0 && chosen.index < chosenPath.length - 1),
  }
}
