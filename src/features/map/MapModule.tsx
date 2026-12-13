import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, PointerEvent, ReactNode } from 'react'
import { Copy, Crosshair, Earth, Eye, EyeOff, Flag, Focus, FolderOpen, Minus, Palette, Plus, Route, RouteArrowRight, Search, Trash, X } from 'lucide-react'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import * as L from 'leaflet'
import { useSettings } from '../settings/useSettings'
import { useReducedMotion } from '../settings/useAccessibilityPreferences'
import { formatDistance, formatElevation, formatInstant } from '@/platform/formatting'
import { Button } from '@/components/ui/button'
import { TitleClose } from '@/components/ui/title-close'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { InputGroup } from '@/components/ui/input-group'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Slider } from '@/components/ui/slider'
import { toast } from '@/components/ui/sonner'
import { createPortal } from 'react-dom'
import { mapThemes } from './mapOverlays'
import { ActiveOverlay, MapOverlaysPanel } from './MapOverlaysPanel'
import { MapPointInfo } from './MapPointInfo'
import type { MapPoint } from './mapPoints'
import { copyText } from '../../platform/clipboard'
import { measureWork } from '../../platform/workMetrics'
import { checkGpxPointTotal, InputBudgetError } from '../../domain/input/inputBudgets'
import { parseCoordinate } from '../coordinates/parseCoordinate'
import { convertCoordinate, toGeographic } from '../coordinates/convertCoordinate'
import type { CoordinateFormat, GeographicCoordinate } from '../coordinates/coordinateTypes'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { PK_INTERVALS } from './gpx'
import type { LoadedGpx } from './gpx'
import { pickGpxFiles, readGpxFile } from './gpxFileAccess'
import { useGpxFiles } from './useGpxFiles'
import { releaseGpxOriginals } from '../../storage/gpxResources'
import type { GpxReadHandle } from './gpxFileAccess'
import { getGpxMetrics } from './gpxMetrics'
import { selectClosestGpx } from './gpxSelectionClient'
import type { GpxLocation } from './gpxMetrics'
import { MAX_MAP_LATITUDE, readMapView, stackOpacities, writeMapView, type MapStack } from './mapNavigation'
import { MAP_BACKGROUNDS, type MapSource } from './mapBackgrounds'
import type { MapBackground } from './mapBackgrounds'
import type { MapDocument, MapGpxReference, MapMarker } from '../../domain/document/types'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { replaceMap } from '../document/documentEdits'
import { MapMarkers } from './MapMarkers'
import { MapSurfaceContext } from './MapSurfaceContext'
import { MapAttribution } from './MapAttribution'
import { composeAttribution, OSM_CREDIT } from './mapAttributionText'
import { classifyMapQuery } from './mapSearch'
import type { MapPlace } from './mapSearch'
import { useMapSearch } from './useMapSearch'
import { GpxLayers } from './gpxLayers'
import { coordinateNearLongitude, geographicEnvelope, longitudeShift } from './longitudeGeometry'
import type { GeographicBounds } from './longitudeGeometry'
import { GpxElevationProfile } from './GpxElevationProfile'
import type { GpxProfileSample } from './gpxProfile'
import styles from './map.module.css'
import { escapeAvailable } from '@/layout/escapeKey'
import { gpxColors } from '@/styles/tokenColors'
const gpxColor = (index: number) => { const colors = gpxColors(); return colors[index % colors.length]! }
const randomGpxColor = () => gpxColor(Math.floor(Math.random() * gpxColors().length))

interface MapSelection extends GeographicCoordinate { gpx?: { fileId: string; location: GpxLocation }; poi?: { source: string; point: MapPoint } }
// The outer tip is (9, 26), matching the marker's geographic anchor.
const SELECTION_PIN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="26" viewBox="0 0 18 26" aria-hidden="true" focusable="false"><path d="M9 26S0 15 0 9a9 9 0 0 1 18 0C18 15 9 26 9 26Z" style="fill: var(--color-map-selection-pin-edge)"/><path d="M9 23.5S1.5 13.8 1.5 9a7.5 7.5 0 0 1 15 0C16.5 13.8 9 23.5 9 23.5Z" style="fill: var(--color-map-selection-pin)"/><circle cx="9" cy="9" r="2.5" style="fill: var(--color-map-selection-pin-edge)"/></svg>'
const EMPTY_REFERENCES: MapGpxReference[] = []
const EMPTY_MARKERS: MapMarker[] = []

// Map module that last took a pointer: Esc with focus outside every window goes to it.
let lastPointedMap: Element | null = null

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
  return tiles.addTo(map)
}

/** Plan: markers and GPX open as sections of the drawing column instead of the map's own side panels. */
export interface MapColumn {
  markers: HTMLElement | null
  gpx: HTMLElement | null
  show: (panel: 'markers' | 'gpx') => void
  close: (panel: 'markers' | 'gpx') => void
}

/** An option of the map's context menu. */
export interface MapMenuItem { key: string; label: string; run: () => void }
type ClientPoint = { clientX: number; clientY: number }

