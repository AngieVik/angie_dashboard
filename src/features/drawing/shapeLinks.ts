import type { DrawingShape, Position } from '@/domain/document/types'

/** Figures whose points can be unified with others: lines and polygons (a rectangle becomes a polygon when joined). */
export const linkable = (s: DrawingShape) => !s.radii && (s.kind === 'line' || s.kind === 'polygon' || s.kind === 'rectangle')
/** Figures that can be joined by their points: those, circles by their centre and curves by their anchors. */
export const joinable = (s: DrawingShape) => linkable(s) || Boolean(s.radii) || s.kind === 'curve'
export const nodeOf = (s: DrawingShape, index: number) => s.nodes?.[index] ?? null

/** The circle with these unified points on its circumference (the field goes away when none is). */
export function withRing(s: DrawingShape, ring: string[]): DrawingShape {
  const next = { ...s }
  if (ring.length) next.ring = [...new Set(ring)]
  else delete next.ring
  return next
}
/** The circle with these edge contacts (the field goes away when none is). */
export function withContacts(s: DrawingShape, contacts: { node: string; angle: number }[]): DrawingShape {
  const next = { ...s }
  if (contacts.length) next.contacts = contacts
  else delete next.contacts
  return next
}
/** The figure with these unified points (the field goes away when none is). */
export function withNodes(s: DrawingShape, nodes: (string | null)[]): DrawingShape {
  const next = { ...s }
  if (nodes.some(Boolean)) next.nodes = nodes
  else delete next.nodes
  return next
}
/** Keeps the unified points in step when points are removed and inserted at `index` (new points are on their own). */
export function spliceNodes(s: DrawingShape, index: number, remove: number, insert = 0): DrawingShape {
  if (!s.nodes) return s
  const nodes = [...s.nodes]
  while (nodes.length < s.points.length + remove - insert) nodes.push(null)
  nodes.splice(index, remove, ...Array<null>(insert).fill(null))
  return withNodes(s, nodes)
}
/** Points from `from` to `to` (inclusive) of a figure, with their unified points. */
export function sliceNodes(s: DrawingShape, from: number, to: number) { return s.nodes ? s.nodes.slice(from, to + 1) : [] }

const same = (a: Position | undefined, b: Position | undefined) => !!a && !!b && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9

/** Whether point `index` of `s` is somewhere else than before the edit (`was`; points put in or taken out move the numbers along). */
export function pointMoved(was: DrawingShape | undefined, s: DrawingShape, index: number) {
  if (!was) return true
  const shift = Math.abs(s.points.length - was.points.length)
  return !was.points.slice(Math.max(0, index - shift), index + shift + 1).some(q => same(q, s.points[index]))
}
/** After an edit: every unified point takes the place of the one that moved (any of them), and ids left with a single
 * point go away. `before` are the figures as they were; figures that do not change are returned as they are. */
