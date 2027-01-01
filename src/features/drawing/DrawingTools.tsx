import { Eraser, Pencil, Slice, Unplug } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { DrawingControls } from './DrawingControls'
import type { DrawingTool } from './DrawingToolbar'
import type { BaseTool } from './useDrawingTools'
import styles from './drawing.module.css'

const DRAW_TOOLS = [{ mode: 'polyline', name: 'Plumín', icon: Slice }, { mode: 'pen', name: 'Lápiz', icon: Pencil },
  { mode: 'eraser', name: 'Goma', icon: Eraser, help: 'Pasa por encima para borrar; un clic sobre lo elegido (en rojo) lo borra' },
  { mode: 'unplug', name: 'Conexión', icon: Unplug }] as const

/** «Herramientas» (Angie, 1-1), first group of the column: Plumín, Lápiz, Goma, Conexión and Estilo; then the
 * type of the chosen nodes, and Guiones and Marcadores (before, in the bar and in «Objetos y formas»). */
export function DrawingTools({ mode, base, onMode, nodes, lines, ...style }: ComponentProps<typeof DrawingControls> & {
  mode: string; onMode: (mode: DrawingTool) => void
  /** Lápiz, Goma and Conexión pressed again give way to it: the last of Plumín or Seleccionar. */
  base: BaseTool
  /** Second row (NodeTypeTools) and third (LineStyleLists). */
  nodes: ReactNode; lines: ReactNode
}) {
  return <><div className={styles.buttonGroup} role="group" aria-label="Dibujar">
    {DRAW_TOOLS.map(({ mode: item, name, icon: Icon, ...rest }) =>
      <Button key={item} data-board-mode={item} disabled={style.blocked} aria-label={name} title={name} aria-description={'help' in rest ? rest.help : undefined} aria-pressed={mode === item}
        onClick={() => onMode(mode === item && item !== 'polyline' ? base : item)}><Icon /></Button>)}
    <DrawingControls {...style} />
  </div>{nodes}{lines}</>
}
