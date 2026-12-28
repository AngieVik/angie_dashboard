import { defaultPinPreferences, validatePinPreferences, type PinPreferences, type PinSurface } from './pinPreferences'
// Pizarra and Plano operativo: opacity of the selection mark (box, axes and handles), in percent,
// the Pizarra background colour (null: the theme's default), mesh and scale, and the north of the Regla's bearing in the Plano operativo.
export const SELECTION_OPACITY_MIN = 10
export const SELECTION_OPACITY_MAX = 100
export type BearingNorth = 'geographic' | 'magnetic'
/** One kind of mesh stroke (lines or axes): shown or not, colour (null: the theme's), opacity in percent and width in px. */
export interface GridStroke { visible: boolean; color: string | null; opacity: number; width: number }
/** Pizarra mesh: lines with their gap in metres of the board's scale, axes through 0,0 and corner coordinates (size in px). */
/** «Cadencia» of the mesh: every `step` lines one counts; when the lines crowd they thin by `step` (Ocultar), and with Remarcar
 *  each `step`-th line is also drawn with its own colour and opacity. */
export const GRID_CADENCES = [2, 5, 10, 50, 100] as const
/** Cadencia de la malla: nothing chosen (null) leaves every line; Ocultar keeps 1 of each N, Remarcar marks each N-th. */
export type GridCadence = { step: typeof GRID_CADENCES[number] | null; mode: 'hide' | 'mark' | null; color: string | null; opacity: number }
export interface BoardGrid extends GridStroke { spacing: { x: number; y: number }; axes: GridStroke; text: { visible: boolean; color: string | null; opacity: number; size: number }
  /** Two rows of cadence: each one hides or marks its own lines (the second one, for example, marks other lines in another colour). */
  cadence: GridCadence; cadence2: GridCadence }
export const GRID_TEXT_MIN = 8, GRID_TEXT_MAX = 24
export const GRID_WIDTH_MIN = 1, GRID_WIDTH_MAX = 5
export const GRID_OPACITY_MIN = 5
export const GRID_SPACING_MIN = .0001, GRID_SPACING_MAX = 100000
/** Pizarra scale 1:N (1 = real size, 96 px = 25,4 mm). */
export const BOARD_SCALE_MIN = 1, BOARD_SCALE_MAX = 10000000
/** `boardUnit`: the Pizarra's one unit for the mesh gaps, its coordinates, the ruler, the unit button and pin sizes. */
/** `pins`: size of new pins and size limits on each surface (pinPreferences.ts). */
/** Colours of the canvas marks shared by Pizarra and Plano: selection, nodes, their outline and the curve handles (null: the
 *  theme's colour), each with its opacity in percent. */
export interface CanvasColor { color: string | null; opacity: number }
export interface CanvasColors { selection: CanvasColor; node: CanvasColor; outline: CanvasColor; handle: CanvasColor
  /** Datos geométricos (15-12): the soft lines of the chosen figure's data. */
  guide: CanvasColor }
export const CANVAS_COLOR_KEYS = ['selection', 'node', 'outline', 'handle', 'guide'] as const
export function defaultCanvasColors(): CanvasColors {
  return { selection: { color: null, opacity: 100 }, node: { color: null, opacity: 100 }, outline: { color: null, opacity: 100 }, handle: { color: null, opacity: 100 }, guide: { color: null, opacity: 70 } }
}
export interface DrawingPreferences { selectionOpacity: { board: number; plan: number }; boardBackground: string | null; boardGrid: BoardGrid; boardScale: number; boardUnit: GridUnit; planBearing: BearingNorth
  pins: Record<PinSurface, PinPreferences>; canvas: CanvasColors }

export function defaultBoardGrid(): BoardGrid {
  return { visible: true, color: null, opacity: 30, width: 1, spacing: { x: .01, y: .01 },
    axes: { visible: true, color: null, opacity: 60, width: 1 }, text: { visible: true, color: null, opacity: 100, size: 10 },
    cadence: { step: null, mode: null, color: null, opacity: 60 }, cadence2: { step: null, mode: null, color: null, opacity: 60 } }
}

export function defaultDrawingPreferences(): DrawingPreferences {
  return { selectionOpacity: { board: SELECTION_OPACITY_MAX, plan: SELECTION_OPACITY_MAX }, boardBackground: null, boardGrid: defaultBoardGrid(), boardScale: 1, boardUnit: 'cm', planBearing: 'geographic',
    pins: { board: defaultPinPreferences('board'), plan: defaultPinPreferences('plan') }, canvas: defaultCanvasColors() }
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
  const unit = 'boardUnit' in value ? value.boardUnit : 'cm'
  if (unit !== 'mm' && unit !== 'cm' && unit !== 'm') throw invalid()
  const pinsIn = 'pins' in value && isObject(value.pins) ? value.pins : {}
  const pins = { board: validatePinPreferences(pinsIn.board, 'board'), plan: validatePinPreferences(pinsIn.plan, 'plan') }
  if (!pins.board || !pins.plan) throw invalid()
  const canvas = validateCanvas('canvas' in value ? value.canvas : undefined)
  if (!canvas) throw invalid()
  return { selectionOpacity: { board: opacity.board, plan: opacity.plan }, boardBackground: background?.toUpperCase() ?? null, boardGrid: grid, boardScale: scale, boardUnit: unit, planBearing: bearing,
    pins: { board: pins.board, plan: pins.plan }, canvas }
}

