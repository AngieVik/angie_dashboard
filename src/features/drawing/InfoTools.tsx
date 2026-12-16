import type { DrawingShape } from '@/domain/document/types'
import { useDraft, type DraftStore } from './draftStore'
import type { FigureMeasureText } from './figureMeasure'
import type { FigureData } from './figureData'
import type { GuideStore } from './guideStore'
import { MeasureBlock } from './MeasureBlock'
import { FigureDataBlock } from './FigureDataBlock'

/** «Información» (Angie, 15-12): only data. The measures of the figure being drawn or selected (MeasureBlock), or the Lápiz
 * regla's measurer (`rulerSlot`) in their place, and under them the Datos geométricos. No fixed height: it is a group of its own. */
export function InfoTools({ mode, rulerSlot, shapes, selected, draftStore, measure, data, guides }: {
  mode: string; rulerSlot: (node: HTMLDivElement | null) => void
  shapes: DrawingShape[]; selected: string | null; draftStore: DraftStore
  measure: (shape: DrawingShape) => FigureMeasureText | null
  /** Datos geométricos of the figure (15-12) and the store of their soft lines on the canvas. */
  data: (shape: DrawingShape) => FigureData | null; guides?: GuideStore
}) {
  const draft = useDraft(draftStore)
  // While a figure is drawn or its points move, it measures as it is shown.
  const shown = draft ?? shapes.find(s => s.id === selected), measured = shown ? measure(shown) : null
  return <>
    {/* With the Lápiz regla the measurer takes the place of the figure's measures (Angie, 14-12). */}
    {mode === 'measure' ? <div ref={rulerSlot} /> : <MeasureBlock sides={measured?.sides ?? ''} count={measured?.count ?? 0} total={measured?.total ?? ''} closed={measured?.closed ?? false} area={measured?.area ?? ''} angles={measured?.angles ?? ''} />}
    {/* Angie (15-12): the Plumín (and the other node tools) is the working view, with every datum; the Selector, the clean one. */}
    <FigureDataBlock data={shown ? data(shown) : null} work={mode !== 'select' && mode !== 'pan'} guides={guides} />
  </>
}
