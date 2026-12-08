import type { PinUnit } from '@/domain/document/types'
import { PIN_SCREEN_LIMITS, PIN_SIZE_BOUNDS, PIN_SIZE_RANGE, type SizeLimits } from '../elements/pinSize'

/**
 * Pins of one surface (Pizarra or Plano operativo): the size a pin gets when it is added there, and the sizes it may take in
 * metres (`world`) and in screen px (`screen`). `shown`: the Plano keeps pins in metres between these screen px (the Pizarra
 * draws them at their real scale). Sizes in metres; Configuración shows the Pizarra's in its own unit.
 */
export interface PinPreferences { initial: { size: number; unit: PinUnit }; world: SizeLimits; screen: SizeLimits; shown: SizeLimits }
export type PinSurface = 'board' | 'plan'

export function defaultPinPreferences(surface: PinSurface): PinPreferences {
  return { initial: { size: PIN_SIZE_RANGE.screen.initial, unit: 'screen' },
    world: surface === 'board' ? { min: .01, max: 100 } : { min: PIN_SIZE_RANGE.world.min, max: PIN_SIZE_RANGE.world.max },
    screen: { min: PIN_SIZE_RANGE.screen.min, max: PIN_SIZE_RANGE.screen.max }, shown: { ...PIN_SCREEN_LIMITS } }
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
function limits(value: unknown, bounds: SizeLimits, fallback: SizeLimits): SizeLimits | null {
  if (value === undefined) return fallback
  if (!isObject(value)) return null
  const { min, max } = value
  return typeof min === 'number' && typeof max === 'number' && min >= bounds.min && max <= bounds.max && min < max ? { min, max } : null
}
/** Missing parts (older configurations) take their default; wrong ones give null. */
export function validatePinPreferences(value: unknown, surface: PinSurface): PinPreferences | null {
  const base = defaultPinPreferences(surface)
  if (value === undefined) return base
  if (!isObject(value)) return null
  const world = limits(value.world, PIN_SIZE_BOUNDS.world, base.world), screen = limits(value.screen, PIN_SIZE_BOUNDS.screen, base.screen)
  const shown = limits(value.shown, PIN_SIZE_BOUNDS.screen, base.shown)
  const initial = value.initial === undefined ? base.initial : isObject(value.initial) ? value.initial : null
  if (!world || !screen || !shown || !initial) return null
  const unit = initial.unit, size = initial.size
  if ((unit !== 'world' && unit !== 'screen') || typeof size !== 'number' || !(size >= PIN_SIZE_BOUNDS[unit].min && size <= PIN_SIZE_BOUNDS[unit].max)) return null
  return { initial: { size, unit }, world, screen, shown }
}

/** The sizes a pin may take on this surface, per unit. */
export const pinRanges = (pins: PinPreferences): Record<PinUnit, SizeLimits> => ({ world: pins.world, screen: pins.screen })
/** The size a pin gets when it is added: the configured one, inside the limits. */
export function initialPinSize(pins: PinPreferences) {
  const range = pinRanges(pins)[pins.initial.unit]
  return { size: Math.max(range.min, Math.min(range.max, pins.initial.size)), unit: pins.initial.unit }
}
