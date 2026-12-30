import type { GpxPoint } from './gpx'
import type { GpxDocument } from './gpxDocument'
import { elevationOrigins, originsField } from './gpxElevationSource'
import { geographicDistance } from './gpxMetrics'
import { checkPlan } from './gpxPlan'
import type { PlanControlPoint, PlanLeg, TrackPlan } from './gpxPlan'

const plain = ({ latitude, longitude, elevation }: GpxPoint): GpxPoint => ({ latitude, longitude, ...(elevation !== undefined ? { elevation } : {}) })

/**
 * Pasar un GPX importado a ruta (26-12): un plan nuevo con un punto de control cada `spacing` metros de recorrido, siempre sobre
 * puntos del original, y entre ellos tramos «calcados» con los demás puntos: misma línea y mismas altitudes, sin horas. Con
 * varios trozos, van seguidos y unidos por una recta. Los puntos con nombre de una ruta (rte) son siempre puntos de control.
 */
export function routeFromGpx(document: GpxDocument, spacing: number): TrackPlan {
  const pieces = (document.tracks.length ? document.tracks.flatMap(track => track.segments) : document.routes).map(piece => piece.points).filter(points => points.length > 1)
  if (!pieces.length) throw new Error('Este GPX no tiene tracks ni rutas.')
  const named = !document.tracks.length
  const controlPoints: PlanControlPoint[] = [], legs: PlanLeg[] = []
  for (const points of pieces) {
    const last = controlPoints.at(-1), start = points[0]!
    // A piece that starts where the previous one ended goes on from the same point.
    if (!last || last.latitude !== start.latitude || last.longitude !== start.longitude) {
      if (last) legs.push({ mode: 'recta', state: 'ok', points: [] })
      controlPoints.push({ ...plain(start), ...(named && start.name ? { name: start.name } : {}) })
    }
    const steps = points.map((point, index) => index ? geographicDistance(points[index - 1]!, point) : 0)
    let left = steps.reduce((sum, meters) => sum + meters, 0), since = 0, between: GpxPoint[] = []
    for (let index = 1; index < points.length; index++) {
      const point = points[index]!, name = named ? point.name : undefined
      since += steps[index]!; left -= steps[index]!
      // No control point just before the end: the last stretch may be up to half as long again.
      if (index === points.length - 1 || name || (since >= spacing && left >= spacing / 2)) {
        legs.push({ mode: 'calcado', state: 'ok', points: between })
        controlPoints.push({ ...plain(point), ...(name ? { name } : {}) })
        since = 0; between = []
      } else between.push(plain(point))
    }
  }
  const plan: TrackPlan = { controlPoints, legs, ...(document.waypoints.length ? { waypoints: document.waypoints.map(point => ({ ...point })) } : {}),
    ...originsField(elevationOrigins(document)) }
  checkPlan(plan)
  return plan
}
