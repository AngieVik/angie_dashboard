import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { focusField, touchPointer } from '@/platform/touchInput'
import type { ChangeEvent, CSSProperties, PointerEvent, ReactNode } from 'react'
import { ArrowRightLeft, Astroid, Bridge, ChartLine, Combine, Copy, PanelRightClose, PanelRightOpen, Download, Earth, Eye, EyeOff, FileDatabase, FolderOpen, Flag, Hand, Milestone, Minus, Mountain, PencilLine, Plus, Redo, Road, Route, RouteArrowRight, Save, ScissorsLineDashed, Search, Spline, Trash, Undo, Waypoints, X } from 'lucide-react'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import * as L from 'leaflet'
import { useSettings } from '../settings/useSettings'
import { useReducedMotion } from '../settings/useAccessibilityPreferences'
import { formatDistance, formatElevation, formatInstant } from '@/platform/formatting'
import { trackPointCursor } from '@/components/iconCursors'
import { PersonEllipse } from '@/components/PersonEllipseIcon'
import { useRecentChange } from '@/hooks/useRecentChange'
import { Button } from '@/components/ui/button'
import { TitleClose } from '@/components/ui/title-close'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { InputGroup } from '@/components/ui/input-group'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Slider } from '@/components/ui/slider'
import { notify, toast } from '@/components/ui/sonner'
import { limitReason } from '@/features/notices/editProblem'
import { textoNotificacion } from '@/features/notices/notificaciones'
import { GpxMissingError, gpxReason, notifyGpxProblem } from './gpxProblem'
import { createPortal } from 'react-dom'
import { DrawingControls } from '../drawing/DrawingControls'
import { mapThemes } from './mapOverlays'
import { ActiveOverlay, MapOverlaysPanel, type LayerStatus } from './MapOverlaysPanel'
import { MapPointCard, type CardBox } from './MapPointCard'
import { MapPointInfo } from './MapPointInfo'
import type { MapPoint } from './mapPointData'
import { copyText } from '../../platform/clipboard'
import { measureWork } from '../../platform/workMetrics'
import { budgetIssue, checkGpxPointTotal, INPUT_BUDGETS, InputBudgetError } from '../../domain/input/inputBudgets'
import { parseCoordinate } from '../coordinates/parseCoordinate'
import { toGeographic } from '../coordinates/convertCoordinate'
import type { GeographicCoordinate } from '../coordinates/coordinateTypes'
import { useViewportInteraction, type ModuleGesture } from '../../layout/ViewportContext'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { PK_INTERVALS } from './gpx'
import type { GpxPoint, LoadedGpx } from './gpx'
import { pickGpxFiles, readGpxFile } from './gpxFileAccess'
import { useGpxFiles } from './useGpxFiles'
import { chooseGpxTarget, exportGpx, gpxExportName } from './gpxExport'
import { describeGpx } from './gpxInfo'
import { routeFromGpx } from './gpxToRoute'
import { createdTrackGpx, joinPlans, planDocument, readPlan, reversePlan, ROUTE_PREFERENCES, withoutPlan } from './gpxPlan'
import type { CreatedTrackInfo, PlanLeg, RoutePreference, TrackPlan } from './gpxPlan'
import { openRouteService, ROUTING_PROFILES } from './routingProvider'
import { addPlanRange, bridgePlanRange, pendingLegs, planRanges, removePlanRange, routePendingLegs, setPlanRange } from './routePlan'
import type { RangeProfile } from './routePlan'
import { elevationOrigins } from './gpxElevationSource'
import type { ElevationOrigin } from './gpxElevationSource'
import { applyGpxElevations, applyPlanElevations, elevationsBefore, gpxElevationTargets, lookupElevations, planElevationTargets, trackElevationSources } from './trackElevation'
import { GPX_MODEL, MARK_PATH, PLAN_MODEL, useTrackEditor } from './useTrackEditor'
import type { NodeLabel } from './useTrackEditor'
import { gpxPaths, joinGpxDocuments, reverseGpxDocument } from './gpxPointEdit'
import { writeGpxDocument } from './gpxWriter'
import type { GpxDocument, GpxWaypoint } from './gpxDocument'
import { parseGpxDocument, toGpxData } from './gpxDocument'
import { AlertDialog, AlertDialogCancel, AlertDialogFooter, AlertDialogForm } from '@/components/ui/alert-dialog'
import { Textarea } from '@/components/ui/textarea'
import { FileDialogContent } from '../document/FileDialog'
import type { GpxExportMode } from './gpxExport'
import { releaseRemovedGpx } from '../../storage/gpxResources'
import type { GpxReadHandle } from './gpxFileAccess'
import { geographicDistance, getGpxMetrics } from './gpxMetrics'
import { getGpxStats } from './gpxStats'
import { selectClosestGpx } from './gpxSelectionClient'
import type { GpxLocation } from './gpxMetrics'
import { MAX_MAP_LATITUDE, readMapView, stackOpacities, writeMapView, type MapStack } from './mapNavigation'
import { MAP_BACKGROUNDS, type MapSource } from './mapBackgrounds'
import { keepTilesOnZoom } from './steadyTiles'
import type { MapBackground } from './mapBackgrounds'
import type { MapDocument, MapGpxReference, MapMarker } from '../../domain/document/types'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { replaceMap } from '../document/documentEdits'
import { drawingHistory, recordDrawingEdit, replayDrawingEdit } from '../drawing/drawingHistory'
import { TrackChangedDialog, TrackUnsavedDialog } from './TrackUnsavedDialog'
import { useUnsavedWork } from '@/platform/unsavedWork'
import { WaypointList } from './WaypointList'
import { gpxWithWaypoints, newWaypoint, planWithWaypoints } from './gpxWaypoints'
import { MapMarkers } from './MapMarkers'
import { MapSurfaceContext } from './MapSurfaceContext'
import { MapAttribution } from './MapAttribution'
import { composeAttribution, MDT05_CREDIT, ORS_CREDIT, OSM_CREDIT, SRTM_CREDIT } from './mapAttributionText'
import { classifyMapQuery } from './mapSearch'
import type { MapPlace } from './mapSearch'
import { useMapSearch } from './useMapSearch'
import { useDeviceLocation } from './useDeviceLocation'
import { mapControlVars } from './mapControlStyle'
import { GpxLayers } from './gpxLayers'
import { TRACK_REACH, useTrackHover } from './useTrackHover'
import { useEditedTrack } from './useEditedTrack'
import { coordinateNearLongitude, geographicEnvelope, longitudeShift } from './longitudeGeometry'
import type { GeographicBounds } from './longitudeGeometry'
import { GpxElevationProfile } from './GpxElevationProfile'
import drawingStyles from '../drawing/drawing.module.css'
import toolbarStyles from '@/layout/moduleToolbar.module.css'
import { ReportSelectionResize } from '../document/ReportSelectionResize'
import type { GpxProfileSample } from './gpxProfile'
import styles from './map.module.css'
import { escapeAvailable } from '@/layout/escapeKey'
import { keyForWindow } from '@/layout/windowKeys'
import { gpxColors } from '@/styles/tokenColors'
const gpxColor = (index: number) => { const colors = gpxColors(); return colors[index % colors.length]! }
const randomGpxColor = () => gpxColor(Math.floor(Math.random() * gpxColors().length))

const coordinateText = (point: GeographicCoordinate) => `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`

/** The Perfil of a track being created, which has no file yet. */
const NEW_TRACK = 'track-nuevo'
interface MapSelection extends GeographicCoordinate { gpx?: { fileId: string; location: GpxLocation }; poi?: { source: string; point: MapPoint } }
// The outer tip is (9, 26), matching the marker's geographic anchor.
const SELECTION_PIN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="26" viewBox="0 0 18 26" aria-hidden="true" focusable="false"><path d="M9 26S0 15 0 9a9 9 0 0 1 18 0C18 15 9 26 9 26Z" style="fill: var(--color-map-selection-pin-edge)"/><path d="M9 23.5S1.5 13.8 1.5 9a7.5 7.5 0 0 1 15 0C16.5 13.8 9 23.5 9 23.5Z" style="fill: var(--color-map-selection-pin)"/><circle cx="9" cy="9" r="2.5" style="fill: var(--color-map-selection-pin-edge)"/></svg>'
/** Where the selection is drawn: on the copy of the world in view. */
function selectionPoint(map: L.Map, selected: MapSelection, files: readonly LoadedGpx[]) {
  const gpx = selected.gpx
  return L.latLng(gpxDisplayPoint(map, selected, gpx ? files.find(file => file.id === gpx.fileId) : undefined, gpx?.location.displayLongitude))
}
/** Box the card of a point keeps clear of: 14 px at its sides and the `rise` of its icon; none while it is out of view. */
function pointBox(map: L.Map, at: L.LatLng, rise: number): CardBox | null {
  const { x, y } = map.latLngToContainerPoint(at), size = map.getSize()
  return x < 0 || y < 0 || x > size.x || y > size.y ? null : { left: x - 14, right: x + 14, top: y - rise, bottom: y + 14 }
}
/** Width of a track's line (px): the default and the most its slider gives (24-12). */
const GPX_WIDTH = 3, GPX_WIDTH_MAX = 12
/** Mode of the new legs of a track, while the app is open (25-12). */
/** Crear y editar tracks (paso 7 replanteado con Angie, 25-12): el mismo editor; crear es editar un track nuevo (id null). */
type TrackEditing = ({ id: string | null; kind: 'plan'; plan: TrackPlan; info: CreatedTrackInfo; infoChanged?: boolean } | { id: string; kind: 'gpx'; document: GpxDocument })
  /** El GPX tal como estaba al empezar: Mapa y Plano pueden editar el mismo a la vez. */
  & { from?: { fingerprint: string; name: string } }
/** Metros de recorrido entre los puntos de una ruta creada desde un GPX importado. */
const ROUTE_SPACING = 50
/** Perfiles de un rango: «Puntos de ruta» (recta) y los del enrutador. */
// Iconos de lucide en SVG para los puntos del mapa: power-outlet-type-f (de lucide lab, no viene en lucide-react) y plug (ISC).
const ICON_SVG = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
const OUTLET_SVG = ICON_SVG('<path d="M15 2.458V5a1 1 0 01-1 1h-4a1 1 0 01-1-1V2.458"/><path d="M9 21.542V19a1 1 0 011-1h4a1 1 0 011 1v2.542"/><circle cx="12" cy="12" r="10"/><circle cx="16" cy="12" r="0.5" fill="currentColor"/><circle cx="8" cy="12" r="0.5" fill="currentColor"/>')
const PLUG_SVG = ICON_SVG('<path d="M12 22v-5"/><path d="M15 8V2"/><path d="M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z"/><path d="M9 8V2"/>')
/** `count` puntos repartidos por distancia a lo largo de las líneas del track (para que los recorra el resaltado). */
function pointsAlong(lines: readonly (readonly GpxPoint[])[], count: number): GpxPoint[] {
  const path = lines.flat()
  if (path.length < 2) return []
  const steps = [0]
  for (let index = 1; index < path.length; index++) steps.push(steps[index - 1]! + geographicDistance(path[index - 1]!, path[index]!))
  const total = steps.at(-1)!, spots: GpxPoint[] = []
  let at = 0
  for (let n = 0; n < count; n++) {
    const target = total * n / (count - 1)
    while (at < path.length - 2 && steps[at + 1]! < target) at++
    const span = steps[at + 1]! - steps[at]!, t = span ? (target - steps[at]!) / span : 0
    const a = path[at]!, b = path[at + 1]!
    spots.push({ latitude: a.latitude + (b.latitude - a.latitude) * t, longitude: a.longitude + (b.longitude - a.longitude) * t })
  }
  return spots
}
/** Recorrido del track elegido, en ms: lo que tarda una serpiente, cada cuánto sale otra y lo que dura encendido cada punto. */
const FLASH = { laps: 3, travel: 4200, every: 1900, hold: 700, fade: 300 }
/** Puntos del recorrido: uno cada 9 px de pantalla, casi pegados, con un tope para tracks muy largos o muy acercados. */
function flashSpots(map: L.Map, lines: readonly (readonly GpxPoint[])[]) {
  let pixels = 0, previous: L.Point | null = null
  for (const point of lines.flat()) {
    const at = map.project([point.latitude, point.longitude])
    if (previous) pixels += at.distanceTo(previous)
    previous = at
  }
  return Math.max(12, Math.min(200, Math.round(pixels / 9)))
}
const RANGE_OPTIONS = (enabled: boolean) => [{ value: 'recta', label: 'Puntos de ruta' }, ...ROUTING_PROFILES.map(item => ({ value: item.id, label: item.label, disabled: !enabled }))]
const EMPTY_REFERENCES: MapGpxReference[] = []
const EMPTY_MARKERS: MapMarker[] = []

function fitGpxFiles(map: L.Map | null, files: readonly LoadedGpx[]) {
  if (!map) return
  const bounds = measureWork('gpx.fit-envelope', () =>
    geographicEnvelope(files.map(file => file.data.bounds).filter((bound): bound is GeographicBounds => bound !== undefined), map.getCenter().lng),
  { files: files.length })
  if (bounds) measureWork('gpx.fit-leaflet', () => map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16, animate: false }), { files: files.length })
}

function gpxDisplayPoint(map: L.Map, point: GeographicCoordinate, file: LoadedGpx | undefined, displayLongitude?: number): L.LatLngTuple {
  const bounds = file?.data.bounds
  return displayLongitude !== undefined && bounds
    ? [point.latitude, displayLongitude + longitudeShift(bounds[0][1], bounds[1][1], map.getCenter().lng)]
    : coordinateNearLongitude(point, map.getCenter().lng)
}

export interface MapNotice {
  cartography: string[]
  missing: { id: string; name: string }[]
  errors: string[]
  busy: boolean
  onChoose: (id?: string | null) => void
  onOpenGpx: () => void
}

/** What Leaflet's own pinch uses to follow the fingers: no public method moves the map without closing the movement each time. */
type PinchMap = L.Map & {
  _moveStart: (zoomChanged: boolean, noMoveStart: boolean) => void
  _move: (center: L.LatLng, zoom: number, data: { pinch: boolean; round: boolean }) => void
}

type StackRole = 'base' | 'overlay' | 'underlay'
class BlankTiles extends L.GridLayer {
  protected createTile() { return Object.assign(document.createElement('div'), { className: 'map-tile-blank' }) }
}
function stackTiles(map: L.Map, id: MapBackground, zIndex: number, report: (failing: boolean) => void) {
  const source: MapSource = MAP_BACKGROUNDS[id]
  const options = { attribution: source.attribution || undefined, maxZoom: 19, maxNativeZoom: source.maxNativeZoom, zIndex, className: source.invert ? 'map-tiles-night' : undefined }
  let tiles: L.GridLayer
  if (!source.url) {
    // The black map is drawn locally: no tiles are requested.
    tiles = new BlankTiles({ zIndex })
  } else if (source.wms) {
    tiles = L.tileLayer.wms(source.url, { ...options, layers: source.wms.layers, format: 'image/png', transparent: true, version: '1.3.0', crs: L.CRS.EPSG3857 })
  } else tiles = L.tileLayer(source.url, options)
  const failures = new Set<HTMLImageElement>()
  report(false)
  tiles.on('tileerror', event => { failures.add((event as L.TileErrorEvent).tile); report(true) })
  tiles.on('tileload tileunload', event => { failures.delete((event as L.TileEvent).tile as HTMLImageElement); report(failures.size > 0) })
  return keepTilesOnZoom(tiles).addTo(map)
}

/** Plan: markers and GPX open as sections of the drawing column instead of the map's own side panels. */
export interface MapColumn {
  markers: HTMLElement | null
  gpx: HTMLElement | null
  /** «Importar y exportar» (24-12): where Importar GPX and Exportar GPX go. */
  gpxImport?: HTMLElement | null
  gpxExport?: HTMLElement | null
  /** Plano (24-12): under the map and its column, so the Perfil GPX takes the module's whole width as in the Mapa. */
  profile?: HTMLElement | null
  show: (panel: 'markers' | 'gpx') => void
  close: (panel: 'markers' | 'gpx') => void
}

/** An option of the map's context menu. */
export interface MapMenuItem { key: string; label: string; run: () => void }
type ClientPoint = { clientX: number; clientY: number }

/** Undo and redo of the track being drawn or edited. */
export type TrackHistory = { canUndo: boolean; canRedo: boolean; replay: (direction: 'undo' | 'redo') => void }

/** Nombre, descripción, tipo y fecha de un track creado en la app, para reescribirlo tras editarlo o invertirlo. */
function createdInfo(document: GpxDocument): CreatedTrackInfo {
  const track = document.tracks[0], name = document.metadata.name ?? track?.name
  return { ...(name ? { name } : {}), ...(document.metadata.desc ? { description: document.metadata.desc } : {}),
    ...(track?.type ? { type: track.type } : {}), ...(document.metadata.time ? { time: document.metadata.time } : {}) }
}

