import { useEffect, useMemo, useState } from 'react'
import { geographicZone } from './convertCoordinate'
import { decimalYear, magneticDeclination } from './magneticDeclination'
import { findMtnSheets, loadMtnGrids, type MtnGrids, type MtnSheet, type MtnSheets } from './mtnSheets'
import type { GeographicCoordinate } from './coordinateTypes'
import { lookupMapElevation } from '../map/terrainElevation'

// Spanish geodetic system by area: REGCAN95 in the Canary Islands, ETRS89 in the rest of Europe.
function datum({ latitude, longitude }: GeographicCoordinate) {
  if (latitude >= 26 && latitude <= 30 && longitude >= -19 && longitude <= -13) return 'REGCAN95'
  return latitude >= 34 && latitude <= 72 && longitude >= -32 && longitude <= 45 ? 'ETRS89' : 'WGS84'
}

// EPSG codes of the projected UTM systems: ETRS89 25828–25838, REGCAN95 4082 (27N) and 4083 (28N), WGS84 326zz (N) / 327zz (S).
function epsg(system: string, zone: number, north: boolean) {
  if (system === 'REGCAN95' && (zone === 27 || zone === 28)) return 4055 + zone
  if (system === 'ETRS89' && north && zone >= 28 && zone <= 38) return 25800 + zone
  return (north ? 32600 : 32700) + zone
}

/** Geodetic system («ETRS89»), UTM zone («UTM huso 30 N», as the Spanish official naming «Huso 30 N»; spaced so N is not read as a latitude band) and its EPSG code («EPSG:25830»). */
export function utmZone(point: GeographicCoordinate | null) {
  if (!point) return { system: null, zone: null, epsg: null }
  const system = datum(point), zone = geographicZone(point.latitude, point.longitude), north = point.latitude >= 0
  return { system, zone: `UTM huso ${zone} ${north ? 'N' : 'S'}`, epsg: `EPSG:${epsg(system, zone, north)}` }
}

const degrees = (value: number, positive: string, negative: string) => `${Math.abs(value).toFixed(1).replace('.', ',')}° ${value >= 0 ? positive : negative}`

/** Magnetic declination today, east of true north positive: «1,2° O» (model and month go in the row's help). */
export function declinationText(point: GeographicCoordinate | null, date = new Date()) {
  if (!point) return null
  return degrees(magneticDeclination(point.latitude, point.longitude, decimalYear(date)), 'E', 'O')
}

/** Month the declination is computed for: «dic 2026». */
export const declinationMonth = (date = new Date()) => new Intl.DateTimeFormat('es-ES', { month: 'short', year: 'numeric' }).format(date).replace('.', '')

/** Grid convergence: angle from true north to UTM grid north (east of the zone's central meridian, grid north lies to the east). */
export function convergenceText(point: GeographicCoordinate | null) {
  if (!point) return null
  const centralMeridian = geographicZone(point.latitude, point.longitude) * 6 - 183
  const radians = Math.PI / 180
  return degrees(Math.atan(Math.tan((point.longitude - centralMeridian) * radians) * Math.sin(point.latitude * radians)) / radians, 'E', 'O')
}

/** IGN sheets of a point. The grids load with the first point; from then on the answer comes in the same render, without a blank in between. */
export function useMtnSheets(point: GeographicCoordinate | null) {
  const [grids, setGrids] = useState<MtnGrids | null>(null)
  useEffect(() => {
    if (!point || grids) return
    let current = true
    loadMtnGrids().then(loaded => { if (current) setGrids(loaded) }).catch(() => {})
    return () => { current = false }
  }, [point, grids])
  return useMemo(() => point && grids ? findMtnSheets(grids, point.latitude, point.longitude) : null, [point, grids])
}

export interface MtnField { number: string; name: string; title?: string }
/** First sheet of each series; the tooltip on the value lists only the other overlapping sheets. */
export function mtnFields(sheets: MtnSheets | null) {
  const field = (label: string, list: MtnSheet[] | undefined): MtnField | null => list?.[0] ? { number: list[0].number, name: list[0].name,
    title: list.slice(1).map(sheet => `${label} ${sheet.number} · ${sheet.name}`).join('\n') || undefined } : null
  return { mtn50: field('MTN50', sheets?.mtn50), mtn25: field('MTN25', sheets?.mtn25) }
}

/** A value that needs the network, looked up for the point the user settles on (300 ms) and dropped when it changes. */
export function useRemoteValue<T>(point: GeographicCoordinate | null, lookup: (point: GeographicCoordinate, signal: AbortSignal) => Promise<T | null>) {
  const [result, setResult] = useState<{ point: GeographicCoordinate; value: T | null; failed: boolean } | null>(null)
  useEffect(() => {
    if (!point) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      lookup(point, controller.signal).then(value => { if (!controller.signal.aborted) setResult({ point, value, failed: false }) },
        () => { if (!controller.signal.aborted) setResult({ point, value: null, failed: true }) })
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [point, lookup])
  const current = point && result?.point === point ? result : null
  return { value: current?.value ?? null, loading: point !== null && current === null, failed: current?.failed ?? false }
}

/** Terrain height from the IGN elevation service (MDT). */
export const lookupElevation = lookupMapElevation
