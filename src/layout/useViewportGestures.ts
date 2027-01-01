import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent, RefObject, TouchEvent as ReactTouchEvent } from 'react'
import type { Size, ViewportState } from './layoutTypes'
import { pan, zoomAt } from './viewportMath'
import { sizesWithWheel, wheelFactor } from './wheelSize'
import { getSettingsStore } from '@/features/settings/settingsStore'
import type { ModuleGesture, ModuleNavigation } from './ViewportContext'

interface Point { x: number; y: number }

function isViewportBackground(target: EventTarget | null, root: HTMLElement | null) {
  return target instanceof Element && root?.contains(target) && !target.closest('[data-module],[data-slot="module-frame"],[data-map-surface],.viewport-scrollbar,button,input,textarea,select,a,[role="button"],[contenteditable="true"]')
}

// Middle button: Pizarra, Mapa and Plano operativo move their own surface; anywhere else, or with Alt, it moves the desktop.
function middleMovesDesktop(target: EventTarget | null, root: HTMLElement | null, alt: boolean) {
  return target instanceof Element && root?.contains(target) && !target.closest(alt ? '.viewport-scrollbar' : '.board-area,[data-map-surface],[data-drawing-surface],.viewport-scrollbar')
}

// Wheel without Alt (Angie, 30-12): the canvases zoom and what can scroll scrolls; the desktop takes the background, the title bars
// and the windows with nothing to scroll under the pointer. With Shift, `data-wheel-size` (the Cuaderno's sheet) changes its size.
function wheelMovesDesktop(event: WheelEvent) {
  const target = event.target
  if (!(target instanceof Element) || target.closest('.viewport-scrollbar')) return false
  const frame = target.closest('[data-module],[data-slot="module-frame"]')
  if (!frame || target.closest('.module-header')) return true
  if (target.closest('.board-area,.map-area,[data-map-surface]') || (sizesWithWheel(event) && target.closest('[data-wheel-size]'))) return false
  for (let node: Element | null = target; node && node !== frame; node = node.parentElement) {
    const style = getComputedStyle(node)
    if ((/auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight) || (/auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth)) return false
  }
  return true
}

/** Screen pixels that Alt + an arrow key moves the desktop, about one notch of the wheel. */
const ARROW_STEP = 100
const ARROWS: Partial<Record<string, Point>> = { ArrowLeft: { x: 1, y: 0 }, ArrowRight: { x: -1, y: 0 }, ArrowUp: { x: 0, y: 1 }, ArrowDown: { x: 0, y: -1 } }

function findModuleNavigation(target: EventTarget | null, root: HTMLElement | null, navigations: Map<HTMLElement, ModuleNavigation>): ModuleNavigation | null {
  if (!(target instanceof Element) || !root?.contains(target)) return null
  for (let node: Element | null = target; node && node !== root; node = node.parentElement) {
    const navigation = node instanceof HTMLElement ? navigations.get(node) : undefined
    if (navigation) return navigation
  }
  return null
}

// Leaflet moves and zooms the Mapa. In the Plano (`data-module-pinch`) figures, pins and drawing layers lie over the map, so two fingers
// go through the module there: the same gesture wherever each finger lands, and what the first one had started is dropped.
function leafletOwns(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('[data-map-surface]')) && !target.closest('[data-module-pinch]')
}

