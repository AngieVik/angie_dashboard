import type { ModuleId } from './layoutTypes'
import { SCROLLBAR_SIZE } from './workspaceExtent'

/** Screen pixels a window must be pushed past an edge before the desktop moves or the window narrows: brushing it does nothing. */
export const EDGE_RESISTANCE = 24
/** Screen pixels per second for each pixel past the resistance, and the fastest it goes. */
const EDGE_ACCELERATION = 6, EDGE_SPEED_MAX = 900
/** Only windows wider than this narrow against the left edge (the opening width of Registro, Información and Reloj). */
const LARGE_WINDOW = 240

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>

/** How far out of view a window already is when it is picked up (left and top, in desktop pixels; the rest, in screen pixels). */
export function edgeOvershoot(box: Box, view: Box, scale: number) {
  return { left: Math.max(0, view.left - box.left) / scale, top: Math.max(0, view.top - box.top) / scale, right: Math.max(0, box.right - (view.right - SCROLLBAR_SIZE)), bottom: Math.max(0, box.bottom - (view.bottom - SCROLLBAR_SIZE)) }
}

/** Desktop speed, in screen pixels per second, for a window `past` pixels out of view. */
export function edgeSpeed(past: number): number {
  return Math.min(EDGE_SPEED_MAX, Math.max(0, past - EDGE_RESISTANCE) * EDGE_ACCELERATION)
}

/** Desktop speed back to the left or up. There the pointer reaches the screen edge almost at once, so being close to it also counts. */
export function edgeReturnSpeed(past: number, pointer: number): number {
  return past <= 0 ? 0 : edgeSpeed(past + 4 * Math.max(0, EDGE_RESISTANCE / 2 - pointer))
}

/** Pizarra and Plano also narrow, leaving out of view the toolbar buttons that do not fit (Angie, 30-12). `content`: the width that shows them all. */
export function squeezeMinimum(id: ModuleId, content: number): number {
  return id === 'board' || id === 'plan' ? Math.min(LARGE_WINDOW, content) : content
}

/** Width of a window pushed `push` pixels against the left edge, never under its minimum. */
export function squeezeWidth(width: number, push: number, minimum: number): number {
  return width <= LARGE_WINDOW ? width : Math.min(width, Math.max(minimum, Math.round(width - Math.max(0, push))))
}
