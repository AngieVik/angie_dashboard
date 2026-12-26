import type { BoardStroke, DocumentElement, DrawingLabel, DrawingObjects, DrawingShape, Position, QuickNote } from '@/domain/document/types'
import { fitNoteFont, NOTE_LINE } from './noteGeometry'
import { liveLabel } from '../drawing/figureMeasure'
import type { Ruler } from '../drawing/measure'
import { ellipseRing, groupVisible, objectOpacity, outlinePoints, screenPoints, shapeScale, type Projection } from '../drawing/shapeGeometry'
import { curvePath, isOpen } from '../drawing/curveGeometry'
import { arrowHeads, dashCap, dashPattern, fillable, loopsPath, trimmedForArrows } from '../drawing/shapeStyle'
import { compoundFills, filledByCompound, ringsPath } from '../drawing/compoundFill'
import { boardPinScale, pinShape } from '../elements/pinSize'
import { getPinBox, ICON_CATALOG } from '../elements/iconCatalog'
import { getPinNameLayout, PIN_NAME_COLORS, pinNameLines } from '../elements/pinPresentation'
import { pinTextFontSize } from '../elements/pinText'
import { boardMeters, gridLayout } from './boardGrid'

/** Exportar of the Pizarra: what is drawn (figures, strokes, labels, pins and quick notes) as SVG or PNG at zoom 100 %. */
export interface BoardExport {
  board: DrawingObjects & { metersPerUnit?: number; strokes: BoardStroke[]; quickNotes: QuickNote[] }
  elements: DocumentElement[]
  /** null: everything visible; otherwise only these objects (labels of a chosen figure go with it). */
  only: string[] | null
  /** null: transparent (without the background colour). */
  background: string | null
  /** The mesh and axes as they are set in Configuración (null: without mesh). */
  grid: null | { spacing: { x: number; y: number }; color: string; opacity: number; width: number; axes: null | { color: string; opacity: number; width: number }
    cadences: { step: number | null; mode: 'hide' | 'mark' | null; color: string; opacity: number }[] }
  colors: { stroke: string; label: string; labelOutline: string; note: { start: string; end: string; edge: string; text: string } }
  fonts: { family: string; label: number; note: number }
  /** How the Pizarra measures: labels that measure their figure take its measure as it is now. */
  ruler?: Ruler
  /** Width in px of a text in a CSS font (a canvas measures it). */
  measure: (text: string, font: string) => number
  /** Data URL of each icon file used by the pins (an SVG shown as an image cannot load other files). */
  icons: Map<string, string>
  /** Size of each pin as its surface draws it (the Plano); without it, the Pizarra's. */
  pinScale?: (element: DocumentElement) => number
}
export interface BoardPicture { svg: string; width: number; height: number }

const margin = 20
const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const n = (v: number) => String(Math.round(v * 100) / 100)
const list = (points: Position[]) => points.map(p => n(p.x) + ',' + n(p.y)).join(' ')
const attrs = (values: Record<string, string | number | undefined | null>) =>
  Object.entries(values).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => ` ${k}="${esc(String(v))}"`).join('')
type Box = { left: number; top: number; right: number; bottom: number }
const grow = (box: Box, points: Position[], pad = 0) => {
  for (const p of points) {
    box.left = Math.min(box.left, p.x - pad); box.top = Math.min(box.top, p.y - pad)
    box.right = Math.max(box.right, p.x + pad); box.bottom = Math.max(box.bottom, p.y + pad)
  }
}

/** The Pizarra's objects to export: visible (groups), and in the selection when there is one. */
export function exportedObjects({ board, elements, only }: Pick<BoardExport, 'board' | 'elements' | 'only'>) {
  const wanted = (id: string) => groupVisible(board, id) && (!only || only.includes(id))
  const shapes = (board.shapes ?? []).filter(s => wanted(s.id))
  const strokes = board.strokes.filter(s => s.tool !== 'eraser' && wanted(s.id))
  const pins = elements.filter(e => e.pinVisible && e.position && wanted(e.id))
  const owners = new Set([...shapes, ...strokes, ...pins].map(o => o.id))
  const labels = (board.labels ?? []).filter(l => l.owner ? groupVisible(board, l.id) && owners.has(l.owner) && (!only || only.includes(l.id) || only.includes(l.owner))
    : wanted(l.id))
  const notes = board.quickNotes.filter(note => groupVisible(board, note.id) && (!only || only.includes(note.id)))
  return { shapes, strokes, labels, pins, notes }
}

