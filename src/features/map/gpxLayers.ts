import L from 'leaflet'
import type { AssetId } from '../../domain/document/types'
import { ICON_CATALOG } from '../elements/iconCatalog'
import type { GpxWaypointView, LoadedGpx } from './gpx'
import { iterateKilometerMarks } from './gpxMetrics'
import { DEFAULT_WAYPOINT_ICON } from './gpxWaypoints'
import { longitudeShift, unwrapLongitude } from './longitudeGeometry'

// One task queue for every file and both Mapa/Plano. Each step builds at most
// 256 vertices or 16 dots. No job owns a long loop over the full GPX.
const jobs = new Set<Generator<void>>()
let timer: ReturnType<typeof setTimeout> | undefined
function schedule() {
  if (timer !== undefined || !jobs.size) return
  timer = setTimeout(() => {
    timer = undefined
    const deadline = performance.now() + 4
    do {
      const job = jobs.values().next().value
      if (!job) break
      jobs.delete(job)
      if (!job.next().done) jobs.add(job)
    } while (performance.now() < deadline && jobs.size)
    schedule()
  }, 0)
}
function enqueue(job: Generator<void>) { jobs.add(job); schedule(); return () => { jobs.delete(job); job.return(undefined); if (!jobs.size && timer !== undefined) { clearTimeout(timer); timer = undefined } } }

const MAX_WAYPOINT_ICONS = 300, WAYPOINT_LABEL_CHARACTERS = 300
export const WAYPOINT_ICON_SIZE = 30
/** El icono del pin, centrado en su punto. */
export function waypointDivIcon(icon: AssetId = DEFAULT_WAYPOINT_ICON, className = '') {
  const image = document.createElement('img')
  image.src = ICON_CATALOG[icon].path; image.alt = ''; image.draggable = false
  return L.divIcon({ className: ('map-waypoint ' + className).trim(), html: image, iconSize: [WAYPOINT_ICON_SIZE, WAYPOINT_ICON_SIZE], tooltipAnchor: [WAYPOINT_ICON_SIZE / 2, 0] })
}
/** Nombre y descripción, siempre como texto plano (vienen del archivo). */
function waypointLabel({ name, text }: GpxWaypointView) {
  if (!name && !text) return null
  const label = document.createElement('span')
  if (name) { const title = document.createElement('strong'); title.textContent = name; label.append(title) }
  if (text) { const body = document.createElement('span'); body.textContent = text.length > WAYPOINT_LABEL_CHARACTERS ? text.slice(0, WAYPOINT_LABEL_CHARACTERS) + '…' : text; label.append(body) }
  return label
}

