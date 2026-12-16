import { useSyncExternalStore } from 'react'
import type { Guide } from './figureData'

/** Datos geométricos (Angie, 15-12): the soft lines of the figure's data that the canvas shows now (the row under the pointer,
 * the one touched, or all of them with the eye). A store of its own, like the draft, so only the canvas redraws. */
export function createGuideStore() {
  let value: Guide[] = [], key = '[]'
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: Guide[]) { const text = JSON.stringify(next); if (text === key) return; key = text; value = next; listeners.forEach(listener => listener()) },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
}
export type GuideStore = ReturnType<typeof createGuideStore>
const none: GuideStore = { get: () => [], set: () => {}, subscribe: () => () => {} }
export function useGuides(store?: GuideStore) {
  const source = store ?? none
  return useSyncExternalStore(source.subscribe, source.get)
}
