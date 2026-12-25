import { listKeyDown } from '@/hooks/listKeys'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent, RefObject } from 'react'
import { Flag, FlagTriangleRight, Focus, Palette, Tag, Trash, X } from 'lucide-react'
import * as L from 'leaflet'
import { Button } from '@/components/ui/button'
import { TitleClose } from '@/components/ui/title-close'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'

import type { MapMarker } from '../../domain/document/types'
import { MAX_MAP_LATITUDE } from './mapNavigation'
import { INPUT_BUDGETS } from '../../domain/input/inputBudgets'
import mapStyles from './map.module.css'
import drawingStyles from '../drawing/drawing.module.css'
import styles from './MapMarkers.module.css'

export function MapMarkers({ mapRef, navigationKey, markers, blocked, blockedRef, suppressSelection, menuId, open, selectedId, interactive, placing, onPlace, onClose, onEdit, onRemove, onSelect, onCenter }: {
  mapRef: RefObject<L.Map | null>
  navigationKey: string
  markers: MapMarker[]
  blocked: boolean
  blockedRef: RefObject<boolean>
  suppressSelection: RefObject<boolean>
  menuId: string
  open: boolean
  selectedId: string | null
  /** Plan: markers react only to the selection tool; the view tool ignores them. */
  interactive: boolean
  /** Placing mode: the next click on the map drops a marker. */
  placing: boolean
  onPlace: () => void
  onClose: () => void
  onEdit: (id: string, patch: Partial<Omit<MapMarker, 'id'>>) => boolean
  onRemove: (id: string) => void
  onSelect: (marker: MapMarker) => void
  onCenter: (marker: MapMarker) => void
}) {
  const callbacks = useRef({ onEdit, onSelect })
  const focusedMarker = useRef<string | null>(null)
  const colorInput = useRef<HTMLInputElement>(null)
  const listDrag = useRef<{ node: HTMLUListElement; pointerId: number; startY: number; scrollTop: number; scale: number; moved: boolean } | null>(null)
  const suppressListClick = useRef(false)
  useLayoutEffect(() => { callbacks.current = { onEdit, onSelect } }, [onEdit, onSelect])
  // Multiple selection («Seleccionar varias» in the right-click menu, or Mayús/Ctrl + click) shows the check boxes on the right;
  // the actions apply to every checked marker.
  const [selectionMode, setSelectionMode] = useState(false)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const panel = useRef<HTMLElement>(null)
  function endSelection() { setSelectionMode(false); setCheckedIds([]) }
  useOutsideDismiss(panel, selectionMode, endSelection)

  useEffect(() => {
    function release() {
      const current = listDrag.current
      listDrag.current = null
      if (!current) return
      delete current.node.dataset.dragging
      if (current.node.hasPointerCapture(current.pointerId)) current.node.releasePointerCapture(current.pointerId)
    }
    function interrupt(event: globalThis.PointerEvent) {
      const current = listDrag.current
      if (!current || current.pointerId === event.pointerId) return
      suppressListClick.current = true
      release()
    }
    function end(event: globalThis.PointerEvent) {
      if (listDrag.current?.pointerId === event.pointerId) {
        if (event.type === 'pointercancel') suppressListClick.current = true
        release()
      }
    }
    document.addEventListener('pointerdown', interrupt, true)
    document.addEventListener('pointerup', end)
    document.addEventListener('pointercancel', end)
    return () => {
      document.removeEventListener('pointerdown', interrupt, true)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', end)
      release()
    }
  }, [open])

  function startListScroll(event: PointerEvent<HTMLUListElement>) {
    if (blockedRef.current || !event.isPrimary || event.button !== 0) return
    suppressListClick.current = false
    const node = event.currentTarget
    // Leave text selection in the name being edited and the native scrollbar to the browser.
    if (event.target === node || event.target === document.activeElement) return
    if (node.scrollHeight <= node.clientHeight) return
    event.stopPropagation()
    listDrag.current = { node, pointerId: event.pointerId, startY: event.clientY, scrollTop: node.scrollTop,
      scale: node.offsetHeight ? node.getBoundingClientRect().height / node.offsetHeight || 1 : 1, moved: false }
  }
  function finishListScroll(event: PointerEvent<HTMLUListElement>) {
    const current = listDrag.current
    if (!current || current.pointerId !== event.pointerId) return
    listDrag.current = null
    delete current.node.dataset.dragging
    if (current.node.hasPointerCapture(event.pointerId)) current.node.releasePointerCapture(event.pointerId)
  }
  function moveListScroll(event: PointerEvent<HTMLUListElement>) {
    const current = listDrag.current
    if (!current || current.pointerId !== event.pointerId) return
    if (blockedRef.current) { suppressListClick.current = true; finishListScroll(event); return }
    const delta = event.clientY - current.startY
    if (!current.moved && Math.abs(delta) < 4) return
    event.preventDefault(); event.stopPropagation()
    if (!current.moved) {
      current.moved = true
      suppressListClick.current = true
      current.node.dataset.dragging = 'true'
      current.node.setPointerCapture(event.pointerId)
    }
    current.node.scrollTop = current.scrollTop - delta / current.scale
  }

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const group = L.layerGroup().addTo(map)
    const disposers: (() => void)[] = []
    let drag: { marker: L.Marker; element: HTMLElement; pointerId: number; origin: L.LatLng; start: L.Point; moved: boolean } | null = null
    function cancel() {
      const current = drag
      drag = null
      if (!current) return
      current.marker.setLatLng(current.origin)
      if (current.element.hasPointerCapture(current.pointerId)) current.element.releasePointerCapture(current.pointerId)
    }
    // A second pointer anywhere cancels the pending marker move without saving it.
    function interrupt(event: globalThis.PointerEvent) {
      if (drag && event.pointerId !== drag.pointerId) cancel()
    }
    document.addEventListener('pointerdown', interrupt, true)
    for (const item of markers) {
      let skipClick = false
      const flag = document.createElement('span')
      flag.className = 'map-marker-flag'
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      // Lucide flag-triangle-right: light halo, then the flag filled with the marker colour and a dark outline.
      svg.setAttribute('viewBox', '0 0 24 24')
      svg.setAttribute('aria-hidden', 'true')
      const shape = 'M6 22V2.8a.8.8 0 0 1 1.17-.71l11.38 5.69a.8.8 0 0 1 0 1.44L6 15.5'
      const halo = document.createElementNS(svg.namespaceURI, 'path')
      halo.setAttribute('d', shape)
      halo.setAttribute('fill', 'none')
      halo.setAttribute('style', 'stroke: var(--color-map-flag-pole)')
      halo.setAttribute('stroke-width', '4')
      halo.setAttribute('stroke-linecap', 'round')
      halo.setAttribute('stroke-linejoin', 'round')
      const cloth = document.createElementNS(svg.namespaceURI, 'path')
      cloth.setAttribute('d', shape)
      cloth.setAttribute('fill', item.color)
      cloth.setAttribute('style', 'stroke: var(--color-map-flag-outline)')
      cloth.setAttribute('stroke-width', '2')
      cloth.setAttribute('stroke-linecap', 'round')
      cloth.setAttribute('stroke-linejoin', 'round')
      svg.append(halo, cloth)
      flag.append(svg)
      const marker = L.marker([item.latitude, item.longitude], {
        icon: L.divIcon({ className: 'map-marker', html: flag, iconSize: [28, 28], iconAnchor: [7, 26], tooltipAnchor: [7, -22] }),
        alt: item.name || 'Marcador', keyboard: interactive, interactive, bubblingMouseEvents: false,
        zIndexOffset: 400,
      }).addTo(group)
      const label = document.createElement('span')
      label.textContent = item.name || 'Marcador'
      marker.bindTooltip(label, { direction: 'top', className: 'map-marker-label', permanent: Boolean(item.labelVisible) })
      marker.on('click', () => {
        if (skipClick) { skipClick = false; return }
        if (!blockedRef.current && !suppressSelection.current) callbacks.current.onSelect(item)
      })
      const element = marker.getElement()
      if (!element) continue
      if (!interactive) { element.style.pointerEvents = 'none'; disposers.push(() => { marker.unbindTooltip(); marker.off() }); continue }
      element.setAttribute('aria-label', item.name || 'Marcador')
      element.dataset.markerId = item.id
      if (focusedMarker.current === item.id) { element.focus({ preventScroll: true }); focusedMarker.current = null }
      function down(event: globalThis.PointerEvent) {
        if (blockedRef.current || suppressSelection.current || event.button !== 0) return
        event.preventDefault(); event.stopPropagation()
        cancel()
        drag = { marker, element: element!, pointerId: event.pointerId, origin: marker.getLatLng(), start: map!.mouseEventToContainerPoint(event), moved: false }
        element!.setPointerCapture(event.pointerId)
      }
      function move(event: globalThis.PointerEvent) {
        if (!drag || drag.pointerId !== event.pointerId) return
        if (blockedRef.current || suppressSelection.current) { cancel(); return }
        const delta = map!.mouseEventToContainerPoint(event).subtract(drag.start)
        if (!drag.moved && delta.distanceTo(L.point(0, 0)) < 3) return
        drag.moved = true
        const point = map!.containerPointToLatLng(map!.latLngToContainerPoint(drag.origin).add(delta)).wrap()
        marker.setLatLng([Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, point.lat)), point.lng])
      }
      function up(event: globalThis.PointerEvent) {
        if (!drag || drag.pointerId !== event.pointerId) return
        if (blockedRef.current || suppressSelection.current) { cancel(); return }
        const current = drag
        drag = null
        if (element!.hasPointerCapture(event.pointerId)) element!.releasePointerCapture(event.pointerId)
        const point = marker.getLatLng().wrap()
        skipClick = current.moved
        if (current.moved && !callbacks.current.onEdit(item.id, { latitude: point.lat, longitude: point.lng })) {
          marker.setLatLng(current.origin)
          return
        }
        callbacks.current.onSelect({ ...item, latitude: point.lat, longitude: point.lng })
      }
      function lost(event: globalThis.PointerEvent) { if (drag?.pointerId === event.pointerId) cancel() }
      function key(event: KeyboardEvent) {
        if (event.key === 'Escape') { cancel(); return }
        const offsets: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }
        const offset = offsets[event.key]
        if (!offset || blockedRef.current || suppressSelection.current) return
        event.preventDefault(); event.stopPropagation()
        const point = map!.containerPointToLatLng(map!.latLngToContainerPoint(marker.getLatLng()).add(L.point(offset))).wrap()
        const patch = { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, point.lat)), longitude: point.lng }
        if (callbacks.current.onEdit(item.id, patch)) callbacks.current.onSelect({ ...item, ...patch })
      }
      element.addEventListener('pointerdown', down)
      element.addEventListener('pointermove', move)
      element.addEventListener('pointerup', up)
      element.addEventListener('pointercancel', lost)
      element.addEventListener('lostpointercapture', lost)
      element.addEventListener('keydown', key)
      disposers.push(() => {
        if (element === document.activeElement) focusedMarker.current = item.id
        element.removeEventListener('pointerdown', down)
        element.removeEventListener('pointermove', move)
        element.removeEventListener('pointerup', up)
        element.removeEventListener('pointercancel', lost)
        element.removeEventListener('lostpointercapture', lost)
        element.removeEventListener('keydown', key)
        // Before off(): the tooltip closes through the marker's own remove handler.
        marker.unbindTooltip()
        marker.off()
      })
    }
    return () => {
      cancel()
      document.removeEventListener('pointerdown', interrupt, true)
      disposers.forEach(dispose => dispose())
      group.remove()
    }
  }, [mapRef, navigationKey, markers, blocked, blockedRef, suppressSelection, interactive])

  const selectedMarker = markers.find(marker => marker.id === selectedId)
  const checked = markers.filter(marker => checkedIds.includes(marker.id))
  const targets = selectionMode ? checked : selectedMarker ? [selectedMarker] : []
  const lead = targets[0]
  if (!open) return null
  return <aside ref={panel} id={menuId} className={`${mapStyles.panel} ${styles.base} map-markers-menu`} aria-labelledby={`${menuId}-title`} onKeyDown={event => {
    // Esc: first leaves the multiple selection, then closes the panel; Supr deletes the selected markers (not while typing a name).
    if (event.key === 'Escape' && selectionMode) { event.preventDefault(); event.stopPropagation(); endSelection(); return }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); return }
    listKeyDown(event, { remove: () => { if (!blocked && lead) { targets.forEach(marker => onRemove(marker.id)); if (selectionMode) endSelection() } } })
  }}>
    <div className={`${mapStyles.panelHeading} map-markers-heading`}>
      <span className={drawingStyles.headingIcon} role="img" aria-label="Marcadores" title="Marcadores"><Flag aria-hidden="true" /></span>
      <span id={`${menuId}-title`}>Marcadores</span>
      <TitleClose label="Cerrar Marcadores" disabled={blocked} onClose={onClose} />
    </div>
    <div className={`${mapStyles.panelActions} map-marker-actions`} role="group" aria-label={selectedMarker ? 'Controles de ' + (selectedMarker.name || 'marcador') : 'Controles del marcador seleccionado'}>
      <Button className={mapStyles.panelTool} aria-label="Agregar marcador" aria-pressed={placing} title="Agregar marcador" disabled={blocked}
        onClick={onPlace}><FlagTriangleRight aria-hidden="true" /></Button>
      <Button className={mapStyles.panelTool} aria-label={lead?.labelVisible ? 'Ocultar etiqueta del marcador' : 'Mostrar etiqueta del marcador'} aria-pressed={Boolean(lead?.labelVisible)}
        title={lead?.labelVisible ? 'Ocultar etiqueta' : 'Mostrar etiqueta'} disabled={blocked || !lead}
        onClick={() => { if (lead) { const labelVisible = !lead.labelVisible; targets.forEach(marker => onEdit(marker.id, { labelVisible })) } }}><Tag aria-hidden="true" /></Button>
      <span className={`${mapStyles.colorControl} map-color-control`}>
        <Button className={mapStyles.panelTool} aria-label="Elegir color del marcador seleccionado" title="Color" disabled={blocked || !lead}
          onClick={() => colorInput.current?.click()}><Palette aria-hidden="true" /></Button>
        {lead && <input key={lead.id} ref={colorInput} type="color" aria-label={'Color de ' + (lead.name || 'marcador')}
          value={lead.color} disabled={blocked} tabIndex={-1}
          onChange={event => { const color = event.target.value.toUpperCase(); targets.forEach(marker => onEdit(marker.id, { color })) }} />}
      </span>
      <Button className={mapStyles.panelTool} aria-label="Centrar marcador seleccionado" title="Centrar" disabled={blocked || targets.length !== 1}
        onClick={() => { if (lead) onCenter(lead) }}><Focus aria-hidden="true" /></Button>
      <Button className={mapStyles.panelTool} aria-label="Borrar marcador seleccionado" title="Borrar" disabled={blocked || !lead}
        onClick={() => { targets.forEach(marker => onRemove(marker.id)); if (selectionMode) endSelection() }}><Trash aria-hidden="true" /></Button>
      {selectionMode && <div className="map-markers-selection">
        <label><Checkbox aria-label="Todos" checked={markers.length > 0 && checked.length === markers.length} disabled={blocked || !markers.length}
          onCheckedChange={next => setCheckedIds(next ? markers.map(marker => marker.id) : [])} />Todos</label>
        <Button aria-label="Salir de selección múltiple" title="Salir de selección múltiple" disabled={blocked} onClick={endSelection}><X aria-hidden="true" /></Button>
      </div>}
    </div>
    {!markers.length && <p className="map-notice">No hay marcadores.</p>}
    <ul className="map-markers" aria-label="Lista de marcadores" onPointerDown={startListScroll} onPointerMove={moveListScroll} onPointerUp={finishListScroll}
      onPointerCancel={event => { if (listDrag.current?.pointerId === event.pointerId) suppressListClick.current = true; finishListScroll(event) }}
      onLostPointerCapture={event => { if (event.target === event.currentTarget) finishListScroll(event) }} onClickCapture={event => {
        if (suppressListClick.current && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); suppressListClick.current = false }
      }}>
      {markers.map((marker, index) => <ContextMenu key={marker.id}><ContextMenuTrigger asChild disabled={blocked}><li className="map-marker-row" data-selected={marker.id === selectedMarker?.id}
        onPointerDown={event => {
          // Mayús or Ctrl + click: multiple selection, adding the marker or taking it out (the name is not edited).
          if (blocked || event.button !== 0 || !(event.shiftKey || event.ctrlKey || event.metaKey)) return
          event.preventDefault()
          setSelectionMode(true); onSelect(marker)
          setCheckedIds(ids => ids.includes(marker.id) ? ids.filter(id => id !== marker.id) : [...ids, marker.id])
        }}>
        {/* Names are edited in place; focusing a name selects its marker. */}
        <Input className="map-marker-name" aria-label={`Nombre del marcador ${index + 1}`} value={marker.name} data-selected={marker.id === selectedMarker?.id}
          placeholder="Marcador" maxLength={INPUT_BUDGETS.gpxNameCharacters} disabled={blocked} onFocus={() => { if (marker.id !== selectedMarker?.id) onSelect(marker) }}
          onChange={event => onEdit(marker.id, { name: event.target.value })} onKeyDown={event => {
            if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.currentTarget.blur() }
          }} />
        {selectionMode && <Checkbox aria-label={`Incluir ${marker.name || 'marcador'} en selección múltiple`} checked={checkedIds.includes(marker.id)} disabled={blocked}
          onCheckedChange={next => setCheckedIds(ids => next ? [...ids.filter(id => id !== marker.id), marker.id] : ids.filter(id => id !== marker.id))} />}
      </li></ContextMenuTrigger>
        <ContextMenuContent>{selectionMode
          ? <ContextMenuItem onSelect={endSelection}>Salir de selección múltiple</ContextMenuItem>
          : <ContextMenuItem onSelect={() => { setSelectionMode(true); setCheckedIds([marker.id]); onSelect(marker) }}>Seleccionar varias</ContextMenuItem>}
        </ContextMenuContent></ContextMenu>)}
    </ul>
  </aside>
}
