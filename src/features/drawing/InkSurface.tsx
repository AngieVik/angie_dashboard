import { useEffect, useMemo, useRef, useState } from 'react'
import type { DrawingObjects, DrawingShape, Position } from '@/domain/document/types'
import type { InkPath, InkChanges, InkPiece } from './inkGeometry'
import { eraseInk, sweptShapes } from './eraseInk'
import { sweptOver, withoutVertices } from './vertexErase'
import { cutPartners, cutPoint, cutPolyline, cutShape, nearestOnPolyline } from './scissors'
import { distance, groupVisible, shapeScale, offset, direction, placePoints, refitTilted, screenPoints, tiltedFrame, translated, turned, type Frame, type Projection } from './shapeGeometry'
import { setGrabbing } from '@/components/iconCursors'
import { RotateHandle, ScaleFrame, SelectionBox, type Turn } from './SelectionBox'
import styles from './drawing.module.css'

export function InkSurface({ mode, eraserWidth, projection, paths, objects, selected, select, selection, selectMany, preview, commit, clear, rotate, onGhost }: {
  mode: 'select' | 'eraser' | 'scissors'; eraserWidth: number; projection: Projection; paths: InkPath[]; objects: DrawingObjects; selected: string | null
  select: (id: string | null) => void; selection: string[]; selectMany: (ids: string[]) => void; preview: (changes: InkChanges) => void
  commit: (changes: InkChanges, translation?: Position) => void; clear: () => void
  /** Turns the selected stroke around a screen point, in degrees clockwise. */
  rotate?: (center: Position, deg: number) => void
  /** Ids being moved or turned: the module shows their old version faded. */
  onGhost?: (ids: string[]) => void
}) {
  const node = useRef<HTMLDivElement>(null)
  // The width selector sets the eraser diameter in screen pixels.
  const eraserRadius = Math.max(1, eraserWidth / 2)
  const gesture = useRef<{ id: number; start: Position; path: InkPath } | null>(null)
  // The eraser sweeps a circle: strokes lose what it passes over, figures go when it touches their line.
  const sweep = useRef<{ id: number; last: Position; pieces: Map<string, InkPiece[]>; changed: Set<string>; shapes: Set<string>; vertices: Map<string, Set<number>> } | null>(null)
  const [pointer, setPointer] = useState<Position | null>(null)
  const nextPointer = useRef<Position | null>(null)
  // A stroke being moved or turned is drawn here in its new place; the module fades the old one.
  const [shift, setShift] = useState<Position | null>(null), [turning, setTurning] = useState<Turn | null>(null)
  // A stroke being resized from its frame, in its new size.
  const [scaled, setScaled] = useState<InkPath | null>(null)
  const moving = (shift || turning || scaled) && paths.find(path => path.id === selected), ghostKey = moving ? moving.id : ''
  useEffect(() => { onGhost?.(ghostKey ? [ghostKey] : []) }, [ghostKey, onGhost])
  function point(e: React.PointerEvent) {
    const el = node.current!, rect = el.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * el.clientWidth / rect.width, y: (e.clientY - rect.top) * el.clientHeight / rect.height }
  }
  useEffect(() => () => setGrabbing(false), [])
  function cancel() { setGrabbing(false); gesture.current = null; sweep.current = null; setShift(null); clear() }
  function erase(to: Position) {
    const s = sweep.current!, from = s.last
    s.last = to
    let touched = false
    for (const path of paths) {
      const pieces = s.pieces.get(path.id)
      if (!pieces?.length) continue
      let hit = false
      const next = pieces.flatMap(piece => {
        const parts = eraseInk(piece.points, from, to, eraserRadius + path.width / 2)
        if (!parts) return [piece]
        hit = true
        return parts.map((points, i) => ({ id: i === 0 ? piece.id : crypto.randomUUID(), points }))
      })
      if (hit) { s.pieces.set(path.id, next); s.changed.add(path.id); touched = true }
    }
    // A point it passes over goes (a line left with one point, or a circle's centre, takes its figure); the line elsewhere takes the figure.
    for (const shape of objects.shapes ?? []) {
      if (!groupVisible(objects, shape.id) || s.shapes.has(shape.id)) continue
      screenPoints(shape, projection).forEach((q, i) => {
        if (shape.kind === 'curve' && i % 3 !== 0) return
        if (!sweptOver(q, from, to, eraserRadius + Math.max(4, shape.width / 2))) return
        const set = s.vertices.get(shape.id) ?? new Set<number>()
        if (!set.has(i)) { set.add(i); s.vertices.set(shape.id, set); touched = true }
      })
    }
    for (const id of sweptShapes(objects, from, to, eraserRadius, projection)) if (!s.shapes.has(id) && !s.vertices.has(id)) { s.shapes.add(id); touched = true }
    if (touched) preview(changes())
  }
  function changes(): InkChanges {
    const s = sweep.current!
    const reduced = [...s.vertices].map(([id, indices]) => {
      const shape = objects.shapes?.find(item => item.id === id), next = shape && withoutVertices(shape, indices)
      return [id, next ? [{ id, points: [], shape: next }] : []] as const
    })
    return new Map([...[...s.changed].map(id => [id, s.pieces.get(id)!] as const), ...[...s.shapes].map(id => [id, [] as InkPiece[]] as const), ...reduced])
  }
  // Tijera: the screen points and box of every stroke and figure, worked out once per change (not at each pointer move).
  const cuttable = useMemo(() => {
    if (mode !== 'scissors') return null
    const box = (points: Position[], pad: number) => points.reduce((b, q) => ({ left: Math.min(b.left, q.x - pad), right: Math.max(b.right, q.x + pad),
      top: Math.min(b.top, q.y - pad), bottom: Math.max(b.bottom, q.y + pad) }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity })
    return {
      paths: paths.map(path => { const points = screenPoints(path, projection); return { path, points, box: box(points, path.width / 2) } }),
      // A circle's box: its centre with its largest radius each way.
      shapes: (objects.shapes ?? []).filter(shape => groupVisible(objects, shape.id)).map(shape => {
        const points = screenPoints(shape, projection), c = points[0]
        return { shape, box: shape.radii && c ? box([c], Math.max(shape.radii.x, shape.radii.y) * shapeScale(shape, projection) + shape.width / 2) : box(points, shape.width / 2) }
      }),
    }
  }, [mode, paths, objects, projection])
  const inside = (b: { left: number; right: number; top: number; bottom: number }, p: Position, radius: number) =>
    p.x >= b.left - radius && p.x <= b.right + radius && p.y >= b.top - radius && p.y <= b.bottom + radius
  // Tijera: the stroke or figure whose line passes nearest to `p` (within 8 px, 16 by touch) and where it would be cut.
  function cutAt(p: Position, radius: number) {
    let best: { at: Position; d: number; cut: () => InkChanges | null } | null = null
    for (const { path, points, box } of cuttable?.paths ?? []) {
      if (!inside(box, p, radius)) continue
      const near = nearestOnPolyline(points, false, p), reach = radius + path.width / 2
      if (near.d <= reach && (!best || near.d < best.d)) best = { at: near.at, d: near.d, cut: () => {
        const parts = cutPolyline(points, p)
        return parts && new Map([[path.id, [{ id: path.id, points: parts[0] }, { id: crypto.randomUUID(), points: parts[1] }]]])
      } }
    }
    for (const { shape, box } of cuttable?.shapes ?? []) {
      if (!inside(box, p, radius)) continue
      const near = cutPoint(shape, p, projection), reach = radius + shape.width / 2
      if (near.d <= reach && (!best || near.d < best.d)) best = { at: near.at, d: near.d, cut: () => {
        const all = objects.shapes ?? [], parts = cutShape(shape, p, projection, undefined, all)
        if (!parts) return null
        const piece = (part: DrawingShape) => ({ id: part.id, points: screenPoints(part, projection), shape: part })
        const changes: InkChanges = new Map([[shape.id, parts.map(piece)]])
        for (const item of cutPartners(shape, all)) changes.set(item.id, [piece(item)])
        return changes
      } }
    }
    return best
  }
  function translate(path: InkPath, delta: Position): InkChanges {
    return new Map([[path.id, [{ id: path.id, points: screenPoints(path, projection).map(p => offset(p, delta.x, delta.y)) }]]])
  }
  // The stroke's frame turns with it.
  function stretch(path: InkPath, next: Frame) {
    const points = screenPoints(path, projection), angle = path.rotation ?? 0
    return refitTilted(points, angle, tiltedFrame(points, angle), next)
  }
  // The mark only shows where a click would cut (not on an end).
  const cutting = mode === 'scissors', cutMark = cutting && pointer ? (() => { const best = cutAt(pointer, 8); return best?.cut() ? best : null })() : null
  return <div data-ink-surface data-tool={mode} ref={node} className={styles.ink} style={{ pointerEvents: mode === 'eraser' || cutting ? 'auto' : 'none', cursor: mode === 'eraser' ? 'none' : cutting ? (cutMark ? 'pointer' : 'crosshair') : undefined }} tabIndex={-1}
    onKeyDown={e => { if (e.key === 'Escape' && (gesture.current || sweep.current)) cancel() }}
    onPointerLeave={() => { nextPointer.current = null; setPointer(null) }}
    onPointerDown={e => {
      if (!e.isPrimary) { cancel(); return }
      if (e.button !== 0) return
      // Tijera: a click cuts the stroke or figure under it.
      if (cutting) {
        e.preventDefault(); e.stopPropagation(); e.currentTarget.focus({ preventScroll: true })
        const done = cutAt(point(e), e.pointerType === 'touch' ? 16 : 8)?.cut()
        if (done) { commit(done); setPointer(null) }
        return
      }
      if (mode === 'eraser') {
        e.preventDefault(); e.stopPropagation(); e.currentTarget.focus({ preventScroll: true })
        const start = point(e)
        sweep.current = { id: e.pointerId, last: start, changed: new Set(), shapes: new Set(), vertices: new Map(),
          pieces: new Map(paths.map(path => [path.id, [{ id: path.id, points: screenPoints(path, projection) }]])) }
        e.currentTarget.setPointerCapture(e.pointerId); setPointer(start); erase(start); return
      }
      const id = (e.target as Element).closest('[data-ink]')?.getAttribute('data-ink')
      const path = paths.find(p => p.id === id)
      if (!path) return
      e.preventDefault(); e.stopPropagation(); e.currentTarget.focus({ preventScroll: true })
      // Ctrl + click adds the stroke to the selection or takes it out.
      if (e.ctrlKey || e.metaKey) {
        selectMany(selection.includes(path.id) ? selection.filter(id => id !== path.id) : [...selection, path.id]); return
      }
      // Pressing the stroke selects it and dragging it moves it.
      const start = point(e)
      gesture.current = { id: e.pointerId, start, path }; setGrabbing(true); e.currentTarget.setPointerCapture(e.pointerId)
      select(path.id)
    }} onPointerMove={e => {
      // The Tijera mark follows the pointer once per frame.
      if (cutting) {
        if (e.pointerType === 'touch') return
        const p = point(e), first = !nextPointer.current
        nextPointer.current = p
        if (first) requestAnimationFrame(() => { setPointer(nextPointer.current); nextPointer.current = null })
        return
      }
      if (mode === 'eraser') {
        const p = point(e)
        setPointer(p)
        if (sweep.current?.id === e.pointerId) { e.stopPropagation(); erase(p) }
        return
      }
      const g = gesture.current
      if (!g || g.id !== e.pointerId) return
      e.stopPropagation()
      const p = point(e)
      if (distance(g.start, p) >= 3) setShift({ x: p.x - g.start.x, y: p.y - g.start.y })
    }} onPointerUp={e => {
      const s = sweep.current
      if (s?.id === e.pointerId) {
        e.stopPropagation()
        const done = changes()
        if (done.size) { commit(done); if (selected && done.get(selected)?.length === 0) select(null) }
        cancel(); return
      }
      const g = gesture.current
      if (!g || g.id !== e.pointerId) return
      e.stopPropagation()
      const p = point(e)
      if (distance(g.start, p) >= 3) {
        const delta = { x: p.x - g.start.x, y: p.y - g.start.y }
        commit(translate(g.path, delta), delta)
      }
      cancel()
    }} onLostPointerCapture={() => { if (gesture.current || sweep.current) cancel() }} onPointerCancel={cancel}>
    {mode === 'eraser' ? pointer && <svg width="100%" height="100%" className={styles.inkPaths} aria-hidden="true">
      <circle cx={pointer.x} cy={pointer.y} r={eraserRadius} fill="var(--color-accent)" fillOpacity={0.18} stroke="var(--color-accent)" />
    </svg> : cutting ? cutMark && <svg width="100%" height="100%" className={styles.inkPaths} aria-hidden="true">
      {/* Where the Tijera would cut, marked like a magnet point. */}
      <g className={styles.snapRing} pointerEvents="none">{[styles.snapOutline, styles.snapLine].map(c => <circle key={c} className={c} cx={cutMark.at.x} cy={cutMark.at.y} r={6} />)}</g>
    </svg> :
      <svg width="100%" height="100%" className={styles.inkPaths}>{paths.map(path => {
        const pts = screenPoints(path, projection), first = pts[0]
        if (!first) return null
        const dot = pts.every(p => p.x === first.x && p.y === first.y)
        if (dot) return <g key={path.id} data-ink={path.id}><circle cx={first.x} cy={first.y} r={Math.max(4, path.width / 2)} fill="transparent" pointerEvents="all" />
          {selected === path.id && <SelectionBox points={pts} padding={path.width / 2 + 4} />}</g>
        const points = pts.map(p => p.x + ',' + p.y).join(' ')
        return <g key={path.id} data-ink={path.id}><polyline points={points} fill="none" stroke="transparent" strokeWidth={Math.max(path.width, 8)} pointerEvents="stroke" />
          {selected === path.id && <>{!turning && <ScaleFrame frame={tiltedFrame(scaled ? screenPoints(scaled, projection) : pts, path.rotation ?? 0)} angle={path.rotation ?? 0}
              padding={path.width / 2 + 4} shiftCorner="ratio"
              onScale={next => setScaled(next && placePoints(path, stretch(path, next), projection))}
              onCommit={next => commit(new Map([[path.id, [{ id: path.id, points: stretch(path, next) }]]]))} />}
            {rotate && !shift && !scaled && <RotateHandle points={frameCorners(tiltedFrame(pts, path.rotation ?? 0))} tilt={path.rotation ?? 0} padding={path.width / 2 + 4}
              base={direction(pts, true)} onTurn={setTurning} onRotate={rotate} />}</>}</g>
      })}
      {moving && shift && <InkPreview path={translated(moving, shift, projection)} projection={projection} />}
      {moving && scaled && <InkPreview path={scaled} projection={projection} />}
      {moving && turning && <InkPreview path={turned(moving, turning.center, turning.angle, projection)} projection={projection} />}</svg>}
  </div>
}

const frameCorners = (f: Frame) => [{ x: f.left, y: f.top }, { x: f.right, y: f.bottom }]

// A stroke drawn in its new place while it moves or turns, with its own colour and width in screen pixels.
export function InkPreview({ path, projection }: { path: InkPath; projection: Projection }) {
  const pts = screenPoints(path, projection), first = pts[0]
  if (!first) return null
  if (pts.every(p => p.x === first.x && p.y === first.y)) return <circle cx={first.x} cy={first.y} r={path.width / 2} fill={path.color} pointerEvents="none" />
  return <polyline points={pts.map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke={path.color} strokeWidth={path.width}
    strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
}
