import { credits, SCNE_CREDIT as SCNE, IGN_BASE_ORTO_CREDIT, IGN_CREDIT as IGN, OPENTOPOMAP_CREDIT, OSM_CREDIT, PNOA_CREDIT } from './mapAttributionText'

// IGN WMTS services answer GetTile by key-value pairs in Web Mercator.
const wmts = (service: string, layer: string, format: string, style = 'default') =>
  `${service}?service=WMTS&request=GetTile&version=1.0.0&format=image/${format}&layer=${layer}&style=${style}&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}`

export interface MapSource {
  name: string
  url?: string
  wms?: { layers: string }
  attribution: string
  maxNativeZoom?: number
  /** Night map: the grey IGN map with its colours inverted. */
  invert?: boolean
}

export const MAP_BACKGROUNDS = {
  osm: {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: OSM_CREDIT,
  },
  pnoa: {
    name: 'Foto aérea PNOA',
    url: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg',
    attribution: PNOA_CREDIT,
  },
  ign: {
    name: 'Topográfico IGN',
    url: 'https://tms-mapa-raster.ign.es/1.0.0/mapa-raster/{z}/{x}/{-y}.jpeg',
    attribution: IGN,
  },
  gray: {
    name: 'Callejero gris IGN',
    url: wmts('https://www.ign.es/wmts/ign-base', 'IGNBase-gris', 'jpeg'),
    attribution: IGN,
  },
  night: {
    name: 'Noche IGN',
    url: wmts('https://www.ign.es/wmts/ign-base', 'IGNBase-gris', 'jpeg'),
    attribution: IGN,
    invert: true,
  },
  black: {
    name: 'Negro',
    attribution: '',
  },
  relief: {
    name: 'Relieve sombreado IGN',
    url: wmts('https://servicios.idee.es/wmts/mdt', 'Relieve', 'png', 'Default'),
    attribution: SCNE,
  },
  lidar: {
    name: 'Mapa LiDAR',
    url: 'https://wms-mapa-lidar.idee.es/lidar',
    wms: { layers: 'EL.GridCoverage' },
    attribution: SCNE,
  },
  topo: {
    name: 'OpenTopoMap',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: credits(OSM_CREDIT, OPENTOPOMAP_CREDIT),
    maxNativeZoom: 17,
  },
} as const satisfies Record<string, MapSource>

export const PNOA_INFORMATION = {
  url: 'https://tms-ign-base.idee.es/1.0.0/IGNBaseOrto/{z}/{x}/{-y}.png',
  attribution: IGN_BASE_ORTO_CREDIT,
} as const

export type MapBackground = keyof typeof MAP_BACKGROUNDS
