import type { DrawingLabel, DrawingShape, Position } from '@/domain/document/types'
import { distance, type Projection } from './shapeGeometry'
import { isOpen } from './curveGeometry'
import { nearestOnPolyline } from './scissors'
import { angleHome, outerSide, vertexFrame, type MeasureLabelTool } from './figureMeasure'
import { labelMargin, outline } from './labelPlacement'

/** On its line (or vertex): pointed at exactly, in screen px. */
const onLine = 8
/** How far, in screen px, an angle's label can be from its vertex (Angie, 29-12: more room than the others). */
export const angleMargin = 90
/** Distances this close are the same line or vertex, shared by several figures. */
const same = 1.5

/** What a measuring label takes its data from: a figure, one of its sides or the angle at one of its vertices. */
export interface LabelTarget { owner: string; side?: number; vertex?: number
  /** The pointer is on its line or vertex. */
  near: boolean }

/** Whether two targets give the same measure's source. */
export const sameTarget = (a: LabelTarget, b: Pick<LabelTarget, 'owner' | 'side' | 'vertex'>) => a.owner === b.owner && a.side === b.side && a.vertex === b.vertex

/** Whether a point is inside a ring (even-odd). */
export const insideRing = (ring: Position[], p: Position) => ring.reduce((into, a, i) => {
  const b = ring[(i + 1) % ring.length]!
  return (a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) / (b.y - a.y) * (b.x - a.x) ? !into : into
}, false)

/** The line of a target on screen: its figure's, its side or, for an angle, the two sides that make it. */
export function targetLine(shape: DrawingShape, { side, vertex }: Pick<LabelTarget, 'side' | 'vertex'>, projection: Projection): Position[] {
  const line = outline(shape, projection)
  if (side !== undefined) return line.slice(side, side + 2)
  if (vertex === undefined) return line
  const n = line.length - 1
  return isOpen(shape) ? line.slice(Math.max(0, vertex - 1), vertex + 2) : [line[(vertex - 1 + n) % n]!, line[vertex]!, line[vertex + 1]!]
}

/**
 * What a label of the kind `tool` made at `p` takes its data from (Angie, 29-12: the label goes where it is put, within reach of
 * its figure). The nearest line decides, so figures one over another are told apart by their border: S and P, a closed figure from
 * inside or up to labelMargin outside; L, an open one within that margin; a side, all along it; an angle, within angleMargin of
 * its vertex. Where figures share a line or a vertex: `prefer`, then the one the pointer is inside, then the one on top.
 */
export function labelTarget(tool: MeasureLabelTool, shapes: DrawingShape[], p: Position, projection: Projection, prefer?: string): LabelTarget | null {
  // `rank`: on its line, then inside, then outside. Only for S and P; the others go by distance alone.
  let best: { target: LabelTarget; rank: number; d: number; inside: number } | null = null
  const take = (target: Omit<LabelTarget, 'near'>, d: number, rank: number, inside: boolean, width: number) => {
    const near = d <= onLine + width / 2, tie = target.owner === prefer ? 2 : inside ? 1 : 0, r = near ? 0 : rank
    // The order goes from the back to the front: on a tie the later one stays.
    if (!best || r < best.rank || r === best.rank && (d < best.d - same || d <= best.d + same && (target.owner === best.target.owner ? d < best.d : tie >= best.inside)))
      best = { target: { ...target, near }, rank: r, d, inside: tie }
  }
  for (const s of shapes) {
    const line = outline(s, projection), open = !s.radii && isOpen(s)
    if (line.length < 2) continue
    const inside = !open && insideRing(line.slice(0, -1), p)
    if (tool === 'areaLabel' || tool === 'perimeterLabel' || tool === 'lengthLabel') {
      if (open !== (tool === 'lengthLabel')) continue
      const d = nearestOnPolyline(line, false, p).d
      if (inside || d <= labelMargin) take({ owner: s.id }, d, inside ? 1 : 2, inside, s.width)
      continue
    }
    if (s.radii || s.kind === 'curve') continue
    const count = open ? line.length : line.length - 1
    for (let i = 0; i < count; i++) {
      if (tool === 'sideLabel') {
        if (i + 1 >= line.length) continue
        const d = nearestOnPolyline(line.slice(i, i + 2), false, p).d
        if (d <= labelMargin) take({ owner: s.id, side: i }, d, 0, inside, s.width)
        continue
      }
      const d = distance(p, line[i]!)
      if (d > angleMargin) continue
      const frame = vertexFrame(s, i, projection)
      if (frame) take({ owner: s.id, vertex: i }, d, 0, !outerSide(frame, p), 0)
    }
  }
  return (best as { target: LabelTarget } | null)?.target ?? null
}

