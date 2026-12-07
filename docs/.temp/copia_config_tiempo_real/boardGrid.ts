import type { ViewportState } from '../../layout/layoutTypes'

/** Real size: the CSS standard fixes 96 px per inch (25,4 mm), so one board unit (1 px at zoom 100 %) is 127/480 mm. */
export const REAL_SIZE_METERS_PER_UNIT = 127 / 480 / 1000
/** Metres per board unit (BoardModule sets it from the 1:N scale of Configuración; real size otherwise). */
export function boardMeters(board: { metersPerUnit?: number }) { return board.metersPerUnit ?? REAL_SIZE_METERS_PER_UNIT }

/** Gap between the window edge and the edge lines whose crossing marks a corner. */
export const GRID_EDGE_INSET = 12
/** Grid lines closer than this on screen are thinned by ×10 steps, so the mesh never turns into a blur. */
const MIN_GAP = 6

export type GridCorner = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left'
export interface GridLayout {
  /** Screen positions of the mesh lines (vertical: x, horizontal: y). */
  columns: number[]; rows: number[]
  /** Screen position of the axes through 0,0, when they are in view. */
  axisX: number | null; axisY: number | null
  /** Corners whose crossing lies in its own quadrant (top right: x+, y+…), with its coordinate in metres (y upwards). */
  corners: { corner: GridCorner; x: number; y: number; at: { x: number; y: number } }[]
}

function lines(offset: number, scale: number, gap: number, length: number) {
  let step = gap * scale
  if (!(step > 0) || !Number.isFinite(step)) return []
  while (step < MIN_GAP) step *= 10
  const first = Math.ceil(-offset / step), result: number[] = []
  for (let k = first; offset + k * step <= length; k++) result.push(offset + k * step)
  return result
}

/** Mesh with `spacing` (metres) and origin 0,0 of the board, on a viewport of `size` canvas pixels. */
export function gridLayout(view: ViewportState, size: { width: number; height: number }, metersPerUnit: number, spacing: { x: number; y: number }): GridLayout {
  const { width, height } = size, unit = view.scale / metersPerUnit
  const inside = (value: number, length: number) => value >= 0 && value <= length ? value : null
  const metres = (sx: number, sy: number) => ({ x: (sx - view.offsetX) / unit, y: -(sy - view.offsetY) / unit })
  const left = GRID_EDGE_INSET, top = GRID_EDGE_INSET, right = width - GRID_EDGE_INSET, bottom = height - GRID_EDGE_INSET
  const all: { corner: GridCorner; x: number; y: number; sx: number; sy: number }[] = [
    { corner: 'top-left', x: -1, y: 1, sx: left, sy: top }, { corner: 'top-right', x: 1, y: 1, sx: right, sy: top },
    { corner: 'bottom-right', x: 1, y: -1, sx: right, sy: bottom }, { corner: 'bottom-left', x: -1, y: -1, sx: left, sy: bottom }]
  const corners = width > 2 * GRID_EDGE_INSET && height > 2 * GRID_EDGE_INSET ? all.map(c => ({ ...c, at: metres(c.sx, c.sy) }))
    .filter(c => Math.sign(c.at.x) === c.x && Math.sign(c.at.y) === c.y).map(c => ({ corner: c.corner, x: c.sx, y: c.sy, at: c.at })) : []
  return { columns: lines(view.offsetX, unit, spacing.x, width), rows: lines(view.offsetY, unit, spacing.y, height),
    axisX: inside(view.offsetX, width), axisY: inside(view.offsetY, height), corners }
}

const decimal = (value: number, digits: number) => value.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits })
/** Coordinate of a corner: cm under 1 m, m under 1 km, km beyond. */
export function formatGridCoordinate(meters: number) {
  const size = Math.abs(meters)
  if (size < 1) return `${decimal(meters * 100, 1)} cm`
  if (size < 1000) return `${decimal(meters, 2)} m`
  return `${decimal(meters / 1000, 3)} km`
}
