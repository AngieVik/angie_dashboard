import { LONG_PRESS_MS, LONG_PRESS_SLOP } from '@/platform/longPress'

/**
 * The preview is another document: its right click, or its long press, never reaches the module. It is sent again from the
 * iframe, at the same point, so the module's menu opens there too. With text selected the browser's own menu stays, to copy it.
 */
export function forwardPreviewContextMenu(node: HTMLIFrameElement, doc: Document) {
  let press: { id: number; x: number; y: number; timer: number } | null = null, touchedAt = -Infinity, opened = false
  const stop = () => { if (press) window.clearTimeout(press.timer); press = null }
  function open(x: number, y: number) {
    const box = node.getBoundingClientRect(), scale = node.offsetWidth ? box.width / node.offsetWidth : 1
    node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + x * scale, clientY: box.top + y * scale, button: 2 }))
  }
  function end(event: PointerEvent) {
    if (event.pointerType !== 'mouse') touchedAt = performance.now()
    if (press?.id === event.pointerId) stop()
  }
  doc.addEventListener('pointerdown', event => {
    stop(); opened = false
    if (event.pointerType === 'mouse') { touchedAt = -Infinity; return }
    touchedAt = performance.now()
    if (!event.isPrimary || event.button !== 0) return
    const x = event.clientX, y = event.clientY
    press = { id: event.pointerId, x, y, timer: window.setTimeout(() => { press = null; if (node.isConnected) { opened = true; open(x, y) } }, LONG_PRESS_MS) }
  })
  doc.addEventListener('pointermove', event => { if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP) stop() })
  doc.addEventListener('pointerup', end)
  doc.addEventListener('pointercancel', end)
  // Lifting the finger would move the focus to the preview, which closes the menu just opened.
  doc.addEventListener('touchend', event => { if (opened && event.cancelable) event.preventDefault() }, { passive: false })
  // Alt + wheel zooms the desktop, also over the sheet.
  doc.addEventListener('wheel', event => {
    if (!event.altKey || event.ctrlKey) return
    event.preventDefault(); node.dispatchEvent(new WheelEvent('wheel', event))
  }, { passive: false })
  doc.addEventListener('contextmenu', event => {
    // The browser's own long press comes earlier, or when the finger lifts: the timer above decides.
    if (press || performance.now() - touchedAt < 1500) { event.preventDefault(); return }
    if (doc.getSelection()?.toString()) return
    event.preventDefault(); open(event.clientX, event.clientY)
  })
}
