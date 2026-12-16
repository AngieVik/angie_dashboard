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
  /** Pizarra: its own unit (name and metres per unit) for lists of lengths, instead of lengthUnit. */
  unit?: LengthUnit
  /** A world point as coordinates (Pizarra: x, y in its unit; Plano: latitude, longitude), for Datos geométricos. */
  place?: (p: Position) => string
}

/** A unit of length: its name and how many metres it holds. */
export interface LengthUnit { name: string; size: number }
/** The unit a length is written in, as formatLength picks it: cm under 1 m, m up to 1 km, then km (ft and mi in imperial). */
export function lengthUnit(meters: number, units: FormatPreferences['units']): LengthUnit {
  if (units === 'metric') return meters < 1 ? { name: 'cm', size: .01 } : meters < 1000 ? { name: 'm', size: 1 } : { name: 'km', size: 1000 }
  return distanceInUnits(meters, units) >= 1 ? { name: 'mi', size: 1609.344 } : { name: 'ft', size: .3048 }
}
/** Several lengths in one line (Angie, 14-12: «Tramos 88.8, 88.8, 88.8 cm», decimal point): one unit for all, the one the
 * longest takes. */
export function formatLengths(list: number[], ruler: Pick<Ruler, 'units' | 'unit'>) {
  if (!list.length) return ''
  const unit = ruler.unit ?? lengthUnit(Math.max(...list), ruler.units), digits = unit.size >= 1000 ? 2 : 1
  return list.map(meters => (meters / unit.size).toLocaleString('en-US', { maximumFractionDigits: digits, useGrouping: false })).join(', ') + ' ' + unit.name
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

/** Angle in degrees (0–180) at `b` between its sides towards `a` and `c` (screen points: the map's projection keeps angles).
 * Angie (15-12): where the two sides make two angles, the one under 180°. */
export function vertexAngle(a: Position, b: Position, c: Position) {
  const u = { x: a.x - b.x, y: a.y - b.y }, v = { x: c.x - b.x, y: c.y - b.y }
  const lu = Math.hypot(u.x, u.y), lv = Math.hypot(v.x, v.y)
  if (!lu || !lv) return null
  return Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / (lu * lv)))) * 180 / Math.PI
}
/** The angle at each vertex of an outline that has two sides (every one when closed; the inner ones of an open line). */
export function vertexAngles(points: Position[], closed: boolean): number[] {
  const n = points.length
  if (n < 3) return []
  const at = (i: number) => vertexAngle(points[(i - 1 + n) % n]!, points[i]!, points[(i + 1) % n]!)
  const indices = closed ? points.map((_, i) => i) : points.slice(1, -1).map((_, i) => i + 1)
  return indices.map(at).filter((angle): angle is number => angle !== null)
}
/** An angle as the column and the labels write it (decimal point, one decimal at most). */
export const formatAngle = (degrees: number) => degrees.toLocaleString('en-US', { maximumFractionDigits: 1, useGrouping: false }) + '°'
/** Several angles in one line: «90, 45.5, 44.5°». */
export const formatAngles = (list: number[]) => list.length ? list.map(d => d.toLocaleString('en-US', { maximumFractionDigits: 1, useGrouping: false })).join(', ') + '°' : ''

/** Angie (14-12): the whole block with a decimal point, as the sides are listed (no thousands separator). */
export const withPoint = (text: string) => text.replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2')
