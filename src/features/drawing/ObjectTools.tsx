import { Angle, Circle, NotebookPen, PencilRuler, RulerDimensionLine, Square, StickyNote, Tag, Triangle, Pentagon, Hexagon, Octagon, DraftingCompass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DrawingLabel, DrawingShape } from '@/domain/document/types'
import type { DrawingTool } from './DrawingToolbar'
import { useDraft, type DraftStore } from './draftStore'
import type { FigureMeasureText } from './figureMeasure'
import styles from './drawing.module.css'

// Angie (15-12): Cuadrado, Círculo, Triángulo, Pentágono, Hexágono, Octógono, Compás and Lápiz regla (the former Regla: the measure drawn point by point).
const SHAPE_TOOLS = [{ mode: 'square', name: 'Cuadrado', icon: Square }, { mode: 'circle', name: 'Círculo', icon: Circle }, { mode: 'triangle', name: 'Triángulo', icon: Triangle },
  { mode: 'pentagon', name: 'Pentágono', icon: Pentagon }, { mode: 'hexagon', name: 'Hexágono', icon: Hexagon }, { mode: 'octagon', name: 'Octógono', icon: Octagon },
  { mode: 'compass', name: 'Compás', icon: DraftingCompass },
  { mode: 'measure', name: 'Lápiz regla', icon: PencilRuler }] as const
// Labels that keep measuring what they stick to: a side's length or a vertex's angle (15-12).
const MEASURE_LABELS = [{ mode: 'sideLabel', name: 'Etiqueta de tramo', icon: RulerDimensionLine }, { mode: 'angleLabel', name: 'Etiqueta de ángulo', icon: Angle }] as const

/** «Objetos y formas» (Angie, 14-12): Nota rápida, Etiqueta and the measure labels in one group; the shapes and the Lápiz
 * regla in another. The measures and data went to «Información» (InfoTools, 15-12). */
export function ObjectTools({ mode, onMode, onAddNote, blocked, shapes, selected, draftStore, measure, addLabel }: {
  mode: string; onMode: (mode: DrawingTool) => void; onAddNote: () => void; blocked: boolean
  shapes: DrawingShape[]; selected: string | null; draftStore: DraftStore
  measure: (shape: DrawingShape) => FigureMeasureText | null
  /** Saves the measure label of the selected figure (its text follows the figure's measure). */
  addLabel: (label: DrawingLabel) => void
}) {
  const draft = useDraft(draftStore)
  const shape = shapes.find(s => s.id === selected)
  const measured = shape ? measure(draft ?? shape) : null
  const canLabel = !blocked && !!shape && !!measured && (!draft || draft.id === shape.id)
  return <>
    <div className={styles.buttonGroup} role="group" aria-label="Objetos">
      <Button disabled={blocked} aria-label="Nota rápida" title="Nota rápida" aria-pressed={mode === 'note'} onClick={onAddNote}><StickyNote /></Button>
      <Button data-board-mode="label" disabled={blocked} aria-label="Etiqueta de texto" title="Etiqueta de texto" aria-pressed={mode === 'label'}
        onClick={() => onMode('label')}><NotebookPen /></Button>
      <Button disabled={!canLabel} aria-label="Etiqueta con la medida" title="Etiqueta con la medida"
        onClick={() => { if (shape && measured) addLabel({ id: crypto.randomUUID(), text: measured.label, point: measured.at, owner: shape.id, measure: 'figure' }) }}><Tag /></Button>
      {MEASURE_LABELS.map(({ mode: item, name, icon: Icon }) => <Button key={item} data-board-mode={item} disabled={blocked} aria-label={name} title={name} aria-pressed={mode === item}
        onClick={() => onMode(mode === item ? 'select' : item)}><Icon /></Button>)}
    </div>
    <div className={styles.buttonGroup} role="group" aria-label="Formas">
      {SHAPE_TOOLS.map(({ mode: item, name, icon: Icon }) =>
        // Pressed again, the tool gives way to Seleccionar.
        <Button key={item} data-board-mode={item} disabled={blocked} aria-label={name} title={name} aria-pressed={mode === item}
          onClick={() => onMode(mode === item ? 'select' : item)}><Icon /></Button>)}
    </div>
  </>
}
