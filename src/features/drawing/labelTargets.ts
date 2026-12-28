import type { DrawingLabel, DrawingShape, Position } from '@/domain/document/types'
import type { InkPath } from './inkGeometry'
import { distance, ellipseRing, outlinePoints, screenPoints, type Projection } from './shapeGeometry'
import { isOpen } from './curveGeometry'

/** How far, in screen px, the border of a target reaches out of its line. */
const margin = 5
/** Radius of the ring round a vertex that can take an angle label. */
const vertexRing = 9
/** Sides shorter than this on screen are left out: they cannot be aimed at, and from far away they would cover the figure. */
const shortestSide = 12

export interface LabelTarget { width: number; d: string }
const move = (points: Position[], closed: boolean) => 'M' + points.map(q => q.x + ',' + q.y).join('L') + (closed ? 'Z' : '')

/**
 * Where a label of the kind `tool` makes can go, as measureTarget and the click of ShapeSurface take it: sides, vertices, closed
 * or open figures or, for the text label, anything it sticks to. What already has its label is left out. One path per line
 * width, so many figures add few elements.
 */
export function labelTargets(tool: string, { shapes, labels, ink }: { shapes: DrawingShape[]; labels: DrawingLabel[]; ink: InkPath[] }, projection: Projection): LabelTarget[] {
  const paths = new Map<number, string[]>()
  const add = (width: number, d: string) => { const list = paths.get(width); if (list) list.push(d); else paths.set(width, [d]) }
  // What each figure already shows.
  const taken = new Set(labels.filter(l => l.owner).map(l => l.owner + ':' + (l.angle !== undefined ? 'angle' + l.angle + (l.angleOuter ? 'o' : 'i') : l.measure)))
  for (const s of shapes) {
    const line = s.radii ? ellipseRing(s, projection) : outlinePoints(s, projection), open = !s.radii && isOpen(s), wide = s.width + 2 * margin
    if (line.length < 2) continue
    if (tool === 'label') { add(wide, move(line, !open)); continue }
    if (tool === 'sideLabel' || tool === 'angleLabel') {
      if (s.radii || s.kind === 'curve') continue
      if (tool === 'angleLabel') {
        if (line.length < 3) continue
        line.forEach((v, i) => {
          if (open && (i === 0 || i === line.length - 1) || taken.has(s.id + ':angle' + i + 'i') && taken.has(s.id + ':angle' + i + 'o')) return
          add(margin, `M${v.x - vertexRing},${v.y}a${vertexRing},${vertexRing} 0 1 0 ${2 * vertexRing},0a${vertexRing},${vertexRing} 0 1 0 ${-2 * vertexRing},0`)
        })
        continue
      }
      const ends = open ? line : [...line, line[0]!]
      for (let i = 0; i + 1 < ends.length; i++) {
        const a = ends[i]!, b = ends[i + 1]!, long = distance(a, b)
        if (long < shortestSide || taken.has(s.id + ':' + i)) continue
        // Apart from the next one: each side is a target of its own.
        const k = Math.min(wide, long / 3) / long, dx = (b.x - a.x) * k, dy = (b.y - a.y) * k
        add(wide, move([{ x: a.x + dx, y: a.y + dy }, { x: b.x - dx, y: b.y - dy }], false))
      }
      continue
    }
    const kind = tool === 'areaLabel' ? 'area' : tool === 'perimeterLabel' ? 'perimeter' : 'length'
    if (open === (kind === 'length') && !taken.has(s.id + ':' + kind)) add(wide, move(line, !open))
  }
  if (tool === 'label') for (const path of ink) { const line = screenPoints(path, projection); if (line.length > 1) add(path.width + 2 * margin, move(line, false)) }
  return [...paths].map(([width, d]) => ({ width, d: d.join('') }))
}
