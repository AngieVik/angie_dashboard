import type { GpxData, GpxPoint } from './gpx'
import { geographicDistance, getGpxMetrics } from './gpxMetrics'

/**
 * Estadísticas de un track (paso 4 del planteamiento GPX, 17-12).
 * - Desnivel: cada altitud se suaviza con sus vecinas (0,3 · 0,4 · 0,3) antes de sumar subidas y bajadas, el mismo método
 *   que la biblioteca abierta gpxpy, que sirve de referencia en las pruebas. La suma en bruto, que se infla con altitudes
 *   ruidosas, se conserva aparte (`rawAscent`, `rawDescent`).
 * - Horas: solo se calculan tiempos y velocidades si las horas parecen una grabación real. Las inventadas (intervalo fijo
 *   con velocidades imposibles, o velocidad constante), desordenadas o incoherentes (huecos, horas repetidas) no dan tiempos.
 * - Movimiento: un tramo cuenta si avanza a más de 1 km/h contando la pendiente (umbral y método de gpxpy); los tramos de 0 m no
 *   cuentan. La velocidad media es la distancia en planta entre ese tiempo.
 */
export type GpxTimeQuality = 'sinHoras' | 'reales' | 'inventadas' | 'desordenadas' | 'incoherentes'
export interface GpxTimeStats {
  quality: GpxTimeQuality
  /** Por qué no se muestran tiempos, en castellano, para la interfaz. */
  reason?: string
  start?: string
  end?: string
  totalSeconds?: number
  movingSeconds?: number
  /** m/s sobre el tiempo en movimiento. */
  movingSpeed?: number
}
export interface GpxStats {
  distanceMeters: number
  ascent?: number
  descent?: number
  rawAscent?: number
  rawDescent?: number
  minimum?: number
  maximum?: number
  time: GpxTimeStats
}

const STOPPED_SPEED = 1000 / 3600 // 1 km/h in m/s
const cache = new WeakMap<GpxData, GpxStats>()

