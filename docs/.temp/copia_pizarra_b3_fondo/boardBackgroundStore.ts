import { useSyncExternalStore } from 'react'

// Background colour of the open Pizarra, shown and changed from Configuración. It belongs to the UIBoard, so it applies at once.
export interface BoardBackgroundEntry { color: string; change: (color: string) => void }
let entry: BoardBackgroundEntry | undefined
const listeners = new Set<() => void>()
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }

export function registerBoardBackground(next: BoardBackgroundEntry) {
  entry = next; listeners.forEach(listener => listener())
  return () => { if (entry === next) { entry = undefined; listeners.forEach(listener => listener()) } }
}
export function useBoardBackground(): BoardBackgroundEntry | undefined {
  return useSyncExternalStore(subscribe, () => entry)
}
