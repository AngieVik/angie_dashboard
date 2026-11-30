import { createContext, useContext } from 'react'
import type { RefObject } from 'react'
import type { Position } from '../domain/document/types'

/** Two-finger gesture inside a module: pinch ratio since it began and translation in screen px. */
export type ModuleGesture = (ratio: number, translation: Position) => void

export interface ModuleNavigation {
  element: HTMLElement
  beginGesture?: () => ModuleGesture | null
}

export const ViewportContext = createContext<{ blocked: boolean; blockedRef: RefObject<boolean>; moduleNavigationsRef?: RefObject<Map<HTMLElement, ModuleNavigation>> }>({ blocked: false, blockedRef: { current: false } })
export function useViewportInteraction() { return useContext(ViewportContext) }
