import type { DocumentElement, PinLook } from './types'

/** The look the element itself keeps: the Pizarra's, and the start of a new pin on the Plano. */
export function pinLookOf(element: DocumentElement): PinLook {
  const look: PinLook = { size: element.visual.size, unit: element.visual.unit }
  if (element.visual.rotation !== undefined) look.rotation = element.visual.rotation
  if (element.visual.flipX !== undefined) look.flipX = element.visual.flipX
  if (element.visual.opacity !== undefined) look.opacity = element.visual.opacity
  if (element.nameFontSize !== undefined) look.nameFontSize = element.nameFontSize
  if (element.nameHidden !== undefined) look.nameHidden = element.nameHidden
  if (element.nameOffset !== undefined) look.nameOffset = { ...element.nameOffset }
  if (element.pinAnchor !== undefined) look.anchor = typeof element.pinAnchor === 'string' ? element.pinAnchor : { ...element.pinAnchor }
  return look
}
