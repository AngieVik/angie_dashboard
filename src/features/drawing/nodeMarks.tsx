import type { SVGProps } from 'react'
import type { Position } from '@/domain/document/types'
import { nodeRadius, type NodeKind } from './nodeGeometry'
import styles from './drawing.module.css'

/** A node: the node colour with its outline; `chosen` in the selection colour. */
export function NodeDot({ at, width, chosen, kind = 'circle', ...rest }: { at: Position; width?: number; chosen: boolean; kind?: NodeKind } & SVGProps<SVGElement>) {
  const r = nodeRadius(width), props = { ...rest, className: styles.node, 'data-chosen': chosen || undefined, strokeWidth: Math.max(1, r / 5) } as SVGProps<SVGElement>
  if (kind === 'square') return <rect {...props as SVGProps<SVGRectElement>} x={at.x - r * .9} y={at.y - r * .9} width={r * 1.8} height={r * 1.8} />
  if (kind === 'diamond') { const d = r * 1.25; return <polygon {...props as SVGProps<SVGPolygonElement>} points={`${at.x},${at.y - d} ${at.x + d},${at.y} ${at.x},${at.y + d} ${at.x - d},${at.y}`} /> }
  return <circle {...props as SVGProps<SVGCircleElement>} cx={at.x} cy={at.y} r={r} />
}
/** A handle of a curve: a thin line from its anchor and a small dot, in the handle colour. */
export function HandleMark({ from, at, width }: { from: Position; at: Position; width?: number }) {
  return <><line className={styles.handleLine} x1={from.x} y1={from.y} x2={at.x} y2={at.y} pointerEvents="none" />
    <circle className={styles.handleDot} cx={at.x} cy={at.y} r={Math.max(2.5, nodeRadius(width) * .55)} /></>
}
