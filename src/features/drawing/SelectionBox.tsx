import { Move, RotateCw } from 'lucide-react'
import { useRef, useState, type PointerEvent, type SVGAttributes } from 'react'
import type { Position } from '@/domain/document/types'
import { turn } from './shapeGeometry'
import styles from './drawing.module.css'

const moveSize = 20, moveHit = 12
function box(points: Position[]) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (const p of points) { left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y) }
  return { left, right, top, bottom }
}
// Move and rotate handles sit side by side below the bottom right corner of the selection box: rotate on the corner, move to its left.
const cornerGap = 12, handleStep = 24
function corner(points: Position[], padding: number) {
  const { right, bottom } = box(points)
  return { x: right + padding + cornerGap, y: bottom + padding + cornerGap }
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

// Move handle beside the rotate one; the caller marks it as part of the object.
export function MoveHandle({ points, padding, ...props }: { points: Position[]; padding: number } & Omit<SVGAttributes<SVGGElement>, 'points'>) {
  if (!points.length) return null
  const at = corner(points, padding), cx = at.x - handleStep, cy = at.y
  return <g {...props} data-move className={styles.moveHandle} pointerEvents="all" aria-label="Mover">
    <circle cx={cx} cy={cy} r={moveHit} fill="transparent" />
    <Move x={cx - moveSize / 2} y={cy - moveSize / 2} width={moveSize} height={moveSize} pointerEvents="none" />
  </g>
}

export interface Turn { center: Position; angle: number }
const rotateSize = 16, rotateHit = 10, rotateStep = 15
const degrees = (p: Position, c: Position) => Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI
// Free rotation handle below the bottom right corner of the selection box. While it turns, the box follows the pointer
// and onTurn lets the caller draw the turned objects. Shift snaps the object's own direction (base, in degrees)
// to steps of 15° from the screen axes, so it can always get back square. The caller stores the turn on release.
export function RotateHandle({ points, padding, base = 0, onTurn, onRotate }: {
  points: Position[]; padding: number; base?: number; onTurn: (turn: Turn | null) => void; onRotate: (center: Position, deg: number) => void
}) {
  const [angle, setAngle] = useState<number | null>(null)
  const drag = useRef<{ id: number; start: number } | null>(null)
  if (!points.length) return null
  const { left, right, top, bottom } = box(points)
  const c = { x: (left + right) / 2, y: (top + bottom) / 2 }, a = angle ?? 0
  const frame = [{ x: left - padding, y: top - padding }, { x: right + padding, y: top - padding }, { x: right + padding, y: bottom + padding }, { x: left - padding, y: bottom + padding }]
  const handle = turn(corner(points, padding), c, a)
  function at(e: PointerEvent<SVGGElement>) {
    const svg = e.currentTarget.ownerSVGElement!, rect = svg.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * svg.clientWidth / rect.width, y: (e.clientY - rect.top) * svg.clientHeight / rect.height }
  }
  function end(e: PointerEvent<SVGGElement>, commit: boolean) {
    if (drag.current?.id !== e.pointerId) return
    e.stopPropagation(); drag.current = null; setAngle(null); onTurn(null)
    if (commit && angle && Math.abs(angle) >= .1) onRotate(c, angle)
  }
  const list = frame.map(q => turn(q, c, a)).map(q => q.x + ',' + q.y).join(' ')
  return <>
    {angle !== null && <g className={styles.selectionBox} pointerEvents="none">
      <polygon className={styles.guideOutline} fill="none" points={list} />
      <polygon className={styles.guide} fill="none" points={list} />
    </g>}
    <g data-rotate className={styles.moveHandle + ' ' + styles.rotateHandle} pointerEvents="all" aria-label="Girar"
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return
        e.preventDefault(); e.stopPropagation()
        drag.current = { id: e.pointerId, start: degrees(at(e), c) }; setAngle(0); onTurn({ center: c, angle: 0 }); e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e => {
        const g = drag.current
        if (g?.id !== e.pointerId) return
        e.stopPropagation()
        const raw = ((degrees(at(e), c) - g.start + 540) % 360) - 180
        const next = e.shiftKey ? Math.round((base + raw) / rotateStep) * rotateStep - base : raw
        setAngle(next); onTurn({ center: c, angle: next })
      }}
      onPointerUp={e => end(e, true)} onPointerCancel={e => end(e, false)} onLostPointerCapture={e => end(e, false)}>
      <circle cx={handle.x} cy={handle.y} r={rotateHit} fill="transparent" />
      <RotateCw x={handle.x - rotateSize / 2} y={handle.y - rotateSize / 2} width={rotateSize} height={rotateSize} pointerEvents="none" />
    </g>
  </>
}