/** Suavizado de 3 puntos y suma de subidas y bajadas, por tramo (como gpxpy.geo.calculate_uphill_downhill). */
export function smoothedClimb(elevations: readonly number[]): { ascent: number; descent: number } {
  let ascent = 0, descent = 0, previous: number | undefined
  for (let index = 0; index < elevations.length; index++) {
    const current = elevations[index]!
    const smoothed = index > 0 && index < elevations.length - 1 ? elevations[index - 1]! * 0.3 + current * 0.4 + elevations[index + 1]! * 0.3 : current
    if (previous !== undefined) { const difference = smoothed - previous; if (difference > 0) ascent += difference; else descent -= difference }
    previous = smoothed
  }
  return { ascent, descent }
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export function classifyTimes(lines: readonly (readonly GpxPoint[])[]): GpxTimeStats {
  const all = lines.flat(), timed = all.filter(point => point.time)
  if (!timed.length) return { quality: 'sinHoras' }
  if (timed.length < all.length) return { quality: 'incoherentes', reason: `${all.length - timed.length} puntos sin hora.` }
  const intervals: number[] = [], speeds: number[] = []
  let repeatedWhileMoving = 0
  for (const line of lines) for (let index = 1; index < line.length; index++) {
    const a = line[index - 1]!, b = line[index]!
    const seconds = (Date.parse(b.time!) - Date.parse(a.time!)) / 1000
    if (seconds < 0) return { quality: 'desordenadas', reason: 'La hora retrocede en algún punto: el track está montado a trozos.' }
    const meters = geographicDistance(a, b)
    if (seconds === 0 && meters > 0) repeatedWhileMoving++
    intervals.push(seconds)
    if (seconds > 0) speeds.push(meters / seconds)
  }
  if (!intervals.length) return { quality: 'incoherentes', reason: 'No hay intervalos entre puntos.' }
  if (repeatedWhileMoving / intervals.length > 0.02) return { quality: 'incoherentes', reason: `${repeatedWhileMoving} puntos con la misma hora que el anterior estando en movimiento.` }
  // Fixed interval (e.g. every 10 s) with speeds jumping wildly from one point to the next: times added to a planned route.
  const typical = median(intervals)
  const fixed = intervals.filter(seconds => Math.abs(seconds - typical) <= Math.max(typical * 0.01, 0.001)).length / intervals.length
  let jumps = 0, pairs = 0
  for (let index = 1; index < speeds.length; index++) {
    const low = Math.min(speeds[index - 1]!, speeds[index]!), high = Math.max(speeds[index - 1]!, speeds[index]!)
    if (low > 0) { pairs++; if (high / low > 3) jumps++ }
  }
  if (typical >= 5 && fixed >= 0.98 && pairs && jumps / pairs >= 0.1) return { quality: 'inventadas', reason: `Una hora cada ${Math.round(typical)} s con velocidades imposibles: horas añadidas a una ruta planificada.` }
  // The same speed everywhere (an editor that spreads times at a set pace).
  const moving = speeds.filter(speed => speed > STOPPED_SPEED).sort((a, b) => a - b)
  if (moving.length >= 20) {
    // A real recording spreads widely (2-7 km/h hiking); La Desértica's editor kept 80 % of it within 11,7-12,0 km/h.
    const low = moving[Math.floor(moving.length * 0.1)]!, high = moving[Math.floor(moving.length * 0.9)]!
    if (high <= low * 1.05) return { quality: 'inventadas', reason: `Velocidad constante de ${(median(moving) * 3.6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km/h: horas calculadas por un editor.` }
  }
  let movingSeconds = 0, movingMeters = 0
  for (const line of lines) for (let index = 1; index < line.length; index++) {
    const a = line[index - 1]!, b = line[index]!
    // With both heights the slope counts too (as gpxpy): a steep, slow climb is still movement.
    const flat = geographicDistance(a, b), rise = a.elevation !== undefined && b.elevation !== undefined ? b.elevation - a.elevation : 0
    const seconds = (Date.parse(b.time!) - Date.parse(a.time!)) / 1000, meters = Math.hypot(flat, rise)
    if (seconds > 0 && flat > 0 && meters / seconds > STOPPED_SPEED) { movingSeconds += seconds; movingMeters += flat }
  }
  const start = timed[0]!.time!, end = timed[timed.length - 1]!.time!
  return { quality: 'reales', start, end, totalSeconds: (Date.parse(end) - Date.parse(start)) / 1000, movingSeconds,
    ...(movingSeconds > 0 ? { movingSpeed: movingMeters / movingSeconds } : {}) }
}

export function getGpxStats(data: GpxData): GpxStats {
  const cached = cache.get(data)
  if (cached) return cached
  let ascent = 0, descent = 0, rawAscent = 0, rawDescent = 0, minimum: number | undefined, maximum: number | undefined, climbs = 0
  for (const line of data.lines) {
    const elevations = line.flatMap(point => point.elevation === undefined ? [] : [point.elevation])
    for (const elevation of elevations) { minimum = minimum === undefined ? elevation : Math.min(minimum, elevation); maximum = maximum === undefined ? elevation : Math.max(maximum, elevation) }
    if (elevations.length < 2) continue
    climbs++
    const smoothed = smoothedClimb(elevations); ascent += smoothed.ascent; descent += smoothed.descent
    for (let index = 1; index < elevations.length; index++) { const difference = elevations[index]! - elevations[index - 1]!; if (difference > 0) rawAscent += difference; else rawDescent -= difference }
  }
  const stats: GpxStats = { distanceMeters: getGpxMetrics(data).totalMeters,
    ...(climbs ? { ascent, descent, rawAscent, rawDescent } : {}), ...(minimum === undefined ? {} : { minimum, maximum }), time: classifyTimes(data.lines) }
  cache.set(data, stats)
  return stats
}
