import * as L from 'leaflet'
import { withTimeout } from './terrainElevation'

/** A point of interest drawn as an icon: AEDs and hospitals. `tags` are the OpenStreetMap tags it came with. */
export interface MapPoint { key: string; latitude: number; longitude: number; osmId?: string; tags: Record<string, string> }
/** `fresh`: a saved copy younger than this (ms) is used without asking the service again. */
interface PointSource { request: (signal: AbortSignal) => Promise<Response>; parse: (data: unknown) => MapPoint[]; icon: L.Icon | L.DivIcon; fresh: number; label: string }
const DAY = 24 * 60 * 60 * 1000

const CACHE = 'map-points'
/** Espera al servicio: corta si hay una copia anterior que enseñar; sin ella, lo que el propio Overpass puede tardar. */
const WAIT_MS = { copy: 15_000, noCopy: 95_000 }
const OVERPASS = 'https://overpass-api.de/api/interpreter'
const HOSPITALS_QUERY = '[out:json][timeout:90];area["ISO3166-1"="ES"][admin_level=2]->.es;nwr["amenity"="hospital"](area.es);out center tags;'

type Feature = { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> | null }
type Element = { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }
// Keeps the text values only, from nested `tags` when the feature has them.
function stringTags(source: unknown): Record<string, string> {
  const object = source && typeof source === 'object' ? source as Record<string, unknown> : {}
  const nested = object.tags && typeof object.tags === 'object' ? object.tags as Record<string, unknown> : object
  return Object.fromEntries(Object.entries(nested).flatMap(([key, value]) =>
    typeof value === 'string' && value.trim() ? [[key, value.trim()]] : typeof value === 'number' ? [[key, String(value)]] : []))
}
const osmNode = (value: unknown) => { const match = /(\d+)$/.exec(String(value ?? '')); return match ? match[1] : undefined }

const SOURCES: Record<string, PointSource> = {
  // OpenAEDMap publishes every AED of a country as GeoJSON (OpenStreetMap data, ODbL).
  aed: {
    request: signal => fetch('https://openaedmap.org/api/v1/countries/ES.geojson', { signal }),
    parse: data => ((data as { features?: (Feature & { id?: unknown })[] }).features ?? []).flatMap((feature, index) => {
      const [longitude, latitude] = Array.isArray(feature.geometry?.coordinates) ? feature.geometry.coordinates as number[] : []
      if (feature.geometry?.type !== 'Point' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
      const properties = feature.properties ?? {}
      const osmId = osmNode(feature.id ?? properties.node_id ?? properties.osm_id ?? properties.id ?? properties['@id'])
      return [{ key: 'aed-' + (osmId ?? index), latitude: latitude!, longitude: longitude!, osmId, tags: stringTags(properties) }]
    }),
    fresh: DAY,
    label: 'DEA',
    icon: L.icon({ iconUrl: '/assets/pins/elementos/icon_dae.svg', iconSize: [22, 25], iconAnchor: [11, 12], className: 'map-poi map-poi-aed' }),
  },
  // Hospitals in Spain from OpenStreetMap through Overpass (ODbL).
  hospitals: {
    request: signal => fetch(OVERPASS, { method: 'POST', signal, body: new URLSearchParams({ data: HOSPITALS_QUERY }) }),
    parse: data => ((data as { elements?: (Element & { type?: string; id?: number })[] }).elements ?? []).flatMap((item, index) => {
      const latitude = item.lat ?? item.center?.lat, longitude = item.lon ?? item.center?.lon
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
      return [{ key: `hospital-${item.type ?? ''}${item.id ?? index}`, latitude: latitude!, longitude: longitude!, tags: stringTags(item) }]
    }),
    fresh: 7 * DAY,
    label: 'Hospital',
    icon: L.divIcon({ html: 'H', iconSize: [18, 18], iconAnchor: [9, 9], className: 'map-poi map-poi-hospital' }),
  },
}

/** A recent saved copy first; then the live service; when that fails, the last copy that was downloaded. */
async function loadPoints(id: string): Promise<{ points: MapPoint[]; backup: boolean }> {
  const source = SOURCES[id]!
  const key = new Request(`https://map-points.invalid/${id}`)
  let copy = false
  try {
    const saved = await (await caches.open(CACHE)).match(key)
    copy = saved !== undefined
    const age = Date.now() - Number(saved?.headers.get('X-Saved') ?? 0)
    if (saved && age >= 0 && age < source.fresh) return { points: source.parse(await saved.json()), backup: false }
  } catch { /* no saved copy: ask the service */ }
  try {
    const body = await withTimeout(new AbortController().signal, copy ? WAIT_MS.copy : WAIT_MS.noCopy, async signal => {
      const response = await source.request(signal)
      if (!response.ok) throw new Error(String(response.status))
      return response.text()
    })
    const points = source.parse(JSON.parse(body))
    try { await (await caches.open(CACHE)).put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'X-Saved': String(Date.now()) } })) } catch { /* no storage: live data only */ }
    return { points, backup: false }
  } catch (error) {
    let saved: Response | undefined
    try { saved = await (await caches.open(CACHE)).match(key) } catch { saved = undefined }
    if (!saved) throw error
    return { points: source.parse(await saved.json()), backup: true }
  }
}

/** Icons only for the points in view, so a whole country stays light. A click fires `pointselect` with the point. */
export class PointsLayer extends L.Layer {
  private group = L.layerGroup()
  private points: MapPoint[] = []
  private opacity = 1
  private alive = false
  private interactive = false
  private selected: string | null = null

  constructor(private id: string, private minZoom: number, private paneName: string) { super() }

  onAdd(map: L.Map) {
    this.alive = true
    this.group.addTo(map)
    map.on('moveend zoomend', this.draw, this)
    loadPoints(this.id).then(({ points, backup }) => {
      if (!this.alive) return
      this.points = points
      if (backup) this.fire('pointsbackup')
      this.draw()
    }, () => { if (this.alive) this.fire('pointserror') })
    return this
  }

  onRemove(map: L.Map) {
    this.alive = false
    map.off('moveend zoomend', this.draw, this)
    this.group.clearLayers()
    this.group.remove()
    return this
  }

  setOpacity(opacity: number) {
    this.opacity = opacity
    this.group.eachLayer(layer => (layer as L.Marker).setOpacity(opacity))
    return this
  }

  setInteractive(interactive: boolean) {
    if (interactive === this.interactive) return this
    this.interactive = interactive
    this.draw()
    return this
  }

  setSelected(key: string | null) {
    if (key === this.selected) return this
    this.selected = key
    this.draw()
    return this
  }

  private draw() {
    const map = this._map
    this.group.clearLayers()
    if (!map || map.getZoom() < this.minZoom) return
    const bounds = map.getBounds().pad(0.1), { icon, label } = SOURCES[this.id]!
    for (const point of this.points) {
      if (!bounds.contains([point.latitude, point.longitude])) continue
      const marker = L.marker([point.latitude, point.longitude], { icon, pane: this.paneName, interactive: this.interactive, keyboard: false, opacity: this.opacity, alt: label, title: this.interactive ? label : '',
        zIndexOffset: point.key === this.selected ? 1000 : 0 }).addTo(this.group)
      if (point.key === this.selected) marker.getElement()?.setAttribute('data-selected', 'true')
      if (this.interactive) marker.on('click', () => this.fire('pointselect', { point, source: this.id }))
    }
  }
}
