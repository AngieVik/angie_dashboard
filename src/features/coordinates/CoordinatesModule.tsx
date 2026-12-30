import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'

import { notify, toast } from '@/components/ui/sonner'
import { Copy, Trash } from 'lucide-react'
import { RadarButton } from './RadarButton'
import type { RadarControl } from './RadarButton'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { copyText } from '../../platform/clipboard'
import { TEXT_LIMIT_DETAIL } from '@/domain/input/inputBudgets'
import { COORDINATE_INPUT_LENGTH_ERROR, MAX_COORDINATE_INPUT_LENGTH, parseCoordinate } from './parseCoordinate'
import { convertCoordinate, loadEd50Grids, toEd50Utm, toGeographic, toMgrs } from './convertCoordinate'
import { createGoogleMapsLink } from './googleMapsLink'
import { createOsmAndLink } from './osmandLink'
import { createPlusCode } from './plusCode'
import type { GeographicCoordinate } from './coordinateTypes'
import styles from './coordinates.module.css'
import toolbarStyles from '@/layout/moduleToolbar.module.css'
import { useSettings } from '../settings/useSettings'
import { COORDINATE_ROW_INFO, placeCoordinateRows } from '../settings/coordinatePreferences'
import type { CoordinateRow } from '../settings/coordinatePreferences'
import { lookupMunicipality } from './municipality'
import { convergenceText, declinationMonth, declinationText, lookupElevation, mtnFields, useMtnSheets, useRemoteValue, utmZone, type MtnField } from './coordinateReference'
import { formatElevation } from '@/platform/formatting'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'

// Credits of the bottom line, only the text each licence asks for: «<product> CC-BY 4.0 <producer>», producer linked (IGN licence conditions: visible
// at the foot of the window; products as named in scne.es). They depend on the rows shown and never on the point, so the line does not change with it.
// The declination model (WMM2025) is in the public domain and asks for none. Links open in a new tab, so the app stays open.
const CREDITS: { producer: string; href: string; products: Partial<Record<CoordinateRow, string>> }[] = [
  { producer: 'ign.es', href: 'https://www.ign.es/', products: { 'Municipio': 'BDLJE', 'UTM ED50': 'PENR2009/BALR2009', 'MTN50': 'MTN50', 'MTN25': 'MTN25' } },
  { producer: 'scne.es', href: 'https://www.scne.es/', products: { 'Municipio': 'CartoCiudad', 'Altitud': 'MDT05' } },
]

