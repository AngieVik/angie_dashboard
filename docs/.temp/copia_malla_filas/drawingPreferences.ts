// Pizarra and Plano operativo: opacity of the selection mark (box, axes and handles), in percent,
// the Pizarra background colour (null: the theme's default), mesh and scale, and the north of the Regla's bearing in the Plano operativo.
export const SELECTION_OPACITY_MIN = 10
export const SELECTION_OPACITY_MAX = 100
export type BearingNorth = 'geographic' | 'magnetic'
/** Pizarra mesh: colours (null: the theme's) of lines, axes and coordinates, opacity in percent, gap between lines
 * in metres of the board's scale and size of the coordinates in px. */
export interface BoardGrid { visible: boolean; color: string | null; axisColor: string | null; textColor: string | null; textSize: number; opacity: number; spacing: { x: number; y: number } }
export const GRID_TEXT_MIN = 8, GRID_TEXT_MAX = 24
export const GRID_OPACITY_MIN = 5
export const GRID_SPACING_MIN = .0001, GRID_SPACING_MAX = 100000
/** Pizarra scale 1:N (1 = real size, 96 px = 25,4 mm). */
export const BOARD_SCALE_MIN = 1, BOARD_SCALE_MAX = 10000000
export interface DrawingPreferences { selectionOpacity: { board: number; plan: number }; boardBackground: string | null; boardGrid: BoardGrid; boardScale: number; planBearing: BearingNorth }

export function defaultBoardGrid(): BoardGrid { return { visible: true, color: null, axisColor: null, textColor: null, textSize: 10, opacity: 30, spacing: { x: .01, y: .01 } } }

export function defaultDrawingPreferences(): DrawingPreferences {
  return { selectionOpacity: { board: SELECTION_OPACITY_MAX, plan: SELECTION_OPACITY_MAX }, boardBackground: null, boardGrid: defaultBoardGrid(), boardScale: 1, planBearing: 'geographic' }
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
  const grid = 'boardGrid' in value ? validateGrid(value.boardGrid) : defaultBoardGrid()
  if (!grid) throw invalid()
  const scale = 'boardScale' in value ? value.boardScale : 1
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < BOARD_SCALE_MIN || scale > BOARD_SCALE_MAX) throw invalid()
  return { selectionOpacity: { board: opacity.board, plan: opacity.plan }, boardBackground: background?.toUpperCase() ?? null, boardGrid: grid, boardScale: scale, planBearing: bearing }
}

function validateGrid(value: unknown): BoardGrid | null {
  if (!value || typeof value !== 'object' || !('visible' in value) || !('color' in value) || !('opacity' in value) || !('spacing' in value)) return null
  const { visible, color, opacity, spacing } = value
  const hex = (c: unknown): c is string | null => c === null || (typeof c === 'string' && /^#[0-9A-F]{6}$/i.test(c))
  const axisColor = 'axisColor' in value ? value.axisColor : null, textColor = 'textColor' in value ? value.textColor : null
  const textSize = 'textSize' in value ? value.textSize : 10
  if (typeof visible !== 'boolean' || !hex(color) || !hex(axisColor) || !hex(textColor)) return null
  if (typeof textSize !== 'number' || !Number.isInteger(textSize) || textSize < GRID_TEXT_MIN || textSize > GRID_TEXT_MAX) return null
  if (typeof opacity !== 'number' || !Number.isInteger(opacity) || opacity < GRID_OPACITY_MIN || opacity > 100) return null
  if (!spacing || typeof spacing !== 'object' || !('x' in spacing) || !('y' in spacing)) return null
  const gap = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= GRID_SPACING_MIN && n <= GRID_SPACING_MAX
  if (!gap(spacing.x) || !gap(spacing.y)) return null
  return { visible, color: color?.toUpperCase() ?? null, axisColor: axisColor?.toUpperCase() ?? null, textColor: textColor?.toUpperCase() ?? null, textSize, opacity, spacing: { x: spacing.x, y: spacing.y } }
}

export type GridUnit = 'mm' | 'cm' | 'm'
export const GRID_UNITS: Record<GridUnit, number> = { mm: .001, cm: .01, m: 1 }
/** Unit of a mesh gap; the corner coordinates along that axis are given in it too. */
export const gridUnit = (meters: number): GridUnit => meters < .01 ? 'mm' : meters < 1 ? 'cm' : 'm'
