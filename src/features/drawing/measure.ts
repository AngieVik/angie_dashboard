import type { Position } from '@/domain/document/types'
import type { FormatPreferences } from '../settings/formatPreferences'
import { distanceInUnits, elevationInUnits } from '@/platform/formatting'

/** How the Regla measures between two points of the drawing (in its own world coordinates). */
export interface Ruler {
  /** Length in metres. */
  length: (a: Position, b: Position) => number
  /** Plano only: bearing in degrees clockwise from north (geographic or magnetic, as Configuración says). */
  bearing?: (a: Position, b: Position) => number
  magnetic?: boolean
  units: FormatPreferences['units']
  /** Pizarra: lengths in its own unit (mm, cm or m) instead of the format preferences. */
  format?: (meters: number) => string
}

/** Short length: centimetres under 1 m (metric), metres (or feet) up to 1 km (or 1 mi), then kilometres (or miles) with two decimals. */
export function formatLength(meters: number, units: FormatPreferences['units']) {
  if (units === 'metric' && meters < 1) return (meters * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' cm'
  const long = distanceInUnits(meters, units)
  if (long >= 1) return long.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + (units === 'metric' ? ' km' : ' mi')
  const short = elevationInUnits(meters, units)
  return short.toLocaleString('es-ES', { maximumFractionDigits: short < 100 ? 1 : 0 }) + (units === 'metric' ? ' m' : ' ft')
}

/** Bearing as three digits, with M when it is magnetic. */
export function formatBearing(degrees: number, magnetic = false) {
  const value = Math.round(((degrees % 360) + 360) % 360) % 360
  // G: from geographic north; M: from magnetic north.
  return String(value).padStart(3, '0') + '°' + (magnetic ? ' M' : ' G')
}

const radians = Math.PI / 180
/** Initial bearing on the sphere from a to b (x = longitude, y = latitude), clockwise from geographic north. */
export function geographicBearing(a: Position, b: Position) {
  const f1 = a.y * radians, f2 = b.y * radians, dl = (b.x - a.x) * radians
  const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)
  return (Math.atan2(y, x) / radians + 360) % 360
}
