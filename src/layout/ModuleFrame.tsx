import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent, ReactNode } from 'react'
import { FileText, Proportions, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { moduleCollapsedWidth, moduleCompactsInPlace, moduleRemembersSize, moduleExpandedMinimumSize, MODULE_ICONS, MODULE_REGISTRY } from './moduleRegistry'
import type { ModuleId, Size } from './layoutTypes'
import { ModuleSizeContext } from './ModuleSizeContext'
import type { ContentSizeRequest } from './ModuleSizeContext'
import { followContent, NATURAL_GROWTH } from './contentGrowth'
import { ModuleZoomContext } from './ModuleZoomContext'
import { registerModuleZoom } from './moduleZoomStore'
import { useViewportInteraction } from './ViewportContext'
import type { ModuleGesture } from './ViewportContext'
import { readNavigation, writeNavigation } from './navigationStorage'
import { constrainWindowContentSize, measureModuleAutoSize, measureModuleBaseSize } from './windowContentSize'
import styles from './moduleFrame.module.css'
import controlStyles from './controlButton.module.css'

function scrollKey(element: HTMLElement, root: HTMLElement) {
  if (element === root) return 'content'
  return [element.tagName, [...element.classList].join('.'), element.getAttribute('aria-label') ?? ''].join('|')
}

type ModuleAction = 'front' | 'toggle' | 'roll' | 'collapse' | 'contract' | 'expand' | 'fit' | 'reset-zoom' | 'clear-close' | 'reset' | 'close'
export type ModuleActions = (action: ModuleAction) => Size | undefined

interface ScrollAxis { element: HTMLElement; offset: number; ratio: number; maximum: number }

export function ModuleFrame({ id, title, icon, active, onClose, onFit, children, generation = 0, locateToken = 0, height, width, navigationKey, resetSizeOnMount = false, restoreRevision = 0, onFront, onPark, onReset, onActions }: {
  id?: ModuleId; title?: string; icon?: LucideIcon; active: boolean; onClose: () => void; onFit?: (size: Size) => void; children?: ReactNode
  generation?: number; locateToken?: number; height?: number; width?: number; navigationKey?: string; resetSizeOnMount?: boolean; restoreRevision?: number
  onFront?: () => void; onPark?: (size: Size) => void; onReset?: () => void
  onActions?: (id: ModuleId, actions: ModuleActions | null) => void
}) {
  const name = title ?? (id ? MODULE_REGISTRY[id].name : ''), Icon = icon ?? (id ? MODULE_ICONS[id] : FileText)
  const sizeMode = id ? MODULE_REGISTRY[id].sizeMode : 'specific'
  const growsWithItems = id === 'elements' || id === 'dotations' || id === 'information' || id === 'timeline' || id === 'notebook'
  const hasStatusBar = id === 'map' || id === 'plan'
  const [initialNavigation] = useState(() => readNavigation(navigationKey))
  const [scale, setScale] = useState(initialNavigation.scale)
  const [statusSlot, setStatusSlot] = useState<HTMLDivElement | null>(null)
  const [collapsedGeneration, setCollapsedGeneration] = useState<number | null>(null)
  const [iconCollapsed, setIconCollapsed] = useState(false)
  const lastToggle = useRef(-Infinity)
  const [, setActionError] = useValidationNotice(null, generation)
  const fitContentRef = useRef<(() => Size) | null>(null)
  const beginGestureRef = useRef<(() => ModuleGesture | null) | null>(null)
  // Dialogs, and modules marked remembersSize, expand back to the size they had when collapsed.
  const remembersSize = moduleRemembersSize(id)
  const rememberedSize = useRef<Size | undefined>(undefined)
  const initialSizePending = useRef(resetSizeOnMount)
  // Last size set automatically; while the window keeps it, added or removed items resize it.
  const naturalSize = useRef<Size | null>(null)
  const naturalChecked = useRef(false)
  // `opened`: the size the editor left; another one means it was set by hand meanwhile.
  const editorEntrySize = useRef<(Size & { opened?: Size }) | null>(null)
  // Calendar, Clock, Calculator and Sol: what the window has grown by itself.
  const followsContent = id === 'calendar' || id === 'clock' || id === 'calculator' || id === 'solar'
  const growth = useRef(initialNavigation.growth ?? null)
  const savedScrolls = useRef(initialNavigation.scrolls ?? {})
  const previousScale = useRef(scale)
  useLayoutEffect(() => {
    if (!restoreRevision) return
    initialSizePending.current = false
  }, [restoreRevision])
  const collapsed = height === undefined ? iconCollapsed || collapsedGeneration === generation : height <= 29
  // Highlight from the header icon: shown for 4 s, also when the system reduces motion (then it does not blink).
  const [expiredLocate, setExpiredLocate] = useState(0)
  useEffect(() => {
    if (!locateToken) return
    const timer = setTimeout(() => setExpiredLocate(locateToken), 4000)
    return () => clearTimeout(timer)
  }, [locateToken])
  const locating = locateToken > 0 && expiredLocate !== locateToken
  const collapseLabel = (collapsed ? 'Desplegar ' : 'Plegar ') + name
  const iconOnly = width === undefined ? iconCollapsed : width <= 29 && collapsed
  const content = useRef<HTMLDivElement>(null), frame = useRef<HTMLElement>(null)
  const { blocked, blockedRef, moduleNavigationsRef } = useViewportInteraction()
  const currentScale = useRef(scale)
  const drag = useRef<{ id: number; x: number; y: number; horizontal?: ScrollAxis; vertical?: ScrollAxis; textarea?: HTMLTextAreaElement; dragSource?: boolean } | null>(null)
  const dragged = useRef(false)
  const iconPointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const iconDragged = useRef(false)
  const persist = useCallback(() => {
    writeNavigation(navigationKey, { ...readNavigation(navigationKey), scale: currentScale.current, offsetX: 0, offsetY: 0, scrolls: savedScrolls.current, growth: growth.current })
  }, [navigationKey])
  function expandedSize() {
    const remembered = remembersSize ? rememberedSize.current : undefined
    return remembered ?? (id ? measureModuleBaseSize(frame.current, id) : { width: 360, height: 180 })
  }
  function rememberSize() {
    const section = frame.current
    if (!remembersSize || !section || collapsed || section.offsetWidth <= 29 || section.offsetHeight <= 29) return
    rememberedSize.current = { width: section.offsetWidth, height: section.offsetHeight }
  }
  function restore() {
    const size = expandedSize()
    if (id) naturalSize.current = size
    if (!remembersSize || !rememberedSize.current) growth.current = { by: NATURAL_GROWTH, at: size }
    setCollapsedGeneration(null); setIconCollapsed(false)
    onFit?.(size)
    persist()
    return size
  }
  // park 'always': also the modules that otherwise collapse in place (the header icon's triple click).
  function compact(icon: boolean, park: boolean | 'always' = false) {
    const section = frame.current
    if (blockedRef.current || !section || !onFit) return
    rememberSize()
    setCollapsedGeneration(generation); setIconCollapsed(icon)
    const size = icon ? { width: 27, height: 27 } : { width: moduleCollapsedWidth(id), height: 27 }
    if (park && onPark && (park === 'always' || !moduleCompactsInPlace(id))) onPark(size)
    else onFit(size)
  }
  function allowToggle() {
    const now = performance.now()
    if (blockedRef.current || !onFit || now - lastToggle.current < 500) return false
    lastToggle.current = now
    return true
  }
  function toggleCollapse() {
    if (!allowToggle()) return
    if (collapsed) restore()
    else compact(false)
  }
  function toggleIcon() {
    if (blockedRef.current || !onFit) return
    const iconOnly = width === undefined ? iconCollapsed : width <= 29 && collapsed
    if (iconOnly) restore()
    else compact(true)
  }
  function fitContent() {
    const section = frame.current, node = content.current
    if (blockedRef.current || !section || !node || !onFit) return
    const controls = section.querySelector<HTMLElement>('.module-controls')
    const hidden = node.hidden, controlsHidden = controls?.hidden
    section.dataset.fitting = 'true'; node.hidden = false
    if (controls) controls.hidden = false
    try {
      const body = node.firstElementChild as HTMLElement | null
      const measured = fitContentRef.current?.() ?? { width: body?.scrollWidth ?? 0, height: body?.scrollHeight ?? 0 }
      const header = section.querySelector<HTMLElement>('.module-header')!
      const minimum = moduleExpandedMinimumSize(id)
      const size = { width: Math.max(minimum.width, Math.ceil(Math.max(measured.width, header.scrollWidth) + 2)),
        height: Math.max(minimum.height, Math.ceil(measured.height + header.offsetHeight + (controls?.offsetHeight ?? 0) + 2)) }
      setCollapsedGeneration(null); setIconCollapsed(false)
      growth.current = { by: NATURAL_GROWTH, at: size }
      onFit(size); persist()
    } finally {
      delete section.dataset.fitting; node.hidden = hidden
      if (controls) controls.hidden = controlsHidden ?? false
    }
  }
  function reset(close: boolean) {
    if (blockedRef.current || !onReset) return
    try { onReset(); setActionError(null); if (close) onClose() }
    catch (error) { setActionError(error instanceof Error ? error.message : 'No se pudo limpiar el módulo.') }
  }
  useLayoutEffect(() => {
    // Dialogs have no module definition and retain their own expanded size in memory.
    const section = frame.current
    const currentWidth = width ?? section?.offsetWidth ?? 0, currentHeight = height ?? section?.offsetHeight ?? 0
    if (id || currentWidth <= 29 || currentHeight <= 29) return
    rememberedSize.current = { width: currentWidth, height: currentHeight }
  }, [id, width, height])
  useLayoutEffect(() => {
    // A restored window that still has its natural size keeps following its items.
    if (naturalChecked.current || !(growsWithItems || followsContent) || !id || !frame.current || width === undefined || height === undefined) return
    naturalChecked.current = true
    if (initialSizePending.current) return
    const size = measureModuleBaseSize(frame.current, id)
    if (!sameSize(size, width, height)) return
    naturalSize.current = size
    growth.current ??= { by: NATURAL_GROWTH, at: size }
  }, [growsWithItems, followsContent, id, width, height])
  useLayoutEffect(() => {
    if (!initialSizePending.current || !id || !frame.current || blockedRef.current || !onFit) return
    initialSizePending.current = false
    const size = measureModuleBaseSize(frame.current, id)
    naturalSize.current = size
    growth.current = { by: NATURAL_GROWTH, at: size }
    onFit(size)
  }, [id, blockedRef, onFit])
  const changeScale = useCallback((requested: number) => {
    if (!Number.isFinite(requested)) return
    const next = Math.min(2, Math.max(.25, requested))
    currentScale.current = next
    setScale(next)
  }, [])
  useLayoutEffect(() => {
    const ratio = scale / previousScale.current
    previousScale.current = scale
    const node = content.current
    if (node && id !== 'board' && id !== 'timeline' && ratio !== 1) {
      for (const element of [node, ...node.querySelectorAll<HTMLElement>('*')]) {
        if (element.scrollLeft || element.scrollTop) { element.scrollLeft *= ratio; element.scrollTop *= ratio }
      }
    }
    currentScale.current = scale; persist()
  }, [scale, persist, id])
  useLayoutEffect(() => {
    const node = content.current
    if (!node || id === 'timeline') return
    const nodes = [node, ...node.querySelectorAll<HTMLElement>('*')]
    nodes.forEach(element => {
      const saved = savedScrolls.current[scrollKey(element, node)]
      if (saved) { element.scrollLeft = saved.left; element.scrollTop = saved.top }
    })
  }, [navigationKey, id])
  useLayoutEffect(() => {
    const element = frame.current?.closest<HTMLElement>('[data-module]') ?? frame.current
    if (!element || !moduleNavigationsRef) return
    const navigations = moduleNavigationsRef.current
    const navigation = { element,
      beginGesture: () => beginGestureRef.current?.() ?? null }
    navigations.set(element, navigation)
    return () => { if (navigations.get(element) === navigation) navigations.delete(element) }
  }, [moduleNavigationsRef])
  useEffect(() => {
    const node = content.current
    if (!node) return
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey) return
      if (blockedRef.current) { event.preventDefault(); return }
      // A list that only overflows sideways scrolls sideways with the plain wheel.
      const target = event.target instanceof Element ? event.target : null
      if (!target || event.deltaX || target.closest('[data-map-surface],.board-area')) return
      let sideways: HTMLElement | null = null
      for (let element: Element | null = target; element && node.contains(element); element = element.parentElement) {
        if (!(element instanceof HTMLElement)) continue
        const style = getComputedStyle(element)
        if (/auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight) return
        if (!sideways && /auto|scroll/.test(style.overflowX) && element.scrollWidth > element.clientWidth) sideways = element
      }
      if (!sideways) return
      event.preventDefault()
      sideways.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [blockedRef])
  useEffect(() => {
    const node = frame.current
    if (!node || moduleNavigationsRef) return
    // Ctrl + wheel stays with the browser's page zoom (Leaflet must not take it).
    function wheel(event: WheelEvent) { if (event.ctrlKey) event.stopPropagation() }
    node.addEventListener('wheel', wheel, { capture: true, passive: true })
    return () => node.removeEventListener('wheel', wheel, true)
  }, [moduleNavigationsRef])
  useEffect(() => { if (blocked) drag.current = null }, [blocked])
  useEffect(() => {
    if (!id) return
    return registerModuleZoom(id, { scale, change: value => { if (!blockedRef.current) changeScale(value) } })
  }, [id, scale, changeScale, blockedRef])
  // The dashboard menu uses the current frame actions without moving local controls.
  useLayoutEffect(() => {
    if (!id) return
    onActions?.(id, action => {
      if (blockedRef.current) return
      switch (action) {
        case 'front': onFront?.(); break
        case 'toggle': toggleCollapse(); break
        case 'roll': compact(false, 'always'); break
        case 'collapse': compact(false, true); break
        case 'contract': compact(true, true); break
        case 'expand': if (collapsed) return restore(); break
        case 'fit': fitContent(); break
        case 'reset-zoom': changeScale(1); break
        case 'clear-close': reset(true); break
        case 'reset': reset(false); break
        case 'close': onClose(); break
      }
    })
    return () => onActions?.(id, null)
  })
  function startPan(event: PointerEvent<HTMLDivElement>) {
    dragged.current = false
    // The middle button moves the desktop (useViewportGestures), not the content.
    if (blockedRef.current || event.button !== 0 || !event.isPrimary) return
    const target = event.target
    if (!(target instanceof Element)) return
    const textarea = event.pointerType === 'touch' && target instanceof HTMLTextAreaElement && !target.disabled ? target : undefined
    // Mouse text selection stays native. Touch scrolling starts only after the
    // movement threshold, and an existing text selection keeps its native handles.
    if (textarea && textarea.selectionStart !== textarea.selectionEnd) return
    if (!textarea && target.closest('input,textarea,select,[data-slot="select"],[role="checkbox"],[role="slider"],[role="radio"],[data-board-mode],[role="separator"][aria-valuenow],[contenteditable="true"],.board-area,.notebook-handle,[data-map-surface]')) return
    // A card of Grupos is dragged to change its order, also when its list scrolls; by touch, only once chosen (GroupTree).
    const card = target.closest('[data-card]')
    if (card && (event.pointerType !== 'touch' || card.hasAttribute('data-selected'))) return
    let horizontal: ScrollAxis | undefined, vertical: ScrollAxis | undefined
    for (let element: Element | null = target; element && event.currentTarget.contains(element); element = element.parentElement) {
      if (!(element instanceof HTMLElement)) continue
      const style = getComputedStyle(element), rect = element.getBoundingClientRect()
      const ratio = element.offsetWidth ? rect.width / element.offsetWidth || 1 : 1
      if (!horizontal && (element === textarea || /auto|scroll/.test(style.overflowX)) && element.scrollWidth > element.clientWidth) horizontal = { element, offset: element.scrollLeft, ratio, maximum: element.scrollWidth - element.clientWidth }
      if (!vertical && (element === textarea || /auto|scroll/.test(style.overflowY)) && element.scrollHeight > element.clientHeight) vertical = { element, offset: element.scrollTop, ratio, maximum: element.scrollHeight - element.clientHeight }
    }
    // A horizontal drag source (rows of Pines) keeps sideways drags for itself; vertical drags still scroll.
    if (horizontal || vertical) drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal, vertical, textarea, dragSource: !!target.closest('[data-horizontal-drag]') }
  }
  function movePan(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId || blockedRef.current) return
    if (!dragged.current && start.textarea && start.textarea.selectionStart !== start.textarea.selectionEnd) { drag.current = null; return }
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (!dragged.current && Math.hypot(dx, dy) <= 4) return
    if (!dragged.current && start.dragSource && Math.abs(dx) > Math.abs(dy)) { drag.current = null; return }
    dragged.current = true
    event.preventDefault(); event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    if (start.horizontal) { const axis = start.horizontal; axis.element.scrollLeft = Math.max(0, Math.min(axis.maximum, axis.offset - dx / axis.ratio)) }
    if (start.vertical) { const axis = start.vertical; axis.element.scrollTop = Math.max(0, Math.min(axis.maximum, axis.offset - dy / axis.ratio)) }
  }
  const requestContentSpace = useCallback((request: ContentSizeRequest) => {
    const section = frame.current
    if (blockedRef.current || collapsed || !section || !onFit || section.closest('.resizing')) return
    if (request === 'items') {
      // Grow or shrink with the items only while the user has not resized the window by hand.
      if (!id || !growsWithItems || editorEntrySize.current || !naturalSize.current || !sameSize(naturalSize.current, width, height)) return
      const size = measureModuleBaseSize(section, id)
      naturalSize.current = size
      if (!sameSize(size, width, height)) onFit(size)
      return
    }
    if (typeof request === 'object' && 'editorOpen' in request) {
      if (!id || !growsWithItems) return
      if (request.editorOpen) {
        const entry = { width: width ?? section.offsetWidth, height: height ?? section.offsetHeight }, needed = measureModuleAutoSize(section, id)
        // A size set by hand only grows, and only if the editor does not fit.
        const opened = naturalSize.current && sameSize(naturalSize.current, entry.width, entry.height) ? needed
          : { width: Math.max(entry.width, needed.width), height: Math.max(entry.height, needed.height) }
        editorEntrySize.current = { ...entry, opened }
        onFit(opened)
        return
      }
      // Leaving the editor returns to the size it had on entry, or to the natural size if it followed the items.
      const entry = editorEntrySize.current
      editorEntrySize.current = null
      if (!entry || (entry.opened && !sameSize(entry.opened, width, height))) return
      if (naturalSize.current && sameSize(naturalSize.current, entry.width, entry.height)) {
        const size = measureModuleBaseSize(section, id)
        naturalSize.current = size
        onFit(size)
      } else onFit({ width: entry.width, height: entry.height })
      return
    }
    const box = { width: section.offsetWidth, height: section.offsetHeight }
    const follow = (change: Size) => {
      const next = followContent(box, growth.current, change)
      const size = constrainWindowContentSize(section, next.at, sizeMode)
      if (sameSize(size, box.width, box.height)) return
      // What the minimum adds is also growth of its own.
      growth.current = { at: size, by: { width: next.by.width + size.width - next.at.width, height: next.by.height + size.height - next.at.height } }
      onFit(size); persist()
    }
    if (request !== 'minimum') {
      if (followsContent) follow(request.contentDelta)
      return
    }
    if (id !== 'calendar') return
    // RGL applies a new size one render later: measuring the old box would undo the opening size.
    if (width !== undefined && Math.abs(section.offsetWidth - width) > 1) return
    if (height !== undefined && Math.abs(section.offsetHeight - height) > 1) return
    follow({ width: 0, height: 0 })
  }, [growsWithItems, followsContent, persist, blockedRef, collapsed, onFit, id, width, height, sizeMode])
  return <section ref={frame} data-slot="module-frame" className={`${styles.base} module-frame`} data-active={active} data-locate={locating ? (locateToken % 2 ? 'odd' : 'even') : undefined} data-scroll-side={sizeMode === 'feed' ? (id === 'information' || id === 'timeline' ? 'right' : 'left') : sizeMode === 'editable' ? 'right' : undefined} data-collapsed={collapsed} data-icon-only={width === undefined ? iconCollapsed : width <= 29 && collapsed} role="region" aria-label={name}>
    {/* Double click on the title bar (not on its buttons): Ajustar al contenido. Right click (or long press): the title bar menu. */}
    <ContextMenu><ContextMenuTrigger asChild disabled={blocked}>
    <header data-slot="module-header" className="module-header" onDoubleClick={event => {
      if (blocked || !onFit || (event.target as Element).closest('button')) return
      fitContent()
    }}>
      <Button data-control="module-icon" className={`${controlStyles.base} module-icon`} aria-label={'Recoger o restaurar ' + name} title={(width === undefined ? iconCollapsed : width <= 29 && collapsed) ? 'Restaurar' : 'Recoger'} aria-pressed={active} aria-expanded={!(width === undefined ? iconCollapsed : width <= 29 && collapsed)} disabled={blocked || !onFit}
        onPointerDownCapture={event => {
          iconDragged.current = false
          iconPointer.current = event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null
        }}
        onPointerMoveCapture={event => {
          const start = iconPointer.current
          if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) iconDragged.current = true
        }}
        onPointerUp={() => { iconPointer.current = null }}
        onPointerCancel={() => { iconPointer.current = null; iconDragged.current = true }}
        onClick={event => { if (!iconDragged.current || event.detail === 0) toggleIcon() }}><Icon aria-hidden="true" /></Button>
      <h2 data-slot="module-title"><span>{name}</span></h2>
      <Button data-control="module-collapse" className={`${controlStyles.base} module-fit`} aria-label={collapseLabel} title={collapsed ? 'Desplegar' : 'Plegar'} aria-expanded={!collapsed} disabled={blocked || !onFit} onClick={event => { if (event.detail < 2) toggleCollapse() }}><Proportions aria-hidden="true" /></Button>
      <Button key={generation} data-control="module-close" className={`${controlStyles.base} module-close`} aria-label={'Cerrar ' + name} title="Cerrar" disabled={blocked} onClick={onClose}><X aria-hidden="true" /></Button>
    </header>
    </ContextMenuTrigger>
      <ContextMenuContent aria-label={name}>
        {onFit && <>
          <ContextMenuItem onSelect={toggleCollapse}>{collapsed ? 'Desplegar' : 'Plegar'}</ContextMenuItem>
          <ContextMenuItem onSelect={toggleIcon}>{iconOnly ? 'Restaurar' : 'Recoger'}</ContextMenuItem>
          <ContextMenuItem onSelect={fitContent}>Ajustar al contenido</ContextMenuItem>
          <ContextMenuSeparator />
        </>}
        <ContextMenuItem onSelect={onClose}>Cerrar</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
    <div ref={content} data-slot="module-content" className="module-content" hidden={collapsed}
      onScrollCapture={event => {
        const root = content.current, node = event.target
        if (!root || id === 'timeline' || !(node instanceof HTMLElement)) return
        savedScrolls.current[scrollKey(node, root)] = { left: node.scrollLeft, top: node.scrollTop }; persist()
      }}
      // Stops the browser's own middle-button autoscroll: the middle button moves the desktop.
      onMouseDownCapture={event => { if (event.button === 1) event.preventDefault() }}
      onPointerDownCapture={startPan} onPointerMoveCapture={movePan}
      onPointerUpCapture={() => { drag.current = null }} onPointerCancelCapture={() => { drag.current = null }}
      onLostPointerCapture={event => { if (event.target === event.currentTarget) drag.current = null }}
      onClickCapture={event => {
        if (dragged.current && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); return }
      }}>
      <div data-slot="module-scaled-content" className="module-scaled-content" data-scale={scale} data-kind={id === 'board' ? 'board' : 'module'} style={{ '--module-zoom': id === 'board' ? 1 : scale } as CSSProperties}>
        <ModuleZoomContext value={{ scale, changeScale, navigationKey, fitContentRef, beginGestureRef, statusSlot }}><ModuleSizeContext value={requestContentSpace}>{children}</ModuleSizeContext></ModuleZoomContext>
      </div>
    </div>
    {/* Only Mapa and Plano keep a bottom bar, for the map credits. */}
    {hasStatusBar && <div data-slot="module-controls" className="module-controls" hidden={collapsed}>
      <div ref={setStatusSlot} data-slot="module-status" className="module-status" />
    </div>}
    {locating && <div key={locateToken} data-slot="module-locator" className="module-locator" aria-hidden="true" />}
  </section>
}

function sameSize(size: Size, width: number | undefined, height: number | undefined) {
  return width !== undefined && height !== undefined && Math.abs(size.width - width) <= 1 && Math.abs(size.height - height) <= 1
}
