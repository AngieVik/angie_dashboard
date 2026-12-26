import type { GpxProfile, GpxProfileSample } from './gpxProfile'

/**
 * Pendiente por tramo (paso 8, 25-12): la de los 100 m centrados en cada punto. Entre dos puntos seguidos, a pocos metros, el
 * error de la altitud daría pendientes imposibles. Cerca de un extremo o de un punto sin altitud el tramo es más corto.
 */
export const SLOPE_WINDOW = 100
const MIN_SPAN = SLOPE_WINDOW / 4
export interface GpxSlopes {
  /** Tanto por ciento de cada muestra del perfil; undefined si no hay tramo suficiente. */
  values: (number | undefined)[]
  steepestClimb?: number
  steepestDescent?: number
}

export function getGpxSlopes(profile: GpxProfile): GpxSlopes {
  const slopes: GpxSlopes = { values: [] }
  for (const segment of profile.segments) for (let start = 0; start < segment.length;) {
    if (segment[start]!.point.elevation === undefined) { slopes.values.push(undefined); start++; continue }
    let end = start + 1
    while (end < segment.length && segment[end]!.point.elevation !== undefined) end++
    addRun(segment.slice(start, end), slopes)
    start = end
  }
  return slopes
}

function addRun(run: readonly GpxProfileSample[], slopes: GpxSlopes) {
  const first = run[0]!.distanceMeters, last = run.at(-1)!.distanceMeters
  // Two cursors that only advance: one pass however long the track is.
  const reader = () => {
    let at = 0
    return (distance: number) => {
      while (at < run.length - 2 && run[at + 1]!.distanceMeters < distance) at++
      const a = run[at]!, b = run[at + 1] ?? a, span = b.distanceMeters - a.distanceMeters
      return a.point.elevation! + (span ? (distance - a.distanceMeters) / span : 0) * (b.point.elevation! - a.point.elevation!)
    }
  }
  const before = reader(), after = reader()
  for (const { distanceMeters } of run) {
    const from = Math.max(first, distanceMeters - SLOPE_WINDOW / 2), to = Math.min(last, distanceMeters + SLOPE_WINDOW / 2)
    if (to - from < MIN_SPAN) { slopes.values.push(undefined); continue }
    const slope = (after(to) - before(from)) / (to - from) * 100
    slopes.values.push(slope)
    if (slope > (slopes.steepestClimb ?? 0)) slopes.steepestClimb = slope
    if (slope < (slopes.steepestDescent ?? 0)) slopes.steepestDescent = slope
  }
}
