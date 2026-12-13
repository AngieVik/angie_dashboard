import type { DrawingShape, Position } from '@/domain/document/types'
import { ellipseRing, outlinePoints, type Projection } from './shapeGeometry'
import { isOpen } from './curveGeometry'
import { fillable } from './shapeStyle'

/** One compound path's fill: every closed figure of it as one ring, filled even-odd (a ring inside another makes a hole). */
export interface CompoundFill { id: string; first: string; fill: string; opacity: number; rings: Position[][] }

/** Compound paths (two figures or more) whose figures are filled; each figure then draws its line only. */
export function compoundFills(shapes: DrawingShape[], projection: Projection): CompoundFill[] {
  const members = new Map<string, DrawingShape[]>()
  for (const s of shapes) if (s.compound) members.set(s.compound, [...members.get(s.compound) ?? [], s])
  const fills: CompoundFill[] = []
  for (const [id, list] of members) {
    const closed = list.filter(s => fillable(s) && (s.radii || !isOpen(s)))
    const style = closed.find(s => s.fill)
    if (list.length < 2 || !style?.fill) continue
    fills.push({ id, first: list[0]!.id, fill: style.fill, opacity: style.fillOpacity ?? 1,
      rings: closed.map(s => s.radii ? ellipseRing(s, projection) : outlinePoints(s, projection)) })
  }
  return fills
}
/** Whether a figure's fill is drawn by its compound path. */
export const filledByCompound = (s: DrawingShape, fills: CompoundFill[]) => Boolean(s.compound) && fills.some(f => f.id === s.compound)
/** SVG path of the rings (screen px), for fill-rule even-odd. */
export const ringsPath = (rings: Position[][]) => rings.filter(r => r.length > 2).map(r => 'M' + r.map(p => `${+p.x.toFixed(2)} ${+p.y.toFixed(2)}`).join('L') + 'Z').join('')