export function syncLinks(next: DrawingShape[], before: DrawingShape[]): DrawingShape[] {
  // A circle's unified points on its circumference are members with no point of their own (index -1): shapeRing places them.
  const members = new Map<string, { shape: number; index: number }[]>()
  next.forEach((s, shape) => s.nodes?.forEach((id, index) => { if (id && index < s.points.length) members.set(id, [...members.get(id) ?? [], { shape, index }]) }))
  next.forEach((s, shape) => s.ring?.forEach(id => members.set(id, [...members.get(id) ?? [], { shape, index: -1 }])))
  if (!members.size && !next.some(s => s.nodes)) return next
  const old = new Map(before.map(s => [s.id, s]))
  const points = next.map(s => s.points), nodes = next.map(s => s.nodes), rings = next.map(s => s.ring)
  const touched = new Set<number>()
  for (const [id, all] of members) {
    if (all.length < 2) {
      for (const { shape, index } of all) {
        if (index < 0) rings[shape] = rings[shape]!.filter(node => node !== id)
        else { nodes[shape] = [...nodes[shape]!]; nodes[shape]![index] = null }
        touched.add(shape)
      }
      continue
    }
    const list = all.filter(({ index }) => index >= 0)
    if (list.length < 2) continue
    // The point that moved leads. A point only joined now, still in its place, leads when none moved: before, one that came along
    // with the dropped point took every point back to where it was (Angie, 25-12: «efecto repelente»).
    const moved = list.find(({ shape, index }) => pointMoved(old.get(next[shape]!.id), next[shape]!, index))
      ?? list.find(({ shape, index }) => nodeOf(old.get(next[shape]!.id)!, index) !== id)
    const at = moved ? points[moved.shape]![moved.index]! : points[list[0]!.shape]![list[0]!.index]!
    for (const { shape, index } of list) {
      if (same(points[shape]![index], at)) continue
      points[shape] = [...points[shape]!]; points[shape]![index] = at; touched.add(shape)
    }
  }
  for (const s of next) if (s.nodes && s.nodes.length !== s.points.length) touched.add(next.indexOf(s))
  if (!touched.size) return next
  return next.map((s, i) => touched.has(i) ? withRing(withNodes({ ...s, points: points[i]! }, (nodes[i] ?? []).slice(0, s.points.length)), rings[i] ?? []) : s)
}

