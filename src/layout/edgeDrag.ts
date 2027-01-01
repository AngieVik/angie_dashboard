import type { ModuleId } from './layoutTypes'

/** The pointer moves the desktop from this many screen pixels before its edge (Angie, 1-1: the pointer decides, not the window's edge).
    Less than half a title bar, so that a window can be left against the top. */
export const EDGE_ZONE = 12
/** Time in the strip, in milliseconds, before the desktop starts: going by does nothing. */
export const EDGE_DELAY = 150
/** Screen pixels per second for each pixel inside the strip, and the fastest it goes. */
const EDGE_ACCELERATION = 60, EDGE_SPEED_MAX = 900
/** A gesture that starts inside the strip (a handle beside the edge) has to go this much further in. */
const EDGE_START_MARGIN = 4
/** Screen pixels a window must be pushed past the start of the desktop before it narrows: leaving it against the left is not enough. */
export const SQUEEZE_RESISTANCE = 64
/** Only windows wider than this narrow against the left edge (the opening width of Registro, Información and Reloj). */
const LARGE_WINDOW = 240

/** How far the pointer is inside the strip of an edge: negative towards `low` (left, top), positive towards `high`, 0 outside both. */
export function edgePull(pointer: number, low: number, high: number): number {
  return Math.max(0, pointer - (high - EDGE_ZONE)) - Math.max(0, low + EDGE_ZONE - pointer)
}

/** One axis of a gesture, from the pull it starts with: desktop speed in screen pixels per second for each later pull. */
export function createEdgePush(start: number): (pull: number, now: number) => number {
  let held = start, side = 0, since = 0
  return (pull, now) => {
    if (held && (Math.sign(pull) !== Math.sign(held) || Math.abs(pull) > Math.abs(held) + EDGE_START_MARGIN)) held = 0
    const next = held ? 0 : Math.sign(pull)
    if (next !== side) { side = next; since = now }
    if (!side || now - since < EDGE_DELAY) return 0
    return side * Math.min(EDGE_SPEED_MAX, Math.abs(pull) * EDGE_ACCELERATION)
  }
}

/** Pizarra and Plano also narrow, leaving out of view the toolbar buttons that do not fit (Angie, 30-12). `content`: the width that shows them all. */
export function squeezeMinimum(id: ModuleId, content: number): number {
  return id === 'board' || id === 'plan' ? Math.min(LARGE_WINDOW, content) : content
}

/** Width of a window pushed `push` pixels against the left edge, never under its minimum. */
export function squeezeWidth(width: number, push: number, minimum: number): number {
  return width <= LARGE_WINDOW ? width : Math.min(width, Math.max(minimum, Math.round(width - Math.max(0, push))))
}
