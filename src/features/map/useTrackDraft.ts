import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import * as L from 'leaflet'
import type { PlanControlPoint, PlanLeg, TrackPlan } from './gpxPlan'
import { geographicDistance } from './gpxMetrics'
import { RoutingError, routingMessage } from './routingProvider'
import type { RoutingProfile, RoutingProvider } from './routingProvider'
import { MAX_MAP_LATITUDE } from './mapNavigation'

/**
 * Crear track en el Mapa (paso 5b del planteamiento GPX, 18-12), con los gestos del Plumín:
 * cada clic pone un punto; arrastrar mueve el mapa; Retroceso (o Ctrl+Z mientras se dibuja) quita el último; Enter, Espacio o un clic en el último punto
 * terminan; un clic en el primero (con tres o más) cierra el recorrido y termina; Esc borra lo dibujado y, sin puntos, sale.
 * En el Plano (5c) el clic izquierdo es solo del track: no llega a las figuras, los pines ni las notas. El mapa se mueve con el
 * botón central y la rueda, como con cualquier herramienta del Plano (allí arrastrar con el izquierdo no lo mueve).
 * Enrutado (paso 7b, 25-12): cada tramo nuevo usa el modo elegido (Recta o un perfil); el enrutado se pide al proveedor y,
 * mientras llega o si falla, el tramo se ve recto y discontinuo («pendiente»).
 */
/** Recta, or a routing profile. */
export type DraftMode = 'recta' | RoutingProfile
interface DraftLeg { id: number; leg: PlanLeg; /** Why it is not routed (no network, no path…). */ problem?: string }
const HIT_RADIUS = 10, CLICK_SLOP = 5
const OUTSIDE = '.map-zoom,.map-toolbar,.map-panel-toggles,.map-search-results,.leaflet-control,.map-draft-status'

/** Length of a plan along its routed legs. */
function planDistance(plan: TrackPlan) {
  const path = plan.controlPoints.flatMap((point, index) => [point, ...(plan.legs[index]?.points ?? [])])
  return draftDistance(path)
}
export function draftDistance(points: readonly PlanControlPoint[]) {
  let meters = 0
  for (let index = 1; index < points.length; index++) meters += geographicDistance(points[index - 1]!, points[index]!)
  return meters
}

