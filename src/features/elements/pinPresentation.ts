import type { CSSProperties } from 'react'
import type { DocumentElement, ElementVisual, PinAnchor, PinNameColor, Position } from '../../domain/document/types'
import { getPinBox } from './iconCatalog'
import { limitPinText } from './pinText'

// A shared reference keeps equal pin scales equal regardless of placement zoom.
export const PIN_REFERENCE_ZOOM = 16
export const PIN_BASE_SCALE = 6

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

export function getPinAnchorPoint(visual: ElementVisual, anchor: PinAnchor = 'center') {
  const point = typeof anchor === 'string' ? PIN_ANCHORS.find(point => point.value === anchor) ?? PIN_ANCHORS[4]! : anchor
  const box = getPinBox(visual), angle = (visual.rotation ?? 0) * Math.PI / 180
  const x = (point.x - .5) * box.width * (visual.flipX ? -1 : 1)
  const y = (point.y - .5) * box.height * (visual.flipY ? -1 : 1)
  return { x: box.width / 2 + x * Math.cos(angle) - y * Math.sin(angle),
    y: box.height / 2 + x * Math.sin(angle) + y * Math.cos(angle) }
}

export function getPinAnchorFromPoint(visual: ElementVisual, point: Position): Position {
  const box = getPinBox(visual), angle = (visual.rotation ?? 0) * Math.PI / 180
  const x = point.x - box.width / 2, y = point.y - box.height / 2
  // Undo rotation and flips to store a proportional point in the original pin.
  return { x: Math.max(0, Math.min(1, .5 + (x * Math.cos(angle) + y * Math.sin(angle)) * (visual.flipX ? -1 : 1) / box.width)),
    y: Math.max(0, Math.min(1, .5 + (-x * Math.sin(angle) + y * Math.cos(angle)) * (visual.flipY ? -1 : 1) / box.height)) }
}

export const PIN_NAME_COLORS: Record<PinNameColor, { label: string; backgroundColor: string; color: string }> = {
  dark: { label: 'Negro / blanco', backgroundColor: '#111111', color: '#ffffff' },
  light: { label: 'Blanco / negro', backgroundColor: '#ffffff', color: '#111111' },
  yellow: { label: 'Amarillo / negro', backgroundColor: '#fde047', color: '#111111' },
  blue: { label: 'Azul / blanco', backgroundColor: '#1e40af', color: '#ffffff' },
  green: { label: 'Verde / blanco', backgroundColor: '#166534', color: '#ffffff' },
  red: { label: 'Rojo / blanco', backgroundColor: '#991b1b', color: '#ffffff' },
}

export function pinTransform(visual: ElementVisual) {
  return `rotate(${visual.rotation ?? 0}deg) scale(${visual.flipX ? -1 : 1}, ${visual.flipY ? -1 : 1})`
}

export function getRotatedPinBox(visual: ElementVisual) {
  const box = getPinBox(visual), angle = (visual.rotation ?? 0) * Math.PI / 180
  const cos = Math.round(Math.abs(Math.cos(angle)) * 1e12) / 1e12, sin = Math.round(Math.abs(Math.sin(angle)) * 1e12) / 1e12
  return { width: box.width * cos + box.height * sin, height: box.width * sin + box.height * cos }
}

/** Names have one line of up to 10 characters (lists, pins and the editor field). */
export function pinListName(name: string) {
  return limitPinText(name.replace(/[\r\n]+/g, ' '))
}

export function pinNameLines(name: string) {
  return [pinListName(name)]
}

type PinNameElement = Pick<DocumentElement, 'visual' | 'nameFontSize' | 'nameOffset' | 'nameColor'> & { name?: string }
export function getScaledPinNameOffset(element: Pick<DocumentElement, 'visual' | 'nameOffset'>, scale: number) {
  if (!element.nameOffset) return undefined
  const ratio = scale / element.visual.scale
  return { x: element.nameOffset.x * ratio, y: element.nameOffset.y * ratio }
}

export function getPinNameLayout(element: PinNameElement, measuredWidth?: number) {
  const box = getRotatedPinBox(element.visual), fontSize = (element.nameFontSize ?? 16) * element.visual.scale
  const height = fontSize * 1.25 * pinNameLines(element.name ?? '').length + 2 * element.visual.scale
  const width = measuredWidth ?? 200 * element.visual.scale
  const offset = element.nameOffset ?? { x: 0, y: box.height / 2 + 6 * element.visual.scale + height / 2 }
  return { width, height, offset, fontSize }
}

export function pinNameStyle(element: PinNameElement): CSSProperties {
  const box = getPinBox(element.visual), { offset, width, fontSize } = getPinNameLayout(element)
  const theme = PIN_NAME_COLORS[element.nameColor ?? 'dark']
  return { left: box.width / 2 + offset.x, top: box.height / 2 + offset.y, transform: 'translate(-50%, -50%)',
    fontSize, lineHeight: `${fontSize * 1.25}px`,
    maxWidth: width, padding: `${element.visual.scale}px ${4 * element.visual.scale}px`,
    backgroundColor: theme.backgroundColor, color: theme.color }
}
