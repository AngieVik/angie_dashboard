/** Result rows of the Coordinates module, in their default order. */
export const COORDINATE_ROWS = ['DD', 'DMS', 'DMM', 'UTM', 'UTM ED50', 'MGRS', 'Plus Code', 'Maps', 'OsmAnd', 'Huso UTM', 'Sistema geodésico', 'EPSG', 'Declinación', 'Convergencia', 'MTN50', 'MTN25', 'Municipio', 'Altitud'] as const
export type CoordinateRow = typeof COORDINATE_ROWS[number]
/** Shown name and help (on the name) of each row; the ids above stay the saved keys. */
export const COORDINATE_ROW_INFO: Record<CoordinateRow, { label: string; help: string }> = {
  'DD': { label: 'DD · GD', help: 'Grados decimales' },
  'DMS': { label: 'DMS · GMS', help: 'Grados, minutos y segundos' },
  'DMM': { label: 'DMM · GMD', help: 'Grados y minutos decimales' },
  'UTM': { label: 'UTM', help: 'Coordenadas UTM: huso, X e Y en metros' },
  'UTM ED50': { label: 'UTM ED50', help: 'Coordenadas UTM en el sistema antiguo ED50' },
  'MGRS': { label: 'MGRS', help: 'Referencia de cuadrícula militar (Military Grid Reference System)' },
  'Plus Code': { label: 'Plus Code', help: 'Código de ubicación abierto (Open Location Code)' },
  'Maps': { label: 'Maps', help: 'Enlace al punto en Google Maps' },
  'OsmAnd': { label: 'OsmAnd', help: 'Enlace al punto en OsmAnd' },
  'Huso UTM': { label: 'Huso UTM', help: 'Huso UTM que contiene el punto' },
  'Sistema geodésico': { label: 'Datum', help: 'Datum geodésico oficial en la zona' },
  'EPSG': { label: 'EPSG', help: 'Código EPSG del sistema de coordenadas UTM' },
  'Declinación': { label: 'Declinación', help: 'Declinación magnética: ángulo del norte magnético respecto al geográfico' },
  'Convergencia': { label: 'Convergencia', help: 'Convergencia de cuadrícula: ángulo del norte de cuadrícula respecto al geográfico' },
  'MTN50': { label: 'MTN50', help: 'Nº Hoja Mapa Topográfico Nacional escala 1:50.000 de España' },
  'MTN25': { label: 'MTN25', help: 'Nº Hoja Mapa Topográfico Nacional escala 1:25.000 de España' },
  'Municipio': { label: 'Municipio', help: 'Municipio y provincia que contienen el punto' },
  'Altitud': { label: 'Altitud', help: 'Altitud del terreno' },
}
/** Order and visibility of the Coordinates module rows. */
export interface CoordinatePreferences { rows: { id: CoordinateRow; visible: boolean }[] }

export function defaultCoordinatePreferences(): CoordinatePreferences {
  return { rows: COORDINATE_ROWS.map(id => ({ id, visible: true })) }
}

// Unknown rows are dropped and rows added in later versions come in visible, right after the row that precedes them by default.
export function validateCoordinatePreferences(value: unknown): CoordinatePreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('rows' in value) || !Array.isArray(value.rows))
    throw new Error('La configuración de coordenadas no es válida.')
  const rows: CoordinatePreferences['rows'] = []
  for (const row of value.rows as unknown[]) {
    if (!row || typeof row !== 'object' || !('id' in row) || !('visible' in row) || typeof row.visible !== 'boolean')
      throw new Error('La configuración de coordenadas no es válida.')
    const id = COORDINATE_ROWS.find(known => known === row.id)
    if (id && !rows.some(item => item.id === id)) rows.push({ id, visible: row.visible })
  }
  COORDINATE_ROWS.forEach((id, index) => {
    if (rows.some(item => item.id === id)) return
    const previous = index > 0 ? rows.findIndex(item => item.id === COORDINATE_ROWS[index - 1]) : -1
    rows.splice(previous + 1, 0, { id, visible: true })
  })
  return { rows }
}
