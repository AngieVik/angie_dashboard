import type { DrawingShape, Position } from '@/domain/document/types'
import { anchorsOf, pointType } from './penPoints'

/** How a node is drawn (Angie, 13-12): circle without handles, square with mirrored handles, diamond with free handles or only one. */
export type NodeKind = 'circle' | 'square' | 'diamond'
/** The node grows with its line (Angie, 24-12: nearer its width): diameter = width + 2 px, at least 5 px. */
export const nodeRadius = (width = 1) => Math.max(2.5, (width + 2) / 2)
/** The kind of anchor `k` of a figure (only curves have handles). */
export function nodeKind(shape: DrawingShape, k: number): NodeKind {
  if (shape.kind !== 'curve') return 'circle'
  const type = pointType(anchorsOf(shape).anchors, k)
  return type === 'corner' ? 'circle' : type === 'smooth' ? 'square' : 'diamond'
}
/** The selection line of a segment or a whole object: dashes in the selection colour over the middle of the stroke, 1/5 of its
 *  width (1.5 px at least), the dashes growing with it. */
export function selectionStroke(width = 1) {
  const w = Math.max(1.5, width / 5)
  return { strokeWidth: w, strokeDasharray: `${w * 3} ${w * 2}` }
}
/** Nodes left apart on one place (not unified) are drawn heaped around it, so each one can be seen and taken: where each point
 *  of each figure is drawn, by `id:index` (only those that move; `from`: where the point was, so a point being dragged is drawn
 *  where it is). Points that share a unified node count as one. `angle`: the direction of an end's line; when each node has its own
 *  direction, it is drawn on the side of its line. */
export function heapedNodes(points: { id: string; index: number; at: Position; node: string | null; width: number; angle?: number }[]) {
  const buckets = new Map<string, typeof points>()
  for (const p of points) { const key = Math.round(p.at.x) + ',' + Math.round(p.at.y); buckets.set(key, [...buckets.get(key) ?? [], p]) }
  const shifted = new Map<string, { from: Position; to: Position }>()
  for (const list of buckets.values()) {
    const members: (typeof points)[] = []
    for (const p of list) { const same = p.node ? members.find(m => m[0]!.node === p.node) : undefined; if (same) same.push(p); else members.push([p]) }
    if (members.length < 2) continue
    const d = nodeRadius(Math.max(...list.map(p => p.width))) * .9
    const angles = members.map(group => group.length === 1 ? group[0]!.angle : undefined)
    const own = angles.every((a, i) => a !== undefined && angles.every((b, j) => i === j || b !== undefined && Math.cos(a - b) < .8))
    members.forEach((group, k) => {
      const angle = own ? angles[k]! : -Math.PI / 2 + 2 * Math.PI * k / members.length
      for (const p of group) shifted.set(p.id + ':' + p.index, { from: p.at, to: { x: p.at.x + Math.cos(angle) * d, y: p.at.y + Math.sin(angle) * d } })
    })
  }
  return shifted
}
