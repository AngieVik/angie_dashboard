import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Eraser, FlagTriangleRight, LineDotTopVertical, Pencil, Plug, Slice, Unplug, type LucideIcon } from 'lucide-react'

// Cursors drawn by Angie (public/assets/pointer_hovers, 20 × 20, hotspot in the middle; each file is named after where it goes):
// vertical lines for a column's width and a window's sides, horizontal lines for its top and bottom, a diagonal for each pair
// of opposite corners (windows and the selection frame's handles), and a turning arrow for the turn arc of each corner of a selection.
const fileCursors: [name: string, file: string, fallback: string][] = [
  ['--cursor-resize-x', 'vertical.svg', 'ew-resize'],
  ['--cursor-resize-y', 'horizontal.svg', 'ns-resize'],
  ['--cursor-resize-nesw', 'arribader_abajoizq.svg', 'nesw-resize'],
  ['--cursor-resize-nwse', 'arribaizq_abajoder.svg', 'nwse-resize'],
  ['--cursor-turn-top-left', 'arribaizq.svg', 'pointer'],
  ['--cursor-turn-top-right', 'arribader.svg', 'pointer'],
  ['--cursor-turn-bottom-right', 'abajoder.svg', 'pointer'],
  ['--cursor-turn-bottom-left', 'abajoizq.svg', 'pointer'],
]

// Native cursors drawn from Lucide icons, so they come from the installed dependency like every other icon.
// A cursor is an image and can't read CSS variables, so the colours are taken from the tokens once:
// a light line in --color-selection-guide with a dark border in --color-selection-guide-outline, like the system pointer.
const cursors: [name: string, icon: LucideIcon, fallback: string, hotspot?: string, line?: number][] = [
  // Placing a map marker: the hotspot is the foot of the flag pole.
  ['--cursor-place-marker', FlagTriangleRight, 'crosshair', '9 24'],
  // Placing track points (Angie, 25-12): line-dot-top-vertical, the hotspot at the foot of the line.
  ['--cursor-place-track-point', LineDotTopVertical, 'crosshair', '14 23'],
]
// Drawing tools (Angie, 12-12): the tool's small icon at the top right of the pointer. Plumín and Conexión keep the usual
// arrow (Conexión: plugged in where a click joins, unplugged where it separates or cuts; Angie, 24-12); the Goma and the Lápiz have none (they draw their own circle at the pointer).
const toolCursors: [name: string, icon: LucideIcon, arrow: boolean][] = [
  ['--cursor-tool-pen', Slice, true], ['--cursor-tool-plug', Plug, true], ['--cursor-tool-unplug', Unplug, true], ['--cursor-tool-eraser', Eraser, false], ['--cursor-tool-pencil', Pencil, false],
]
/** While something on the canvas is held, the system's closed hand stays wherever the pointer goes (see drawing.module.css). */
export function setGrabbing(on: boolean) { document.documentElement.toggleAttribute('data-grabbing', on) }

function iconPaths(icon: LucideIcon) {
  const host = document.createElement('div'), root = createRoot(host)
  flushSync(() => root.render(createElement(icon)))
  const paths = host.querySelector('svg')?.innerHTML ?? ''
  root.unmount()
  return paths
}

export function installIconCursors() {
  const folder = import.meta.env.BASE_URL + 'assets/pointer_hovers/'
  for (const [name, file, fallback] of fileCursors)
    document.documentElement.style.setProperty(name, `url("${folder + encodeURIComponent(file)}") 10 10, ${fallback}`)
  const style = getComputedStyle(document.documentElement)
  const line = style.getPropertyValue('--color-selection-guide').trim(), halo = style.getPropertyValue('--color-selection-guide-outline').trim()
  for (const [name, icon, fallback, hotspot = '14 14', width = 2] of cursors) {
    const paths = iconPaths(icon)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="-2 -2 28 28" fill="none" stroke-linecap="round" stroke-linejoin="round">`
      + `<g stroke="${halo}" stroke-width="${width + 2}">${paths}</g><g stroke="${line}" stroke-width="${width}">${paths}</g></svg>`
    document.documentElement.style.setProperty(name, `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotspot}, ${fallback}`)
  }
  for (const [name, icon, pointer] of toolCursors) {
    const paths = iconPaths(icon)
    const arrow = `<path d="M1 1v16l4-4 3 6.5 2.2-1-3-6.3H12z" fill="${line}" stroke="${halo}" stroke-width="1" stroke-linejoin="round"/>`
    const badge = `<g transform="translate(13 0) scale(.5)" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${halo}" stroke-width="6">${paths}</g><g stroke="${line}" stroke-width="3">${paths}</g></g>`
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="22" viewBox="0 0 26 22">${pointer ? arrow : ''}${badge}</svg>`
    document.documentElement.style.setProperty(name, `url("data:image/svg+xml,${encodeURIComponent(svg)}") 1 1, default`)
  }
}