/** The angles of other figures joined at the vertex of `target` (itself included), for the right click to go through them. */
export function anglesAt(target: LabelTarget, shapes: DrawingShape[], projection: Projection): LabelTarget[] {
  const owner = shapes.find(s => s.id === target.owner), at = owner && target.vertex !== undefined && outline(owner, projection)[target.vertex]
  if (!at) return []
  return shapes.flatMap(s => s.radii || s.kind === 'curve' ? [] : outline(s, projection).slice(0, isOpen(s) ? undefined : -1)
    .flatMap((v, vertex) => distance(v, at) <= same && vertexFrame(s, vertex, projection) ? [{ owner: s.id, vertex, near: target.near }] : []))
}

/** What a label keeps to stay at `at` (screen) with its target: where along its side, or on which side of its vertex (`pointer`: where
 * the pointer is, which decides between the inner and the outer angle), and how far from there. */
export function placeLabel(tool: MeasureLabelTool, target: LabelTarget, shape: DrawingShape, at: Position, pointer: Position, projection: Projection): Pick<DrawingLabel, 'measure' | 'angle' | 'angleOuter' | 'along' | 'shift'> {
  if (target.side !== undefined) {
    const near = nearestOnPolyline(targetLine(shape, target, projection), false, at)
    return { measure: target.side, along: near.t, shift: { x: at.x - near.at.x, y: at.y - near.at.y } }
  }
  if (target.vertex !== undefined) {
    const frame = vertexFrame(shape, target.vertex, projection)!, outer = outerSide(frame, pointer), home = angleHome(frame, outer)
    return { angle: target.vertex, angleOuter: outer || undefined, shift: { x: at.x - home.x, y: at.y - home.y } }
  }
  return { measure: tool === 'areaLabel' ? 'area' : tool === 'perimeterLabel' ? 'perimeter' : 'length' }
}

/** A side's or an angle's label after its figure turned or flipped (`change`, on screen): on the same side of it and at the same
 * distance. A figure can number its nodes again (a rectangle turned 90°), so its side or vertex is found by its place. */
export function followFigure(label: DrawingLabel, from: DrawingShape, to: DrawingShape, change: (p: Position) => Position, projection: Projection): Partial<DrawingLabel> {
  const side = typeof label.measure === 'number' ? label.measure : undefined
  if (side === undefined && label.angle === undefined || from.radii || to.radii) return {}
  const nodes = (s: DrawingShape) => outline(s, projection).slice(0, isOpen(s) ? undefined : -1), before = nodes(from), after = nodes(to), n = after.length
  const now = (i: number) => { const q = before[i % before.length], p = q && change(q); return p ? after.findIndex(v => distance(v, p) <= same) : -1 }
  const origin = change({ x: 0, y: 0 }), end = label.shift && change(label.shift)
  const shift = end ? { shift: { x: end.x - origin.x, y: end.y - origin.y } } : {}
  if (label.angle !== undefined) { const vertex = now(label.angle); return vertex < 0 ? shift : { ...shift, angle: vertex } }
  const a = now(side!), b = now(side! + 1)
  if (a < 0 || b < 0) return shift
  if (b === (a + 1) % n && (n > 2 || a === 0)) return { ...shift, measure: a }
  return a === (b + 1) % n ? { ...shift, measure: b, ...(label.along !== undefined ? { along: 1 - label.along } : {}) } : shift
}
