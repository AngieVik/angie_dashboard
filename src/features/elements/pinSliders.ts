import type { PinUnit } from '@/domain/document/types'
import { PIN_SIZE_RANGE, roundPinSize } from './pinSize'

// The slider shows −180°…180° with 0° in the middle; the pin keeps 0°…360°.
export const signedRotation = (rotation: number) => rotation > 180 ? rotation - 360 : rotation
// Magnet every 30°: values this close to a multiple stick to it.
const ROTATION_MAGNET = { step: 30, reach: 4 }
export function magnetRotation(value: number) {
  const near = Math.round(value / ROTATION_MAGNET.step) * ROTATION_MAGNET.step
  return Math.abs(value - near) <= ROTATION_MAGNET.reach ? near : Math.round(value)
}

// Metres span 1 m…5 km: the slider is logarithmic so small and large pins are equally easy to set.
// Pixels are linear. Positions run 0…1000.
export const SIZE_STEPS = 1000
export function sizeToPosition(unit: PinUnit, size: number, range: { min: number; max: number } = PIN_SIZE_RANGE[unit]) {
  const { min, max } = range
  return unit === 'world' ? Math.log(size / min) / Math.log(max / min) * SIZE_STEPS : (size - min) / (max - min) * SIZE_STEPS
}
/** `step`: metres of the unit the size is shown in (the Pizarra's mm, cm or m), so it rounds in that unit. */
export function positionToSize(unit: PinUnit, position: number, range: { min: number; max: number } = PIN_SIZE_RANGE[unit], step = 1) {
  const { min, max } = range
  return roundPinSize((unit === 'world' ? min * (max / min) ** (position / SIZE_STEPS) : min + (max - min) * position / SIZE_STEPS) / step) * step
}
