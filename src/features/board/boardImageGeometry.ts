import type { Position } from '../../domain/document/types'

export interface BoardImageLayout { x: number; y: number; width: number; height: number }
/** Smallest side of the background image, in board units. */
const MIN_SIDE = 16

export function initialImageLayout(width: number, height: number): BoardImageLayout {
  const scale = 1000 / Math.max(width, height)
  return { x: 0, y: 0, width: width * scale, height: height * scale }
}

export function clampBoardImagePosition(layout: BoardImageLayout): BoardImageLayout {
  return layout.x >= 0 && layout.y >= 0 ? layout : { ...layout, x: Math.max(0, layout.x), y: Math.max(0, layout.y) }
}

export function moveBoardImage(layout: BoardImageLayout, delta: Position): BoardImageLayout {
  return clampBoardImagePosition({ ...layout, x: layout.x + delta.x, y: layout.y + delta.y })
}

/** The box asked for by the selection frame, stopped at the canvas origin without moving the sides that stay put. A box with
 * the same proportions as before (Ctrl) keeps them. */
export function resizeBoardImage(layout: BoardImageLayout, next: BoardImageLayout): BoardImageLayout {
  const right = next.x + next.width, bottom = next.y + next.height
  if (Math.abs(next.width / layout.width - next.height / layout.height) > 1e-6) {
    const x = Math.max(0, Math.min(next.x, right - MIN_SIDE)), y = Math.max(0, Math.min(next.y, bottom - MIN_SIDE))
    return { x, y, width: Math.max(MIN_SIDE, right - x), height: Math.max(MIN_SIDE, bottom - y) }
  }
  // Each axis grows from the side that stays put, or from its centre; the factor is the largest one that fits.
  const pivot = (start: number, size: number, before: number, was: number) => Math.abs(start - before) < 1e-6 ? 0 : Math.abs(start + size - before - was) < 1e-6 ? 1 : .5
  const px = pivot(next.x, next.width, layout.x, layout.width), py = pivot(next.y, next.height, layout.y, layout.height)
  const cx = next.x + px * next.width, cy = next.y + py * next.height
  const fits = Math.min(next.width / layout.width, px ? cx / (px * layout.width) : Infinity, py ? cy / (py * layout.height) : Infinity)
  const factor = Math.max(fits, MIN_SIDE / Math.min(layout.width, layout.height)), width = layout.width * factor, height = layout.height * factor
  return clampBoardImagePosition({ x: cx - px * width, y: cy - py * height, width, height })
}
