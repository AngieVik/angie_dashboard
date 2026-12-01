import mtn25Image from './legends/mtn25.png?no-inline'
import ignOrthoImage from './legends/ignbase_orto.png?no-inline'
import osmMainRoadsImage from './legends/mainroad15.svg?inline'
import osmIntermittentWaterImage from './legends/intermittent_water.svg?inline'
import osmSummitImage from './legends/summit.svg?inline'

export interface LegendRow {
  symbol: string
  meaning: string
  sample: 'relief' | 'hypsometry' | 'river' | 'water' | 'settlement' | 'motorway' | 'road' | 'track' | 'railway' | 'boundary' | 'protected' | 'vegetation' | 'building'
}
interface TopographicLegend {
  maxZoom: number
  title: string
  reference: string
  image?: string
  rows?: LegendRow[]
}

const IGN_DOCUMENTS = 'https://www.ign.es/web/resources/docs/IGNCnig/'
const GENERAL_MAPS = 'https://centrodedescargas.cnig.es/CentroDescargas/buscadorCatalogo.do?codFamilia=Mapas'
const OVERVIEW_ROWS: LegendRow[] = [
  { symbol: 'Relieve', meaning: 'Tintas de altitud y sombreado', sample: 'hypsometry' },
  { symbol: 'Poblaciones', meaning: 'Nombres y signos de ciudades y localidades', sample: 'settlement' },
  { symbol: 'Vías principales', meaning: 'Autopistas y autovías', sample: 'motorway' },
  { symbol: 'Carreteras', meaning: 'Red de comunicación por carretera', sample: 'road' },
  { symbol: 'Ferrocarriles', meaning: 'Red ferroviaria', sample: 'railway' },
  { symbol: 'Ríos', meaning: 'Cursos de agua', sample: 'river' },
  { symbol: 'Lagos y embalses', meaning: 'Superficies de agua', sample: 'water' },
  { symbol: 'Límites administrativos', meaning: 'Delimitaciones territoriales', sample: 'boundary' },
]
const TOPOGRAPHIC_ROWS: LegendRow[] = [
  { symbol: 'Autopistas y autovías', meaning: 'Vías principales', sample: 'motorway' },
  { symbol: 'Carreteras', meaning: 'Vías de comunicación', sample: 'road' },
  { symbol: 'Pistas y caminos', meaning: 'Vías de menor entidad', sample: 'track' },
  { symbol: 'Ferrocarriles', meaning: 'Vías ferroviarias', sample: 'railway' },
  { symbol: 'Ríos y arroyos', meaning: 'Cursos de agua', sample: 'river' },
  { symbol: 'Lagos y embalses', meaning: 'Superficies de agua', sample: 'water' },
  { symbol: 'Curvas de nivel y cotas', meaning: 'Altitud y forma del terreno', sample: 'relief' },
  { symbol: 'Edificaciones', meaning: 'Construcciones y recintos', sample: 'building' },
  { symbol: 'Vegetación', meaning: 'Coberturas y usos del suelo', sample: 'vegetation' },
  { symbol: 'Límites administrativos', meaning: 'Delimitaciones territoriales', sample: 'boundary' },
  { symbol: 'Espacios protegidos', meaning: 'Parques y áreas de protección', sample: 'protected' },
]

// These SVG samples are schematic reading aids, not official legend graphics.
// Source series: CBG - MTN50.pdf, CBG - MP200.pdf and CBG - Mapa500.pdf
// in IGN_DOCUMENTS. Keep them distinct from the original MTN25/IGNBaseOrto images.

