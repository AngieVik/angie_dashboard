import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { FlagTriangleRight, Hand, HandGrab, type LucideIcon } from 'lucide-react'

// Native cursors drawn from Lucide icons, so they come from the installed dependency like every other icon.
// A cursor is an image and can't read CSS variables, so the colours are taken from the tokens once:
// a light line in --color-selection-guide with a dark border in --color-selection-guide-outline, like the system pointer.
const cursors: [name: string, icon: LucideIcon, fallback: string, hotspot?: string][] = [
  // Placing a map marker: the hotspot is the foot of the flag pole.
  ['--cursor-place-marker', FlagTriangleRight, 'crosshair', '9 24'],
  // What can be moved on the canvas (figures, strokes, labels, images, pins, notes), and while it is pressed or dragged.
  ['--cursor-hand', Hand, 'grab'],
  ['--cursor-hand-grab', HandGrab, 'grabbing'],
]
/** While something is moved on the canvas the closed hand stays wherever the pointer goes (see drawing.module.css). */
export function setGrabbing(on: boolean) { document.documentElement.toggleAttribute('data-grabbing', on) }

function iconPaths(icon: LucideIcon) {
  const host = document.createElement('div'), root = createRoot(host)
  flushSync(() => root.render(createElement(icon)))
  const paths = host.querySelector('svg')?.innerHTML ?? ''
  root.unmount()
  return paths
}

export function installIconCursors() {
  const style = getComputedStyle(document.documentElement)
  const line = style.getPropertyValue('--color-selection-guide').trim(), halo = style.getPropertyValue('--color-selection-guide-outline').trim()
  for (const [name, icon, fallback, hotspot = '14 14'] of cursors) {
    const paths = iconPaths(icon)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="-2 -2 28 28" fill="none" stroke-linecap="round" stroke-linejoin="round">`
      + `<g stroke="${halo}" stroke-width="4">${paths}</g><g stroke="${line}" stroke-width="2">${paths}</g></svg>`
    document.documentElement.style.setProperty(name, `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotspot}, ${fallback}`)
  }
}
