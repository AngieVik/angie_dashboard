// Pizarra and Plano operativo: opacity of the selection mark (box, axes and handles), in percent,
// the Pizarra background colour (null: the theme's default) and the north of the Regla's bearing in the Plano operativo.
export const SELECTION_OPACITY_MIN = 10
export const SELECTION_OPACITY_MAX = 100
export type BearingNorth = 'geographic' | 'magnetic'
export interface DrawingPreferences { selectionOpacity: { board: number; plan: number }; boardBackground: string | null; planBearing: BearingNorth }

export function defaultDrawingPreferences(): DrawingPreferences {
  return { selectionOpacity: { board: SELECTION_OPACITY_MAX, plan: SELECTION_OPACITY_MAX }, boardBackground: null, planBearing: 'geographic' }
}

export function validateDrawingPreferences(value: unknown): DrawingPreferences {
  const invalid = () => new Error('La configuración de Pizarra y Plano operativo no es válida.')
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('selectionOpacity' in value)) throw invalid()
  const opacity = value.selectionOpacity
  if (!opacity || typeof opacity !== 'object' || !('board' in opacity) || !('plan' in opacity)) throw invalid()
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= SELECTION_OPACITY_MIN && n <= SELECTION_OPACITY_MAX
  if (!valid(opacity.board) || !valid(opacity.plan)) throw invalid()
  const background = 'boardBackground' in value ? value.boardBackground : null
  if (background !== null && (typeof background !== 'string' || !/^#[0-9A-F]{6}$/i.test(background))) throw invalid()
  const bearing = 'planBearing' in value ? value.planBearing : 'geographic'
  if (bearing !== 'geographic' && bearing !== 'magnetic') throw invalid()
  return { selectionOpacity: { board: opacity.board, plan: opacity.plan }, boardBackground: background?.toUpperCase() ?? null, planBearing: bearing }
}
