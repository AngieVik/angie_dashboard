import type { AssetId, MapGpxReference } from '../../domain/document/types'
import type { GpxInfo } from './gpxInfo'

export interface GpxPoint { latitude: number; longitude: number; name?: string; elevation?: number; time?: string }
/** Lo que se ve de un waypoint: su icono (`waypointIcon`) y su descripción. */
export interface GpxWaypointView extends GpxPoint { icon?: AssetId; text?: string }
export interface GpxData {
  lines: GpxPoint[][]
  waypoints: GpxWaypointView[]
  pointCount: number
  // Visual bounds may extend beyond ±180°. Original points remain normalized.
  bounds?: [[number, number], [number, number]]
  displayLongitudes?: Float64Array<ArrayBuffer>
  /** Nombre, descripción, tipo y origen del archivo (no geometría). */
  info?: GpxInfo
}
export const PK_INTERVALS = [0.1, 0.5, 1, 5, 10] as const
export interface LoadedGpx extends MapGpxReference {
  data: GpxData
}
