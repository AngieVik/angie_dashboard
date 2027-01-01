import type { GpxData } from './gpx'
import { unwrapLongitude } from './longitudeGeometry'

/**
 * El punto del track que se elegiría con un clic (Angie, 1-1), buscado en cada movimiento del ratón. Trabaja en píxeles del mapa a
 * zoom 0 (Mercator, como Leaflet), calculados una sola vez por track: un clic pregunta al worker, pero mover el ratón no puede esperarlo.
 */
export interface WorldPoint { x: number; y: number }
export interface TrackPoint extends WorldPoint { file: number; distance: number }
interface WorldLines { points: Float64Array; starts: number[] }

export function worldPoint(latitude: number, longitude: number): WorldPoint {
  const sin = Math.sin(latitude * Math.PI / 180)
  return { x: 256 * (longitude / 360 + .5), y: 256 * (.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) }
}

const cache = new WeakMap<GpxData, WorldLines>()
/** Las líneas y, al final, cada waypoint como una línea de un punto; las longitudes, las mismas que pinta GpxLayers. */
function worldLines(data: GpxData): WorldLines {
  const cached = cache.get(data)
  if (cached) return cached
  const all = [...data.lines, ...data.waypoints.map(point => [point])]
  const points = new Float64Array(all.reduce((sum, line) => sum + line.length, 0) * 2), starts = [0]
  let at = 0
  for (const line of all) {
    let previous = line[0]?.longitude ?? 0
    for (const point of line) {
      previous = data.displayLongitudes?.[at] ?? unwrapLongitude(point.longitude, previous)
      const { x, y } = worldPoint(point.latitude, previous)
      points[at * 2] = x; points[at * 2 + 1] = y; at++
    }
    starts.push(at)
  }
  const lines = { points, starts }
  cache.set(data, lines)
  return lines
}

/** `shift`: los grados que GpxLayers desplaza el track para pintarlo en la copia del mundo que se ve. */
export function trackPointNear(files: readonly { data: GpxData; shift: number }[], at: WorldPoint, radius: number): TrackPoint | null {
  let best: TrackPoint | null = null, limit = radius * radius
  files.forEach(({ data, shift }, file) => {
    const { points, starts } = worldLines(data), offset = shift / 360 * 256, px = at.x - offset, py = at.y
    for (let line = 0; line + 1 < starts.length; line++) {
      const first = starts[line]!, end = starts[line + 1]!
      for (let index = first; index < end; index++) {
        const from = index === first ? index : index - 1
        const ax = points[from * 2]!, ay = points[from * 2 + 1]!, dx = points[index * 2]! - ax, dy = points[index * 2 + 1]! - ay
        const length = dx * dx + dy * dy
        const along = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0
        const x = ax + dx * along, y = ay + dy * along, distance = (x - px) ** 2 + (y - py) ** 2
        if (distance <= limit) { limit = distance; best = { file, x: x + offset, y, distance: Math.sqrt(distance) } }
      }
    }
  })
  return best
}
