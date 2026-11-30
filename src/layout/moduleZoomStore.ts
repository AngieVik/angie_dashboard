import { useSyncExternalStore } from 'react'
import type { ModuleId } from './layoutTypes'

// Live window zoom of each open module, shown and changed from Configuración.
export interface ModuleZoomEntry { scale: number; change: (scale: number) => void }
const entries = new Map<ModuleId, ModuleZoomEntry>()
const listeners = new Set<() => void>()
function notify() { for (const listener of listeners) listener() }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }

export function registerModuleZoom(id: ModuleId, entry: ModuleZoomEntry) {
  entries.set(id, entry); notify()
  return () => { if (entries.get(id) === entry) { entries.delete(id); notify() } }
}
export function useModuleZoomEntry(id: ModuleId): ModuleZoomEntry | undefined {
  return useSyncExternalStore(subscribe, () => entries.get(id))
}
