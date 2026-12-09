import { useSyncExternalStore } from 'react'
import type { DrawingShape } from '@/domain/document/types'

/** The figure being drawn or reshaped right now (null: none), for the measures of Edición in real time.
 *  A store of its own, so only the panel redraws while the pointer moves. */
export function createDraftStore() {
  let value: DrawingShape | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: DrawingShape | null) { if (next === value) return; value = next; listeners.forEach(listener => listener()) },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
}
export type DraftStore = ReturnType<typeof createDraftStore>
const none: DraftStore = { get: () => null, set: () => {}, subscribe: () => () => {} }
export function useDraft(store?: DraftStore) {
  const source = store ?? none
  return useSyncExternalStore(source.subscribe, source.get)
}