// IGN capabilities consulted on 2026-10-14:
// https://www.ign.es/wmts/mapa-raster?SERVICE=WMTS&REQUEST=GetCapabilities
// Its abstract gives the transitions at 952, 224, 112, 60.20, 14.28, 5.04
// and 1.4 m/px. GoogleMapsCompatible resolution is 156543.033928 / 2**z
// (ScaleDenominator * 0.00028), yielding these integer tile-zoom ranges.
// These are source-series ranges in Spain, not a ground-scale calculation
// using latitude or the dashboard/module zoom. MTN25 is not universal.
// IGN metadata spaignMTNAR also explicitly places Alta Resolución at z >= 17.
const TOPOGRAPHIC_LEGENDS: TopographicLegend[] = [
  { maxZoom: 7, title: 'Atlas Nacional · 1:11.000.000', reference: GENERAL_MAPS, rows: OVERVIEW_ROWS },
  { maxZoom: 9, title: 'Mapa de España · 1:3.000.000', reference: GENERAL_MAPS, rows: OVERVIEW_ROWS },
  { maxZoom: 10, title: 'Mapa de España · 1:1.250.000', reference: IGN_DOCUMENTS + 'CBG%20-%20Mapasgenerales.pdf', rows: OVERVIEW_ROWS },
  { maxZoom: 11, title: 'Mapa de España · 1:500.000', reference: IGN_DOCUMENTS + 'CBG%20-%20Mapa500.pdf', rows: OVERVIEW_ROWS },
  { maxZoom: 13, title: 'Mapa Provincial · 1:200.000', reference: IGN_DOCUMENTS + 'CBG%20-%20MP200.pdf', rows: OVERVIEW_ROWS },
  { maxZoom: 14, title: 'MTN50 · 1:50.000', reference: IGN_DOCUMENTS + 'CBG%20-%20MTN50.pdf#page=3', rows: TOPOGRAPHIC_ROWS },
  { maxZoom: 16, title: 'MTN25 · 1:25.000', reference: 'https://www.ign.es/web/ign/portal/catalogo-de-simbolos-cartograficos-mtn25',
    image: mtn25Image },
  { maxZoom: 19, title: 'Mapa Topográfico Nacional · Alta resolución',
    reference: 'https://www.idee.es/csw-inspire-idee/srv/spa/csw?SERVICE=CSW&VERSION=2.0.2&REQUEST=GetRecordById&outputSchema=http://www.isotc211.org/2005/gmd&ElementSetName=full&ID=spaignMTNAR', rows: TOPOGRAPHIC_ROWS },
]

export function getTopographicLegend(zoom: number): TopographicLegend {
  return TOPOGRAPHIC_LEGENDS.find(legend => Math.round(zoom) <= legend.maxZoom) ?? TOPOGRAPHIC_LEGENDS[TOPOGRAPHIC_LEGENDS.length - 1]!
}

export const IGN_ORTHO_LEGEND = 'https://www.ign.es/wms-inspire/ign-base/leyendas/ignbase_orto.png'
export const IGN_ORTHO_LEGEND_IMAGE = ignOrthoImage
export const MTN25_LEGEND_REFERENCE = 'https://www.ign.es/wms-inspire/mapa-raster/leyendas/mtn25.png'
export const OSM_LEGEND_REFERENCE = 'https://wiki.openstreetmap.org/wiki/OpenStreetMap_Carto/Key'

export interface OsmLegendEntry {
  name: string
  fill?: string
  stroke?: string
  dash?: string
  image?: string
  line?: boolean
  /** Line samples: width of the line and of its casing (drawn with `fill`). */
  width?: number
  casing?: number
  /** Point of interest drawn as a small text badge, like the map icon. */
  badge?: string
}

