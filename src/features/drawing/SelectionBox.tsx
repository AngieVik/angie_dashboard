import { useRef, useState, type PointerEvent } from 'react'
import type { Position } from '@/domain/document/types'
import { setGrabbing } from '@/components/iconCursors'
import { turn, type Frame } from './shapeGeometry'
import styles from './drawing.module.css'

function box(points: Position[]) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (const p of points) { left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y) }
  return { left, right, top, bottom }
}
export type FlipAxis = 'x' | 'y'
// Selection mark: the box around the object with its central x and y axes.
export function SelectionBox({ points, padding }: { points: Position[]; padding: number }) {
  if (!points.length) return null
  let { left, right, top, bottom } = box(points)
  left -= padding; right += padding; top -= padding; bottom += padding
  const cx = (left + right) / 2, cy = (top + bottom) / 2
  const frame = <rect x={left} y={top} width={right - left} height={bottom - top} />
  const axes = <><line x1={left} y1={cy} x2={right} y2={cy} /><line x1={cx} y1={top} x2={cx} y2={bottom} /></>
  return <g className={styles.selectionBox} pointerEvents="none">
    <g className={styles.guideOutline}>{frame}</g>
    <g className={styles.guide}>{frame}</g>
    <g className={styles.guideAxes}><g className={styles.guideOutline}>{axes}</g><g className={styles.guide}>{axes}</g></g>
  </g>
}

export interface Turn { center: Position; angle: number }
const rotateStep = 15, arcRadius = 10, arcSpan = 45 * Math.PI / 180
const degrees = (p: Position, c: Position) => Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI
// Resize cursor of a scale handle, by where it lies from the centre on screen (also when the frame is tilted): a diagonal
// for a corner, vertical lines for a left or right side, horizontal lines for a top or bottom side.
function resizeCursor(p: Position, c: Position, corner: boolean) {
  const dx = p.x - c.x, dy = p.y - c.y
  if (corner) return dx * dy < 0 ? 'var(--cursor-resize-nesw, nesw-resize)' : 'var(--cursor-resize-nwse, nwse-resize)'
  return Math.abs(dx) >= Math.abs(dy) ? 'var(--cursor-resize-x, ew-resize)' : 'var(--cursor-resize-y, ns-resize)'
}
// Which screen corner a frame corner lies towards (also when the frame is tilted): its turning arrow cursor.
const turnCorner = (q: Position, c: Position) => (q.y < c.y ? 'top-' : 'bottom-') + (q.x < c.x ? 'left' : 'right')

/** A direction in degrees, from 0 to 359, whole when it is (Ctrl steps) and with one decimal otherwise. */
function formatTurn(deg: number) {
  const d = ((deg % 360) + 360) % 360, r = Math.round(d * 10) / 10
  return (Number.isInteger(r) ? String(r % 360) : r.toFixed(1).replace('.', ',')) + '°'
}

