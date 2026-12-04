import { useEffect, useLayoutEffect, useRef } from 'react'
import * as L from 'leaflet'
import type { DocumentElement, GeographicPosition, PlanPin, Position } from '../../domain/document/types'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { pinTextFontSize } from '../elements/pinText'
import { getPinBox, ICON_CATALOG } from '../elements/iconCatalog'
import { getPinAnchorPoint, getPinNameLayout, pinNameLines, PIN_NAME_COLORS, pinTransform } from '../elements/pinPresentation'
import { clampPinSize, pinBaseLength, pinScreenScale, pinShape, pinSizeForLength } from '../elements/pinSize'
import { MAX_MAP_LATITUDE } from '../map/mapNavigation'
import { useMapSurface } from '../map/MapSurfaceContext'
import type { PlanMode } from './planTypes'

export function PlanPins({ navigationKey, elements, pins, mode, selected: selection, moving, onSelect, onEdit, onMove, onNameMove, onSize }: {
  navigationKey: string
  elements: DocumentElement[]
  pins: PlanPin[]
  mode: PlanMode
  /** Selected pins (one, or several with figures and strokes). */
  selected: string[]
  /** Where the selected pins go while the selection group moves or turns. */
  moving: Map<string, GeographicPosition> | null
  /** `additive`: Ctrl + click adds the pin to the selection or takes it out; `moved`: after dragging it. */
  onSelect: (id: string, options?: { additive?: boolean; moved?: boolean }) => void
  onEdit: (id: string) => void
  onMove: (id: string, point: GeographicPosition) => boolean
  onNameMove: (id: string, offset: Position) => boolean
  onSize: (id: string, size: number) => boolean
}) {
  const { mapRef, suppressSelection } = useMapSurface()
  const { blocked, blockedRef } = useViewportInteraction()
  const { scale: zoom } = useModuleZoom()
  const selectionKey = selection.join()
  const callbacks = useRef({ selection, onSelect, onEdit, onMove, onNameMove, onSize })
  const renderedPins = useRef(new Map<string, L.Marker>())
  const focusedPin = useRef<{ id: string; part: 'pin' | 'name' | 'resize' } | null>(null)
  useLayoutEffect(() => { callbacks.current = { selection, onSelect, onEdit, onMove, onNameMove, onSize } }, [selection, onSelect, onEdit, onMove, onNameMove, onSize])
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const group = L.layerGroup().addTo(map)
    const rendered = renderedPins.current
    const disposers: (() => void)[] = []
    const enabled = mode === 'select' && !blocked
    const pointers = new Set<number>()
    let interrupted = false
    let drag: {
      kind: 'move' | 'name' | 'resize'; marker: L.Marker; node: HTMLElement; pointerId: number
      origin: L.LatLng; start: L.Point; moved: boolean; scale: number; nameOffset: Position
      nextScale: number | null; nextNameOffset: Position | null; reset: () => void
    } | null = null
    function cancel() {
      const current = drag
      drag = null
      if (!current) return
      current.marker.setLatLng(current.origin)
      current.reset()
      if (current.node.hasPointerCapture(current.pointerId)) current.node.releasePointerCapture(current.pointerId)
    }
    function interrupt(event: globalThis.PointerEvent) {
      if (event.pointerType === 'touch') pointers.add(event.pointerId)
      if (pointers.size > 1 || drag && event.pointerId !== drag.pointerId) { interrupted = true; cancel() }
    }
    function release(event: globalThis.PointerEvent) {
      pointers.delete(event.pointerId)
      if (!pointers.size) interrupted = false
      if (event.type === 'pointercancel') cancel()
    }
    document.addEventListener('pointerdown', interrupt, true)
    document.addEventListener('pointerup', release, true)
    document.addEventListener('pointercancel', release, true)
    window.addEventListener('blur', cancel)
    map.on('movestart zoomstart', cancel)
    for (const pin of pins) {
      const resource = elements.find(element => element.id.toLowerCase() === pin.elementId.toLowerCase())
      if (!pin.visible || !resource) continue
      const element = resource
      // The pin is built at the current map zoom: `factor` is screen px per base unit (metres or px, with
      // the limits); `mapScale` follows later zooms as a ratio, and resizing is a ratio `scale` of `factor`.
      const origin = L.latLng(pin.latitude, pin.longitude), buildZoom = map.getZoom()
      const pixelsPerMetre = 1 / Math.max(Number.EPSILON, map.distance(origin, map.unproject(map.project(origin).add([1, 0]))))
      const metresAt = (mapZoom: number) => pixelsPerMetre * map!.getZoomScale(mapZoom, buildZoom)
      const factor = pinScreenScale(element.visual, pixelsPerMetre, zoom)
      const zoomRatio = (mapZoom: number) => pinScreenScale(element.visual, metresAt(mapZoom), zoom) / factor
      const shape = (scale = 1) => pinShape(element.visual, scale)
      const box = getPinBox(shape())
      const anchor = getPinAnchorPoint(shape(), element.pinAnchor)
      let mapScale = 1
      const content = document.createElement('div')
      content.className = 'plan-pin-content'
      content.style.transform = `scale(${mapScale})`
      content.style.transformOrigin = `${anchor.x * factor}px ${anchor.y * factor}px`
      const selected = callbacks.current.selection.includes(element.id)
      content.dataset.selected = String(selected)
      // With several selected, the group mark resizes nothing: no handle.
      content.dataset.group = String(selected && callbacks.current.selection.length > 1)
      content.dataset.enabled = String(enabled)
      content.style.pointerEvents = enabled ? 'auto' : 'none'
      const textSize = element.visual.type === 'emoji' ? pinTextFontSize(element.visual.value) : 0
      const visual = document.createElement(element.visual.type === 'asset' ? 'img' : 'span')
      visual.className = 'plan-pin-visual'
      visual.style.transform = pinTransform(element.visual)
      visual.setAttribute('aria-hidden', 'true')
      if (visual instanceof HTMLImageElement && element.visual.type === 'asset') {
        visual.src = ICON_CATALOG[element.visual.assetId].path
        visual.alt = ''
        visual.draggable = false
      } else if (element.visual.type === 'emoji') {
        visual.textContent = element.visual.value
        visual.style.fontSize = `${textSize * factor}px`
      }
      content.append(visual)
      function nameLayout(scale = 1) {
        return getPinNameLayout({ ...element, visual: shape(scale) })
      }
      let name: HTMLButtonElement | null = null
      function positionName(offset: Position) {
        if (!name) return
        name.style.left = `calc(50% + ${offset.x * factor}px)`
        name.style.top = `calc(50% + ${offset.y * factor}px)`
      }
      if (!element.nameHidden) {
        name = document.createElement('button')
        name.type = 'button'
        name.className = 'plan-pin-name'
        name.disabled = !enabled
        name.setAttribute('aria-label', 'Mover nombre de ' + element.name)
        name.setAttribute('aria-pressed', String(selected))
        name.textContent = pinNameLines(element.name).join('\n')
        const theme = PIN_NAME_COLORS[element.nameColor ?? 'dark']
        positionName(nameLayout().offset)
        const layout = nameLayout()
        name.style.fontSize = `${layout.fontSize * factor}px`
        name.style.padding = `${layout.padding.block * factor}px ${layout.padding.inline * factor}px`
        name.style.backgroundColor = theme.backgroundColor
        name.style.color = theme.color
        content.append(name)
      }
      const resizeHandle = document.createElement('button')
      resizeHandle.type = 'button'
      resizeHandle.className = 'plan-pin-resize'
      resizeHandle.disabled = !enabled
      resizeHandle.setAttribute('aria-label', 'Redimensionar ' + element.name)
      content.append(resizeHandle)
      // Mantén el tirador alcanzable cuando el zoom geográfico haga que el pin sea pequeño.
      resizeHandle.style.transform = `scale(${1 / mapScale})`
      // Punto de coordenadas del pin seleccionado: la misma cruz que en el editor, a tamaño fijo en pantalla.
      const anchorMark = document.createElement('span')
      anchorMark.className = 'plan-pin-anchor'
      anchorMark.setAttribute('aria-hidden', 'true')
      anchorMark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>'
      function placeAnchorMark(point: { x: number; y: number }) {
        anchorMark.style.left = `${point.x * factor}px`
        anchorMark.style.top = `${point.y * factor}px`
      }
      // About half the pin's long side on screen, between 8 and 16 px, so it never hides a small pin.
      function sizeAnchorMark() {
        const side = Math.max(8, Math.min(16, factor * mapScale * pinBaseLength(element.visual) / 2))
        anchorMark.style.width = anchorMark.style.height = `${side}px`
        anchorMark.style.transform = `scale(${1 / mapScale})`
      }
      placeAnchorMark(anchor)
      sizeAnchorMark()
      content.append(anchorMark)
      const marker = L.marker([pin.latitude, pin.longitude], {
        icon: L.divIcon({ className: 'plan-pin', html: content, iconSize: [box.width * factor, box.height * factor], iconAnchor: [anchor.x * factor, anchor.y * factor] }),
        interactive: enabled, keyboard: enabled, bubblingMouseEvents: false, zIndexOffset: selected ? 700 : 500,
      }).addTo(group)
      rendered.set(element.id, marker)
      const node = marker.getElement()
      if (!node) continue
      node.setAttribute('role', 'group')
      node.setAttribute('aria-label', element.name + (element.isUnit && element.operational.status ? ' · ' + element.operational.status : ''))
      // Solo el contenido escalado debería recibir clics, no el recuadro marcador sin escalar.
      node.style.pointerEvents = 'none'
      node.tabIndex = enabled ? 0 : -1
      L.DomEvent.disableClickPropagation(node)
      if (focusedPin.current?.id === element.id && enabled) {
        const target = focusedPin.current.part === 'name' && name ? name : focusedPin.current.part === 'resize' && selected ? resizeHandle : node
        target.focus({ preventScroll: true }); focusedPin.current = null
      }
      let skipClick = false
      function resize(scale: number) {
        const resizedVisual = shape(scale)
        const size = getPinBox(resizedVisual), anchor = getPinAnchorPoint(resizedVisual, element.pinAnchor)
        node!.style.width = `${size.width * factor}px`
        node!.style.height = `${size.height * factor}px`
        node!.style.marginLeft = `${-anchor.x * factor}px`
        node!.style.marginTop = `${-anchor.y * factor}px`
        content.style.transformOrigin = `${anchor.x * factor}px ${anchor.y * factor}px`
        placeAnchorMark(anchor)
        if (element.visual.type === 'emoji') visual.style.fontSize = `${textSize * scale * factor}px`
        if (name) {
          const layout = nameLayout(scale)
          name.style.fontSize = `${layout.fontSize * factor}px`
          name.style.padding = `${layout.padding.block * factor}px ${layout.padding.inline * factor}px`
        }
        positionName(nameLayout(scale).offset)
      }
      function updateMapZoom() {
        mapScale = zoomRatio(map!.getZoom())
        content.style.transform = `scale(${mapScale})`
        resizeHandle.style.transform = `scale(${1 / mapScale})`
        sizeAnchorMark()
      }
      function animateMapZoom(event: L.ZoomAnimEvent) {
        mapScale = zoomRatio(event.zoom)
        content.style.transform = `scale(${mapScale})`
        resizeHandle.style.transform = `scale(${1 / mapScale})`
        sizeAnchorMark()
      }
      map.on('zoom zoomend', updateMapZoom)
      map.on('zoomanim', animateMapZoom)
      function click(event: MouseEvent) {
        event.stopPropagation()
        if (skipClick) { skipClick = false; return }
        if (enabled && !blockedRef.current && !suppressSelection.current) callbacks.current.onSelect(element.id)
      }
      function edit(event: MouseEvent) {
        event.preventDefault(); event.stopPropagation()
        if (event.target instanceof Element && event.target.closest('.plan-pin-resize')) return
        if (enabled && !blockedRef.current && !suppressSelection.current) callbacks.current.onEdit(element.id)
      }
      function down(event: globalThis.PointerEvent) {
        if (!enabled || interrupted || blockedRef.current || suppressSelection.current || event.button !== 0) return
        const target = event.target instanceof Element ? event.target : null
        const kind = target?.closest('.plan-pin-resize') ? 'resize' : target?.closest('.plan-pin-name') ? 'name' : 'move'
        event.preventDefault(); event.stopPropagation(); cancel()
        const nameOffset = nameLayout().offset
        drag = { kind, marker, node: node!, pointerId: event.pointerId, origin: marker.getLatLng(), start: map!.mouseEventToContainerPoint(event), moved: false,
          scale: 1, nameOffset, nextScale: null, nextNameOffset: null, reset: () => { resize(1); positionName(nameOffset) } }
        node!.setPointerCapture(event.pointerId)
      }
      function move(event: globalThis.PointerEvent) {
        if (!drag || drag.pointerId !== event.pointerId) return
        if (interrupted || blockedRef.current || suppressSelection.current) { cancel(); return }
        const delta = map!.mouseEventToContainerPoint(event).subtract(drag.start)
        if (!drag.moved && delta.distanceTo(L.point(0, 0)) < 3) return
        drag.moved = true
        if (drag.kind === 'name') {
          drag.nextNameOffset = { x: drag.nameOffset.x + delta.x / (factor * mapScale), y: drag.nameOffset.y + delta.y / (factor * mapScale) }
          positionName(drag.nextNameOffset)
        } else if (drag.kind === 'resize') {
          const base = getPinBox(shape())
          const anchor = getPinAnchorPoint(shape(), element.pinAnchor)
          // A bottom-right coordinate anchor coincides with the handle: use the
          // center-to-corner vector then, keeping the geographic position fixed.
          const corner = { x: base.width - anchor.x, y: base.height - anchor.y }
          const coincident = Math.hypot(corner.x, corner.y) < 1e-9
          const x = coincident ? base.width / 2 : corner.x, y = coincident ? base.height / 2 : corner.y
          drag.nextScale = Math.max(Number.EPSILON, drag.scale + (delta.x * x + delta.y * y) / (factor * mapScale * (x ** 2 + y ** 2)))
          resize(drag.nextScale)
        } else {
          const point = map!.containerPointToLatLng(map!.latLngToContainerPoint(drag.origin).add(delta)).wrap()
          marker.setLatLng([Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, point.lat)), point.lng])
        }
      }
      function up(event: globalThis.PointerEvent) {
        if (!drag || drag.pointerId !== event.pointerId) return
        if (interrupted || blockedRef.current || suppressSelection.current) { cancel(); return }
        const current = drag
        drag = null
        if (node!.hasPointerCapture(event.pointerId)) node!.releasePointerCapture(event.pointerId)
        const point = marker.getLatLng().wrap()
        skipClick = true
        const saved = !current.moved || (current.kind === 'name' && current.nextNameOffset
          ? callbacks.current.onNameMove(element.id, current.nextNameOffset)
          : current.kind === 'resize' && current.nextScale !== null ? callbacks.current.onSize(element.id, pinSizeForLength(element.visual.unit,
            current.nextScale * factor * mapScale * pinBaseLength(element.visual), metresAt(map!.getZoom()), zoom))
            : current.kind === 'move' ? callbacks.current.onMove(element.id, { latitude: point.lat, longitude: point.lng }) : true)
        if (!saved) { marker.setLatLng(current.origin); current.reset(); return }
        callbacks.current.onSelect(element.id, { additive: event.ctrlKey || event.metaKey, moved: current.moved })
      }
      function lost(event: globalThis.PointerEvent) { if (drag?.pointerId === event.pointerId) cancel() }
      function key(event: KeyboardEvent) {
        if (!enabled || interrupted || blockedRef.current || suppressSelection.current) return
        if (event.key === 'Escape') { cancel(); return }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault(); event.stopPropagation(); callbacks.current.onSelect(element.id); return
        }
        const offsets: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }
        const offset = offsets[event.key]
        if (!offset) return
        event.preventDefault(); event.stopPropagation()
        if (event.target instanceof Element && event.target.closest('.plan-pin-name')) {
          const previous = nameLayout().offset
          if (callbacks.current.onNameMove(element.id, { x: previous.x + offset[0] / (factor * mapScale), y: previous.y + offset[1] / (factor * mapScale) })) callbacks.current.onSelect(element.id)
          return
        }
        if (event.target instanceof Element && event.target.closest('.plan-pin-resize')) {
          const size = clampPinSize(element.visual.unit, element.visual.size * (offset[0] + offset[1] > 0 ? 1.05 : 1 / 1.05))
          if (callbacks.current.onSize(element.id, size)) callbacks.current.onSelect(element.id)
          return
        }
        const point = map!.containerPointToLatLng(map!.latLngToContainerPoint(marker.getLatLng()).add(L.point(offset))).wrap()
        if (callbacks.current.onMove(element.id, { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, point.lat)), longitude: point.lng })) callbacks.current.onSelect(element.id)
      }
      node.addEventListener('pointerdown', down)
      node.addEventListener('pointermove', move)
      node.addEventListener('pointerup', up)
      node.addEventListener('pointercancel', lost)
      node.addEventListener('lostpointercapture', lost)
      node.addEventListener('keydown', key)
      node.addEventListener('click', click)
      node.addEventListener('dblclick', edit)
      disposers.push(() => {
        map!.off('zoom zoomend', updateMapZoom)
        map!.off('zoomanim', animateMapZoom)
        if (node.contains(document.activeElement)) {
          focusedPin.current = { id: element.id, part: document.activeElement === name ? 'name' : document.activeElement === resizeHandle ? 'resize' : 'pin' }
        }
        node.removeEventListener('pointerdown', down)
        node.removeEventListener('pointermove', move)
        node.removeEventListener('pointerup', up)
        node.removeEventListener('pointercancel', lost)
        node.removeEventListener('lostpointercapture', lost)
        node.removeEventListener('keydown', key)
        node.removeEventListener('click', click)
        node.removeEventListener('dblclick', edit)
        marker.off()
      })
    }
    return () => {
      cancel()
      document.removeEventListener('pointerdown', interrupt, true)
      document.removeEventListener('pointerup', release, true)
      document.removeEventListener('pointercancel', release, true)
      window.removeEventListener('blur', cancel)
      map.off('movestart zoomstart', cancel)
      disposers.forEach(dispose => dispose())
      rendered.clear()
      group.remove()
    }
  }, [mapRef, suppressSelection, navigationKey, elements, pins, mode, blocked, blockedRef, zoom])
  useEffect(() => {
    const selected = new Set(selectionKey.split(','))
    for (const [id, marker] of renderedPins.current) {
      const chosen = selected.has(id)
      const node = marker.getElement()
      const content = node?.querySelector<HTMLElement>('.plan-pin-content')
      if (content) { content.dataset.selected = String(chosen); content.dataset.group = String(chosen && selected.size > 1) }
      node?.querySelector('.plan-pin-name')?.setAttribute('aria-pressed', String(chosen))
      marker.setZIndexOffset(chosen ? 700 : 500)
    }
  }, [selectionKey, elements, pins, mode, blocked, zoom, navigationKey])
  // The selected pins follow the selection group while it moves or turns.
  useEffect(() => {
    for (const [id, marker] of renderedPins.current) {
      const pin = pins.find(pin => pin.elementId.toLowerCase() === id.toLowerCase())
      const at = moving?.get(id) ?? pin
      if (at) marker.setLatLng([at.latitude, at.longitude])
    }
  }, [moving, pins])
  return null
}