export function CoordinatesModule({ generation = 0, selectedCoordinate, onInputChange, radar }: { generation?: number; selectedCoordinate?: GeographicCoordinate; onInputChange?: (input: string, point: GeographicCoordinate | null) => void; radar: RadarControl }) {
  const id = useId(), revision = useRef(0)
  const [clearDialog, confirmClear] = useConfirmDialog()
  const noticeId = id + '-clipboard'
  const { blocked, blockedRef } = useViewportInteraction()
  const selectedInput = selectedCoordinate ? `${selectedCoordinate.latitude.toFixed(6)}, ${selectedCoordinate.longitude.toFixed(6)}` : ''
  const [entry, setEntry] = useState({ selection: selectedCoordinate, input: '', generation, automatic: false })
  const input = entry.input
  const automatic = radar.active
  const [error, setError] = useValidationNotice(null, generation)
  const setInput = (input: string) => {
    if (input.length > MAX_COORDINATE_INPUT_LENGTH) { setError(COORDINATE_INPUT_LENGTH_ERROR, TEXT_LIMIT_DETAIL); return }
    setEntry(current => ({ ...current, input })); setError(null)
  }
  if (entry.generation !== generation) {
    setEntry({ selection: selectedCoordinate, input: '', generation, automatic })
    setError(null)
  } else if (entry.selection !== selectedCoordinate || entry.automatic !== automatic) {
    setEntry({ ...entry, selection: selectedCoordinate, automatic, input: automatic && selectedCoordinate ? selectedInput : input })
    if (automatic && selectedCoordinate) setError(null)
  }
  // UTM ED50 row: typed there, converted into the main field. It shows its text only while the main field still holds what it produced.
  const { settings } = useSettings()
  const [ed50, setEd50] = useState({ text: '', base: '' })
  // Re-render once the grids load, so the ED50 of the current point uses them instead of the approximate shift.
  const [, setEd50Ready] = useState(false)
  useEffect(() => { void loadEd50Grids().then(setEd50Ready) }, [])
  const ed50Text = ed50.base === input ? ed50.text : ''
  function enterEd50(text: string) {
    if (blockedRef.current) return
    const parsed = parseCoordinate(text)
    let next = input
    if (parsed.ok && parsed.coordinate.format === 'UTM') {
      try {
        const point = toGeographic(parsed.coordinate, 'ED50')
        next = `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`
      } catch { /* Not a valid UTM yet: keep the main field as it is. */ }
    }
    if (next !== input) { revision.current++; setInput(next) }
    setEd50({ text, base: next })
  }
  const result = useMemo(() => {
    const parsed = parseCoordinate(input)
    if (!parsed.ok) return null
    const dd = toGeographic(parsed.coordinate)
    return { coordinate: dd, conversions: (['DD', 'DMS', 'DMM', 'UTM'] as const).map(format => convertCoordinate(parsed.coordinate, format)),
      link: createGoogleMapsLink(dd.latitude, dd.longitude), plusCode: createPlusCode(dd.latitude, dd.longitude),
      osmandLink: createOsmAndLink(dd.latitude, dd.longitude) }
  }, [input])
  // Selection changes and edits invalidate a copy still in flight.
  useLayoutEffect(() => { revision.current++ }, [generation, automatic, input])
  useLayoutEffect(() => { onInputChange?.(input, result?.coordinate ?? null) }, [input, result, automatic, onInputChange])
  useEffect(() => () => { toast.dismiss(noticeId); revision.current++ }, [generation, noticeId])
  function toggleAutomatic() {
    if (blockedRef.current) return
    revision.current++; setError(null)
    radar.onToggle()
  }
  function convert() {
    if (blockedRef.current) return
    revision.current++
    const parsed = parseCoordinate(input)
    if (!parsed.ok) { setError(parsed.error); return }
    setInput(parsed.normalizedInput)
    if (!convertCoordinate(parsed.coordinate, 'UTM').ok) notify('coordinateUnavailable', {}, { id: noticeId })
  }
  function clear() {
    if (blockedRef.current) return
    revision.current++
    setInput('')
  }
  async function copyRow(value: string | null, url?: string) {
    if (blockedRef.current || value === null) return
    const current = ++revision.current
    const copied = await copyText(value)
    if (current !== revision.current) return
    if (copied) notify('copied', {}, { id: noticeId, description: value,
      action: url ? { label: 'Abrir', onClick: () => window.open(url, '_blank', 'noopener,noreferrer') } : undefined })
    else notify('copyError', {}, { id: noticeId })
  }
  const sheets = useMtnSheets(result?.coordinate ?? null)
  const mtn = mtnFields(sheets)
  const point = result?.coordinate ?? null
  // Network rows only ask while they are shown.
  const visible = (row: string) => settings.coordinates.rows.some(item => item.id === row && item.visible)
  const municipality = useRemoteValue(visible('Municipio') ? point : null, lookupMunicipality)
  const elevation = useRemoteValue(visible('Altitud') ? point : null, lookupElevation)
  const status = (lookup: { loading: boolean; failed: boolean }) => !point ? undefined : lookup.loading ? 'Consultando…' : lookup.failed ? 'Consulta no disponible' : 'Sin datos'
  const sheet = (field: MtnField | null) => field && { value: `${field.number} · ${field.name}`, title: field.title }
  const zone = utmZone(point)
  const ed50Point = point ? toEd50Utm(point) : null
  const rows: { format: CoordinateRow; value: string | null; preview?: string; url?: string; title?: string; status?: string }[] = (['DD', 'DMS', 'DMM', 'UTM'] as const).map(format => {
    const conversion = result?.conversions.find(item => item.format === format)
    return { format, value: conversion?.ok ? conversion.text : null }
  })
  rows.splice(rows.findIndex(row => row.format === 'UTM') + 1, 0, { format: 'UTM ED50', value: null }, { format: 'MGRS', value: point && toMgrs(point) })
  rows.push({ format: 'Plus Code', value: result?.plusCode ?? null, url: result ? `https://plus.codes/${result.plusCode}` : undefined },
    { format: 'Maps', value: result?.link ?? null, url: result?.link, preview: 'www.google.com/maps/...' },
    { format: 'OsmAnd', value: result?.osmandLink ?? null, url: result?.osmandLink, preview: 'osmand.net/map/...' },
    { format: 'Huso UTM', value: zone.zone },
    { format: 'Sistema geodésico', value: zone.system },
    { format: 'EPSG', value: zone.epsg },
    { format: 'Declinación', value: declinationText(point) },
    { format: 'Convergencia', value: convergenceText(point) },
    { format: 'MTN50', value: null, ...sheet(mtn.mtn50) },
    { format: 'MTN25', value: null, ...sheet(mtn.mtn25) },
    { format: 'Municipio', value: municipality.value, status: status(municipality) },
    { format: 'Altitud', value: elevation.value !== null ? formatElevation(Math.round(elevation.value), settings.formats.units) : null, status: status(elevation) })
  // Order and visibility chosen in Configuración › Coordenadas.
  const shown = settings.coordinates.rows.filter(row => row.visible).flatMap(({ id }) => rows.filter(row => row.format === id))
  const credits = CREDITS.map(({ producer, href, products }) => ({ producer, href, text: shown.flatMap(row => products[row.format] ?? []).join(', ') + ' CC-BY 4.0 ' }))
    .filter(credit => !credit.text.startsWith(' '))
  // The declination's model and month go with its help.
  const help = (row: CoordinateRow) => COORDINATE_ROW_INFO[row].help + (row === 'Declinación' ? ` (WMM2025, ${declinationMonth()})` : '')
  const places = placeCoordinateRows(shown.map(row => row.format))
  const placeProps = (row: CoordinateRow) => {
    const place = places.get(row)!
    return { 'data-column': place.column, 'data-half': place.half, style: { '--coordinates-line': place.line } as CSSProperties }
  }
  // Context menu of the results: clicking a value already copies it, so the menu only opens links and selects/copies text.
  const resultsRef = useRef<HTMLDListElement>(null)
  const [selectedText, setSelectedText] = useState('')
  function selectAllResults() {
    const list = resultsRef.current, selection = window.getSelection()
    if (!list || !selection) return
    const range = document.createRange()
    range.selectNodeContents(list)
    selection.removeAllRanges(); selection.addRange(range)
  }
  return <div data-slot="coordinates-module" className={`${styles.base} coordinates-module`}>
    <form className={toolbarStyles.base} aria-label="Coordenadas" onSubmit={event => { event.preventDefault(); convert() }}>
      <Input id={id + '-input'} aria-label="Coordenadas" className="technical-data coordinates-input" value={input} disabled={blocked}
        inputBudget={{ limit: MAX_COORDINATE_INPUT_LENGTH, onReject: setError }}
        aria-invalid={Boolean(error)} spellCheck={false} autoComplete="off"
        onChange={event => {
          if (blockedRef.current) return
          revision.current++
          setInput(event.target.value)
        }} />
      <RadarButton appearance="default" active={automatic} onToggle={toggleAutomatic} disabled={blocked} />
      <Button aria-label="Copiar coordenadas" title="Copiar" disabled={blocked || !input} onClick={() => { void copyRow(input) }}><Copy aria-hidden="true" /></Button>
      <Button aria-label="Borrar coordenadas" disabled={blocked} onClick={() => confirmClear('coordinatesClear', clear)}><Trash aria-hidden="true" /></Button>
    </form>
    <dl ref={resultsRef} className="coordinates-results">
      {shown.map(row => {
        if (row.format === 'UTM ED50') return <div key={row.format} {...placeProps(row.format)}>
          <dt title={help(row.format)}><label htmlFor={id + '-ed50'}>{COORDINATE_ROW_INFO[row.format].label}</label></dt>
          <dd className="technical-data">
            {/* Empty field: the current point in ED50 shows as its placeholder (grey); typing converts the other way. */}
            <input id={id + '-ed50'} className="coordinates-ed50" value={ed50Text} placeholder={ed50Point ?? '—'} disabled={blocked}
              style={ed50Text || ed50Point ? { flex: 'none', width: (ed50Text || ed50Point)!.length + 1 + 'ch' } : undefined}
              maxLength={MAX_COORDINATE_INPUT_LENGTH} spellCheck={false} autoComplete="off" onChange={event => enterEd50(event.target.value)} />
          </dd>
        </div>
        const available = row.value !== null
        // Only the value copies: the name does not.
        return <ContextMenu key={row.format} onOpenChange={open => {
          if (!open) return
          const selection = window.getSelection(), list = resultsRef.current
          setSelectedText(selection && list && !selection.isCollapsed && list.contains(selection.anchorNode) ? selection.toString() : '')
        }}><ContextMenuTrigger asChild disabled={blocked}><div {...placeProps(row.format)}>
          {/* Help on the name. The value shows its full text only when it is cut («…») or abbreviated (Maps, OsmAnd);
              MTN rows list the other overlapping sheets. */}
          <dt title={help(row.format)}>{COORDINATE_ROW_INFO[row.format].label}</dt>
          <dd className="technical-data" aria-label={'Resultado ' + COORDINATE_ROW_INFO[row.format].label} title={row.value !== null ? row.title : undefined}>
            <span className="coordinates-value" role={available ? 'button' : undefined}
              tabIndex={available && !blocked ? 0 : undefined} aria-label={available ? 'Copiar ' + COORDINATE_ROW_INFO[row.format].label : undefined}
              aria-disabled={available ? blocked : undefined}
              onPointerEnter={event => {
                const node = event.currentTarget
                const cut = row.value !== null && (row.preview !== undefined || node.scrollWidth > node.clientWidth)
                if (cut) node.title = row.value!; else node.removeAttribute('title')
              }} onClick={() => { if (available) void copyRow(row.value, row.url) }}
              onKeyDown={event => {
                if (available && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void copyRow(row.value, row.url) }
              }}>{row.value !== null ? row.preview ?? row.value : row.status ?? '—'}</span>
          </dd>
        </div></ContextMenuTrigger>
          <ContextMenuContent aria-label={COORDINATE_ROW_INFO[row.format].label}>
            {available && row.url && <ContextMenuItem onSelect={() => window.open(row.url, '_blank', 'noopener,noreferrer')}>Abrir enlace</ContextMenuItem>}
            {available && row.url && <ContextMenuSeparator />}
            <ContextMenuItem onSelect={selectAllResults}>Seleccionar todo</ContextMenuItem>
            {selectedText && <ContextMenuItem onSelect={() => { void copyRow(selectedText) }}>Copiar</ContextMenuItem>}
          </ContextMenuContent>
        </ContextMenu>
      })}
    </dl>
    {credits.length > 0 && <p className="coordinates-credits" title={credits.map(credit => credit.text + credit.producer).join(' · ')}>
      {credits.map((credit, index) => <Fragment key={credit.producer}>{index > 0 && ' · '}{credit.text}<a href={credit.href} target="_blank" rel="noopener noreferrer">{credit.producer}</a></Fragment>)}
    </p>}
    {clearDialog}
  </div>
}