export function MapModule({ contextItems, navigationKey, store, overlay, srcPanel, column, toolMode, markersInteractive = true, onCoordinateSelect, onNoticesChange, noticeSource = 'map', claimsClick }: {
  navigationKey: string
  store: DocumentStore
  srcPanel?: HTMLElement | null
  column?: MapColumn
  /** Plan: its current drawing tool; changing it cancels placing a marker. */
  toolMode?: string
  markersInteractive?: boolean
  overlay?: ReactNode
  onCoordinateSelect?: (point: GeographicCoordinate) => void
  onNoticesChange: (source: 'map' | 'plan', notice: MapNotice | null) => void
  noticeSource?: 'map' | 'plan'
  /** Plan: true when a click on the map only takes its selection away (then no location is marked). */
  claimsClick?: () => boolean
  /** Plan: receives the options of the map's context menu at a client point (its drawing surface shows them with its own). */
  contextItems?: { current: ((client: ClientPoint) => MapMenuItem[]) | null }
}) {
  const { document: currentDocument, documentGeneration } = useDocumentStore(store)
  const overlays = mapThemes(currentDocument.map?.overlays)
  const [overlaysOpen, setOverlaysOpen] = useState(false)
  const overlayFailure = useCallback((name: string, kind?: 'points' | 'backup') => kind === 'backup'
    ? toast.warning(`Sin conexión con el servicio de ${name}: se muestra la última copia descargada`, { notice: 'mapSave', id: navigationKey + name })
    : toast.error((kind === 'points' ? 'No se pudieron descargar los puntos de ' : 'No se pudieron cargar las teselas de ') + name + (kind === 'points' ? ' y no hay copia guardada' : ''), { notice: 'mapSave', id: navigationKey + name }), [navigationKey])
  const references = currentDocument.map?.gpx ?? EMPTY_REFERENCES
  const markers = currentDocument.map?.markers ?? EMPTY_MARKERS
  const { files, onFilesChange, loadGpx, admitGpx, withGpxAdmission, getGpxGeometry } = useGpxFiles(store, documentGeneration, references)
  const canvas = useRef<HTMLDivElement>(null), inputFile = useRef<HTMLInputElement>(null)
  const coordinatesTrigger = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const coordinatesMenuId = useId()
  const markersTrigger = useRef<HTMLButtonElement>(null)
  const markersMenuId = useId()
  const gpxTrigger = useRef<HTMLButtonElement>(null), gpxColorInput = useRef<HTMLInputElement>(null)
  const gpxMenuId = useId()
  const mapRef = useRef<L.Map | null>(null), gpxLayers = useRef<GpxLayers | null>(null)
  const preferences = useSettings()
  const formats = preferences.settings.formats
  const distanceText = (meters: number) => formatDistance(meters, formats.units, 3, 3)
  const reducedMotion = useReducedMotion(preferences.settings.accessibility.motion)
  const currentFiles = useRef(files)
  const publishFiles = useRef(onFilesChange)
  const currentFormat = useRef<CoordinateFormat>('DD')
  const selection = useRef<L.Marker | null>(null)
  const request = useRef<{ revision: number; reading: boolean; controller?: AbortController }>({ revision: 0, reading: false })
  const relinkTarget = useRef<string | null>(null)
  const claims = useRef(claimsClick)
  useLayoutEffect(() => { claims.current = claimsClick })
  const touches = useRef(new Set<number>()), cancelledTouch = useRef(false), suppressSelection = useRef(false)
  const { blocked, blockedRef } = useViewportInteraction()
  const { scale: moduleZoom, fitContentRef, statusSlot } = useModuleZoom()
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
  const [coordinatesOpen, setCoordinatesOpen] = useState(false)
  const [markersOwnOpen, setMarkersOpen] = useState(false)
  const markersOpen = column ? Boolean(column.markers) : markersOwnOpen
  // Placing a marker: the next click on the map drops it; Esc, another tool or closing the panel cancels.
  const [placing, setPlacing] = useState(false), [placingTool, setPlacingTool] = useState(toolMode)
  if (placingTool !== toolMode) { setPlacingTool(toolMode); if (placing) setPlacing(false) }
  if (placing && (!markersOpen || blocked)) setPlacing(false)
  const mapArea = useRef<HTMLDivElement>(null), moduleRoot = useRef<HTMLDivElement>(null)
  const middlePan = useRef<{ id: number; x: number; y: number } | null>(null)
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null)
  const [gpxOwnOpen, setGpxOpen] = useState(false), [selectedGpxId, setSelectedGpxId] = useState<string | null>(null)
  const hasSelection = Boolean(selected || selectedMarkerId || selectedGpxId)
  function clearMapSelection() {
    if (blockedRef.current) return
    cancelGpxSelection(); setSelected(null); setSelectedMarkerId(null); setSelectedGpxId(null)
  }
  const clearingSelection = useRef(clearMapSelection)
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
      const frame = (element: Element | null | undefined) => element?.closest('.module-frame') ?? null
      const focusFrame = frame(document.activeElement)
      if (focusFrame ? focusFrame !== frame(root) : lastPointedMap !== root) return
      clearingSelection.current()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [hasSelection, cancelGpxSelection])
  const gpxOpen = column ? Boolean(column.gpx) : gpxOwnOpen
  const [profileControls, setProfileControls] = useState<HTMLDivElement | null>(null)
  const [mapZoom, setMapZoom] = useState(() => readMapView(navigationKey).zoom)
  const scaleHost = useRef<HTMLDivElement>(null)
  const [stack, setStack] = useState<MapStack>(() => {
    const { background, overlayMap, underlayMap, mapLevel } = readMapView(navigationKey)
    return { background, overlayMap, underlayMap, mapLevel }
  })
  const { background, overlayMap, underlayMap } = stack
  const opacities = stackOpacities(stack)
  const baseTiles = useRef<L.GridLayer | null>(null), overlayTiles = useRef<L.GridLayer | null>(null)
  const [format, setFormat] = useState<CoordinateFormat>('DD')
  const noticeId = navigationKey + '-map-notice'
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
    if (searchState.status === 'error') toast.error(searchState.message, { notice: 'mapSearch', id: noticeId })
    else if (searchState.status === 'empty') toast('No se encontraron lugares.', { notice: 'mapSearchEmpty', id: noticeId })
  }, [searchState, noticeId])
  useEffect(() => () => { selectionRevision.current++; toast.dismiss(noticeId) }, [noticeId])

  function mutateMap(update: (map: MapDocument) => MapDocument): boolean {
    if (blockedRef.current || store.getSnapshot().documentGeneration !== documentGeneration) return false
    try {
      const accepted = store.applyDocumentCommand(document => replaceMap(document, update(document.map ?? { markers: [], gpx: [] })))
      if (!accepted) { setError(store.getSnapshot().fileMessage ?? 'No se pudieron guardar los cambios del mapa.'); return false }
      setError(null)
      return true
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'No se pudieron guardar los cambios del mapa.', { notice: 'mapSave', id: noticeId })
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
    setSelectedGpxId(null)
    setSelectedMarkerId(null)
  }
  const pointChoice = useRef(choosePoint)
  useLayoutEffect(() => { pointChoice.current = choosePoint })
  const selectPoint = useCallback((source: string, point: MapPoint) => pointChoice.current(source, point), [])
  function selectMarker(marker: MapMarker) {
    if (blockedRef.current) return
    resetSearch()
    const formatted = convertCoordinate({ ...marker, format: 'DD' }, format)
    selectCoordinate({ latitude: marker.latitude, longitude: marker.longitude })
    setSelectedGpxId(null)
    setSelectedMarkerId(marker.id)
    if (formatted.ok) setInput(formatted.text)
    else { setFormat('DD'); setInput(`${marker.latitude.toFixed(6)}, ${marker.longitude.toFixed(6)}`) }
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
    if (mutateMap(map => ({ ...map, markers: [...map.markers, { id, name: `M.${map.markers.length + 1}`, ...point, color: randomGpxColor() }] }))) { selectCoordinate(point); setSelectedGpxId(null); setSelectedMarkerId(id) }
  }
  function closeMarkers() {
    if (column) { column.close('markers'); return }
    setMarkersOpen(false)
    markersTrigger.current?.focus()
  }
  function closeGpx() {
    if (column) { column.close('gpx'); return }
    setGpxOpen(false)
    gpxTrigger.current?.focus()
  }
  function selectGpx(id: string) {
    cancelGpxSelection()
    if (blockedRef.current) return
    resetSearch()
    setSelectedGpxId(id)
    setSelectedMarkerId(null)
    setSelected(null)
  }
  function selectProfilePoint(fileId: string, sample: GpxProfileSample) {
    if (blockedRef.current) return
    if (Math.abs(sample.point.latitude) > MAX_MAP_LATITUDE) { setError('Esta cartografía admite latitudes entre −85,05° y 85,05°.'); return }
    resetSearch(); setError(null)
    selectCoordinate({ ...sample.point, gpx: { fileId, location: { point: sample.point, distanceMeters: sample.distanceMeters, offsetMeters: 0, displayLongitude: sample.displayLongitude } } })
    setSelectedGpxId(fileId); setSelectedMarkerId(null)
    const formatted = convertCoordinate({ ...sample.point, format: 'DD' }, format)
    if (formatted.ok) setInput(formatted.text)
    else { setFormat('DD'); setInput(`${sample.point.latitude.toFixed(6)}, ${sample.point.longitude.toFixed(6)}`) }
    const map = mapRef.current
    if (map) map.panTo(gpxDisplayPoint(map, sample.point, files.find(file => file.id === fileId), sample.displayLongitude), { animate: false })
  }
  async function loadChosenFiles(selection: Promise<({ file: File; handle?: never } | { handle: GpxReadHandle; file?: never })[]>, targetId: string | null) {
    if (request.current.reading || blockedRef.current) return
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
          toast.error('No se pudo abrir el selector GPX. Vuelve a seleccionar el archivo.', { notice: 'gpxPicker', id: noticeId })
        }
        setBusy(false); request.current.reading = false
      }
      return
    }
    try {
      for (const choice of chosen) {
        if (!isCurrent()) return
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
        } catch (failure) { errors.push(`${name}: ${failure instanceof Error ? failure.message : 'No se pudo leer el archivo.'}`) }
      }
      if (!isCurrent()) return
      if (added.length) {
        selectGpx(added[0]!.id)
        fitGpxFiles(mapRef.current, added.filter(file => file.visible))
      }
      setImportErrors(errors)
      if (errors.length) toast.error('No se pudieron cargar algunos archivos GPX.', { notice: 'gpxLoad', id: noticeId })
      setBusy(false); request.current.reading = false
    } finally {
      if (isCurrent()) { request.current.reading = false; request.current.controller = undefined; setBusy(false) }
      const live = new Set(store.getSnapshot().document.map?.gpx.map(reference => reference.fingerprint) ?? [])
      releaseGpxOriginals([...stagedOriginals].filter(fingerprint => !live.has(fingerprint)))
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
    currentFiles.current = files; currentFormat.current = format; publishFiles.current = onFilesChange
  }, [files, format, onFilesChange, cancelGpxSelection])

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
          if (failure instanceof InputBudgetError) setImportErrors(current => [...new Set([...current, failure.message])])
          // The named pending reference remains available for reselection.
        }
      }
    }
    void recover()
    return () => { cancelled = true }
  }, [references, documentGeneration, navigationKey, blocked, busy, blockedRef, store, loadGpx])

  useLayoutEffect(() => {
    const node = canvas.current
    if (!node) return
    const pendingRequest = request.current
    const view = readMapView(navigationKey)
    const map = L.map(node, { zoomControl: false, minZoom: 2, maxZoom: 19, zoomSnap: .25, zoomDelta: .25, wheelPxPerZoomLevel: 240, preferCanvas: true, zoomAnimation: false,
      // Double click and Mayús + drag do not zoom (decided 09-12): double click chooses and edits, Mayús adds to the selection.
      doubleClickZoom: false, boxZoom: false })
      .setView([view.latitude, view.longitude], view.zoom)
    mapRef.current = map
    const renderedGpx = new GpxLayers(map)
    gpxLayers.current = renderedGpx
    map.attributionControl.setPrefix(false)
    map.attributionControl.addAttribution(OSM_CREDIT)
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
          snapshotFiles.find(file => file.id === nearest.fileId), nearest.location.displayLongitude)).distanceTo(map.latLngToContainerPoint(event.latlng)) <= 14
        const point = snapped && nearest ? { ...nearest.location.point, gpx: nearest } : coordinate
        setSelected(point)
        publishCoordinate.current?.(point)
        setSelectedGpxId(snapped && nearest ? nearest.fileId : null)
        setSelectedMarkerId(null)
        const formatted = convertCoordinate({ ...point, format: 'DD' }, currentFormat.current)
        if (formatted.ok) setInput(formatted.text)
        else { currentFormat.current = 'DD'; setFormat('DD'); setInput(`${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`) }
      }).catch((failure: unknown) => {
        if (isCurrent()) toast.error(failure instanceof Error ? failure.message : 'No se pudo seleccionar el punto GPX.', { notice: 'gpxPoint', id: noticeId })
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
        if (previous && width !== previous.width && Math.abs(rect.right - previous.right) < 1 && Math.abs(rect.left - previous.left) >= 1)
          map.panBy([previous.width - width, 0], { animate: false })
      })
    })
    observer.observe(node)
    return () => {
      cancelGpxSelection()
      pendingRequest.revision++; pendingRequest.controller?.abort(); pendingRequest.reading = false
      observer.disconnect(); cancelAnimationFrame(frame)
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
      placeMarker({ latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, point.lat)), longitude: point.lng })
      setPlacing(false)
      window.addEventListener('click', swallow, true)
      setTimeout(() => window.removeEventListener('click', swallow, true), 400)
    }
    function swallow(event: MouseEvent) { event.stopPropagation(); event.preventDefault(); window.removeEventListener('click', swallow, true) }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setPlacing(false) } }
    area.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', escape, true)
    return () => { area.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', escape, true) }
  })

  // Leaflet keeps building the attribution from the active layers; it is shown in the bottom bar instead.
  const [attribution, setAttribution] = useState('')
  useEffect(() => {
    const container = mapRef.current?.attributionControl?.getContainer()
    if (!container || !statusSlot) return
    container.hidden = true
    // Leaflet keeps each active source's string; they are merged here so every credit appears once, in order of importance.
    const control = mapRef.current?.attributionControl as unknown as { _attributions?: Record<string, number> } | undefined
    const read = () => setAttribution(composeAttribution(Object.entries(control?._attributions ?? {}).filter(([, count]) => count > 0).map(([text]) => text)))
    read()
    const observer = new MutationObserver(read)
    observer.observe(container, { childList: true, subtree: true, characterData: true })
    return () => { observer.disconnect(); container.hidden = false }
  }, [statusSlot, navigationKey, documentGeneration])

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
    const control = L.control.scale({ maxWidth: Math.round(100 * moduleZoom), metric: formats.units === 'metric', imperial: formats.units === 'imperial' }).addTo(map)
    // Leaflet keeps updating the scale; it is shown under the zoom buttons.
    scaleHost.current?.append(control.getContainer()!)
    return () => { control.remove() }
  }, [formats.units, navigationKey, documentGeneration, moduleZoom])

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
    document.addEventListener('pointerup', release)
    document.addEventListener('pointercancel', release)
    return () => { document.removeEventListener('pointerup', release); document.removeEventListener('pointercancel', release); pointers.clear() }
  }, [blockedRef])

  useEffect(() => {
    if (!fitContentRef) return
    const fit = () => ({ width: 600, height: 400 })
    fitContentRef.current = fit
    return () => { if (fitContentRef.current === fit) fitContentRef.current = null }
  }, [fitContentRef])

  useEffect(() => {
    gpxLayers.current?.sync(files, mapZoom)
  }, [files, mapZoom, navigationKey])

  useEffect(() => {
    const map = mapRef.current
    selectionRevision.current++
    if (!map) return
    // A marker is its own sign: no selection pin on top of it.
    if (!selected || selectedMarkerId || selected.poi) { selection.current?.remove(); selection.current = null; return }
    const positionSelection = () => {
      const gpx = selected.gpx
      const point = L.latLng(gpxDisplayPoint(map, selected, gpx ? currentFiles.current.find(file => file.id === gpx.fileId) : undefined, gpx?.location.displayLongitude))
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

  function fitFiles(ids = files.filter(file => file.visible).map(file => file.id)) {
    if (blockedRef.current) return
    fitGpxFiles(mapRef.current, files.filter(file => ids.includes(file.id)))
  }
  function goToCoordinate() {
    if (blockedRef.current) return
    const parsed = parseCoordinate(input)
    if (!parsed.ok) { setError(parsed.error); return }
    const coordinate = toGeographic(parsed.coordinate)
    if (Math.abs(coordinate.latitude) > MAX_MAP_LATITUDE) { setError('Esta cartografía admite latitudes entre −85,05° y 85,05°.'); return }
    const formatted = convertCoordinate(parsed.coordinate, format)
    setError(null); setInput(formatted.ok ? formatted.text : parsed.normalizedInput); selectCoordinate(coordinate); setSelectedGpxId(null); setSelectedMarkerId(null)
    if (!formatted.ok) setFormat(parsed.coordinate.format)
    mapRef.current?.panTo([coordinate.latitude, coordinate.longitude], { animate: false })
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
    const formatted = convertCoordinate({ ...point, format: 'DD' }, format)
    if (formatted.ok) setInput(formatted.text)
    else { setFormat('DD'); setInput(`${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`) }
    selectCoordinate(point); setSelectedGpxId(null); setSelectedMarkerId(null)
    mapRef.current?.panTo([point.latitude, point.longitude], { animate: false })
    searchInput.current?.focus()
  }
  async function loadFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    const targetId = relinkTarget.current
    relinkTarget.current = null
    event.target.value = ''
    if (!chosen.length) return
    await loadChosenFiles(Promise.resolve(chosen.map(file => ({ file }))), targetId)
  }

  const showColumn = column?.show
  const openGpx = useCallback(() => { if (showColumn) showColumn('gpx'); else setGpxOpen(true) }, [showColumn])
  useEffect(() => {
    const cartography = ([['base', background], ['overlay', overlayMap], ['underlay', underlayMap]] as const)
      .flatMap(([role, id]) => id && tileErrors[role] ? [MAP_BACKGROUNDS[id].name + ': cartografía incompleta o no disponible.'] : [])
    const missing = references.filter(reference => !files.some(file => file.id === reference.id)).map(({ id, name }) => ({ id, name }))
    onNoticesChange(noticeSource, cartography.length || missing.length || importErrors.length ? {
      cartography, missing, errors: importErrors, busy: busy || blocked, onChoose: id => pendingPicker.current(id), onOpenGpx: openGpx,
    } : null)
  }, [tileErrors, background, overlayMap, underlayMap, references, files, importErrors, busy, blocked, openGpx, noticeSource, onNoticesChange])
  useEffect(() => () => onNoticesChange(noticeSource, null), [noticeSource, onNoticesChange])
  const canCopy = parseCoordinate(input).ok
  const activeFile = references.find(file => file.id === selectedGpxId)
  const selectedFile = files.find(file => file.id === activeFile?.id)
  const selectedLocation = selectedFile?.visible && selected?.gpx?.fileId === selectedFile.id ? selected.gpx.location : undefined
  const selectedMetrics = selectedFile ? getGpxMetrics(selectedFile.data) : undefined
  async function copyCoordinate() {
    if (!canCopy || blockedRef.current) return
    const current = ++selectionRevision.current
    const result = await copyText(input.trim())
    if (current !== selectionRevision.current) return
    if (store.getSnapshot().documentGeneration !== documentGeneration) return
    if (!result) { toast.error('No se pudo copiar la coordenada.', { notice: 'mapCopy', id: noticeId }); return }
    toast.success('Copiado.', { notice: 'copied', description: input.trim(), id: noticeId })
  }
  // Right click (or long press): what can be done at that point of the map, or with the marker under it.
  const [mapMenu, setMapMenu] = useState<{ x: number; y: number; items: MapMenuItem[] } | null>(null)
  async function copyPoint(point: GeographicCoordinate) {
    const formatted = convertCoordinate({ ...point, format: 'DD' }, format)
    const text = formatted.ok ? formatted.text : `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`
    if (!(await copyText(text))) { toast.error('No se pudo copiar la coordenada.', { notice: 'mapCopy', id: noticeId }); return }
    toast.success('Copiado.', { notice: 'copied', description: text, id: noticeId })
  }
  function menuItemsAt(client: ClientPoint, target: Element): MapMenuItem[] {
    const map = mapRef.current
    if (!map || blockedRef.current) return []
    const markerId = target.closest<HTMLElement>('.map-marker')?.dataset.markerId
    const marker = markerId ? markers.find(item => item.id === markerId) : undefined
    if (marker) return [
      { key: 'center', label: 'Centrar', run: () => centerMarker(marker) },
      { key: 'remove', label: 'Eliminar', run: () => removeMarker(marker.id) },
    ]
    if (!target.closest('.leaflet-container') || target.closest('.leaflet-control,.map-marker,.map-poi,.map-selection-pin,input,textarea,select,button,a,form')) return []
    const at = map.mouseEventToLatLng(client as MouseEvent), point = { latitude: at.lat, longitude: at.wrap().lng }
    return [
      { key: 'copy', label: 'Copiar coordenadas aquí', run: () => { void copyPoint(point) } },
      { key: 'marker', label: 'Agregar marcador aquí', run: () => placeMarker(point) },
      { key: 'center', label: 'Centrar aquí', run: () => map.panTo(at, { animate: false }) },
    ]
  }
  useLayoutEffect(() => {
    if (!contextItems) return
    contextItems.current = client => { const map = mapRef.current; return map ? menuItemsAt(client, map.getContainer()) : [] }
  })
  function touchStart(event: PointerEvent<HTMLDivElement>) {
    if (!touches.current.size) { cancelledTouch.current = false; suppressSelection.current = false }
    if (event.pointerType !== 'touch') return
    touches.current.add(event.pointerId)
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
  const inColumn = (host: HTMLElement | null | undefined, node: ReactNode) => host ? createPortal(node, host) : node
  return <div ref={moduleRoot} data-slot="map-module" className={`${styles.base} map-module`} data-coordinates-open={coordinatesOpen} aria-busy={busy}
    onPointerDownCapture={event => { lastPointedMap = event.currentTarget }}>
    <MapAttribution html={attribution} slot={statusSlot} disabled={blocked} />
    {srcPanel && createPortal(overlayContent, srcPanel)}
    {overlays.filter(item => item.active).map(source => <ActiveOverlay key={source.id} mapRef={mapRef} source={source} onError={overlayFailure}
      interactive={markersInteractive && !placing} selectedPoint={selected?.poi?.source === source.id ? selected.poi.point.key : null} onSelectPoint={selectPoint} />)}
    <input ref={inputFile} type="file" accept=".gpx,application/gpx+xml" multiple hidden onChange={event => { void loadFiles(event) }} />
    <div className="map-workspace">
      {/* Middle button: always pans the map, with any tool and over pins, notes and drawing layers. */}
      <div ref={mapArea} className="map-area" data-placing={placing}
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
        {/* Floating search bar, shown from the crosshair button beside the zoom controls. */}
        <div className="map-toolbar" hidden={!coordinatesOpen}>
          <form id={coordinatesMenuId} aria-label="Buscar en el mapa" onSubmit={event => { event.preventDefault(); searchMap() }} onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); resetSearch(); setCoordinatesOpen(false); coordinatesTrigger.current?.focus() }
          }}>
            <InputGroup className="map-coordinate-field">
              <Select className="map-coordinate-format" aria-label="Formato de coordenadas del mapa" value={format} disabled={blocked} onValueChange={value => {
                const next = value as CoordinateFormat
                cancelGpxSelection(); selectionRevision.current++; setFormat(next)
                const parsed = parseCoordinate(input)
                if (parsed.ok) {
                  const formatted = convertCoordinate(parsed.coordinate, next)
                  if (formatted.ok) { setInput(formatted.text); setError(null) }
                  else setError(formatted.error)
                }
              }} options={(['DD', 'DMS', 'DMM', 'UTM'] as const).map(value => ({ value, label: value }))} />
              <Input ref={searchInput} className="map-coordinate-input" aria-label="Lugar, dirección o coordenadas" aria-invalid={Boolean(error)} placeholder="Lugar, dirección o coordenadas" value={input} disabled={blocked} spellCheck={false} autoComplete="off"
                onChange={event => { cancelGpxSelection(); resetSearch(); selectionRevision.current++; setInput(event.target.value); setError(null) }} />
              <Button appearance="integrated" type="submit" className="map-coordinate-action" aria-label="Buscar" aria-busy={searchState.status === 'loading'} disabled={blocked || !input.trim() || searchState.status === 'loading'}><Search aria-hidden="true" /></Button>
              <Button appearance="integrated" type="button" className="map-coordinate-action" aria-label="Copiar coordenadas del punto" disabled={blocked || !canCopy} onClick={() => { void copyCoordinate() }}>
                <Copy aria-hidden="true" />
              </Button>
            </InputGroup>
          </form>
        </div>
        {/* Map module only: the plan opens these panels from its own toolbar. */}
        {noticeSource === 'map' && <div className="map-panel-toggles" role="group" aria-label="Paneles del mapa">
          <Button disabled={blocked} aria-label="MapEngine" title="MapEngine" aria-pressed={overlaysOpen} onClick={() => setOverlaysOpen(!overlaysOpen)}><Earth aria-hidden="true" /></Button>
          <Button ref={markersTrigger} aria-label="Marcadores" aria-expanded={markersOpen}
            aria-controls={markersMenuId} aria-pressed={markersOpen} disabled={blocked} onClick={() => setMarkersOpen(open => !open)}><Flag aria-hidden="true" /></Button>
          <Button ref={gpxTrigger} aria-label="GPX" aria-expanded={gpxOpen}
            aria-controls={gpxMenuId} aria-pressed={gpxOpen} disabled={blocked} onClick={() => setGpxOpen(open => !open)}><Route aria-hidden="true" /></Button>
        </div>}
        {coordinatesOpen && searchState.status === 'results' && <div className="map-search-results" aria-label="Búsqueda de lugares" onKeyDown={event => {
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
        <div ref={canvas} className="map-canvas" data-map-surface role="region" aria-label={'Mapa: ' + MAP_BACKGROUNDS[background].name}
          onPointerDownCapture={touchStart}
          onPointerMoveCapture={event => { if (cancelledTouch.current) event.stopPropagation() }}
          onTouchMoveCapture={event => { if (cancelledTouch.current) event.stopPropagation() }} />
        {overlay && <MapSurfaceContext.Provider value={{ mapRef, suppressSelection }}>{overlay}</MapSurfaceContext.Provider>}
        <div className="map-zoom" role="group" aria-label="Controles del mapa">
          <Button ref={coordinatesTrigger} aria-label="Buscador y coordenadas" aria-expanded={coordinatesOpen}
            aria-controls={coordinatesMenuId} aria-pressed={coordinatesOpen} disabled={blocked} onClick={() => { resetSearch(); setCoordinatesOpen(open => !open) }}><Crosshair aria-hidden="true" /></Button>
          <output className="map-zoom-level" title={'Nivel de zoom ' + mapZoom.toLocaleString('es-ES')}>{Math.round(mapZoom)}</output>
          <Button aria-label="Acercar mapa" disabled={blocked} onClick={() => mapRef.current?.zoomIn()}><Plus aria-hidden="true" /></Button>
          <Button aria-label="Alejar mapa" disabled={blocked} onClick={() => mapRef.current?.zoomOut()}><Minus aria-hidden="true" /></Button>
          <div ref={scaleHost} className="map-scale" />
        </div>
      </div>
      <div className="map-sidepanels" hidden={column ? !overlaysOpen : !gpxOpen && !markersOpen && !overlaysOpen}>
      {overlaysOpen && !srcPanel && <aside className={`${styles.panel} map-overlays-menu`} aria-label="MapEngine" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOverlaysOpen(false) }
      }}>
        <div className={styles.panelHeading}>
          <span>MapEngine</span>
          <TitleClose label="Cerrar MapEngine" disabled={blocked} onClose={() => setOverlaysOpen(false)} />
        </div>
        {overlayPanel}
      </aside>}
      {gpxOpen && inColumn(column?.gpx, <><aside id={gpxMenuId} className={`${styles.panel} ${styles.gpxPanel} map-gpx-menu`} aria-labelledby={`${gpxMenuId}-title`} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeGpx() }
      }}>
        <div className={`${styles.panelHeading} map-gpx-heading`}>
          <span id={`${gpxMenuId}-title`}>GPX</span>
          {busy && <Button className={styles.panelTool} aria-label="Cancelar importación GPX" disabled={blocked} onClick={cancelImport}><X aria-hidden="true" /></Button>}
          <TitleClose label="Cerrar GPX" disabled={blocked} onClose={closeGpx} />
        </div>
        <div className={`${styles.panelActions} map-file-actions`} role="group" aria-label={activeFile ? 'Controles de ' + activeFile.name : 'Controles GPX'}>
          <Button className={styles.panelTool} aria-label="Abrir GPX" title="Abrir GPX" disabled={blocked || busy} onClick={() => chooseFiles()}><RouteArrowRight aria-hidden="true" /></Button>
          <Button className={styles.panelTool} aria-label={activeFile ? (activeFile.visible ? 'Ocultar ' : 'Mostrar ') + activeFile.name : 'Ocultar GPX'}
            aria-pressed={Boolean(activeFile?.visible)} disabled={blocked || busy || !activeFile}
            onClick={() => { if (activeFile) changeReferences(files => files.map(item => item.id === activeFile.id ? { ...item, visible: !item.visible } : item)) }}>
            {activeFile?.visible === false ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
          <span className={`${styles.colorControl} map-color-control`}>
            <Button className={styles.panelTool} aria-label={activeFile ? 'Elegir color de ' + activeFile.name : 'Color GPX'} disabled={blocked || busy || !activeFile}
              onClick={() => gpxColorInput.current?.click()}><Palette aria-hidden="true" /></Button>
            {activeFile && <input key={activeFile.id} ref={gpxColorInput} type="color" aria-label={'Color de ' + activeFile.name}
              value={activeFile.color ?? gpxColor(0)} disabled={blocked || busy} tabIndex={-1}
              onChange={event => changeReferences(files => files.map(item => item.id === activeFile.id ? { ...item, color: event.target.value.toUpperCase() } : item))} />}
          </span>
          <Popover key={activeFile?.id ?? 'no-selection'}>
            <PopoverTrigger asChild><Button variant="icon" className={styles.panelTool} aria-label={activeFile ? 'PK de ' + activeFile.name : 'Separación PK'} aria-pressed={Boolean(activeFile?.kilometers)}
              disabled={blocked || busy || !activeFile || (selectedFile !== undefined && !selectedFile.data.lines.length)}>PK</Button></PopoverTrigger>
            {activeFile && <PopoverContent className={`${styles.pkPopover} map-pk-popover`} side="bottom" align="start" aria-label={'Puntos kilométricos de ' + activeFile.name}>
              <div className="map-pk-heading">
                <span>Separación PK</span><output>{(activeFile.kilometerInterval ?? 1).toLocaleString('es-ES')} km</output>
                <Button className={`${styles.panelTool} map-pk-visibility`} aria-label={(activeFile.kilometers ? 'Ocultar PK de ' : 'Mostrar PK de ') + activeFile.name}
                  aria-pressed={Boolean(activeFile.kilometers)} disabled={blocked || busy} onClick={() => changeReferences(files => files.map(item => item.id === activeFile.id ? { ...item, kilometers: !item.kilometers } : item))}>
                  {activeFile.kilometers ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                </Button>
              </div>
              <Slider label={'Separación PK de ' + activeFile.name} value={PK_INTERVALS.indexOf(activeFile.kilometerInterval ?? 1)} valueText={(activeFile.kilometerInterval ?? 1).toLocaleString('es-ES') + ' km'}
                min={0} max={PK_INTERVALS.length - 1} step={1} disabled={blocked || busy}
                onValueChange={index => { if (!blockedRef.current) changeReferences(files => files.map(item => item.id === activeFile.id ? { ...item, kilometerInterval: PK_INTERVALS[index]!, kilometers: true } : item)) }} />
              <div className="map-pk-steps" aria-hidden="true">{PK_INTERVALS.map(value => <span key={value}>{value.toLocaleString('es-ES')}</span>)}</div>
            </PopoverContent>}
          </Popover>
          <Button className={styles.panelTool} aria-label={activeFile ? 'Centrar ' + activeFile.name : 'Centrar GPX'} disabled={blocked || !activeFile?.visible || !selectedFile}
            onClick={() => { if (activeFile) fitFiles([activeFile.id]) }}><Focus aria-hidden="true" /></Button>
          <Button className={styles.panelTool} aria-label={activeFile ? 'Retirar ' + activeFile.name : 'Retirar GPX'} disabled={blocked || busy || !activeFile} onClick={() => {
            if (activeFile && mutateMap(map => ({ ...map, gpx: map.gpx.filter(item => item.id !== activeFile.id) }))) {
              onFilesChange(files.filter(item => item.id !== activeFile.id))
              setSelectedGpxId(null)
              if (selected?.gpx?.fileId === activeFile.id) setSelected(null)
            }
          }}><Trash aria-hidden="true" /></Button>
        </div>
        {!references.length && <p className="map-notice">No hay archivos GPX.</p>}
        <ul className="map-files" aria-label="Archivos GPX del mapa">
          {references.map(file => {
            const loaded = files.some(item => item.id === file.id)
            return <li key={file.id}>
              <Button className="map-file-name" data-visible={file.visible && loaded}
                aria-label={file.name + (loaded ? '' : ' · Pendiente')} aria-pressed={file.id === activeFile?.id} disabled={blocked || busy} onClick={() => selectGpx(file.id)}>
                {Array.from(file.name).slice(0, 20).join('')}{Array.from(file.name).length > 20 && '…'}
                {!loaded && ' · Pendiente'}
              </Button>
              {!loaded && <Button className={`${styles.panelTool} map-file-relink`} aria-label={'Seleccionar GPX ' + file.name}
                disabled={blocked || busy} onClick={() => chooseFiles(file.id)}><FolderOpen aria-hidden="true" /></Button>}
            </li>
          })}
        </ul>
      </aside>
      {selectedFile && selectedFile.data.lines.length > 0 && <div ref={setProfileControls} className="map-profile-controls" />}</>)}
      {inColumn(column?.markers, <MapMarkers mapRef={mapRef} navigationKey={navigationKey} markers={markers} blocked={blocked} blockedRef={blockedRef} suppressSelection={suppressSelection}
        menuId={markersMenuId} open={markersOpen} selectedId={selectedMarkerId} interactive={markersInteractive} placing={placing} onPlace={() => setPlacing(value => !value)} onClose={closeMarkers}
        onEdit={editMarker} onRemove={removeMarker} onSelect={selectMarker} onCenter={centerMarker} />)}
      </div>
    </div>
    {/* A plain map point has nothing to show here: the terrain elevation lookup is left for routes. */}
    {(selected?.poi || selectedLocation || (selectedFile && selectedMetrics)) && <div className="map-track-info" aria-label={selectedLocation ? 'Información del punto GPX' : selected?.poi ? 'Información del punto de interés' : 'Información del GPX'}>
      <dl>
        {selected?.poi && <MapPointInfo key={selected.poi.point.key} source={selected.poi.source} point={selected.poi.point} />}
        {selectedLocation?.distanceMeters !== undefined && selectedMetrics && <>
          <div><dt>{formats.units === 'metric' ? 'PK' : 'Distancia'}</dt><dd>{distanceText(selectedLocation.distanceMeters)}</dd></div>
          <div><dt>Restan</dt><dd>{distanceText(Math.max(0, selectedMetrics.totalMeters - selectedLocation.distanceMeters))}</dd></div>
        </>}
        {selectedMetrics && <div><dt>Total</dt><dd>{distanceText(selectedMetrics.totalMeters)}</dd></div>}
        {selectedLocation?.point.elevation !== undefined && <div><dt>Altitud GPX</dt><dd>{formatElevation(selectedLocation.point.elevation, formats.units)}</dd></div>}
        {selectedLocation?.point.name && <div><dt>Punto</dt><dd>{selectedLocation.point.name}</dd></div>}
        {selectedLocation?.point.time && <div><dt>Hora GPX</dt><dd><time dateTime={selectedLocation.point.time}>{formatInstant(selectedLocation.point.time, formats)}</time></dd></div>}
      </dl>
    </div>}
    {selectedFile && selectedFile.data.lines.length > 0 && <GpxElevationProfile key={selectedFile.id} file={selectedFile} disabled={blocked} controlsHost={profileControls}
      selected={selected?.gpx?.fileId === selectedFile.id ? selected.gpx.location : undefined}
      onSelect={sample => selectProfilePoint(selectedFile.id, sample)} />}
  </div>
}