// Free rotation from a black arc around the outer side of each corner of the selection box, shown when the pointer is
// on the corner or the arc (drawing.module.css). While it turns, the box follows the pointer and onTurn lets the caller
// draw the turned objects. Ctrl snaps the object's own direction (base, in degrees) to steps of 15° from the screen
// axes, so it can always get back square. The caller stores the turn on release.
// tilt: the points are the frame of an object already turned by those degrees, so the frame and the arcs turn with it.
export function RotateHandle({ points, padding, base = 0, tilt = 0, onTurn, onRotate }: {
  points: Position[]; padding: number; base?: number; tilt?: number; onTurn: (turn: Turn | null) => void; onRotate: (center: Position, deg: number) => void
}) {
  const [angle, setAngle] = useState<number | null>(null)
  const drag = useRef<{ id: number; start: number } | null>(null)
  // The corner whose arc is being dragged: only that arc stays shown.
  const [held, setHeld] = useState<number | null>(null)
  if (!points.length) return null
  const { left, right, top, bottom } = box(points)
  const c = { x: (left + right) / 2, y: (top + bottom) / 2 }, a = angle ?? 0
  const frame = [{ x: left - padding, y: top - padding }, { x: right + padding, y: top - padding }, { x: right + padding, y: bottom + padding }, { x: left - padding, y: bottom + padding }]
  function at(e: PointerEvent<SVGGElement>) {
    const svg = e.currentTarget.ownerSVGElement!, rect = svg.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * svg.clientWidth / rect.width, y: (e.clientY - rect.top) * svg.clientHeight / rect.height }
  }
  function end(e: PointerEvent<SVGGElement>, commit: boolean) {
    if (drag.current?.id !== e.pointerId) return
    e.stopPropagation(); drag.current = null; setAngle(null); setHeld(null); onTurn(null); setGrabbing(false)
    if (commit && angle && Math.abs(angle) >= .1) onRotate(c, angle)
  }
  const turning = {
    onPointerDown: (e: PointerEvent<SVGGElement>) => {
      if (e.button !== 0 || !e.isPrimary) return
      e.preventDefault(); e.stopPropagation(); setGrabbing(true)
      drag.current = { id: e.pointerId, start: degrees(at(e), c) }; setAngle(0); setHeld(Number(e.currentTarget.dataset.turnArc)); onTurn({ center: c, angle: 0 }); e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent<SVGGElement>) => {
      const g = drag.current
      if (g?.id !== e.pointerId) return
      e.stopPropagation()
      const raw = ((degrees(at(e), c) - g.start + 540) % 360) - 180
      const next = (e.ctrlKey || e.metaKey) ? Math.round((base + raw) / rotateStep) * rotateStep - base : raw
      setAngle(next); onTurn({ center: c, angle: next })
    },
    onPointerUp: (e: PointerEvent<SVGGElement>) => end(e, true), onPointerCancel: (e: PointerEvent<SVGGElement>) => end(e, false),
    onLostPointerCapture: (e: PointerEvent<SVGGElement>) => end(e, false),
  }
  const corners = frame.map(q => turn(q, c, tilt + a))
  const list = corners.map(q => q.x + ',' + q.y).join(' ')
  // The arc of a corner: its outer side, 45° to each side of the diagonal.
  function arc(q: Position) {
    const phi = Math.atan2(q.y - c.y, q.x - c.x), from = phi - arcSpan, to = phi + arcSpan
    return `M${q.x + Math.cos(from) * arcRadius},${q.y + Math.sin(from) * arcRadius}A${arcRadius},${arcRadius} 0 0 1 ${q.x + Math.cos(to) * arcRadius},${q.y + Math.sin(to) * arcRadius}`
  }
  return <>
    {angle !== null && <g className={styles.selectionBox} pointerEvents="none">
      <polygon className={styles.guideOutline} fill="none" points={list} />
      <polygon className={styles.guide} fill="none" points={list} />
    </g>}
    {/* While turning, the object's direction in degrees beside the arc held, so the 15° steps of Ctrl are seen (Angie, 14-12). */}
    {angle !== null && held !== null && corners[held] && <text className={styles.rulerText} pointerEvents="none"
      x={corners[held]!.x + (corners[held]!.x >= c.x ? 14 : -14)} y={corners[held]!.y + (corners[held]!.y >= c.y ? 22 : -14)}
      style={{ textAnchor: corners[held]!.x >= c.x ? 'start' : 'end' }}>{formatTurn(base + a)}</text>}
    {corners.map((q, k) => <g key={k} data-rotate data-turn-arc={k} className={styles.turnArc} data-turning={held === k || undefined}
      pointerEvents="all" aria-label="Girar" style={{ cursor: `var(--cursor-turn-${turnCorner(q, c)}, pointer)` }} {...turning}>
      <path className={styles.turnArcOutline} d={arc(q)} pointerEvents="none" />
      <path className={styles.turnArcLine} d={arc(q)} pointerEvents="none" />
      <path className={styles.turnArcHit} d={arc(q)} />
    </g>)}
  </>
}

