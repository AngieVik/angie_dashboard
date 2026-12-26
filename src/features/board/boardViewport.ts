import { boardMeters } from './boardGrid'
import type { DocumentElement, Position } from '../../domain/document/types'
import type { Size, ViewportState } from '../../layout/layoutTypes'
import type { Board } from './boardTypes'
import { getPinNameLayout, getRotatedPinBox } from '../elements/pinPresentation'
import { boardPinScale, pinAtScale } from '../elements/pinSize'

export type BoardViewportState = ViewportState
/** Canvas zoom of the Pizarra (25–1600 %; 100 % is real size), apart from the desktop and window zoom. */
export const BOARD_ZOOM_MIN = .25, BOARD_ZOOM_MAX = 16
export interface BoardBounds { left: number; top: number; right: number; bottom: number }
function contentBounds(board: Board, elements: DocumentElement[]): BoardBounds | null {
  let bounds: BoardBounds | null = null
  function include(x: number, y: number, halfWidth: number, halfHeight: number) {
    const box = { left: x - halfWidth, top: y - halfHeight, right: x + halfWidth, bottom: y + halfHeight }
    bounds = bounds ? { left: Math.min(bounds.left, box.left), top: Math.min(bounds.top, box.top), right: Math.max(bounds.right, box.right), bottom: Math.max(bounds.bottom, box.bottom) } : box
  }
  // Pixel offsets of anchored items are counted as board units (zoom 1).
  const at = (item: { anchor?: Position }, p: Position) => item.anchor ? { x: item.anchor.x + p.x, y: item.anchor.y + p.y } : p
  for (const stroke of board.strokes) for (const point of stroke.points.map(p => at(stroke, p))) include(point.x, point.y, stroke.width / 2, stroke.width / 2)
  for (const shape of board.shapes ?? []) {
    const factor = shape.unit === 'world' ? 1 / boardMeters(board) : 1
    // Radii in metres scale with the board; the line width is always screen px.
    for (const point of shape.points.map(p => at(shape, p))) include(point.x, point.y, shape.radii ? shape.radii.x * factor : shape.width / 2, shape.radii ? shape.radii.y * factor : shape.width / 2)
  }
  for (const image of board.images ?? []) for (const p of image.corners) include(p.x, p.y, 0, 0)
  for (const label of board.labels ?? []) include(label.point.x, label.point.y, 0, 0)
  for (const note of board.quickNotes) include(note.position.x, note.position.y, note.width / 2, note.height / 2)
  // Pins count at canvas zoom 1, like the pixel offsets above.
  for (const source of elements) if (source.pinVisible && source.position) {
    const element = pinAtScale(source, boardPinScale(source.visual, boardMeters(board))), position = source.position
    const box = getRotatedPinBox(element.visual)
    include(position.x, position.y, box.width / 2, box.height / 2)
    if (!element.nameHidden) {
      const name = getPinNameLayout(element)
      include(position.x + name.offset.x, position.y + name.offset.y, name.width / 2, name.height / 2)
    }
  }
  return bounds
}

// The canvas has no fixed corner: content can lie on any side of the origin, which is always included.
export function getBoardBounds(size: Size, board: Board, elements: DocumentElement[], hasImage = false): BoardBounds {
  const content = contentBounds(board, elements)
  return { left: Math.min(0, content?.left ?? 0), top: Math.min(0, content?.top ?? 0),
    right: Math.max(size.width, content?.right ?? 0, hasImage ? 1000 : 0), bottom: Math.max(size.height, content?.bottom ?? 0, hasImage ? 1000 : 0) }
}
export function toBoardPosition(point: Position, rect: { left: number; top: number; width: number; height: number }, view: BoardViewportState, size: Size): Position | null {
  if (rect.width <= 0 || rect.height <= 0 || size.width <= 0 || size.height <= 0 || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
  if (point.x < rect.left || point.y < rect.top || point.x > rect.left + rect.width || point.y > rect.top + rect.height) return null
  return { x: ((point.x - rect.left) * size.width / rect.width - view.offsetX) / view.scale,
    y: ((point.y - rect.top) * size.height / rect.height - view.offsetY) / view.scale }
}
export function boardDelta(point: Position, rect: { width: number; height: number }, view: BoardViewportState, size: Size): Position {
  return { x: point.x * size.width / rect.width / view.scale, y: point.y * size.height / rect.height / view.scale }
}
export function panBoard(view: BoardViewportState, dx: number, dy: number, size: Size, bounds: BoardBounds): BoardViewportState {
  // One visible region of margin on every side permits drawing beyond existing content; what is explored
  // becomes part of the bounds, so the canvas keeps growing in any direction.
  return { ...view, offsetX: Math.max(-bounds.right * view.scale, Math.min(size.width - bounds.left * view.scale, view.offsetX + dx)),
    offsetY: Math.max(-bounds.bottom * view.scale, Math.min(size.height - bounds.top * view.scale, view.offsetY + dy)) }
}
// `point` (canvas pixels) stays still while zooming: what is under the pointer does not move.
export function zoomBoardAt(view: BoardViewportState, requestedScale: number, point: Position, _size: Size, _bounds: BoardBounds): BoardViewportState {
  const scale = Number.isFinite(requestedScale) ? Math.max(BOARD_ZOOM_MIN, Math.min(BOARD_ZOOM_MAX, requestedScale)) : view.scale, ratio = scale / view.scale
  return { scale, offsetX: point.x - (point.x - view.offsetX) * ratio, offsetY: point.y - (point.y - view.offsetY) * ratio }
}