/** Unifies point `a.index` of figure `a.id` with point `b.index` of figure `b.id` (and with whatever either was already unified with). */
export function link(shapes: DrawingShape[], a: { id: string; index: number }, b: { id: string; index: number }): DrawingShape[] {
  const sa = shapes.find(s => s.id === a.id), sb = shapes.find(s => s.id === b.id)
  if (!sa || !sb) return shapes
  const id = nodeOf(sb, b.index) ?? nodeOf(sa, a.index) ?? crypto.randomUUID()
  const merge = [nodeOf(sa, a.index), nodeOf(sb, b.index)].filter((n): n is string => !!n && n !== id)
  return shapes.map(s => {
    const own = s.points.map((_, i) => (s.id === a.id && i === a.index) || (s.id === b.id && i === b.index))
    if (s.ring?.some(n => merge.includes(n))) s = withRing(s, s.ring.map(n => merge.includes(n) ? id : n))
    if (!own.some(Boolean) && !s.nodes?.some(n => n && merge.includes(n))) return s
    const nodes = s.points.map((_, i) => own[i] ? id : (n => n && merge.includes(n) ? id : n)(nodeOf(s, i)))
    return withNodes(s.kind === 'rectangle' ? { ...s, kind: 'polygon' } : s, nodes)
  })
}
/** Takes point `index` of figure `id` out of its unified point; the rest stay together. */
export function unlinkPoint(shapes: DrawingShape[], id: string, index: number) {
  return shapes.map(s => s.id === id && nodeOf(s, index) ? withNodes(s, s.points.map((_, i) => i === index ? null : nodeOf(s, i))) : s)
}
/** Separates every point unified at `node`: each figure keeps its own end there. */
export function unlinkNode(shapes: DrawingShape[], node: string) {
  return shapes.map(s => s.contacts?.some(c => c.node === node) ? withContacts(s, s.contacts.filter(c => c.node !== node))
    : s.ring?.includes(node) ? withRing(s, s.ring.filter(id => id !== node))
    : s.nodes?.includes(node) ? withNodes(s, s.points.map((_, i) => nodeOf(s, i) === node ? null : nodeOf(s, i))) : s)
}
/** Figures joined to this one through unified points or combined with it in a compound path, itself included (one figure). */
export function connected(shapes: DrawingShape[], id: string): Set<string> {
  const found = new Set([id]), queue = [id]
  while (queue.length) {
    const current = queue.shift(), s = shapes.find(item => item.id === current)
    const joints = (f: DrawingShape) => [...f.nodes ?? [], ...f.ring ?? [], ...(f.contacts ?? []).map(c => c.node)]
    for (const other of shapes) if (!found.has(other.id) && s && ((s.compound && other.compound === s.compound) || joints(s).some(node => node && joints(other).includes(node)))) {
      found.add(other.id); queue.push(other.id)
    }
  }
  return found
}
/** Figures a compound path can hold: lines, polygons, rectangles, curves, circles and ellipses. */
export const combinable = (s: DrawingShape) => linkable(s) || s.kind === 'curve' || Boolean(s.radii)
/** The figures of the compound path of `id`, itself included: for the Selector they are one object (unified points are not). */
export function compoundOf(shapes: DrawingShape[], id: string): Set<string> {
  const s = shapes.find(item => item.id === id)
  return new Set(s?.compound ? shapes.filter(item => item.compound === s.compound).map(item => item.id) : [id])
}
/** The style a compound path shares (one for all its figures). */
const compoundStyle = (s: DrawingShape) => ({ color: s.color, width: s.width, strokeOpacity: s.strokeOpacity, fill: s.fill, fillOpacity: s.fillOpacity, dash: s.dash })
const sameStyle = (a: DrawingShape, b: DrawingShape) => JSON.stringify(compoundStyle(a)) === JSON.stringify(compoundStyle(b))
const styled = (s: DrawingShape, style: DrawingShape): DrawingShape => {
  const next: DrawingShape = { ...s, color: style.color, width: style.width }
  for (const key of ['strokeOpacity', 'fill', 'fillOpacity', 'dash'] as const) { if (style[key] === undefined) delete next[key]; else (next as unknown as Record<string, unknown>)[key] = style[key] }
  return next
}
/** Combines `ids` into one compound path with the style of `style` (colour, width, fill, dash): one object, filled even-odd. */
export function combine(shapes: DrawingShape[], ids: Set<string>, style: DrawingShape): DrawingShape[] {
  const chosen = shapes.filter(s => ids.has(s.id) && combinable(s))
  if (chosen.length < 2 && !chosen.some(s => s.compound)) return shapes
  const id = chosen.find(s => s.compound)?.compound ?? crypto.randomUUID(), old = new Set(chosen.map(s => s.compound).filter(Boolean))
  return shapes.map(s => ids.has(s.id) && combinable(s) || (s.compound && old.has(s.compound)) ? { ...styled(s, style), compound: id } : s)
}
/** After an edit, a compound path whose figures differ in style takes the style of the one that changed. */
export function syncCompounds(next: DrawingShape[], before: DrawingShape[]): DrawingShape[] {
  if (!next.some(s => s.compound)) return next
  const old = new Map(before.map(s => [s.id, s])), styles = new Map<string, DrawingShape>()
  for (const s of next) {
    if (!s.compound) continue
    const was = old.get(s.id)
    if (!styles.has(s.compound) || (was && !sameStyle(was, s))) styles.set(s.compound, s)
  }
  return next.map(s => { const style = s.compound && styles.get(s.compound); return style && style !== s && !sameStyle(style, s) ? styled(s, style) : s })
}
/** Takes apart the compound paths of `ids`: each figure is on its own again (unified points stay). */
export function separate(shapes: DrawingShape[], ids: Set<string>): DrawingShape[] {
  const gone = new Set(shapes.filter(s => ids.has(s.id) && s.compound).map(s => s.compound))
  return shapes.map(s => s.compound && gone.has(s.compound) ? (({ compound: _compound, ...rest }) => rest)(s) : s)
}
const isOpenShape = (s: DrawingShape) => !s.radii && (s.kind === 'line' || (s.kind === 'curve' && s.points.length % 3 === 1))
/** Name of a selection that is one figure made of several lines and polygons: multipolygon when all are closed. */
export function figureName(shapes: DrawingShape[], ids: string[]): string | null {
  const chosen = shapes.filter(s => ids.includes(s.id))
  if (chosen.length < 2 || chosen.length !== ids.length || !chosen.every(combinable)) return null
  const figure = compoundOf(shapes, chosen[0]!.id)
  if (figure.size !== chosen.length || !chosen.every(s => figure.has(s.id))) return null
  return chosen.every(s => !isOpenShape(s)) ? 'Multipolígono' : 'Trazo compuesto'
}