export function MapModule({ contextItems, navigationKey, store, overlay, srcPanel, column, toolMode, onToolMode, markersInteractive = true, onCoordinateSelect, onNoticesChange, noticeSource = 'map', claimsClick, onTrackHistory, location }: {
  navigationKey: string
  store: DocumentStore
  srcPanel?: HTMLElement | null
  column?: MapColumn
  /** Plan: its current drawing tool; changing it cancels placing a marker. */
  toolMode?: string
  /** Plan: back to the tool it had, when the change is cancelled to keep editing a track. */
  onToolMode?: (mode: string) => void
  markersInteractive?: boolean
  overlay?: ReactNode
  onCoordinateSelect?: (point: GeographicCoordinate) => void
  onNoticesChange: (source: 'map' | 'plan', notice: MapNotice | null) => void
  noticeSource?: 'map' | 'plan'
  /** Plan: true when a click on the map only takes its selection away (then no location is marked). */
  claimsClick?: () => boolean
  /** Plan: whether the device's location is shown (its button is in the Plano's toolbar). */
  location?: { shown: boolean; show: (shown: boolean) => void }
  /** Plan: while a track is drawn or edited, its undo and redo (the Plano's Deshacer/Rehacer act on them); null otherwise. */
  onTrackHistory?: (history: TrackHistory | null) => void
  /** Plan: receives the options of the map's context menu at a client point (its drawing surface shows them with its own). */
  contextItems?: { current: ((client: ClientPoint) => MapMenuItem[]) | null }
}) {
  const { document: currentDocument, documentGeneration } = useDocumentStore(store)
  const overlays = mapThemes(currentDocument.map?.overlays)
  const [overlaysOpen, setOverlaysOpen] = useState(false)
  const overlayStatus = useCallback((name: string, status?: LayerStatus) => {
    const id = navigationKey + name
    if (status === 'ready') { toast.dismiss(id); return }
    notify(status === 'backup' ? 'mapServiceOffline' : status === 'loading' ? 'mapPointsLoading' : status === 'points' ? 'mapPointsFailed' : 'mapTilesFailed', { nombre: name }, { id })
  }, [navigationKey])
  const references = currentDocument.map?.gpx ?? EMPTY_REFERENCES
  const markers = currentDocument.map?.markers ?? EMPTY_MARKERS
  const { files, onFilesChange, loadGpx, admitGpx, withGpxAdmission, getGpxGeometry } = useGpxFiles(store, documentGeneration, references)
  const canvas = useRef<HTMLDivElement>(null), inputFile = useRef<HTMLInputElement>(null)
  const searchForm = useRef<HTMLFormElement>(null), searchButton = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const markersTrigger = useRef<HTMLButtonElement>(null)
  const markersMenuId = useId()
  const gpxTrigger = useRef<HTMLButtonElement>(null)
  const gpxMenuId = useId()
  const mapRef = useRef<L.Map | null>(null), gpxLayers = useRef<GpxLayers | null>(null)
  const preferences = useSettings()
  const formats = preferences.settings.formats
  const distanceText = (meters: number) => formatDistance(meters, formats.units, 3, 3)
  const reducedMotion = useReducedMotion(preferences.settings.accessibility.motion)
  const currentFiles = useRef(files)
  const publishFiles = useRef(onFilesChange)
  const selection = useRef<L.Marker | null>(null)
  const request = useRef<{ revision: number; reading: boolean; controller?: AbortController }>({ revision: 0, reading: false })
  const relinkTarget = useRef<string | null>(null)
  const claims = useRef(claimsClick)
  useLayoutEffect(() => { claims.current = claimsClick })
  const touches = useRef(new Set<number>()), cancelledTouch = useRef(false), suppressSelection = useRef(false)
  const { blocked, blockedRef } = useViewportInteraction()
  const { scale: moduleZoom, fitContentRef, beginGestureRef, statusSlot } = useModuleZoom()
  const [input, setInput] = useState('')
  const [error, setError] = useValidationNotice(null, documentGeneration, null)
  const [busy, setBusy] = useState(false)
  const [tileErrors, setTileErrors] = useState<Record<StackRole, boolean>>({ base: false, overlay: false, underlay: false })
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [useFileInput, setUseFileInput] = useState(false)
  const [selected, setSelected] = useState<MapSelection | null>(null)
  const gpxSelection = useRef<AbortController | null>(null)
  const cancelGpxSelection = useCallback(() => { gpxSelection.current?.abort(); gpxSelection.current = null }, [])
  const publishCoordinate = useRef(onCoordinateSelect)
  useLayoutEffect(() => { publishCoordinate.current = onCoordinateSelect }, [onCoordinateSelect])
  function selectCoordinate(point: MapSelection) {
    cancelGpxSelection()
    setSelected(point)
    publishCoordinate.current?.(point)
  }
  // Barra de búsqueda (28-12): siempre a la vista o, si en Configuración está colapsada, solo su lupa hasta que se pulsa.
  const mapPreferences = preferences.settings.map
  const [searchExpanded, setSearchExpanded] = useState(false)
  const searchShown = !mapPreferences.search.collapsed || searchExpanded
  // Ubicación del dispositivo (28-12): cada ventana, con su botón.
  const [ownLocated, setOwnLocated] = useState(false)
  const located = location?.shown ?? ownLocated, showLocation = location?.show ?? setOwnLocated
  const ownMove = useRef(false)
  const [markersOwnOpen, setMarkersOpen] = useState(false)
  const markersOpen = column ? Boolean(column.markers) : markersOwnOpen
  // Crear y editar tracks: declared here because changing the Plano's tool also ends them.
  const orsKey = preferences.settings.routing.orsKey
  const router = useMemo(() => openRouteService(orsKey), [orsKey])
  // Enrutar (paso 7): only when asked with the road button; cancelled if the map goes away.
  // «Corregir altitudes» (paso 8) works the same way; only one of the two at a time.
  const [trackWork, setTrackWork] = useState<'ruta' | 'altitudes' | 'guardar' | null>(null)
  const routingTrack = trackWork !== null
  const [elevationNote, setElevationNote] = useState<string | null>(null)
  const [routingProblems, setRoutingProblems] = useState<string[]>([])
  const trackRouting = useRef<AbortController | null>(null)
  useEffect(() => () => trackRouting.current?.abort(), [])
  // Editar track: 6a, un track creado (sus puntos de control); 6b, un GPX importado (sus puntos, visibles al acercar).
  const [editing, setEditing] = useState<TrackEditing | null>(null)
  const creating = editing?.kind === 'plan' && editing.id === null
  // Herramienta del submenú «Crear tracks»: puntos de ruta (la de entrada al crear), waypoints o Puente (punto A y punto B).
  const [trackTool, setTrackTool] = useState<'ruta' | 'waypoint' | 'puente' | null>(null)
  const [bridgeStart, setBridgeStart] = useState<number | null>(null)
  // A› y ‹B del Puente, un momento después de marcar el segundo punto.
  const [bridgeShown, setBridgeShown] = useState<{ a: number; b: number } | null>(null)
  useEffect(() => {
    if (!bridgeShown) return
    const timer = setTimeout(() => setBridgeShown(null), 1500)
    return () => clearTimeout(timer)
  }, [bridgeShown])
  const [viewOnly, setViewOnly] = useState(false)
  // Desplazar vista suelta las demás herramientas del Mapa (Angie, 25-12): poner marcadores y las del track.
  function toggleViewOnly() {
    if (!viewOnly) { setPlacing(false); setTrackTool(null); setBridgeStart(null) }
    setViewOnly(!viewOnly)
  }
  // Datos del track (modal); saveAfter: se abrió al guardar un track sin nombre.
  const [trackData, setTrackData] = useState<{ info: CreatedTrackInfo; saveAfter: boolean } | null>(null)
  // Salir de la edición de un track con cambios sin guardar (su herramienta, otra del Plano o colocar un marcador): se pregunta antes.
  // El track ha cambiado en la otra ventana mientras se editaba aquí: qué hacer si se elige guardar como nuevo o sustituir.
  const [trackChanged, setTrackChanged] = useState<{ saveNew: () => void; replace: () => void } | null>(null)
  const [trackLeaving, setTrackLeaving] = useState<'track' | 'tool' | 'marker' | { select: string } | null>(null)
  // Placing a marker: the next click on the map drops it; Esc, another tool or closing the panel cancels.
  const [placing, setPlacing] = useState(false), [placingTool, setPlacingTool] = useState(toolMode)
  if (placing && (!markersOpen || blocked)) setPlacing(false)
  const mapArea = useRef<HTMLDivElement>(null), moduleRoot = useRef<HTMLDivElement>(null)
  const trackNameInput = useRef<HTMLInputElement>(null)
  if (editing && placing) setEditing(null)
  if (!editing && (trackTool || bridgeStart !== null || routingProblems.length || elevationNote || trackData || trackLeaving || trackChanged)) { setTrackLeaving(null); setTrackChanged(null); setElevationNote(null); setTrackTool(null); setBridgeStart(null); setRoutingProblems([]); setTrackData(null) }
  const middlePan = useRef<{ id: number; x: number; y: number } | null>(null)
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null)
  const [gpxOwnOpen, setGpxOpen] = useState(false), [selectedGpxId, setSelectedGpxId] = useState<string | null>(null)
  // Mapa (24-12, Angie): top toolbar like the other modules and a side column (resizable, icons when narrow, hidden from its
  // button) with MapEngine, Marcadores, GPX and «Importar y exportar». The Plano keeps giving its own column.
  const own = noticeSource === 'map' && !column
  const [ioOpen, setIoOpen] = useState(false)
  const [columnWidth, setColumnWidth] = useState(240)
  const [columnStash, setColumnStash] = useState<('src' | 'markers' | 'gpx' | 'io')[]>([])
  const [ownNodes, setOwnNodes] = useState<{ src: HTMLElement | null; markers: HTMLElement | null; gpx: HTMLElement | null; gpxImport: HTMLElement | null; gpxExport: HTMLElement | null }>(
    { src: null, markers: null, gpx: null, gpxImport: null, gpxExport: null })
  const ownNode = useCallback((key: keyof typeof ownNodes) => (node: HTMLElement | null) => setOwnNodes(current => current[key] === node ? current : { ...current, [key]: node }), [])
  const ownColumn = useMemo<MapColumn>(() => ({ markers: ownNodes.markers, gpx: ownNodes.gpx, gpxImport: ownNodes.gpxImport, gpxExport: ownNodes.gpxExport,
    show: panel => { if (panel === 'gpx') setGpxOpen(true); else setMarkersOpen(true) }, close: panel => { if (panel === 'gpx') setGpxOpen(false); else setMarkersOpen(false) } }), [ownNodes])
  const ownRefs = useMemo(() => ({ src: ownNode('src'), markers: ownNode('markers'), gpx: ownNode('gpx'), gpxImport: ownNode('gpxImport'), gpxExport: ownNode('gpxExport') }), [ownNode])
  const hosts = column ?? (own ? ownColumn : undefined)
  const srcHost = srcPanel ?? (own && overlaysOpen ? ownNodes.src : null)
  const ownOpen = { src: overlaysOpen, markers: markersOwnOpen, gpx: gpxOwnOpen, io: ioOpen }
  const columnOpen = own && Object.values(ownOpen).some(Boolean)
  function toggleOwnColumn() {
    if (columnOpen) { setColumnStash((Object.keys(ownOpen) as (keyof typeof ownOpen)[]).filter(key => ownOpen[key])); setOverlaysOpen(false); setMarkersOpen(false); setGpxOpen(false); setIoOpen(false); return }
    const back = columnStash.length ? columnStash : ['gpx' as const]
    setOverlaysOpen(back.includes('src')); setMarkersOpen(back.includes('markers')); setGpxOpen(back.includes('gpx')); setIoOpen(back.includes('io'))
  }
  const workspaceRef = useRef<HTMLDivElement>(null)
  const columnId = useId()
  const hasSelection = Boolean(selected || selectedMarkerId || selectedGpxId)
  function clearMapSelection() {
    if (blockedRef.current) return
    cancelGpxSelection(); setSelected(null); setSelectedMarkerId(null)
  }
  const clearingSelection = useRef(clearMapSelection)
  // Deshacer y rehacer del Mapa (en el Plano los hace su barra de herramientas, que comparte el historial de lo del mapa).
  const mapHistory = drawingHistory(store, 'map')
  function replayMap(direction: 'undo' | 'redo') {
    if (blockedRef.current || noticeSource === 'plan') return
    try {
      if (drawingHistory(store, 'map')[direction].length && !replayDrawingEdit(store, 'map', direction)) setError(textoNotificacion('editRestoreFailed'), limitReason(store.getSnapshot().fileMessage ?? ''))
    }
    catch (failure) { notifyGpxProblem('mapSave', failure, noticeId) }
  }
  const replaying = useRef(replayMap)
  useLayoutEffect(() => { replaying.current = replayMap })
  useEffect(() => {
    const root = moduleRoot.current
    if (!root || noticeSource === 'plan') return
    function key(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented) return
      const letter = event.key.toLowerCase(), z = letter === 'z' || event.code === 'KeyZ', y = letter === 'y' || event.code === 'KeyY'
      if (!z && !y) return
      if ((event.target as Element | null)?.closest?.('input,textarea,select,[contenteditable="true"]')) return
      if (!keyForWindow(root!)) return
      event.preventDefault()
      replaying.current(y || event.shiftKey ? 'redo' : 'undo')
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [noticeSource])
  useLayoutEffect(() => { clearingSelection.current = clearMapSelection })
  // Esc drops the selected point, marker or track location. Clicks on the map often leave focus outside it
  // (the drawing layers stop the browser focusing it), so the key is heard on the document: it applies when
  // focus is in this window, or in no window and this map was the last one touched.
  useEffect(() => {
    const root = moduleRoot.current
    if (!hasSelection || !root) return
    function key(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !escapeAvailable(event)) return
      if ((event.target as Element | null)?.closest?.('input,textarea,select,[contenteditable="true"]')) return
      if (!keyForWindow(root!)) return
      clearingSelection.current()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [hasSelection, cancelGpxSelection])
  const gpxOpen = column ? Boolean(column.gpx) : gpxOwnOpen
  // Perfil GPX (24-12): its button is in the GPX panel; it stays open when another track is chosen.
  const [profileOpen, setProfileOpen] = useState(false)
  const [mapZoom, setMapZoom] = useState(() => readMapView(navigationKey).zoom)
  const scaleHost = useRef<HTMLDivElement>(null)
  const zooming = useRecentChange(mapZoom, 1200)
  const [stack, setStack] = useState<MapStack>(() => {
    const { background, overlayMap, underlayMap, mapLevel } = readMapView(navigationKey)
    return { background, overlayMap, underlayMap, mapLevel }
  })
  const { background, overlayMap, underlayMap } = stack
  const opacities = stackOpacities(stack)
  const baseTiles = useRef<L.GridLayer | null>(null), overlayTiles = useRef<L.GridLayer | null>(null)
  const noticeId = navigationKey + '-map-notice'
  useDeviceLocation({ mapRef, areaRef: mapArea, mapKey: navigationKey + '|' + documentGeneration, zoom: mapZoom, active: located, onStop: () => showLocation(false),
    preferences: mapPreferences, units: formats.units, blockedRef, ownMove, noticeId: navigationKey + '-map-location' })
  const cancelImport = useCallback(() => {
    request.current.revision++; request.current.controller?.abort(); request.current.controller = undefined
    request.current.reading = false; setBusy(false)
  }, [])
  useLayoutEffect(() => {
    let gpx = store.getSnapshot().document.map?.gpx
    const unsubscribe = store.subscribe(() => {
      const snapshot = store.getSnapshot()
      if (gpx !== snapshot.document.map?.gpx) { cancelGpxSelection(); gpx = snapshot.document.map?.gpx }
      if (snapshot.replacing || !snapshot.active || snapshot.documentGeneration !== documentGeneration) {
        cancelGpxSelection(); cancelImport(); gpxLayers.current?.dispose()
      }
    })
    return () => { unsubscribe(); cancelGpxSelection(); cancelImport() }
  }, [store, documentGeneration, cancelImport, cancelGpxSelection])
  const selectionRevision = useRef(0)
  const { state: searchState, search: searchPlaces, reset: resetSearch } = useMapSearch(navigationKey)
  useEffect(() => {
    if (searchState.status === 'error') notify(searchState.notice, {}, { id: noticeId })
    else if (searchState.status === 'empty') notify('mapSearchEmpty', {}, { id: noticeId })
  }, [searchState, noticeId])
  useEffect(() => () => { selectionRevision.current++; toast.dismiss(noticeId) }, [noticeId])

  function mutateMap(update: (map: MapDocument) => MapDocument): boolean {
    if (blockedRef.current || store.getSnapshot().documentGeneration !== documentGeneration) return false
    try {
      // Deshacer (Angie, 24-12): every map change goes into the Mapa's history; in the Plano, into the Plano's own.
      const accepted = recordDrawingEdit(store, noticeSource === 'plan' ? 'plan' : 'map', document => replaceMap(document, update(document.map ?? { markers: [], gpx: [] })))
      if (!accepted) { setError('No se pudo modificar el Mapa.', limitReason(store.getSnapshot().fileMessage ?? '')); return false }
      setError(null)
      return true
    } catch (failure) {
      notifyGpxProblem('mapSave', failure, noticeId)
      return false
    }
  }
  function changeReferences(update: (files: MapGpxReference[]) => MapGpxReference[]) {
    mutateMap(map => ({ ...map, gpx: update(map.gpx) }))
  }
  function editMarker(id: string, patch: Partial<Omit<MapMarker, 'id'>>) {
    return mutateMap(map => ({ ...map, markers: map.markers.map(marker => marker.id === id ? { ...marker, ...patch } : marker) }))
  }
  // AED or hospital: selected like a marker, its icon is the sign and its data go to the bottom bar.
  function choosePoint(source: string, point: MapPoint) {
    if (blockedRef.current) return
    // Tapping the selected point again deselects it.
    if (selected?.poi?.source === source && selected.poi.point.key === point.key) { clearingSelection.current(); return }
    resetSearch()
    selectCoordinate({ latitude: point.latitude, longitude: point.longitude, poi: { source, point } })
    setSelectedMarkerId(null)
  }
  const pointChoice = useRef(choosePoint)
  useLayoutEffect(() => { pointChoice.current = choosePoint })
  const selectPoint = useCallback((source: string, point: MapPoint) => pointChoice.current(source, point), [])
  function selectMarker(marker: MapMarker) {
    if (blockedRef.current) return
    resetSearch()
    selectCoordinate({ latitude: marker.latitude, longitude: marker.longitude })
    setSelectedMarkerId(marker.id)
    setInput(coordinateText(marker))
  }
  function centerMarker(marker: MapMarker) {
    if (blockedRef.current) return
    selectMarker(marker)
    mapRef.current?.panTo([marker.latitude, marker.longitude], { animate: false })
  }
  function removeMarker(id: string) {
    let neighbor: MapMarker | undefined
    if (mutateMap(map => {
      const index = map.markers.findIndex(marker => marker.id === id)
      if (index < 0) return map
      neighbor = map.markers[index + 1] ?? map.markers[index - 1]
      return { ...map, markers: map.markers.filter(marker => marker.id !== id) }
    }) && selectedMarkerId === id) {
      if (neighbor) selectMarker(neighbor)
      else { setSelectedMarkerId(null); setSelected(null) }
    }
  }
  function placeMarker(point: GeographicCoordinate) {
    if (blockedRef.current) return
    const id = crypto.randomUUID()
    if (mutateMap(map => ({ ...map, markers: [...map.markers, { id, name: `M.${map.markers.length + 1}`, ...point, color: randomGpxColor() }] }))) { selectCoordinate(point); setSelectedMarkerId(id) }
  }
  function closeMarkers() {
    if (column) { column.close('markers'); return }
    if (own) { setMarkersOpen(false); return }
    setMarkersOpen(false)
    markersTrigger.current?.focus()
  }
  function closeGpx() {
    if (column) { column.close('gpx'); return }
    if (own) { setGpxOpen(false); return }
    setGpxOpen(false)
    gpxTrigger.current?.focus()
  }
  function selectGpx(id: string) {
    cancelGpxSelection()
    if (blockedRef.current) return
    resetSearch()
    // The chosen track stays chosen until another is chosen or it is clicked again (Angie, 25-12).
    if (selectedGpxId === id && !editing) { setSelectedGpxId(null); return }
    setSelectedGpxId(id)
    setSelectedMarkerId(null)
    setSelected(null)
  }
  function selectProfilePoint(fileId: string, sample: GpxProfileSample | null) {
    if (blockedRef.current) return
    // The chosen waypoint pressed again: its point goes, the track stays chosen.
    if (!sample) { setSelected(null); return }
    if (Math.abs(sample.point.latitude) > MAX_MAP_LATITUDE) { setError('El mapa solo admite latitudes entre −85,05° y 85,05°.'); return }
    resetSearch(); setError(null)
    selectCoordinate({ ...sample.point, gpx: { fileId, location: { point: sample.point, distanceMeters: sample.distanceMeters, offsetMeters: 0, displayLongitude: sample.displayLongitude } } })
    // A track being created has no file to choose yet.
    if (fileId !== NEW_TRACK) setSelectedGpxId(fileId)
    setSelectedMarkerId(null); setInput(coordinateText(sample.point))
    // The view stays put (Angie 24-12): only the marker moves along the track while the profile is dragged.
  }
  const liveTracks = () => new Set(store.getSnapshot().document.map?.gpx.map(reference => reference.fingerprint) ?? [])
  /** true: ha entrado al menos un archivo. Con `newTrack`, el archivo es un track creado en la app y un fallo se avisa como guardado. */
  async function loadChosenFiles(selection: Promise<({ file: File; handle?: never } | { handle: GpxReadHandle; file?: never })[]>, targetId: string | null, newTrack = false): Promise<boolean> {
    if (request.current.reading || blockedRef.current) return false
    const current = ++request.current.revision
    const controller = new AbortController()
    request.current.controller = controller
    request.current.reading = true; setBusy(true); setError(null)
    const added: LoadedGpx[] = [], errors: string[] = []
    const stagedOriginals = new Set<string>()
    const isCurrent = () => !controller.signal.aborted && current === request.current.revision &&
      store.getSnapshot().active && !store.getSnapshot().replacing && store.getSnapshot().documentGeneration === documentGeneration
    let chosen: Awaited<typeof selection>
    try { chosen = await selection } catch (failure) {
      if (isCurrent()) {
        if (!(failure instanceof DOMException && failure.name === 'AbortError')) {
          setUseFileInput(true)
          notify('gpxPicker', {}, { id: noticeId })
        }
        setBusy(false); request.current.reading = false
      }
      return false
    }
    try {
      for (const choice of chosen) {
        if (!isCurrent()) return false
        let name = choice.file?.name ?? choice.handle!.name
        try {
          await withGpxAdmission(async allowance => {
            if (!isCurrent()) return
            const file = choice.file ?? await choice.handle!.getFile()
            name = file.name
            if (!isCurrent()) return
            const saved = store.getSnapshot().document.map?.gpx ?? EMPTY_REFERENCES
            const target = targetId ? saved.find(item => item.id === targetId) : undefined
            if (targetId && !target) return
            const { fingerprint, data } = await readGpxFile(file, target?.fingerprint, true, { documentGeneration, signal: controller.signal, allowance, getCached: getGpxGeometry })
            stagedOriginals.add(fingerprint)
            if (!isCurrent()) return
            admitGpx([...currentFiles.current, { fingerprint, data }])
            if (!isCurrent()) return
            const live = store.getSnapshot().document.map?.gpx ?? EMPTY_REFERENCES
            const reference = targetId ? live.find(item => item.id === targetId && item.fingerprint === fingerprint) : live.find(item => item.fingerprint === fingerprint)
            if (targetId && !reference) return
            if (currentFiles.current.some(item => item.fingerprint === fingerprint)) return
            const loaded: LoadedGpx = { ...(reference ?? {
              id: crypto.randomUUID(), name: file.name, size: file.size, lastModified: file.lastModified, fingerprint, visible: true,
              color: gpxColor(saved.length),
              kilometers: false, kilometerInterval: 1,
            }), data }
            const accepted = reference ? !blockedRef.current : mutateMap(map => {
              const { data: _data, ...nextReference } = loaded
              void _data
              return { ...map, gpx: [...map.gpx, nextReference] }
            })
            if (!accepted || !isCurrent()) return
            // Publish before releasing admission: later files share the remaining
            // allowance and this file can already appear while the next is parsed.
            const next = [...currentFiles.current, loaded]
            currentFiles.current = next; publishFiles.current(next); added.push(loaded)
          })
        } catch (failure) {
          if (newTrack) { if (isCurrent()) notifyGpxProblem('trackSave', failure, noticeId) }
          else errors.push(`${name}: ${gpxReason(failure) || 'No se pudo leer el archivo.'}`)
        }
      }
      if (!isCurrent()) return false
      if (added.length) {
        selectGpx(added[0]!.id)
        fitGpxFiles(mapRef.current, added.filter(file => file.visible))
      }
      setImportErrors(errors)
      if (errors.length) notify('gpxLoad', { ampliado: errors.join('\n') }, { id: noticeId })
      setBusy(false); request.current.reading = false
      return added.length > 0
    } finally {
      if (isCurrent()) { request.current.reading = false; request.current.controller = undefined; setBusy(false) }
      releaseRemovedGpx(stagedOriginals, liveTracks)
    }
  }
  function chooseFiles(id: string | null = null) {
    if (blockedRef.current || request.current.reading || !inputFile.current) return
    try {
      const picked = useFileInput ? null : pickGpxFiles(id === null)
      if (picked) {
        void loadChosenFiles(picked.then(handles => handles.map(handle => ({ handle }))), id)
        return
      }
    } catch { /* Use the standard input if persistent access is unavailable. */ }
    relinkTarget.current = id
    inputFile.current.multiple = id === null
    inputFile.current.click()
  }
  const pendingPicker = useRef(chooseFiles)
  useLayoutEffect(() => { pendingPicker.current = chooseFiles })

  useLayoutEffect(() => {
    if (currentFiles.current !== files) cancelGpxSelection()
    currentFiles.current = files; publishFiles.current = onFilesChange
  }, [files, onFilesChange, cancelGpxSelection])

  useEffect(() => {
    if (blocked || busy) return
    let cancelled = false
    const revision = request.current.revision
    const isCurrent = () => !cancelled && request.current.revision === revision && !request.current.reading &&
      store.getSnapshot().documentGeneration === documentGeneration && !blockedRef.current
    async function recover() {
      for (const reference of references) {
        if (!isCurrent()) return
        if (currentFiles.current.some(file => file.id === reference.id && file.fingerprint === reference.fingerprint)) continue
        try {
          const data = await loadGpx(reference)
          if (!data) continue
          if (!isCurrent()) return
          checkGpxPointTotal([...currentFiles.current, { fingerprint: reference.fingerprint, data }])
          const liveReference = store.getSnapshot().document.map?.gpx.find(item => item.id === reference.id && item.fingerprint === reference.fingerprint)
          if (!liveReference) continue
          // Recovery never edits the document or replaces its saved adjustments.
          const next = [...currentFiles.current.filter(item => item.id !== reference.id), { ...liveReference, data }]
          currentFiles.current = next
          publishFiles.current(next)
        } catch (failure) {
          if (failure instanceof InputBudgetError) setImportErrors(current => [...new Set([...current, `${reference.name}: ${gpxReason(failure)}`])])
          // The named pending reference remains available for reselection.
        }
      }
    }
    void recover()
    return () => { cancelled = true }
  }, [references, documentGeneration, navigationKey, blocked, busy, blockedRef, store, loadGpx])

  const [creditSources, setCreditSources] = useState<readonly string[]>([])
  useLayoutEffect(() => {
    const node = canvas.current
    if (!node) return
    const pendingRequest = request.current
    const view = readMapView(navigationKey)
    const map = L.map(node, { zoomControl: false, minZoom: 2, maxZoom: 19, zoomSnap: .25, zoomDelta: .25, wheelPxPerZoomLevel: 240, preferCanvas: true, zoomAnimation: false,
      // Double click and Mayús + drag do not zoom (decided 09-12): Mayús adds to the selection.
      doubleClickZoom: false, boxZoom: false })
      .setView([view.latitude, view.longitude], view.zoom)
    mapRef.current = map
    const renderedGpx = new GpxLayers(map)
    gpxLayers.current = renderedGpx
    map.attributionControl.setPrefix(false)
    map.attributionControl.addAttribution(OSM_CREDIT)
    // Leaflet keeps each active source's string; its own box is never shown (leaflet.css): the bottom bar is the only line of credits.
    const creditControl = map.attributionControl as unknown as { _attributions?: Record<string, number> }
    const readCredits = () => setCreditSources(Object.entries(creditControl._attributions ?? {}).filter(([, count]) => count > 0).map(([text]) => text))
    const creditObserver = new MutationObserver(readCredits)
    creditObserver.observe(map.attributionControl.getContainer()!, { childList: true, subtree: true, characterData: true })
    readCredits()
    map.on('click', event => {
      if (blockedRef.current || suppressSelection.current || claims.current?.()) return
      cancelGpxSelection()
      resetSearch()
      const coordinate = { latitude: event.latlng.lat, longitude: event.latlng.wrap().lng }
      const controller = new AbortController(), snapshotFiles = currentFiles.current
      gpxSelection.current = controller
      const isCurrent = () => {
        const snapshot = store.getSnapshot()
        return !controller.signal.aborted && gpxSelection.current === controller && mapRef.current === map && !blockedRef.current
          && snapshot.active && !snapshot.replacing && snapshot.documentGeneration === documentGeneration && currentFiles.current === snapshotFiles
      }
      void selectClosestGpx(snapshotFiles, coordinate, documentGeneration, controller.signal).then(nearest => {
        if (!isCurrent()) return
        const snapped = nearest && map.latLngToContainerPoint(gpxDisplayPoint(map, nearest.location.point,
          snapshotFiles.find(file => file.id === nearest.fileId), nearest.location.displayLongitude)).distanceTo(map.latLngToContainerPoint(event.latlng)) <= TRACK_REACH
        const point = snapped && nearest ? { ...nearest.location.point, gpx: nearest } : coordinate
        setSelected(point)
        publishCoordinate.current?.(point)
        // A click off the tracks keeps the chosen track (Angie, 25-12): only another track or a second click on its card changes it.
        if (snapped && nearest) setSelectedGpxId(nearest.fileId)
        setSelectedMarkerId(null)
        setInput(coordinateText(point))
      }).catch(() => {
        if (isCurrent()) notify('gpxPoint', {}, { id: noticeId })
      }).finally(() => { if (gpxSelection.current === controller) gpxSelection.current = null })
    })
    map.on('movestart zoomstart', cancelGpxSelection)
    map.on('zoomend', () => setMapZoom(map.getZoom()))
    map.on('moveend', () => {
      renderedGpx.sync(currentFiles.current, map.getZoom())
      const center = map.getCenter().wrap()
      writeMapView(navigationKey, { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, center.lat)), longitude: center.lng, zoom: map.getZoom() })
    })
    let frame = 0
    // Growing from the left handle keeps the right edge still: the map stays put and more terrain appears on the left.
    let edges: { left: number; right: number; width: number } | null = null
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!node.clientWidth || !node.clientHeight) return
        const rect = node.getBoundingClientRect(), width = node.clientWidth, previous = edges
        edges = { left: rect.left, right: rect.right, width }
        map.invalidateSize({ pan: false })
        if (previous && width !== previous.width && Math.abs(rect.right - previous.right) < 1 && Math.abs(rect.left - previous.left) >= 1) {
          ownMove.current = true
          map.panBy([previous.width - width, 0], { animate: false })
          ownMove.current = false
        }
      })
    })
    observer.observe(node)
    return () => {
      cancelGpxSelection()
      pendingRequest.revision++; pendingRequest.controller?.abort(); pendingRequest.reading = false
      observer.disconnect(); creditObserver.disconnect(); cancelAnimationFrame(frame)
      renderedGpx.dispose(); gpxLayers.current = null
      map.remove(); mapRef.current = null; selection.current = null
    }
  }, [navigationKey, blockedRef, resetSearch, store, documentGeneration, cancelGpxSelection, noticeId])

  useEffect(() => {
    const area = mapArea.current, map = mapRef.current
    if (!placing || !area || !map) return
    function down(event: globalThis.PointerEvent) {
      const target = event.target as Element
      if (!event.isPrimary || event.button !== 0 || target.closest('.map-zoom,.map-toolbar,.map-panel-toggles,.map-search-results,.leaflet-control')) return
      // Capture before the plan's drawing layers so the click only places the marker.
      event.preventDefault(); event.stopPropagation()
      const point = map!.mouseEventToLatLng(event).wrap()
      // The tool stays on (24-12, Angie): each click places another marker until Esc or the button again.
      placeMarker({ latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, point.lat)), longitude: point.lng })
      window.addEventListener('click', swallow, true)
      setTimeout(() => window.removeEventListener('click', swallow, true), 400)
    }
    function swallow(event: MouseEvent) { event.stopPropagation(); event.preventDefault(); window.removeEventListener('click', swallow, true) }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape' && keyForWindow(area!)) { event.preventDefault(); event.stopPropagation(); setPlacing(false) } }
    area.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', escape, true)
    return () => { area.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', escape, true) }
  })

  // The wheel zooms the map with any tool (Angie, 28-12): the Plano's drawing layers and notes lie over it and would keep the wheel.
  useEffect(() => {
    const area = mapArea.current
    if (!area) return
    function wheel(event: WheelEvent) {
      const map = mapRef.current
      if (!map || event.ctrlKey || !(event.target instanceof Element) || !event.target.closest('svg[data-drawing-surface],[data-ink-surface],.plan-drawing,.quick-note')
        || map.getContainer().contains(event.target)) return
      event.preventDefault(); event.stopPropagation()
      // Not while something is being drawn or dragged with a button down.
      if (!event.buttons) map.getContainer().dispatchEvent(new WheelEvent('wheel', event))
    }
    area.addEventListener('wheel', wheel, { passive: false })
    return () => area.removeEventListener('wheel', wheel)
  }, [])

  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.options.inertia = !reducedMotion
    if (reducedMotion) map.stop()
  }, [reducedMotion, navigationKey, documentGeneration])

  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map) return
    // The bar grows with the window zoom (Leaflet's default 100 px) and still measures a round distance.
    const control = L.control.scale({ maxWidth: Math.round(mapPreferences.scale.size * moduleZoom), metric: formats.units === 'metric', imperial: formats.units === 'imperial' }).addTo(map)
    // Leaflet keeps updating the scale; it is shown under the zoom buttons.
    scaleHost.current?.append(control.getContainer()!)
    return () => { control.remove() }
  }, [formats.units, navigationKey, documentGeneration, moduleZoom, mapPreferences.scale.size])

  const reportTiles = useCallback((role: StackRole) => (failing: boolean) =>
    setTileErrors(current => current[role] === failing ? current : { ...current, [role]: failing }), [])
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map) return
    const tiles = stackTiles(map, background, 1, reportTiles('base'))
    baseTiles.current = tiles
    return () => { tiles.remove(); tiles.off(); baseTiles.current = null; reportTiles('base')(false) }
  }, [background, navigationKey, reportTiles])
  useLayoutEffect(() => { baseTiles.current?.setOpacity(opacities.base) }, [background, underlayMap, opacities.base, navigationKey])
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || !overlayMap) return
    const tiles = stackTiles(map, overlayMap, 2, reportTiles('overlay'))
    overlayTiles.current = tiles
    return () => { tiles.remove(); tiles.off(); overlayTiles.current = null; reportTiles('overlay')(false) }
  }, [overlayMap, navigationKey, reportTiles])
  useLayoutEffect(() => { overlayTiles.current?.setOpacity(opacities.overlay) }, [overlayMap, opacities.overlay, navigationKey])
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || !underlayMap) return
    const tiles = stackTiles(map, underlayMap, 0, reportTiles('underlay'))
    return () => { tiles.remove(); tiles.off(); reportTiles('underlay')(false) }
  }, [underlayMap, navigationKey, reportTiles])

  function changeStack(patch: Partial<MapStack>) {
    if (blockedRef.current) return
    const next = { ...stack, ...patch }
    // A map can only fill one place in the stack.
    if (next.overlayMap === next.background) next.overlayMap = null
    if (next.underlayMap === next.background || next.underlayMap === next.overlayMap) next.underlayMap = null
    writeMapView(navigationKey, next)
    setStack(next)
  }

  useEffect(() => {
    // A finger can be lifted outside the map after starting a drag or pinch.
    const pointers = touches.current
    function release(event: globalThis.PointerEvent) {
      if (!pointers.delete(event.pointerId)) return
      if (!pointers.size && !blockedRef.current) { mapRef.current?.dragging.enable(); mapRef.current?.touchZoom.enable() }
    }
    // Heard before anything can stop them: a finger never crossed off left the map without dragging or zoom (tablet, 25-12).
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    return () => { window.removeEventListener('pointerup', release, true); window.removeEventListener('pointercancel', release, true); pointers.clear() }
  }, [blockedRef])

  // Plano: two fingers move and zoom the map from here with any tool, wherever they land (as in the Pizarra).
  useLayoutEffect(() => {
    if (!beginGestureRef) return
    const begin = () => {
      let anchor: L.LatLng | undefined, view: { center: L.LatLng; zoom: number } | null = null, frame = 0
      const map = mapRef.current as PinchMap | null, node = map?.getContainer(), rect = node?.getBoundingClientRect()
      if (!map || !node || !rect?.width || !rect.height) return null
      const zoom = map.getZoom(), ratio = node.offsetWidth / rect.width, middle = map.getSize().divideBy(2)
      map.stop()
      const update: ModuleGesture = (scale, translation, start) => {
        if (mapRef.current !== map) return
        const from = L.point((start.x - rect.left) * ratio, (start.y - rect.top) * ratio), to = from.add([translation.x * ratio, translation.y * ratio])
        anchor ??= map.containerPointToLatLng(from)
        const next = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getScaleZoom(scale, zoom)))
        if (!view) map._moveStart(true, false)
        // What was between the fingers stays there.
        view = { center: map.unproject(map.project(anchor, next).subtract(to).add(middle), next), zoom: next }
        // Once per frame and without steps, as Leaflet does with its own pinch in the Mapa.
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => { if (view && mapRef.current === map) map._move(view.center, view.zoom, { pinch: true, round: false }) })
      }
      update.end = () => {
        cancelAnimationFrame(frame)
        if (view && mapRef.current === map) map.setView(view.center, view.zoom, { animate: false })
      }
      return update
    }
    beginGestureRef.current = begin
    return () => { if (beginGestureRef.current === begin) beginGestureRef.current = null }
  }, [beginGestureRef])

  useEffect(() => {
    if (!fitContentRef) return
    const fit = () => ({ width: 600, height: 400 })
    fitContentRef.current = fit
    return () => { if (fitContentRef.current === fit) fitContentRef.current = null }
  }, [fitContentRef])

  useEffect(() => {
    // While a track is edited, the editor draws it: its saved line is hidden so only one line shows.
    const editedId = editing?.id
    gpxLayers.current?.sync(editedId ? files.map(file => file.id === editedId ? { ...file, visible: false } : file) : files, mapZoom)
  }, [files, mapZoom, navigationKey, editing?.id])

  useEffect(() => {
    const map = mapRef.current
    selectionRevision.current++
    if (!map) return
    // A marker is its own sign: no selection pin on top of it.
    if (!selected || selectedMarkerId || selected.poi) { selection.current?.remove(); selection.current = null; return }
    const positionSelection = () => {
      const point = selectionPoint(map, selected, currentFiles.current)
      if (selection.current) selection.current.setLatLng(point)
      else selection.current = L.marker(point, {
        icon: L.divIcon({ className: 'map-selection-pin', html: SELECTION_PIN_SVG, iconSize: [18, 26], iconAnchor: [9, 26] }),
        // Tapping the pin again removes it: the way to deselect without Esc (phones, tablets).
        interactive: true, keyboard: false, zIndexOffset: 1000, bubblingMouseEvents: false, title: 'Quitar la ubicación seleccionada',
      }).on('click', () => clearingSelection.current()).addTo(map)
    }
    positionSelection()
    map.on('moveend', positionSelection)
    return () => { map.off('moveend', positionSelection) }
  }, [selected, selectedMarkerId, navigationKey])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (blocked) cancelGpxSelection()
    if (blocked) { map.dragging.disable(); map.touchZoom.disable(); map.scrollWheelZoom.disable() }
    else if (!touches.current.size) { map.dragging.enable(); map.touchZoom.enable(); map.scrollWheelZoom.enable() }
  }, [blocked, cancelGpxSelection])

  function goToCoordinate() {
    if (blockedRef.current) return
    const parsed = parseCoordinate(input)
    if (!parsed.ok) { setError(parsed.error); return }
    const coordinate = toGeographic(parsed.coordinate)
    if (Math.abs(coordinate.latitude) > MAX_MAP_LATITUDE) { setError('El mapa solo admite latitudes entre −85,05° y 85,05°.'); return }
    // Se queda en el formato en que se ha escrito (28-12: sin selector de tipo).
    setError(null); setInput(parsed.normalizedInput); selectCoordinate(coordinate); setSelectedMarkerId(null)
    mapRef.current?.panTo([coordinate.latitude, coordinate.longitude], { animate: false })
  }
  // Colapsada: se recoge al pulsar fuera de ella y de sus resultados.
  useEffect(() => {
    if (!searchExpanded) return
    const outside = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Element) || searchForm.current?.contains(event.target) || event.target.closest('.map-search-results')) return
      setSearchExpanded(false)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [searchExpanded])
  function submitSearch() {
    if (!searchShown) { setSearchExpanded(true); requestAnimationFrame(() => { searchInput.current?.focus(); searchInput.current?.select() }) }
    else if (mapPreferences.search.collapsed && !input.trim()) setSearchExpanded(false)
    else searchMap()
  }
  function searchMap() {
    if (blockedRef.current) return
    cancelGpxSelection()
    resetSearch(); setError(null)
    const query = classifyMapQuery(input)
    if (query.kind === 'invalid') { setError(query.error); return }
    if (query.kind === 'coordinate') { goToCoordinate(); return }
    void searchPlaces(query.query)
  }
  function choosePlace(place: MapPlace) {
    if (blockedRef.current) return
    resetSearch(); setError(null)
    const point = { latitude: place.latitude, longitude: place.longitude }
    setInput(coordinateText(point))
    selectCoordinate(point); setSelectedMarkerId(null)
    mapRef.current?.panTo([point.latitude, point.longitude], { animate: false })
    focusField(searchInput.current)
  }
  async function loadFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    const targetId = relinkTarget.current
    relinkTarget.current = null
    event.target.value = ''
    if (!chosen.length) return
    await loadChosenFiles(Promise.resolve(chosen.map(file => ({ file }))), targetId)
  }

  const showColumn = column?.show ?? (own ? ownColumn.show : undefined)
  const openGpx = useCallback(() => { if (showColumn) showColumn('gpx'); else setGpxOpen(true) }, [showColumn])
  useEffect(() => {
    const cartography = ([['base', background], ['overlay', overlayMap], ['underlay', underlayMap]] as const)
      .flatMap(([role, id]) => id && tileErrors[role] ? [`El mapa ${MAP_BACKGROUNDS[id].name} no se ha cargado completo.`] : [])
    const missing = references.filter(reference => !files.some(file => file.id === reference.id)).map(({ id, name }) => ({ id, name }))
    onNoticesChange(noticeSource, cartography.length || missing.length || importErrors.length ? {
      cartography, missing, errors: importErrors, busy: busy || blocked, onChoose: id => pendingPicker.current(id), onOpenGpx: openGpx,
    } : null)
  }, [tileErrors, background, overlayMap, underlayMap, references, files, importErrors, busy, blocked, openGpx, noticeSource, onNoticesChange])
  useEffect(() => () => onNoticesChange(noticeSource, null), [noticeSource, onNoticesChange])
  const canCopy = parseCoordinate(input).ok
  const draftColor = gpxColor(references.length)
  const editedReference = editing?.id ? references.find(reference => reference.id === editing.id) : undefined
  const editColor = editedReference?.color ?? draftColor
  // Clic en el mapa con la herramienta elegida: un punto de ruta al final (sigue el modo del último tramo) o un waypoint.
  const placeOnPlan = (plan: TrackPlan, point: { latitude: number; longitude: number }): TrackPlan | null => {
    if (trackTool === 'ruta') {
      const tail = plan.legs.at(-1)
      const leg: PlanLeg = tail?.mode === 'enrutado' ? { mode: 'enrutado', state: 'pendiente', ...(tail.profile ? { profile: tail.profile } : {}), points: [] } : { mode: 'recta', state: 'ok', points: [] }
      return { ...plan, controlPoints: [...plan.controlPoints, point], legs: plan.controlPoints.length ? [...plan.legs, leg] : plan.legs }
    }
    if (trackTool === 'waypoint') return planWithWaypoints(plan, list => [...list, newWaypoint(point, list)])
    return null
  }
  const placeOnGpx = (document: GpxDocument, point: { latitude: number; longitude: number }) =>
    trackTool === 'waypoint' ? gpxWithWaypoints(document, list => [...list, newWaypoint(point, list)]) : null
  // Puente: el primer punto marca A y el segundo B; lo de en medio pasa a ser un rango (enrutado si iba recto, recto si no).
  const pickOnPlan = (_path: number, index: number) => {
    if (trackTool !== 'puente') return false
    if (bridgeStart === null) { setBridgeStart(index); return true }
    const from = bridgeStart
    setBridgeStart(null)
    if (from === index) return true
    // B before A: the roles swap (A is always the lower point).
    setBridgeShown({ a: Math.min(from, index), b: Math.max(from, index) })
    setTrackTool(null)
    planEditor.commit(plan => {
      const straight = plan.legs.slice(Math.min(from, index), Math.max(from, index)).every(leg => leg.mode !== 'enrutado')
      return bridgePlanRange(plan, from, index, straight ? 'foot-hiking' : 'recta')
    })
    return true
  }
  // Los puntos del track: enchufe el primero, clavija el último y su número los de en medio; A› y ‹B del Puente, encima de su punto.
  const nodeLabel = (_path: number, index: number, count: number): NodeLabel => {
    if (bridgeShown?.a === index || (bridgeStart === index && !bridgeShown)) return { html: '<span class="map-track-stamp">A›</span>', above: true }
    if (bridgeShown?.b === index) return { html: '<span class="map-track-stamp">‹B</span>', above: true }
    if (index === 0) return { html: `<span class="map-track-end">${OUTLET_SVG}</span>` }
    if (index === count - 1) return { html: `<span class="map-track-end">${PLUG_SVG}</span>` }
    return { html: `<span class="map-track-number-label">${index + 1}</span>` }
  }
  // Con un cuadro abierto, el teclado es suyo: Esc o Enter no descartan ni guardan la edición de debajo.
  const editorPaused = viewOnly || trackWork === 'guardar' || trackLeaving !== null || trackChanged !== null || trackData !== null
  const planEditor = useTrackEditor({ mapRef, areaRef: mapArea, value: editing?.kind === 'plan' ? editing.plan : null, model: PLAN_MODEL, color: editColor, exclusive: Boolean(column),
    paused: editorPaused, onSave: () => { void saveTrack() }, onCancel: () => escapeTrack(), onPlace: placeOnPlan, onPick: pickOnPlan,
    placingMarks: trackTool === 'waypoint', ignoreMarks: trackTool === 'puente', nodeLabel, previewNext: trackTool === 'ruta' })
  const gpxEditor = useTrackEditor({ mapRef, areaRef: mapArea, value: editing?.kind === 'gpx' ? editing.document : null, model: GPX_MODEL, color: editColor, exclusive: Boolean(column),
    paused: editorPaused, onSave: () => { void saveTrack() }, onCancel: () => escapeTrack(), onPlace: placeOnGpx, placingMarks: trackTool === 'waypoint' })
  const editor = editing?.kind === 'gpx' ? gpxEditor : planEditor
  // Una ruta creada desde un GPX ya trae puntos: también es trabajo sin guardar.
  const trackUnsaved = editing !== null && (editor.changed || (editing.kind === 'plan' && Boolean(editing.infoChanged)) || (creating && editor.pointCount > 0))
  useUnsavedWork('track', trackUnsaved, noticeSource)
  // Borrado en la otra ventana: sin cambios no queda nada que editar; con ellos se sigue, y Guardar lo devuelve a la lista.
  if (editing && editing.id !== null && !editedReference && !trackUnsaved) setEditing(null)
  const trackSavable = editing !== null && (!creating || editor.pointCount >= 2)
  /** Volver a pulsar «Crear track» o «Editar track»: guardar es cosa del botón Guardar. */
  function leaveTrack() { if (trackUnsaved) setTrackLeaving('track'); else setEditing(null) }
  /** Elegir otro track en la lista sale de «Crear track» o de la edición (Angie, 1-1), preguntando si hay cambios. */
  function chooseGpx(id: string) {
    if (blockedRef.current) return
    if (editing && editing.id !== id) {
      if (trackWork === 'guardar') return
      if (trackUnsaved) { setTrackLeaving({ select: id }); return }
      setEditing(null)
    }
    selectGpx(id)
  }
  /** Esc: primero detiene lo que se está pidiendo (ruta o altitudes) y el track sigue como estaba; después sale, preguntando si hay cambios. */
  function escapeTrack() { if (trackRouting.current) trackRouting.current.abort(); else leaveTrack() }
  // Another tool of the Plano: `placingTool` keeps the previous one until it is known whether the edition ends.
  if (placingTool !== toolMode && !trackLeaving) {
    if (trackUnsaved && trackWork !== 'guardar') setTrackLeaving('tool')
    else { setPlacingTool(toolMode); if (placing) setPlacing(false); if (editing && trackWork !== 'guardar') setEditing(null) }
  }
  function togglePlacing() {
    if (trackUnsaved && !placing) { if (trackWork !== 'guardar') setTrackLeaving('marker'); return }
    setViewOnly(false); setPlacing(value => !value)
  }
  function cancelLeaving() {
    if (trackLeaving === 'tool' && placingTool !== undefined) onToolMode?.(placingTool)
    setTrackLeaving(null)
  }
  // openrouteservice's credit while one of its routes is on the map (a visible routed track, or one being made or edited).
  const routedOnMap = files.some(file => file.visible && Boolean(file.data.info?.routedLegs))
    || Boolean(editing?.kind === 'plan' && planEditor.value?.legs.some(leg => leg.mode === 'enrutado'))
  // The same for corrected heights: the IGN's in Spain and openrouteservice's (SRTM) outside.
  const editedOrigins = !editing ? undefined : editing.kind === 'plan' ? planEditor.value?.elevations : gpxEditor.value ? elevationOrigins(gpxEditor.value) : undefined
  const heightsOnMap = (origin: ElevationOrigin) => Boolean(editedOrigins?.includes(origin)) || files.some(file => file.visible && Boolean(file.data.info?.elevations?.includes(origin)))
  const mdt05OnMap = heightsOnMap('mdt05'), srtmOnMap = heightsOnMap('srtm')
  // Every credit once, in order of importance.
  const attribution = useMemo(() => composeAttribution([...creditSources, ...(routedOnMap ? [ORS_CREDIT] : []), ...(mdt05OnMap ? [MDT05_CREDIT] : []), ...(srtmOnMap ? [SRTM_CREDIT] : [])]),
    [creditSources, routedOnMap, mdt05OnMap, srtmOnMap])
  function startCreating() {
    if (blockedRef.current || busy) return
    setPlacing(false); setSelectedGpxId(null); setRoutingProblems([]); setBridgeStart(null)
    const author = currentDocument.document.title?.trim()
    setEditing({ id: null, kind: 'plan', plan: { controlPoints: [], legs: [] }, info: author ? { author } : {} })
    setTrackTool('ruta')
  }
  async function startEditing() {
    const reference = activeFile
    if (!reference || blockedRef.current || busy) return
    try {
      const file = await store.readGpx(reference)
      if (!file) throw new GpxMissingError()
      const document = parseGpxDocument(await file.text())
      const plan = readPlan(document), from = { fingerprint: reference.fingerprint, name: reference.name }
      setPlacing(false); setRoutingProblems([]); setBridgeStart(null); setTrackTool(null)
      if (!plan) {
        if (!gpxPaths(document).length) throw new Error('Este GPX no tiene tracks ni rutas que editar.')
        setEditing({ id: reference.id, kind: 'gpx', document, from }); return
      }
      setEditing({ id: reference.id, kind: 'plan', plan, info: createdInfo(document), from })
    } catch (failure) { notifyGpxProblem('trackEdit', failure, noticeId) }
  }
  /** Crear ruta desde este GPX (26-12): un track nuevo sin guardar, calcado del importado, que no se toca. */
  async function startRouteFromGpx() {
    const reference = activeFile
    if (!reference || blockedRef.current || busy) return
    try {
      const file = await store.readGpx(reference)
      if (!file) throw new GpxMissingError()
      const document = parseGpxDocument(await file.text()), plan = routeFromGpx(document, ROUTE_SPACING)
      const base = reference.name.replace(/\.gpx$/i, ''), taken = new Set(references.map(item => item.name.toLowerCase()))
      let name = `${base} (ruta)`
      for (let number = 2; taken.has(`${name}.gpx`.toLowerCase()); number++) name = `${base} (ruta ${number})`
      const { description, type } = createdInfo(document), author = currentDocument.document.title?.trim()
      const info: CreatedTrackInfo = { name, ...(description ? { description } : {}), ...(type ? { type } : {}), ...(author ? { author } : {}) }
      // Without room for it, better to say so now than after editing it.
      if (references.length >= INPUT_BUDGETS.gpxFiles) throw new InputBudgetError(budgetIssue('map.gpx', INPUT_BUDGETS.gpxFiles, 'archivos'))
      admitGpx([...currentFiles.current, { fingerprint: 'ruta', data: toGpxData(planDocument(plan, info)) }])
      setPlacing(false); setRoutingProblems([]); setBridgeStart(null); setTrackTool(null)
      setEditing({ id: null, kind: 'plan', plan, info })
    } catch (failure) { notifyGpxProblem('trackCreate', failure, noticeId) }
  }
  /** Enrutar (paso 7): pide los tramos enrutados sin ruta, en tandas de 50 por rango; todo lo que llega es un paso de deshacer. */
  async function routeEditedPlan() {
    const plan = planEditor.value
    if (!plan || routingTrack || blockedRef.current || !pendingLegs(plan).length) return
    const controller = new AbortController()
    trackRouting.current = controller; setTrackWork('ruta'); setRoutingProblems([]); setElevationNote(null)
    try {
      const outcome = await routePendingLegs(plan, router, controller.signal, ({ done, total, waiting }) => {
        // Short tracks take a moment; a long one says how far it is, and why it stops (40 requests a minute).
        if (!controller.signal.aborted && total > 5) setElevationNote(`${done} de ${total} partes enrutadas` + (waiting ? ` · Pausa de ${waiting} s por el límite de openrouteservice` : ''))
      })
      if (controller.signal.aborted) return
      planEditor.commit(outcome.apply)
      setRoutingProblems(outcome.problems)
    } catch {
      if (!controller.signal.aborted) setRoutingProblems(['No se pudo calcular la ruta.'])
    } finally {
      if (trackRouting.current === controller) { trackRouting.current = null; setTrackWork(null); setElevationNote(null) }
    }
  }
  // Leaving the editor stops what it was asking for.
  const editorOpen = editing !== null
  useEffect(() => { if (!editorOpen) trackRouting.current?.abort() }, [editorOpen])
  /** Corregir altitudes (paso 8): todos los puntos del track que se edita, como un paso de deshacer. */
  async function correctElevations() {
    const current = editing
    if (!current || routingTrack || blockedRef.current) return
    const targets = current.kind === 'plan' ? planElevationTargets(planEditor.value!) : gpxElevationTargets(gpxEditor.value!)
    if (!targets.length) return
    const controller = new AbortController(), count = (value: number) => value.toLocaleString('es-ES')
    trackRouting.current = controller; setTrackWork('altitudes'); setRoutingProblems([]); setElevationNote(null)
    try {
      const outcome = await lookupElevations(targets, trackElevationSources(orsKey), controller.signal,
        (done, total) => { if (!controller.signal.aborted) setElevationNote(`${count(done)} de ${count(total)} altitudes`) })
      if (controller.signal.aborted) return
      if (outcome.lookup.size) {
        if (current.kind === 'plan') planEditor.commit(plan => applyPlanElevations(plan, outcome.lookup, outcome))
        else gpxEditor.commit(document => applyGpxElevations(document, outcome.lookup, outcome))
      }
      if (outcome.lookup.size) setProfileOpen(true)
      setElevationNote([outcome.terrain > 0 && `${count(outcome.terrain)} altitudes del MDT05 (IGN/CNIG)`, outcome.outside > 0 && `${count(outcome.outside)} de openrouteservice`].filter(Boolean).join(' · ') || null)
      setRoutingProblems([...(outcome.outsideFailed ? ['openrouteservice no ha dado altitudes.'] : []),
        ...(outcome.missing ? [`${count(outcome.missing)} ${outcome.missing === 1 ? 'punto' : 'puntos'} sin datos del terreno; ${outcome.missing === 1 ? 'se queda como estaba' : 'se quedan como estaban'}.`] : [])])
    } catch {
      setElevationNote(null)
      if (!controller.signal.aborted) { setRoutingProblems(['No se pudieron obtener las altitudes. El track no ha cambiado.']) }
    } finally {
      if (trackRouting.current === controller) { trackRouting.current = null; setTrackWork(null) }
    }
  }
  /** Datos del track (modal): el nombre vacío pasa a «Track N»; los campos vacíos no se guardan. */
  function acceptTrackData() {
    const data = trackData
    if (!data) return
    const clean = (text?: string) => text?.trim() || undefined
    const links = (data.info.links ?? []).map(link => link.trim()).filter(Boolean)
    const info: CreatedTrackInfo = Object.fromEntries(Object.entries({ name: clean(data.info.name) ?? defaultTrackName, description: clean(data.info.description),
      comment: clean(data.info.comment), author: clean(data.info.author), type: clean(data.info.type), time: data.info.time, links: links.length ? links : undefined })
      .filter(([, value]) => value !== undefined))
    setTrackData(null)
    setEditing(current => current?.kind === 'plan' ? { ...current, info, infoChanged: true } : current)
    if (data.saveAfter) void saveTrack(info)
  }
  /** Guarda la edición como una versión nueva del GPX (archivo nuevo en tracks/); la referencia pasa a ella y Ctrl+Z vuelve a la anterior. */
  async function saveTrack(info?: CreatedTrackInfo) {
    const current = editing
    if (!current || editor.value === null || routingTrack) return
    if (current.kind === 'plan' && current.id === null) {
      // Un track nuevo entra como un GPX más (se guarda en tracks/ y Ctrl+Z lo quita); sin nombre, primero los Datos.
      const plan = planEditor.value!, data = info ?? current.info
      if (plan.controlPoints.length < 2) { if (!trackUnsaved) setEditing(null); return }
      if (!data.name?.trim()) { setTrackData({ info: data, saveAfter: true }); return }
      const text = createdTrackGpx(plan, { ...data, time: new Date().toISOString() })
      const file = new File([text], data.name.trim().replace(/[\\/:*?"<>|]/g, '_') + '.gpx', { type: 'application/gpx+xml', lastModified: Date.now() })
      await closeWhenSaved(() => loadChosenFiles(Promise.resolve([{ file }]), null, true))
      return
    }
    const infoChanged = current.kind === 'plan' && (Boolean(info) || current.infoChanged)
    if (!editor.changed && !infoChanged) { setEditing(null); return }
    const reference = references.find(item => item.id === current.id)
    if (!reference) { await saveEditedAsNew(info); return }
    // A created track keeps its plan; an imported GPX keeps everything else it had (times, elevations, extensions, waypoints)
    // and its creator, so the panel still shows where it came from.
    const file = new File([editedText(info)], reference.name, { type: 'application/gpx+xml', lastModified: Date.now() })
    await replaceEdited(reference.id, file, undefined, info)
  }
  /** El contenido de lo editado; `suffix` distingue el nombre de un track creado que se guarda aparte. */
  function editedText(info?: CreatedTrackInfo, suffix = '') {
    if (editing?.kind !== 'plan') return writeGpxDocument(gpxEditor.value!, gpxEditor.value!.creator ? { creator: gpxEditor.value!.creator } : {})
    const data = info ?? editing.info
    return createdTrackGpx(planEditor.value!, suffix && data.name ? { ...data, name: data.name + suffix } : data)
  }
  /** Lo editado entra como un GPX más, sin tocar el que haya ahora: con su nombre si está libre o «Nombre (2)». */
  async function saveEditedAsNew(info?: CreatedTrackInfo) {
    const original = editing?.from?.name
    if (!original) return
    const taken = references.some(item => item.name.toLowerCase() === original.toLowerCase())
    const { file: name, suffix } = taken ? partName(original) : { file: original, suffix: '' }
    const file = new File([editedText(info, suffix)], name, { type: 'application/gpx+xml', lastModified: Date.now() })
    await closeWhenSaved(() => loadChosenFiles(Promise.resolve([{ file }]), null, true))
  }
  /** Sustituye el GPX por lo editado si sigue como al empezar; si ha cambiado en la otra ventana, pregunta y la edición sigue abierta. */
  async function replaceEdited(id: string, file: File, added?: File, info?: CreatedTrackInfo) {
    const from = editing?.from?.fingerprint
    await closeWhenSaved(() => replaceGpxFile(id, file, added, from, () => setTrackChanged({
      saveNew: () => { void saveEditedAsNew(info) }, replace: () => { void closeWhenSaved(() => replaceGpxFile(id, file, added)) },
    })))
  }
  /** La edición sigue abierta, con sus cambios y sin poder tocarla, hasta que el track queda guardado; si falla, se continúa donde estaba. */
  async function closeWhenSaved(save: () => Promise<boolean>) {
    setTrackWork('guardar')
    try { if (await save()) setEditing(null) } finally { setTrackWork(null) }
  }
  /**
   * Nueva versión del GPX `id` (editar, invertir, recortar, unir). Con `added` (cortar), además entra un GPX nuevo justo
   * debajo. Todo en un solo cambio del mapa: un Deshacer lo devuelve como estaba. true: el track ha quedado guardado.
   * Con `from`, solo si el GPX sigue siendo esa versión; si no, no toca nada y llama a `onChanged`.
   */
  async function replaceGpxFile(id: string, file: File, added?: File, from?: string, onChanged?: () => void): Promise<boolean> {
    if (request.current.reading || blockedRef.current) return false
    request.current.reading = true; setBusy(true)
    const staged: string[] = []
    let done = false
    try {
      await withGpxAdmission(async allowance => {
        const read = async (item: File) => {
          const result = await readGpxFile(item, undefined, true, { documentGeneration, allowance, getCached: getGpxGeometry })
          staged.push(result.fingerprint); return result
        }
        const main = await read(file), extra = added ? await read(added) : undefined
        const saved = store.getSnapshot().document.map?.gpx ?? EMPTY_REFERENCES, old = saved.find(item => item.id === id)
        if (!old) return
        if (old.fingerprint === main.fingerprint && !extra) { done = true; return }
        if (from !== undefined && old.fingerprint !== from) { onChanged?.(); return }
        admitGpx([...currentFiles.current.filter(item => item.id !== id), main, ...(extra ? [extra] : [])])
        const next: MapGpxReference = { ...old, fingerprint: main.fingerprint, size: file.size, lastModified: file.lastModified }
        const created: MapGpxReference | undefined = extra && added ? { id: crypto.randomUUID(), name: added.name, size: added.size, lastModified: added.lastModified,
          fingerprint: extra.fingerprint, visible: true, color: gpxColor(saved.length), kilometers: false, kilometerInterval: 1 } : undefined
        if (!mutateMap(map => ({ ...map, gpx: map.gpx.flatMap(item => item.id === id ? (created ? [next, created] : [next]) : [item]) }))) return
        const files = currentFiles.current.flatMap(item => item.id === id ? [{ ...next, data: main.data }, ...(created && extra ? [{ ...created, data: extra.data }] : [])] : [item])
        currentFiles.current = files; publishFiles.current(files)
        if (created) setSelectedGpxId(created.id)
        done = true
      }, store.getSnapshot().document.map?.gpx.find(item => item.id === id)?.fingerprint)
    } catch (failure) {
      notifyGpxProblem(added ? 'trackCut' : 'trackEdit', failure, noticeId)
    } finally {
      request.current.reading = false; setBusy(false)
      releaseRemovedGpx(staged, liveTracks)
    }
    return done
  }
  /** Nombre libre para la segunda parte al cortar: «Nombre (2).gpx», «(3)»… */
  function partName(name: string) {
    const base = name.replace(/\.gpx$/i, '').replace(/ \(\d+\)$/, ''), taken = new Set(references.map(reference => reference.name.toLowerCase()))
    for (let number = 2; ; number++) if (!taken.has(`${base} (${number}).gpx`.toLowerCase())) return { file: `${base} (${number}).gpx`, suffix: ` (${number})` }
  }
  /** Cortar (6d) en el punto elegido del editor: el track queda hasta el punto y la segunda parte entra como track nuevo. */
  async function cutEditedTrack() {
    const current = editing, chosen = editor.selected
    if (!current || !chosen || editor.value === null) return
    const reference = references.find(item => item.id === current.id)
    if (!reference) { await saveEditedAsNew(); return }
    const { file: secondName, suffix } = partName(reference.name)
    let texts: [string, string]
    try {
      if (current.kind === 'plan') {
        const [first, second] = PLAN_MODEL.split(planEditor.value!, chosen.path, chosen.index, suffix)
        texts = [createdTrackGpx(first, current.info), createdTrackGpx(second, { ...current.info, ...(current.info.name ? { name: current.info.name + suffix } : {}) })]
      } else {
        const document = gpxEditor.value!, options = document.creator ? { creator: document.creator } : {}
        const [first, second] = GPX_MODEL.split(document, chosen.path, chosen.index, suffix)
        texts = [writeGpxDocument(first, options), writeGpxDocument(second, options)]
      }
    } catch (failure) { notifyGpxProblem('trackCut', failure, noticeId); return }
    const now = Date.now()
    await replaceEdited(reference.id, new File([texts[0]], reference.name, { type: 'application/gpx+xml', lastModified: now }),
      new File([texts[1]], secondName, { type: 'application/gpx+xml', lastModified: now }))
  }
  /** Unir: el track `otherId` sigue al final del que se edita (un paso de deshacer); el otro no se toca. */
  async function joinIntoEditor(otherId: string) {
    const current = editing, other = references.find(item => item.id === otherId)
    if (!current || !other || other.id === current.id || blockedRef.current) return
    try {
      const file = await store.readGpx(other)
      if (!file) throw new GpxMissingError()
      const second = parseGpxDocument(await file.text())
      if (current.kind === 'plan') {
        const plan = readPlan(second)
        if (!plan) throw new Error('Solo se puede unir otro track creado en la app.')
        planEditor.commit(value => value.controlPoints.length ? joinPlans(value, plan) : plan)
      } else gpxEditor.commit(value => joinGpxDocuments(value, withoutPlan(second)))
    } catch (failure) { notifyGpxProblem('trackJoin', failure, noticeId) }
  }
  const trackReplay = useRef<(direction: 'undo' | 'redo') => void>(() => {})
  useEffect(() => { trackReplay.current = direction => { if (editing) editor[direction]() } })
  const trackActive = editing !== null
  const trackCanUndo = editor.canUndo && trackWork !== 'guardar', trackCanRedo = editor.canRedo && trackWork !== 'guardar'
  useEffect(() => {
    if (!onTrackHistory) return
    onTrackHistory(trackActive ? { canUndo: trackCanUndo, canRedo: trackCanRedo, replay: direction => trackReplay.current(direction) } : null)
  }, [onTrackHistory, trackActive, trackCanUndo, trackCanRedo])
  useEffect(() => () => onTrackHistory?.(null), [onTrackHistory])
  const defaultTrackName = 'Track ' + (Math.max(0, ...references.map(reference => Number(/^Track (\d+)(\.gpx)?$/i.exec(reference.name)?.[1] ?? 0))) + 1)
  const activeFile = references.find(file => file.id === selectedGpxId)
  const selectedFile = files.find(file => file.id === activeFile?.id)
  // Track elegido (Angie, 25-12): se ven su inicio y su final, y al elegirlo (o al volver a encender su ojo) tres serpientes de
  // puntos casi pegados lo recorren en unos 9 s; cada una sale poco después de la cola de la anterior, sin esperar a que llegue.
  // Es ligero: una pasada por sus puntos y, en cada paso, solo cambian las marcas que se encienden o apagan.
  const selectedVisible = Boolean(activeFile?.visible && selectedFile)
  const [flashSeen, setFlashSeen] = useState<{ id: string | null; visible: boolean }>({ id: null, visible: false })
  const [flashRun, setFlashRun] = useState<{ id: string; n: number } | null>(null)
  if (flashSeen.id !== selectedGpxId || flashSeen.visible !== selectedVisible) {
    setFlashSeen({ id: selectedGpxId, visible: selectedVisible })
    if (selectedGpxId && selectedVisible) setFlashRun(run => ({ id: selectedGpxId, n: (run?.n ?? 0) + 1 }))
  }
  const flashPlayed = useRef(0)
  useEffect(() => {
    const map = mapRef.current, file = flashRun && currentFiles.current.find(item => item.id === flashRun.id)
    // Each choice plays once: ending an edit does not replay it.
    if (!map || !file || editing || flashPlayed.current === flashRun.n) return
    flashPlayed.current = flashRun.n
    const spots = pointsAlong(file.data.lines, flashSpots(map, file.data.lines))
    if (spots.length < 2) return
    const pane = map.getPane('trackFlash') ?? map.createPane('trackFlash')
    pane.style.zIndex = '455'; pane.style.pointerEvents = 'none'
    const renderer = L.svg({ pane: 'trackFlash' }), group = L.layerGroup().addTo(map)
    const dots = spots.map(point => L.circleMarker([point.latitude, point.longitude], { renderer, pane: 'trackFlash', interactive: false,
      radius: 4, color: '#ffffff', weight: 1.5, fillColor: '#111111', fillOpacity: 0, opacity: 0 }).addTo(group))
    const shown = dots.map(() => 0), started = performance.now()
    const timer = setInterval(() => {
      const now = performance.now() - started
      if (now > FLASH.every * (FLASH.laps - 1) + FLASH.travel + FLASH.hold + FLASH.fade) { clearInterval(timer); group.remove(); renderer.remove(); return }
      dots.forEach((dot, index) => {
        const reached = now - FLASH.travel * index / (dots.length - 1)
        let opacity = 0
        for (let lap = 0; lap < FLASH.laps; lap++) {
          const age = reached - lap * FLASH.every
          if (age >= 0) opacity = Math.max(opacity, age < FLASH.hold ? 1 : Math.round(Math.max(0, 1 - (age - FLASH.hold) / FLASH.fade) * 5) / 5)
        }
        if (opacity !== shown[index]) { shown[index] = opacity; dot.setStyle({ opacity, fillOpacity: opacity }) }
      })
    }, 50)
    return () => { clearInterval(timer); group.remove(); renderer.remove() }
  }, [flashRun, editing, mapRef])
  useEffect(() => {
    const map = mapRef.current, lines = selectedFile?.data.lines.filter(line => line.length)
    if (!map || !selectedVisible || editing || !lines?.length) return
    const first = lines[0]![0]!, last = lines.at(-1)!.at(-1)!
    const pane = map.getPane('trackDraftLabels') ?? map.createPane('trackDraftLabels')
    pane.style.zIndex = '460'; pane.style.pointerEvents = 'none'
    const group = L.layerGroup([[first, OUTLET_SVG], [last, PLUG_SVG]].map(([point, svg]) => L.marker([(point as GpxPoint).latitude, (point as GpxPoint).longitude],
      { pane: 'trackDraftLabels', interactive: false, keyboard: false, icon: L.divIcon({ className: 'map-track-node-label', html: `<span class="map-track-end">${svg as string}</span>`, iconSize: [0, 0] }) }))).addTo(map)
    return () => { group.remove() }
  }, [selectedFile, selectedVisible, editing, mapRef])
  // Submenú «Crear tracks» (Angie, 25-12): bajo las tarjetas, al crear y al editar, en lugar de los datos del track.
  const editedPlan = editing?.kind === 'plan' ? planEditor.value : null
  const editedWaypoints = (editing?.kind === 'gpx' ? gpxEditor.value?.waypoints : editedPlan?.waypoints) ?? []
  const changeWaypoints = (change: (waypoints: GpxWaypoint[]) => GpxWaypoint[]) => {
    if (editing?.kind === 'gpx') gpxEditor.commit(document => gpxWithWaypoints(document, change)); else planEditor.commit(plan => planWithWaypoints(plan, change))
  }
  const ranges = editedPlan ? planRanges(editedPlan) : []
  const waitingLegs = editedPlan ? pendingLegs(editedPlan).length : 0
  const canCut = Boolean(editing && !creating && editor.canSplit)
  const toolButton = (tool: 'ruta' | 'waypoint' | 'puente', label: string, Icon: typeof Milestone) => <Button className={styles.panelTool} aria-label={label} title={label}
    aria-pressed={trackTool === tool} disabled={blocked || routingTrack || !editing || (editing.kind !== 'plan' && tool !== 'waypoint')}
    onClick={() => { setBridgeStart(null); setViewOnly(false); setTrackTool(current => current === tool ? null : tool) }}><Icon aria-hidden="true" /></Button>
  // While a track is edited, the Perfil is that of the edition, so corrected elevations are seen before saving (Angie, 1-1).
  const correctedFrom = !editing ? undefined : editing.kind === 'plan' ? planEditor.value && elevationsBefore(planEditor.value) : gpxEditor.value && elevationsBefore(gpxEditor.value)
  const edited = useEditedTrack(planEditor.value, editing?.kind === 'plan' ? editing.info : null, gpxEditor.value, editing !== null && (profileOpen || Boolean(correctedFrom)))
  const climbs = correctedFrom && edited?.before ? [getGpxStats(edited.before), getGpxStats(edited.data)] as const : undefined
  const climbText = climbs && (['ascent', 'descent'] as const).flatMap(key => climbs[1][key] === undefined ? []
    : [(key === 'ascent' ? 'D+ ' : 'D− ') + (climbs[0][key] === undefined ? '' : formatElevation(climbs[0][key], formats.units) + ' → ') + formatElevation(climbs[1][key], formats.units)]).join(' · ')
  const trackMenu = editing && <section className="map-track-menu" aria-label="Crear tracks">
    <div className={styles.panelHeading}><span>Crear tracks</span></div>
    <div className={`${styles.panelActions} map-file-actions`} role="group" aria-label="Herramientas del track">
      {toolButton('ruta', 'Puntos de ruta', Milestone)}
      <Button className={styles.panelTool} aria-label={trackWork === 'ruta' ? 'Cancelar ruta' : 'Enrutar'} title={!orsKey.trim() ? 'Enrutar: pon tu clave de openrouteservice en Configuración › Mapa' : trackWork === 'ruta' ? 'Cancelar ruta' : 'Enrutar'}
        aria-busy={trackWork === 'ruta' || undefined} disabled={blocked || (trackWork !== 'ruta' && (routingTrack || !orsKey.trim() || !waitingLegs))}
        onClick={() => { if (trackWork === 'ruta') trackRouting.current?.abort(); else void routeEditedPlan() }}><Road aria-hidden="true" /></Button>
      {toolButton('waypoint', 'Waypoints', Astroid)}
      {toolButton('puente', 'Puente', Bridge)}
      <Button className={styles.panelTool} aria-label="Datos" title="Datos" disabled={blocked || trackWork === 'guardar' || editing.kind !== 'plan'}
        onClick={() => { if (editing.kind === 'plan') setTrackData({ info: editing.info, saveAfter: false }) }}><FileDatabase aria-hidden="true" /></Button>
    </div>
    <div className={`${styles.panelActions} map-file-actions`} role="group" aria-label="Modificar el track">
      <Button className={styles.panelTool} aria-label="Invertir el sentido" title="Invertir el sentido" disabled={blocked || routingTrack || (editing.kind === 'plan' ? (editedPlan?.controlPoints.length ?? 0) < 2 : false)}
        onClick={() => { if (editing.kind === 'plan') planEditor.commit(reversePlan); else gpxEditor.commit(reverseGpxDocument) }}><ArrowRightLeft aria-hidden="true" /></Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button className={styles.panelTool} aria-label="Unir" title="Unir: añadir otro track al final"
          disabled={blocked || routingTrack || !references.some(reference => reference.id !== editing.id)}><Combine aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent aria-label="Añadir al final" align="start">
          {references.filter(reference => reference.id !== editing.id).map(reference => (
            <DropdownMenuItem key={reference.id} onSelect={() => { void joinIntoEditor(reference.id) }}>Añadir {reference.name} al final</DropdownMenuItem>))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button className={styles.panelTool} aria-label="Cortar" title="Cortar en el punto elegido" disabled={blocked || busy || routingTrack || !canCut}
        onClick={() => { void cutEditedTrack() }}><ScissorsLineDashed aria-hidden="true" /></Button>
      <Button className={styles.panelTool} aria-label={trackWork === 'altitudes' ? 'Cancelar altitudes' : 'Corregir altitudes'} title={trackWork === 'altitudes' ? 'Cancelar altitudes' : 'Corregir altitudes con el terreno (MDT05 del IGN)'} aria-busy={trackWork === 'altitudes' || undefined}
        disabled={blocked || (trackWork !== 'altitudes' && (routingTrack || !editor.pointCount))}
        onClick={() => { if (trackWork === 'altitudes') trackRouting.current?.abort(); else void correctElevations() }}><Mountain aria-hidden="true" /></Button>
    </div>
    <p className="map-track-summary">
      {editor.pointCount.toLocaleString('es-ES')} {editor.pointCount === 1 ? 'punto' : 'puntos'} · {distanceText(editor.distanceMeters)}{trackWork === 'ruta' && ' · Generando…'}
    </p>
    {elevationNote && (trackWork !== null || correctedFrom) && <small className="map-track-note" role="status">{elevationNote}</small>}
    {climbText && <small className="map-track-note" role="status">{climbText}</small>}
    {editor.hidden && <small className="map-track-note">Acerca el mapa para ver y editar los puntos</small>}
    {routingProblems.map(problem => <small key={problem} className="map-track-note map-draft-problem">{problem}</small>)}
    {editedPlan && ranges.length > 0 && <div className="map-track-ranges" role="group" aria-label="Rangos">
      <span className="map-track-label">Rango</span>
      {ranges.map((range, index) => {
        const last = editedPlan.controlPoints.length
        const commit = (patch: Partial<typeof range>) => planEditor.commit(plan => setPlanRange(plan, index, { ...range, ...patch }))
        const number = (value: number, disabled: boolean, label: string, apply: (n: number) => void) => <Input key={label + value} className="map-track-number" type="number"
          aria-label={label} min={1} max={last} defaultValue={value} disabled={disabled || blocked || routingTrack}
          onBlur={event => { const n = Number(event.target.value); if (Number.isFinite(n) && n !== value) apply(n); else event.target.value = String(value) }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }} />
        return <div key={index + '-' + range.from + '-' + range.to} className="map-track-range">
          de {number(range.from, index === 0, 'Desde el punto', from => commit({ from }))}
          a {number(range.to, index === ranges.length - 1, 'Hasta el punto', to => commit({ to }))}
          <Select aria-label="Perfil del rango" value={range.profile} options={RANGE_OPTIONS(Boolean(orsKey.trim()))} disabled={blocked || routingTrack} className="map-track-range-profile"
            onValueChange={value => commit({ profile: value as RangeProfile })} />
          <Button className={styles.panelTool} aria-label="Eliminar rango" title="Eliminar rango" disabled={blocked || routingTrack || ranges.length < 2}
            onClick={() => planEditor.commit(plan => removePlanRange(plan, index))}><Trash aria-hidden="true" /></Button>
        </div>
      })}
      <Button className={styles.panelTool} aria-label="Añadir rango" title="Añadir rango" disabled={blocked || routingTrack || (ranges.at(-1)!.to - ranges.at(-1)!.from) < 2}
        onClick={() => planEditor.commit(addPlanRange)}><Plus aria-hidden="true" /></Button>
      <Select aria-label="Tipo de ruta" title="Tipo de ruta" value={editedPlan.preference ?? 'recommended'} disabled={blocked || routingTrack} className="map-track-preference"
        options={ROUTE_PREFERENCES.map(item => ({ value: item.id, label: item.label }))}
        onValueChange={value => planEditor.commit(plan => ({ ...plan, preference: value as RoutePreference,
          // Otro tipo de ruta: los tramos enrutados vuelven a pedirse con «Enrutar».
          legs: plan.legs.map(leg => leg.mode === 'enrutado' ? { ...leg, state: 'pendiente' as const, points: [] } : leg) }))} />
    </div>}
    {editedWaypoints.length > 0 && <WaypointList waypoints={editedWaypoints} selected={editor.selected?.path === MARK_PATH ? editor.selected.index : null} disabled={blocked || routingTrack}
      onSelect={index => editor.select({ path: MARK_PATH, index })} onChange={(index, change) => changeWaypoints(list => list.map((item, at) => at === index ? change(item) : item))}
      onRemove={index => { editor.select(null); changeWaypoints(list => list.filter((_, at) => at !== index)) }} />}
  </section>
  // Perfil GPX: keeps the last track while a plain location is chosen, and follows the next track that is chosen.
  const [profileId, setProfileId] = useState<string | null>(null)
  if (selectedGpxId && selectedGpxId !== profileId) setProfileId(selectedGpxId)
  const savedProfile = files.find(file => file.id === (selectedGpxId ?? profileId))
  const profileFile: LoadedGpx | undefined = editing && edited ? { size: 0, lastModified: 0, fingerprint: NEW_TRACK, name: 'Track nuevo', visible: true, kilometers: false, kilometerInterval: 1, ...editedReference, id: editing.id ?? NEW_TRACK, color: editColor, data: edited.data } : savedProfile
  useTrackHover({ mapRef, canvasRef: canvas, filesRef: currentFiles, active: !editing && !placing && !blocked && files.some(file => file.visible) })
  const profileShown = profileOpen && Boolean(profileFile?.data.lines.length)
  /** Exportar GPX: the save dialog opens straight from the click; the original comes from memory or tracks/. */
  async function exportActiveGpx(mode: GpxExportMode) {
    const reference = activeFile
    if (!reference) return
    const name = gpxExportName(reference.name, mode)
    try {
      const target = await chooseGpxTarget(name)
      if (target === null) return
      const file = await store.readGpx(reference)
      if (!file) throw new GpxMissingError()
      const saved = await exportGpx(file, mode, name, target)
      notify('gpxExported', { nombre: saved, modo: ({ original: 'original sin cambios', sinHoras: 'GPX 1.1 sin horas', ruta: 'ruta con los puntos de control' } as const)[mode],
        hora: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) })
    } catch (error) {
      notifyGpxProblem('gpxExport', error)
    }
  }
  const selectedLocation = selectedFile?.visible && selected?.gpx?.fileId === selectedFile.id ? selected.gpx.location : undefined
  const selectedMetrics = selectedFile ? getGpxMetrics(selectedFile.data) : undefined
  const locateSelected = useCallback((map: L.Map) => selected && pointBox(map, selectionPoint(map, selected, currentFiles.current), selected.poi ? 12 : 26), [selected])
  async function copyCoordinate() {
    if (!canCopy || blockedRef.current) return
    const current = ++selectionRevision.current
    const result = await copyText(input.trim())
    if (current !== selectionRevision.current) return
    if (store.getSnapshot().documentGeneration !== documentGeneration) return
    if (!result) { notify('mapCopy', {}, { id: noticeId }); return }
    notify('copied', {}, { description: input.trim(), id: noticeId })
  }
  // Right click (or long press): what can be done at that point of the map, or with the marker under it.
  const [mapMenu, setMapMenu] = useState<{ x: number; y: number; items: MapMenuItem[] } | null>(null)
  async function copyPoint(point: GeographicCoordinate) {
    const text = coordinateText(point)
    if (!(await copyText(text))) { notify('mapCopy', {}, { id: noticeId }); return }
    notify('copied', {}, { description: text, id: noticeId })
  }
  function menuItemsAt(client: ClientPoint, target: Element): MapMenuItem[] {
    const map = mapRef.current
    if (!map || blockedRef.current) return []
    const markerId = target.closest<HTMLElement>('.map-marker')?.dataset.markerId
    const marker = markerId ? markers.find(item => item.id === markerId) : undefined
    if (marker) return [
      { key: 'remove', label: 'Quitar marcador', run: () => removeMarker(marker.id) },
    ]
    if (!target.closest('.leaflet-container') || target.closest('.leaflet-control,.map-marker,.map-poi,.map-selection-pin,input,textarea,select,button,a,form')) return []
    const at = map.mouseEventToLatLng(client as MouseEvent), point = { latitude: at.lat, longitude: at.wrap().lng }
    return [
      { key: 'copy', label: 'Copiar coordenadas', run: () => { void copyPoint(point) } },
      { key: 'marker', label: 'Agregar marcador', run: () => placeMarker(point) },
    ]
  }
  useLayoutEffect(() => {
    if (!contextItems) return
    contextItems.current = client => { const map = mapRef.current; return map ? menuItemsAt(client, map.getContainer()) : [] }
  })
  function touchStart(event: PointerEvent<HTMLDivElement>) {
    if (!touches.current.size) { cancelledTouch.current = false; suppressSelection.current = false }
    if (event.pointerType === 'mouse') return
    touches.current.add(event.pointerId)
    // Plano: with the Selector one finger selects and the map stays still; the hand moves it (Angie, 28-12).
    if (toolMode === 'select' && !editing) mapRef.current?.dragging.disable()
    if (touches.current.size >= 2) { suppressSelection.current = true; mapRef.current?.dragging.disable() }
    if (touches.current.size >= 3) {
      cancelledTouch.current = true; mapRef.current?.touchZoom.disable()
    }
  }
  const overlayContent = <MapOverlaysPanel stack={stack} onStack={changeStack} themes={overlays} zoom={mapZoom}
    saveThemes={items => mutateMap(map => ({ ...map, overlays: items }))} />
  // The plan's side column is already inert while blocked, so it takes the panel without a wrapper.
  const overlayPanel = <fieldset disabled={blocked}>{overlayContent}</fieldset>
  // Plan: the panel goes into its section of the drawing column.
  /** PK de un GPX (su botón en la tarjeta, 24-12). */
  const pkControl = (target: MapGpxReference) => (
          <Popover key={target.id}>
            <PopoverTrigger asChild><Button variant="icon" className={styles.panelTool} aria-label={target ? 'PK de ' + target.name : 'Separación PK'} aria-pressed={Boolean(target?.kilometers)}
              disabled={blocked || busy || !files.find(item => item.id === target.id)?.data.lines.length}>PK</Button></PopoverTrigger>
            {<PopoverContent className={`${styles.pkPopover} map-pk-popover`} side="bottom" align="start" aria-label={'Puntos kilométricos de ' + target.name}>
              <div className="map-pk-heading">
                <span>Separación PK</span><output>{(target.kilometerInterval ?? 1).toLocaleString('es-ES')} km</output>
                <Button className={`${styles.panelTool} map-pk-visibility`} aria-label={(target.kilometers ? 'Ocultar PK de ' : 'Mostrar PK de ') + target.name}
                  aria-pressed={Boolean(target.kilometers)} disabled={blocked || busy} onClick={() => changeReferences(files => files.map(item => item.id === target.id ? { ...item, kilometers: !item.kilometers } : item))}>
                  {target.kilometers ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                </Button>
              </div>
              <Slider label={'Separación PK de ' + target.name} value={PK_INTERVALS.indexOf(target.kilometerInterval ?? 1)} valueText={(target.kilometerInterval ?? 1).toLocaleString('es-ES') + ' km'}
                min={0} max={PK_INTERVALS.length - 1} step={1} disabled={blocked || busy}
                onValueChange={index => { if (!blockedRef.current) changeReferences(files => files.map(item => item.id === target.id ? { ...item, kilometerInterval: PK_INTERVALS[index]!, kilometers: true } : item)) }} />
              <div className="map-pk-steps" aria-hidden="true">{PK_INTERVALS.map(value => <span key={value}>{value.toLocaleString('es-ES')}</span>)}</div>
            </PopoverContent>}
          </Popover>
  )
  function removeGpx(id: string) {
    if (mutateMap(map => ({ ...map, gpx: map.gpx.filter(item => item.id !== id) }))) {
      onFilesChange(files.filter(item => item.id !== id))
      if (selectedGpxId === id) setSelectedGpxId(null)
      if (selected?.gpx?.fileId === id) setSelected(null)
    }
  }
  const inColumn = (host: HTMLElement | null | undefined, node: ReactNode) => host ? createPortal(node, host) : node
  return <div ref={moduleRoot} data-slot="map-module" className={`${styles.base} map-module`} aria-busy={busy} style={mapControlVars(mapPreferences)}>
    <MapAttribution html={attribution} slot={statusSlot} disabled={blocked} />
    {own && <div className={`map-toolbar-top ${toolbarStyles.base} ${drawingStyles.toolbar}`} role="toolbar" aria-label="Herramientas del Mapa"
      onContextMenu={event => { if (!(event.target as Element).closest('input,textarea')) event.preventDefault() }}>
      {/* Order (Angie, 24-12): Deshacer and Rehacer on the left; MapEngine, Marcadores, GPX, Importar y exportar and the column on the right. */}
      <div className={drawingStyles.toolGroup} role="group" aria-label="Historial">
        {/* While a track is drawn or edited, Undo and Redo act on it, like Ctrl+Z and Ctrl+Y there. */}
        <Button disabled={blocked || (editing ? !trackCanUndo : !mapHistory.undo.length)} aria-label="Deshacer" title="Deshacer (Ctrl+Z)"
          onClick={() => { if (editing) editor.undo(); else replayMap('undo') }}><Undo aria-hidden="true" /></Button>
        <Button disabled={blocked || (editing ? !trackCanRedo : !mapHistory.redo.length)} aria-label="Rehacer" title="Rehacer (Ctrl+Y)"
          onClick={() => { if (editing) editor.redo(); else replayMap('redo') }}><Redo aria-hidden="true" /></Button>
        {/* Desplazar vista (Angie, 25-12): mientras está puesta, el ratón solo mueve el mapa (no pone ni mueve puntos). */}
        <Button aria-label="Desplazar vista" title="Desplazar vista" aria-pressed={viewOnly} disabled={blocked} onClick={toggleViewOnly}><Hand aria-hidden="true" /></Button>
        <Button aria-label={located ? 'Ocultar ubicación' : 'Ver ubicación'} title={located ? 'Ocultar ubicación' : 'Ver ubicación'} aria-pressed={located} disabled={blocked} onClick={() => showLocation(!located)}><PersonEllipse aria-hidden="true" /></Button>
      </div>
      <div className={`${drawingStyles.toolGroup} ${drawingStyles.panelGroup}`} role="group" aria-label="Paneles">
        <Button disabled={blocked} aria-label="MapEngine" title="MapEngine" aria-pressed={overlaysOpen} onClick={() => setOverlaysOpen(!overlaysOpen)}><Earth aria-hidden="true" /></Button>
        <Button ref={markersTrigger} aria-label="Marcadores" title="Marcadores" aria-pressed={markersOpen} disabled={blocked} onClick={() => setMarkersOpen(open => !open)}><Flag aria-hidden="true" /></Button>
        <Button ref={gpxTrigger} aria-label="GPX" title="GPX" aria-pressed={gpxOpen} disabled={blocked} onClick={() => setGpxOpen(open => !open)}><Route aria-hidden="true" /></Button>
        <Button aria-label="Importar y exportar" title="Importar y exportar" aria-pressed={ioOpen} disabled={blocked} onClick={() => setIoOpen(open => !open)}><Download aria-hidden="true" /></Button>
      </div>
      <div className={drawingStyles.toolGroup} role="group" aria-label="Columna">
        <Button disabled={blocked} aria-label={columnOpen ? 'Ocultar columna' : 'Mostrar columna'} title={columnOpen ? 'Ocultar columna' : 'Mostrar columna'} onClick={toggleOwnColumn}>
          {columnOpen ? <PanelRightClose aria-hidden="true" /> : <PanelRightOpen aria-hidden="true" />}</Button>
      </div>
    </div>}
    {srcHost && createPortal(overlayContent, srcHost)}
    {hosts?.gpxImport && createPortal(<Button className={drawingStyles.transferButton} aria-label="Importar GPX" title="Importar GPX" disabled={blocked || busy} onClick={() => chooseFiles()}><RouteArrowRight aria-hidden="true" />GPX</Button>, hosts.gpxImport)}
    {hosts?.gpxExport && createPortal(<>
        <DropdownMenu key={'export-' + (activeFile?.id ?? 'none')}>
            <DropdownMenuTrigger asChild><Button className={drawingStyles.transferButton} aria-label={activeFile ? 'Exportar GPX ' + activeFile.name : 'Exportar GPX'} title="Exportar GPX"
              disabled={blocked || busy || !selectedFile}><Download aria-hidden="true" />GPX</Button></DropdownMenuTrigger>
            {activeFile && <DropdownMenuContent aria-label={'Exportar ' + activeFile.name} align="start">
              <DropdownMenuItem onSelect={() => { void exportActiveGpx('original') }}>Original sin cambios</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { void exportActiveGpx('sinHoras') }}>GPX 1.1 sin horas</DropdownMenuItem>
              <DropdownMenuItem disabled={!selectedFile?.data.info?.controlPoints} title={selectedFile?.data.info?.controlPoints ? undefined : 'Solo para tracks creados en la app'}
                onSelect={() => { void exportActiveGpx('ruta') }}>Ruta (rte) con los puntos de control</DropdownMenuItem>
            </DropdownMenuContent>}
          </DropdownMenu>
    </>, hosts.gpxExport)}
    {overlays.filter(item => item.active).map(source => <ActiveOverlay key={source.id} mapRef={mapRef} source={source} onStatus={overlayStatus}
      interactive={markersInteractive && !placing} selectedPoint={selected?.poi?.source === source.id ? selected.poi.point.key : null} onSelectPoint={selectPoint} />)}
    {trackData && <AlertDialog open onOpenChange={open => { if (!open) setTrackData(null) }}>
      <FileDialogContent fitToContent title="Datos del track" icon={FileDatabase} onClose={() => setTrackData(null)}
        onOpenAutoFocus={event => { event.preventDefault(); if (touchPointer()) return; trackNameInput.current?.focus() }}>
        <AlertDialogForm className="map-track-data" onSubmit={event => { event.preventDefault(); acceptTrackData() }}>
          <Input ref={trackNameInput} aria-label="Nombre" placeholder={'Nombre · ' + defaultTrackName} maxLength={120} value={trackData.info.name ?? ''}
            onChange={event => { const value = event.target.value; setTrackData(current => current && { ...current, info: { ...current.info, name: value } }) }} />
          <Textarea aria-label="Descripción" placeholder="Descripción" rows={2} maxLength={4000} value={trackData.info.description ?? ''}
            onChange={event => { const value = event.target.value; setTrackData(current => current && { ...current, info: { ...current.info, description: value } }) }} />
          <Textarea aria-label="Comentarios" placeholder="Comentarios" rows={1} maxLength={4000} value={trackData.info.comment ?? ''}
            onChange={event => { const value = event.target.value; setTrackData(current => current && { ...current, info: { ...current.info, comment: value } }) }} />
          <Input aria-label="Autor" placeholder="Autor" maxLength={200} value={trackData.info.author ?? ''}
            onChange={event => { const value = event.target.value; setTrackData(current => current && { ...current, info: { ...current.info, author: value } }) }} />
          <Input aria-label="Tipo de actividad" placeholder="Tipo de actividad" maxLength={200} value={trackData.info.type ?? ''}
            onChange={event => { const value = event.target.value; setTrackData(current => current && { ...current, info: { ...current.info, type: value } }) }} />
          <Textarea aria-label="Enlaces web" placeholder="Enlaces web (uno por línea)" rows={1} maxLength={2000} value={(trackData.info.links ?? []).join('\n')}
            onChange={event => { const links = event.target.value.split('\n'); setTrackData(current => current && { ...current, info: { ...current.info, links } }) }} />
          <AlertDialogFooter>
            <Button type="submit">{trackData.saveAfter ? 'Guardar' : 'Aceptar'}</Button>
            <AlertDialogCancel asChild><Button>Cancelar</Button></AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogForm>
      </FileDialogContent>
    </AlertDialog>}
    {trackLeaving && editing && <TrackUnsavedDialog savable={trackSavable} busy={routingTrack} onSave={() => { setPlacingTool(toolMode); setTrackLeaving(null); void saveTrack() }}
      onDiscard={() => { setEditing(null); if (trackLeaving === 'marker') { setViewOnly(false); setPlacing(true) } else if (typeof trackLeaving === 'object') selectGpx(trackLeaving.select) }} onCancel={cancelLeaving} />}
    {trackChanged && editing && <TrackChangedDialog onSaveNew={() => { setTrackChanged(null); trackChanged.saveNew() }}
      onReplace={() => { setTrackChanged(null); trackChanged.replace() }} onCancel={() => setTrackChanged(null)} />}
    <input ref={inputFile} type="file" accept=".gpx,application/gpx+xml" multiple hidden onChange={event => { void loadFiles(event) }} />
    <div ref={workspaceRef} className="map-workspace">
      {/* Middle button: always pans the map, with any tool and over pins, notes and drawing layers. */}
      <div ref={mapArea} className="map-area" data-placing={placing && !viewOnly} data-placing-track={editing !== null && !viewOnly && (trackTool === 'ruta' || trackTool === 'waypoint')} data-editing={editing !== null}
        style={{ '--cursor-place-track-point': trackPointCursor(editColor), '--cursor-over-track-point': trackTool === 'puente' ? 'pointer' : 'grab' } as CSSProperties}
        onPointerDownCapture={event => {
          const map = mapRef.current
          if (event.button !== 1 || event.pointerType !== 'mouse' || blockedRef.current || !map) return
          if (!(event.target instanceof Element) || !event.target.closest('[data-map-surface],[data-drawing-surface]')) return
          event.preventDefault(); event.stopPropagation()
          event.currentTarget.setPointerCapture?.(event.pointerId)
          middlePan.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
        }}
        onPointerMoveCapture={event => {
          const start = middlePan.current, map = mapRef.current
          if (!start || start.id !== event.pointerId || !map) return
          event.preventDefault(); event.stopPropagation()
          // Client pixels to map pixels: the desktop and module zoom scale the container.
          const container = map.getContainer(), ratio = container.offsetWidth ? container.getBoundingClientRect().width / container.offsetWidth || 1 : 1
          map.panBy([(start.x - event.clientX) / ratio, (start.y - event.clientY) / ratio], { animate: false })
          middlePan.current = { ...start, x: event.clientX, y: event.clientY }
        }}
        onPointerUpCapture={event => { if (middlePan.current?.id === event.pointerId) { middlePan.current = null; event.stopPropagation() } }}
        onPointerCancelCapture={() => { middlePan.current = null }}
        onLostPointerCapture={() => { middlePan.current = null }}
        onContextMenu={event => {
          // The Plano's drawing surface opens its own menu first (and prevents this one while drawing).
          if (event.defaultPrevented) return
          const items = menuItemsAt(event, event.target as Element)
          if (!items.length) return
          event.preventDefault()
          const area = event.currentTarget, rect = area.getBoundingClientRect()
          setMapMenu({ x: (event.clientX - rect.left) * area.clientWidth / rect.width, y: (event.clientY - rect.top) * area.clientHeight / rect.height, items })
        }}>
        {mapMenu && <DropdownMenu open onOpenChange={open => { if (!open) setMapMenu(null) }}>
          <DropdownMenuTrigger asChild><span aria-hidden="true" className={styles.menuAnchor} style={{ left: mapMenu.x, top: mapMenu.y }} /></DropdownMenuTrigger>
          <DropdownMenuContent aria-label="Mapa">{mapMenu.items.map(item => <DropdownMenuItem key={item.key} onSelect={item.run}>{item.label}</DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>}
        {searchShown && searchState.status === 'results' && <div className="map-search-results" aria-label="Búsqueda de lugares" onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); resetSearch(); searchInput.current?.focus() }
        }}>
          <p className="map-notice" role="status">{searchState.places.length === 1 ? '1 coincidencia' : `${searchState.places.length} coincidencias`}</p>
          <ul aria-label="Resultados de búsqueda">
            {searchState.places.map(place => <li key={place.id}><Button type="button" disabled={blocked} onClick={() => choosePlace(place)}>
              <strong>{place.name}</strong><span>{place.label}</span>
              <span className="map-search-coordinate">{place.latitude.toFixed(6)}, {place.longitude.toFixed(6)}</span>
            </Button></li>)}
          </ul>
        </div>}
        <div ref={canvas} className="map-canvas" data-map-surface data-module-pinch={toolMode ? '' : undefined} role="region" aria-label={'Mapa: ' + MAP_BACKGROUNDS[background].name}
          onPointerDownCapture={touchStart}
          onPointerMoveCapture={event => { if (cancelledTouch.current) event.stopPropagation() }}
          onTouchMoveCapture={event => { if (cancelledTouch.current) event.stopPropagation() }} />
        {overlay && <MapSurfaceContext.Provider value={{ mapRef, suppressSelection }}>{overlay}</MapSurfaceContext.Provider>}
        {/* What was pressed on the map, next to it (Angie, 30-12). With the Perfil GPX open, the track point lives in its tabs. */}
        {selected?.poi && <MapPointCard mapRef={mapRef} locate={locateSelected} label="Información del punto de interés">
          <MapPointInfo key={selected.poi.point.key} source={selected.poi.source} point={selected.poi.point} />
        </MapPointCard>}
        {selectedLocation && !profileShown && !editing && <MapPointCard mapRef={mapRef} locate={locateSelected} label="Información del punto GPX">
          {selectedLocation.distanceMeters !== undefined && selectedMetrics && <>
            <div><dt>{formats.units === 'metric' ? 'PK' : 'Distancia'}</dt><dd>{distanceText(selectedLocation.distanceMeters)}</dd></div>
            <div><dt>Restan</dt><dd>{distanceText(Math.max(0, selectedMetrics.totalMeters - selectedLocation.distanceMeters))}</dd></div>
          </>}
          {selectedLocation.point.elevation !== undefined && <div><dt>Altitud GPX</dt><dd>{formatElevation(selectedLocation.point.elevation, formats.units)}</dd></div>}
          {selectedLocation.point.name && <div><dt>Punto</dt><dd>{selectedLocation.point.name}</dd></div>}
          {selectedLocation.point.time && selectedFile && getGpxStats(selectedFile.data).time.quality === 'reales' && <div><dt>Hora GPX</dt><dd><time dateTime={selectedLocation.point.time}>{formatInstant(selectedLocation.point.time, formats)}</time></dd></div>}
        </MapPointCard>}
        <div className="map-zoom" role="group" aria-label="Controles del mapa">
          {/* Buscador, primero de la columna (28-12): la lupa busca y, colapsada, abre la barra. */}
          <form ref={searchForm} className="map-toolbar" aria-label="Buscar en el mapa" data-collapsed={!searchShown || undefined}
            onSubmit={event => { event.preventDefault(); if (!blocked) submitSearch() }} onKeyDown={event => {
              if (event.key !== 'Escape') return
              event.preventDefault(); event.stopPropagation(); resetSearch()
              if (mapPreferences.search.collapsed) { setSearchExpanded(false); searchButton.current?.focus() }
            }}>
            <InputGroup className="map-coordinate-field">
              <Button ref={searchButton} appearance="integrated" type="submit" className="map-coordinate-action" aria-label={searchShown ? 'Buscar' : 'Abrir buscador'} title={searchShown ? 'Buscar' : 'Abrir buscador'}
                aria-expanded={mapPreferences.search.collapsed ? searchShown : undefined} aria-busy={searchState.status === 'loading'}
                disabled={blocked || searchState.status === 'loading' || !mapPreferences.search.collapsed && !input.trim()}><Search aria-hidden="true" /></Button>
              {searchShown && <>
                <Input ref={searchInput} className="map-coordinate-input" aria-label="Lugar, dirección o coordenadas" title="Lugar, dirección o coordenadas" aria-invalid={Boolean(error)} value={input} disabled={blocked} spellCheck={false} autoComplete="off"
                  onChange={event => { cancelGpxSelection(); resetSearch(); selectionRevision.current++; setInput(event.target.value); setError(null) }} />
                <Button appearance="integrated" type="button" className="map-coordinate-action" aria-label="Copiar coordenadas del punto" title="Copiar coordenadas" disabled={blocked || !canCopy} onClick={() => { void copyCoordinate() }}>
                  <Copy aria-hidden="true" />
                </Button>
              </>}
            </InputGroup>
          </form>
          {mapPreferences.zoomLevel.shown === 'always' && <output className="map-zoom-level" title={'Nivel de zoom ' + mapZoom.toLocaleString('es-ES')}>{Math.round(mapZoom)}</output>}
          {mapPreferences.zoomButtons.visible && <>
            <Button aria-label="Acercar mapa" disabled={blocked} onClick={() => mapRef.current?.zoomIn()}><Plus aria-hidden="true" /></Button>
            <Button aria-label="Alejar mapa" disabled={blocked} onClick={() => mapRef.current?.zoomOut()}><Minus aria-hidden="true" /></Button>
          </>}
          <div ref={scaleHost} className="map-scale" data-hidden={mapPreferences.scale.shown === 'never' || mapPreferences.scale.shown === 'use' && !zooming || undefined} />
        </div>
        {mapPreferences.zoomLevel.shown === 'use' && zooming && <output className="map-zoom-center">{Math.round(mapZoom)}</output>}
      </div>
      {own && columnOpen && <>
        <ReportSelectionResize container={workspaceRef} value={columnWidth} onChange={setColumnWidth} controls={columnId} disabled={blocked} label="Cambiar ancho de la columna" keep={40} pixels />
        {/* Same column as the Pizarra and the Plano: narrow, each group shows its icon instead of its title. */}
        <aside id={columnId} className={`${drawingStyles.panel} map-column`} aria-label="Columna del Mapa" inert={blocked} style={{ flex: `0 1 calc(${columnWidth}px * var(--module-zoom, 1))` }}>
          {overlaysOpen && <section aria-label="MapEngine">
            <div className={drawingStyles.heading}><span className={drawingStyles.headingIcon} role="img" aria-label="MapEngine" title="MapEngine"><Earth aria-hidden="true" /></span>
              <strong>MapEngine</strong><TitleClose label="Cerrar MapEngine" onClose={() => setOverlaysOpen(false)} /></div>
            <div className={drawingStyles.portal} ref={ownRefs.src} />
          </section>}
          {markersOwnOpen && <section aria-label="Marcadores" ref={ownRefs.markers} />}
          {gpxOwnOpen && <section aria-label="GPX" ref={ownRefs.gpx} />}
          {ioOpen && <section aria-label="Importar y exportar">
            <div className={drawingStyles.heading}><span className={drawingStyles.headingIcon} role="img" aria-label="Importar y exportar" title="Importar y exportar"><Download aria-hidden="true" /></span>
              <strong>Importar y exportar</strong><TitleClose label="Cerrar Importar y exportar" onClose={() => setIoOpen(false)} /></div>
            <div className={drawingStyles.exportForm}>
              <span className={drawingStyles.subheading}>Importar</span>
              <div className={drawingStyles.buttonGroup} role="group" aria-label="Importar" ref={ownRefs.gpxImport} />
              <span className={drawingStyles.subheading}>Exportar</span>
              <div className={drawingStyles.buttonGroup} role="group" aria-label="Exportar" ref={ownRefs.gpxExport} />
            </div>
          </section>}
        </aside>
      </>}
      <div className="map-sidepanels" hidden={own || (column ? !overlaysOpen : !gpxOpen && !markersOpen && !overlaysOpen)}>
      {overlaysOpen && !srcHost && !own && <aside className={`${styles.panel} map-overlays-menu`} aria-label="MapEngine" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOverlaysOpen(false) }
      }}>
        <div className={styles.panelHeading}>
          <span>MapEngine</span>
          <TitleClose label="Cerrar MapEngine" disabled={blocked} onClose={() => setOverlaysOpen(false)} />
        </div>
        {overlayPanel}
      </aside>}
      {gpxOpen && inColumn(hosts?.gpx, <><aside id={gpxMenuId} className={`${styles.panel} ${styles.gpxPanel} map-gpx-menu`} aria-labelledby={`${gpxMenuId}-title`} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeGpx() }
      }}>
        <div className={`${styles.panelHeading} map-gpx-heading`}>
          {/* Narrow column: the group's icon instead of its title, as in the drawing column. */}
          <span className={drawingStyles.headingIcon} role="img" aria-label="GPX" title="GPX"><Route aria-hidden="true" /></span>
          <span id={`${gpxMenuId}-title`}>GPX</span>
          {busy && <Button className={styles.panelTool} aria-label="Cancelar importación GPX" disabled={blocked} onClick={cancelImport}><X aria-hidden="true" /></Button>}
          <TitleClose label="Cerrar GPX" disabled={blocked} onClose={closeGpx} />
        </div>
        {/* GPX panel (Angie, 24-12): track tools under the heading; each card has its eye, colour, PK and Retirar on the right.
            Abrir and Exportar went to «Importar y exportar»; Centrar is gone (it may come back in the right-click menu). */}
        <div className={`${styles.panelActions} map-file-actions`} role="group" aria-label={activeFile ? 'Herramientas de ' + activeFile.name : 'Herramientas GPX'}>
          <Button className={styles.panelTool} aria-label={creating ? 'Salir de la edición' : 'Crear track'} title={creating ? 'Salir de la edición' : 'Crear track'} aria-pressed={creating}
            disabled={blocked || busy || routingTrack || (editing !== null && !creating)} onClick={() => { if (creating) leaveTrack(); else startCreating() }}><Spline aria-hidden="true" /></Button>
          <Button className={styles.panelTool} aria-label={editing && !creating ? 'Salir de la edición' : activeFile ? 'Editar ' + activeFile.name : 'Editar track'} title={editing && !creating ? 'Salir de la edición' : 'Editar track'}
            aria-pressed={editing !== null && !creating} disabled={blocked || busy || routingTrack || creating || (!editing && !selectedFile?.data.lines.length)}
            onClick={() => { if (editing) leaveTrack(); else void startEditing() }}><PencilLine aria-hidden="true" /></Button>
          <Button className={styles.panelTool} aria-label="Guardar track" title="Guardar track (Enter)" aria-busy={trackWork === 'guardar' || undefined}
            disabled={blocked || busy || routingTrack || !trackSavable} onClick={() => { void saveTrack() }}><Save aria-hidden="true" /></Button>
          <Button className={styles.panelTool} aria-label="Crear ruta desde este GPX" title="Crear ruta desde este GPX"
            disabled={blocked || busy || editing !== null || !selectedFile?.data.lines.length || Boolean(selectedFile.data.info?.controlPoints)} onClick={() => { void startRouteFromGpx() }}><Waypoints aria-hidden="true" /></Button>
          <Button className={styles.panelTool} aria-label={profileOpen ? 'Cerrar Perfil GPX' : 'Abrir Perfil GPX'} title="Perfil GPX" aria-pressed={profileOpen}
            disabled={blocked || !(profileFile?.data.lines.length || editing && editor.pointCount > 1)} onClick={() => setProfileOpen(value => !value)}><ChartLine aria-hidden="true" /></Button>
        </div>
        <ul className="map-files" aria-label="Archivos GPX del mapa">
          {references.map(file => {
            const loaded = files.some(item => item.id === file.id)
            const current = file.id === activeFile?.id
            const changeFile = (patch: Partial<MapGpxReference>) => changeReferences(items => items.map(item => item.id === file.id ? { ...item, ...patch } : item))
            return <li key={file.id} data-active={current || undefined}>
              <Button className="map-file-name" data-visible={file.visible && loaded} title={file.name}
                aria-label={file.name + (loaded ? '' : ' · Pendiente')} aria-pressed={current} disabled={blocked || busy} onClick={() => chooseGpx(file.id)}>
                <span className="map-file-label">{file.name}</span>{!loaded && ' · Pendiente'}
              </Button>
              <span className="map-file-tools">
                {!loaded && <Button className={`${styles.panelTool} map-file-relink`} aria-label={'Seleccionar GPX ' + file.name}
                  disabled={blocked || busy} onClick={() => chooseFiles(file.id)}><FolderOpen aria-hidden="true" /></Button>}
                {/* Only the chosen track shows its tools (Angie, 24-12). */}
                {current && <>
                  <Button className={styles.panelTool} aria-label={(file.visible ? 'Ocultar ' : 'Mostrar ') + file.name} title={file.visible ? 'Ocultar GPX' : 'Mostrar GPX'}
                    aria-pressed={file.visible} disabled={blocked || busy} onClick={() => changeFile({ visible: !file.visible })}>
                    {file.visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                  </Button>
                  {/* Colour, opacity and width with the app's own picker (the native one was slow). */}
                  <DrawingControls className={styles.panelTool} label={'Estilo de ' + file.name} widthMax={GPX_WIDTH_MAX} blocked={blocked || busy}
                    color={file.color ?? gpxColor(0)} width={file.width ?? GPX_WIDTH} opacity={file.opacity ?? 1}
                    onColor={color => changeFile({ color: color.toUpperCase() })} onWidth={width => changeFile({ width })} onOpacity={opacity => changeFile({ opacity })} />
                  {pkControl(file)}
                  <Button className={styles.panelTool} aria-label={'Retirar ' + file.name} title="Retirar" disabled={blocked || busy} onClick={() => removeGpx(file.id)}><Trash aria-hidden="true" /></Button>
                </>}
              </span>
            </li>
          })}
        </ul>
        {editing && trackMenu}
        {!editing && selectedFile && (() => {
          const rows = describeGpx(selectedFile.data.info, selectedFile.data.waypoints.length), stats = getGpxStats(selectedFile.data)
          // Figures of the whole track (Angie, 30-12), before the description, which can be long.
          const totals = [
            { label: 'Total', value: distanceText(getGpxMetrics(selectedFile.data).totalMeters) },
            { label: 'Puntos', value: selectedFile.data.pointCount.toLocaleString('es-ES') },
            ...([['Altitud máx.', stats.maximum], ['D+', stats.ascent], ['D−', stats.descent]] as const)
              .flatMap(([label, value]) => value === undefined ? [] : [{ label, value: formatElevation(value, formats.units) }]),
          ]
          const long = rows.findIndex(row => row.label === 'Descripción')
          rows.splice(long < 0 ? rows.length : long, 0, ...totals)
          return <dl className="map-file-details" aria-label={'Datos de ' + selectedFile.name}>
            {rows.map(row => <div key={row.label} data-field={row.label === 'Descripción' ? 'description' : undefined}>
              <dt>{row.label}</dt><dd title={row.title}>{row.value}</dd>
            </div>)}
          </dl>
        })()}
      </aside>
      </>)}
      {inColumn(hosts?.markers, <MapMarkers mapRef={mapRef} navigationKey={navigationKey} markers={markers} blocked={blocked} blockedRef={blockedRef} suppressSelection={suppressSelection}
        menuId={markersMenuId} open={markersOpen} selectedId={selectedMarkerId} interactive={markersInteractive} placing={placing} onPlace={togglePlacing} onClose={closeMarkers}
        onEdit={editMarker} onRemove={removeMarker} onSelect={selectMarker} onCenter={centerMarker} />)}
      </div>
    </div>
    {profileFile && profileFile.data.lines.length > 0 && (() => {
      const profile = <GpxElevationProfile key={profileFile.id} file={profileFile} before={editing ? edited?.before : undefined} disabled={blocked} open={profileOpen} onClose={() => setProfileOpen(false)}
        selected={selected?.gpx?.fileId === profileFile.id ? selected.gpx.location : undefined}
        onSelect={sample => selectProfilePoint(profileFile.id, sample)} onCopy={point => { void copyPoint(point) }} />
      return column?.profile ? createPortal(profile, column.profile) : column ? null : profile
    })()}
  </div>
}