interface LayerTask { key: string; data: LoadedGpx['data']; group: L.LayerGroup; cancel: () => void; shift: number }
export class GpxLayers {
  private geometry = new Map<string, LayerTask>()
  private kilometers = new Map<string, LayerTask>()
  constructor(private map: L.Map) {}
  private remove(entries: Map<string, LayerTask>, id: string) {
    const task = entries.get(id)
    if (!task) return
    task.cancel(); task.group.remove(); task.group.clearLayers()
    entries.delete(id)
  }
  sync(files: readonly LoadedGpx[], zoom: number) {
    const visible = files.filter(file => file.visible)
    const labeled = visible.filter(file => file.kilometers)
    const labelBudget = Math.floor(1000 / Math.max(1, labeled.length))
    for (const id of this.geometry.keys()) if (!visible.some(file => file.id === id)) this.remove(this.geometry, id)
    for (const id of this.kilometers.keys()) if (!labeled.some(file => file.id === id)) this.remove(this.kilometers, id)
    for (const file of visible) {
      const bounds = file.data.bounds
      const shift = bounds ? longitudeShift(bounds[0][1], bounds[1][1], this.map.getCenter().lng) : 0
      const key = `${file.color}/${file.width ?? 3}/${file.opacity ?? 1}/${shift}`
      const previous = this.geometry.get(file.id)
      if (!previous || previous.key !== key || previous.data !== file.data) {
        this.remove(this.geometry, file.id)
        const task: LayerTask = { key, data: file.data, group: L.layerGroup().addTo(this.map), cancel: () => {}, shift }
        this.geometry.set(file.id, task)
        task.cancel = enqueue(this.drawGeometry(task, file))
      }
      if (file.kilometers) {
        const key = `${file.color}/${file.kilometerInterval}/${zoom}/${labelBudget}/${shift}`
        const previous = this.kilometers.get(file.id)
        if (!previous || previous.key !== key || previous.data !== file.data) {
          this.remove(this.kilometers, file.id)
          const task: LayerTask = { key, data: file.data, group: L.layerGroup().addTo(this.map), cancel: () => {}, shift }
          this.kilometers.set(file.id, task)
          task.cancel = enqueue(this.drawKilometers(task, file, zoom, labelBudget))
        }
      }
    }
  }
  private *drawGeometry(task: LayerTask, file: LoadedGpx): Generator<void> {
    const color = file.color, weight = file.width ?? 3, opacity = file.opacity ?? 1
    let dots = 0, offset = 0
    for (const line of file.data.lines) {
      let previous = line[0]?.longitude ?? 0
      if (line.length === 1) {
        const point = line[0]!
        task.group.addLayer(L.circleMarker([point.latitude, (file.data.displayLongitudes?.[offset] ?? point.longitude) + task.shift], { radius: 4, color, opacity, interactive: false }))
        if (++dots % 16 === 0) yield
      } else for (let start = 0; start < line.length - 1; start += 255) {
        const points: L.LatLngTuple[] = []
        for (let i = start; i < Math.min(start + 256, line.length); i++) {
          previous = file.data.displayLongitudes?.[offset + i] ?? unwrapLongitude(line[i]!.longitude, previous)
          points.push([line[i]!.latitude, previous + task.shift])
        }
        // Neighboring chunks share their boundary point; distinct GPX segments
        // never connect. This affects only the visual layer, never calculations.
        task.group.addLayer(L.polyline(points, { color, weight, opacity, interactive: false }))
        yield
      }
      offset += line.length
    }
    // Each icon is an element of the page; with very many waypoints they stay as dots.
    const icons = file.data.waypoints.length <= MAX_WAYPOINT_ICONS
    for (const point of file.data.waypoints) {
      const at: L.LatLngTuple = [point.latitude, (file.data.displayLongitudes?.[offset++] ?? point.longitude) + task.shift]
      const marker = icons ? L.marker(at, { icon: waypointDivIcon(point.icon), opacity, keyboard: false, zIndexOffset: 100 })
        : L.circleMarker(at, { radius: 5, color, weight: 2, opacity, fillColor: color, fillOpacity: opacity })
      const label = waypointLabel(point)
      if (label) marker.bindTooltip(label, { className: 'map-waypoint-label' })
      task.group.addLayer(marker)
      if (++dots % 16 === 0) yield
    }
  }
  private *drawKilometers(task: LayerTask, file: LoadedGpx, zoom: number, budget: number): Generator<void> {
    for (const mark of iterateKilometerMarks(file.data, Math.max(file.kilometerInterval ?? 1, 2 ** (13 - zoom)), budget)) {
      if (mark) {
        const label = document.createElement('span')
        label.textContent = mark.kilometer.toLocaleString('es-ES'); label.style.borderColor = file.color
        label.title = 'PK ' + mark.kilometer.toLocaleString('es-ES')
        task.group.addLayer(L.marker([mark.point.latitude, (mark.displayLongitude ?? mark.point.longitude) + task.shift], {
          icon: L.divIcon({ className: 'map-kilometer', html: label, iconSize: [30, 20], iconAnchor: [15, 10] }),
          interactive: false, keyboard: false, zIndexOffset: 200,
        }))
      }
      yield
    }
  }
  dispose() {
    for (const id of this.geometry.keys()) this.remove(this.geometry, id)
    for (const id of this.kilometers.keys()) this.remove(this.kilometers, id)
  }
}
