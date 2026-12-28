import { useSyncExternalStore } from 'react'
import type { ModuleId } from './layoutTypes'
import { readNavigation, writeNavigation, writeReloadModuleZooms } from './navigationStorage'
import { VIEWPORT_ZOOM_MAX, VIEWPORT_ZOOM_MIN } from './viewportMath'

// Window zoom of each module, shown and changed from Configuración: live in the open ones; in the
// closed ones, the zoom kept in their navigation, which they take when they open.
interface ModuleZoomEntry { scale: number; change: (scale: number) => void }
const entries = new Map<ModuleId, ModuleZoomEntry>()
const listeners = new Set<() => void>()
/** UIBoard whose closed modules can be changed; null while there is none ready. */
let documentId: string | null = null
/** Every change also keeps the zooms for a reload of the page. */
function changed() { if (documentId) writeReloadModuleZooms(documentId); notify() }
function notify() { for (const listener of listeners) listener() }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }

export function registerModuleZoom(id: ModuleId, entry: ModuleZoomEntry) {
  entries.set(id, entry); changed()
  return () => { if (entries.get(id) === entry) { entries.delete(id); notify() } }
}
export function setModuleZoomDocument(id: string | null) { documentId = id; changed() }
export function changeModuleZoom(id: ModuleId, scale: number) {
  const entry = entries.get(id)
  if (entry) { entry.change(scale); return }
  if (!documentId || !Number.isFinite(scale)) return
  const key = documentId + '.' + id
  writeNavigation(key, { ...readNavigation(key), scale: Math.min(VIEWPORT_ZOOM_MAX, Math.max(VIEWPORT_ZOOM_MIN, scale)) })
  changed()
}
/** null: no UIBoard open, so there is no zoom to show. */
export function useModuleZoomScale(id: ModuleId): number | null {
  return useSyncExternalStore(subscribe, () => entries.get(id)?.scale ?? (documentId ? readNavigation(documentId + '.' + id).scale : null))
}
