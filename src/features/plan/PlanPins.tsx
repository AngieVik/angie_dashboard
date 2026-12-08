import { useEffect, useLayoutEffect, useRef } from 'react'
import * as L from 'leaflet'
import type { DocumentElement, GeographicPosition, PinAnchor, PinUnit, PlanPin, Position } from '../../domain/document/types'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { pinTextFontSize } from '../elements/pinText'
import { getPinBox, ICON_CATALOG } from '../elements/iconCatalog'
import { getPinAnchorFromPoint, getPinAnchorPoint, getPinNameLayout, getPinOppositePoint, PIN_ANCHORS, pinNameLines, PIN_NAME_COLORS, pinTransform } from '../elements/pinPresentation'
import { clampPinSize, pinBaseLength, pinScreenScale, pinShape, pinSizeForLength, reachablePinLength, PIN_SCREEN_LIMITS, PIN_SIZE_RANGE, type SizeLimits } from '../elements/pinSize'
import { setGrabbing } from '../../components/iconCursors'
import { MAX_MAP_LATITUDE } from '../map/mapNavigation'
import { useMapSurface } from '../map/MapSurfaceContext'
import type { PlanMode } from './planTypes'

interface PinLimits { range: Record<PinUnit, SizeLimits>; shown: SizeLimits }
const NONE: string[] = []
const DEFAULT_LIMITS: PinLimits = { range: PIN_SIZE_RANGE, shown: PIN_SCREEN_LIMITS }

