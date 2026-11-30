import * as L from 'leaflet'
import type { MapOverlay } from '@/domain/document/types'
import { PNOA_INFORMATION } from './mapBackgrounds'
import { UtmGrid } from './utmGrid'
import { PointsLayer } from './mapPoints'

const IGN = 'CC BY 4.0 <a href="https://www.scne.es/" target="_blank" rel="noopener noreferrer">SCNE</a>'
const MITECO = '<a href="https://www.miteco.gob.es/" target="_blank" rel="noopener noreferrer">MITECO</a>'
const TRAILS = '<a href="https://waymarkedtrails.org/" target="_blank" rel="noopener noreferrer">Waymarked Trails</a> · &copy; OpenStreetMap (CC BY-SA)'
const theme = (id: string, name: string, url: string, layer: string | undefined, attribution: string, minZoom?: number): MapOverlay =>
  ({ id, name, type: layer ? 'WMS' : 'XYZ', url, layer, attribution, minZoom, active: false, opacity: 100 })

// Transparent themes drawn above the map stack. The catalogue lives here; documents only keep activation and opacity.
export const MAP_OVERLAYS: readonly MapOverlay[] = [
  { id: 'utm-grid', name: 'Cuadrícula UTM', type: 'GRID', url: '', active: false, opacity: 100 },
  theme('ign-toponimia', 'Callejero y referencias', PNOA_INFORMATION.url, undefined, PNOA_INFORMATION.attribution),
  theme('roads', 'Carreteras', 'https://servicios.idee.es/wms-inspire/transportes', 'TN.RoadTransportNetwork.RoadLink', IGN),
  theme('rail', 'Ferrocarril', 'https://servicios.idee.es/wms-inspire/transportes', 'TN.RailTransportNetwork.RailwayLink', IGN),
  theme('hiking', 'Senderos señalizados', 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', undefined, TRAILS),
  theme('mtb', 'Rutas BTT', 'https://tile.waymarkedtrails.org/mtb/{z}/{x}/{y}.png', undefined, TRAILS),
  theme('drove-roads', 'Vías pecuarias', 'https://iepnb.gob.es/geoserver/vias_pecuarias/rgvp_2024/wms', 'rgvp_2024', MITECO),
  theme('water', 'Ríos y embalses', 'https://servicios.idee.es/wms-inspire/hidrografia', 'HY.Network,HY.PhysicalWaters.Waterbodies', IGN, 6),
  theme('contours', 'Curvas de nivel', 'https://servicios.idee.es/wms-inspire/mdt', 'EL.ContourLine', IGN, 12),
  theme('ign-limites', 'Límites administrativos', 'https://www.ign.es/wms-inspire/unidades-administrativas', 'AU.AdministrativeBoundary', IGN),
  theme('public-forests', 'Montes públicos', 'https://iepnb.gob.es/geoserver/propiedad_montes/wms', 'propiedad_montes_2025', MITECO),
  // Flood layer name still to be confirmed against the service's capabilities.
  theme('flood-100', 'Inundabilidad T100', 'https://gis.miteco.gob.es/geoserver/agua/Zi_laminas_q100/wms', 'Zi_laminas_q100', MITECO),
  theme('protected', 'Espacios naturales protegidos', 'https://iepnb.gob.es/geoserver/ENP/enp/wms', 'enp', MITECO),
  theme('natura', 'Red Natura 2000', 'https://iepnb.gob.es/geoserver/RN2000/rn2000/wms', 'rn2000', MITECO),
  // Points of interest: downloaded whole once, drawn only inside the view (see mapPoints.ts).
  { id: 'aed', name: 'DEA', type: 'POINTS', url: '', minZoom: 11, active: false, opacity: 100,
    attribution: '<a href="https://openaedmap.org/" target="_blank" rel="noopener noreferrer">OpenAEDMap</a> · &copy; OpenStreetMap (ODbL)' },
  { id: 'hospitals', name: 'Hospitales', type: 'POINTS', url: '', minZoom: 7, active: false, opacity: 100,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> (ODbL) · Overpass' },
]

export function mapThemes(saved: readonly MapOverlay[] | undefined): MapOverlay[] {
  return MAP_OVERLAYS.map(theme => {
    const state = saved?.find(item => item.id === theme.id)
    return state ? { ...theme, active: state.active, opacity: state.opacity } : theme
  })
}

function tileTemplate(source: MapOverlay) {
  if (source.type === 'XYZ') return source.url
  if (/\{Tile(?:Matrix|Col|Row)\}/i.test(source.url)) {
    return source.url.replace(/\{TileMatrixSet\}/gi, encodeURIComponent(source.matrix ?? 'GoogleMapsCompatible'))
      .replace(/\{TileMatrix\}/gi, '{z}').replace(/\{TileCol\}/gi, '{x}').replace(/\{TileRow\}/gi, '{y}')
      .replace(/\{Style\}/gi, encodeURIComponent(source.style || 'default')).replace(/\{Layer\}/gi, encodeURIComponent(source.layer ?? ''))
  }
  const url = new URL(source.url)
  const params = { SERVICE: 'WMTS', REQUEST: 'GetTile', VERSION: '1.0.0', LAYER: source.layer ?? '', STYLE: source.style || 'default',
    FORMAT: source.format || 'image/png', TILEMATRIXSET: source.matrix || 'GoogleMapsCompatible', TILEMATRIX: '{z}', TILECOL: '{x}', TILEROW: '{y}' }
  for (const key of [...url.searchParams.keys()]) if (Object.hasOwn(params, key.toUpperCase())) url.searchParams.delete(key)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url.href.replace(/%7B([xyz])%7D/gi, '{$1}')
}

export function overlayLayer(map: L.Map, source: MapOverlay): L.Layer & { setOpacity(opacity: number): unknown } {
  if (source.type === 'GRID') return new UtmGrid()
  if (source.type === 'POINTS') {
    const name = 'map-points'
    const points = map.getPane(name) ?? map.createPane(name)
    points.style.zIndex = '370'
    points.style.pointerEvents = 'none'
    const layer = new PointsLayer(source.id, source.minZoom ?? 0, name)
    layer.options.attribution = source.attribution
    return layer
  }
  const paneName = 'cartographic-overlays'
  const pane = map.getPane(paneName) ?? map.createPane(paneName)
  pane.style.zIndex = '350'
  pane.style.pointerEvents = 'none'
  const options = { pane: paneName, opacity: source.opacity / 100, maxZoom: 19, minZoom: source.minZoom, attribution: source.attribution }
  if (source.type !== 'WMS') return L.tileLayer(tileTemplate(source), options)
  const endpoint = new URL(source.url)
  for (const key of [...endpoint.searchParams.keys()]) {
    if (/^(request|version|layers?|styles?|service|crs|srs|bbox|width|height|format|transparent)$/i.test(key)) endpoint.searchParams.delete(key)
  }
  return L.tileLayer.wms(endpoint.href, { ...options, crs: L.CRS.EPSG3857, layers: source.layer, styles: source.style || '',
    transparent: true, format: source.format || 'image/png', version: source.version ?? '1.3.0' })
}
