import type { GpxDocument } from './gpxDocument'

/**
 * De dónde salen las altitudes de «Corregir altitudes» (30-12): MDT05 del IGN en España y SRTM de openrouteservice fuera. Se marca
 * en las <extensions> del GPX, para que el mapa muestre su crédito también al volver a abrirlo.
 */
export type ElevationOrigin = 'mdt05' | 'srtm'
const ORIGINS: readonly ElevationOrigin[] = ['mdt05', 'srtm']
const ELEVATION_NAMESPACE = 'urn:angie-dashboard:gpx:elevation:1'
const mark = (origin: ElevationOrigin) => `<elevation xmlns="${ELEVATION_NAMESPACE}" source="${origin}"/>`
const MARKS = new RegExp(`<elevation\\b[^>]*"${ELEVATION_NAMESPACE}"[^>]*(?:/>|>\\s*</elevation>)`, 'g')

export const elevationOrigins = (document: GpxDocument): ElevationOrigin[] => {
  const marks = (document.extra ?? []).flatMap(fragment => fragment.match(MARKS) ?? [])
  return ORIGINS.filter(origin => marks.some(found => found.includes(`source="${origin}"`)))
}
export const mergeOrigins = (...lists: (readonly ElevationOrigin[] | undefined)[]) => ORIGINS.filter(origin => lists.some(list => list?.includes(origin)))
/** Campo opcional: sin orígenes, no se añade. */
export const originsField = (elevations: readonly ElevationOrigin[]) => elevations.length ? { elevations } : {}

/** El documento con estas marcas y ninguna otra de la app; las demás extensiones no cambian. */
export function markElevations(document: GpxDocument, origins: readonly ElevationOrigin[]): GpxDocument {
  if (elevationOrigins(document).join() === mergeOrigins(origins).join()) return document
  const others = (document.extra ?? []).map(fragment => fragment.replace(MARKS, '')).filter(fragment => fragment.trim())
  return { ...document, extra: [...others, ...origins.map(mark)] }
}
