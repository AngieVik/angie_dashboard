import type { GpxPoint } from './gpx'
import type { GpxDocument, GpxWaypoint } from './gpxDocument'
import { elevationOrigins, markElevations, mergeOrigins, originsField } from './gpxElevationSource'
import type { ElevationOrigin } from './gpxElevationSource'
import { geographicDistance } from './gpxMetrics'
import { planGeometry } from './gpxPlan'
import type { TrackPlan } from './gpxPlan'
import { fetchTerrainElevations, IGN_BATCH, insideTerrainModel, withTimeout } from './terrainElevation'

/**
 * Corregir altitudes (paso 8 del planteamiento GPX, 25-12; decisión D4): nunca automático, solo al pulsar su botón en el editor.
 * En España, MDT05 del IGN; donde no tiene datos, openrouteservice (SRTM) si hay clave. Un punto sin altitud en ninguno
 * conserva la suya. Todo o nada con el IGN: si una petición falla no cambia nada, para no mezclar alturas de dos orígenes.
 */
interface Position { latitude: number; longitude: number }
export type ElevationLookup = ReadonlyMap<string, number>
export interface ElevationSources {
  terrain: (points: readonly Position[], signal: AbortSignal) => Promise<(number | null)[]>
  /** Fuera del MDT05; sin ella, esos puntos conservan su altitud. */
  outside?: (points: readonly Position[], signal: AbortSignal) => Promise<(number | null)[]>
}
export interface ElevationOutcome {
  lookup: ElevationLookup
  /** Posiciones distintas: resueltas con cada servicio y sin datos. */
  terrain: number
  outside: number
  missing: number
  /** openrouteservice falló: sus puntos conservan la altitud. */
  outsideFailed: boolean
}
/** Orígenes tras corregir: los que han dado alguna altitud y, si algún punto conserva la suya, también los de antes. */
const originsAfter = (before: readonly ElevationOrigin[], { terrain, outside, missing }: ElevationOutcome) =>
  mergeOrigins(terrain ? ['mdt05'] : [], outside ? ['srtm'] : [], missing ? before : [])
export const positionKey = ({ latitude, longitude }: Position) => latitude + ',' + longitude
const rounded = (meters: number) => Math.round(meters * 100) / 100

const PARALLEL = 2
/** Reparte los puntos en tandas, con dos peticiones a la vez y un segundo intento para cada una. */
async function inBatches(points: readonly Position[], ask: ElevationSources['terrain'], signal: AbortSignal, onDone: (count: number) => void) {
  const results: (number | null)[] = new Array<number | null>(points.length).fill(null)
  // A failed batch stops the other one too.
  const stop = new AbortController(), both = AbortSignal.any([signal, stop.signal])
  let next = 0
  const worker = async () => {
    while (next < points.length) {
      const start = next, batch = points.slice(start, start + IGN_BATCH)
      next += batch.length
      both.throwIfAborted()
      const values = await ask(batch, both).catch(error => { if (both.aborted) throw error; return ask(batch, both) })
      values.forEach((value, index) => { results[start + index] = value })
      onDone(batch.length)
    }
  }
  try { await Promise.all(Array.from({ length: PARALLEL }, worker)) } catch (error) { stop.abort(); throw error }
  return results
}

export async function lookupElevations(points: readonly Position[], sources: ElevationSources, signal: AbortSignal,
  onProgress?: (done: number, total: number) => void): Promise<ElevationOutcome> {
  const unique = [...new Map(points.map(point => [positionKey(point), point])).values()]
  const lookup = new Map<string, number>(), inside = unique.filter(insideTerrainModel)
  let done = 0
  const progress = (count: number) => { done += count; onProgress?.(Math.min(done, unique.length), unique.length) }
  const store = (asked: readonly Position[], values: readonly (number | null)[]) => {
    let found = 0
    asked.forEach((point, index) => { const value = values[index]; if (value != null) { lookup.set(positionKey(point), rounded(value)); found++ } })
    return found
  }
  const terrain = store(inside, await inBatches(inside, sources.terrain, signal, progress))
  const rest = unique.filter(point => !lookup.has(positionKey(point)))
  let outside = 0, outsideFailed = false
  if (rest.length && sources.outside) {
    try { outside = store(rest, await inBatches(rest, sources.outside, signal, progress)) } catch (error) {
      if (signal.aborted) throw error
      outsideFailed = true
    }
  }
  return { lookup, terrain, outside, missing: unique.length - lookup.size, outsideFailed }
}

