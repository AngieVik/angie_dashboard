import { createContext, useContext, useLayoutEffect, useRef } from 'react'

export type ContentSizeRequest = 'minimum' | 'items' | { editorOpen: boolean } | { timerHeightDelta: number } | { agendaDelta: { width: number; height: number } }
export const ModuleSizeContext = createContext<(request: ContentSizeRequest) => void>(() => {})

/** Asks the window to follow its natural height when the listed content changes (items, expanded card). */
export function useContentSpace(key: string | number) {
  const requestSpace = useContext(ModuleSizeContext)
  const previous = useRef(key)
  useLayoutEffect(() => {
    if (previous.current === key) return
    previous.current = key
    requestSpace('items')
  }, [key, requestSpace])
}
