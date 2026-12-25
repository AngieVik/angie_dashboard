import type { DrawingShape } from '@/domain/document/types'
import { useDraft, type DraftStore } from './draftStore'
import type { FigureMeasureText } from './figureMeasure'
import type { FigureData } from './figureData'
import type { GuideStore } from './guideStore'
import { MeasureBlock } from './MeasureBlock'
import { FigureDataBlock } from './FigureDataBlock'

/** «Información» (Angie, 15-12): only data. The measures of the figure (or the Lápiz regla's measure)
 * being drawn or selected (MeasureBlock) and under them the Datos geométricos. No fixed height: it is a group of its own. */
export function InfoTools({ shapes, selected, draftStore, measure, data, guides }: {
  shapes: DrawingShape[]; selected: string | null; draftStore: DraftStore
  measure: (shape: DrawingShape) => FigureMeasureText | null
  /** Datos geométricos of the figure (15-12) and the store of their soft lines on the canvas. */
  data: (shape: DrawingShape) => FigureData | null; guides?: GuideStore
}) {
  const draft = useDraft(draftStore)
  // While a figure is drawn or its points move, it measures as it is shown.
  const shown = draft ?? shapes.find(s => s.id === selected), measured = shown ? measure(shown) : null
  return <>
    <MeasureBlock sides={measured?.sides ?? ''} count={measured?.count ?? 0} total={measured?.total ?? ''} closed={measured?.closed ?? false} area={measured?.area ?? ''} angles={measured?.angles ?? ''} />
    <FigureDataBlock data={shown ? data(shown) : null} guides={guides} />
  </>
}