/** The SVG document, cut to what it holds plus a margin; 1 board unit = 1 px (zoom 100 %). */
export function boardSvg(input: BoardExport): BoardPicture | null {
  const { board, colors, fonts, measure } = input
  const { shapes, strokes, labels: saved, pins, notes } = exportedObjects(input)
  const labels = saved.flatMap(l => { const shown = liveLabel(l, board.shapes ?? [], { screen: p => p, world: p => p, pixelsPerUnit: () => 1 / boardMeters(board) }, input.ruler); return shown ? [shown] : [] })
  if (!shapes.length && !strokes.length && !labels.length && !pins.length && !notes.length) return null
  const metres = boardMeters(board)
  const world: Projection = { screen: p => p, world: p => p, pixelsPerUnit: () => 1 / metres }
  const box: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  const labelFont = (l: DrawingLabel) => `${l.size ?? fonts.label}px ${fonts.family}`
  for (const s of shapes) grow(box, s.radii ? ellipseRing(s, world) : outlinePoints(s, world), s.width / 2 + 2)
  for (const s of strokes) grow(box, strokePoints(s), s.width / 2)
  for (const l of labels) {
    const size = l.size ?? fonts.label
    grow(box, [{ x: l.point.x - 2, y: l.point.y - size }, { x: l.point.x + measure(l.text, labelFont(l)) + 2, y: l.point.y + size * .3 }])
  }
  const pinParts = pins.map(e => pinPart(e, input.pinScale?.(e) ?? boardPinScale(e.visual, metres, 1, 1), fonts.family, measure))
  for (const p of pinParts) grow(box, p.corners)
  for (const note of notes) grow(box, [{ x: note.position.x - note.width / 2, y: note.position.y - note.height / 2 }, { x: note.position.x + note.width / 2, y: note.position.y + note.height / 2 }], 2)
  const left = Math.floor(box.left - margin), top = Math.floor(box.top - margin)
  const width = Math.ceil(box.right + margin) - left, height = Math.ceil(box.bottom + margin) - top
  const out: string[] = []
  // Opacity chosen in the Grupos panel.
  const shown = (id: string, svg: string) => { const o = objectOpacity(board, id); return o < 1 ? `<g opacity="${n(o)}">${svg}</g>` : svg }
  if (input.background) out.push(`<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${esc(input.background)}"/>`)
  if (input.grid) out.push(gridSvg(input.grid, metres, left, top, width, height))
  if (strokes.length) out.push(`<g fill="none" stroke-linecap="round" stroke-linejoin="round">${strokes.map(s => shown(s.id, strokeSvg(s, colors.stroke))).join('')}</g>`)
  // Compound paths fill as one path with holes (even-odd), under their first figure.
  const fills = compoundFills(shapes, world)
  for (const s of shapes) {
    out.push(shown(s.id, fills.filter(item => item.first === s.id).map(f => `<path d="${ringsPath(f.rings)}" fill="${esc(f.fill)}" fill-opacity="${f.opacity}" fill-rule="evenodd" stroke="none"/>`).join('')
      + shapeSvg(s, world, filledByCompound(s, fills))))
  }
  for (const l of labels) out.push(shown(l.id, labelSvg(l, colors, fonts)))
  pinParts.forEach((p, i) => out.push(shown(pins[i]!.id, p.svg(input.icons))))
  for (const note of notes) out.push(shown(note.id, noteSvg(note, colors.note, fonts, measure)))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}"` +
    ` font-family="${esc(fonts.family)}">\n<defs><linearGradient id="note-paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${esc(colors.note.start)}"/>` +
    `<stop offset="1" stop-color="${esc(colors.note.end)}"/></linearGradient></defs>\n${out.join('\n')}\n</svg>\n`
  return { svg, width, height }
}

