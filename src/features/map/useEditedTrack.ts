import { useEffect, useState } from 'react'
import type { CreatedTrackInfo, TrackPlan } from './gpxPlan'
import { planDocument } from './gpxPlan'
import type { GpxData } from './gpx'
import type { GpxDocument } from './gpxDocument'
import { toGpxData } from './gpxDocument'
import { elevationsBefore } from './trackElevation'

export type EditedValue = { plan: TrackPlan; info: CreatedTrackInfo } | { document: GpxDocument }
export interface EditedTrack {
  data: GpxData
  /** Recién corregidas las altitudes: el track como estaba, para compararlos. */
  before?: GpxData
}
/** Lo que tarda en ponerse al día tras un cambio: al arrastrar un punto de un track largo no se recalcula en cada paso. */
const SETTLE = 150

function readEdited(value: EditedValue): EditedTrack | null {
  const read = (item: TrackPlan | GpxDocument) => toGpxData('plan' in value ? planDocument(item as TrackPlan, value.info) : item as GpxDocument)
  const current = 'plan' in value ? value.plan : value.document, before = elevationsBefore(current)
  try {
    const data = read(current)
    return data.lines.some(line => line.length > 1) ? { data, ...(before ? { before: read(before) } : {}) } : null
  } catch { return null }
}

/** El track tal como está en la edición, sin guardar, para el Perfil GPX; solo se calcula mientras se pide (`wanted`). */
export function useEditedTrack(plan: TrackPlan | null, info: CreatedTrackInfo | null, document: GpxDocument | null, wanted: boolean): EditedTrack | null {
  const [edited, setEdited] = useState<EditedTrack | null>(null)
  useEffect(() => {
    const value: EditedValue | null = !wanted ? null : plan ? { plan, info: info ?? {} } : document ? { document } : null
    const timer = setTimeout(() => setEdited(value && readEdited(value)), value ? SETTLE : 0)
    return () => clearTimeout(timer)
  }, [plan, info, document, wanted])
  return wanted && (plan || document) ? edited : null
}
