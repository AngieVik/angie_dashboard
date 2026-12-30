import { moduleCollapsedWidth, MODULE_REGISTRY } from './moduleRegistry'
import { findModulePlacement } from './findModulePlacement'
import type { ModuleId, ModuleLayout, Size } from './layoutTypes'

type Module = { id: ModuleId; layout: ModuleLayout; resetSizeOnMount?: boolean | 'in-view' }

const barColumns = [
  ['board', 'map', 'plan', 'reports'],
  ['elements', 'dotations', 'information', 'timeline'],
  ['clock', 'calculator', 'solar', 'calendar', 'notebook', 'coordinates'],
  ['operations'],
] as const satisfies readonly (readonly ModuleId[])[]

export function collectModuleBars(open: readonly Module[], visible: Size): Module[] {
  const barHeight = 27
  const placed: Module[] = []
  let x = 0, y = 0, rowHeight = 0
  for (const ids of barColumns) {
    const column = ids.flatMap(id => {
      const module = open.find(module => module.id === id)
      return module ? [module] : []
    })
    if (!column.length) continue
    const width = Math.max(...column.map(module => moduleCollapsedWidth(module.id)))
    if (x > 0 && x + width > visible.width) {
      x = 0; y += rowHeight; rowHeight = 0
    }
    column.forEach((module, index) => placed.push({ ...module, resetSizeOnMount: false,
      layout: { ...module.layout, x, y: y + index * barHeight, width, height: barHeight,
        referenceSize: { width: Math.max(visible.width, x + width), height: Math.max(visible.height, y + column.length * barHeight) } } }))
    x += width
    rowHeight = Math.max(rowHeight, column.length * barHeight)
  }
  return placed
}

/** Whether a window is whole in view, with the desktop at its start. */
export function inView({ layout }: Pick<Module, 'layout'>, visible: Size) {
  return layout.x >= 0 && layout.y >= 0 && layout.x + layout.width <= visible.width && layout.y + layout.height <= visible.height
}

/** Opening a UIBoard (Angie, 30-12): everything in view. When the windows do not fit, as few as needed open as bars, the largest first. */
export function fitModulesInView(open: readonly Module[], visible: Size): Module[] {
  const area = ({ layout }: Module) => layout.width * layout.height
  const largest = [...open].filter(module => module.layout.height > 29).sort((a, b) => area(b) - area(a))
  for (let count = 0; count <= largest.length; count++) {
    const bars = new Set(largest.slice(0, count).map(module => module.id))
    const placed = repositionModules(open.filter(module => !bars.has(module.id)), visible)
    for (const module of open.filter(module => bars.has(module.id))) {
      const size = { width: moduleCollapsedWidth(module.id), height: 27 }
      placed.push({ ...module, layout: findModulePlacement({ id: module.id, size }, placed.map(item => item.layout), visible).layout })
    }
    if (placed.every(module => inView(module, visible))) return placed
  }
  return collectModuleBars(open, visible)
}

export function repositionModules(open: readonly Module[], visible: Size): Module[] {
  const order = Object.keys(MODULE_REGISTRY) as ModuleId[]
  const placed: Module[] = []
  for (const module of [...open].sort((a, b) => b.layout.width - a.layout.width || order.indexOf(a.id) - order.indexOf(b.id))) {
    const layout = findModulePlacement({ id: module.id, size: module.layout }, placed.map(item => item.layout), visible).layout
    placed.push({ ...module, layout })
  }
  return placed
}
