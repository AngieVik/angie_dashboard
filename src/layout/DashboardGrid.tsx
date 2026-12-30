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
import { constrainWindowContentSize, measureModuleContentFit } from './windowContentSize'
import type { ModuleId, ModuleLayout, Size } from './layoutTypes'
import { SCROLLBAR_SIZE } from './workspaceExtent'
import { edgeOvershoot, edgeReturnSpeed, edgeSpeed, EDGE_RESISTANCE, squeezeMinimum, squeezeWidth } from './edgeDrag'
import { useViewportInteraction } from './ViewportContext'
import { HandleBottomRight } from './HandleBottomRight'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { keyboardResizeDelta, RESIZE_INSTRUCTIONS, resizeAnnouncement } from './keyboardResize'

// Windows resize from their bottom corners (with a visible handle), their top corners and every edge.
const RESIZE_EDGES = ['sw', 'se', 'nw', 'ne', 'w', 'e', 'n', 's'] as const
type ResizeEdge = typeof RESIZE_EDGES[number]

export interface OpenModule { id: ModuleId; layout: ModuleLayout; /** 'in-view': opened by hand, so it must appear whole in view. */ resetSizeOnMount?: boolean | 'in-view'; restoreRevision?: number }
const unpack = (item: LayoutItem, bounds: Size): ModuleLayout => ({ x: item.x, y: item.y, width: item.w, height: item.h, referenceSize: { ...bounds } })

// Invoke the renderer below the boundary, including failures while assembling JSX.
function ModuleContent({ id, renderModule }: { id: ModuleId; renderModule?: (id: ModuleId) => ReactNode }) {
  return renderModule?.(id)
}

