import type { CSSProperties } from 'react'
import type { DocumentElement, PinAnchor, PinNameColor, PinShape, Position } from '../../domain/document/types'
import { getPinBox } from './iconCatalog'
import { limitPinText, PIN_NAME_LENGTH } from './pinText'

export const PIN_NAME_SIZE = { min: 8, max: 72 } as const

export const PIN_ANCHORS: readonly { value: Exclude<PinAnchor, Position>; label: string; x: number; y: number }[] = [
  { value: 'top-left', label: 'Superior izquierdo', x: 0, y: 0 },
  { value: 'top', label: 'Superior central', x: .5, y: 0 },
  { value: 'top-right', label: 'Superior derecho', x: 1, y: 0 },
  { value: 'left', label: 'Centro izquierdo', x: 0, y: .5 },
  { value: 'center', label: 'Centro', x: .5, y: .5 },
  { value: 'right', label: 'Centro derecho', x: 1, y: .5 },
  { value: 'bottom-left', label: 'Inferior izquierdo', x: 0, y: 1 },
  { value: 'bottom', label: 'Inferior central', x: .5, y: 1 },
  { value: 'bottom-right', label: 'Inferior derecho', x: 1, y: 1 },
]

/** The anchor as a share of the pin's own (unturned) box, 0–1 on each side. */
export function pinAnchorRatio(anchor: PinAnchor = 'center'): Position {
  const point = typeof anchor === 'string' ? PIN_ANCHORS.find(point => point.value === anchor) ?? PIN_ANCHORS[4]! : anchor
  return { x: point.x, y: point.y }
}

/** Where the line from the anchor through the centre leaves the box grown by `padding` px, in the box's px (turned and flipped like the pin). */
export function getPinOppositePoint(visual: PinShape, anchor: PinAnchor = 'center', padding = 0) {
  const box = getPinBox(visual), angle = (visual.rotation ?? 0) * Math.PI / 180, ratio = pinAnchorRatio(anchor)
  let x = (.5 - ratio.x) * box.width, y = (.5 - ratio.y) * box.height
  // A centred anchor has no opposite side: the handle goes to the lower right corner.
  if (Math.hypot(x, y) < 1e-9) { x = box.width / 2; y = box.height / 2 }
  const t = Math.min(x ? (box.width / 2 + padding) / Math.abs(x) : Infinity, y ? (box.height / 2 + padding) / Math.abs(y) : Infinity)
  x *= t * (visual.flipX ? -1 : 1); y *= t
  return { x: box.width / 2 + x * Math.cos(angle) - y * Math.sin(angle), y: box.height / 2 + x * Math.sin(angle) + y * Math.cos(angle) }
}

export function getPinAnchorPoint(visual: PinShape, anchor: PinAnchor = 'center') {
  const point = pinAnchorRatio(anchor)
  const box = getPinBox(visual), angle = (visual.rotation ?? 0) * Math.PI / 180
  const x = (point.x - .5) * box.width * (visual.flipX ? -1 : 1)
  const y = (point.y - .5) * box.height
  return { x: box.width / 2 + x * Math.cos(angle) - y * Math.sin(angle),
    y: box.height / 2 + x * Math.sin(angle) + y * Math.cos(angle) }
}

export function getPinAnchorFromPoint(visual: PinShape, point: Position): Position {
  const box = getPinBox(visual), angle = (visual.rotation ?? 0) * Math.PI / 180
  const x = point.x - box.width / 2, y = point.y - box.height / 2
  // Undo rotation and flips to store a proportional point in the original pin.
  return { x: Math.max(0, Math.min(1, .5 + (x * Math.cos(angle) + y * Math.sin(angle)) * (visual.flipX ? -1 : 1) / box.width)),
    y: Math.max(0, Math.min(1, .5 + (-x * Math.sin(angle) + y * Math.cos(angle)) / box.height)) }
}

export const PIN_NAME_COLORS: Record<PinNameColor, { label: string; backgroundColor: string; color: string }> = {
  dark: { label: 'Negro / blanco', backgroundColor: '#111111', color: '#ffffff' },
  light: { label: 'Blanco / negro', backgroundColor: '#ffffff', color: '#111111' },
  yellow: { label: 'Amarillo / negro', backgroundColor: '#fde047', color: '#111111' },
  blue: { label: 'Azul / blanco', backgroundColor: '#1e40af', color: '#ffffff' },
  green: { label: 'Verde / blanco', backgroundColor: '#166534', color: '#ffffff' },
  red: { label: 'Rojo / blanco', backgroundColor: '#991b1b', color: '#ffffff' },
}

export function pinTransform(visual: Pick<PinShape, 'rotation' | 'flipX'>) {
  return `rotate(${visual.rotation ?? 0}deg) scale(${visual.flipX ? -1 : 1}, 1)`
}

export function getRotatedPinBox(visual: PinShape) {
  const box = getPinBox(visual), angle = (visual.rotation ?? 0) * Math.PI / 180
  const cos = Math.round(Math.abs(Math.cos(angle)) * 1e12) / 1e12, sin = Math.round(Math.abs(Math.sin(angle)) * 1e12) / 1e12
  return { width: box.width * cos + box.height * sin, height: box.width * sin + box.height * cos }
}

/** Names have one line of up to 20 characters (lists, pins and the editor field). */
export function pinListName(name: string) {
  return limitPinText(name.replace(/[\r\n]+/g, ' '), PIN_NAME_LENGTH)
}

export function pinNameLines(name: string) {
  return [pinListName(name)]
}

/** A pin's name at one zoom; `nameOffset` is kept at scale 1 and grows with `visual.scale`. */
type PinNameElement = Pick<DocumentElement, 'nameFontSize' | 'nameOffset' | 'nameColor'> & { visual: PinShape; name?: string }

/** The name's letter size is the one chosen for a pin of this long side; it grows and shrinks with the pin. */
export const PIN_NAME_REFERENCE_LENGTH = 80
export function getPinNameLayout(element: PinNameElement, measuredWidth?: number) {
  const base = getPinBox({ ...element.visual, scale: 1 })
  const unit = element.visual.scale * Math.max(base.width, base.height) / PIN_NAME_REFERENCE_LENGTH
  const box = getRotatedPinBox(element.visual), fontSize = (element.nameFontSize ?? 16) * unit
  const padding = { block: unit, inline: 4 * unit }
  const height = fontSize * 1.25 * pinNameLines(element.name ?? '').length + 2 * padding.block
  const width = measuredWidth ?? fontSize * 16
  const offset = element.nameOffset ? { x: element.nameOffset.x * element.visual.scale, y: element.nameOffset.y * element.visual.scale }
    : { x: 0, y: box.height / 2 + 2 * unit + height / 2 }
  return { width, height, offset, fontSize, padding }
}

export function pinNameStyle(element: PinNameElement): CSSProperties {
  const box = getPinBox(element.visual), { offset, width, fontSize, padding } = getPinNameLayout(element)
  const theme = PIN_NAME_COLORS[element.nameColor ?? 'dark']
  return { left: box.width / 2 + offset.x, top: box.height / 2 + offset.y, transform: 'translate(-50%, -50%)',
    fontSize, lineHeight: `${fontSize * 1.25}px`,
    maxWidth: width, padding: `${padding.block}px ${padding.inline}px`,
    backgroundColor: theme.backgroundColor, color: theme.color }
}
