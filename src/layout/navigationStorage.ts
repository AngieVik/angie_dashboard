import type { ModuleId, ViewportState } from './layoutTypes'
import type { ContentGrowth } from './contentGrowth'
import { MODULE_REGISTRY } from './moduleRegistry'
import { VIEWPORT_ZOOM_MAX, VIEWPORT_ZOOM_MIN } from './viewportMath'

interface NavigationState extends ViewportState {
  scrolls?: Record<string, { left: number; top: number }>
  growth?: ContentGrowth | null
}
const navigation = new Map<string, NavigationState>()
const empty = (): NavigationState => ({ scale: 1, offsetX: 0, offsetY: 0 })
export function readNavigation(key?: string): NavigationState {
  return key ? navigation.get(key) ?? empty() : empty()
}
export function hasNavigation(key?: string) { return !!key && navigation.has(key) }
export function writeNavigation(key: string | undefined, value: NavigationState) {
  if (key) navigation.set(key, value)
}
export function resetNavigation() { navigation.clear() }

// Only reload recovery reads these session values; normal starts use preferences.
export function readReloadZoom(documentId: string): number | null {
  try {
    const value = sessionStorage.getItem(`angie-dashboard.reload-zoom.${documentId}`)
    if (value === null) return null
    const scale = Number(value)
    return Number.isFinite(scale) && scale >= VIEWPORT_ZOOM_MIN && scale <= VIEWPORT_ZOOM_MAX ? scale : null
  } catch { return null }
}

export function writeReloadZoom(documentId: string, scale: number) {
  if (!Number.isFinite(scale) || scale < VIEWPORT_ZOOM_MIN || scale > VIEWPORT_ZOOM_MAX) return
  try { sessionStorage.setItem(`angie-dashboard.reload-zoom.${documentId}`, String(scale)) } catch { /* Keep navigation usable when session storage is unavailable. */ }
}

/** Window zoom of every module of the UIBoard, as it is now; those at 100 % are left out. */
export function writeReloadModuleZooms(documentId: string) {
  const scales = Object.fromEntries((Object.keys(MODULE_REGISTRY) as ModuleId[]).flatMap(id => {
    const { scale } = readNavigation(`${documentId}.${id}`)
    return scale === 1 ? [] : [[id, scale]]
  }))
  try { sessionStorage.setItem(`angie-dashboard.reload-module-zooms.${documentId}`, JSON.stringify(scales)) } catch { /* As above: the zoom still works, it only lasts until the reload. */ }
}
/** Puts the window zooms back before the modules mount. */
export function restoreReloadModuleZooms(documentId: string) {
  try {
    const scales: unknown = JSON.parse(sessionStorage.getItem(`angie-dashboard.reload-module-zooms.${documentId}`) ?? '{}')
    if (!scales || typeof scales !== 'object') return
    for (const [id, scale] of Object.entries(scales)) {
      if (!(id in MODULE_REGISTRY) || typeof scale !== 'number' || !(scale >= VIEWPORT_ZOOM_MIN && scale <= VIEWPORT_ZOOM_MAX)) continue
      const key = `${documentId}.${id}`
      writeNavigation(key, { ...readNavigation(key), scale })
    }
  } catch { /* Damaged or unavailable: every window starts at 100 %. */ }
}