export function useViewportGestures(state: ViewportState, size: Size, bounds: Size, onChange: (state: ViewportState) => void, element: RefObject<HTMLDivElement | null>, headerHeight = 0) {
  const pointers = useRef(new Map<number, Point>())
  const origin = useRef({ left: 0, top: 0 })
  const moduleNavigationsRef = useRef(new Map<HTMLElement, ModuleNavigation>())
  const initialNavigation = useRef<ModuleNavigation | null>(null)
  const gestureOwner = useRef<'main' | 'module' | 'cancel' | null>(null)
  const moduleGesture = useRef<{ navigation: ModuleNavigation; update: ModuleGesture | null } | null>(null)
  const blockedRef = useRef(false)
  const suppressClick = useRef(false)
  const middleDesktop = useRef(false)
  const nativeTouches = useRef<Touch[]>([])
  const [blocked, setBlocked] = useState(false)
  const current = useRef(state)
  const previous = useRef<{ midpoint: Point; distance: number } | null>(null)
  const drag = useRef<{ pointerId: number; point: Point; state: ViewportState; button: number } | null>(null)
  // Both fingers use one reference, so transient clamping between their events
  // cannot change the final scale of a translation.
  const config = useRef({ state, size, bounds, onChange, headerHeight })
  const latest = useRef({ state, size, bounds, onChange, headerHeight })
  useLayoutEffect(() => { latest.current = { state, size, bounds, onChange, headerHeight } }, [state, size, bounds, onChange, headerHeight])
  useLayoutEffect(() => { if (!pointers.current.size) current.current = state }, [state])
  function pair() {
    const [a, b] = [...pointers.current.values()]
    return a && b ? { midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) } : null
  }
  function endModuleGesture() {
    if (gestureOwner.current === 'module') moduleGesture.current?.update?.end?.()
    gestureOwner.current = 'cancel'
  }
  function point(event: PointerEvent): Point {
    return { x: event.clientX - origin.current.left, y: event.clientY - origin.current.top }
  }
  function start(event: PointerEvent) {
    // React portals bubble through this component but live outside its surface.
    if (!(event.target instanceof Node) || !element.current?.contains(event.target)) return
    // Leaflet owns gestures beginning on the map; dashboard gestures already
    // in progress still keep their cancellation rules when crossing it.
    const middle = event.pointerType === 'mouse' && event.button === 1
    if (!pointers.current.size && leafletOwns(event.target) && !(middle && event.altKey)) {
      suppressClick.current = false
      return
    }
    if (event.pointerType === 'mouse' && event.button !== 0 && !middle) return
    if (middle) {
      middleDesktop.current = Boolean(middleMovesDesktop(event.target, element.current, event.altKey))
      if (!middleDesktop.current) return
      // Prevent the browser's middle-button autoscroll before it starts.
      event.preventDefault(); event.stopPropagation()
    }
    if (!pointers.current.size) {
      const rect = element.current?.getBoundingClientRect()
      origin.current = { left: rect?.left ?? 0, top: rect?.top ?? 0 }
      current.current = state
      config.current = { state, size, bounds, onChange, headerHeight }
      suppressClick.current = false
      gestureOwner.current = null
      // Resolve before capture or activation can change the target of later events.
      // Two fingers on a title bar move and zoom the desktop, like the background.
      initialNavigation.current = event.target instanceof Element && event.target.closest('.module-header') ? null : findModuleNavigation(event.target, element.current, moduleNavigationsRef.current)
      if (middle || isViewportBackground(event.target, element.current)) {
        drag.current = { pointerId: event.pointerId, point: point(event), state, button: middle ? 1 : 0 }
        element.current?.setPointerCapture?.(event.pointerId)
      }
    }
    // A window already being moved or resized belongs to the pointer that took it: a hand or another finger resting on the
    // screen neither drops it nor zooms the desktop. Only pressing the title bar is not moving it: two fingers there still zoom.
    if (pointers.current.size === 1 && !pointers.current.has(event.pointerId) && !blockedRef.current && element.current.querySelector('.react-grid-item:is(.resizing, [style*="--module-drag-x"])')) {
      event.preventDefault(); event.stopPropagation()
      return
    }
    pointers.current.set(event.pointerId, point(event))
    if (pointers.current.size >= 2) {
      const entering = !blockedRef.current
      drag.current = null
      if (entering) config.current.state = current.current
      blockedRef.current = true
      suppressClick.current = true
      setBlocked(true)
      if (entering) {
        // Only Pizarra and Plano have a two-finger gesture of their own; on the other windows it is the desktop's.
        const navigation = initialNavigation.current, update = navigation?.beginGesture?.() ?? null
        moduleGesture.current = navigation && update ? { navigation, update } : null
        gestureOwner.current = moduleGesture.current ? 'module' : 'main'
      } else {
        endModuleGesture()
      }
      previous.current = pair()
      event.preventDefault(); event.stopPropagation()
      if (entering) {
        // react-draggable/react-resizable listen for mouse/touch completion
        // on document. Complete their transient interaction while the gate
        // rejects persistence, preserving mounted module content.
        const owner = element.current?.ownerDocument
        if (nativeTouches.current.length) owner?.dispatchEvent(new TouchEvent('touchend', {
          bubbles: true, touches: [], changedTouches: nativeTouches.current,
        }))
        owner?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
      }
      for (const id of pointers.current.keys()) element.current?.setPointerCapture?.(id)
    }
  }
  function finishNativeInteraction(position: Point) {
    const owner = element.current?.ownerDocument
    if (nativeTouches.current.length) owner?.dispatchEvent(new TouchEvent('touchend', {
      bubbles: true, touches: [], changedTouches: nativeTouches.current,
    }))
    owner?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: position.x + origin.current.left, clientY: position.y + origin.current.top }))
    nativeTouches.current = []
  }
  function move(event: PointerEvent) {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, point(event))
    if (!blockedRef.current) {
      const start = drag.current
      if (!start || start.pointerId !== event.pointerId) return
      const next = point(event), dx = next.x - start.point.x, dy = next.y - start.point.y
      if (!suppressClick.current && Math.hypot(dx, dy) <= 4) return
      suppressClick.current = true
      current.current = pan(start.state, dx, dy, config.current.size, config.current.bounds)
      config.current.onChange(current.current)
      event.preventDefault(); event.stopPropagation()
      return
    }
    event.preventDefault(); event.stopPropagation()
    if (gestureOwner.current === 'cancel') return
    const next = pair(), old = previous.current
    if (next && old && old.distance > 0) {
      const translation = { x: next.midpoint.x - old.midpoint.x, y: next.midpoint.y - old.midpoint.y }
      if (gestureOwner.current === 'module') {
        const owner = moduleGesture.current
        if (!owner || moduleNavigationsRef.current.get(owner.navigation.element) !== owner.navigation) { gestureOwner.current = 'cancel'; return }
        // The window zoom never changes here; a module may use the pinch for its own content (Pizarra's canvas).
        owner.update?.(next.distance / old.distance, translation, { x: old.midpoint.x + origin.current.left, y: old.midpoint.y + origin.current.top })
        return
      }
      const settings = config.current
      const zoomed = zoomAt(settings.state, settings.state.scale * next.distance / old.distance, { x: 0, y: 0 }, settings.size, settings.bounds)
      current.current = translation.x || translation.y ? pan(zoomed, translation.x, translation.y, settings.size, settings.bounds) : zoomed
      settings.onChange(current.current)
    }
  }
  function end(event: PointerEvent) {
    const last = pointers.current.get(event.pointerId)
    // RGL listens for mouse/touch completion, not pointercancel.
    if (event.type === 'pointercancel' && last) finishNativeInteraction(last)
    if (drag.current?.pointerId === event.pointerId) drag.current = null
    pointers.current.delete(event.pointerId)
    if (blockedRef.current) { event.preventDefault(); event.stopPropagation() }
    previous.current = pair()
    if (pointers.current.size < 2 && blockedRef.current) endModuleGesture()
    if (!pointers.current.size) {
      blockedRef.current = false; setBlocked(false); gestureOwner.current = null
      initialNavigation.current = null; moduleGesture.current = null
    }
  }
  useEffect(() => {
    const node = element.current
    if (!node) return
    function cancelPointer(pointerId: number) {
      node!.dispatchEvent(new window.PointerEvent('pointercancel', { bubbles: true, pointerId }))
    }
    // Ctrl + wheel belongs to the browser's page zoom: no map, canvas or module may take it.
    function zoomWheel(event: WheelEvent) { if (event.ctrlKey) event.stopPropagation() }
    // Ctrl + / Ctrl − zoom the desktop by the configured step, instead of the browser page.
    function zoomKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const zoomIn = event.key === '+' || event.key === '=' || event.code === 'NumpadAdd'
      if (!zoomIn && event.key !== '-' && event.key !== '_' && event.code !== 'NumpadSubtract') return
      event.preventDefault()
      if (blockedRef.current || pointers.current.size) return
      const settings = latest.current, step = getSettingsStore().getSnapshot().settings.zoomStep / 100
      const percent = Math.round((current.current.scale + (zoomIn ? step : -step)) * 100) / 100
      current.current = zoomAt(current.current, percent, { x: 0, y: 0 }, settings.size, settings.bounds)
      settings.onChange(current.current)
    }
    let altUsed = false
    // Alt + arrows move the desktop; text fields and lists keep their own (the Cuaderno moves lines).
    function arrowKey(event: KeyboardEvent) {
      const step = ARROWS[event.key]
      if (event.key === 'Alt' && !event.repeat) altUsed = false
      if (!step || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"],[role="combobox"],[role="dialog"],[role="alertdialog"],[role="menu"]')) return
      event.preventDefault(); altUsed = true
      if (blockedRef.current || pointers.current.size) return
      const settings = latest.current, next = pan(current.current, step.x * ARROW_STEP, step.y * ARROW_STEP, settings.size, settings.bounds)
      current.current = next
      settings.onChange(next)
    }
    // Releasing Alt on its own opens the browser's menu: not after using it here.
    function altUp(event: KeyboardEvent) {
      if (event.key === 'Alt' && altUsed) { event.preventDefault(); altUsed = false }
    }
    function altPress(event: globalThis.PointerEvent) { if (event.altKey) altUsed = true }
    function wheel(event: WheelEvent) {
      // Alt + wheel zooms the desktop anywhere (Angie, 1-1), as the wheel does on the canvases; Alt + middle button moves it.
      if (event.altKey && !event.ctrlKey && event.target instanceof Element && !event.target.closest('.viewport-scrollbar')) {
        event.preventDefault(); event.stopPropagation()
        altUsed = true
        if (blockedRef.current || pointers.current.size) return
        const settings = latest.current
        current.current = zoomAt(current.current, current.current.scale * wheelFactor(event, settings.size.height), { x: 0, y: 0 }, settings.size, settings.bounds)
        settings.onChange(current.current)
        return
      }
      if (!wheelMovesDesktop(event)) return
      event.preventDefault(); event.stopPropagation()
      if (blockedRef.current || pointers.current.size) return
      const settings = latest.current
      const unit = event.deltaMode === 1 ? 16 : 1
      // Some browsers already convert Shift + wheel into deltaX.
      const horizontal = event.shiftKey && event.deltaX === 0
      const dx = (horizontal ? event.deltaY : event.deltaX) * (event.deltaMode === 2 ? settings.size.width : unit)
      const dy = horizontal ? 0 : event.deltaY * (event.deltaMode === 2 ? settings.size.height : unit)
      const next = pan(current.current, -dx, -dy, settings.size, settings.bounds)
      if (next.offsetX !== current.current.offsetX || next.offsetY !== current.current.offsetY) {
        current.current = next
        settings.onChange(next)
      }
    }
    function blur() { for (const pointerId of pointers.current.keys()) cancelPointer(pointerId) }
    function releaseOutside(event: globalThis.PointerEvent) {
      // Module handles do not capture to the viewport. A release outside it never
      // reaches React's capture handlers, so finish the pointer and native drag here.
      if (!pointers.current.has(event.pointerId) || (event.target instanceof Node && node!.contains(event.target))) return
      cancelPointer(event.pointerId)
    }
    function release(event: globalThis.PointerEvent) {
      // The first movement after a release outside the browser can target any surface.
      // Releasing one mouse button can emit pointermove while another stays down.
      const active = drag.current?.pointerId === event.pointerId ? drag.current : null
      const released = active ? !(event.buttons & (active.button === 1 ? 4 : 1)) : event.buttons === 0
      if (event.pointerType === 'mouse' && released && pointers.current.has(event.pointerId)) cancelPointer(event.pointerId)
    }
    node.ownerDocument.addEventListener('wheel', zoomWheel, { capture: true, passive: true })
    node.ownerDocument.addEventListener('keydown', zoomKey)
    node.ownerDocument.addEventListener('keydown', arrowKey)
    node.ownerDocument.addEventListener('keyup', altUp)
    node.addEventListener('pointerdown', altPress, true)
    node.addEventListener('wheel', wheel, { capture: true, passive: false })
    window.addEventListener('blur', blur)
    node.ownerDocument.addEventListener('pointermove', release, true)
    node.ownerDocument.addEventListener('pointerup', releaseOutside, true)
    node.ownerDocument.addEventListener('pointercancel', releaseOutside, true)
    return () => {
      node.ownerDocument.removeEventListener('wheel', zoomWheel, true)
      node.ownerDocument.removeEventListener('keydown', zoomKey)
      node.ownerDocument.removeEventListener('keydown', arrowKey)
      node.ownerDocument.removeEventListener('keyup', altUp)
      node.removeEventListener('pointerdown', altPress, true)
      node.removeEventListener('wheel', wheel, true)
      window.removeEventListener('blur', blur)
      node.ownerDocument.removeEventListener('pointermove', release, true)
      node.ownerDocument.removeEventListener('pointerup', releaseOutside, true)
      node.ownerDocument.removeEventListener('pointercancel', releaseOutside, true)
    }
  }, [element])
  return {
    blocked, blockedRef, moduleNavigationsRef,
    handlers: {
      onAuxClickCapture: (event: ReactMouseEvent) => {
        if (event.button === 1 && middleDesktop.current) { event.preventDefault(); event.stopPropagation() }
      },
      onPointerDownCapture: start, onPointerMoveCapture: move,
      onPointerUpCapture: end, onPointerCancelCapture: end,
      onLostPointerCapture: (event: PointerEvent) => {
        // Transferring a child's capture to the viewport does not lift a finger.
        if (event.target === event.currentTarget) end(event)
      },
      onTouchStartCapture: (event: ReactTouchEvent) => {
        if (!pointers.current.size && !blockedRef.current && leafletOwns(event.target)) return
        if (blockedRef.current || event.touches.length >= 2) event.stopPropagation()
        else nativeTouches.current = Array.from(event.nativeEvent.touches)
      },
      onTouchMoveCapture: (event: ReactTouchEvent) => {
        if (blockedRef.current) event.stopPropagation()
        else nativeTouches.current = Array.from(event.nativeEvent.touches)
      },
      onTouchEndCapture: (event: ReactTouchEvent) => {
        if (suppressClick.current) event.stopPropagation()
        if (!event.touches.length) nativeTouches.current = []
      },
      onClickCapture: (event: ReactMouseEvent) => {
        // After lifting both fingers, keyboard/Radix activation (detail=0)
        // remains available; residual pointer clicks are still suppressed.
        if (blockedRef.current || (suppressClick.current && event.detail !== 0)) { event.preventDefault(); event.stopPropagation() }
      },
    },
  }
}
