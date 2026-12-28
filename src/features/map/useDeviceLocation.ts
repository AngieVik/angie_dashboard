import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import * as L from 'leaflet'
import { notify, toast } from '@/components/ui/sonner'
import { formatDistance, formatElevation } from '@/platform/formatting'
import { readLocationPermission, watchDeviceLocation, type DeviceFix } from '@/platform/deviceLocation'
import type { FormatPreferences } from '../settings/formatPreferences'
import type { MapPreferences } from '../settings/mapPreferences'
import { createFollowPause } from './followPause'
import { coordinateNearLongitude } from './longitudeGeometry'

/** Con un margen mayor (en metros), la posición no se dibuja como un punto exacto. */
const PRECISE = 100
/** Acercamiento máximo al centrar por primera vez. */
const FIRST_ZOOM = 16
/** Espera a la primera posición antes de avisar. */
const SIGNAL_WAIT = 20000
/** Radio en px por debajo del cual el círculo no se ve y hace falta la marca. */
const TINY_CIRCLE = 12
const AREA_PANE = 'mapLocationArea', DOT_PANE = 'mapLocationDot'

const errorText = (meters: number, units: FormatPreferences['units']) => '± ' + (meters < 1000 ? formatElevation(Math.round(meters), units) : formatDistance(meters, units, 1))

/**
 * Ubicación del dispositivo en el mapa (Angie, 28-12: solo verla, sin grabar). Nada de esto se guarda en el UIBoard. Al encontrarla
 * centra el mapa una vez; después solo lo mueve el Autocentrado de Configuración › Mapa.
 */
