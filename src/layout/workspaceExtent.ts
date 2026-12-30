import type { ModuleLayout, Size } from './layoutTypes'

/** Screen pixels covered by each desktop scrollbar (`--scrollbar-size`). */
export const SCROLLBAR_SIZE = 8

// Only mounted windows determine the desk size; closing them releases space.
// The scrollbars lie over the desk: with both of them, each axis reaches past the last window, so no edge stays under a bar.
export function measureWorkspaceExtent(visible: Size, rectangles: readonly ModuleLayout[], scale: number): Size {
  const width = Math.max(1, Math.ceil(visible.width)), height = Math.max(1, Math.ceil(visible.height)), bar = Math.ceil(SCROLLBAR_SIZE / scale)
  const right = Math.max(0, ...rectangles.map(layout => Math.ceil(layout.x + layout.width)))
  const bottom = Math.max(0, ...rectangles.map(layout => Math.ceil(layout.y + layout.height)))
  let horizontal = right > width, vertical = bottom > height
  // One bar can be what makes the other one necessary.
  if (horizontal) vertical ||= bottom > height - bar
  if (vertical) horizontal ||= right > width - bar
  return { width: horizontal ? right + (vertical ? bar : 0) : width, height: vertical ? bottom + (horizontal ? bar : 0) : height }
}