function strokePoints(s: BoardStroke) {
  return s.anchor ? s.points.map(p => ({ x: s.anchor!.x + p.x, y: s.anchor!.y + p.y })) : s.points
}
function strokeSvg(s: BoardStroke, fallback: string) {
  const points = strokePoints(s), color = s.color ?? fallback
  if (points.length === 1 || points.every(p => p.x === points[0]!.x && p.y === points[0]!.y))
    return `<circle cx="${n(points[0]!.x)}" cy="${n(points[0]!.y)}" r="${n(s.width / 2)}"${attrs({ fill: color, 'fill-opacity': s.strokeOpacity })} stroke="none"/>`
  return `<polyline points="${list(points)}"${attrs({ stroke: color, 'stroke-opacity': s.strokeOpacity, 'stroke-width': n(s.width) })}/>`
}

// Like ShapeGraphic of ShapeSurface: fill of closed figures, dash, arrow heads of open lines.
function shapeSvg(s: DrawingShape, projection: Projection, bare = false) {
  const points = screenPoints(s, projection), c = points[0]!
  const outline = s.kind === 'curve' ? outlinePoints(s, projection) : points
  const dash = dashPattern(s.dash, s.width), heads = isOpen(s) ? arrowHeads(outline, s.arrows, s.width, s.marker) : []
  const line = { stroke: s.color, 'stroke-opacity': s.strokeOpacity, 'stroke-width': n(Math.max(.5, s.width)), 'stroke-dasharray': dash?.join(' '), 'stroke-linecap': dashCap(s.dash) }
  const parts: string[] = []
  // Lápiz regla kept as drawn (15-12): thin dashed line and its hollow points.
  if (s.ruler) {
    parts.push(`<${isOpen(s) ? 'polyline' : 'polygon'} points="${list(points)}"${attrs({ stroke: s.color, 'stroke-width': 1, 'stroke-dasharray': '5 3', fill: 'none' })}/>`)
    for (const q of points) parts.push(`<circle cx="${n(q.x)}" cy="${n(q.y)}" r="3"${attrs({ fill: 'none', stroke: s.color, 'stroke-width': 1 })}/>`)
    return `<g id="${esc(s.id)}">${parts.join('')}</g>`
  }
  // A line fills only its loops (where it comes back to one of its nodes).
  const loops = s.fill && !bare && isOpen(s) ? loopsPath(s, points) : ''
  if (loops) parts.push(`<path d="${loops}"${attrs({ fill: s.fill, 'fill-opacity': s.fillOpacity ?? 1, 'fill-rule': 'evenodd', stroke: 'none' })}/>`)
  if (heads.length) parts.push(`<polyline${attrs({ ...line, fill: 'none', points: list(trimmedForArrows(outline, s.arrows, s.width, s.marker)) })}/>`)
  else {
    const paint = attrs({ ...line, fill: s.fill && fillable(s) && !isOpen(s) && !bare ? s.fill : 'none', 'fill-opacity': s.fill && !bare ? s.fillOpacity ?? 1 : undefined })
    if (s.radii) {
      const scale = shapeScale(s, projection)
      parts.push(`<ellipse cx="${n(c.x)}" cy="${n(c.y)}" rx="${n(s.radii.x * scale)}" ry="${n(s.radii.y * scale)}"` +
        (s.rotation ? ` transform="rotate(${n(s.rotation)} ${n(c.x)} ${n(c.y)})"` : '') + paint + '/>')
    } else if (s.kind === 'curve') parts.push(`<path d="${curvePath(points)}"${paint}/>`)
    else parts.push(`<${s.kind === 'line' ? 'polyline' : 'polygon'} points="${list(points)}"${paint}/>`)
  }
  for (const head of heads) parts.push(`<polygon points="${list(head)}"${attrs({ fill: s.color, 'fill-opacity': s.strokeOpacity })}/>`)
  return `<g id="${esc(s.id)}">${parts.join('')}</g>`
}