export function useDeviceLocation({ mapRef, areaRef, mapKey, zoom, active, onStop, preferences, units, blockedRef, ownMove, noticeId }: {
  mapRef: RefObject<L.Map | null>; areaRef: RefObject<HTMLElement | null>
  /** Cambia cuando el mapa se vuelve a crear. */
  mapKey: string
  zoom: number; active: boolean; onStop: () => void
  preferences: MapPreferences; units: FormatPreferences['units']
  blockedRef: RefObject<boolean>
  /** `true` mientras la app mueve el mapa por su cuenta: no cuenta como moverlo a mano. */
  ownMove: RefObject<boolean>
  noticeId: string
}) {
  const [fix, setFix] = useState<DeviceFix | null>(null), [stale, setStale] = useState(false)
  const latest = useRef(fix), stop = useRef(onStop), centered = useRef(false), held = useRef(false)
  const [pause] = useState(createFollowPause)
  useEffect(() => { stop.current = onStop })
  const { on, mode, seconds } = preferences.follow, visible = preferences.accuracy.visible

  useEffect(() => {
    if (!active) return
    let found = false, warned = false, ended = false
    const noSignal = () => { if (!warned) { warned = true; notify('locationNoSignal', {}, { id: noticeId }) } }
    // Con la pregunta del permiso abierta no falta señal: falta la respuesta.
    const timer = setTimeout(() => { void readLocationPermission().then(permission => { if (!ended && !found && permission === 'granted') noSignal() }) }, SIGNAL_WAIT)
    const end = watchDeviceLocation(next => {
      if (!found) toast.dismiss(noticeId)
      found = true
      setFix(next); setStale(false)
    }, problem => {
      if (problem === 'signal') { if (found) setStale(true); else noSignal(); return }
      notify(problem === 'denied' ? 'locationDenied' : 'locationUnsupported', {}, { id: noticeId })
      stop.current()
    })
    return () => { ended = true; clearTimeout(timer); end(); setFix(null); setStale(false) }
  }, [active, noticeId])

  // Moverlo a mano deja en pausa el autocentrado normal hasta que el dispositivo se mueve; con segundos, vuelve en el siguiente intervalo.
  useEffect(() => {
    const map = mapRef.current, area = areaRef.current
    if (!active || !map || !area) return
    let start: number | null = null
    const down = () => { held.current = true }, up = () => { held.current = false }
    const moved = () => { pause.start(latest.current) }
    const begin = () => { if (!ownMove.current) start = map.getZoom() }
    const end = () => {
      if (start === null) return
      const place = latest.current
      if (map.getZoom() === start || place && !map.getBounds().contains(coordinateNearLongitude(place, map.getCenter().lng))) moved()
      start = null
    }
    area.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true)
    map.on('dragstart', moved); map.on('movestart', begin); map.on('moveend', end)
    return () => {
      held.current = false
      area.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true)
      map.off('dragstart', moved); map.off('movestart', begin); map.off('moveend', end)
    }
  }, [active, mapKey, mapRef, areaRef, ownMove, pause])
  useEffect(() => { pause.end() }, [active, on, mode, pause])

  useEffect(() => {
    latest.current = fix
    const map = mapRef.current
    if (!fix) { centered.current = false; return }
    if (!map) return
    const first = !centered.current, paused = pause.holds(fix)
    if (!first && (!on || mode !== 'each' || paused || held.current || blockedRef.current)) return
    centerOn(map, fix, first, ownMove)
    centered.current = true
  }, [fix, on, mode, mapRef, blockedRef, ownMove, pause])
  useEffect(() => {
    if (!active || !on || mode !== 'interval') return
    const timer = setInterval(() => {
      if (mapRef.current && latest.current && !held.current && !blockedRef.current) centerOn(mapRef.current, latest.current, false, ownMove)
    }, seconds * 1000)
    return () => clearInterval(timer)
  }, [active, on, mode, seconds, mapRef, blockedRef, ownMove])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !fix) return
    // Encima de los dibujos y los pines del Plano, sin quitarles los clics.
    for (const [name, order] of [[AREA_PANE, '610'], [DOT_PANE, '665']] as const) if (!map.getPane(name)) {
      const pane = map.createPane(name)
      pane.style.zIndex = order; pane.style.pointerEvents = 'none'
    }
    const at = coordinateNearLongitude(fix, map.getCenter().lng), layers: L.Layer[] = []
    const precise = fix.accuracy <= PRECISE
    let radius = 0
    if (visible) {
      const renderer = L.svg({ pane: AREA_PANE }), circle = L.circle(at, { radius: fix.accuracy, renderer, pane: AREA_PANE, interactive: false, weight: 1, className: 'map-location-area' })
      layers.push(renderer.addTo(map), circle.addTo(map))
      radius = map.latLngToLayerPoint(at).distanceTo(map.latLngToLayerPoint([circle.getBounds().getNorth(), at[1]]))
      if (stale) circle.getElement()?.setAttribute('data-stale', '')
    }
    // Con mucho margen, solo el círculo; si no se ve (oculto o muy alejado), una marca hueca.
    const mark = precise ? '<i></i>' : radius < TINY_CIRCLE ? '<i data-rough></i>' : ''
    const label = document.createElement('span')
    label.textContent = visible ? errorText(fix.accuracy, units) : ''
    layers.push(L.marker(at, { pane: DOT_PANE, interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'map-location' + (stale ? ' is-stale' : ''), html: mark + (visible ? label.outerHTML : ''), iconSize: [0, 0] }) }).addTo(map))
    return () => { for (const layer of layers.reverse()) layer.remove() }
  }, [fix, stale, visible, units, zoom, mapKey, mapRef])
}

/** La primera vez acerca lo justo para ver el sitio (o aleja, si el margen no cabe en la vista); después conserva el zoom. */
function centerOn(map: L.Map, fix: DeviceFix, first: boolean, ownMove: RefObject<boolean>) {
  const at = coordinateNearLongitude(fix, map.getCenter().lng)
  let zoom = map.getZoom()
  if (first) {
    const fits = Math.min(FIRST_ZOOM, map.getBoundsZoom(L.latLng(at).toBounds(Math.max(fix.accuracy, 1) * 2)))
    zoom = fix.accuracy > PRECISE ? fits : Math.max(zoom, fits)
  }
  ownMove.current = true
  try { if (zoom === map.getZoom()) map.panTo(at, { animate: false }); else map.setView(at, zoom, { animate: false }) }
  finally { ownMove.current = false }
}