export function DashboardGrid({ modules, bounds, visible = bounds, layers, scale, active, onActive, onClose, onRetry, onLayout, onGrow, onGrowEnd, onPan, renderModule, generation = 0, magnet = false, magnetOptions = DEFAULT_MAGNET_OPTIONS, navigationKey, viewOrigin = { x: 0, y: 0 }, revisions = {}, locationHighlight, onReset, onActions, desktopMenu }: {
  modules: readonly OpenModule[]; bounds: Size; visible?: Size; layers: readonly ModuleId[]; scale: number; active: ModuleId | null; onActive: (id: ModuleId) => void
  onClose: (id: ModuleId) => void; onLayout: (id: ModuleId, layout: ModuleLayout, kind?: 'move' | 'resize') => void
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
  // Window being carried: where the pointer asks for it, how far out of view it began and the narrowest it may get.
  const carried = useRef<{ raw: { x: number; y: number }; start: { left: number; top: number; right: number; bottom: number }; node: HTMLElement; layout: ModuleLayout; minimum: number | null; scrolling: boolean; frame: number; stop: () => void } | null>(null)
  const pan = useRef<(elapsed: number, pointer: { x: number; y: number }, repeat: () => void) => void>(() => {})
  useEffect(() => () => carried.current?.stop(), [])
  const gesture = useRef<{ pointerId: number; x: number; y: number; layout: ModuleLayout; resize: false | ResizeEdge } | null>(null)
  // Capture raw pointer movement before react-resizable applies its finite
  // maxConstraints. Growing cols and width together keeps one column = one pixel.
  useEffect(() => {
    function prepare(event: PointerEvent) {
      const start = gesture.current
      if (!start || start.pointerId !== event.pointerId || blockedRef.current || !onGrow) return
      // A window being moved makes its room in followEdge, as the desktop follows it.
      if (!start.resize) return
      const dx = (event.clientX - start.x) / scale, dy = (event.clientY - start.y) / scale
      // Only the right and bottom edges can need more desktop (the left and top ones stop at the workspace).
      const right = start.resize.includes('e'), bottom = start.resize.includes('s')
      const next = { ...start.layout, width: right ? Math.max(1, Math.round(start.layout.width + dx)) : start.layout.width,
        height: bottom ? Math.max(1, Math.round(start.layout.height + dy)) : start.layout.height }
      if (next.x + next.width + 12 > bounds.width || next.y + next.height + 12 > bounds.height) {
        const reserve = { ...next, width: next.width + (next.x + next.width + 12 > bounds.width ? visible.width : 0),
          height: next.height + (next.y + next.height + 12 > bounds.height ? visible.height : 0) }
        // RGL defers prop-layout synchronization while a gesture is active.
        // Its compactor exposes the current items, including finite resize limits.
        for (const item of activeLayout.current) {
          item.maxW = Math.max(bounds.width, reserve.x + reserve.width + 12)
          item.maxH = Math.max(bounds.height, reserve.y + reserve.height + 12)
        }
        flushSync(() => onGrow(reserve))
      }
    }
    function end() {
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
  }, [bounds, visible, scale, onGrow, onGrowEnd, blockedRef])
  const layout = modules.map(({ id, layout }) => {
    const minimum = layout.height <= 29
      ? { width: MODULE_REGISTRY[id].minimum[0], height: MODULE_REGISTRY[id].minimum[1] }
      : moduleExpandedMinimumSize(id)
    return { i: id, x: layout.x, y: layout.y, w: layout.width, h: layout.height,
      minW: minimum.width, minH: minimum.height, maxW: bounds.width, maxH: bounds.height,
      isDraggable: !blocked, isResizable: !blocked && layout.height > 29 }
  })
  const origin: LayoutConstraint = { name: 'workspace-origin', constrainPosition: (_item, x, y) => ({ x: Math.max(viewOrigin.x, x), y: Math.max(viewOrigin.y, y) }),
    // Growing from the left or top edge stops at the edge of the workspace.
    constrainSize: (item, w, h, handle) => ({ w: handle.includes('w') ? Math.min(w, item.x + item.w - viewOrigin.x) : w,
      h: handle.includes('n') ? Math.min(h, item.y + item.h - viewOrigin.y) : h }) }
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
    const size = constrainWindowContentSize(frame, { width: Math.max(w, minimum.width), height: Math.max(h, minimum.height) }, definition.sizeMode)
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
      onLayout(item.i as ModuleId, unpack({ ...item, ...size, x: handle === 'sw' ? item.x + item.w - size.w : item.x }, bounds), 'resize')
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
    onGrow?.(next); onLayout(id, next, 'resize'); onActive(id)
  }
  // Pushed against the left edge of the desktop, a large window narrows from its right side; coming back it recovers its width.
  function squeezed() {
    const drag = carried.current
    if (!drag || drag.layout.height <= 29 || viewOrigin.x > 0) return null
    const push = viewOrigin.x - drag.raw.x - drag.start.left - EDGE_RESISTANCE / scale
    if (push <= 0) return null
    const id = drag.node.dataset.module as ModuleId
    drag.minimum ??= squeezeMinimum(id, constrainWindowContentSize(drag.node.querySelector<HTMLElement>('.module-frame'), { width: moduleExpandedMinimumSize(id).width, height: drag.layout.height }, MODULE_REGISTRY[id].sizeMode).width)
    const width = squeezeWidth(drag.layout.width, push, drag.minimum)
    return width < drag.layout.width ? width : null
  }
  // One step per frame while a carried window is past an edge: moves the desktop and repeats the last pointer position, so the window
  // stays under the pointer even if it is still. To the right and down it makes room; to the left and up it goes back to the start.
  function followEdge(elapsed: number, pointer: { x: number; y: number }, repeat: () => void) {
    const drag = carried.current, view = grid.current?.closest('[data-slot="mobile-viewport"]')?.getBoundingClientRect()
    if (!drag || !view || blockedRef.current) return
    const box = drag.node.getBoundingClientRect()
    if (drag.raw.x >= viewOrigin.x) drag.start.left = 0
    if (drag.raw.y >= viewOrigin.y) drag.start.top = 0
    const back = (origin: number, raw: number, start: number, near: number) => Math.min(origin * scale, edgeReturnSpeed((origin - raw - start) * scale, near) * elapsed)
    const left = back(viewOrigin.x, drag.raw.x, drag.start.left, pointer.x - view.left), top = back(viewOrigin.y, drag.raw.y, drag.start.top, pointer.y - view.top)
    const dx = left > 0 ? -left : edgeSpeed(box.right - (view.right - SCROLLBAR_SIZE) - drag.start.right) * elapsed
    const dy = top > 0 ? -top : edgeSpeed(box.bottom - (view.bottom - SCROLLBAR_SIZE) - drag.start.bottom) * elapsed
    drag.scrolling = dx !== 0 || dy !== 0
    if (!drag.scrolling) return
    // On reaching the start it stops there: narrowing the window takes a further push.
    if (left > 0 && left >= viewOrigin.x * scale) drag.start.left = viewOrigin.x - drag.raw.x
    flushSync(() => {
      // The room lasts as long as the view needs it, or the desktop would jump while going back.
      const x = Math.max(viewOrigin.x, drag.raw.x), y = Math.max(viewOrigin.y, drag.raw.y)
      onGrow?.({ ...drag.layout, x: x + (dx > 0 || viewOrigin.x > 0 ? visible.width : 0), y: y + (dy > 0 || viewOrigin.y > 0 ? visible.height : 0) })
      onPan?.(dx, dy)
    })
    repeat()
  }
  useLayoutEffect(() => { pan.current = followEdge })
  function carry(node: HTMLElement, item: LayoutItem, event: Event) {
    carried.current?.stop()
    const view = grid.current?.closest('[data-slot="mobile-viewport"]')?.getBoundingClientRect(), box = node.getBoundingClientRect()
    if (!view) return
    // The last real pointer event; repeating it makes react-draggable measure again against the moved desktop.
    let last: { x: number; y: number; touch?: Touch } = { x: 0, y: 0 }, sent = false
    const read = (event: Event) => {
      if (sent) return
      if (event instanceof MouseEvent) last = { x: event.clientX, y: event.clientY }
      else if (event instanceof TouchEvent && event.touches[0]) last = { x: event.touches[0].clientX, y: event.touches[0].clientY, touch: event.touches[0] }
    }
    const repeat = () => {
      sent = true
      document.dispatchEvent(last.touch ? new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [last.touch], targetTouches: [last.touch], changedTouches: [last.touch] })
        : new MouseEvent('mousemove', { bubbles: true, cancelable: true, buttons: 1, clientX: last.x, clientY: last.y }))
      sent = false
    }
    read(event)
    document.addEventListener('mousemove', read, true); document.addEventListener('touchmove', read, true)
    let before = Infinity
    const drag = { raw: { x: item.x, y: item.y }, layout: unpack(item, bounds), node, minimum: null, scrolling: false, frame: 0,
      start: { ...edgeOvershoot(box, view, scale) },
      stop: () => { cancelAnimationFrame(drag.frame); document.removeEventListener('mousemove', read, true); document.removeEventListener('touchmove', read, true); if (carried.current === drag) carried.current = null } }
    const step = (now: number) => {
      const elapsed = Math.max(0, Math.min(50, now - before)) / 1000
      before = now
      drag.frame = requestAnimationFrame(step)
      pan.current(elapsed, last, repeat)
    }
    drag.frame = requestAnimationFrame(step)
    carried.current = drag
  }
  const showDrag: EventCallback = (_layout, _old, item, _placeholder, _event, node) => {
    if (!node || !item || blockedRef.current) return
    node.style.setProperty('--module-drag-x', Math.max(viewOrigin.x, item.x) + 'px')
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
    if (kind === 'move') carried.current?.stop()
    node?.style.removeProperty('--module-drag-width'); node?.removeAttribute('data-squeezed')
    node?.style.removeProperty('--module-drag-x'); node?.style.removeProperty('--module-drag-y')
    const container = node?.closest<HTMLElement>('[data-module]')
    container?.style.removeProperty('--module-resize-x'); container?.style.removeProperty('--module-resize-y'); container?.style.removeProperty('--module-resize-width'); container?.style.removeProperty('--module-resize-height')
    if (blockedRef.current || !item) { if (kind === 'move') onGrowEnd?.(); return }
    const finalItem = layout.find(candidate => candidate.i === item.i)
    if (!finalItem) return
    const placed = unpack(finalItem, bounds)
    onLayout(item.i as ModuleId, width === null ? placed : { ...placed, x: Math.ceil(viewOrigin.x), width }, kind)
  }
  return (
    <div ref={grid} data-grid-surface="dashboard" style={{ position: 'relative' }} onPointerDownCapture={event => {
      if (blockedRef.current) return
      draggedModule.current = null
      iconTap.current = null
      const target = event.target as Element, container = target.closest<HTMLElement>('[data-module]')
      if (!container || target.closest('button:not(.module-icon, .react-resizable-handle),input,textarea,select')) return
      const icon = target.closest<HTMLButtonElement>('.module-header .module-icon')
      if (icon && event.pointerType === 'touch') iconTap.current = { pointerId: event.pointerId, icon }
      const handle = target.closest('.react-resizable-handle')
      const resize = handle ? RESIZE_EDGES.find(edge => handle.classList.contains('react-resizable-handle-' + edge)) ?? false : false
      if (!resize && !target.closest('.module-header')) return
      const module = modules.find(module => module.id === container.dataset.module)
      if (module) gesture.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, layout: module.layout, resize }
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
      constraints={[magneticEdges, contentMinimum, origin, minMaxSize]}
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
          if (args[5]) carry(args[5], args[2], args[4])
        }
        showDrag(...args)
      }} onDrag={showDrag} onDragStop={(...args) => commit('move', ...args)} onResizeStart={showResize} onResize={showResize} onResizeStop={(...args) => commit('resize', ...args)}>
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
            const next = { ...layout, ...size }; onGrow?.(next); onLayout(id, next, layout.height <= 29 && size.height > 29 ? 'move' : 'resize')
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
