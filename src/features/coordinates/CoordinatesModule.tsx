import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InputGroup } from '@/components/ui/input-group'

import { toast } from '@/components/ui/sonner'
import { ClipboardPaste, Copy, Trash } from 'lucide-react'
import { RadarButton } from './RadarButton'
import type { RadarControl } from './RadarButton'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { copyText } from '../../platform/clipboard'
import { COORDINATE_INPUT_LENGTH_ERROR, MAX_COORDINATE_INPUT_LENGTH, parseCoordinate } from './parseCoordinate'
import { convertCoordinate, loadEd50Grids, toGeographic } from './convertCoordinate'
import { createGoogleMapsLink } from './googleMapsLink'
import { createOsmAndLink } from './osmandLink'
import { createPlusCode } from './plusCode'
import type { GeographicCoordinate } from './coordinateTypes'
import styles from './coordinates.module.css'
import { useSettings } from '../settings/useSettings'
import { mtnText, systemText, useMtnSheets } from './coordinateReference'

export function CoordinatesModule({ generation = 0, selectedCoordinate, onInputChange, radar }: { generation?: number; selectedCoordinate?: GeographicCoordinate; onInputChange?: (input: string, point: GeographicCoordinate | null) => void; radar: RadarControl }) {
  const id = useId(), revision = useRef(0)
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
    if (input.length > MAX_COORDINATE_INPUT_LENGTH) { setError(COORDINATE_INPUT_LENGTH_ERROR); return }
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
  useEffect(() => { void loadEd50Grids() }, [])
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
        if (value.length > MAX_COORDINATE_INPUT_LENGTH) { setError(COORDINATE_INPUT_LENGTH_ERROR); return }
        if (!parseCoordinate(value).ok) return
        revision.current++
        setEntry(entry => ({ ...entry, input: value })); setError(null)
      } catch {
        if (!cancelled) {
          unavailable = true
          if (current === revision.current) toast.error('No se pudo leer el portapapeles.', { notice: 'clipboardRead', id: noticeId })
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
        setError(COORDINATE_INPUT_LENGTH_ERROR)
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
    if (!parsed.ok) { setError(input.length > MAX_COORDINATE_INPUT_LENGTH ? parsed.error : 'No se reconoce la latitud y longitud'); return }
    setInput(parsed.normalizedInput)
    const unavailable = (['DD', 'DMS', 'DMM', 'UTM'] as const).map(format => convertCoordinate(parsed.coordinate, format)).find(result => !result.ok)
    if (unavailable && !unavailable.ok) toast.error(unavailable.error, { notice: 'coordinateUnavailable', id: noticeId })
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
      if (!blockedRef.current && current === revision.current) toast.error('No se pudo pegar. Pega las coordenadas manualmente.', { notice: 'clipboardPaste', id: noticeId })
    }
  }
  async function copyRow(value: string | null, url?: string) {
    if (blockedRef.current || value === null) return
    const current = ++revision.current
    const copied = await copyText(value)
    if (current !== revision.current) return
    if (copied) toast.success('Copiado.', { notice: 'copied', id: noticeId, description: value,
      action: url ? { label: 'Abrir', onClick: () => window.open(url, '_blank', 'noopener,noreferrer') } : undefined })
    else toast.error('No se pudo copiar.', { notice: 'copyError', id: noticeId })
  }
  const sheets = useMtnSheets(result?.coordinate ?? null)
  const mtn = sheets && mtnText(sheets)
  const rows: { format: string; value: string | null; preview?: string; url?: string; title?: string }[] = (['DD', 'DMS', 'DMM', 'UTM'] as const).map(format => {
    const conversion = result?.conversions.find(item => item.format === format)
    return { format, value: conversion?.ok ? conversion.text : null }
  })
  rows.splice(rows.findIndex(row => row.format === 'UTM') + 1, 0, { format: 'UTM ED50', value: null })
  rows.push({ format: 'Plus Code', value: result?.plusCode ?? null, url: result ? `https://plus.codes/${result.plusCode}` : undefined },
    { format: 'Maps', value: result?.link ?? null, url: result?.link, preview: 'www.google.com/maps/...' },
    { format: 'OsmAnd', value: result?.osmandLink ?? null, url: result?.osmandLink, preview: 'osmand.net/map/...' },
    { format: 'Sistema', value: result ? systemText(result.coordinate) : null, title: 'Sistema geodésico, huso UTM y declinación magnética (WMM2025)' },
    { format: 'MTN', value: mtn?.text ?? null, title: mtn?.names || undefined })
  // Order and visibility chosen in Configuración › Coordenadas.
  const shown = settings.coordinates.rows.filter(row => row.visible).flatMap(({ id }) => rows.filter(row => row.format === id))
  return <div data-slot="coordinates-module" className={`${styles.base} coordinates-module`}>
    <form onSubmit={event => { event.preventDefault(); convert() }}>
      <InputGroup>
        <Input id={id + '-input'} aria-label="Coordenadas" className="technical-data" value={input} disabled={blocked}
          inputBudget={{ limit: MAX_COORDINATE_INPUT_LENGTH, path: 'Coordenadas', onReject: setError }}
          aria-invalid={Boolean(error)} spellCheck={false} autoComplete="off"
          onChange={event => {
            if (blockedRef.current) return
            revision.current++
            setInput(event.target.value)
          }} />
        <RadarButton active={automatic} onToggle={toggleAutomatic} disabled={blocked} />
        <Button appearance="integrated" aria-label="Copiar coordenadas" title="Copiar" disabled={blocked || !input} onClick={() => { void copyRow(input) }}><Copy aria-hidden="true" /></Button>
        <Button appearance="integrated" aria-label="Pegar coordenadas" disabled={blocked} onClick={() => { void paste() }}><ClipboardPaste aria-hidden="true" /></Button>
        <Button appearance="integrated" aria-label="Borrar coordenadas" disabled={blocked} onClick={clear}><Trash aria-hidden="true" /></Button>
      </InputGroup>

    </form>
    <dl className="coordinates-results">
      {shown.map(row => {
        if (row.format === 'UTM ED50') return <div key={row.format}>
          <dt><label htmlFor={id + '-ed50'}>{row.format}</label></dt>
          <dd className="technical-data">
            <input id={id + '-ed50'} className="coordinates-ed50" value={ed50Text} placeholder="—" disabled={blocked}
              maxLength={MAX_COORDINATE_INPUT_LENGTH} spellCheck={false} autoComplete="off" onChange={event => enterEd50(event.target.value)} />
          </dd>
        </div>
        const available = row.value !== null
        return <div key={row.format} role={available ? 'button' : undefined}
          tabIndex={available && !blocked ? 0 : undefined} aria-label={available ? 'Copiar ' + row.format : undefined}
          aria-disabled={available ? blocked : undefined} onClick={() => { void copyRow(row.value, row.url) }}
          onKeyDown={event => {
            if (available && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void copyRow(row.value, row.url) }
          }}>
          <dt>{row.format}</dt>
          <dd className="technical-data" aria-label={'Resultado ' + row.format} title={row.title}>
            <span className="coordinates-value">{row.value !== null ? row.preview ?? row.value : '—'}</span>
          </dd>
        </div>
      })}
    </dl>
  </div>
}
