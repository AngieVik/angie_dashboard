import type { ViewportState } from '../../layout/layoutTypes'

/** Real size: the CSS standard fixes 96 px per inch (25,4 mm), so one board unit (1 px at zoom 100 %) is 127/480 mm. */
export const REAL_SIZE_METERS_PER_UNIT = 127 / 480 / 1000
/** Metres per board unit (BoardModule sets it from the 1:N scale of Configuración; real size otherwise). */
export function boardMeters(board: { metersPerUnit?: number }) { return board.metersPerUnit ?? REAL_SIZE_METERS_PER_UNIT }

/** Gap between the window edge and the edge lines whose crossing marks a corner: room for two lines of coordinates of `size` px. */
export const gridEdgeInset = (size: number) => Math.max(20, Math.round(size * 2.6))
/** Grid lines closer than this on screen are thinned (1 of N of the cadence, or 1 of 10), so the mesh never turns into a blur. */
export const MIN_GAP = 2

export type GridCorner = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left'
export interface GridLayout {
  /** Screen positions of the mesh lines (vertical: x, horizontal: y). */
  columns: number[]; rows: number[]
  /** The lines of them marked by the first cadence (Remarcar). */
  majorColumns: number[]; majorRows: number[]
  /** The lines marked by each cadence, in the order given (empty for one that does not mark). */
  marked: { columns: number[]; rows: number[] }[]
  /** Screen position of the axes through 0,0, when they are in view. */
  axisX: number | null; axisY: number | null
  /** Corners whose crossing lies in its own quadrant (top right: x+, y+…), with its coordinate in metres (y upwards). */
  corners: { corner: GridCorner; x: number; y: number; at: { x: number; y: number } }[]
}

export type GridCadenceChoice = { step: number | null; mode: 'hide' | 'mark' | null }

/** Lines every `gap` from 0,0 (all of them unless a cadence says otherwise). There may be several cadences:
 *  Ocultar 1/N: only each N-th line stays (the coarsest Ocultar wins). Remarcar 1/N: each N-th line also goes in its `marked` list.
 *  Closer than MIN_GAP on screen, only 1 of N (the Ocultar step, or the first cadence's, or 10) stays, then 1 of N², …, from 0,0. */
export function lines(offset: number, scale: number, gap: number, length: number, cadences: GridCadenceChoice | GridCadenceChoice[] = []) {
  const list = Array.isArray(cadences) ? cadences : [cadences]
  const active = list.map(c => c.step && c.mode ? { step: c.step, mode: c.mode } : null)
  const hide = Math.max(1, ...active.flatMap(c => c?.mode === 'hide' ? [c.step] : []))
  // `every`: how many lines of the plain mesh there are from one drawn line to the next.
  let every = hide, step = gap * scale * hide
  const marked = list.map(() => [] as number[])
  if (!(step > 0) || !Number.isFinite(step) || !(length > 0)) return { all: [], major: [], marked }
  const thin = hide > 1 ? hide : list.find(c => c.step)?.step ?? 10
  while (step < MIN_GAP) { step *= thin; every *= thin }
  const first = Math.ceil(-offset / step - 1e-9), all: number[] = []
  for (let k = first; offset + k * step <= length + 1e-9; k++) {
    // Counted on the plain mesh; once thinned for density, on the lines drawn (as the mesh widens, so do the marks).
    const at = offset + k * step, index = every === hide ? k * hide : k
    all.push(at)
    active.forEach((c, i) => { if (c?.mode === 'mark' && index % c.step === 0) marked[i]!.push(at) })
  }
  return { all, major: marked[0] ?? [], marked }
}

/** Mesh with `spacing` (metres) and origin 0,0 of the board, on a viewport of `size` canvas pixels. */
export function gridLayout(view: ViewportState, size: { width: number; height: number }, metersPerUnit: number, spacing: { x: number; y: number }, inset: number,
  cadence: GridCadenceChoice | GridCadenceChoice[] = []): GridLayout {
  const { width, height } = size, unit = view.scale / metersPerUnit
  const inside = (value: number, length: number) => value >= 0 && value <= length ? value : null
  const metres = (sx: number, sy: number) => ({ x: (sx - view.offsetX) / unit, y: -(sy - view.offsetY) / unit })
  const left = inset, top = inset, right = width - inset, bottom = height - inset
  const all: { corner: GridCorner; x: number; y: number; sx: number; sy: number }[] = [
    { corner: 'top-left', x: -1, y: 1, sx: left, sy: top }, { corner: 'top-right', x: 1, y: 1, sx: right, sy: top },
    { corner: 'bottom-right', x: 1, y: -1, sx: right, sy: bottom }, { corner: 'bottom-left', x: -1, y: -1, sx: left, sy: bottom }]
  const corners = width > 2 * inset && height > 2 * inset ? all.map(c => ({ ...c, at: metres(c.sx, c.sy) }))
    .filter(c => Math.sign(c.at.x) === c.x && Math.sign(c.at.y) === c.y).map(c => ({ corner: c.corner, x: c.sx, y: c.sy, at: c.at })) : []
  const x = lines(view.offsetX, unit, spacing.x, width, cadence), y = lines(view.offsetY, unit, spacing.y, height, cadence)
  return { columns: x.all, rows: y.all, majorColumns: x.major, majorRows: y.major, marked: x.marked.map((columns, i) => ({ columns, rows: y.marked[i]! })),
    axisX: inside(view.offsetX, width), axisY: inside(view.offsetY, height), corners }
}

/** Imán a la malla: the point pulled to the nearest mesh line within `radius` screen px, on each axis apart (null: none near). */
export function snapToGrid(p: { x: number; y: number }, layout: Pick<GridLayout, 'columns' | 'rows'>, radius = 8) {
  const nearest = (value: number, list: number[]) => list.reduce<number | null>((best, line) => Math.abs(line - value) <= radius
    && (best === null || Math.abs(line - value) < Math.abs(best - value)) ? line : best, null)
  const x = nearest(p.x, layout.columns), y = nearest(p.y, layout.rows)
  return x === null && y === null ? null : { x: x ?? p.x, y: y ?? p.y }
}

/** Corner coordinate: number only, one decimal with a point, in the unit of that axis' gap (`unit` metres). */
export function formatGridValue(meters: number, unit: number) {
  const text = (meters / unit).toFixed(1)
  return text === '-0.0' ? '0.0' : text
}
