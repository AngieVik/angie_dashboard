import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'

import { notify, toast } from '@/components/ui/sonner'
import { ClipboardPaste, Copy, Trash } from 'lucide-react'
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

// Licence credit after a value, only the text its licence asks for: IGN «<product> CC-BY 4.0 ign.es», producer linked (same window, like the map credits).
// A credit without licence text (public-domain WMM2025) links its own name, followed by the month it applies to.
// Credit links open in a new tab, so the app stays open.
const IGN_SITE = { href: 'https://www.ign.es/', label: 'ign.es' }
const stop = (event: { stopPropagation: () => void }) => event.stopPropagation()
function Credit({ text, link = IGN_SITE, after }: { text?: string; link?: { href: string; label: string }; after?: string }) {
  return <>{text && text + ' '}<a href={link.href} target="_blank" rel="noopener noreferrer" onClick={stop} onKeyDown={stop}>{link.label}</a>{after && ' ' + after}</>
}
const WMM_LINK = { href: 'https://www.ncei.noaa.gov/products/world-magnetic-model', label: 'WMM2025' }

// Width from which the results go in two columns without cutting their data or credits, in em so it follows the text size and the module zoom.
// The opening size (650px, less its borders) has to reach it.
const TWO_COLUMNS_WIDTH = 49.5

