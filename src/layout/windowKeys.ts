/**
 * Keys heard on the whole document act only for the window they are meant for. Clicks on a map or a drawing often leave
 * the focus outside them (the layers stop the browser focusing), so without focus in any window the last one touched counts.
 */
const frameOf = (element: Element | null | undefined) => element?.closest('.module-frame') ?? null
let lastTouched: Element | null = null
if (typeof document !== 'undefined') document.addEventListener('pointerdown', event => {
  const frame = event.target instanceof Element ? frameOf(event.target) : null
  if (frame) lastTouched = frame
}, true)

/** True when a key belongs to the window that contains `element`. An open menu or dialog keeps its own keys. */
export function keyForWindow(element: Element): boolean {
  const own = frameOf(element), focused = document.activeElement, focusFrame = frameOf(focused)
  if (focusFrame) return focusFrame === own
  if (focused?.closest('[role="menu"],[role="menubar"],[role="listbox"],[role="dialog"],[role="alertdialog"]')) return false
  return own !== null && lastTouched === own
}
