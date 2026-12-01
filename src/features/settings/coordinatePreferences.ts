/** Result rows of the Coordinates module, in their default order. */
export const COORDINATE_ROWS = ['DD', 'DMS', 'DMM', 'UTM', 'UTM ED50', 'Plus Code', 'Maps', 'OsmAnd', 'Sistema', 'MTN'] as const
export type CoordinateRow = typeof COORDINATE_ROWS[number]
/** Order and visibility of the Coordinates module rows. */
export interface CoordinatePreferences { rows: { id: CoordinateRow; visible: boolean }[] }

export function defaultCoordinatePreferences(): CoordinatePreferences {
  return { rows: COORDINATE_ROWS.map(id => ({ id, visible: true })) }
}

// Unknown rows are dropped and rows added in later versions are appended visible, so saved settings keep loading.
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
  for (const id of COORDINATE_ROWS) if (!rows.some(item => item.id === id)) rows.push({ id, visible: true })
  return { rows }
}
