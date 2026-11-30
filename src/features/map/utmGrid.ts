import * as L from 'leaflet'
import proj4 from 'proj4'
import { UTM_BANDS } from '../coordinates/coordinateTypes'

// Grid spacing in metres, from the closest to the widest.
const STEPS = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]
const SAMPLES = 16
const MIN_ZOOM = 6

/** ETRS89/WGS84 UTM grid for the zone under the map centre, with values on the top and left edges. */
export class UtmGrid extends L.Layer {
  private group = L.layerGroup()
  private renderer?: L.Renderer
  private pane?: HTMLElement
  private opacity = 1

  onAdd(map: L.Map) {
    const name = 'utm-grid'
    this.pane = map.getPane(name) ?? map.createPane(name)
    this.pane.style.zIndex = '360'
    this.pane.style.pointerEvents = 'none'
    this.pane.style.opacity = String(this.opacity)
    this.renderer = L.svg({ pane: name })
    this.group.addTo(map)
    map.on('moveend zoomend resize', this.draw, this)
    this.draw()
    return this
  }

  onRemove(map: L.Map) {
    map.off('moveend zoomend resize', this.draw, this)
    this.group.clearLayers()
    this.group.remove()
    this.renderer?.remove()
    return this
  }

  setOpacity(opacity: number) {
    this.opacity = opacity
    if (this.pane) this.pane.style.opacity = String(opacity)
    return this
  }

  private draw() {
    const map = this._map
    this.group.clearLayers()
    if (!map || map.getZoom() < MIN_ZOOM) return
    const center = map.getCenter().wrap()
    const zone = Math.min(60, Math.max(1, Math.floor((center.lng + 180) / 6) + 1))
    const south = center.lat < 0
    const utm = `+proj=utm +zone=${zone}${south ? ' +south' : ''} +ellps=GRS80 +units=m +no_defs`
    const toUtm = (point: L.LatLng) => proj4('EPSG:4326', utm, [point.lng, point.lat]) as [number, number]
    const toLatLng = (east: number, north: number) => { const [lng, lat] = proj4(utm, 'EPSG:4326', [east, north]); return L.latLng(lat!, lng!) }
    const size = map.getSize()
    const corners = [[0, 0], [size.x, 0], [0, size.y], [size.x, size.y], [size.x / 2, 0], [size.x / 2, size.y], [0, size.y / 2], [size.x, size.y / 2]]
      .map(([x, y]) => toUtm(map.containerPointToLatLng([x!, y!])))
    const minE = Math.min(...corners.map(c => c[0])), maxE = Math.max(...corners.map(c => c[0]))
    const minN = Math.min(...corners.map(c => c[1])), maxN = Math.max(...corners.map(c => c[1]))
    const step = STEPS.find(s => (maxE - minE) / s <= 8) ?? STEPS.at(-1)!
    const band = UTM_BANDS[Math.min(UTM_BANDS.length - 1, Math.max(0, Math.floor((center.lat + 80) / 8)))]
    const label = (value: number) => step >= 1000 ? `${value / 1000} km` : `${value} m`
    const line = (points: L.LatLng[]) => {
      // 1 px black line with 1 px white dashes on top: alternating segments read on any map.
      for (const className of ['map-grid-halo', 'map-grid-line'])
        L.polyline(points, { renderer: this.renderer, interactive: false, className, weight: 1,
          dashArray: className === 'map-grid-line' ? '6 6' : undefined }).addTo(this.group)
    }
    const tag = (point: L.Point, text: string, edge: 'top' | 'left') => L.marker(map.containerPointToLatLng(point), {
      pane: 'utm-grid', interactive: false, keyboard: false,
      icon: L.divIcon({ className: `map-grid-label map-grid-label-${edge}`, html: text, iconSize: [0, 0] }),
    }).addTo(this.group)
    // Where a sampled line crosses a screen edge, by linear interpolation between samples.
    const crossing = (points: L.Point[], axis: 'x' | 'y') => {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!, b = points[i]!
        if ((a[axis] <= 0) !== (b[axis] <= 0)) { const t = a[axis] / (a[axis] - b[axis]); return L.point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) }
      }
      return null
    }
    let first = true
    for (let east = Math.ceil(minE / step) * step; east <= maxE; east += step) {
      const points = Array.from({ length: SAMPLES + 1 }, (_, i) => toLatLng(east, minN + (maxN - minN) * i / SAMPLES))
      line(points)
      const at = crossing(points.map(p => map.latLngToContainerPoint(p)), 'y')
      if (at && at.x > 24 && at.x < size.x - 24) { tag(L.point(at.x, 0), (first ? `${zone}${band} ` : '') + label(east), 'top'); first = false }
    }
    for (let north = Math.ceil(minN / step) * step; north <= maxN; north += step) {
      const points = Array.from({ length: SAMPLES + 1 }, (_, i) => toLatLng(minE + (maxE - minE) * i / SAMPLES, north))
      line(points)
      const at = crossing(points.map(p => map.latLngToContainerPoint(p)), 'x')
      if (at && at.y > 16 && at.y < size.y - 16) tag(L.point(0, at.y), label(north), 'left')
    }
  }
}