// Handles of the scale frame: the corners and then the middle of each side, as directions from the centre.
const scaleHandles = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]] as const
const handleHit = 8, minSide = 1
// Selection frame of one object with handles to resize it. A corner moves with the opposite corner fixed and a side
// with the opposite side fixed. Ctrl gives the perfect shape: equal sides (square, circle; shiftCorner 'square') or the
// same proportions (strokes, lines; 'ratio'); a corner keeps the opposite corner fixed and a side keeps the centre fixed.
// frame is the object's box before it is turned by angle around its centre; onScale previews each new box (null when
// it ends) and onCommit stores it. With `original` (width / height of an image as it came), Ctrl + Mayús goes back to it.
export function ScaleFrame({ frame, angle = 0, padding, shiftCorner, original, onScale, onCommit }: {
  frame: Frame; angle?: number; padding: number; shiftCorner: 'square' | 'ratio'; original?: number
  onScale: (next: Frame | null) => void; onCommit: (next: Frame) => void
}) {
  const drag = useRef<{ id: number; handle: number; start: Position; frame: Frame; center: Position; moved: boolean } | null>(null)
  const c = { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 }
  const l = frame.left - padding, r = frame.right + padding, t = frame.top - padding, b = frame.bottom + padding
  const at = (sx: number, sy: number) => turn({ x: sx < 0 ? l : sx > 0 ? r : c.x, y: sy < 0 ? t : sy > 0 ? b : c.y }, c, angle)
  const outline = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)].map(q => q.x + ',' + q.y).join(' ')
  const axes = <>{[[at(-1, 0), at(1, 0)], [at(0, -1), at(0, 1)]].map(([p, q], i) => <line key={i} x1={p!.x} y1={p!.y} x2={q!.x} y2={q!.y} />)}</>
  // The pointer in the frame's own axes.
  function local(e: PointerEvent<SVGGElement>, center: Position) {
    const svg = e.currentTarget.ownerSVGElement!, rect = svg.getBoundingClientRect()
    return turn({ x: (e.clientX - rect.left) * svg.clientWidth / rect.width, y: (e.clientY - rect.top) * svg.clientHeight / rect.height }, center, -angle)
  }
  /** Ctrl keeps the proportions; Ctrl + Mayús, those of the original (when there is one). */
  const keep = (e: PointerEvent<SVGGElement>) => (e.ctrlKey || e.metaKey) ? (e.shiftKey && original ? 'original' : 'ratio') : null
  function resize(g: NonNullable<typeof drag.current>, p: Position, shift: 'ratio' | 'original' | null): Frame {
    const d = { x: p.x - g.start.x, y: p.y - g.start.y }, [sx, sy] = scaleHandles[g.handle]!, f = g.frame
    if (!shift) {
      let { left, top, right, bottom } = f
      if (sx > 0) right = Math.max(left + minSide, right + d.x)
      if (sx < 0) left = Math.min(right - minSide, left + d.x)
      if (sy > 0) bottom = Math.max(top + minSide, bottom + d.y)
      if (sy < 0) top = Math.min(bottom - minSide, top + d.y)
      return { left, top, right, bottom }
    }
    const w0 = f.right - f.left, h0 = shift === 'original' && original ? (f.right - f.left) / original : f.bottom - f.top
    if (sx && sy) {
      // Corner: the opposite corner stays where it is.
      const ox = sx > 0 ? f.left : f.right, oy = sy > 0 ? f.top : f.bottom
      let w = Math.max(minSide, sx * ((sx > 0 ? f.right : f.left) + d.x - ox)), h = Math.max(minSide, sy * ((sy > 0 ? f.bottom : f.top) + d.y - oy))
      if (shiftCorner === 'square' && shift !== 'original') w = h = Math.max(w, h)
      else { const k = Math.max(w0 ? w / w0 : 0, h0 ? h / h0 : 0) || 1; w = w0 * k; h = h0 * k }
      return { left: sx > 0 ? ox : ox - w, right: sx > 0 ? ox + w : ox, top: sy > 0 ? oy : oy - h, bottom: sy > 0 ? oy + h : oy }
    }
    // Side: both sides move around the centre and the other axis follows.
    const across = sx ? Math.max(minSide, w0 + 2 * sx * d.x) : Math.max(minSide, (f.bottom - f.top) + 2 * sy * d.y)
    if (shift === 'original' && original) {
      const w = sx ? across : across * original, h = sx ? across / original : across
      return { left: g.center.x - w / 2, right: g.center.x + w / 2, top: g.center.y - h / 2, bottom: g.center.y + h / 2 }
    }
    const k = sx ? (w0 ? across / w0 : 1) : (h0 ? across / h0 : 1)
    const w = sx ? across : shiftCorner === 'square' ? across : w0 * k, h = sy ? across : shiftCorner === 'square' ? across : h0 * k
    return { left: g.center.x - w / 2, right: g.center.x + w / 2, top: g.center.y - h / 2, bottom: g.center.y + h / 2 }
  }
  function end(e: PointerEvent<SVGGElement>, commit: boolean) {
    const g = drag.current
    if (g?.id !== e.pointerId) return
    e.stopPropagation(); drag.current = null; onScale(null); setGrabbing(false)
    if (commit && g.moved) onCommit(resize(g, local(e, g.center), keep(e)))
  }
  return <>
    <g className={styles.selectionBox} pointerEvents="none">
      <polygon className={styles.guideOutline} points={outline} />
      <polygon className={styles.guide} points={outline} />
      <g className={styles.guideAxes}><g className={styles.guideOutline}>{axes}</g><g className={styles.guide}>{axes}</g></g>
    </g>
    {scaleHandles.map(([sx, sy], i) => {
      const p = at(sx, sy)
      return <g key={i} data-resize={i} pointerEvents="all" style={{ cursor: resizeCursor(p, c, sx !== 0 && sy !== 0) }}
        onPointerDown={e => {
          if (e.button !== 0 || !e.isPrimary) return
          e.preventDefault(); e.stopPropagation()
          drag.current = { id: e.pointerId, handle: i, start: local(e, c), frame, center: c, moved: false }; setGrabbing(true); e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e => {
          const g = drag.current
          if (g?.id !== e.pointerId) return
          e.stopPropagation()
          const q = local(e, g.center)
          if (!g.moved && Math.hypot(q.x - g.start.x, q.y - g.start.y) < 2) return
          g.moved = true; onScale(resize(g, q, keep(e)))
        }}
        onPointerUp={e => end(e, true)} onPointerCancel={e => end(e, false)} onLostPointerCapture={e => end(e, false)}>
        <circle cx={p.x} cy={p.y} r={5} className={styles.vertexHandle} />
        <rect className={styles.vertexTarget} style={{ cursor: 'inherit' }} x={p.x - handleHit} y={p.y - handleHit} width={handleHit * 2} height={handleHit * 2} fill="transparent" />
      </g>
    })}
  </>
}
