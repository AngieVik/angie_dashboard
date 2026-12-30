import type { CSSProperties } from 'react'
import { tokenColor } from '@/styles/tokenColors'
import { translucent } from '../drawing/canvasColors'
import { defaultMapPreferences, type MapPreferences } from '../settings/mapPreferences'

const SURFACES = { zoomLevel: '--surface-map-zoom-level', zoomButtons: '--surface-map-zoom-buttons', scale: '--surface-map-scale', search: '--surface-map-search' } as const
const TEXTS = { zoomLevel: '--color-map-zoom-level-text', zoomButtons: '--color-map-zoom-buttons-text', scale: '--color-map-scale-text', search: '--color-map-search-text' } as const

/** Colores y medidas de los controles del mapa elegidos en Configuración, como variables CSS (solo lo que cambia del tema). */
export function mapControlVars(map: MapPreferences): CSSProperties {
  const base = defaultMapPreferences(), vars: Record<string, string | number> = { '--map-scale-text': Math.max(1, Math.min(2, map.scale.size / base.scale.size)) }
  for (const key of ['zoomLevel', 'zoomButtons', 'scale', 'search'] as const) {
    const { color, opacity, text } = map[key]
    if (color !== null || opacity !== base[key].opacity) vars[SURFACES[key]] = translucent(color ?? tokenColor('--color-module'), opacity)
    if (text !== null) vars[TEXTS[key]] = text
  }
  if (map.accuracy.color) vars['--color-map-accuracy'] = map.accuracy.color
  vars['--map-accuracy-opacity'] = map.accuracy.opacity / 100
  return vars as CSSProperties
}
