import type { SVGProps } from 'react'
import type { Position } from '@/domain/document/types'
import { nodeRadius, type NodeKind } from './nodeGeometry'
import styles from './drawing.module.css'

/** A node: the node colour with a ring of its line's colour (`color`); `chosen` in the selection colour. The ring grows inwards
 * (Angie, 25-12): the node keeps its size. */
export function NodeDot({ at, color, width, chosen, kind = 'circle', ...rest }: { at: Position; color?: string; width?: number; chosen: boolean; kind?: NodeKind } & SVGProps<SVGElement>) {
  const size = nodeRadius(width), ring = Math.max(1, size / 5) * 1.5, r = size + Math.max(1, size / 5) / 2 - ring / 2
  const props = { ...rest, className: styles.node, 'data-chosen': chosen || undefined, strokeWidth: ring, style: color ? { stroke: color } : undefined } as SVGProps<SVGElement>
  if (kind === 'square') return <rect {...props as SVGProps<SVGRectElement>} x={at.x - r * .9} y={at.y - r * .9} width={r * 1.8} height={r * 1.8} />
  if (kind === 'diamond') { const d = r * 1.25; return <polygon {...props as SVGProps<SVGPolygonElement>} points={`${at.x},${at.y - d} ${at.x + d},${at.y} ${at.x},${at.y + d} ${at.x - d},${at.y}`} /> }
  return <circle {...props as SVGProps<SVGCircleElement>} cx={at.x} cy={at.y} r={r} />
}
/** The ring that marks where a magnet pulls to, or where Conexión and the labels act (Angie, 24-12: smaller). */
export function SnapRing({ at }: { at: Position }) {
  return <g className={styles.snapRing} pointerEvents="none">{[styles.snapOutline, styles.snapLine].map(c => <circle key={c} className={c} cx={at.x} cy={at.y} r={5} />)}</g>
}
/** A handle of a curve: a thin line from its anchor and a small dot, in the handle colour. */
export function HandleMark({ from, at, width }: { from: Position; at: Position; width?: number }) {
  return <><line className={styles.handleLine} x1={from.x} y1={from.y} x2={at.x} y2={at.y} pointerEvents="none" />
    <circle className={styles.handleDot} cx={at.x} cy={at.y} r={Math.max(2.5, nodeRadius(width) * .55)} /></>
}
