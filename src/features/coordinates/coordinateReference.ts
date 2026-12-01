import { useEffect, useState } from 'react'
import { geographicZone } from './convertCoordinate'
import { decimalYear, magneticDeclination } from './magneticDeclination'
import { findMtnSheets, type MtnSheets } from './mtnSheets'
import type { GeographicCoordinate } from './coordinateTypes'

// Spanish geodetic system by area: REGCAN95 in the Canary Islands, ETRS89 in the rest of Europe.
function datum({ latitude, longitude }: GeographicCoordinate) {
  if (latitude >= 26 && latitude <= 30 && longitude >= -19 && longitude <= -13) return 'REGCAN95'
  return latitude >= 34 && latitude <= 72 && longitude >= -32 && longitude <= 45 ? 'ETRS89' : 'WGS84'
}

/** System, UTM zone and magnetic declination (WMM2025, today): «ETRS89 H30 · Decl. 1,2° O». */
export function systemText(point: GeographicCoordinate) {
  const value = magneticDeclination(point.latitude, point.longitude, decimalYear(new Date()))
  return `${datum(point)} H${geographicZone(point.latitude, point.longitude)} · Decl. ${Math.abs(value).toFixed(1).replace('.', ',')}° ${value >= 0 ? 'E' : 'O'}`
}

/** IGN sheets of a point, loaded on first use; null until known. */
export function useMtnSheets(point: GeographicCoordinate | null) {
  const [found, setFound] = useState<{ point: GeographicCoordinate; sheets: MtnSheets } | null>(null)
  useEffect(() => {
    if (!point) return
    let current = true
    findMtnSheets(point.latitude, point.longitude).then(sheets => { if (current) setFound({ point, sheets }) }).catch(() => {})
    return () => { current = false }
  }, [point])
  return point && found?.point === point ? found.sheets : null
}

/** «MTN50 559 · MTN25 559-3», and the sheet names for the tooltip. */
export function mtnText(sheets: MtnSheets) {
  const first = (list: { number: string }[]) => list[0]?.number ?? '—'
  return {
    text: `MTN50 ${first(sheets.mtn50)} · MTN25 ${first(sheets.mtn25)}`,
    names: [...sheets.mtn50.map(sheet => `MTN50 ${sheet.number} · ${sheet.name}`), ...sheets.mtn25.map(sheet => `MTN25 ${sheet.number} · ${sheet.name}`)].join('\n'),
  }
}
