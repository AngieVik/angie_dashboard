import { useSyncExternalStore } from 'react'
import type { DrawingShape, Position } from '@/domain/document/types'
import { curveClosed, curvePoints } from './curveGeometry'
import { withNodes } from './shapeLinks'

/**
 * Plumín and Moldeador. A line, polygon, rectangle or curve read as anchors, each with its incoming and outgoing handle
 * (a handle on its anchor is no handle). A figure whose anchors have no handles is a line or a polygon; any handle makes it
 * a curve. Everything works on the figure's own stored points (metres or pixels), so no projection is needed.
 */
export type Anchor = { at: Position; in: Position; out: Position; node: string | null }
/** A chosen point of a figure: its anchor number (a curve's anchor k is its point 3k). */
export type PointRef = { id: string; anchor: number }
/** Moldeador: no handles, only the outgoing one, only the incoming one, both mirrored, both free. */
export type PointType = 'corner' | 'out' | 'in' | 'smooth' | 'free'

const same = (a: Position, b: Position) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9
const mirror = (a: Position, q: Position) => ({ x: 2 * a.x - q.x, y: 2 * a.y - q.y })
export const pointFigure = (s: DrawingShape) => !s.radii && (s.kind === 'line' || s.kind === 'polygon' || s.kind === 'rectangle' || s.kind === 'curve')

/** The anchors of a figure and whether it is closed. */
export function anchorsOf(s: DrawingShape, points: readonly Position[] = s.points): { anchors: Anchor[]; closed: boolean } {
  const node = (i: number) => s.nodes?.[i] ?? null
  if (s.kind !== 'curve') return { anchors: points.map((at, i) => ({ at, in: at, out: at, node: node(i) })), closed: s.kind !== 'line' }
  const closed = curveClosed(points), n = closed ? points.length / 3 : (points.length + 2) / 3, last = points.length
  return { closed, anchors: Array.from({ length: n }, (_, k) => {
    const at = points[3 * k]!
    return { at, out: points[3 * k + 1] ?? at, in: k > 0 ? points[3 * k - 1]! : closed ? points[last - 1]! : at, node: node(3 * k) }
  }) }
}
/** Point index of anchor `k` in the figure's points. */
export const anchorIndex = (s: Pick<DrawingShape, 'kind'>, k: number) => s.kind === 'curve' ? 3 * k : k
/** Anchor number of point `index`, if it is an anchor. */
export const anchorAt = (s: Pick<DrawingShape, 'kind'>, index: number) => s.kind !== 'curve' ? index : index % 3 === 0 ? index / 3 : null

/** The figure rebuilt from its anchors: a line or polygon without handles, a curve with any. A rectangle left as it was stays one. */
export function fromAnchors(s: DrawingShape, anchors: readonly Anchor[], closed: boolean): DrawingShape {
  const curve = anchors.some(a => !same(a.in, a.at) || !same(a.out, a.at))
  if (!curve) {
    const kind = closed ? (s.kind === 'rectangle' && anchors.every((a, i) => same(a.at, s.points[i]!)) ? 'rectangle' : 'polygon') : 'line'
    return withNodes({ ...s, kind, points: anchors.map(a => a.at) }, anchors.map(a => a.node))
  }
  const points = curvePoints(anchors, closed)
  return withNodes({ ...s, kind: 'curve', points }, points.map((_, i) => i % 3 === 0 ? anchors[i / 3]!.node : null))
}

/** Which kind of point anchor `k` is. */
export function pointType(anchors: readonly Anchor[], k: number): PointType {
  const a = anchors[k]!, hasIn = !same(a.in, a.at), hasOut = !same(a.out, a.at)
  if (!hasIn && !hasOut) return 'corner'
  if (!hasIn) return 'out'
  if (!hasOut) return 'in'
  const m = mirror(a.at, a.in)
  return Math.hypot(m.x - a.out.x, m.y - a.out.y) <= 1e-6 * (1 + Math.hypot(a.out.x - a.at.x, a.out.y - a.at.y)) ? 'smooth' : 'free'
}

/** The handles an anchor gets by default: along the line from its previous to its next anchor, a sixth of it each way
 *  (at an end, a third of the way to its only neighbour). */