/** Altitud SRTM de openrouteservice para puntos fuera del MDT05. Devuelve los puntos con su altura; se casan por coordenadas porque puede quitar repetidos. */
const ORS_ELEVATION_URL = 'https://api.heigit.org/openelevationservice/v0/line'
export function openRouteElevations(key: string, fetcher: typeof fetch = (...args) => fetch(...args)): ElevationSources['outside'] {
  if (!key.trim()) return undefined
  return async (points, signal) => {
    // A line needs two vertices.
    const line = points.length === 1 ? [points[0]!, points[0]!] : points
    const body: unknown = await withTimeout(signal, 30000, async requestSignal => {
      const response = await fetcher(ORS_ELEVATION_URL, { method: 'POST', signal: requestSignal,
        headers: { Authorization: key.trim(), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ format_in: 'polyline', format_out: 'polyline', dataset: 'srtm', geometry: line.map(point => [point.longitude, point.latitude]) }) })
      if (!response.ok) throw new Error('openrouteservice no ha dado altitudes.')
      return response.json()
    })
    const geometry = (body as { geometry?: unknown } | null)?.geometry
    const answer = Array.isArray(geometry) ? geometry : (geometry as { coordinates?: unknown } | null | undefined)?.coordinates
    if (!Array.isArray(answer)) throw new Error('openrouteservice no ha dado altitudes.')
    const vertices: unknown[] = answer
    let at = 0
    return points.map(point => {
      for (let index = at; index < Math.min(at + 3, vertices.length); index++) {
        const vertex = vertices[index]
        if (!Array.isArray(vertex)) continue
        const [longitude, latitude, elevation]: unknown[] = vertex
        if (typeof longitude !== 'number' || typeof latitude !== 'number' || Math.abs(longitude - point.longitude) > 0.00001 || Math.abs(latitude - point.latitude) > 0.00001) continue
        at = index + 1
        return typeof elevation === 'number' && elevation >= -500 && elevation <= 9000 ? elevation : null
      }
      return null
    })
  }
}

export const trackElevationSources = (orsKey: string): ElevationSources => {
  const outside = openRouteElevations(orsKey)
  return { terrain: (points, signal) => fetchTerrainElevations(points, signal, 30000), ...(outside ? { outside } : {}) }
}

// Track creado: los tramos rectos se rellenan con puntos intermedios, o su perfil sería una línea entre los dos extremos.
const STRAIGHT_STEP = 25, STRAIGHT_MAX = 400, SAMPLES_MAX = 20_000
function sampledPlan(plan: TrackPlan): TrackPlan {
  const lengths = plan.legs.map((leg, index) => leg.mode === 'recta' ? geographicDistance(plan.controlPoints[index]!, plan.controlPoints[index + 1]!) : 0)
  const step = Math.max(STRAIGHT_STEP, lengths.reduce((sum, meters) => sum + meters, 0) / SAMPLES_MAX)
  return { ...plan, legs: plan.legs.map((leg, index) => {
    if (leg.mode !== 'recta') return leg
    const from = plan.controlPoints[index]!, to = plan.controlPoints[index + 1]!
    // A leg across the antimeridian keeps only its ends.
    const parts = Math.abs(to.longitude - from.longitude) > 180 ? 1 : Math.min(STRAIGHT_MAX, Math.ceil(lengths[index]! / step))
    const points: GpxPoint[] = Array.from({ length: Math.max(0, parts - 1) }, (_, n) => ({
      latitude: from.latitude + (to.latitude - from.latitude) * (n + 1) / parts, longitude: from.longitude + (to.longitude - from.longitude) * (n + 1) / parts }))
    return { ...leg, points }
  }) }
}
export function planElevationTargets(plan: TrackPlan): Position[] {
  const sampled = sampledPlan(plan)
  return [...sampled.controlPoints, ...sampled.legs.flatMap(leg => leg.points), ...(plan.waypoints ?? [])]
}
const withElevation = <T extends Position & { elevation?: number }>(point: T, lookup: ElevationLookup): T => {
  const elevation = lookup.get(positionKey(point))
  return elevation === undefined ? point : { ...point, elevation }
}
/**
 * Altitudes de una línea, promediadas en 30 m de recorrido (15 a cada lado, menos junto a los extremos). El modelo es una malla de
 * 5 m: con puntos cada metro o dos, sus escalones y el temblor del GPS inflarían el D+ (en un track real de 25 km, de unos 1430 a
 * 2044 m). Un punto que no está en `lookup` (sin datos, o movido mientras se preguntaba) conserva la suya.
 */
