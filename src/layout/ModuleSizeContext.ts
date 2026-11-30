import { createContext, useContext, useLayoutEffect, useRef } from 'react'

export type ContentSizeRequest = 'minimum' | 'items' | { editorOpen: boolean } | { timerHeightDelta: number } | { agendaDelta: { width: number; height: number } }
export const ModuleSizeContext = createContext<(request: ContentSizeRequest) => void>(() => {})

/** Asks the window to follow its natural height when the number of listed items changes. */
export function useItemCountSpace(count: number) {
  const requestSpace = useContext(ModuleSizeContext)
  const previous = useRef(count)
  useLayoutEffect(() => {
    if (previous.current === count) return
    previous.current = count
    requestSpace('items')
  }, [count, requestSpace])
}
