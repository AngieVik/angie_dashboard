import { createContext, useContext } from 'react'
import type { RefObject } from 'react'
import type { Position } from '../domain/document/types'

/** Two-finger gesture inside a module: pinch ratio since it began, translation in screen px and the point between the fingers
 *  when it began (client px), which stays under them. */
export type ModuleGesture = (ratio: number, translation: Position, start: Position) => void

export interface ModuleNavigation {
  element: HTMLElement
  beginGesture?: () => ModuleGesture | null
}

export const ViewportContext = createContext<{ blocked: boolean; blockedRef: RefObject<boolean>; moduleNavigationsRef?: RefObject<Map<HTMLElement, ModuleNavigation>> }>({ blocked: false, blockedRef: { current: false } })
export function useViewportInteraction() { return useContext(ViewportContext) }