export function useTrackDraft({ mapRef, areaRef, active, color, paused, exclusive = false, mode, router, onFinish, onExit }: {
  mapRef: RefObject<L.Map | null>
  areaRef: RefObject<HTMLDivElement | null>
  active: boolean
  color: string
  /** Con el diálogo del nombre abierto: se ve lo dibujado, pero no se añade nada. */
  paused: boolean
  /** Plano: el clic izquierdo no llega a la superficie de dibujo (figuras, pines, notas). */
  exclusive?: boolean
  /** How each new leg goes. */
  mode: DraftMode
  router: RoutingProvider
  /** The drawing is done (the plan is read from `plan` when it is saved, so routes still on their way get in). */
  onFinish: () => void
  onExit: () => void
}) {
  const [points, setPoints] = useState<PlanControlPoint[]>([])
  const [legs, setLegs] = useState<DraftLeg[]>([])
  // Puntos quitados con Retroceso o Deshacer (con su tramo), para Rehacer; un punto nuevo los olvida.
  const [removed, setRemoved] = useState<{ point: PlanControlPoint; leg?: DraftLeg }[]>([])
  const nextId = useRef(1), requests = useRef(new Map<number, AbortController>())
  const [routing, setRouting] = useState(0)
  const [cursor, setCursor] = useState<PlanControlPoint | null>(null)
  const layers = useRef<{ group: L.LayerGroup; line: L.Polyline; pending: L.LayerGroup; preview: L.Polyline; nodes: L.LayerGroup; renderer: L.Renderer } | null>(null)
  if (!active && (points.length || cursor || removed.length || legs.length || routing)) { setPoints([]); setLegs([]); setCursor(null); setRemoved([]); setRouting(0) }
  // Routes still on their way when the drawing ends are dropped (their answer would change nothing).
  useEffect(() => { if (!active) { for (const request of requests.current.values()) request.abort(); requests.current.clear() } }, [active])
  useEffect(() => () => { for (const request of requests.current.values()) request.abort() }, [])

  /** Asks for the route of a leg; the answer replaces its points (if the leg is still there). */
  function route(item: DraftLeg, from: PlanControlPoint, to: PlanControlPoint) {
    const profile = item.leg.profile
    if (item.leg.mode !== 'enrutado' || !profile) return
    const request = new AbortController()
    requests.current.set(item.id, request); setRouting(count => count + 1)
    router.route([from, to], profile as RoutingProfile, request.signal).then(result => {
      const inner = result.points.slice(1, -1)
      setLegs(current => current.map(other => other.id === item.id ? { id: item.id, leg: { ...other.leg, state: 'ok', points: inner } } : other))
    }, error => {
      if (request.signal.aborted) return
      const reason = error instanceof RoutingError ? error.reason : 'servicio'
      setLegs(current => current.map(other => other.id === item.id ? { ...other, leg: { ...other.leg, state: reason === 'sinRuta' ? 'error' : 'pendiente' }, problem: routingMessage(reason) } : other))
    }).finally(() => { if (requests.current.get(item.id) === request) { requests.current.delete(item.id); setRouting(count => count - 1) } })
  }
  function addPoint(current: PlanControlPoint[], point: PlanControlPoint) {
    const last = current.at(-1)
    setPoints([...current, point]); setRemoved([])
    if (!last) return
    const item: DraftLeg = { id: nextId.current++, leg: mode === 'recta' ? { mode: 'recta', state: 'ok', points: [] } : { mode: 'enrutado', state: 'pendiente', profile: mode, points: [] } }
    setLegs(list => [...list, item])
    route(item, last, point)
  }
  function dropLeg(item: DraftLeg | undefined) {
    if (!item) return
    const request = requests.current.get(item.id)
    if (request) { request.abort(); requests.current.delete(item.id); setRouting(count => count - 1) }
  }

  // Layers: own pane above the GPX tracks and overlays, below markers.
  useEffect(() => {
    const map = mapRef.current
    if (!active || !map) return
    const pane = map.getPane('trackDraft') ?? map.createPane('trackDraft')
    pane.style.zIndex = '450'; pane.style.pointerEvents = 'none'
    const renderer = L.svg({ pane: 'trackDraft' })
    const style = { renderer, pane: 'trackDraft', interactive: false }
    const group = L.layerGroup().addTo(map)
    const line = L.polyline([], { ...style, weight: 3 }).addTo(group)
    const pending = L.layerGroup().addTo(group)
    const preview = L.polyline([], { ...style, weight: 2, dashArray: '6 6' }).addTo(group)
    const nodes = L.layerGroup().addTo(group)
    layers.current = { group, line, pending, preview, nodes, renderer }
    return () => { group.remove(); layers.current = null }
  }, [active, mapRef])

  useEffect(() => {
    const current = layers.current
    if (!current) return
    const latLngs = points.map(point => L.latLng(point.latitude, point.longitude))
    // Legs still waiting for a route are left out of the solid line and drawn dashed.
    const runs: L.LatLng[][] = latLngs.length ? [[latLngs[0]!]] : []
    legs.forEach((item, index) => {
      const next = latLngs[index + 1]
      if (!next) return
      if (item.leg.state === 'ok') runs.at(-1)!.push(...item.leg.points.map(point => L.latLng(point.latitude, point.longitude)), next)
      else runs.push([next])
    })
    current.line.setLatLngs(runs.filter(run => run.length > 1)).setStyle({ color })
    current.pending.clearLayers()
    legs.forEach((item, index) => { if (item.leg.state !== 'ok' && latLngs[index + 1]) L.polyline([latLngs[index]!, latLngs[index + 1]!], { renderer: current.renderer, pane: 'trackDraft', interactive: false, color, weight: 3, dashArray: '2 6', opacity: .9 }).addTo(current.pending) })
    current.preview.setLatLngs(cursor && latLngs.length && !paused ? [latLngs.at(-1)!, L.latLng(cursor.latitude, cursor.longitude)] : []).setStyle({ color })
    current.nodes.clearLayers()
    latLngs.forEach((latLng, index) => L.circleMarker(latLng, { renderer: current.renderer, pane: 'trackDraft', interactive: false,
      radius: index === 0 || index === latLngs.length - 1 ? 5 : 4, color, weight: 2, fillColor: index === 0 ? color : '#ffffff', fillOpacity: 1 }).addTo(current.nodes))
  }, [points, legs, cursor, color, paused, active])

  const undoPoint = () => {
    const last = points.at(-1)
    if (!last) return
    const leg = points.length > 1 ? legs.at(-1) : undefined
    dropLeg(leg)
    setPoints(points.slice(0, -1)); setLegs(leg ? legs.slice(0, -1) : legs); setRemoved([...removed, { point: last, leg }])
  }
  const redoPoint = () => {
    const back = removed.at(-1), before = points.at(-1)
    if (!back) return
    setPoints([...points, back.point]); setRemoved(removed.slice(0, -1))
    if (back.leg && before) {
      // A leg that was still on its way when it was taken off is asked for again.
      const leg = back.leg.leg.mode === 'enrutado' && back.leg.leg.state !== 'ok' ? { ...back.leg, leg: { ...back.leg.leg, state: 'pendiente' as const }, problem: undefined } : back.leg
      setLegs([...legs, leg]); if (leg !== back.leg) route(leg, before, back.point)
    }
  }
  const clear = () => { for (const item of legs) dropLeg(item); setPoints([]); setLegs([]); setRemoved([]) }
  const latest = useRef({ points, onFinish, onExit, paused, undoPoint, redoPoint, addPoint, clear })
  useEffect(() => { latest.current = { points, onFinish, onExit, paused, undoPoint, redoPoint, addPoint, clear } })

  useEffect(() => {
    const area = areaRef.current, map = mapRef.current
    if (!active || !area || !map) return
    let down: { id: number; x: number; y: number } | null = null
    const toPoint = (event: MouseEvent): PlanControlPoint => {
      const latLng = map.mouseEventToLatLng(event).wrap()
      return { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, latLng.lat)), longitude: latLng.lng }
    }
    const near = (event: MouseEvent, point: PlanControlPoint | undefined) => {
      if (!point) return false
      const screen = map.latLngToContainerPoint([point.latitude, point.longitude]), mouse = map.mouseEventToContainerPoint(event)
      return screen.distanceTo(mouse) <= HIT_RADIUS
    }
    function pointerDown(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest(OUTSIDE)) return
      down = { id: event.pointerId, x: event.clientX, y: event.clientY }
      if (exclusive) { event.preventDefault(); event.stopPropagation() }
    }
    function pointerUp(event: PointerEvent) {
      const start = down
      down = null
      if (exclusive && start) event.stopPropagation()
      if (!start || start.id !== event.pointerId || latest.current.paused) return
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP) return // a drag pans the map
      const { points: current, onFinish: finish } = latest.current
      // The click belongs to the drawing: nothing under it (tracks, markers) is selected.
      window.addEventListener('click', swallow, true)
      setTimeout(() => window.removeEventListener('click', swallow, true), 400)
      if (current.length >= 2 && near(event, current.at(-1))) { finish(); return }
      if (current.length >= 3 && near(event, current[0])) { latest.current.addPoint(current, { ...current[0]! }); finish(); return }
      if (current.length && near(event, current.at(-1))) return // the same point twice
      latest.current.addPoint(current, toPoint(event))
    }
    function swallow(event: MouseEvent) { event.stopPropagation(); event.preventDefault(); window.removeEventListener('click', swallow, true) }
    function move(event: PointerEvent) { if (event.pointerType === 'mouse') setCursor(toPoint(event)) }
    function leave() { setCursor(null) }
    function key(event: KeyboardEvent) {
      const { points: current, onFinish: finish, onExit: exit, paused: stopped } = latest.current
      // The mode list of the status box (and any button with the focus) keeps its own keys.
      if (stopped || (event.target as Element | null)?.closest('input,textarea,select,button,[role="menu"],[contenteditable="true"]')) return
      // Supr or Retroceso with nothing drawn must not delete the Plano's selection while a track is being created.
      if ((event.key === 'Delete' || event.key === 'Backspace') && !current.length) { event.preventDefault(); event.stopPropagation(); return }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (current.length) latest.current.clear(); else exit() }
      else if ((event.key === 'Backspace' || ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z')) && current.length) { event.preventDefault(); event.stopPropagation(); latest.current.undoPoint() }
      else if ((event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === 'y' || (event.shiftKey && event.key.toLowerCase() === 'z'))) { event.preventDefault(); event.stopPropagation(); latest.current.redoPoint() }
      else if ((event.key === 'Enter' || event.key === ' ') && current.length >= 2) { event.preventDefault(); event.stopPropagation(); finish() }
    }
    area.addEventListener('pointerdown', pointerDown, true)
    area.addEventListener('pointerup', pointerUp, true)
    area.addEventListener('pointermove', move)
    area.addEventListener('pointerleave', leave)
    document.addEventListener('keydown', key, true)
    return () => {
      area.removeEventListener('pointerdown', pointerDown, true); area.removeEventListener('pointerup', pointerUp, true)
      area.removeEventListener('pointermove', move); area.removeEventListener('pointerleave', leave)
      document.removeEventListener('keydown', key, true)
    }
  }, [active, areaRef, mapRef, exclusive])

  /** Los botones Deshacer y Rehacer del Mapa actúan sobre el dibujo mientras dura (como Retroceso, Ctrl+Z y Ctrl+Y). */
  const plan: TrackPlan | null = points.length >= 2 && legs.length === points.length - 1 ? { controlPoints: points, legs: legs.map(item => item.leg) } : null
  /** 7e: asks again for the legs that stayed straight (no network, quota…). */
  function retry() {
    legs.forEach((item, index) => {
      const from = points[index], to = points[index + 1]
      if (!item.problem || item.leg.state === 'ok' || item.leg.mode !== 'enrutado' || !from || !to || requests.current.has(item.id)) return
      const fresh = { ...item, leg: { ...item.leg, state: 'pendiente' as const }, problem: undefined }
      setLegs(current => current.map(other => other.id === item.id ? fresh : other))
      route(fresh, from, to)
    })
  }
  const problems = legs.flatMap((item, index) => item.problem && item.leg.state !== 'ok' ? [{ leg: index + 1, text: item.problem }] : [])
  return { points, plan, routing, problems, distanceMeters: plan ? planDistance(plan) : draftDistance(points), clear, retry, undo: undoPoint, redo: redoPoint, canUndo: points.length > 0, canRedo: removed.length > 0 }
}
