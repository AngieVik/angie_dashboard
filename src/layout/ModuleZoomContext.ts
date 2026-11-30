import { createContext, useContext } from 'react'
import type { RefObject } from 'react'
import type { Size } from './layoutTypes'
import type { ModuleGesture } from './ViewportContext'
export const ModuleZoomContext = createContext<{ scale: number; changeScale?: (value: number) => void; navigationKey?: string; fitContentRef?: RefObject<(() => Size) | null>; beginGestureRef?: RefObject<(() => ModuleGesture | null) | null>
  /** One-line area in the bottom control bar, for status a module shows there (map attribution). */
  statusSlot?: HTMLElement | null }>({ scale: 1 })
export function useModuleZoom() { return useContext(ModuleZoomContext) }