function labelSvg(l: DrawingLabel, colors: BoardExport['colors'], fonts: BoardExport['fonts']) {
  const size = l.size ?? fonts.label
  const text = `<text${attrs({ x: n(l.point.x), y: n(l.point.y), 'font-size': n(size), fill: l.color ?? colors.label,
    stroke: l.background ? undefined : colors.labelOutline, 'stroke-width': l.background ? undefined : 3, 'paint-order': l.background ? undefined : 'stroke' })}>${esc(l.text)}</text>`
  if (!l.background) return text
  const id = 'label-background-' + l.id
  return `<filter id="${esc(id)}" x="-0.1" y="-0.15" width="1.2" height="1.3"><feFlood flood-color="${esc(l.background)}" flood-opacity="${l.backgroundOpacity ?? 1}"/><feMerge><feMergeNode/>` +
    `<feMergeNode in="SourceGraphic"/></feMerge></filter>` + text.replace('<text', `<text filter="url(#${esc(id)})"`)
}

// A pin at zoom 100 %: its icon (turned and flipped like on the Pizarra) and its name box under it.
function pinPart(e: DocumentElement, scale: number, family: string, measure: BoardExport['measure']) {
  const visual = pinShape(e.visual, scale), box = getPinBox(visual), c = e.position!
  const corners = [{ x: c.x - box.width / 2, y: c.y - box.height / 2 }, { x: c.x + box.width / 2, y: c.y + box.height / 2 }]
  const named = !e.nameHidden && e.name
  const layout = getPinNameLayout({ ...e, visual }), theme = PIN_NAME_COLORS[e.nameColor ?? 'dark']
  const lines = pinNameLines(e.name), font = `${layout.fontSize}px ${family}`
  const nameWidth = Math.min(layout.width, Math.max(...lines.map(t => measure(t, font))) + 2 * layout.padding.inline)
  const nameAt = { x: c.x + layout.offset.x, y: c.y + layout.offset.y }
  if (named) corners.push({ x: nameAt.x - nameWidth / 2, y: nameAt.y - layout.height / 2 }, { x: nameAt.x + nameWidth / 2, y: nameAt.y + layout.height / 2 })
  const svg = (icons: Map<string, string>) => {
    const turn = `rotate(${n(visual.rotation ?? 0)} ${n(c.x)} ${n(c.y)})` + (visual.flipX ? ` translate(${n(2 * c.x)} 0) scale(-1 1)` : '')
    const icon = visual.type === 'asset'
      ? `<image href="${esc(icons.get(ICON_CATALOG[visual.assetId].path) ?? ICON_CATALOG[visual.assetId].path)}" x="${n(corners[0]!.x)}" y="${n(corners[0]!.y)}" width="${n(box.width)}" height="${n(box.height)}" preserveAspectRatio="xMidYMid meet"/>`
      : `<text x="${n(c.x)}" y="${n(c.y)}" font-size="${n(pinTextFontSize(visual.value) * visual.scale)}" text-anchor="middle" dominant-baseline="central">${esc(visual.value)}</text>`
    const name = named ? `<rect x="${n(nameAt.x - nameWidth / 2)}" y="${n(nameAt.y - layout.height / 2)}" width="${n(nameWidth)}" height="${n(layout.height)}" rx="1" fill="${theme.backgroundColor}"/>` +
      lines.map((t, i) => `<text x="${n(nameAt.x)}" y="${n(nameAt.y - layout.height / 2 + layout.padding.block + layout.fontSize * 1.25 * (i + .5))}" font-size="${n(layout.fontSize)}"` +
        ` text-anchor="middle" dominant-baseline="central" fill="${theme.color}">${esc(t)}</text>`).join('') : ''
    return `<g id="${esc(e.id)}"${e.visual.opacity !== undefined && e.visual.opacity < 1 ? ` opacity="${n(e.visual.opacity)}"` : ''}><g transform="${turn}">${icon}</g>${name}</g>`
  }
  return { corners, svg }
}