function defaultHandles(anchors: readonly Anchor[], closed: boolean, k: number) {
  const n = anchors.length, a = anchors[k]!.at
  const prev = k > 0 ? anchors[k - 1]!.at : closed ? anchors[n - 1]!.at : null
  const next = k < n - 1 ? anchors[k + 1]!.at : closed ? anchors[0]!.at : null
  if (prev && next) { const d = { x: (next.x - prev.x) / 6, y: (next.y - prev.y) / 6 }; return { out: { x: a.x + d.x, y: a.y + d.y }, in: { x: a.x - d.x, y: a.y - d.y } } }
  const other = next ?? prev
  if (!other) return { out: a, in: a }
  const d = { x: (other.x - a.x) / 3, y: (other.y - a.y) / 3 }
  // At the start the outgoing handle points to the next anchor; at the end the incoming one to the previous anchor.
  return next ? { out: { x: a.x + d.x, y: a.y + d.y }, in: { x: a.x - d.x, y: a.y - d.y } } : { in: { x: a.x + d.x, y: a.y + d.y }, out: { x: a.x - d.x, y: a.y - d.y } }
}

/** Moldeador: anchor `k` made into a point of `type`, keeping the handles it already has where they fit. */
export function shapedAnchors(anchors: readonly Anchor[], closed: boolean, k: number, type: PointType): Anchor[] {
  const a = anchors[k]!, hasIn = !same(a.in, a.at), hasOut = !same(a.out, a.at), base = defaultHandles(anchors, closed, k)
  let next: Pick<Anchor, 'in' | 'out'>
  if (type === 'corner') next = { in: a.at, out: a.at }
  else if (type === 'out') next = { in: a.at, out: hasOut ? a.out : base.out }
  else if (type === 'in') next = { out: a.at, in: hasIn ? a.in : base.in }
  else if (type === 'smooth') { const out = hasOut ? a.out : hasIn ? mirror(a.at, a.in) : base.out; next = { out, in: mirror(a.at, out) } }
  else {
    // Free: both handles, which move apart; mirrored ones lose half of the incoming one so they no longer mirror.
    const out = hasOut ? a.out : base.out
    let back = hasIn ? a.in : base.in
    const m = mirror(a.at, out)
    if (same(m, back)) back = { x: (a.at.x + back.x) / 2, y: (a.at.y + back.y) / 2 }
    next = { out, in: back }
  }
  return anchors.map((item, i) => i === k ? { ...item, ...next } : item)
}

/** Moldeador on several chosen points of one figure. */
export function shapedFigure(s: DrawingShape, anchorsChosen: readonly number[], type: PointType): DrawingShape {
  let { anchors } = anchorsOf(s)
  const { closed } = anchorsOf(s)
  for (const k of anchorsChosen) if (k >= 0 && k < anchors.length) anchors = shapedAnchors(anchors, closed, k, type)
  return fromAnchors(s, anchors, closed)
}
/** Plumín, Alt + click on a node: the order its types follow. */
const typeCycle: PointType[] = ['out', 'in', 'smooth', 'free', 'corner']
/** The figure with anchor `k` turned into its next type (at an end of an open figure, the next one that end can have). */
export function nextPointType(s: DrawingShape, k: number): DrawingShape {
  const from = typeCycle.indexOf(pointType(anchorsOf(s).anchors, k))
  for (let i = 1; i < typeCycle.length; i++) {
    const type = typeCycle[(from + i) % typeCycle.length]!, next = shapedFigure(s, [k], type)
    if (pointType(anchorsOf(next).anchors, k) === type) return next
  }
  return s
}

/** A handle of a curve moves alone unless it mirrors the other handle of its anchor (a smooth point). */
export function mirrored(points: readonly Position[], index: number, other: number | null) {
  if (other === null) return false
  const a = points[index % 3 === 1 ? index - 1 : (index + 1) % points.length]!, q = points[index]!, o = points[other]!
  if (same(q, a) || same(o, a)) return false
  const m = mirror(a, q)
  return Math.hypot(m.x - o.x, m.y - o.y) <= .5
}

/** The chosen points (Plumín), shared by the canvas and Edición. */
export function createPointStore() {
  let value: PointRef[] = []
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: PointRef[]) {
      if (next === value || (next.length === value.length && next.every((p, i) => p.id === value[i]!.id && p.anchor === value[i]!.anchor))) return
      value = next; listeners.forEach(listener => listener())
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
}
export type PointStore = ReturnType<typeof createPointStore>
const nothing: PointRef[] = []
const none: PointStore = { get: () => nothing, set: () => {}, subscribe: () => () => {} }
export function usePoints(store?: PointStore) {
  const source = store ?? none
  return useSyncExternalStore(source.subscribe, source.get)
}