export function CoordinatesModule({ generation = 0, selectedCoordinate, onInputChange, radar }: { generation?: number; selectedCoordinate?: GeographicCoordinate; onInputChange?: (input: string, point: GeographicCoordinate | null) => void; radar: RadarControl }) {
  const id = useId(), revision = useRef(0)
  const [clearDialog, confirmClear] = useConfirmDialog()
  const noticeId = id + '-clipboard'
  const { blocked, blockedRef } = useViewportInteraction()
  const selectedInput = selectedCoordinate ? `${selectedCoordinate.latitude.toFixed(6)}, ${selectedCoordinate.longitude.toFixed(6)}` : ''
  const [entry, setEntry] = useState({ selection: selectedCoordinate, input: '', generation, automatic: false })
  const input = entry.input
  const automatic = radar.active
  const receivedCoordinate = automatic ? selectedCoordinate : undefined
  const baselineClipboard = useRef<(() => void) | null>(null)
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
  // Selection changes and edits invalidate clipboard operations still in flight.
  useLayoutEffect(() => { revision.current++ }, [generation, automatic, receivedCoordinate, input])
  useLayoutEffect(() => { if (receivedCoordinate) baselineClipboard.current?.() }, [receivedCoordinate])
  useLayoutEffect(() => { onInputChange?.(input, result?.coordinate ?? null) }, [input, result, automatic, onInputChange])
  useEffect(() => () => { toast.dismiss(noticeId); revision.current++ }, [generation, noticeId])
  useEffect(() => {
    if (!automatic) return
    let cancelled = false, reading = false, unavailable = false
    let previous: string | undefined
    async function readClipboard(accept = true) {
      if (cancelled || reading || unavailable || blockedRef.current || document.visibilityState !== 'visible' || !document.hasFocus()) return
      reading = true
      const current = revision.current
      try {
        const value = await navigator.clipboard.readText()
        if (cancelled) return
        const changed = value !== previous
        previous = value
        if (!accept || !changed || current !== revision.current || blockedRef.current) return
        if (value.length > MAX_COORDINATE_INPUT_LENGTH) { setError(COORDINATE_INPUT_LENGTH_ERROR, TEXT_LIMIT_DETAIL); return }
        if (!parseCoordinate(value).ok) return
        revision.current++
        setEntry(entry => ({ ...entry, input: value })); setError(null)
      } catch {
        if (!cancelled) {
          unavailable = true
          if (current === revision.current) notify('clipboardRead', {}, { id: noticeId })
        }
      } finally { reading = false }
    }
    const baseline = () => { void readClipboard(false) }
    baselineClipboard.current = baseline
    const refresh = () => { void readClipboard() }
    const clipboardChanged = () => { previous = undefined; refresh() }
    const pasted = (event: ClipboardEvent) => {
      const value = event.clipboardData?.getData('text/plain')
      if (blockedRef.current || !value) return
      if (value.length > MAX_COORDINATE_INPUT_LENGTH) {
        if (event.target instanceof HTMLElement && event.target.id === id + '-input') event.preventDefault()
        setError(COORDINATE_INPUT_LENGTH_ERROR, TEXT_LIMIT_DETAIL)
        return
      }
      if (!parseCoordinate(value).ok) return
      if (event.target instanceof HTMLElement && event.target.id === id + '-input') event.preventDefault()
      previous = value
      revision.current++
      setEntry(entry => ({ ...entry, input: value })); setError(null)
    }
    refresh()
    const timer = setInterval(refresh, 750)
    window.addEventListener('focus', refresh)
    navigator.clipboard?.addEventListener('clipboardchange', clipboardChanged)
    document.addEventListener('visibilitychange', refresh)
    document.addEventListener('paste', pasted)
    return () => {
      cancelled = true
      if (baselineClipboard.current === baseline) baselineClipboard.current = null
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      navigator.clipboard?.removeEventListener('clipboardchange', clipboardChanged)
      document.removeEventListener('visibilitychange', refresh)
      document.removeEventListener('paste', pasted)
    }
  }, [automatic, generation, blockedRef, setError, id, noticeId])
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
  async function paste() {
    if (blockedRef.current) return
    const current = ++revision.current
    try {
      const value = await navigator.clipboard.readText()
      if (blockedRef.current || current !== revision.current) return
      setInput(value)
    } catch {
      if (!blockedRef.current && current === revision.current) notify('clipboardPaste', {}, { id: noticeId })
    }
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
  const sheet = (series: 'mtn50' | 'mtn25', field: MtnField | null) => field && { value: `${field.number} · ${field.name}`, title: field.title,
    credit: `${series.toUpperCase()} CC-BY 4.0` }
  const zone = utmZone(point)
  const ed50Point = point ? toEd50Utm(point) : null
  // credit: licence and attribution after the value, ending in the producer's link (the row still copies only its value).
  const rows: { format: CoordinateRow; value: string | null; preview?: string; url?: string; title?: string; status?: string; credit?: string; creditLink?: { href: string; label: string }; creditAfter?: string }[] = (['DD', 'DMS', 'DMM', 'UTM'] as const).map(format => {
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
    { format: 'Declinación', value: declinationText(point), creditLink: WMM_LINK, creditAfter: declinationMonth() },
    { format: 'Convergencia', value: convergenceText(point) },
    { format: 'MTN50', value: null, ...sheet('mtn50', mtn.mtn50) },
    { format: 'MTN25', value: null, ...sheet('mtn25', mtn.mtn25) },
    { format: 'Municipio', value: municipality.value?.text ?? null, status: status(municipality), credit: municipality.value?.credit },
    { format: 'Altitud', value: elevation.value !== null ? formatElevation(Math.round(elevation.value), settings.formats.units) : null, status: status(elevation),
      credit: 'MDT05 CC-BY 4.0' })
  // Order and visibility chosen in Configuración › Coordenadas.
  const shown = settings.coordinates.rows.filter(row => row.visible).flatMap(({ id }) => rows.filter(row => row.format === id))
  const places = placeCoordinateRows(shown.map(row => row.format))
  const placeProps = (row: CoordinateRow) => {
    const place = places.get(row)!
    return { 'data-column': place.column, 'data-half': place.half, style: { '--coordinates-line': place.line } as CSSProperties }
  }
  // Context menu of the results: clicking a value already copies it, so the menu only opens links and selects/copies text.
  const resultsRef = useRef<HTMLDListElement>(null)
  // One or two columns by the width available. An attribute, not a container query: «Ajustar al contenido» measures without containers and must keep the columns.
  useLayoutEffect(() => {
    const list = resultsRef.current, base = list?.parentElement, field = base?.querySelector('.coordinates-input')
    if (!list || !base || !field) return
    const sync = () => list.toggleAttribute('data-two-columns', base.clientWidth >= TWO_COLUMNS_WIDTH * parseFloat(getComputedStyle(base).fontSize))
    sync()
    // The field's width follows the module zoom, which changes the text size and not the module's width.
    const observer = new ResizeObserver(sync)
    observer.observe(base); observer.observe(field)
    return () => observer.disconnect()
  }, [])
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
      <Button aria-label="Pegar coordenadas" disabled={blocked} onClick={() => { void paste() }}><ClipboardPaste aria-hidden="true" /></Button>
      <Button aria-label="Borrar coordenadas" disabled={blocked} onClick={() => confirmClear('coordinatesClear', clear)}><Trash aria-hidden="true" /></Button>
    </form>
    <dl ref={resultsRef} className="coordinates-results">
      {shown.map(row => {
        if (row.format === 'UTM ED50') return <div key={row.format} {...placeProps(row.format)}>
          <dt title={COORDINATE_ROW_INFO[row.format].help}><label htmlFor={id + '-ed50'}>{COORDINATE_ROW_INFO[row.format].label}</label></dt>
          <dd className="technical-data">
            {/* Empty field: the current point in ED50 shows as its placeholder (grey); typing converts the other way. */}
            <input id={id + '-ed50'} className="coordinates-ed50" value={ed50Text} placeholder={ed50Point ?? '—'} disabled={blocked}
              style={ed50Text || ed50Point ? { flex: 'none', width: (ed50Text || ed50Point)!.length + 1 + 'ch' } : undefined}
              maxLength={MAX_COORDINATE_INPUT_LENGTH} spellCheck={false} autoComplete="off" onChange={event => enterEd50(event.target.value)} />
            {/* The conversion uses the IGN NTv2 grids: credited while it shows a value. */}
            {(ed50Text || ed50Point) && <span className="coordinates-credit"><Credit text="PENR2009/BALR2009 CC-BY 4.0" /></span>}
          </dd>
        </div>
        const available = row.value !== null
        // Only the value copies: the name and the licence credit do not.
        return <ContextMenu key={row.format} onOpenChange={open => {
          if (!open) return
          const selection = window.getSelection(), list = resultsRef.current
          setSelectedText(selection && list && !selection.isCollapsed && list.contains(selection.anchorNode) ? selection.toString() : '')
        }}><ContextMenuTrigger asChild disabled={blocked}><div {...placeProps(row.format)}>
          {/* Help on the name. The value shows its full text only when it is cut («…») or abbreviated (Maps, OsmAnd);
              MTN rows list the other overlapping sheets. */}
          <dt title={COORDINATE_ROW_INFO[row.format].help}>{COORDINATE_ROW_INFO[row.format].label}</dt>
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
            {row.value !== null && (row.credit || row.creditLink) && <span className="coordinates-credit"><Credit text={row.credit} link={row.creditLink} after={row.creditAfter} /></span>}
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
    {clearDialog}
  </div>
}
