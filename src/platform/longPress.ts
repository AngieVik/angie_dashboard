/**
 * Long press with a finger or a pen = right click. One hold time for the whole app (Angie, 25-12: the browser's own one, about
 * half a second, opened menus before the finger could be lifted).
 */
export const LONG_PRESS_MS = 900
/** How far the finger may wander before a long press stops counting. */
export const LONG_PRESS_SLOP = 10

/** Canvases, whose menus open with `contextmenu`. The rest of the app has its own trigger (ContextMenuTrigger). */
const CANVAS = '.board-area,.map-area'
const FIELD = 'input,textarea,select,[contenteditable="true"],a[href]'

/** On the canvases the browser's own long press is ignored and the app sends the right click after LONG_PRESS_MS. */
export function installLongPress() {
  let press: { id: number; x: number; y: number; target: Element; timer: number } | null = null
  let touchedAt = -Infinity
  const fingers = new Set<number>()
  const onCanvas = (target: EventTarget | null): target is Element => target instanceof Element && Boolean(target.closest(CANVAS)) && !target.closest(FIELD)
  function stop() { if (press) window.clearTimeout(press.timer); press = null }
  function down(event: PointerEvent) {
    if (event.pointerType === 'mouse') { fingers.clear(); touchedAt = -Infinity; stop(); return }
    touchedAt = performance.now(); fingers.add(event.pointerId); stop()
    // Two fingers move and zoom.
    if (!event.isPrimary || fingers.size > 1 || event.button !== 0 || !onCanvas(event.target)) return
    const target = event.target, x = event.clientX, y = event.clientY
    press = { id: event.pointerId, x, y, target, timer: window.setTimeout(() => {
      press = null
      const under = target.isConnected ? target : document.elementFromPoint(x, y)
      under?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }))
    }, LONG_PRESS_MS) }
  }
  function move(event: PointerEvent) {
    if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP) stop()
  }
  function end(event: PointerEvent) {
    if (!fingers.delete(event.pointerId)) return
    touchedAt = performance.now()
    if (press?.id === event.pointerId) stop()
  }
  function menu(event: MouseEvent) {
    // Windows sends its own when the finger lifts: ignored for a while after the press ends too.
    if (!event.isTrusted || !onCanvas(event.target) || !fingers.size && performance.now() - touchedAt > 1500) return
    event.preventDefault(); event.stopImmediatePropagation()
  }
  window.addEventListener('pointerdown', down, true)
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', end, true)
  window.addEventListener('pointercancel', end, true)
  window.addEventListener('contextmenu', menu, true)
  window.addEventListener('blur', () => { fingers.clear(); stop() })
}