export function PlanPins({ navigationKey, elements, pins, locked = NONE, mode, selected: selection, moving, onSelect, onEdit, onMove, onNameMove, onTransform, onAnchor, limits = DEFAULT_LIMITS }: {
  navigationKey: string
  elements: DocumentElement[]
  pins: PlanPin[]
  /** Locked pins (by element id): drawn, but not selected or moved. */
  locked?: string[]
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
  /** Size and turn from the frame's handle, around the coordinate anchor. */
  onTransform: (id: string, size: number, rotation: number) => boolean
  /** The coordinate anchor moved inside the pin: the pin stays where it is and its position follows the anchor. */
  onAnchor: (id: string, anchor: PinAnchor, point: GeographicPosition) => boolean
  /** Size limits per unit and the on-screen limits of pins in metres (Configuración > Plano). */
  limits?: PinLimits
}) {
  const { mapRef, suppressSelection } = useMapSurface()
  const { blocked, blockedRef } = useViewportInteraction()
  const { scale: zoom } = useModuleZoom()
  const selectionKey = selection.join()
  const callbacks = useRef({ selection, onSelect, onEdit, onMove, onNameMove, onTransform, onAnchor })
  const renderedPins = useRef(new Map<string, L.Marker>())
  const focusedPin = useRef<{ id: string; part: 'pin' | 'name' | 'handle' } | null>(null)
  useLayoutEffect(() => { callbacks.current = { selection, onSelect, onEdit, onMove, onNameMove, onTransform, onAnchor } }, [selection, onSelect, onEdit, onMove, onNameMove, onTransform, onAnchor])
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const group = L.layerGroup().addTo(map)
    const rendered = renderedPins.current
    const disposers: (() => void)[] = []
    const surfaceEnabled = mode === 'select' && !blocked
    const pointers = new Set<number>()
    let interrupted = false
    let drag: {
      kind: 'move' | 'name' | 'transform' | 'anchor'; marker: L.Marker; node: HTMLElement; pointerId: number
      origin: L.LatLng; start: L.Point; moved: boolean; nameOffset: Position
      nextScale: number | null; nextRotation: number | null; nextNameOffset: Position | null; nextAnchor: PinAnchor | null; reset: () => void
    } | null = null
    function cancel() {
      const current = drag
      drag = null
      if (!current) return
      current.marker.setLatLng(current.origin)
      current.reset()
      setGrabbing(false)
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
      const element = resource, enabled = surfaceEnabled && !locked.includes(element.id)
      // The pin is built at the current map zoom: `factor` is screen px per base unit (metres or px, with
      // the limits); `mapScale` follows later zooms as a ratio, and resizing is a ratio `scale` of `factor`.
      const origin = L.latLng(pin.latitude, pin.longitude), buildZoom = map.getZoom()
      const pixelsPerMetre = 1 / Math.max(Number.EPSILON, map.distance(origin, map.unproject(map.project(origin).add([1, 0]))))
      const metresAt = (mapZoom: number) => pixelsPerMetre * map!.getZoomScale(mapZoom, buildZoom)
      const range = limits.range[element.visual.unit], shown = limits.shown
      const factor = pinScreenScale(element.visual, pixelsPerMetre, zoom, shown)
      const zoomRatio = (mapZoom: number) => pinScreenScale(element.visual, metresAt(mapZoom), zoom, shown) / factor
      // What the pin shows now: its scale and turn while the handle is dragged, and its anchor while the anchor is.
      const rotation = element.visual.rotation ?? 0, anchorValue: PinAnchor = element.pinAnchor ?? 'center'
      let live = { scale: 1, rotation, anchor: anchorValue }
      const shape = (scale = 1, turn = live.rotation) => ({ ...pinShape(element.visual, scale), rotation: turn })
      const box = getPinBox(shape())
      const anchor = getPinAnchorPoint(shape(), anchorValue)
      let mapScale = 1
      const content = document.createElement('div')
      content.className = 'plan-pin-content'
      content.style.transform = `scale(${mapScale})`
      content.style.transformOrigin = `${anchor.x * factor}px ${anchor.y * factor}px`
      const isSelected = () => callbacks.current.selection.includes(element.id)
      // Handle, anchor and name are edited only on a pin selected on its own.
      const alone = () => callbacks.current.selection.length === 1 && isSelected()
      const selected = isSelected()
      content.dataset.selected = String(selected)
      // With several selected, the group mark moves and turns them: no frame of its own.
      content.dataset.group = String(selected && callbacks.current.selection.length > 1)
      content.dataset.enabled = String(enabled)
      content.style.pointerEvents = enabled ? 'auto' : 'none'
      const textSize = element.visual.type === 'emoji' ? pinTextFontSize(element.visual.value) : 0
      const visual = document.createElement(element.visual.type === 'asset' ? 'img' : 'span')
      visual.className = 'plan-pin-visual'
      visual.style.transform = pinTransform(shape())
      visual.setAttribute('aria-hidden', 'true')
      if (element.visual.opacity !== undefined) visual.style.opacity = String(element.visual.opacity)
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
        if (element.visual.opacity !== undefined) name.style.opacity = String(element.visual.opacity)
        content.append(name)
      }
      // Selection frame of a pin on its own: dashed like the figures' frame, turned with the pin, 4 px away from it.
      const frame = document.createElement('span')
      frame.className = 'plan-pin-frame'
      frame.setAttribute('aria-hidden', 'true')
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      for (const part of ['outline', 'guide']) {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
        rect.setAttribute('class', 'plan-pin-frame-' + part)
        rect.setAttribute('x', '0'); rect.setAttribute('y', '0'); rect.setAttribute('width', '100%'); rect.setAttribute('height', '100%')
        rect.setAttribute('vector-effect', 'non-scaling-stroke')
        svg.append(rect)
      }
      frame.append(svg)
      content.append(frame)
      // One handle, on the frame opposite the coordinate anchor: it sizes and turns the pin around the anchor.
      const handle = document.createElement('button')
      handle.type = 'button'
      handle.className = 'plan-pin-handle'
      handle.disabled = !enabled
      handle.setAttribute('aria-label', 'Tamaño y giro de ' + element.name)
      content.append(handle)
      // Punto de coordenadas del pin seleccionado: la misma cruz que en el editor, a tamaño fijo en pantalla.
      const anchorMark = document.createElement('span')
      anchorMark.className = 'plan-pin-anchor'
      anchorMark.title = 'Mover anclaje'
      anchorMark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>'
      function placeAnchorMark(point: { x: number; y: number }) {
        anchorMark.style.left = `${point.x * factor}px`
        anchorMark.style.top = `${point.y * factor}px`
      }
      // About half the pin's long side on screen, between 8 and 16 px, so it never hides a small pin.
      function sizeAnchorMark() {
        const side = Math.max(8, Math.min(16, factor * mapScale * live.scale * pinBaseLength(element.visual) / 2))
        anchorMark.style.width = anchorMark.style.height = `${side}px`
        anchorMark.style.transform = `scale(${1 / mapScale})`
      }
      // The frame and its handle keep their screen size whatever the map zoom does to the pin.
      function placeFrame() {
        const current = shape(live.scale), size = getPinBox(current), gap = 4 / mapScale
        frame.style.left = `${size.width * factor / 2}px`
        frame.style.top = `${size.height * factor / 2}px`
        frame.style.width = `${size.width * factor + 2 * gap}px`
        frame.style.height = `${size.height * factor + 2 * gap}px`
        frame.style.transform = `translate(-50%, -50%) rotate(${live.rotation}deg)`
        const point = getPinOppositePoint(current, live.anchor, gap / factor)
        handle.style.left = `${point.x * factor}px`
        handle.style.top = `${point.y * factor}px`
        handle.style.transform = `scale(${1 / mapScale})`
      }
      placeAnchorMark(anchor)
      sizeAnchorMark()
      placeFrame()
      content.append(anchorMark)
      const marker = L.marker([pin.latitude, pin.longitude], {
        icon: L.divIcon({ className: 'plan-pin', html: content, iconSize: [box.width * factor, box.height * factor], iconAnchor: [anchor.x * factor, anchor.y * factor] }),
        interactive: enabled, keyboard: enabled, bubblingMouseEvents: false, zIndexOffset: selected ? 700 : 500,
      }).addTo(group)
      rendered.set(element.id, marker)
      const node = marker.getElement()
      if (!node) continue
      node.setAttribute('role', 'group')
      node.dataset.elementId = element.id
      node.setAttribute('aria-label', element.name + (element.isUnit && element.operational.status ? ' · ' + element.operational.status : ''))
      // Solo el contenido escalado debería recibir clics, no el recuadro marcador sin escalar.
      node.style.pointerEvents = 'none'
      node.tabIndex = enabled ? 0 : -1
      L.DomEvent.disableClickPropagation(node)
      if (focusedPin.current?.id === element.id && enabled) {
        const target = focusedPin.current.part === 'name' && name ? name : focusedPin.current.part === 'handle' && selected ? handle : node
        target.focus({ preventScroll: true }); focusedPin.current = null
      }
      let skipClick = false
      // Draws the pin at a scale, turn and anchor; its coordinate point stays where the marker is.
      function render(scale: number, turn: number, anchorAt: PinAnchor) {
        live = { scale, rotation: turn, anchor: anchorAt }
        const resizedVisual = shape(scale)
        const size = getPinBox(resizedVisual), point = getPinAnchorPoint(resizedVisual, anchorAt)
        node!.style.width = `${size.width * factor}px`
        node!.style.height = `${size.height * factor}px`
        node!.style.marginLeft = `${-point.x * factor}px`
        node!.style.marginTop = `${-point.y * factor}px`
        content.style.transformOrigin = `${point.x * factor}px ${point.y * factor}px`
        visual.style.transform = pinTransform(resizedVisual)
        placeAnchorMark(point)
        sizeAnchorMark()
        placeFrame()
        if (element.visual.type === 'emoji') visual.style.fontSize = `${textSize * scale * factor}px`
        if (name) {
          const layout = nameLayout(scale)
          name.style.fontSize = `${layout.fontSize * factor}px`
          name.style.padding = `${layout.padding.block * factor}px ${layout.padding.inline * factor}px`
        }
        positionName(nameLayout(scale).offset)
      }
      function updateMapZoom(zoomLevel = map!.getZoom()) {
        mapScale = zoomRatio(zoomLevel)
        content.style.transform = `scale(${mapScale})`
        sizeAnchorMark()
        placeFrame()
      }
      const followZoom = () => updateMapZoom()
      const animateMapZoom = (event: L.ZoomAnimEvent) => updateMapZoom(event.zoom)
      map.on('zoom zoomend', followZoom)
      map.on('zoomanim', animateMapZoom)
      function click(event: MouseEvent) {
        event.stopPropagation()
        if (skipClick) { skipClick = false; return }
        if (enabled && !blockedRef.current && !suppressSelection.current) callbacks.current.onSelect(element.id)
      }
      function edit(event: MouseEvent) {
        event.preventDefault(); event.stopPropagation()
        if (event.target instanceof Element && event.target.closest('.plan-pin-handle, .plan-pin-anchor')) return
        if (enabled && !blockedRef.current && !suppressSelection.current) callbacks.current.onEdit(element.id)
      }
      function down(event: globalThis.PointerEvent) {
        if (!enabled || interrupted || blockedRef.current || suppressSelection.current || event.button !== 0) return
        const target = event.target instanceof Element ? event.target : null
        const single = alone()
        const kind = single && target?.closest('.plan-pin-handle') ? 'transform' : single && target?.closest('.plan-pin-anchor') ? 'anchor'
          : single && target?.closest('.plan-pin-name') ? 'name' : 'move'
        event.preventDefault(); event.stopPropagation(); cancel()
        const nameOffset = nameLayout().offset
        drag = { kind, marker, node: node!, pointerId: event.pointerId, origin: marker.getLatLng(), start: map!.mouseEventToContainerPoint(event), moved: false,
          nameOffset, nextScale: null, nextRotation: null, nextNameOffset: null, nextAnchor: null,
          reset: () => { render(1, rotation, anchorValue); positionName(nameOffset) } }
        setGrabbing(true)
        node!.setPointerCapture(event.pointerId)
      }
      function move(event: globalThis.PointerEvent) {
        if (!drag || drag.pointerId !== event.pointerId) return
        if (interrupted || blockedRef.current || suppressSelection.current) { cancel(); return }
        const pointer = map!.mouseEventToContainerPoint(event), delta = pointer.subtract(drag.start)
        if (!drag.moved && delta.distanceTo(L.point(0, 0)) < 3) return
        drag.moved = true
        const unit = factor * mapScale
        if (drag.kind === 'name') {
          drag.nextNameOffset = { x: drag.nameOffset.x + delta.x / unit, y: drag.nameOffset.y + delta.y / unit }
          positionName(drag.nextNameOffset)
        } else if (drag.kind === 'transform') {
          // Scale and turn of the vector anchor → pointer against anchor → where the handle was taken.
          const at = map!.latLngToContainerPoint(drag.origin), from = drag.start.subtract(at), to = pointer.subtract(at)
          const reach = Math.hypot(from.x, from.y)
          if (reach < 1) return
          let turn = rotation + (Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)) * 180 / Math.PI
          if (event.shiftKey) turn = Math.round(turn / 15) * 15
          drag.nextRotation = (turn % 360 + 360) % 360
          // The preview stops at the pin's size limits instead of springing back on release.
          const length = unit * pinBaseLength(element.visual)
          drag.nextScale = reachablePinLength(element.visual, Math.hypot(to.x, to.y) / reach * length, metresAt(map!.getZoom()), zoom, range, shown) / length
          render(drag.nextScale, drag.nextRotation, anchorValue)
        } else if (drag.kind === 'anchor') {
          // The anchor slides over the pin, which stays still: the pin's position follows the anchor. Close to one of the nine marks it snaps to it.
          const before = getPinAnchorPoint(shape(), anchorValue)
          const wanted = { x: before.x + delta.x / unit, y: before.y + delta.y / unit }
          const mark = PIN_ANCHORS.find(mark => { const p = getPinAnchorPoint(shape(), mark.value); return Math.hypot(p.x - wanted.x, p.y - wanted.y) * unit <= 6 })
          const next: PinAnchor = mark ? mark.value : getPinAnchorFromPoint(shape(), wanted)
          const after = getPinAnchorPoint(shape(), next)
          const point = map!.containerPointToLatLng(map!.latLngToContainerPoint(drag.origin).add([(after.x - before.x) * unit, (after.y - before.y) * unit])).wrap()
          drag.nextAnchor = next
          marker.setLatLng([Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, point.lat)), point.lng])
          render(1, rotation, next)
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
        setGrabbing(false)
        if (node!.hasPointerCapture(event.pointerId)) node!.releasePointerCapture(event.pointerId)
        const point = marker.getLatLng().wrap(), at = { latitude: point.lat, longitude: point.lng }
        skipClick = true
        const saved = !current.moved || (current.kind === 'name' && current.nextNameOffset
          ? callbacks.current.onNameMove(element.id, current.nextNameOffset)
          : current.kind === 'transform' && current.nextScale !== null && current.nextRotation !== null ? callbacks.current.onTransform(element.id, pinSizeForLength(element.visual.unit,
            current.nextScale * factor * mapScale * pinBaseLength(element.visual), metresAt(map!.getZoom()), zoom, range), current.nextRotation)
            : current.kind === 'anchor' && current.nextAnchor ? callbacks.current.onAnchor(element.id, current.nextAnchor, at)
              : current.kind === 'move' ? callbacks.current.onMove(element.id, at) : true)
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
        if (alone() && event.target instanceof Element && event.target.closest('.plan-pin-name')) {
          const previous = nameLayout().offset
          if (callbacks.current.onNameMove(element.id, { x: previous.x + offset[0] / (factor * mapScale), y: previous.y + offset[1] / (factor * mapScale) })) callbacks.current.onSelect(element.id)
          return
        }
        // On the handle, left/right turn 15° and up/down size 5 %.
        if (alone() && event.target instanceof Element && event.target.closest('.plan-pin-handle')) {
          const size = offset[1] ? clampPinSize(element.visual.unit, element.visual.size * (offset[1] < 0 ? 1.05 : 1 / 1.05), range) : element.visual.size
          const turn = offset[0] ? ((rotation + Math.sign(offset[0]) * 15) % 360 + 360) % 360 : rotation
          if (callbacks.current.onTransform(element.id, size, turn)) callbacks.current.onSelect(element.id)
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
        map!.off('zoom zoomend', followZoom)
        map!.off('zoomanim', animateMapZoom)
        if (node.contains(document.activeElement)) {
          focusedPin.current = { id: element.id, part: document.activeElement === name ? 'name' : document.activeElement === handle ? 'handle' : 'pin' }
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
  }, [mapRef, suppressSelection, navigationKey, elements, pins, locked, mode, blocked, blockedRef, zoom, limits])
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
