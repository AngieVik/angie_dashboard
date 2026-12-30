// shadcn/ui Radix composition: the right-click menu (a long press on touch opens it too), same look as the dropdown menus.
import type { ComponentProps, PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'
import { useContext, useEffect, useRef } from 'react'
import { ChevronRight } from 'lucide-react'
import { ContextMenu as Primitive } from 'radix-ui'
import { Separator } from '@/components/ui/separator'
import { OverlayPortalContext } from '@/layout/OverlayPortalContext'
import { LONG_PRESS_MS, LONG_PRESS_SLOP } from '@/platform/longPress'
import styles from '../dropdown-menu/dropdown-menu.module.css'

export const ContextMenu = Primitive.Root
export const ContextMenuRadioGroup = Primitive.RadioGroup
export const ContextMenuSub = Primitive.Sub

const inField = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest('input, textarea, [contenteditable="true"]'))

/**
 * Trigger with its own long press for finger and pen (Angie, 14-12). Radix's own one dropped the press at the least jitter
 * (title bar: never opened) and kept counting when another surface captured the pointer (desktop: opened while panning).
 * Here the press is followed on the window: moving more than 10px, lifting or cancelling stops it; after LONG_PRESS_MS still,
 * the menu opens where the finger is. The browser's own long-press menu is ignored on touch, so it opens only once.
 */
export function ContextMenuTrigger({ onPointerDown, onContextMenu, disabled, ...props }: ComponentProps<typeof Primitive.Trigger>) {
  const press = useRef<{ stop: () => void } | null>(null)
  const synthetic = useRef(false), touchedAt = useRef(0)
  useEffect(() => () => press.current?.stop(), [])
  function down(event: ReactPointerEvent<HTMLSpanElement>) {
    onPointerDown?.(event)
    // Text fields keep the browser's own menu (and the press that puts the cursor in them).
    if (event.pointerType === 'mouse' || inField(event.target)) return
    touchedAt.current = Date.now()
    press.current?.stop()
    if (disabled || event.defaultPrevented || !event.isPrimary) return
    // Radix starts its own timer unless the press is marked as handled.
    event.preventDefault()
    const target = event.currentTarget, id = event.pointerId, start = { x: event.clientX, y: event.clientY }
    let at = start
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      at = { x: e.clientX, y: e.clientY }
      if (Math.hypot(at.x - start.x, at.y - start.y) > LONG_PRESS_SLOP) stop()
    }
    // Windows sends its own press-and-hold menu when the finger lifts: it is ignored for a while after the press ends too.
    const end = (e: PointerEvent) => { if (e.pointerId === id) { touchedAt.current = Date.now(); stop() } }
    const timer = window.setTimeout(() => {
      stop(); touchedAt.current = Date.now() + 1500
      // Lifting the finger must not choose the menu item under it nor click what is below.
      // (pointerup only inside the menu: other surfaces still need it to end their gestures).
      const swallow = (e: Event) => {
        if (e.type === 'click' || ((e as PointerEvent).pointerId === id && e.target instanceof Element && e.target.closest('[role="menu"]'))) { e.stopPropagation(); e.preventDefault() }
      }
      window.addEventListener('pointerup', swallow, { capture: true, once: true })
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => { window.removeEventListener('pointerup', swallow, true); window.removeEventListener('click', swallow, true) }, 800)
      synthetic.current = true
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, button: 2 }))
      synthetic.current = false
    }, LONG_PRESS_MS)
    function stop() {
      window.clearTimeout(timer)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      if (press.current === handle) press.current = null
    }
    const handle = { stop }
    press.current = handle
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
  }
  function context(event: ReactMouseEvent<HTMLSpanElement>) {
    // The browser's own long-press menu (touch): ignored, the timer above opens it.
    if (!synthetic.current && !inField(event.target) && Date.now() - touchedAt.current < 1500) { event.preventDefault(); return }
    onContextMenu?.(event)
  }
  return <Primitive.Trigger disabled={disabled} onPointerDown={down} onContextMenu={context} {...props} />
}

export function ContextMenuContent({ className = '', ...props }: ComponentProps<typeof Primitive.Content>) {
  const container = useContext(OverlayPortalContext)
  return <Primitive.Portal container={container ?? undefined}>
    <Primitive.Content data-slot="context-menu-content" collisionPadding={8} className={`${styles.content} ${className}`.trim()} {...props} />
  </Primitive.Portal>
}

export function ContextMenuItem({ className = '', ...props }: ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item data-slot="context-menu-item" className={`${styles.item} ${className}`.trim()} {...props} />
}

export function ContextMenuRadioItem({ children, className = '', ...props }: ComponentProps<typeof Primitive.RadioItem>) {
  return <Primitive.RadioItem data-slot="context-menu-radio-item" className={`${styles.item} ${className}`.trim()} {...props}>
    <span aria-hidden="true" className={styles.radioMark}><Primitive.ItemIndicator asChild><ChevronRight /></Primitive.ItemIndicator></span>
    {children}
  </Primitive.RadioItem>
}

export function ContextMenuSubTrigger({ children, className = '', ...props }: ComponentProps<typeof Primitive.SubTrigger>) {
  return <Primitive.SubTrigger data-slot="context-menu-sub-trigger" className={`${styles.item} ${className}`.trim()} {...props}>
    {children}
    <ChevronRight aria-hidden="true" className={styles.subMark} />
  </Primitive.SubTrigger>
}

export function ContextMenuSubContent({ className = '', ...props }: ComponentProps<typeof Primitive.SubContent>) {
  const container = useContext(OverlayPortalContext)
  return <Primitive.Portal container={container ?? undefined}>
    <Primitive.SubContent data-slot="context-menu-sub-content" collisionPadding={8} className={`${styles.content} ${className}`.trim()} {...props} />
  </Primitive.Portal>
}

export function ContextMenuSeparator() {
  return <Separator asChild decorative={false}><Primitive.Separator /></Separator>
}
