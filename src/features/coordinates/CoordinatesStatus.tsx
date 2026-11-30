import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { geographicZone } from './convertCoordinate'
import { decimalYear, magneticDeclination } from './magneticDeclination'
import { findMtnSheets, type MtnSheet, type MtnSheets } from './mtnSheets'
import type { GeographicCoordinate } from './coordinateTypes'

// Spanish geodetic system by area: REGCAN95 in the Canary Islands, ETRS89 in the rest of Europe.
function datum(point: GeographicCoordinate | null) {
  if (!point) return 'ETRS89'
  const { latitude, longitude } = point
  if (latitude >= 26 && latitude <= 30 && longitude >= -19 && longitude <= -13) return 'REGCAN95'
  return latitude >= 34 && latitude <= 72 && longitude >= -32 && longitude <= 45 ? 'ETRS89' : 'WGS84'
}

function declination(point: GeographicCoordinate) {
  const value = magneticDeclination(point.latitude, point.longitude, decimalYear(new Date()))
  return `${Math.abs(value).toFixed(1).replace('.', ',')}° ${value >= 0 ? 'E' : 'O'}`
}

// Sheet number; a click shows its name (and any overlapping edition).
function Sheet({ label, sheets }: { label: string; sheets: MtnSheet[] | null }) {
  const text = `${label} ${sheets?.[0]?.number ?? '—'}`
  if (!sheets?.length) return <span className="coordinates-status-sheet">{text}</span>
  return <Popover>
    <PopoverTrigger asChild><button type="button" className="coordinates-status-sheet" data-value aria-label={`Hoja ${label} ${sheets[0]!.number}`}>{text}</button></PopoverTrigger>
    <PopoverContent hideWhenDetached side="top" align="start" aria-label={'Hoja ' + label}>
      {sheets.map(sheet => <p key={sheet.number} className="coordinates-status-name">{label} {sheet.number} · {sheet.name}</p>)}
    </PopoverContent>
  </Popover>
}

/** Fixed operational line in the module's bottom bar: system and UTM zone, magnetic declination and IGN map sheets. */
export function CoordinatesStatus({ slot, point }: { slot: HTMLElement | null | undefined; point: GeographicCoordinate | null }) {
  const [found, setFound] = useState<{ point: GeographicCoordinate; sheets: MtnSheets } | null>(null)
  useEffect(() => {
    if (!point) return
    let current = true
    findMtnSheets(point.latitude, point.longitude).then(sheets => { if (current) setFound({ point, sheets }) }).catch(() => {})
    return () => { current = false }
  }, [point])
  if (!slot) return null
  const sheets = point && found?.point === point ? found.sheets : null
  return createPortal(<div className="coordinates-status technical-data">
    <span className="coordinates-status-system" data-value={point ? true : undefined}>{datum(point)} H{point ? geographicZone(point.latitude, point.longitude) : '—'}</span>
    <span className="coordinates-status-declination" data-value={point ? true : undefined} title="Declinación magnética (WMM2025)">Decl. {point ? declination(point) : '—'}</span>
    <Sheet label="MTN50" sheets={sheets?.mtn50 ?? null} />
    <Sheet label="MTN25" sheets={sheets?.mtn25 ?? null} />
  </div>, slot)
}
