import type { MapBackground } from './mapBackgrounds'

// Base, overlay and underlay maps stack in that order. One level (0–200) fades them in from the bottom:
// 0 shows only the underlay, 100 the base at full opacity, 200 the overlay at full opacity too.
export interface MapStack { background: MapBackground; overlayMap: MapBackground | null; underlayMap: MapBackground | null; mapLevel: number }
export const MAP_LEVEL_MAX = 200
/** Base and overlay opacities (0–1) for a stack level. */
export function stackOpacities({ mapLevel, underlayMap }: Pick<MapStack, 'mapLevel' | 'underlayMap'>) {
  return { base: underlayMap ? Math.min(mapLevel, 100) / 100 : 1, overlay: Math.max(mapLevel - 100, 0) / 100 }
}
interface MapView extends MapStack { latitude: number; longitude: number; zoom: number }
export const MAX_MAP_LATITUDE = 85.05112878

const views = new Map<string, MapView>()
export function resetMapViews() { views.clear() }

export function readMapView(key: string): MapView {
  const view = views.get(key)
  if (view) return view
  return { latitude: 40, longitude: -3, zoom: 6, background: 'osm', overlayMap: null, underlayMap: null, mapLevel: 150 }
}

export function writeMapView(key: string, view: Partial<MapView>) {
  views.set(key, { ...readMapView(key), ...view })
}