const SMOOTHING = 15
function lineElevations<T extends Position & { elevation?: number }>(points: readonly T[], lookup: ElevationLookup): T[] {
  let meters = 0
  const known = points.flatMap((point, index) => {
    if (index) meters += geographicDistance(points[index - 1]!, point)
    const elevation = lookup.get(positionKey(point))
    return elevation === undefined ? [] : [{ index, meters, elevation }]
  })
  const result = [...points], last = known.at(-1)?.meters ?? 0, first = known[0]?.meters ?? 0
  let from = 0, to = 0, sum = 0
  for (const item of known) {
    const reach = Math.min(SMOOTHING, item.meters - first, last - item.meters)
    while (to < known.length && known[to]!.meters <= item.meters + reach + 1e-6) sum += known[to++]!.elevation
    while (known[from]!.meters < item.meters - reach - 1e-6) sum -= known[from++]!.elevation
    result[item.index] = { ...points[item.index]!, elevation: rounded(sum / (to - from)) }
  }
  return result
}

// Cómo estaba el track antes de «Corregir altitudes», para enseñar la diferencia hasta guardarlo o hasta el cambio siguiente.
const corrected = new WeakMap<object, object>()
export const elevationsBefore = <T extends object>(value: T) => corrected.get(value) as T | undefined

export function applyPlanElevations(plan: TrackPlan, lookup: ElevationLookup, outcome?: ElevationOutcome): TrackPlan {
  const sampled = sampledPlan(plan), line = lineElevations(planGeometry(sampled), lookup)
  let at = 0
  const controlPoints: TrackPlan['controlPoints'] = [], legs: TrackPlan['legs'] = []
  sampled.controlPoints.forEach((point, index) => {
    const elevation = line[at++]!.elevation, leg = sampled.legs[index]
    controlPoints.push(elevation === undefined ? point : { ...point, elevation })
    if (!leg) return
    const points = line.slice(at, at += leg.points.length)
    legs.push({ ...leg, points: leg.mode === 'recta' ? points.filter(item => item.elevation !== undefined) : points })
  })
  const { elevations: before = [], ...rest } = plan
  const result: TrackPlan = { ...rest, ...originsField(outcome ? originsAfter(before, outcome) : before), controlPoints, legs, ...(plan.waypoints ? { waypoints: plan.waypoints.map(point => withElevation(point, lookup)) } : {}) }
  corrected.set(result, plan)
  return result
}

export function gpxElevationTargets(document: GpxDocument): Position[] {
  return [...document.tracks.flatMap(track => track.segments.flatMap(segment => segment.points)), ...document.routes.flatMap(route => route.points), ...document.waypoints]
}
export function applyGpxElevations(document: GpxDocument, lookup: ElevationLookup, outcome?: ElevationOutcome): GpxDocument {
  const before = elevationOrigins(document)
  const result: GpxDocument = { ...markElevations(document, outcome ? originsAfter(before, outcome) : before), waypoints: document.waypoints.map((point: GpxWaypoint) => withElevation(point, lookup)),
    routes: document.routes.map(route => ({ ...route, points: lineElevations(route.points, lookup) })),
    tracks: document.tracks.map(track => ({ ...track, segments: track.segments.map(segment => ({ ...segment, points: lineElevations(segment.points, lookup) })) })) }
  corrected.set(result, document)
  return result
}