type Fields = Record<string, unknown>
export const isObject = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
export const hex = (c: unknown): c is string | null => c === null || (typeof c === 'string' && /^#[0-9A-F]{6}$/i.test(c))
export const whole = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
// Missing fields (older configurations) take their default; wrong ones make the whole configuration invalid.
export function field<T>(source: Fields, key: string, fallback: T, valid: (value: unknown) => value is T): T | undefined {
  if (!(key in source)) return fallback
  return valid(source[key]) ? source[key] : undefined
}
function validateCanvas(value: unknown): CanvasColors | null {
  const base = defaultCanvasColors(), source = isObject(value) ? value : {}, out = defaultCanvasColors()
  for (const key of CANVAS_COLOR_KEYS) {
    const item = isObject(source[key]) ? source[key] as Fields : {}
    const color = field(item, 'color', base[key].color, hex), opacity = field(item, 'opacity', base[key].opacity, (v): v is number => whole(v, GRID_OPACITY_MIN, 100))
    if (color === undefined || opacity === undefined) return null
    out[key] = { color: color?.toUpperCase() ?? null, opacity }
  }
  return out
}
function validateGrid(value: unknown): BoardGrid | null {
  if (!isObject(value) || !isObject(value.spacing)) return null
  const base = defaultBoardGrid(), axesIn = isObject(value.axes) ? value.axes : {}, textIn = isObject(value.text) ? value.text : {}
  const bool = (v: unknown): v is boolean => typeof v === 'boolean'
  const opacity = (v: unknown): v is number => whole(v, GRID_OPACITY_MIN, 100)
  const width = (v: unknown): v is number => whole(v, GRID_WIDTH_MIN, GRID_WIDTH_MAX)
  const gap = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= GRID_SPACING_MIN && n <= GRID_SPACING_MAX
  const grid = { visible: field(value, 'visible', base.visible, bool), color: field(value, 'color', base.color, hex), opacity: field(value, 'opacity', base.opacity, opacity),
    width: field(value, 'width', base.width, width), x: field(value.spacing, 'x', base.spacing.x, gap), y: field(value.spacing, 'y', base.spacing.y, gap) }
  const axes = { visible: field(axesIn, 'visible', base.axes.visible, bool), color: field(axesIn, 'color', field(value, 'axisColor', null, hex), hex),
    opacity: field(axesIn, 'opacity', base.axes.opacity, opacity), width: field(axesIn, 'width', base.axes.width, width) }
  const text = { visible: field(textIn, 'visible', base.text.visible, bool), color: field(textIn, 'color', field(value, 'textColor', null, hex), hex),
    opacity: field(textIn, 'opacity', base.text.opacity, opacity), size: field(textIn, 'size', field(value, 'textSize', base.text.size, (v): v is number => whole(v, GRID_TEXT_MIN, GRID_TEXT_MAX)), (v): v is number => whole(v, GRID_TEXT_MIN, GRID_TEXT_MAX)) }
  const readCadence = (raw: unknown, fallback: GridCadence) => {
    const cadenceIn = isObject(raw) ? raw : {}
    return { step: field(cadenceIn, 'step', fallback.step, (v): v is GridCadence['step'] => v === null || GRID_CADENCES.includes(v as typeof GRID_CADENCES[number])),
      mode: field(cadenceIn, 'mode', fallback.mode, (v): v is GridCadence['mode'] => v === null || v === 'hide' || v === 'mark'),
      color: field(cadenceIn, 'color', fallback.color, hex), opacity: field(cadenceIn, 'opacity', fallback.opacity, opacity) }
  }
  const cadence = readCadence(value.cadence, base.cadence), cadence2 = readCadence(value.cadence2, base.cadence2)
  const upper = (c: string | null) => c?.toUpperCase() ?? null
  if ([...Object.values(grid), ...Object.values(axes), ...Object.values(text), ...Object.values(cadence), ...Object.values(cadence2)].some(v => v === undefined)) return null
  return { visible: grid.visible!, color: upper(grid.color!), opacity: grid.opacity!, width: grid.width!, spacing: { x: grid.x!, y: grid.y! },
    axes: { visible: axes.visible!, color: upper(axes.color!), opacity: axes.opacity!, width: axes.width! },
    text: { visible: text.visible!, color: upper(text.color!), opacity: text.opacity!, size: text.size! },
    cadence: { step: cadence.step as GridCadence['step'], mode: cadence.mode as GridCadence['mode'], color: upper(cadence.color!), opacity: cadence.opacity! },
    cadence2: { step: cadence2.step as GridCadence['step'], mode: cadence2.mode as GridCadence['mode'], color: upper(cadence2.color!), opacity: cadence2.opacity! } }
}

export type GridUnit = 'mm' | 'cm' | 'm'
export const GRID_UNITS: Record<GridUnit, number> = { mm: .001, cm: .01, m: 1 }
