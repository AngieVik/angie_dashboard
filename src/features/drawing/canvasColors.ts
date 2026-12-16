import type { CSSProperties } from 'react'
import { tokenColor } from '@/styles/tokenColors'
import { CANVAS_COLOR_KEYS, type CanvasColors } from '../settings/drawingPreferences'

/** The theme token of each canvas colour (Configuración › Pizarra / Plano operativo). */
export const CANVAS_TOKENS = { selection: '--color-canvas-selected', node: '--color-canvas-node', outline: '--color-canvas-node-outline', handle: '--color-canvas-handle', guide: '--color-canvas-guide' } as const

/** The canvas colours chosen in Configuración as CSS variables for a module (only those that differ from the theme). */
export function canvasColorVars(colors: CanvasColors): CSSProperties {
  const vars: Record<string, string> = {}
  for (const key of CANVAS_COLOR_KEYS) {
    const { color, opacity } = colors[key]
    if (color === null && opacity === 100) continue
    const hex = color ?? tokenColor(CANVAS_TOKENS[key]), n = parseInt(hex.slice(1), 16)
    vars[CANVAS_TOKENS[key]] = `rgba(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255}, ${opacity / 100})`
  }
  return vars as CSSProperties
}
