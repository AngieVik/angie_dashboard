// Pizarra and Plano operativo: opacity of the selection mark (box, axes and handles), in percent.
export const SELECTION_OPACITY_MIN = 10
export const SELECTION_OPACITY_MAX = 100
export interface DrawingPreferences { selectionOpacity: { board: number; plan: number } }

export function defaultDrawingPreferences(): DrawingPreferences {
  return { selectionOpacity: { board: SELECTION_OPACITY_MAX, plan: SELECTION_OPACITY_MAX } }
}

export function validateDrawingPreferences(value: unknown): DrawingPreferences {
  const invalid = () => new Error('La configuración de Pizarra y Plano operativo no es válida.')
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('selectionOpacity' in value)) throw invalid()
  const opacity = value.selectionOpacity
  if (!opacity || typeof opacity !== 'object' || !('board' in opacity) || !('plan' in opacity)) throw invalid()
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= SELECTION_OPACITY_MIN && n <= SELECTION_OPACITY_MAX
  if (!valid(opacity.board) || !valid(opacity.plan)) throw invalid()
  return { selectionOpacity: { board: opacity.board, plan: opacity.plan } }
}