// Selection of the provider's original mapnik legend, using detail-level
// samples (z15–16). Colours/dashes and image filenames come from:
// https://github.com/openstreetmap/openstreetmap-website/blob/master/config/legend.yml
// Original image assets: app/assets/images/legend/mapnik in that repository.
// Images in ./legends are unmodified local copies of those provider originals
// and the IGN LegendURLs above (retrieved 2026-10-15). Inline imports keep
// them in the map's JS chunk, covered by the existing PWA precache patterns.
export const OSM_LEGEND_ENTRIES: OsmLegendEntry[] = [
  { name: 'Autopista', fill: '#e892a2', stroke: '#dc2a67' },
  { name: 'Carreteras principales', image: osmMainRoadsImage },
  { name: 'Pista', stroke: '#996600', dash: '6 5', line: true },
  { name: 'Camino ecuestre', stroke: 'green', dash: '4 2', line: true },
  { name: 'Vía ciclista', stroke: 'blue', dash: '3 3.5', line: true },
  { name: 'Camino peatonal', stroke: 'salmon', dash: '3 3.5', line: true },
  { name: 'Ferrocarril', fill: '#707070', stroke: 'white', dash: '8', line: true },
  { name: 'Límite administrativo', fill: '#8d618b88' },
  { name: 'Lago o embalse', fill: '#aad3df' },
  { name: 'Agua intermitente', image: osmIntermittentWaterImage },
  { name: 'Bosque', fill: '#add19e' },
  { name: 'Prado o hierba', fill: '#cdebb0' },
  { name: 'Cultivos', fill: '#eef0d5' },
  { name: 'Parque', fill: '#c8facc' },
  { name: 'Zona residencial', fill: '#e0dfdf' },
  { name: 'Zona industrial', fill: '#ebdbe8' },
  { name: 'Edificio', fill: '#c4b6ab', stroke: '#a99a8d' },
  { name: 'Cumbre', image: osmSummitImage },
]


/** Hand-drawn legend of a base map without an official one in the app. Samples are schematic. */
export interface BaseLegend {
  title: string
  note: string
  entries: OsmLegendEntry[]
  reference?: string
  /** Samples drawn with inverted colours, like the map itself. */
  invert?: boolean
}

const GRAY_ENTRIES: OsmLegendEntry[] = [
  { name: 'Autopista o autovía', fill: '#4d4d4d', stroke: '#bdbdbd', line: true },
  { name: 'Carretera', stroke: '#808080', line: true },
  { name: 'Calle', stroke: '#b3b3b3', line: true },
  { name: 'Ferrocarril', stroke: '#7a7a7a', dash: '6 3', line: true },
  { name: 'Zona urbana', fill: '#e6e6e6', stroke: '#cccccc' },
  { name: 'Agua', fill: '#c9d3dc', stroke: '#a9b6c2' },
]
const RELIEF_ENTRIES: OsmLegendEntry[] = [
  { name: 'Ladera iluminada (luz del noroeste)', fill: '#e8e8e8' },
  { name: 'Terreno llano', fill: '#b4b4b4' },
  { name: 'Ladera en sombra', fill: '#6e6e6e' },
]

// Colours written by hand from each service's usual style (see docs leyendas-mapas.md); check them against the map.
export const BASE_LEGENDS = {
  gray: { title: 'IGN Base en grises', reference: 'https://www.ign.es/', entries: GRAY_ENTRIES,
    note: 'Muestra aproximada. Los nombres de poblaciones, calles y lugares van en gris oscuro.' },
  night: { title: 'IGN Base en grises · colores invertidos', reference: 'https://www.ign.es/', entries: GRAY_ENTRIES, invert: true,
    note: 'Es el callejero gris con los colores invertidos por la app: fondo oscuro, vías y textos claros.' },
  black: { title: 'Fondo negro', entries: [],
    note: 'Fondo liso sin datos, para ver solo los Overlays, los dibujos y los GPX.' },
  relief: { title: 'Relieve sombreado · MDT', reference: 'https://www.idee.es/', entries: RELIEF_ENTRIES,
    note: 'Solo indica la forma del terreno; no lleva colores de altitud.' },
  lidar: { title: 'Mapa LiDAR · PNOA', reference: 'https://www.idee.es/', entries: RELIEF_ENTRIES,
    note: 'Sombreado muy detallado del vuelo LiDAR: se distinguen taludes, caminos, cauces y bancales. Muestra aproximada.' },
  topo: { title: 'OpenTopoMap', reference: 'https://opentopomap.org/about', entries: [
    { name: 'Autopista o carretera principal', fill: '#8a3b1d', stroke: '#e8743b', line: true },
    { name: 'Carretera secundaria o local', fill: '#7a6a3a', stroke: '#f7e27a', line: true },
    { name: 'Pista', stroke: '#8b5a2b', dash: '6 4', line: true },
    { name: 'Sendero o camino', stroke: '#222222', dash: '3 3', line: true },
    { name: 'Ferrocarril', fill: '#222222', stroke: '#ffffff', dash: '6', line: true },
    { name: 'Curva de nivel (cada 20 m)', stroke: '#b08a5a', line: true },
    { name: 'Bosque', fill: '#b5d29a' },
    { name: 'Agua', fill: '#a9d3f0', stroke: '#3c8dd0' },
    { name: 'Zona urbana', fill: '#e8d6d6' },
  ], note: 'Muestra aproximada. Relieve sombreado de fondo; las cumbres llevan un triángulo negro con su cota.' },
} satisfies Record<string, BaseLegend>


