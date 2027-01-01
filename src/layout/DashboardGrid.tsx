import { Fragment, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import GridLayout from 'react-grid-layout'
import type { EventCallback, LayoutItem } from 'react-grid-layout'
import { applySizeConstraints, transformStrategy, minMaxSize, noCompactor } from 'react-grid-layout/core'
import type { LayoutConstraint, Layout } from 'react-grid-layout/core'
import { snapModulePosition, snapModuleSize } from './snapModulePosition'
import { DEFAULT_MAGNET_OPTIONS } from './magnetSettings'
import type { MagnetOptions } from './magnetSettings'
import { ModuleFrame } from './ModuleFrame'
import { ModuleErrorBoundary } from '../app/recovery/ModuleErrorBoundary'
import type { ModuleActions } from './ModuleFrame'
import { MODULE_REGISTRY, moduleCollapsedWidth, moduleExpandedMinimumSize } from './moduleRegistry'
import { constrainWindowContentSize, createContentSizeLimit, measureModuleContentFit } from './windowContentSize'
import type { ModuleId, ModuleLayout, Size } from './layoutTypes'
import { createEdgePush, edgePull, squeezeMinimum, squeezeWidth, SQUEEZE_RESISTANCE } from './edgeDrag'
import { useViewportInteraction } from './ViewportContext'
import { HandleBottomRight } from './HandleBottomRight'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { keyboardResizeDelta, RESIZE_INSTRUCTIONS, resizeAnnouncement } from './keyboardResize'

// Windows resize from their bottom corners (with a visible handle), their top corners and every edge.
const RESIZE_EDGES = ['sw', 'se', 'nw', 'ne', 'w', 'e', 'n', 's'] as const
type ResizeEdge = typeof RESIZE_EDGES[number]
type Point = { x: number; y: number }

/** Window being moved or resized, from the moment the grid starts the gesture until it is let go. */
interface Carried {
  id: ModuleId; layout: ModuleLayout; resize: false | ResizeEdge; node: HTMLElement
  /** Pointer on the screen now, and where it took the window in desktop pixels (they do not change when the desktop moves). */
  pointer: Point; from: Point
  /** Moving: where the pointer asks for the window. */
  raw: Point
  /** Start of the view when the gesture began. */
  view: Point
  /** Desktop speed for each axis; null for the one a handle does not change. */
  push: { x: ReturnType<typeof createEdgePush> | null; y: ReturnType<typeof createEdgePush> | null }
  /** Pushed this far out when the desktop reached its start: narrowing takes a further push. */
  reached: number
  minimum: number | null; scrolling: boolean; stop: () => void
}

export interface OpenModule { id: ModuleId; layout: ModuleLayout; /** 'in-view': opened by hand, so it must appear whole in view. */ resetSizeOnMount?: boolean | 'in-view'; restoreRevision?: number }
const unpack = (item: LayoutItem, bounds: Size): ModuleLayout => ({ x: item.x, y: item.y, width: item.w, height: item.h, referenceSize: { ...bounds } })

// Invoke the renderer below the boundary, including failures while assembling JSX.
function ModuleContent({ id, renderModule }: { id: ModuleId; renderModule?: (id: ModuleId) => ReactNode }) {
  return renderModule?.(id)
}

export function DashboardGrid({ modules, bounds, visible = bounds, layers, scale, active, onActive, onClose, onRetry, onLayout, onGrow, onGrowEnd, onPan, renderModule, generation = 0, magnet = false, magnetOptions = DEFAULT_MAGNET_OPTIONS, navigationKey, viewOrigin = { x: 0, y: 0 }, revisions = {}, locationHighlight, onReset, onActions, desktopMenu }: {
  modules: readonly OpenModule[]; bounds: Size; visible?: Size; layers: readonly ModuleId[]; scale: number; active: ModuleId | null; onActive: (id: ModuleId) => void
  onClose: (id: ModuleId) => void; onLayout: (id: ModuleId, layout: ModuleLayout, /** Bring it into view. */ reveal?: boolean) => void
  onRetry: (id: ModuleId) => void
  onActions?: (id: ModuleId, actions: ModuleActions | null) => void
  /** Right click (or long press) on the empty desktop: the Vista menu's desktop actions. */
  desktopMenu?: { disabled: boolean; onAutoArrange: () => void; onCollapseAll: () => void }
  locationHighlight?: { id: ModuleId; sequence: number }
  viewOrigin?: { x: number; y: number }; revisions?: Partial<Record<ModuleId, number>>; onReset?: (id: ModuleId) => void
  onGrow?: (candidate: ModuleLayout) => void; onGrowEnd?: () => void; /** Screen pixels the desktop moves to follow a dragged window. */ onPan?: (dx: number, dy: number) => void; renderModule?: (id: ModuleId) => ReactNode; generation?: number; magnet?: boolean; magnetOptions?: Readonly<MagnetOptions>; navigationKey?: string
}) {
  const { blocked, blockedRef } = useViewportInteraction()
  const [announcement, setAnnouncement] = useState('')
  const activeLayout = useRef<Layout>([])
  const grid = useRef<HTMLDivElement>(null)
  const draggedModule = useRef<ModuleId | null>(null)
  const iconTap = useRef<{ pointerId: number; icon: HTMLButtonElement } | null>(null)
  useEffect(() => { if (blocked) iconTap.current = null }, [blocked])
  const keepLayout = { ...noCompactor, allowOverlap: true, preventCollision: false, compact: (items: Layout, cols: number) => {
    const result = noCompactor.compact(items, cols)
    activeLayout.current = result
    return result
  } }
  // Moving and resizing (react-draggable) end on mouseup, but Chrome fires none when the button is released
  // over a disabled control: the window kept following the pointer. pointerup always arrives; if its mouseup
  // does not follow, send one.
  useEffect(() => {
    let pressed = false
    function down(event: PointerEvent) {
      pressed = event.pointerType === 'mouse' && event.button === 0 && event.target instanceof Element
        && !!event.target.closest('[data-grid-surface] :is(.react-resizable-handle, .module-header)')
    }
    function mouseUp() { pressed = false }
    function pointerUp(event: PointerEvent) {
      if (!pressed || event.pointerType !== 'mouse') return
      const { clientX, clientY } = event
      setTimeout(() => {
        if (!pressed) return
        pressed = false
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX, clientY }))
      })
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('mouseup', mouseUp, true)
    document.addEventListener('pointerup', pointerUp, true)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('mouseup', mouseUp, true)
      document.removeEventListener('pointerup', pointerUp, true)
    }
  }, [])
  const carried = useRef<Carried | null>(null)
  const pan = useRef<(elapsed: number, now: number, repeat: () => void) => void>(() => {})
  const room = useRef<(pan?: Point) => void>(() => {})
  useEffect(() => () => carried.current?.stop(), [])
  const gesture = useRef<{ pointerId: number; layout: ModuleLayout; resize: false | ResizeEdge; limit?: ReturnType<typeof createContentSizeLimit> } | null>(null)
  // The browser took the press away (pointercancel): nobody let go of the window, so it goes back to where it was.
  const interrupted = useRef(false)
  // Capture raw pointer movement before react-resizable applies its finite
  // maxConstraints. Growing cols and width together keeps one column = one pixel.
  useEffect(() => {
    function prepare(event: PointerEvent) {
      const drag = carried.current
      // A window being moved makes its room in followEdge, as the desktop follows the pointer.
      if (!drag?.resize || gesture.current?.pointerId !== event.pointerId || blockedRef.current) return
      drag.pointer = { x: event.clientX, y: event.clientY }
      room.current()
    }
    function end(event: PointerEvent) {
      if (gesture.current && gesture.current.pointerId !== event.pointerId) return
      // The ones sent by useViewportGestures (not trusted) are releases outside the desktop: those do place the window.
      if (gesture.current) interrupted.current = event.type === 'pointercancel' && event.isTrusted
      // A carried window keeps its room until it is let go (commit).
      if (gesture.current && !carried.current) onGrowEnd?.()
      gesture.current = null
    }
    document.addEventListener('pointermove', prepare, true)
    document.addEventListener('pointerup', end, true)
    document.addEventListener('pointercancel', end, true)
    return () => {
      document.removeEventListener('pointermove', prepare, true)
      document.removeEventListener('pointerup', end, true)
      document.removeEventListener('pointercancel', end, true)
    }
  }, [onGrowEnd, blockedRef])
  const layout = modules.map(({ id, layout }) => {
    const minimum = layout.height <= 29
      ? { width: MODULE_REGISTRY[id].minimum[0], height: MODULE_REGISTRY[id].minimum[1] }
      : moduleExpandedMinimumSize(id)
    return { i: id, x: layout.x, y: layout.y, w: layout.width, h: layout.height,
      minW: minimum.width, minH: minimum.height, maxW: bounds.width, maxH: bounds.height,
      isDraggable: !blocked, isResizable: !blocked && layout.height > 29 }
  })
  const origin: LayoutConstraint = { name: 'workspace-origin', constrainPosition: (_item, x, y) => ({ x: Math.max(0, x), y: Math.max(viewOrigin.y, y) }),
    // Left and right, part of a window may stay out of view; the title bar never goes over the top. Growing from those edges stops there too.
    constrainSize: (item, w, h, handle) => ({ w: handle.includes('w') ? Math.min(w, item.x + item.w) : w,
      h: handle.includes('n') ? Math.min(h, item.y + item.h - viewOrigin.y) : h }) }
  // The library measures each step from the last one, and loses the count when the desktop moves under the pointer: the size comes from
  // where the pointer is on the desktop.
  const underPointer: LayoutConstraint = { name: 'under-pointer', constrainSize: (_item, w, h) => {
    const drag = carried.current
    if (!drag?.resize || blockedRef.current) return { w, h }
    const size = pointedSize(drag)
    return { w: size.width, h: size.height }
  } }
  const magneticEdges: LayoutConstraint = { name: 'magnetic-edges', constrainPosition: (item, x, y) => {
    if (carried.current) carried.current.raw = { x, y }
    // While the desktop runs under the window, the neighbours going by must not pull it.
    if (!magnet || blockedRef.current || carried.current?.scrolling) return { x, y }
    const next = snapModulePosition({ ...unpack(item, bounds), x, y }, modules.filter(module => module.id !== item.i).map(module => module.layout), scale, magnetOptions)
    return { x: next.x, y: next.y }
  }, constrainSize: (item, w, h, handle) => {
    if (blockedRef.current) return { w, h }
    const module = modules.find(module => module.id === item.i)
    const iconOnly = module && module.layout.height <= 29 && module.layout.width <= 29
    const collapsed = module && module.layout.height <= 29 && !iconOnly
    const threshold = 8 / scale
    const fromLeft = handle.includes('w')
    // From the top edge the bottom one stays: no edge magnets (they look at the bottom edge).
    const next = magnet && !handle.includes('n') ? snapModuleSize({ ...unpack(item, bounds), x: fromLeft ? item.x + item.w - w : item.x, width: w, height: h }, modules.filter(module => module.id !== item.i).map(module => module.layout), scale, magnetOptions, fromLeft)
      : { width: w, height: h }
    // Use the requested size so nearby module edges cannot pull a compact bar off its detents.
    const collapsedWidth = moduleCollapsedWidth(item.i as ModuleId)
    if (collapsed) return { w: Math.abs(w - collapsedWidth) <= threshold ? collapsedWidth : next.width, h: h <= 50 ? 27 : next.height }
    // Magnet resistance where the generated content fits exactly, before it is clipped or leaves empty space.
    const fit = magnet && !iconOnly
      ? measureModuleContentFit(grid.current?.querySelector<HTMLElement>('[data-module="' + item.i + '"] .module-frame') ?? null, item.i as ModuleId, w)
      : null
    const contentThreshold = magnetOptions.distance / scale
    return { w: fit?.width !== undefined && Math.abs(w - fit.width) <= contentThreshold ? fit.width : next.width,
      h: fit?.height !== undefined && Math.abs(h - fit.height) <= contentThreshold ? fit.height : next.height }
  } }
  const contentMinimum: LayoutConstraint = { name: 'module-content-minimum', constrainSize: (item, w, h) => {
    if (blockedRef.current) return { w, h }
    const id = item.i as ModuleId
    const definition = MODULE_REGISTRY[id]
    const module = modules.find(module => module.id === item.i)
    if (!module || module.layout.height <= 29) return { w, h }
    const frame = grid.current?.querySelector<HTMLElement>('[data-module="' + item.i + '"] .module-frame')
    const minimum = moduleExpandedMinimumSize(id)
    // Manual resizing uses the scrollable content minimum, independently of the automatic cap.
    const requested = { width: Math.max(w, minimum.width), height: Math.max(h, minimum.height) }, current = gesture.current
    if (current?.resize) current.limit ??= createContentSizeLimit(frame, current.layout, bounds.width, definition.sizeMode)
    const size = current?.limit?.(requested) ?? constrainWindowContentSize(frame, requested, definition.sizeMode)
    // A window left narrower against the edge resizes from its width, without jumping to the one that shows every button.
    return { w: Math.max(w, Math.min(size.width, Math.max(module.layout.width, squeezeMinimum(id, size.width)))), h: size.height }
  } }
  function resizeWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const delta = keyboardResizeDelta(event)
    const id = event.currentTarget.closest<HTMLElement>('[data-module]')?.dataset.module
    const item = layout.find(candidate => candidate.i === id)
    if (!delta || !item || !item.isResizable || blockedRef.current || gesture.current) return
    event.preventDefault(); event.stopPropagation()
    // The bottom-left handle moves the left edge: Left arrow widens towards the left.
    const handle = event.currentTarget.classList.contains('react-resizable-handle-sw') ? 'sw' : 'se'
    const w = item.w + (handle === 'sw' ? -delta.width : delta.width), h = item.h + delta.height
    // Committed layouts grow the desktop directly; no transient gesture reserve is needed.
    const maximum = onGrow ? { width: Math.max(bounds.width, w), height: Math.max(bounds.height, h) } : bounds
    const candidate = { ...item, maxW: maximum.width, maxH: maximum.height }
    // Keep the pointer's content and registry limits, without magnets swallowing small key steps.
    const size = applySizeConstraints([contentMinimum, origin, minMaxSize], candidate, w, h, handle, {
      cols: maximum.width, maxRows: maximum.height, containerWidth: maximum.width,
      containerHeight: maximum.height, rowHeight: 1, margin: [0, 0], layout,
    })
    if (size.w !== item.w || size.h !== item.h) {
      onLayout(item.i as ModuleId, unpack({ ...item, ...size, x: handle === 'sw' ? item.x + item.w - size.w : item.x }, bounds))
    }
    onActive(item.i as ModuleId)
    setAnnouncement(`${MODULE_REGISTRY[item.i as ModuleId].name}. ${resizeAnnouncement({ width: size.w, height: size.h })}`)
  }
  function park(id: ModuleId, size: Size) {
    if (blockedRef.current) return
    const module = modules.find(module => module.id === id)
    if (!module) return
    const left = Math.ceil(viewOrigin.x), top = Math.ceil(viewOrigin.y)
    const parked = modules.filter(other => other.id !== id && other.layout.height <= 29).map(other => other.layout)
    let x = left, y = top
    while (true) {
      const occupied = parked.filter(other => y < other.y + other.height && y + size.height > other.y && x < other.x + other.width && x + size.width > other.x)
      if (!occupied.length) break
      x = Math.ceil(Math.max(...occupied.map(other => other.x + other.width)))
      if (x + size.width > left + visible.width) { x = left; y += size.height }
    }
    const next = { ...module.layout, ...size, x, y }
    onGrow?.(next); onLayout(id, next); onActive(id)
  }
  // Pushed against the left edge of the desktop, a large window narrows from its right side; coming back it recovers its width.
  function squeezed() {
    const drag = carried.current
    if (!drag || drag.resize || drag.layout.height <= 29 || viewOrigin.x > 0) return null
    const push = -drag.raw.x - drag.reached - SQUEEZE_RESISTANCE / scale
    if (push <= 0) return null
    drag.minimum ??= squeezeMinimum(drag.id, constrainWindowContentSize(drag.node.querySelector<HTMLElement>('.module-frame'), { width: moduleExpandedMinimumSize(drag.id).width, height: drag.layout.height }, MODULE_REGISTRY[drag.id].sizeMode).width)
    const width = squeezeWidth(drag.layout.width, push, drag.minimum)
    return width < drag.layout.width ? width : null
  }
  function onDesktop(pointer: Point): Point {
    const box = grid.current?.getBoundingClientRect()
    return { x: (pointer.x - (box?.left ?? 0)) / scale, y: (pointer.y - (box?.top ?? 0)) / scale }
  }
  /** Size the pointer asks for with the handle it holds. */
  function pointedSize({ layout, resize, pointer, from }: Carried): Size {
    const edge = resize || '', now = onDesktop(pointer), dx = now.x - from.x, dy = now.y - from.y
    return { width: Math.max(1, Math.round(layout.width + (edge.includes('e') ? dx : edge.includes('w') ? -dx : 0))),
      height: Math.max(1, Math.round(layout.height + (edge.includes('s') ? dy : edge.includes('n') ? -dy : 0))) }
  }
  // Room for the gesture: what the window takes and, while the desktop moves, a screen beyond the view. It only grows until the end.
  // It has to come before the library's own step: react-resizable applies its finite maxConstraints first.
  function makeRoom(move: Point = { x: 0, y: 0 }) {
    const drag = carried.current
    if (!drag || !onGrow) return
    const size = drag.resize ? pointedSize(drag) : drag.layout, margin = drag.resize ? 12 : 0
    const extent = (origin: number, length: number, view: number, seen: number, by: number, current: number) => {
      const needed = Math.ceil(Math.max(origin + length + margin, view + seen + Math.max(0, by) / scale))
      return needed > current ? needed + seen : current
    }
    // The left and top handles leave the opposite edge where it was.
    const right = drag.resize && !drag.resize.includes('e'), bottom = drag.resize && !drag.resize.includes('s')
    const width = extent(drag.resize ? drag.layout.x : Math.max(0, drag.raw.x), right ? drag.layout.width - margin : size.width, viewOrigin.x, visible.width, move.x, bounds.width)
    const height = extent(drag.resize ? drag.layout.y : Math.max(0, drag.raw.y), bottom ? drag.layout.height - margin : size.height, viewOrigin.y, visible.height, move.y, bounds.height)
    if (width <= bounds.width && height <= bounds.height) return
    // RGL defers prop-layout synchronization while a gesture is active.
    // Its compactor exposes the current items, including finite resize limits.
    if (drag.resize) for (const item of activeLayout.current) { item.maxW = width; item.maxH = height }
    flushSync(() => onGrow({ ...drag.layout, x: 0, y: 0, width, height }))
  }
  // One step per frame while the pointer is at an edge: moves the desktop and repeats the last pointer position, so the window stays under
  // the pointer even if it is still. To the right and down it makes room; to the left and up it goes back to the start.
  function followEdge(elapsed: number, now: number, repeat: () => void) {
    const drag = carried.current, view = grid.current?.closest('[data-slot="mobile-viewport"]')?.getBoundingClientRect()
    if (!drag || !view || blockedRef.current) return
    if (drag.raw.x >= 0) drag.reached = 0
    const speed = { x: drag.push.x?.(edgePull(drag.pointer.x, view.left, view.right), now) ?? 0, y: drag.push.y?.(edgePull(drag.pointer.y, view.top, view.bottom), now) ?? 0 }
    const move = { x: Math.max(-viewOrigin.x * scale, speed.x * elapsed), y: Math.max(-viewOrigin.y * scale, speed.y * elapsed) }
    drag.scrolling = move.x !== 0 || move.y !== 0
    makeRoom(move)
    if (!drag.scrolling) return
    if (move.x < 0 && move.x <= -viewOrigin.x * scale) drag.reached = Math.max(0, -drag.raw.x)
    flushSync(() => onPan?.(move.x, move.y))
    repeat()
  }
  useLayoutEffect(() => { pan.current = followEdge; room.current = makeRoom })
  function carry(node: HTMLElement, item: LayoutItem, event: Event, resize: false | ResizeEdge) {
    carried.current?.stop()
    const view = grid.current?.closest('[data-slot="mobile-viewport"]')?.getBoundingClientRect()
    if (!view) return
    let touch: Touch | undefined, sent = 0, repeating = false, frame = 0, before = Infinity
    const read = (event: Event) => {
      if (repeating) return
      if (event instanceof TouchEvent) touch = event.touches[0]
      const point = event instanceof TouchEvent ? event.touches[0] : event instanceof MouseEvent ? event : null
      if (point) drag.pointer = { x: point.clientX, y: point.clientY }
    }
    // The same position again, so that the library measures against the moved desktop.
    const repeat = () => {
      // react-resizable skips a step that changes nothing by its own count: one pixel back and forth, which underPointer does not use.
      sent = drag.resize ? 1 - sent : 0
      const clientX = drag.pointer.x + sent, clientY = drag.pointer.y + sent
      const moved = touch && new Touch({ identifier: touch.identifier, target: touch.target, clientX, clientY })
      repeating = true
      document.dispatchEvent(moved ? new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [moved], targetTouches: [moved], changedTouches: [moved] })
        : new MouseEvent('mousemove', { bubbles: true, cancelable: true, buttons: 1, clientX, clientY }))
      repeating = false
    }
    const step = (now: number) => {
      const elapsed = Math.max(0, Math.min(50, now - before)) / 1000
      before = now
      frame = requestAnimationFrame(step)
      pan.current(elapsed, now, repeat)
    }
    const drag: Carried = { id: item.i as ModuleId, layout: unpack(item, bounds), resize, node, pointer: { x: 0, y: 0 }, from: { x: 0, y: 0 }, raw: { x: item.x, y: item.y }, view: viewOrigin,
      push: { x: null, y: null }, reached: 0, minimum: null, scrolling: false,
      stop: () => { cancelAnimationFrame(frame); document.removeEventListener('mousemove', read, true); document.removeEventListener('touchmove', read, true); if (carried.current === drag) carried.current = null } }
    read(event)
    drag.from = onDesktop(drag.pointer)
    if (!resize || /[ew]/.test(resize)) drag.push.x = createEdgePush(edgePull(drag.pointer.x, view.left, view.right))
    if (!resize || /[ns]/.test(resize)) drag.push.y = createEdgePush(edgePull(drag.pointer.y, view.top, view.bottom))
    document.addEventListener('mousemove', read, true); document.addEventListener('touchmove', read, true)
    frame = requestAnimationFrame(step)
    carried.current = drag
  }
  const showDrag: EventCallback = (_layout, _old, item, _placeholder, _event, node) => {
    if (!node || !item || blockedRef.current) return
    node.style.setProperty('--module-drag-x', Math.max(0, item.x) + 'px')
    node.style.setProperty('--module-drag-y', Math.max(viewOrigin.y, item.y) + 'px')
    const width = squeezed()
    node.toggleAttribute('data-squeezed', width !== null)
    if (width !== null) node.style.setProperty('--module-drag-width', width + 'px')
  }
  const showResize: EventCallback = (_layout, _old, item, _placeholder, _event, node) => {
    if (!node || !item || blockedRef.current) return
    const container = node.closest<HTMLElement>('[data-module]')
    if (!container) return
    // RGL renders the raw pointer size during resize; draw the constrained size instead.
    container.style.setProperty('--module-resize-x', item.x + 'px')
    container.style.setProperty('--module-resize-y', item.y + 'px')
    container.style.setProperty('--module-resize-width', item.w + 'px')
    container.style.setProperty('--module-resize-height', item.h + 'px')
  }
  function commit(kind: 'move' | 'resize', ...[layout, , item, , , node]: Parameters<EventCallback>) {
    const width = kind === 'move' ? squeezed() : null
    const view = carried.current?.view
    carried.current?.stop()
    node?.style.removeProperty('--module-drag-width'); node?.removeAttribute('data-squeezed')
    node?.style.removeProperty('--module-drag-x'); node?.style.removeProperty('--module-drag-y')
    const container = node?.closest<HTMLElement>('[data-module]')
    container?.style.removeProperty('--module-resize-x'); container?.style.removeProperty('--module-resize-y'); container?.style.removeProperty('--module-resize-width'); container?.style.removeProperty('--module-resize-height')
    if (blockedRef.current || !item) { onGrowEnd?.(); return }
    const finalItem = layout.find(candidate => candidate.i === item.i)
    if (!finalItem) return
    const before = interrupted.current ? modules.find(module => module.id === item.i)?.layout : undefined
    if (before) {
      // RGL keeps the layout it hands over here as the final one.
      Object.assign(finalItem, { x: before.x, y: before.y, w: before.width, h: before.height })
      if (view) onPan?.((view.x - viewOrigin.x) * scale, (view.y - viewOrigin.y) * scale)
      onGrowEnd?.()
      return
    }
    const placed = unpack(finalItem, bounds)
    onLayout(item.i as ModuleId, width === null ? placed : { ...placed, x: 0, width })
  }
  return (
    <div ref={grid} data-grid-surface="dashboard" style={{ position: 'relative' }} onPointerDownCapture={event => {
      if (blockedRef.current) return
      draggedModule.current = null
      interrupted.current = false
      iconTap.current = null
      const target = event.target as Element, container = target.closest<HTMLElement>('[data-module]')
      if (!container || target.closest('button:not(.module-icon, .react-resizable-handle),input,textarea,select')) return
      const icon = target.closest<HTMLButtonElement>('.module-header .module-icon')
      if (icon && event.pointerType === 'touch') iconTap.current = { pointerId: event.pointerId, icon }
      const handle = target.closest('.react-resizable-handle')
      const resize = handle ? RESIZE_EDGES.find(edge => handle.classList.contains('react-resizable-handle-' + edge)) ?? false : false
      if (!resize && !target.closest('.module-header')) return
      const module = modules.find(module => module.id === container.dataset.module)
      if (module) gesture.current = { pointerId: event.pointerId, layout: module.layout, resize }
    }} onPointerUpCapture={event => {
      const tap = iconTap.current
      if (!tap || tap.pointerId !== event.pointerId) return
      iconTap.current = null
      if (blockedRef.current || draggedModule.current) return
      // react-draggable prevents the native touch click, even below its drag threshold.
      // Keep a pointer click so the viewport can still cancel a multi-finger sequence.
      tap.icon.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
    }} onPointerCancelCapture={() => { iconTap.current = null }}>
    {/* Empty desktop under the windows: the grid lets pointers through to it (react-grid-layout.css), windows keep theirs. */}
    <ContextMenu><ContextMenuTrigger asChild disabled={blocked || !desktopMenu || desktopMenu.disabled}>
      <div data-slot="desktop-backdrop" aria-hidden="true" style={{ position: 'absolute', top: 0, left: 0, width: bounds.width, height: bounds.height }} />
    </ContextMenuTrigger>
      {desktopMenu && <ContextMenuContent aria-label="Escritorio">
        <ContextMenuItem onSelect={desktopMenu.onAutoArrange}>Ordenar módulos</ContextMenuItem>
        <ContextMenuItem onSelect={desktopMenu.onCollapseAll}>Recoger todos en barras</ContextMenuItem>
      </ContextMenuContent>}
    </ContextMenu>
    <GridLayout width={bounds.width} layout={layout} autoSize={false} style={{ height: bounds.height }}
      gridConfig={{ cols: bounds.width, rowHeight: 1, maxRows: bounds.height, margin: [0, 0], containerPadding: [0, 0] }}
      compactor={keepLayout}
      constraints={[underPointer, magneticEdges, contentMinimum, origin, minMaxSize]}
      positionStrategy={{ ...transformStrategy, scale }}
      dragConfig={{ enabled: !blocked, bounded: false, handle: '.module-header', cancel: 'button:not(.module-icon),input,textarea,select' }}
      resizeConfig={{ enabled: !blocked, handles: RESIZE_EDGES, handleComponent: (axis, ref) => axis !== 'se' && axis !== 'sw'
        // Edges and top corners: an invisible area centred on the border (the bottom corners keep their icon and the keyboard).
        ? <span aria-hidden="true" className={'react-resizable-handle react-resizable-handle-' + axis} ref={node => {
          if (typeof ref === 'function') ref(node)
          else if (ref) ref.current = node
        }} />
        : <button type="button" ref={node => {
        if (typeof ref === 'function') ref(node)
        else if (ref) ref.current = node
      }} className={'react-resizable-handle react-resizable-handle-' + axis} disabled={blocked}
        aria-label="Redimensionar módulo" aria-description={RESIZE_INSTRUCTIONS} title={RESIZE_INSTRUCTIONS}
        onKeyDown={resizeWithKeyboard}><HandleBottomRight aria-hidden="true" /></button> }}
      onDragStart={(...args) => {
        if (!blockedRef.current && args[2]) {
          draggedModule.current = args[2].i as ModuleId
          onActive(draggedModule.current)
          if (args[5]) carry(args[5], args[2], args[4], false)
        }
        showDrag(...args)
      }} onDrag={showDrag} onDragStop={(...args) => commit('move', ...args)} onResizeStart={(...args) => {
        if (!blockedRef.current && args[2] && args[5] && gesture.current?.resize) carry(args[5], args[2], args[4], gesture.current.resize)
        showResize(...args)
      }} onResize={showResize} onResizeStop={(...args) => commit('resize', ...args)}>
      {modules.map(({ id, layout, resetSizeOnMount, restoreRevision }) => (
        // RGL enters its pending drag state on press, before onDragStart runs.
        // Keep the current position available until constrained drag coordinates exist.
        <div key={id} data-module={id} role="group" aria-label={MODULE_REGISTRY[id].name} data-x={layout.x} data-y={layout.y} data-width={layout.width} data-height={layout.height}
          style={{ zIndex: layers.indexOf(id) + 1, '--module-x': layout.x + 'px', '--module-y': layout.y + 'px' } as CSSProperties}
          onPointerDown={() => {
            if (blockedRef.current) return
            onActive(id)
          }} onFocusCapture={() => { if (!blockedRef.current) onActive(id) }}
          onClickCapture={event => {
            // A completed icon drag must not also contract or restore the window.
            if (draggedModule.current === id && event.detail !== 0) { event.preventDefault(); event.stopPropagation() }
          }}>
          <ModuleErrorBoundary key={`${navigationKey}.${generation}`} name={MODULE_REGISTRY[id].name} onRetry={() => onRetry(id)} onClose={() => onClose(id)}>
          {/* Mount the frame with its loaded content so size and scroll restore together. */}
          <Suspense fallback={null}>
          <ModuleFrame onActions={onActions} id={id} width={layout.width} navigationKey={navigationKey ? navigationKey + '.' + id : undefined} resetSizeOnMount={Boolean(resetSizeOnMount)} restoreRevision={restoreRevision} height={layout.height} generation={generation} locateToken={locationHighlight?.id === id ? locationHighlight.sequence : 0} active={active === id} onFront={() => onActive(id)} onPark={size => park(id, size)} onReset={onReset ? () => onReset(id) : undefined} onClose={() => onClose(id)} onFit={size => {
            if (blockedRef.current) return
            // Expanding a bar can take the window out of view: the desktop follows it, as when it is moved.
            const next = { ...layout, ...size }; onGrow?.(next); onLayout(id, next, layout.height <= 29 && size.height > 29)
            // RGL copies the new layout into its state in an effect, after one paint with the old box:
            // write the size now so content-driven resizes (timers, history rows) never flash.
            const item = resetSizeOnMount ? null : grid.current?.querySelector<HTMLElement>('[data-module="' + id + '"]')
            if (item) { item.style.width = next.width + 'px'; item.style.height = next.height + 'px' }
          }}><Fragment key={revisions[id] ?? 0}><ModuleContent id={id} renderModule={renderModule} /></Fragment></ModuleFrame>
          </Suspense>
          </ModuleErrorBoundary>
        </div>
      ))}
    </GridLayout>
    <span className="visually-hidden" role="status">{announcement}</span>
    </div>
  )
}
