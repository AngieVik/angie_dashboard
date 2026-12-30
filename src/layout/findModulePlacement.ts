import { moduleBaseSize } from './moduleRegistry'
import type { ModuleLayout, PlacementRequest, PlacementResult, Size } from './layoutTypes'

function overlaps(a: Pick<ModuleLayout, 'x' | 'y' | 'width' | 'height'>, b: Pick<ModuleLayout, 'x' | 'y' | 'width' | 'height'>): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

/** Height of a title bar: covering another window's is worse than covering its content. */
const TITLE_BAR = 27

/** A window opened by hand always appears whole in view: in a free gap or, without one, where it covers the least (Angie, 30-12). */
export function findVisiblePlacement(request: PlacementRequest, occupied: readonly ModuleLayout[], visible: Size): PlacementResult {
  const free = findModulePlacement(request, occupied, visible)
  const origin = request.origin ?? { x: 0, y: 0 }, right = origin.x + visible.width, bottom = origin.y + visible.height
  const { width, height } = free.layout
  if (free.layout.x + width <= right && free.layout.y + height <= bottom) return free
  const lastX = Math.max(origin.x, right - width), lastY = Math.max(origin.y, bottom - height)
  const inside = (values: number[], first: number, last: number) => [...new Set(values.map(value => Math.floor(Math.min(last, Math.max(first, value)))))].sort((a, b) => a - b)
  const covered = (x: number, y: number, item: Pick<ModuleLayout, 'x' | 'y' | 'width' | 'height'>) =>
    Math.max(0, Math.min(x + width, item.x + item.width) - Math.max(x, item.x)) * Math.max(0, Math.min(y + height, item.y + item.height) - Math.max(y, item.y))
  let best = { x: origin.x, y: origin.y, cost: Infinity }
  for (const y of inside([origin.y, lastY, ...occupied.flatMap(item => [item.y + TITLE_BAR, item.y + item.height, item.y - height])], origin.y, lastY)) {
    for (const x of inside([origin.x, lastX, ...occupied.flatMap(item => [item.x, item.x + item.width, item.x - width])], origin.x, lastX)) {
      const cost = occupied.reduce((sum, item) => sum + covered(x, y, item) + 10 * covered(x, y, { ...item, height: Math.min(TITLE_BAR, item.height) }), 0)
      if (cost < best.cost) best = { x, y, cost }
    }
  }
  return { layout: { ...free.layout, x: best.x, y: best.y } }
}

export function findModulePlacement(request: PlacementRequest, occupied: readonly ModuleLayout[], bounds: Size): PlacementResult {
  const { width, height } = request.size ?? moduleBaseSize(request.id)
  const origin = request.origin ?? { x: 0, y: 0 }
  const right = origin.x + Math.max(bounds.width, width)
  const bottom = origin.y + bounds.height
  const xs = new Set([origin.x, ...occupied.map(item => item.x + item.width)])
  const ys = new Set([origin.y, ...occupied.map(item => item.y + item.height)])
  // Keep equal widths together while the complete window still fits on screen.
  const columns = [...new Set(occupied.filter(item => item.width === width).map(item => item.x))].sort((a, b) => a - b)
  for (const x of columns) {
    const y = Math.max(origin.y, ...occupied.filter(item => item.x === x && item.width === width).map(item => item.y + item.height))
    if (x < origin.x || x + width > right || y + height > bottom) continue
    const layout = { x, y, width, height, referenceSize: { width: right, height: Math.max(origin.y + bounds.height, y + height) } }
    if (!occupied.some(item => overlaps(layout, item))) return { layout }
  }
  // Fill visible space before extending the desktop below it.
  for (const visibleOnly of [true, false]) {
    for (const y of [...ys].sort((a, b) => a - b)) for (const x of [...xs].sort((a, b) => a - b)) {
      if (x < origin.x || y < origin.y || x + width > right || (visibleOnly && y + height > bottom)) continue
      const layout = { x, y, width, height, referenceSize: { width: right, height: Math.max(bottom, y + height) } }
      if (!occupied.some(item => overlaps(layout, item))) return { layout }
    }
  }
  const y = Math.max(origin.y, ...occupied.map(item => item.y + item.height))
  return { layout: { ...origin, y, width, height, referenceSize: { width: right, height: Math.max(origin.y + bounds.height, y + height) } } }
}