/** What a map or theme is, shown in its info window (book icon): a short description and one line of facts. */
export interface LayerInfo {
  description: string
  source?: string
  /** How it is served: Teselas, WMTS, WMS, Puntos. */
  kind?: string
  /** Theme only: from which zoom it appears, when the catalogue does not say. */
  minZoom?: number
  entries?: OsmLegendEntry[]
  image?: string
  note?: string
  reference?: string
}

export const MAP_INFO = {
  osm: { description: 'Calles, caminos, edificios y servicios.', source: 'OpenStreetMap', kind: 'Teselas', reference: 'https://www.openstreetmap.org/' },
  pnoa: { description: 'Ortofoto del vuelo más reciente de cada zona.', source: 'IGN · PNOA', kind: 'Teselas', reference: 'https://pnoa.ign.es/' },
  ign: { description: 'Mapa topográfico nacional; la serie cambia con el zoom.', source: 'IGN', kind: 'Teselas', reference: 'https://www.ign.es/' },
  gray: { description: 'Callejero en grises.', source: 'IGN · IGN Base', kind: 'WMTS', reference: 'https://www.ign.es/' },
  night: { description: 'Callejero en grises con colores invertidos.', source: 'IGN · IGN Base', kind: 'WMTS', reference: 'https://www.ign.es/' },
  black: { description: 'Fondo liso sin datos.' },
  relief: { description: 'Sombreado del terreno.', source: 'IGN · MDT', kind: 'WMTS', reference: 'https://www.idee.es/' },
  lidar: { description: 'Sombreado del terreno del vuelo LiDAR.', source: 'IGN · PNOA LiDAR', kind: 'WMS', reference: 'https://pnoa.ign.es/' },
  topo: { description: 'Topográfico con curvas de nivel.', source: 'OpenTopoMap · OSM', kind: 'Teselas', reference: 'https://opentopomap.org/about' },
} satisfies Record<string, LayerInfo>

const IDEE_HOME = 'https://www.idee.es/'
const MITECO_PAGES = 'https://www.miteco.gob.es/es/biodiversidad/temas/'
const trailLevels = (kind: string): OsmLegendEntry[] => [
  { name: kind + ' internacional (p. ej. E)', stroke: '#d40000', width: 3, line: true },
  { name: kind + ' nacional (p. ej. GR)', stroke: '#0050d4', width: 3, line: true },
  { name: kind + ' regional (p. ej. PR)', stroke: '#e08a00', width: 3, line: true },
  { name: kind + ' local (p. ej. SL)', stroke: '#9a00c8', width: 3, line: true },
]

