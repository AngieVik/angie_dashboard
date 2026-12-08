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
  /** Area in square metres of a closed outline (world points, in order). */
  area: (points: Position[]) => number
  /** Pizarra: areas in its own unit squared instead of the format preferences. */
  formatArea?: (squareMeters: number) => string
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

/** Area: square metres (or feet) under 1 ha (or 1 acre), then hectares (or acres), then square kilometres (or miles) from 1 km² (or 1 mi²). */
export function formatArea(squareMeters: number, units: FormatPreferences['units']) {
  const text = (value: number, unit: string) => value.toLocaleString('es-ES', { maximumFractionDigits: value < 10 ? 2 : value < 100 ? 1 : 0 }) + ' ' + unit
  if (units === 'metric') {
    if (squareMeters >= 1e6) return text(squareMeters / 1e6, 'km²')
    if (squareMeters >= 1e4) return text(squareMeters / 1e4, 'ha')
    return squareMeters < 1 ? text(squareMeters * 1e4, 'cm²') : text(squareMeters, 'm²')
  }
  const feet = squareMeters / 0.09290304, acres = squareMeters / 4046.8564224, miles = squareMeters / 2589988.110336
  return miles >= 1 ? text(miles, 'mi²') : acres >= 1 ? text(acres, 'ac') : text(feet, 'ft²')
}
/** Area of a polygon on a plane (shoelace), in the square of its units. */
export function planeArea(points: Position[]) {
  let sum = 0
  points.forEach((p, i) => { const q = points[(i + 1) % points.length]!; sum += p.x * q.y - q.x * p.y })
  return Math.abs(sum) / 2
}
const EARTH_RADIUS = 6378137
/** Area in square metres of a polygon on the sphere (x = longitude, y = latitude), as Leaflet.draw measures it. */
export function geographicArea(points: Position[]) {
  let sum = 0
  points.forEach((p, i) => { const q = points[(i + 1) % points.length]!; sum += (q.x - p.x) * radians * (2 + Math.sin(p.y * radians) + Math.sin(q.y * radians)) })
  return Math.abs(sum * EARTH_RADIUS * EARTH_RADIUS / 2)
}

/** Measures of a figure for Edición: length of each side and total (perimeter when closed) and, when closed, its area. */
export interface FigureMeasure { segments: number[]; total: number; area?: number }
/** `points`: the figure's outline in world coordinates, in order; `closed`: the last point joins the first. */
export function measureOutline(points: Position[], closed: boolean, ruler: Pick<Ruler, 'length' | 'area'>): FigureMeasure {
  const ends = closed ? [...points, points[0]!] : points
  const segments = ends.slice(1).map((q, i) => ruler.length(ends[i]!, q))
  return { segments, total: segments.reduce((sum, d) => sum + d, 0), ...(closed && points.length >= 3 ? { area: ruler.area(points) } : {}) }
}
