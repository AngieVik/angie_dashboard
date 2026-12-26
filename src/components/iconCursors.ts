import { createElement, type ComponentType, type SVGProps } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Circle, DraftingCompass, Eraser, FlagTriangleRight, Hexagon, LineDotTopVertical, Octagon, Pencil, PencilRuler, Pentagon, Pin, Plug, Slice, Square, SquareDashedPlus, SquareDashedX, StickyNote, Triangle, Unplug } from 'lucide-react'
import { LabelTagAngle, LabelTagArea, LabelTagLength, LabelTagPerimeter, LabelTagSide, LabelTagText } from './labelTagIcons'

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

// Curve handles (Angie, 26-12; same folder): a figure pulling from the handle, one per side of its node. They are drawn in one
// colour with no edge (`currentColor`), so they get the light line and dark border of the Lucide ones; the hotspot is their hands.
const lineCursors: [name: string, file: string, hotspot: string][] = [
  ['--cursor-handle-left', 'tirador_izq.svg', '16 12'],
  ['--cursor-handle-right', 'tirador_der.svg', '4 12'],
]

// Tools that make something (Angie, 26-12: «punto y forma»): a dot on the exact place and the tool's icon at its top right, drawn from
// the same icons as the buttons. A cursor is an image and can't read CSS variables, so the colours are taken from the tokens once: a light
// line in --color-selection-guide with a dark border in --color-selection-guide-outline, like the system pointer.
// `dot` false: the surface draws the dot itself, with the width and colour of the line (DrawingCursor); the Goma, its circle.
type CursorIcon = ComponentType<SVGProps<SVGSVGElement>>
const toolCursors: [name: string, icon: CursorIcon, dot: boolean, size?: number][] = [
  ['pen', Pencil, false], ['eraser', Eraser, false], ['polyline', Slice, false], ['line-end', SquareDashedPlus, false], ['line-discard', SquareDashedX, false],
  ['square', Square, false], ['circle', Circle, false], ['triangle', Triangle, false], ['pentagon', Pentagon, false], ['hexagon', Hexagon, false],
  ['octagon', Octagon, false], ['compass', DraftingCompass, false],
  ['measure', PencilRuler, true], ['note', StickyNote, true], ['pin', Pin, true], ['marker', FlagTriangleRight, true],
  // Conexión: plugged in where a click joins, unplugged where it separates or cuts (Angie, 24-12).
  ['plug', Plug, true], ['unplug', Unplug, true],
  ['label', LabelTagText, true, 19], ['areaLabel', LabelTagArea, true, 19], ['perimeterLabel', LabelTagPerimeter, true, 19], ['lengthLabel', LabelTagLength, true, 19],
  ['sideLabel', LabelTagSide, true, 19], ['angleLabel', LabelTagAngle, true, 19],
]
let colors = { line: 'white', halo: 'black' }, trackPoint = ''
/** The icon with its light line and dark border, `size` px, ready to go in a cursor. */
function badge(icon: CursorIcon, size: number) {
  const { paths, box } = iconPaths(icon), scale = size / box, line = size > 14 ? 1 : 1.3
  const pass = (color: string, width: number, text: string) => `<g color="${color}" stroke="${color}" stroke-width="${width / scale}">${paths.replaceAll('stroke="none"', `stroke="${text}"`)}</g>`
  return `<g transform="translate(11 1) scale(${scale})" fill="none" stroke-linecap="round" stroke-linejoin="round">${pass(colors.halo, line + 1.4, colors.halo)}${pass(colors.line, line, 'none')}</g>`
}
function pointCursor(drawing: string, size: number, dot: string | null, fallback = 'crosshair') {
  const y = size + 4, mark = dot ? `<circle cx="6" cy="${y}" r="3.5" fill="${colors.halo}"/><circle cx="6" cy="${y}" r="2.75" fill="${colors.line}"/><circle cx="6" cy="${y}" r="2" fill="${dot}"/>` : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size + 13}" height="${size + 10}" viewBox="0 0 ${size + 13} ${size + 10}">${mark}${drawing}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 6 ${y}, ${fallback}`
}
/** Placing track points (Angie, 25-12: line-dot-top-vertical): the dot has the colour of the track. */
export function trackPointCursor(color: string) { return trackPoint ? pointCursor(trackPoint, 14, color) : 'crosshair' }

/** While something on the canvas is held, the system's closed hand stays wherever the pointer goes (see drawing.module.css).
 * `point`: a node or a track point being dragged, with no pointer over it, so it is not covered (Angie, 26-12). */
export function setGrabbing(on: boolean, point = false) {
  if (on) document.documentElement.setAttribute('data-grabbing', point ? 'point' : '')
  else document.documentElement.removeAttribute('data-grabbing')
}

function iconPaths(icon: CursorIcon) {
  const host = document.createElement('div'), root = createRoot(host)
  flushSync(() => root.render(createElement(icon)))
  const svg = host.querySelector('svg'), paths = svg?.innerHTML ?? '', box = svg?.viewBox.baseVal.width || 24
  root.unmount()
  return { paths, box }
}

export function installIconCursors() {
  const folder = import.meta.env.BASE_URL + 'assets/pointer_hovers/'
  for (const [name, file, fallback] of fileCursors)
    document.documentElement.style.setProperty(name, `url("${folder + encodeURIComponent(file)}") 10 10, ${fallback}`)
  const style = getComputedStyle(document.documentElement)
  const line = style.getPropertyValue('--color-selection-guide').trim(), halo = style.getPropertyValue('--color-selection-guide-outline').trim()
  // Until its file arrives (or without it) the open hand stays, the fallback in drawing.module.css.
  for (const [name, file, hotspot] of lineCursors) void fetch(folder + encodeURIComponent(file)).then(response => response.ok ? response.text() : '').then(text => {
    const drawing = /<g[\s\S]*<\/g>/.exec(text)?.[0]
    if (!drawing) return
    const border = drawing.replaceAll('currentColor', halo).replace(/stroke-width:([\d.]+)/g, (_, width: string) => 'stroke-width:' + Number(width) * 2.6)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">${border}${drawing.replaceAll('currentColor', line)}</svg>`
    document.documentElement.style.setProperty(name, `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotspot}, grab`)
  }).catch(() => undefined)
  colors = { line, halo }
  trackPoint = badge(LineDotTopVertical, 14)
  for (const [name, icon, dot, size = 14] of toolCursors)
    document.documentElement.style.setProperty('--cursor-tool-' + name, pointCursor(badge(icon, size), size, dot ? line : null, dot ? 'crosshair' : 'none'))
  // Conexión away from anything it can join or cut: only the dot.
  document.documentElement.style.setProperty('--cursor-dot', pointCursor('', 14, line))
}