// Samples are hand-drawn from each service's usual style, except the UTM grid, IGN Base Orto and the points (see docs leyendas-temas.md).
export const THEME_INFO: Record<string, LayerInfo> = {
  'utm-grid': { description: 'Cuadrícula UTM del huso del centro del mapa.', source: 'Core', minZoom: 6,
    entries: [{ name: 'Línea de la cuadrícula', fill: '#000000', casing: 1.5, stroke: '#ffffff', width: 1, dash: '6 6', line: true }] },
  'ign-toponimia': { description: 'Nombres de calles y poblaciones, vías y límites.', source: 'IGN · IGN Base Orto', kind: 'Teselas',
    image: IGN_ORTHO_LEGEND_IMAGE, reference: IGN_ORTHO_LEGEND },
  roads: { description: 'Tramos de carretera.', source: 'IGN · IDEE', kind: 'WMS',
    entries: [{ name: 'Carretera', stroke: '#000000', width: 2, line: true }], reference: IDEE_HOME },
  rail: { description: 'Tramos de ferrocarril.', source: 'IGN · IDEE', kind: 'WMS',
    entries: [{ name: 'Ferrocarril', stroke: '#000000', width: 2, dash: '6 3', line: true }], reference: IDEE_HOME },
  hiking: { description: 'Rutas de senderismo.', source: 'Waymarked Trails · OSM', kind: 'Teselas',
    entries: trailLevels('Sendero'), reference: 'https://hiking.waymarkedtrails.org/' },
  mtb: { description: 'Rutas de BTT.', source: 'Waymarked Trails · OSM', kind: 'Teselas',
    entries: trailLevels('Ruta'), reference: 'https://mtb.waymarkedtrails.org/' },
  'drove-roads': { description: 'Cañadas, cordeles, veredas y coladas.', source: 'MITECO', kind: 'WMS',
    entries: [{ name: 'Vía pecuaria', stroke: '#a0522d', width: 2.5, line: true }], reference: MITECO_PAGES + 'vias-pecuarias.html' },
  water: { description: 'Ríos, arroyos, lagos y embalses.', source: 'IGN · IDEE', kind: 'WMS', entries: [
    { name: 'Río o arroyo', stroke: '#2b7bd6', width: 2, line: true },
    { name: 'Embalse o lago', fill: '#9cc9f0', stroke: '#2b7bd6' },
  ], reference: IDEE_HOME },
  contours: { description: 'Curvas de nivel.', source: 'IGN · IDEE', kind: 'WMS',
    entries: [{ name: 'Curva de nivel', stroke: '#b8743c', width: 1, line: true }], reference: IDEE_HOME },
  'ign-limites': { description: 'Límites municipales, provinciales y autonómicos.', source: 'IGN', kind: 'WMS', entries: [
    { name: 'Límite autonómico', stroke: '#000000', width: 2.5, dash: '10 3 2 3', line: true },
    { name: 'Límite provincial', stroke: '#000000', width: 2, dash: '8 3', line: true },
    { name: 'Límite municipal', stroke: '#000000', width: 1, dash: '4 3', line: true },
  ], reference: 'https://www.ign.es/' },
  'public-forests': { description: 'Montes de propiedad pública (2025).', source: 'MITECO', kind: 'WMS',
    entries: [{ name: 'Monte público', fill: '#6aa84f80', stroke: '#38761d' }], reference: MITECO_PAGES + 'inventarios-nacionales.html' },
  'flood-100': { description: 'Zonas inundables con periodo de retorno de 100 años.', source: 'MITECO · SNCZI', kind: 'WMS',
    entries: [{ name: 'Zona inundable T100', fill: '#5b9bd580', stroke: '#2e75b6' }],
    reference: 'https://www.miteco.gob.es/es/agua/temas/gestion-de-los-riesgos-de-inundacion/snczi.html' },
  protected: { description: 'Parques, reservas, monumentos naturales y otros espacios protegidos.', source: 'MITECO', kind: 'WMS',
    entries: [{ name: 'Espacio natural protegido', fill: '#93c47d80', stroke: '#38761d' }], reference: MITECO_PAGES + 'espacios-protegidos.html' },
  natura: { description: 'ZEC (hábitats) y ZEPA (aves).', source: 'MITECO', kind: 'WMS', entries: [
    { name: 'ZEC', fill: '#b6d7a880', stroke: '#6aa84f' },
    { name: 'ZEPA', fill: '#f6b26b80', stroke: '#e69138' },
  ], reference: MITECO_PAGES + 'espacios-protegidos/red-natura-2000.html' },
  aed: { description: 'Desfibriladores de acceso público.', source: 'OpenAEDMap · OSM', kind: 'Puntos',
    entries: [{ name: 'Desfibrilador', image: '/assets/pins/elementos/icon_dae.svg' }], reference: 'https://openaedmap.org/' },
  hospitals: { description: 'Hospitales.', source: 'OpenStreetMap', kind: 'Puntos',
    entries: [{ name: 'Hospital', badge: 'H' }], reference: 'https://www.openstreetmap.org/' },
}