/** Lines of a quick note's text that fit in `width` (words broken where they do not fit). */
export function wrapText(text: string, width: number, measure: (text: string) => number) {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/(\s+)/)) {
      if (measure(line + word) <= width || !line.trim()) line += word
      else { lines.push(line.trimEnd()); line = word.trimStart() }
      while (measure(line) > width && line.length > 1) {
        let cut = line.length - 1
        while (cut > 1 && measure(line.slice(0, cut)) > width) cut--
        lines.push(line.slice(0, cut)); line = line.slice(cut)
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}

function noteSvg(note: QuickNote, colors: BoardExport['colors']['note'], fonts: BoardExport['fonts'], measure: BoardExport['measure']) {
  const left = note.position.x - note.width / 2, top = note.position.y - note.height / 2
  const text = note.title ? [note.title, note.text].filter(Boolean).join('\n') : note.text
  // The text as big as fits in the note, like on the canvas.
  const linesAt = (size: number) => wrapText(text, note.width - 31, t => measure(t, `${size}px ${fonts.family}`))
  const size = fitNoteFont(s => linesAt(s).length * s * NOTE_LINE <= note.height - 10, note.height), line = size * NOTE_LINE
  const shown = linesAt(size).slice(0, Math.max(0, Math.floor((note.height - 6) / line)))
  const clip = 'note-' + note.id
  return `<g id="${esc(note.id)}"><clipPath id="${esc(clip)}"><rect x="${n(left)}" y="${n(top)}" width="${n(note.width)}" height="${n(note.height)}"/></clipPath>` +
    `<rect x="${n(left + .5)}" y="${n(top + .5)}" width="${n(note.width - 1)}" height="${n(note.height - 1)}" rx="2" fill="url(#note-paper)" stroke="${esc(colors.edge)}"/>` +
    `<g clip-path="url(#${esc(clip)})" font-size="${n(size)}" fill="${esc(colors.text)}">` +
    shown.map((t, i) => `<text x="${n(left + 5)}" y="${n(top + 6 + line * (i + .5))}" dominant-baseline="central" xml:space="preserve">${esc(t)}</text>`).join('') + '</g></g>'
}

function gridSvg(grid: NonNullable<BoardExport['grid']>, metres: number, left: number, top: number, width: number, height: number) {
  const layout = gridLayout({ scale: 1, offsetX: -left, offsetY: -top }, { width, height }, metres, grid.spacing, 0, grid.cadences)
  const x = (v: number) => n(v + left), y = (v: number) => n(v + top)
  const mesh = layout.columns.map(c => `<line x1="${x(c)}" y1="${top}" x2="${x(c)}" y2="${top + height}"/>`).join('') +
    layout.rows.map(r => `<line x1="${left}" y1="${y(r)}" x2="${left + width}" y2="${y(r)}"/>`).join('')
  const axes = grid.axes ? (layout.axisX !== null ? `<line x1="${x(layout.axisX)}" y1="${top}" x2="${x(layout.axisX)}" y2="${top + height}"/>` : '') +
    (layout.axisY !== null ? `<line x1="${left}" y1="${y(layout.axisY)}" x2="${left + width}" y2="${y(layout.axisY)}"/>` : '') : ''
  const marks = layout.marked.map(({ columns, rows }, i) => {
    const lines = columns.map(c => `<line x1="${x(c)}" y1="${top}" x2="${x(c)}" y2="${top + height}"/>`).join('') +
      rows.map(r => `<line x1="${left}" y1="${y(r)}" x2="${left + width}" y2="${y(r)}"/>`).join('')
    const cadence = grid.cadences[i]!
    return lines ? `<g stroke="${esc(cadence.color)}" stroke-width="${n(grid.width)}" opacity="${n(cadence.opacity)}">${lines}</g>` : ''
  }).join('')
  return `<g stroke="${esc(grid.color)}" stroke-width="${n(grid.width)}" opacity="${n(grid.opacity)}">${mesh}</g>` +
    marks +
    (axes ? `<g stroke="${esc(grid.axes!.color)}" stroke-width="${n(grid.axes!.width)}" opacity="${n(grid.axes!.opacity)}">${axes}</g>` : '')
}

/** Name of the exported file: the UIBoard's title and the date and time (UIBoard_2026-12-08_1130.svg). */
export function exportName(title: string, extension: 'svg' | 'png', now = new Date()) {
  const base = [...title].filter(ch => ch.charCodeAt(0) > 31 && !'<>:"/\\|?*'.includes(ch)).join('').trim().replace(/[ .]+$/, '') || 'UIBoard'
  const two = (v: number) => String(v).padStart(2, '0')
  return `${base}_${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}${two(now.getMinutes())}.${extension}`
}

// ── Browser side: icons and font inlined, PNG drawn on a canvas, file downloaded. ──
const FONT_FILE = '/assets/fonts/roboto-condensed/roboto-condensed-latin-variable.woff2'
async function dataUrl(path: string) {
  const blob = await (await fetch(path)).blob()
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
/** Data URLs of the icon files of these pins (a file that cannot be read keeps its path). */
export async function pinIcons(elements: DocumentElement[]) {
  const paths = new Set(elements.flatMap(e => e.visual.type === 'asset' ? [ICON_CATALOG[e.visual.assetId].path] : []))
  const icons = new Map<string, string>()
  await Promise.all([...paths].map(async path => { try { icons.set(path, await dataUrl(path)) } catch { /* keeps the path */ } }))
  return icons
}
export function canvasMeasure() {
  const context = document.createElement('canvas').getContext('2d')
  return (text: string, font: string) => {
    if (!context) return text.length * parseFloat(font) * .5
    context.font = font
    return context.measureText(text).width
  }
}
/** PNG of the picture at `ratio` × its size, with the interface font inside the SVG (an image cannot use the page's fonts). */
const MAX_CANVAS_SIDE = 16000, MAX_CANVAS_AREA = 120_000_000
export async function pictureToPng({ svg, width, height }: BoardPicture, family: string, ratio = 2): Promise<Blob> {
  let font = ''
  try { font = `<style>@font-face{font-family:"${family.split(',')[0]!.replace(/"/g, '').trim()}";src:url("${await dataUrl(FONT_FILE)}") format("woff2");font-weight:100 900}</style>` } catch { /* system font */ }
  const source = font ? svg.replace('<defs>', '<defs>' + font) : svg
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('svg')); image.src = url })
    // Browsers refuse canvases past about 16 384 px a side or 268 M px in all: a very large drawing gets a smaller ratio.
    const fit = Math.min(ratio, MAX_CANVAS_SIDE / width, MAX_CANVAS_SIDE / height, Math.sqrt(MAX_CANVAS_AREA / (width * height)))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(width * fit)); canvas.height = Math.max(1, Math.floor(height * fit)); ratio = fit
    const context = canvas.getContext('2d')
    if (!context) throw new Error('canvas')
    context.scale(ratio, ratio); context.drawImage(image, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('png')), 'image/png'))
  } finally { URL.revokeObjectURL(url) }
}
/** «Abrir archivo» of the export notice: the picture in a new tab (a web app cannot open the folder it was saved in). */
export function openExport(blob: Blob) {
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank')
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
/** A file chosen in «Guardar en»: its name (the browser never shows the folder) and where to write it. */
export interface SaveTarget { name: string; createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> }
type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<SaveTarget>
const savePicker = () => (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker
/** Whether the browser can ask where to save a file (Chrome, Edge and Chrome for Android; elsewhere it goes to the downloads folder). */
export const canPickLocation = () => typeof window !== 'undefined' && !!savePicker()
/** «Guardar en»: the browser asks for the file's name and folder and leaves it empty: the export must follow. Null when the person cancels. */
export async function chooseSaveTarget(name: string): Promise<SaveTarget | null> {
  const picker = savePicker()
  if (!picker) return null
  const svg = name.endsWith('.svg')
  try {
    return await picker({ suggestedName: name, types: [{ description: svg ? 'Imagen SVG' : 'Imagen PNG', accept: { [svg ? 'image/svg+xml' : 'image/png']: [svg ? '.svg' : '.png'] } }] })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    throw error
  }
}
/** Exportar: into the chosen file (written again each time), or to the downloads folder without one. Returns the file's name. */
export async function saveExport(blob: Blob, name: string, target: SaveTarget | null) {
  if (!target) { saveFile(blob, name); return name }
  const writable = await target.createWritable()
  await writable.write(blob); await writable.close()
  return target.name
}
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), anchor = document.createElement('a')
  anchor.href = url; anchor.download = name
  document.body.append(anchor)
  try { anchor.click() } finally { anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
