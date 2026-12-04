import type { ElementVisual, PinShape, PinUnit } from '../../domain/document/types'
import { getPinBox } from './iconCatalog'

/** Long side of a pin in each unit: metres (`world`) or screen pixels (`screen`). */
export const PIN_SIZE_RANGE: Record<PinUnit, { min: number; max: number; initial: number }> = {
  world: { min: 1, max: 10000, initial: 50 },
  screen: { min: 10, max: 300, initial: 40 },
}
/** A pin in metres never shows smaller or larger than this on screen (px, before the module zoom). */
export const PIN_SCREEN_LIMITS = { min: 12, max: 300 }
export const PIN_UNIT_SYMBOL: Record<PinUnit, string> = { world: 'm', screen: 'px' }

export function clampPinSize(unit: PinUnit, value: number) {
  if (!Number.isFinite(value)) throw new Error('El tamaño debe ser un número finito.')
  const range = PIN_SIZE_RANGE[unit]
  return Math.max(range.min, Math.min(range.max, value))
}
/** Sizes as the slider shows them: finer steps for small pins. */
export function roundPinSize(value: number) {
  const step = value < 10 ? .1 : value < 100 ? 1 : value < 1000 ? 5 : 10
  return Number((Math.round(value / step) * step).toFixed(1))
}
export function pinShape(visual: ElementVisual, scale: number): PinShape {
  const { size: _size, unit: _unit, ...shape } = visual
  void _size; void _unit
  return { ...shape, scale }
}
/** Long side of the base box (scale 1). */
export function pinBaseLength(visual: ElementVisual) {
  const box = getPinBox(pinShape(visual, 1))
  return Math.max(box.width, box.height)
}
/**
 * Long side on screen in px. `pixelsPerMetre` comes from the surface (map at the pin, or the Pizarra's
 * calibration and zoom); `zoom` is the module zoom.
 */
export function pinScreenLength(visual: ElementVisual, pixelsPerMetre: number, zoom = 1) {
  if (visual.unit === 'screen') return visual.size * zoom
  return Math.max(PIN_SCREEN_LIMITS.min * zoom, Math.min(PIN_SCREEN_LIMITS.max * zoom, visual.size * pixelsPerMetre))
}
/** Screen pixels per base unit. */
export function pinScreenScale(visual: ElementVisual, pixelsPerMetre: number, zoom = 1) {
  return pinScreenLength(visual, pixelsPerMetre, zoom) / pinBaseLength(visual)
}
/** The size, in the pin's unit, that shows a long side of `length` screen px (resize handles, unit changes). */
export function pinSizeForLength(unit: PinUnit, length: number, pixelsPerMetre: number, zoom = 1) {
  return clampPinSize(unit, unit === 'screen' ? length / zoom : length / pixelsPerMetre)
}
/** Board units per base unit: the Pizarra draws pins inside its zoomed canvas (`viewScale`). */
export function boardPinScale(visual: ElementVisual, metersPerUnit = 1, viewScale = 1, zoom = 1) {
  return pinScreenScale(visual, viewScale / metersPerUnit, zoom) / viewScale
}
/** The element with its visual drawn at `scale`, for the geometry helpers. */
export function pinAtScale<T extends { visual: ElementVisual }>(element: T, scale: number): Omit<T, 'visual'> & { visual: PinShape } {
  return { ...element, visual: pinShape(element.visual, scale) }
}
/** The pin in the other unit, keeping the size it shows now (the m/px button of Pizarra and Plano). */
export function withPinUnit(visual: ElementVisual, unit: PinUnit, pixelsPerMetre: number, zoom = 1): ElementVisual {
  if (visual.unit === unit) return visual
  const size = roundPinSize(pinSizeForLength(unit, pinScreenLength(visual, pixelsPerMetre, zoom), pixelsPerMetre, zoom))
  return { ...visual, unit, size }
}
/** Corners of a pin's box on screen, for the selection rectangle and the group mark. `anchor` is the point at `at` (default: the centre). */
export function pinCorners(at: { x: number; y: number }, box: { width: number; height: number }, anchor = { x: box.width / 2, y: box.height / 2 }) {
  const left = at.x - anchor.x, top = at.y - anchor.y
  return [{ x: left, y: top }, { x: left + box.width, y: top }, { x: left + box.width, y: top + box.height }, { x: left, y: top + box.height }]
}
