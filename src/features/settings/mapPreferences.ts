import { field, hex, isObject, whole, type CanvasColor } from './drawingPreferences'

/** Controles que flotan sobre el mapa, en Mapa y Plano: siempre a la vista, solo al usarlos o nunca. */
export type MapControlShown = 'always' | 'use' | 'never'
/** Fondo de un control; `color: null` es el del tema. Opacidad en tanto por ciento. */
export type MapControlSurface = CanvasColor
/** Control que flota sobre el mapa: fondo y color de su letra e iconos (`null`, el del tema). */
export type MapControlLook = MapControlSurface & { text: string | null }
export interface MapPreferences {
  /** Autocentrado en la ubicación: con cada posición nueva (`each`) o cada `seconds` segundos (`interval`). */
  follow: { on: boolean; mode: 'each' | 'interval'; seconds: number }
  /** Círculo del margen de error de la ubicación y su dato. */
  accuracy: MapControlSurface & { visible: boolean }
  zoomLevel: MapControlLook & { shown: MapControlShown }
  /** Botones + y −. */
  zoomButtons: MapControlLook & { visible: boolean }
  /** `size`: ancho máximo de la escala, en px. */
  scale: MapControlLook & { shown: MapControlShown; size: number }
  search: MapControlLook & { collapsed: boolean }
}
export const FOLLOW_SECONDS_MIN = 1, FOLLOW_SECONDS_MAX = 3600
export const SCALE_SIZE_MIN = 60, SCALE_SIZE_MAX = 300
/** Opacidad del fondo de los controles en el tema (`--surface-map-control`). */
const CONTROL_LOOK: MapControlLook = { color: null, opacity: 85, text: null }

export function defaultMapPreferences(): MapPreferences {
  return { follow: { on: false, mode: 'each', seconds: 10 }, accuracy: { visible: true, color: null, opacity: 25 },
    zoomLevel: { shown: 'always', ...CONTROL_LOOK }, zoomButtons: { visible: true, ...CONTROL_LOOK }, scale: { shown: 'always', size: 100, ...CONTROL_LOOK }, search: { collapsed: false, ...CONTROL_LOOK } }
}

const bool = (value: unknown): value is boolean => typeof value === 'boolean'
const shown = (value: unknown): value is MapControlShown => value === 'always' || value === 'use' || value === 'never'
const mode = (value: unknown): value is MapPreferences['follow']['mode'] => value === 'each' || value === 'interval'
const between = (min: number, max: number) => (value: unknown): value is number => whole(value, min, max)

/** Lo que falta (ajustes anteriores) toma su valor inicial; un valor no válido invalida la configuración, como en el resto. */
export function validateMapPreferences(value: unknown): MapPreferences {
  const invalid = () => new Error('La configuración del Mapa no es válida.')
  if (!isObject(value)) throw invalid()
  const base = defaultMapPreferences()
  const part = (key: keyof MapPreferences) => { const item = value[key]; if (item !== undefined && !isObject(item)) throw invalid(); return item ?? {} }
  const read = <T>(source: Record<string, unknown>, key: string, fallback: T, valid: (value: unknown) => value is T): T => {
    const result = field(source, key, fallback, valid)
    if (result === undefined) throw invalid()
    return result
  }
  const surface = (source: Record<string, unknown>, fallback: MapControlSurface): MapControlSurface =>
    ({ color: read(source, 'color', fallback.color, hex)?.toUpperCase() ?? null, opacity: read(source, 'opacity', fallback.opacity, between(0, 100)) })
  const look = (source: Record<string, unknown>, fallback: MapControlLook): MapControlLook =>
    ({ ...surface(source, fallback), text: read(source, 'text', fallback.text, hex)?.toUpperCase() ?? null })
  const follow = part('follow'), accuracy = part('accuracy'), zoomLevel = part('zoomLevel'), zoomButtons = part('zoomButtons'), scale = part('scale'), search = part('search')
  return {
    follow: { on: read(follow, 'on', base.follow.on, bool), mode: read(follow, 'mode', base.follow.mode, mode), seconds: read(follow, 'seconds', base.follow.seconds, between(FOLLOW_SECONDS_MIN, FOLLOW_SECONDS_MAX)) },
    accuracy: { visible: read(accuracy, 'visible', base.accuracy.visible, bool), ...surface(accuracy, base.accuracy) },
    zoomLevel: { shown: read(zoomLevel, 'shown', base.zoomLevel.shown, shown), ...look(zoomLevel, base.zoomLevel) },
    zoomButtons: { visible: read(zoomButtons, 'visible', base.zoomButtons.visible, bool), ...look(zoomButtons, base.zoomButtons) },
    scale: { shown: read(scale, 'shown', base.scale.shown, shown), size: read(scale, 'size', base.scale.size, between(SCALE_SIZE_MIN, SCALE_SIZE_MAX)), ...look(scale, base.scale) },
    search: { collapsed: read(search, 'collapsed', base.search.collapsed, bool), ...look(search, base.search) },
  }
}
