import { GitBranch, GitMerge, GitPullRequest, Rotate3d, Tangent } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DrawingShape } from '@/domain/document/types'
import { anchorsOf, pointFigure, pointType, shapedFigure, usePoints, type PointStore, type PointType } from './penPoints'
import styles from './drawing.module.css'

// Moldeador: the chosen points become corners, get one handle (out or in), two mirrored handles or two free ones.
const POINT_TYPES = [{ type: 'corner', name: 'Punto sin tiradores', icon: Rotate3d }, { type: 'out', name: 'Tirador de salida', icon: GitBranch },
  { type: 'in', name: 'Tirador de entrada', icon: GitMerge }, { type: 'smooth', name: 'Tiradores simétricos', icon: Tangent },
  { type: 'free', name: 'Tiradores asimétricos', icon: GitPullRequest }] as const

/** Second row of «Herramientas» (Angie, 1-1): type of the chosen nodes. Always in view, disabled with no node it can shape. */
export function NodeTypeTools({ shapes, chosen, pointStore, change, blocked }: {
  shapes: DrawingShape[]; chosen: DrawingShape[]; pointStore: PointStore
  change: (shapes: DrawingShape[]) => boolean; blocked: boolean
}) {
  const points = usePoints(pointStore)
  const shaped = chosen.length ? points.filter(q => shapes.some(s => s.id === q.id && pointFigure(s))) : []
  const current = new Set(shaped.map(q => pointType(anchorsOf(shapes.find(s => s.id === q.id)!).anchors, q.anchor)))
  const shape = (type: PointType) => change(shapes.map(s => {
    const mine = shaped.filter(q => q.id === s.id).map(q => q.anchor)
    return mine.length ? shapedFigure(s, mine, type) : s
  }))
  return <div className={styles.buttonGroup} role="group" aria-label="Moldeador">
    {POINT_TYPES.map(({ type, name, icon: Icon }) => <Button key={type} aria-label={name} title={name} disabled={blocked || !shaped.length}
      aria-pressed={current.size === 1 && current.has(type)} onClick={() => shape(type)}><Icon /></Button>)}
  </div>
}
