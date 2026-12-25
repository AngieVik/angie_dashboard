import type { DocumentElement, ElementVisual, PinLook } from '../../domain/document/types'
export { pinLookOf } from '../../domain/document/pinLook'
import type { ElementPatch } from './elementTypes'

/** The element as one surface shows it: its own icon and name with that surface's look. */
export function withPinLook(element: DocumentElement, look: PinLook | undefined): DocumentElement {
  if (!look) return element
  const { rotation: _rotation, flipX: _flipX, opacity: _opacity, ...icon } = element.visual
  void _rotation; void _flipX; void _opacity
  const { nameFontSize: _size, nameHidden: _hidden, nameOffset: _offset, pinAnchor: _anchor, ...rest } = element
  void _size; void _hidden; void _offset; void _anchor
  return { ...rest, visual: { ...icon, size: look.size, unit: look.unit, ...(look.rotation !== undefined ? { rotation: look.rotation } : {}),
    ...(look.flipX !== undefined ? { flipX: look.flipX } : {}), ...(look.opacity !== undefined ? { opacity: look.opacity } : {}) },
  ...(look.nameFontSize !== undefined ? { nameFontSize: look.nameFontSize } : {}), ...(look.nameHidden !== undefined ? { nameHidden: look.nameHidden } : {}),
  ...(look.nameOffset !== undefined ? { nameOffset: look.nameOffset } : {}), ...(look.anchor !== undefined ? { pinAnchor: look.anchor } : {}) } as DocumentElement
}

const LOOK_KEYS = ['visual', 'nameFontSize', 'nameHidden', 'nameOffset', 'pinAnchor'] as const
/** Splits a pin change into what is the surface's look and what is the element's (name, information, name colour…). */
export function splitPinPatch(patch: ElementPatch) {
  const look: ElementPatch = {}, element: ElementPatch = {}
  for (const [key, value] of Object.entries(patch) as [keyof ElementPatch, unknown][]) {
    if ((LOOK_KEYS as readonly string[]).includes(key)) (look as Record<string, unknown>)[key] = value
    else (element as Record<string, unknown>)[key] = value
  }
  return { look, element }
}
/** A surface look after a change written as an element patch (the icon in `visual` stays the element's). */
export function patchedLook(look: PinLook, patch: ElementPatch): PinLook {
  const next: PinLook = { ...look }
  if (patch.visual) {
    next.size = patch.visual.size; next.unit = patch.visual.unit
    if (patch.visual.rotation !== undefined) next.rotation = patch.visual.rotation; else delete next.rotation
    if (patch.visual.flipX !== undefined) next.flipX = patch.visual.flipX; else delete next.flipX
    if (patch.visual.opacity !== undefined) next.opacity = patch.visual.opacity; else delete next.opacity
  }
  if ('nameFontSize' in patch) { if (patch.nameFontSize === undefined) delete next.nameFontSize; else next.nameFontSize = patch.nameFontSize }
  if ('nameHidden' in patch) { if (patch.nameHidden === undefined) delete next.nameHidden; else next.nameHidden = patch.nameHidden }
  if ('nameOffset' in patch) { if (patch.nameOffset === undefined) delete next.nameOffset; else next.nameOffset = patch.nameOffset }
  if ('pinAnchor' in patch) { if (patch.pinAnchor === undefined) delete next.anchor; else next.anchor = patch.pinAnchor }
  return next
}

/** The visual with its icon turned or mirrored (Orientación): turn kept between 0 and 360. */
export function turnedPin(visual: ElementVisual, change: (look: { rotation: number; flipX: boolean }) => { rotation: number; flipX: boolean }): ElementVisual {
  const look = change({ rotation: visual.rotation ?? 0, flipX: visual.flipX ?? false })
  return { ...visual, flipX: look.flipX, rotation: ((look.rotation % 360) + 360) % 360 }
}
